const MAX_IMPORT_PREVIEW_ROWS = 2000;

const STANDARD_EXCEL_DATE_FMT_IDS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22,
  27, 28, 29, 30, 31, 32, 33, 34, 35, 36,
  45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58,
]);

const MONTH_MAP = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function decodeXmlEntities(str = '') {
  return String(str).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity) => {
    const lower = entity.toLowerCase();
    if (lower === 'amp') return '&';
    if (lower === 'lt') return '<';
    if (lower === 'gt') return '>';
    if (lower === 'quot') return '"';
    if (lower === 'apos') return "'";
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    }
    return '';
  });
}

function parseXmlAttrs(attrText = '') {
  const attrs = {};
  const attrRegex = /([A-Za-z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = attrRegex.exec(attrText))) {
    attrs[match[1]] = decodeXmlEntities(match[2] ?? match[3] ?? '');
  }
  return attrs;
}

function excelSerialToIsoDate(serial) {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return '';
  // Excel counts 1900-01-01 as day 1 and includes the non-existent 1900-02-29 leap day.
  const wholeDays = Math.floor(serial);
  const adjustedDays = wholeDays > 59 ? wholeDays - 1 : wholeDays;
  const utcMs = Date.UTC(1899, 11, 31) + adjustedDays * 86400 * 1000;
  const dt = new Date(utcMs);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
}

