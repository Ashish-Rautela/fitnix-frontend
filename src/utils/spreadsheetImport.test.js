import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import {
  autoMapColumns,
  buildSampleCsv,
  normalizeBooleanValue,
  normalizeGenderValue,
  normalizeImportDate,
  parseSalaryValue,
  parseSpreadsheetFile,
} from './spreadsheetImport.js';

function createZipBuffer(files) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const rawBytes = typeof content === 'string' ? encoder.encode(content) : content;
    const compressed = deflateRawSync(rawBytes);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 8, true);
    lv.setUint32(18, compressed.length, true);
    lv.setUint32(22, rawBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, rawBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    localParts.push(local, compressed);
    centralParts.push(central);
    offset += local.length + compressed.length;
  }

  const cdSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, Object.keys(files).length, true);
  ev.setUint16(10, Object.keys(files).length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

test('parseSpreadsheetFile handles UTF-8 BOM, quoted CSV fields, embedded newlines, and semicolon TSV exports', async () => {
  const csv = [
    '\uFEFF, , ',
    'Full Name,"Mobile No",Address,Notes',
    '"Riya, Kapoor","+91 98111 22334","Lane 2,\nDehradun","Said ""Hi"""',
    '"Aarav",9876543210,Pune,',
  ].join('\r\n');

  const parsedCsv = await parseSpreadsheetFile(new TextEncoder().encode(csv), {
    fileName: 'members.csv',
  });
  assert.deepEqual(parsedCsv.headers, ['Full Name', 'Mobile No', 'Address', 'Notes']);
  assert.equal(parsedCsv.rows.length, 2);
  assert.equal(parsedCsv.rows[0][0], 'Riya, Kapoor');
  assert.equal(parsedCsv.rows[0][2], 'Lane 2,\nDehradun');
  assert.equal(parsedCsv.rows[0][3], 'Said "Hi"');

  const semi = 'Full Name;Phone;Phone\nKabir;9811100001;9811100002\n';
  const parsedSemi = await parseSpreadsheetFile(new TextEncoder().encode(semi), {
    fileName: 'export.csv',
  });
  assert.deepEqual(parsedSemi.headers, ['Full Name', 'Phone', 'Phone (2)']);
  assert.deepEqual(parsedSemi.rows[0], ['Kabir', '9811100001', '9811100002']);
});

test('parseSpreadsheetFile parses multi-sheet .xlsx workbooks with sharedStrings, inlineStr, sparse cells, and date serials', async () => {
  const xlsxBytes = createZipBuffer({
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8"?>
      <workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheets>
          <sheet name="Members" sheetId="1" r:id="rId1"/>
          <sheet name="Staff" sheetId="2" r:id="rId2"/>
        </sheets>
      </workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships>
        <Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
        <Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/>
      </Relationships>`,
    'xl/sharedStrings.xml': `<sst>
      <si><t>Full Name</t></si>
      <si><t>Phone</t></si>
      <si><t>DOB</t></si>
      <si><r><t>Aarav &amp; </t></r><r><t>Sons</t></r></si>
    </sst>`,
    'xl/styles.xml': `<styleSheet>
      <cellXfs>
        <xf numFmtId="0"/>
        <xf numFmtId="14"/>
      </cellXfs>
    </styleSheet>`,
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData>
      <row r="1">
        <c r="A1" t="s"><v>0</v></c>
        <c r="B1" t="s"><v>1</v></c>
        <c r="D1" t="s"><v>2</v></c>
      </row>
      <row r="2">
        <c r="A2" t="s"><v>3</v></c>
        <c r="B2" t="inlineStr"><is><t>+91 98111 22334</t></is></c>
        <c r="C2" t="b"><v>1</v></c>
        <c r="D2" s="1"><v>45636</v></c>
      </row>
    </sheetData></worksheet>`,
    'xl/worksheets/sheet2.xml': `<worksheet><sheetData>
      <row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c><c r="B1" t="inlineStr"><is><t>Role</t></is></c></row>
      <row r="2"><c r="A2" t="inlineStr"><is><t>Vikram</t></is></c><c r="B2" t="inlineStr"><is><t>TRAINER</t></is></c></row>
    </sheetData></worksheet>`,
  });

  const membersSheet = await parseSpreadsheetFile(xlsxBytes, {
    fileName: 'gym.xlsx',
    inflateRaw: (buf) => inflateRawSync(buf),
  });
  assert.deepEqual(membersSheet.sheetNames, ['Members', 'Staff']);
  assert.equal(membersSheet.activeSheet, 'Members');
  assert.deepEqual(membersSheet.headers, ['Full Name', 'Phone', 'Column 3', 'DOB']);
  assert.deepEqual(membersSheet.rows[0], ['Aarav & Sons', '+91 98111 22334', 'TRUE', '2024-12-10']);

  const staffSheet = await parseSpreadsheetFile(xlsxBytes, {
    fileName: 'gym.xlsx',
    sheetName: 'Staff',
    inflateRaw: (buf) => inflateRawSync(buf),
  });
  assert.equal(staffSheet.activeSheet, 'Staff');
  assert.deepEqual(staffSheet.rows[0], ['Vikram', 'TRAINER']);
});

test('parseSpreadsheetFile parses HTML-table .xls exports and explains legacy binary .xls cleanly', async () => {
  const htmlXls = '<table><tr><th>Name</th><th>Mobile</th></tr><tr><td>Neha</td><td>9876543210</td></tr></table>';
  const parsedHtml = await parseSpreadsheetFile(new TextEncoder().encode(htmlXls), {
    fileName: 'legacy-crm.xls',
  });
  assert.deepEqual(parsedHtml.headers, ['Name', 'Mobile']);
  assert.deepEqual(parsedHtml.rows[0], ['Neha', '9876543210']);

  const oleMagic = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0x00, 0x00]);
  await assert.rejects(
    () => parseSpreadsheetFile(oleMagic, { fileName: 'old-excel97.xls' }),
    /Save As \.xlsx or \.csv/
  );
});

