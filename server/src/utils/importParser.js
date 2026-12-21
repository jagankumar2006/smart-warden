const zlib = require('zlib');

const normalizeHeader = (h) =>
  String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

const decodeXmlEntities = (str) =>
  String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");

const parseCsvText = (text) => {
  const clean = text.replace(/^\uFEFF/, '');
  const rows = [];
  let currentRow = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  return rows.filter((r) => r.some((cell) => cell !== ''));
};

const extractZipEntries = (buffer) => {
  const entries = {};
  let offset = 0;

  while (offset + 30 <= buffer.length) {
    const sig = buffer.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;

    const method = buffer.readUInt16LE(offset + 8);
    const flags = buffer.readUInt16LE(offset + 6);
    let compSize = buffer.readUInt32LE(offset + 18);
    const nameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);

    const nameStart = offset + 30;
    const fileName = buffer.slice(nameStart, nameStart + nameLen).toString('utf8');
    const dataStart = nameStart + nameLen + extraLen;

    // If data descriptor bit is set and compSize is 0, scan for next PK signature
    if ((flags & 0x08) !== 0 && compSize === 0) {
      let scan = dataStart;
      while (scan + 4 <= buffer.length) {
        const marker = buffer.readUInt32LE(scan);
        if (marker === 0x08074b50 || marker === 0x04034b50 || marker === 0x02014b50) break;
        scan++;
      }
      compSize = scan - dataStart;
    }

    const compressedData = buffer.slice(dataStart, dataStart + compSize);
    if (method === 0) {
      entries[fileName] = compressedData.toString('utf8');
    } else if (method === 8) {
      entries[fileName] = zlib.inflateRawSync(compressedData).toString('utf8');
    }

    offset = dataStart + compSize;
    if ((flags & 0x08) !== 0 && offset + 16 <= buffer.length && buffer.readUInt32LE(offset) === 0x08074b50) {
      offset += 16;
    }
  }

  return entries;
};

const colRefToIndex = (ref) => {
  const letters = ref.replace(/[0-9]/g, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return idx - 1;
};

const parseXlsxBuffer = (buffer) => {
  const entries = extractZipEntries(buffer);
  const sheetXml = entries['xl/worksheets/sheet1.xml'];
  if (!sheetXml) {
    throw new Error('Invalid .xlsx file: missing xl/worksheets/sheet1.xml');
  }

  const sharedStrings = [];
  const ssXml = entries['xl/sharedStrings.xml'];
  if (ssXml) {
    const siMatches = ssXml.match(/<si>[\s\S]*?<\/si>/g) || [];
    siMatches.forEach((si) => {
      const tMatches = si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || [];
      const text = tMatches.map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, ''))).join('');
      sharedStrings.push(text);
    });
  }

  const table = [];
  const rowMatches = sheetXml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || [];
  rowMatches.forEach((rowXml) => {
    const rowArr = [];
    const cellMatches = rowXml.match(/<c\b[^>]*>[\s\S]*?<\/c>|<c\b[^>]*\/>/g) || [];
    cellMatches.forEach((cellXml) => {
      const refMatch = cellXml.match(/\br="([A-Z]+\d+)"/i);
      const typeMatch = cellXml.match(/\bt="([^"]+)"/i);
      const colIdx = refMatch ? colRefToIndex(refMatch[1]) : rowArr.length;
      const cellType = typeMatch ? typeMatch[1] : '';

      let value;
      if (cellType === 'inlineStr') {
        const tMatch = cellXml.match(/<t[^>]*>([\s\S]*?)<\/t>/);
        value = tMatch ? decodeXmlEntities(tMatch[1]) : '';
      } else {
        const vMatch = cellXml.match(/<v>([\s\S]*?)<\/v>/);
        const raw = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          value = sharedStrings[Number(raw)] ?? '';
        } else {
          value = raw;
        }
      }

      rowArr[colIdx] = String(value).trim();
    });

    if (rowArr.some((v) => v && v !== '')) {
      table.push(rowArr);
    }
  });

  return table;
};

const toRecordObjects = (matrix) => {
  if (!matrix || matrix.length < 2) {
    return { headers: [], rows: [] };
  }
  const rawHeaders = matrix[0];
  const headers = rawHeaders.map(normalizeHeader);
  const rows = matrix.slice(1).map((cells, idx) => {
    const obj = { _rowNumber: idx + 2 };
    headers.forEach((key, colIdx) => {
      if (key) obj[key] = (cells[colIdx] || '').trim();
    });
    return obj;
  });
  return { headers, rows };
};

const parseTabularFile = (buffer, originalname = '') => {
  const lower = originalname.toLowerCase();
  if (lower.endsWith('.xlsx')) {
    return toRecordObjects(parseXlsxBuffer(buffer));
  }
  if (lower.endsWith('.csv')) {
    return toRecordObjects(parseCsvText(buffer.toString('utf8')));
  }
  throw new Error('Unsupported file format. Please upload a .csv or .xlsx file.');
};

const normalizeDateOfBirth = (raw) => {
  if (!raw) return null;
  const str = String(raw).trim();

  // Excel serial date number (e.g. 38000)
  if (/^\d{4,5}(\.\d+)?$/.test(str)) {
    const serial = Math.floor(Number(str));
    if (serial > 1000 && serial < 100000) {
      const utcMs = (serial - 25569) * 86400 * 1000;
      const d = new Date(utcMs);
      if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    const d = new Date(`${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}T00:00:00.000Z`);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }

  // YYYY-MM-DD or ISO
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }

  return null;
};

module.exports = {
  parseTabularFile,
  normalizeDateOfBirth,
  normalizeHeader,
};
