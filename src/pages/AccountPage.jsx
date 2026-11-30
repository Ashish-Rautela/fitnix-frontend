import { useState } from 'react';
import { getUserGyms, switchGym } from '../api/auth.js';
import { Alert, PageCard } from '../components/ui.jsx';

export default function AccountPage({ session, onSessionUpdate, onSessionExpired, onSignOut }) {
  const { user, gyms = [] } = session.me;
  const [activeGymDetail, setActiveGymDetail] = useState(null);
  const [loadingGyms, setLoadingGyms] = useState(false);
  const [switchingGymId, setSwitchingGymId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const activeGymId = activeGymDetail?.gymId || user?.defaultGymId || gyms[0]?.gymId || null;
  const activeGym =
    activeGymDetail || gyms.find((g) => g.gymId === activeGymId) || gyms[0] || null;

  async function handleRefreshGyms() {
    if (loadingGyms) return;
    setError('');
    setNotice('');
    setLoadingGyms(true);
    try {
      const data = await getUserGyms(session.tokens.idToken);
      onSessionUpdate({
        ...session,
        me: {
          ...session.me,
          gyms: data?.gyms || [],
        },
      });
      setNotice(`Loaded ${data?.count ?? (data?.gyms?.length || 0)} gym(s).`);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to refresh gyms.');
    } finally {
      setLoadingGyms(false);
    }
  }

  async function handleSwitchGym(gymId) {
    if (switchingGymId) return;
    setError('');
    setNotice('');
    setSwitchingGymId(gymId);
    try {
      const data = await switchGym(session.tokens.idToken, gymId);
      const nextGym = data?.activeGym || null;
      setActiveGymDetail(nextGym);
      onSessionUpdate({
        ...session,
        me: {
          ...session.me,
          user: {
            ...user,
            defaultGymId: nextGym?.gymId || gymId,
          },
        },
      });
      setNotice(`Switched active gym to ${nextGym?.gymName || gymId}.`);
    } catch (err) {
      if (err?.status === 401) {
        onSessionExpired();
        return;
      }
      setError(err?.message || 'Unable to switch active gym.');
    } finally {
      setSwitchingGymId('');
    }
  }

  return (
    <PageCard
      title="Fitnix Account"
      subtitle={user?.email || user?.username || user?.userId}
      maxWidth="max-w-lg"
      headerRight={
        <button
          type="button"
          onClick={onSignOut}
          className="rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
        >
          Sign out
        </button>
      }
    >
      <Alert type="success">{notice}</Alert>
      <Alert type="error">{error}</Alert>

      <div className="space-y-5 text-sm">
        <section className="rounded-md border border-gray-200 bg-gray-50 p-4 space-y-1.5">
          <h2 className="font-semibold text-gray-900">User profile</h2>
          <p className="text-gray-700">
            <span className="text-gray-500">Name:</span> {user?.name || user?.username || '—'}
          </p>
          <p className="text-gray-700">
            <span className="text-gray-500">Email:</span> {user?.email || '—'}
          </p>
          <p className="text-gray-700">
            <span className="text-gray-500">Auth provider:</span> {user?.authProvider || '—'}
          </p>
          <p className="text-gray-700 break-all">
            <span className="text-gray-500">User ID:</span> {user?.userId || '—'}
          </p>
        </section>

        {activeGym && (
          <section className="rounded-md border border-gray-200 p-4 space-y-1.5">
            <h2 className="font-semibold text-gray-900">Active gym</h2>
            <p className="text-gray-900 font-medium">{activeGym.gymName}</p>
            <p className="text-gray-700">
              <span className="text-gray-500">Role:</span> {activeGym.role} ·{' '}
              <span className="text-gray-500">Status:</span> {activeGym.status}
            </p>
            <p className="text-gray-700 break-all">
              <span className="text-gray-500">Gym ID:</span> {activeGym.gymId}
            </p>
            {activeGym.location?.city && (
              <p className="text-gray-700">
                <span className="text-gray-500">Location:</span>{' '}
                {[
                  activeGym.location.address,
                  activeGym.location.city,
                  activeGym.location.state,
                  activeGym.location.country,
                  activeGym.location.postalCode,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </p>
            )}
          </section>
        )}

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-gray-900">Your gyms ({gyms.length})</h2>
            <button
              type="button"
              onClick={handleRefreshGyms}
              disabled={loadingGyms}
              className="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {loadingGyms ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>

          {gyms.length === 0 ? (
            <p className="rounded-md border border-gray-200 p-3 text-gray-600">
              No gyms linked to this account yet.
            </p>
          ) : (
            <ul className="divide-y divide-gray-200 rounded-md border border-gray-200">
              {gyms.map((gym) => {
                const isActive = gym.gymId === activeGymId;
                return (
                  <li key={gym.gymId} className="flex items-center justify-between gap-3 p-3">
                    <div>
                      <p className="font-medium text-gray-900">{gym.gymName}</p>
                      <p className="text-xs text-gray-500">
                        {gym.role} · {gym.status}
                      </p>
                    </div>
                    {isActive ? (
                      <span className="rounded bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700">
                        Active
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSwitchGym(gym.gymId)}
                        disabled={Boolean(switchingGymId)}
                        className="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                      >
                        {switchingGymId === gym.gymId ? 'Switching...' : 'Switch'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </PageCard>
  );
}