test('autoMapColumns and field normalizers handle real-world gym spreadsheets cleanly', () => {
  const fields = [
    { key: 'fullName', label: 'Full name', required: true, aliases: ['name', 'member name'] },
    { key: 'phone', label: 'Phone', required: true, aliases: ['mobile no', 'whatsapp'] },
    { key: 'dateOfBirth', label: 'Date of birth', aliases: ['dob'] },
    { key: 'gender', label: 'Gender', aliases: ['sex'] },
  ];
  const mapping = autoMapColumns(['Member Name', 'WhatsApp', 'Sex', 'DOB'], fields);
  assert.deepEqual(mapping, {
    fullName: '0',
    phone: '1',
    dateOfBirth: '3',
    gender: '2',
  });
  assert.deepEqual(autoMapColumns(['fullName', 'phone', 'dateOfBirth', 'gender'], fields), {
    fullName: '0',
    phone: '1',
    dateOfBirth: '2',
    gender: '3',
  });

  assert.equal(normalizeImportDate('45636'), '2024-12-10');
  assert.equal(normalizeImportDate('25/12/1998'), '1998-12-25');
  assert.equal(normalizeImportDate('12/25/1998'), '1998-12-25');
  assert.equal(normalizeImportDate('10 Dec 2026'), '2026-12-10');
  assert.equal(normalizeGenderValue('f'), 'FEMALE');
  assert.equal(normalizeGenderValue('M'), 'MALE');
  assert.equal(normalizeBooleanValue('YES'), true);
  assert.equal(normalizeBooleanValue('0'), false);
  assert.equal(parseSalaryValue('₹ 25,000'), '25000');
  assert.equal(buildSampleCsv(['Name', 'Notes'], [['A, B', 'He said "go"']]), 'Name,Notes\r\n"A, B","He said ""go"""\r\n');
});