function formatIsoCalendar(year, month, day) {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return '';
  }
  const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const dt = new Date(`${iso}T00:00:00.000Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === iso ? iso : '';
}

export function normalizeImportDate(raw) {
  const str = String(raw ?? '').trim();
  if (!str) return '';

  if (/^\d{4}-\d{2}-\d{2}(?:[T\s].*)?$/.test(str)) {
    const y = Number(str.slice(0, 4));
    const m = Number(str.slice(5, 7));
    const d = Number(str.slice(8, 10));
    return formatIsoCalendar(y, m, d) || str;
  }

  if (/^\d{4}[/.]\d{1,2}[/.]\d{1,2}$/.test(str)) {
    const [y, m, d] = str.split(/[/.]/).map(Number);
    return formatIsoCalendar(y, m, d) || str;
  }

  if (/^\d{5}(?:\.\d+)?$/.test(str)) {
    const serial = Number(str);
    if (serial >= 15000 && serial <= 80000) {
      return excelSerialToIsoDate(serial) || str;
    }
  }

  const dmyMatch = str.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) year += year >= 50 ? 1900 : 2000;
    // Prefer DD/MM/YYYY unless second segment > 12 (MM/DD/YYYY export).
    if (second > 12 && first <= 12) {
      return formatIsoCalendar(year, first, second) || str;
    }
    return formatIsoCalendar(year, second, first) || str;
  }

  const namedMonthMatch = str.match(/^(\d{1,2})[\s,-]+([A-Za-z]+)[\s,-]+(\d{2,4})$/);
  if (namedMonthMatch) {
    const day = Number(namedMonthMatch[1]);
    const month = MONTH_MAP[namedMonthMatch[2].toLowerCase()];
    let year = Number(namedMonthMatch[3]);
    if (year < 100) year += year >= 50 ? 1900 : 2000;
    if (month) {
      return formatIsoCalendar(year, month, day) || str;
    }
  }

  return str;
}

export function normalizeGenderValue(raw) {
  const val = String(raw ?? '').trim().toUpperCase();
  if (!val) return '';
  if (val === 'M' || val === 'MALE' || val === 'MAN') return 'MALE';
  if (val === 'F' || val === 'FEMALE' || val === 'WOMAN') return 'FEMALE';
  if (val === 'O' || val === 'OTHER' || val === 'NON-BINARY' || val === 'NB') return 'OTHER';
  return val;
}

export function normalizeBooleanValue(raw) {
  if (typeof raw === 'boolean') return raw;
  const val = String(raw ?? '').trim().toLowerCase();
  if (!val) return undefined;
  if (['true', 'yes', 'y', '1', 'on', 'enabled'].includes(val)) return true;
  if (['false', 'no', 'n', '0', 'off', 'disabled'].includes(val)) return false;
  return undefined;
}

export function parseSalaryValue(raw) {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[\u20B9$\u20AC\u00A3,\s]/g, '')
    .replace(/^(?:INR|USD|EUR|GBP)/i, '')
    .trim();
  return cleaned;
}

function detectDelimiter(text) {
  const sampleLines = [];
  let inQuotes = false;
  let current = '';
  for (let i = 0; i < text.length && sampleLines.length < 5; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (current.trim()) sampleLines.push(current);
      current = '';
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      continue;
    }
    current += ch;
  }
  if (current.trim() && sampleLines.length < 5) sampleLines.push(current);

  const candidates = [',', '\t', ';', '|'];
  let bestDelim = ',';
  let bestScore = 0;
  for (const delim of candidates) {
    let counts = 0;
    for (const line of sampleLines) {
      let quoted = false;
      for (let i = 0; i < line.length; i += 1) {
        if (line[i] === '"') quoted = !quoted;
        else if (!quoted && line[i] === delim) counts += 1;
      }
    }
    if (counts > bestScore) {
      bestScore = counts;
      bestDelim = delim;
    }
  }
  return bestDelim;
}

export function parseDelimitedText(rawText, fileName = 'import.csv') {
  const text = String(rawText ?? '').replace(/^\uFEFF/, '');
  const delimiter = detectDelimiter(text);
  const matrix = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    matrix.push(row);
  }

  return normalizeTabularMatrix(matrix, { fileName, sheetNames: ['Sheet1'], activeSheet: 'Sheet1' });
}

function normalizeTabularMatrix(matrix, meta = {}) {
  const nonEmptyRows = matrix.filter((r) =>
    Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== '')
  );
  if (nonEmptyRows.length < 2) {
    throw new Error('Spreadsheet must include a header row and at least one data row.');
  }

  const rawHeaders = nonEmptyRows[0];
  const maxWidth = Math.max(
    rawHeaders.length,
    ...nonEmptyRows.slice(1, 50).map((r) => r.length)
  );

  const seenHeaders = new Map();
  const headers = [];
  for (let col = 0; col < maxWidth; col += 1) {
    const base = String(rawHeaders[col] ?? '').trim() || `Column ${col + 1}`;
    const count = (seenHeaders.get(base.toLowerCase()) || 0) + 1;
    seenHeaders.set(base.toLowerCase(), count);
    headers.push(count === 1 ? base : `${base} (${count})`);
  }

  const dataRows = nonEmptyRows.slice(1).map((r) => {
    const padded = new Array(headers.length);
    for (let col = 0; col < headers.length; col += 1) {
      padded[col] = r[col] !== undefined && r[col] !== null ? String(r[col]).trim() : '';
    }
    return padded;
  });

  if (dataRows.length > MAX_IMPORT_PREVIEW_ROWS) {
    throw new Error(`Please split files larger than ${MAX_IMPORT_PREVIEW_ROWS} rows before uploading.`);
  }

  return {
    fileName: meta.fileName || 'import',
    sheetNames: meta.sheetNames || ['Sheet1'],
    activeSheet: meta.activeSheet || 'Sheet1',
    headers,
    rows: dataRows,
  };
}

function columnLettersToIndex(ref = '') {
  const match = String(ref).match(/^([A-Z]+)/i);
  if (!match) return -1;
  const letters = match[1].toUpperCase();
  let index = 0;
  for (let i = 0; i < letters.length; i += 1) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
}

async function nativeInflateRaw(bytes) {
  if (typeof DecompressionStream !== 'function') {
    throw new Error('Browser ZIP decompression is unavailable for .xlsx files. Upload a .csv file instead.');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

function indexZipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid .xlsx archive (missing ZIP central directory).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cursor = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map();

  for (let i = 0; i < totalEntries && cursor + 46 <= eocdOffset; i += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const fileNameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + fileNameLen));

    entries.set(name, { compressionMethod, compressedSize, localHeaderOffset });
    cursor += 46 + fileNameLen + extraLen + commentLen;
  }

  return entries;
}

async function readZipTextEntry(bytes, entries, name, inflateRaw) {
  const entry = entries.get(name);
  if (!entry) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const off = entry.localHeaderOffset;
  if (view.getUint32(off, true) !== 0x04034b50) {
    throw new Error(`Corrupt ZIP entry: ${name}`);
  }
  const localNameLen = view.getUint16(off + 26, true);
  const localExtraLen = view.getUint16(off + 28, true);
  const start = off + 30 + localNameLen + localExtraLen;
  const compressed = bytes.subarray(start, start + entry.compressedSize);

  let raw;
  if (entry.compressionMethod === 0) {
    raw = compressed;
  } else if (entry.compressionMethod === 8) {
    raw = inflateRaw ? await inflateRaw(compressed) : await nativeInflateRaw(compressed);
  } else {
    throw new Error(`Unsupported .xlsx compression method (${entry.compressionMethod}).`);
  }
  return new TextDecoder('utf-8').decode(raw);
}

function parseSharedStrings(xmlText) {
  if (!xmlText) return [];
  const strings = [];
  const siRegex = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
  const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let siMatch;
  while ((siMatch = siRegex.exec(xmlText))) {
    let value = '';
    tRegex.lastIndex = 0;
    let tMatch;
    while ((tMatch = tRegex.exec(siMatch[1]))) {
      value += decodeXmlEntities(tMatch[1]);
    }
    strings.push(value);
  }
  return strings;
}

function parseDateStyleIndices(stylesXml) {
  const dateStyleIndices = new Set();
  if (!stylesXml) return dateStyleIndices;

  const customDateFmtIds = new Set();
  const numFmtRegex = /<numFmt\b([^>]*?)\/?>/g;
  let fmtMatch;
  while ((fmtMatch = numFmtRegex.exec(stylesXml))) {
    const attrs = parseXmlAttrs(fmtMatch[1]);
    const id = Number(attrs.numFmtId);
    const code = String(attrs.formatCode || '').toLowerCase();
    // Ignore currency/fraction formats; look for date/time tokens outside quoted strings.
    const stripped = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '');
    if (Number.isFinite(id) && /[ymd]/.test(stripped) && !/red|general/.test(stripped)) {
      customDateFmtIds.add(id);
    }
  }

  const cellXfsMatch = stylesXml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/);
  if (!cellXfsMatch) return dateStyleIndices;

  const xfRegex = /<xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/xf>)/g;
  let idx = 0;
  let xfMatch;
  while ((xfMatch = xfRegex.exec(cellXfsMatch[1]))) {
    const attrs = parseXmlAttrs(xfMatch[1]);
    const fmtId = Number(attrs.numFmtId);
    if (STANDARD_EXCEL_DATE_FMT_IDS.has(fmtId) || customDateFmtIds.has(fmtId)) {
      dateStyleIndices.add(idx);
    }
    idx += 1;
  }
  return dateStyleIndices;
}

function parseWorksheetXml(sheetXml, sharedStrings, dateStyleIndices) {
  const rows = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  const tRegex = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  let rowMatch;

  while ((rowMatch = rowRegex.exec(sheetXml))) {
    const rowCells = [];
    cellRegex.lastIndex = 0;
    let cellMatch;
    while ((cellMatch = cellRegex.exec(rowMatch[1]))) {
      const attrs = parseXmlAttrs(cellMatch[1]);
      const body = cellMatch[2] || '';
      const colIdx = attrs.r ? columnLettersToIndex(attrs.r) : rowCells.length;
      if (colIdx < 0) continue;

      const cellType = attrs.t || 'n';
      let value = '';
      if (cellType === 'inlineStr') {
        tRegex.lastIndex = 0;
        let tMatch;
        while ((tMatch = tRegex.exec(body))) {
          value += decodeXmlEntities(tMatch[1]);
        }
      } else {
        const vMatch = body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/);
        const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          value = sharedStrings[Number(rawVal)] ?? '';
        } else if (cellType === 'b') {
          value = rawVal === '1' ? 'TRUE' : rawVal === '0' ? 'FALSE' : rawVal;
        } else if (cellType === 'n' && rawVal !== '' && dateStyleIndices.has(Number(attrs.s))) {
          value = excelSerialToIsoDate(Number(rawVal)) || rawVal;
        } else {
          value = rawVal;
        }
      }

      rowCells[colIdx] = String(value).trim();
    }
    rows.push(rowCells);
  }

  return rows;
}

function resolveWorkbookSheets(workbookXml, relsXml, entries) {
  const relTargets = new Map();
  if (relsXml) {
    const relRegex = /<Relationship\b([^>]*?)\/?>/g;
    let relMatch;
    while ((relMatch = relRegex.exec(relsXml))) {
      const attrs = parseXmlAttrs(relMatch[1]);
      if (attrs.Id && attrs.Target) {
        const cleaned = String(attrs.Target).replace(/^\/+/, '');
        relTargets.set(attrs.Id, cleaned.startsWith('xl/') ? cleaned : `xl/${cleaned}`);
      }
    }
  }

  const sheets = [];
  if (workbookXml) {
    const sheetRegex = /<sheet\b([^>]*?)\/?>/g;
    let match;
    while ((match = sheetRegex.exec(workbookXml))) {
      const attrs = parseXmlAttrs(match[1]);
      const name = attrs.name || `Sheet${sheets.length + 1}`;
      const rId = attrs['r:id'] || attrs.id;
      const target = (rId && relTargets.get(rId)) || `xl/worksheets/sheet${sheets.length + 1}.xml`;
      if (entries.has(target)) {
        sheets.push({ name, target });
      }
    }
  }

  if (sheets.length === 0) {
    const fallback = [...entries.keys()]
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort();
    for (let i = 0; i < fallback.length; i += 1) {
      sheets.push({ name: `Sheet${i + 1}`, target: fallback[i] });
    }
  }

  return sheets;
}

export async function parseXlsxBuffer(arrayBuffer, { fileName = 'import.xlsx', sheetName, inflateRaw } = {}) {
  const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
  const entries = indexZipEntries(bytes);
  const [workbookXml, relsXml, sharedXml, stylesXml] = await Promise.all([
    readZipTextEntry(bytes, entries, 'xl/workbook.xml', inflateRaw),
    readZipTextEntry(bytes, entries, 'xl/_rels/workbook.xml.rels', inflateRaw),
    readZipTextEntry(bytes, entries, 'xl/sharedStrings.xml', inflateRaw),
    readZipTextEntry(bytes, entries, 'xl/styles.xml', inflateRaw),
  ]);

  const sheets = resolveWorkbookSheets(workbookXml, relsXml, entries);
  if (sheets.length === 0) {
    throw new Error('No worksheets found in Excel (.xlsx) file.');
  }

  const targetSheet =
    (sheetName && sheets.find((s) => s.name === sheetName)) || sheets[0];
  const sheetXml = await readZipTextEntry(bytes, entries, targetSheet.target, inflateRaw);
  if (!sheetXml) {
    throw new Error(`Unable to read worksheet "${targetSheet.name}".`);
  }

  const sharedStrings = parseSharedStrings(sharedXml);
  const dateStyleIndices = parseDateStyleIndices(stylesXml);
  const matrix = parseWorksheetXml(sheetXml, sharedStrings, dateStyleIndices);

  return normalizeTabularMatrix(matrix, {
    fileName,
    sheetNames: sheets.map((s) => s.name),
    activeSheet: targetSheet.name,
  });
}

function parseXmlOrHtmlSpreadsheet(text, fileName) {
  const matrix = [];
  if (/<Worksheet\b/i.test(text)) {
    const rowRegex = /<Row\b[^>]*>([\s\S]*?)<\/Row>/gi;
    const cellRegex = /<Cell\b([^>]*?)>([\s\S]*?)<\/Cell>/gi;
    let rMatch;
    while ((rMatch = rowRegex.exec(text))) {
      const cells = [];
      cellRegex.lastIndex = 0;
      let cMatch;
      while ((cMatch = cellRegex.exec(rMatch[1]))) {
        const attrs = parseXmlAttrs(cMatch[1]);
        const idx = attrs['ss:Index'] ? Number(attrs['ss:Index']) - 1 : cells.length;
        const dMatch = cMatch[2].match(/<Data\b[^>]*>([\s\S]*?)<\/Data>/i);
        cells[idx] = dMatch ? decodeXmlEntities(dMatch[1]).trim() : '';
      }
      matrix.push(cells);
    }
    return normalizeTabularMatrix(matrix, { fileName, sheetNames: ['Sheet1'], activeSheet: 'Sheet1' });
  }

  if (/<table\b/i.test(text) && /<tr\b/i.test(text)) {
    const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    const tdRegex = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let trMatch;
    while ((trMatch = trRegex.exec(text))) {
      const cells = [];
      tdRegex.lastIndex = 0;
      let tdMatch;
      while ((tdMatch = tdRegex.exec(trMatch[1]))) {
        cells.push(decodeXmlEntities(tdMatch[1].replace(/<[^>]+>/g, '')).trim());
      }
      if (cells.length > 0) matrix.push(cells);
    }
    return normalizeTabularMatrix(matrix, { fileName, sheetNames: ['Sheet1'], activeSheet: 'Sheet1' });
  }

  return null;
}

export async function parseSpreadsheetFile(fileOrBuffer, options = {}) {
  const isBlobLike =
    fileOrBuffer && typeof fileOrBuffer.arrayBuffer === 'function';
  const fileName = options.fileName || fileOrBuffer?.name || 'import';
  const buffer = isBlobLike ? await fileOrBuffer.arrayBuffer() : fileOrBuffer;
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  if (bytes.length === 0) {
    throw new Error('Uploaded file is empty.');
  }

  // PK ZIP magic -> OOXML .xlsx
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return parseXlsxBuffer(bytes, { ...options, fileName });
  }

  // Legacy OLE2 Compound Binary (.xls BIFF)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  ) {
    throw new Error(
      'Legacy binary .xls format is not supported directly. Open it in Excel or Google Sheets and Save As .xlsx or .csv.'
    );
  }

  const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Uploaded file contains no readable data.');
  }

  if (trimmed.startsWith('<')) {
    const parsedMarkup = parseXmlOrHtmlSpreadsheet(text, fileName);
    if (parsedMarkup) return parsedMarkup;
  }

  return parseDelimitedText(text, fileName);
}

function headerVariants(header) {
  const spaced = String(header || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return {
    spaced,
    compact: spaced.replace(/\s+/g, ''),
  };
}

export function autoMapColumns(headers = [], fields = []) {
  const normalizedHeaders = headers.map((h) => headerVariants(h));
  const usedColumns = new Set();
  const mapping = {};

  for (const field of fields) {
    const candidates = [field.key, field.label, ...(field.aliases || [])].map(headerVariants);
    let bestCol = '';
    let bestScore = 0;

    for (let colIdx = 0; colIdx < normalizedHeaders.length; colIdx += 1) {
      if (usedColumns.has(colIdx)) continue;
      const colNorm = normalizedHeaders[colIdx];
      if (!colNorm.compact) continue;

      let score = 0;
      for (const alias of candidates) {
        if (!alias.compact) continue;
        if (colNorm.spaced === alias.spaced || colNorm.compact === alias.compact) {
          score = Math.max(score, 100);
        } else if (
          alias.compact.length >= 3 &&
          (colNorm.spaced.includes(alias.spaced) ||
            alias.spaced.includes(colNorm.spaced) ||
            colNorm.compact.includes(alias.compact) ||
            alias.compact.includes(colNorm.compact))
        ) {
          score = Math.max(score, 60 - Math.abs(colNorm.compact.length - alias.compact.length));
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestCol = String(colIdx);
      }
    }

    if (bestCol !== '' && bestScore >= 45) {
      usedColumns.add(Number(bestCol));
    } else {
      bestCol = '';
    }
    mapping[field.key] = bestCol;
  }

  return mapping;
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildSampleCsv(headers = [], rows = []) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  return `${lines.join('\r\n')}\r\n`;
}
