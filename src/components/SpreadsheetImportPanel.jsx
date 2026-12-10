import { useMemo, useRef, useState } from 'react';
import {
  autoMapColumns,
  buildSampleCsv,
  parseSpreadsheetFile,
} from '../utils/spreadsheetImport.js';
import {
  Alert,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from './ui.jsx';

function firstSampleForColumn(rows, colIdx) {
  for (let i = 0; i < Math.min(rows.length, 15); i += 1) {
    const val = rows[i]?.[colIdx];
    if (val) {
      return val.length > 26 ? `${val.slice(0, 26)}…` : val;
    }
  }
  return '';
}

export default function SpreadsheetImportPanel({
  entityLabel = 'records',
  singularLabel = 'record',
  fields = [],
  sampleFileName = 'template.csv',
  sampleHeaders = [],
  sampleRows = [],
  mapAndValidateRows,
  renderDefaults,
  onImportRecords,
  onCancel,
}) {
  const fileInputRef = useRef(null);
  const rawBufferRef = useRef(null);

  const [dragOver, setDragOver] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [parsed, setParsed] = useState(null);
  const [mapping, setMapping] = useState({});
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  const [importing, setImporting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [importError, setImportError] = useState('');
  const [importResult, setImportResult] = useState(null);

  async function loadBuffer(buffer, fileName, sheetName) {
    setParsing(true);
    setParseError('');
    setImportError('');
    setImportResult(null);
    try {
      const sheet = await parseSpreadsheetFile(buffer, { fileName, sheetName });
      setParsed(sheet);
      setMapping(autoMapColumns(sheet.headers, fields));
    } catch (err) {
      setParsed(null);
      setMapping({});
      setParseError(err?.message || 'Unable to parse the selected file.');
    } finally {
      setParsing(false);
    }
  }

  async function handleFileSelected(file) {
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      rawBufferRef.current = { buffer, fileName: file.name || 'upload.csv' };
      await loadBuffer(buffer, rawBufferRef.current.fileName);
    } catch {
      setParseError('Unable to read the selected file.');
    }
  }

  async function handleSheetChange(nextSheet) {
    if (!rawBufferRef.current) return;
    await loadBuffer(rawBufferRef.current.buffer, rawBufferRef.current.fileName, nextSheet);
  }

  function handleDownloadTemplate() {
    const csv = buildSampleCsv(sampleHeaders, sampleRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = sampleFileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function handleClearFile() {
    rawBufferRef.current = null;
    setParsed(null);
    setMapping({});
    setParseError('');
    setImportError('');
    setImportResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  const columnPreviews = useMemo(() => {
    if (!parsed) return [];
    return parsed.headers.map((header, idx) => ({
      idx: String(idx),
      header,
      sample: firstSampleForColumn(parsed.rows, idx),
    }));
  }, [parsed]);

  const evaluated = useMemo(() => {
    if (!parsed) {
      return { validRows: [], rowErrors: [], previewRows: [] };
    }
    return mapAndValidateRows({ rows: parsed.rows, headers: parsed.headers, mapping });
  }, [parsed, mapping, mapAndValidateRows]);

  const previewColumns = useMemo(() => fields.slice(0, 5), [fields]);

  async function handleSubmitImport(event) {
    event.preventDefault();
    if (!parsed || importing || evaluated.validRows.length === 0) return;
    setImporting(true);
    setImportError('');
    setImportResult(null);
    setProgressText('');
    try {
      const summary = await onImportRecords(evaluated.validRows, {
        skipDuplicates,
        onProgress: (text) => setProgressText(text),
      });
      if (summary) {
        setImportResult(summary);
      }
    } catch (err) {
      setImportError(err?.message || `Unable to import ${entityLabel}.`);
    } finally {
      setImporting(false);
      setProgressText('');
    }
  }

  return (
    <form onSubmit={handleSubmitImport} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#16161C] px-3.5 py-2.5 text-xs text-zinc-300">
        <span>
          Upload a <strong>.csv</strong> or <strong>.xlsx</strong> (Excel) file, then match each
          column with the fields below.
        </span>
        <button type="button" onClick={handleDownloadTemplate} className={secondaryBtnClass}>
          Download sample CSV
        </button>
      </div>

      {!parsed ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const dropped = e.dataTransfer?.files?.[0];
            if (dropped) handleFileSelected(dropped);
          }}
          className={`flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-4 py-8 text-center transition-colors ${
            dragOver
              ? 'border-[#F25E18] bg-[#F25E18]/10'
              : 'border-white/20 bg-[#16161C]/70 hover:border-white/35'
          }`}
        >
          <p className="text-sm font-medium text-white">
            {parsing ? 'Reading spreadsheet…' : `Drop your ${entityLabel} CSV or Excel (.xlsx) file here`}
          </p>
          <p className="text-xs text-zinc-400">
            Supports UTF-8 CSV, TSV, and Excel (.xlsx) workbooks up to 2,000 rows.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx,.tsv,.txt,.xls"
            onChange={(e) => handleFileSelected(e.target.files?.[0])}
            className="hidden"
          />
          <button
            type="button"
            disabled={parsing}
            onClick={() => fileInputRef.current?.click()}
            className={primaryBtnClass}
          >
            {parsing ? 'Parsing file…' : 'Choose CSV / Excel file'}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* File info & sheet selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/12 bg-[#16161C] px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{parsed.fileName}</p>
              <p className="text-xs text-zinc-400">
                {parsed.rows.length} row{parsed.rows.length === 1 ? '' : 's'} ·{' '}
                {parsed.headers.length} column{parsed.headers.length === 1 ? '' : 's'} detected
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {parsed.sheetNames.length > 1 && (
                <select
                  aria-label="Select worksheet"
                  value={parsed.activeSheet}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  className="rounded-lg border border-white/15 bg-[#111116] px-2.5 py-1.5 text-xs text-white focus:border-[#F25E18] focus:outline-none"
                >
                  {parsed.sheetNames.map((name) => (
                    <option key={name} value={name}>
                      Sheet: {name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => setMapping(autoMapColumns(parsed.headers, fields))}
                className={secondaryBtnClass}
              >
                Auto-map columns
              </button>
              <button type="button" onClick={handleClearFile} className={secondaryBtnClass}>
                Change file
              </button>
            </div>
          </div>

          {/* Column Mapping Grid */}
          <div className="rounded-xl border border-white/12 bg-[#16161C] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Map file columns to form fields
              </h4>
              <span className="text-[11px] text-zinc-400">Fields marked * are required</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((field) => {
                const selectedVal = mapping[field.key] ?? '';
                const isMissingRequired = field.required && selectedVal === '' && !field.hasFallback;
                return (
                  <div
                    key={field.key}
                    className={`rounded-lg border p-2.5 ${
                      isMissingRequired
                        ? 'border-amber-400/35 bg-amber-500/[0.06]'
                        : 'border-white/10 bg-[#111116]'
                    }`}
                  >
                    <label
                      htmlFor={`map-${field.key}`}
                      className="flex items-center justify-between text-xs font-medium text-zinc-200"
                    >
                      <span>
                        {field.label}
                        {field.required ? ' *' : ''}
                      </span>
                      {selectedVal !== '' && (
                        <span className="text-[10px] font-normal text-[#FFB380]">Mapped</span>
                      )}
                    </label>
                    <select
                      id={`map-${field.key}`}
                      value={selectedVal}
                      onChange={(e) =>
                        setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className={`${inputClass} mt-1.5 py-1.5 text-xs`}
                    >
                      <option value="">
                        {field.hasFallback ? '— Use default below —' : '— Do not import —'}
                      </option>
                      {columnPreviews.map((col) => (
                        <option key={col.idx} value={col.idx}>
                          {col.header}
                          {col.sample ? ` (${col.sample})` : ''}
                        </option>
                      ))}
                    </select>
                    {field.hint && (
                      <p className="mt-1 text-[11px] text-zinc-500">{field.hint}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Entity-specific shared defaults (e.g. default plan or default role/invite mode) */}
          {typeof renderDefaults === 'function' && renderDefaults()}

          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
              className="h-4 w-4 rounded border-white/25 bg-[#16161C] accent-[#F25E18]"
            />
            Skip duplicate phone numbers (and existing pending invites) automatically
          </label>

          {/* Validation Summary & Preview Table */}
          <div className="space-y-3 rounded-xl border border-white/12 bg-[#16161C] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-200">
                  Ready: {evaluated.validRows.length}
                </span>
                {evaluated.rowErrors.length > 0 && (
                  <span className="rounded-full border border-rose-400/30 bg-rose-500/10 px-2.5 py-0.5 font-medium text-rose-200">
                    Needs attention: {evaluated.rowErrors.length}
                  </span>
                )}
                <span className="text-zinc-400">Previewing first {evaluated.previewRows.length} rows</span>
              </div>
            </div>

            {evaluated.rowErrors.length > 0 && (
              <div className="max-h-36 overflow-y-auto rounded-lg border border-rose-400/25 bg-rose-500/[0.06] p-2.5 text-xs text-rose-200 space-y-1">
                {evaluated.rowErrors.slice(0, 15).map((err) => (
                  <p key={`${err.rowIndex}-${err.message}`}>
                    <strong>Row {err.rowIndex}:</strong> {err.message}
                  </p>
                ))}
                {evaluated.rowErrors.length > 15 && (
                  <p className="text-rose-300/80">
                    …and {evaluated.rowErrors.length - 15} more invalid row(s) will be skipped.
                  </p>
                )}
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-white/10">
              <table className="min-w-full divide-y divide-white/10 text-left text-xs">
                <thead className="bg-[#111116] text-[11px] uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    {previewColumns.map((f) => (
                      <th key={f.key} className="px-3 py-2">
                        {f.label}
                      </th>
                    ))}
                    <th className="px-3 py-2">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 bg-[#16161C] text-zinc-200">
                  {evaluated.previewRows.map((row) => (
                    <tr key={row.rowIndex} className={row.error ? 'bg-rose-500/[0.04]' : ''}>
                      <td className="px-3 py-2 text-zinc-500">{row.rowIndex}</td>
                      {previewColumns.map((f) => (
                        <td key={f.key} className="max-w-[180px] truncate px-3 py-2">
                          {row.values?.[f.key] !== undefined && row.values?.[f.key] !== ''
                            ? String(row.values[f.key])
                            : '—'}
                        </td>
                      ))}
                      <td className="px-3 py-2">
                        {row.error ? (
                          <span className="text-rose-300">{row.error}</span>
                        ) : (
                          <span className="text-emerald-300">Valid</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <Alert type="error">{parseError || importError}</Alert>

      {importResult && (
        <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-100 space-y-1.5">
          <p className="font-semibold">
            Import finished: {importResult.createdCount} added · {importResult.skippedCount} skipped ·{' '}
            {importResult.failedCount} failed
          </p>
          {importResult.errors?.length > 0 && (
            <div className="max-h-28 overflow-y-auto text-rose-200 space-y-0.5">
              {importResult.errors.slice(0, 10).map((e) => (
                <p key={`${e.rowIndex}-${e.message}`}>
                  Row {e.rowIndex} ({e.fullName || e.phone || 'unknown'}): {e.message}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {progressText && <span className="mr-auto text-xs text-zinc-400">{progressText}</span>}
        <button type="button" onClick={onCancel} className={secondaryBtnClass}>
          Cancel
        </button>
        <button
          type="submit"
          disabled={importing || !parsed || evaluated.validRows.length === 0}
          className={primaryBtnClass}
        >
          {importing
            ? progressText || `Importing ${entityLabel}…`
            : `Import ${evaluated.validRows.length} ${
                evaluated.validRows.length === 1 ? singularLabel : entityLabel
              }`}
        </button>
      </div>
    </form>
  );
}
