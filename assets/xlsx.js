// 의존성 없는 최소 .xlsx 작성기 (시트 1장). 브라우저와 Node 모두에서 동작합니다.
// zip 은 무압축(STORE)이라 코드가 짧고, 엑셀·Numbers·LibreOffice 에서 문제없이 열립니다.
const encoder = new TextEncoder();
const xmlEscape = value => String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

let crcTable = null;
function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

// files: [{name, data: Uint8Array}]
export function zipStore(files) {
  const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1; // 고정 날짜 → 같은 입력은 같은 파일
  const locals = [], centrals = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name), crc = crc32(file.data), size = file.data.length;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034B50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true); local.setUint16(10, 0, true); local.setUint16(12, DOS_DATE, true);
    local.setUint32(14, crc, true); local.setUint32(18, size, true); local.setUint32(22, size, true);
    local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014B50, true); central.setUint16(4, 20, true); central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true); central.setUint16(10, 0, true); central.setUint16(12, 0, true);
    central.setUint16(14, DOS_DATE, true); central.setUint32(16, crc, true); central.setUint32(20, size, true);
    central.setUint32(24, size, true); central.setUint16(28, name.length, true); central.setUint32(42, offset, true);
    locals.push(new Uint8Array(local.buffer), name, file.data);
    centrals.push(new Uint8Array(central.buffer), name);
    offset += 30 + name.length + size;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054B50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let position = 0;
  for (const part of parts) { out.set(part, position); position += part.length; }
  return out;
}

export function columnLetter(index) { // 1 → A
  let letters = '';
  for (let n = index; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}
export function columnIndex(letters) { return [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0); }
export function splitRef(ref) {
  const match = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!match) throw Error(`잘못된 셀 주소: ${ref}`);
  return {col: columnIndex(match[1]), row: Number(match[2])};
}
export function excelDate(date) { // JS Date → 엑셀 날짜 일련번호 (1900 체계)
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000) + 25569;
}

const BUILTIN_FORMATS = {General: 0, '0': 1, '#,##0': 3, '0%': 9};

// 스타일: {b, sz, color, fill:'F3F3F3', bd:{l,r,t,b:'thin:D9D9D9'}, h:'center', v:'center', w:true, nf:'#,##0'}
export class Sheet {
  constructor({name = 'Sheet1', colWidths = [], defaultRowHeight = 15.75, fontName = 'Inter', fontSize = 10} = {}) {
    Object.assign(this, {name, colWidths, defaultRowHeight, fontName, fontSize});
    this.cells = new Map(); this.rowHeights = new Map(); this.merges = []; this.validations = [];
    this.registry = {fonts: [], fills: ['none', 'gray125'], borders: [], numFmts: [], xfs: []};
    this.style({}); // xf 0 = 기본 서식
  }
  #index(list, key) { let i = list.indexOf(key); if (i < 0) { list.push(key); i = list.length - 1; } return i; }
  style(s = {}) {
    const r = this.registry;
    const font = this.#index(r.fonts, JSON.stringify([!!s.b, s.sz || this.fontSize, s.color || '000000']));
    const fill = s.fill ? this.#index(r.fills, s.fill) : 0;
    const border = this.#index(r.borders, JSON.stringify(['l', 'r', 't', 'b'].map(side => s.bd?.[side] || '')));
    let numFmt = 0;
    if (s.nf) numFmt = s.nf in BUILTIN_FORMATS ? BUILTIN_FORMATS[s.nf] : 164 + this.#index(r.numFmts, s.nf);
    return this.#index(r.xfs, JSON.stringify([numFmt, font, fill, border, s.h || '', s.v || '', !!s.w]));
  }
  // value: 문자열·숫자·불리언·null / opts.f: 수식(= 없이) / opts.v: 수식의 계산 결과(캐시)
  set(ref, value, style = {}, opts = {}) {
    const {col, row} = splitRef(ref);
    this.cells.set(`${row}:${col}`, {ref, row, col, value, xf: this.style(style), f: opts.f, v: opts.v});
  }
  fill(range, style) { // 비어 있는 칸에도 서식만 입히기 (이미 값이 있으면 건드리지 않음)
    const [a, b] = range.split(':'), start = splitRef(a), end = splitRef(b || a);
    for (let row = start.row; row <= end.row; row++) for (let col = start.col; col <= end.col; col++) {
      const key = `${row}:${col}`;
      if (!this.cells.has(key)) this.set(`${columnLetter(col)}${row}`, null, style);
    }
  }
  merge(range) { if (!this.merges.includes(range)) this.merges.push(range); }
  rowHeight(row, height) { this.rowHeights.set(row, height); }
  validate(rule) { this.validations.push(rule); }

  #stylesXml() {
    const {fonts, fills, borders, numFmts, xfs} = this.registry;
    const fontXml = fonts.map(key => { const [b, sz, color] = JSON.parse(key); return `<font>${b ? '<b/>' : ''}<sz val="${sz}"/><color rgb="FF${color}"/><name val="${xmlEscape(this.fontName)}"/></font>`; }).join('');
    const fillXml = fills.map(color => color === 'none' || color === 'gray125' ? `<fill><patternFill patternType="${color}"/></fill>` : `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`).join('');
    const sides = {l: 'left', r: 'right', t: 'top', b: 'bottom'};
    const borderXml = borders.map(key => {
      const parts = JSON.parse(key);
      return `<border>${['l', 'r', 't', 'b'].map((side, i) => {
        if (!parts[i]) return `<${sides[side]}/>`;
        const [style, color] = parts[i].split(':');
        return `<${sides[side]} style="${style}"><color rgb="FF${color}"/></${sides[side]}>`;
      }).join('')}<diagonal/></border>`;
    }).join('');
    const alignName = {l: 'left', c: 'center', r: 'right', t: 'top', m: 'center', b: 'bottom'};
    const xfXml = xfs.map(key => {
      const [nf, font, fill, border, h, v, w] = JSON.parse(key);
      const align = h || v || w ? `<alignment${h ? ` horizontal="${alignName[h[0]] || h}"` : ''}${v ? ` vertical="${alignName[v[0]] || v}"` : ''}${w ? ' wrapText="1"' : ''}/>` : '';
      return `<xf numFmtId="${nf}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${align ? ' applyAlignment="1">' + align + '</xf>' : '/>'}`;
    }).join('');
    const fmtXml = numFmts.length ? `<numFmts count="${numFmts.length}">${numFmts.map((code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xmlEscape(code)}"/>`).join('')}</numFmts>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${fmtXml}<fonts count="${fonts.length}">${fontXml}</fonts><fills count="${fills.length}">${fillXml}</fills><borders count="${borders.length}">${borderXml}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfXml}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }

  #cellXml(cell) {
    const s = cell.xf ? ` s="${cell.xf}"` : '';
    const {ref, value, f, v} = cell;
    if (f !== undefined) {
      const cached = v === undefined ? '' : `<v>${xmlEscape(typeof v === 'boolean' ? Number(v) : v)}</v>`;
      const type = typeof v === 'string' ? ' t="str"' : typeof v === 'boolean' ? ' t="b"' : '';
      return `<c r="${ref}"${s}${type}><f>${xmlEscape(f)}</f>${cached}</c>`;
    }
    if (value === null || value === undefined || value === '') return `<c r="${ref}"${s}/>`;
    if (typeof value === 'number') return `<c r="${ref}"${s}><v>${Number.isFinite(value) ? value : 0}</v></c>`;
    if (typeof value === 'boolean') return `<c r="${ref}"${s} t="b"><v>${Number(value)}</v></c>`;
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
  }

  #sheetXml() {
    const cells = [...this.cells.values()].sort((a, b) => a.row - b.row || a.col - b.col);
    const rows = new Map();
    for (const cell of cells) { if (!rows.has(cell.row)) rows.set(cell.row, []); rows.get(cell.row).push(cell); }
    for (const row of this.rowHeights.keys()) if (!rows.has(row)) rows.set(row, []);
    const lastRow = Math.max(1, ...rows.keys()), lastCol = Math.max(1, ...cells.map(c => c.col), this.colWidths.length);
    const rowXml = [...rows.keys()].sort((a, b) => a - b).map(row => {
      const height = this.rowHeights.get(row);
      return `<row r="${row}"${height ? ` ht="${height}" customHeight="1"` : ''}>${rows.get(row).map(cell => this.#cellXml(cell)).join('')}</row>`;
    }).join('');
    const cols = this.colWidths.length ? `<cols>${this.colWidths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>` : '';
    const merges = this.merges.length ? `<mergeCells count="${this.merges.length}">${this.merges.map(range => `<mergeCell ref="${range}"/>`).join('')}</mergeCells>` : '';
    const validations = this.validations.length ? `<dataValidations count="${this.validations.length}">${this.validations.map(rule => {
      const attrs = `type="${rule.type}"${rule.operator ? ` operator="${rule.operator}"` : ''} allowBlank="1" showErrorMessage="1" sqref="${rule.sqref}"`;
      return `<dataValidation ${attrs}><formula1>${xmlEscape(rule.formula1)}</formula1>${rule.formula2 !== undefined ? `<formula2>${xmlEscape(rule.formula2)}</formula2>` : ''}</dataValidation>`;
    }).join('')}</dataValidations>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${columnLetter(lastCol)}${lastRow}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="${this.defaultRowHeight}"/>${cols}<sheetData>${rowXml}</sheetData>${merges}${validations}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  }

  toBytes() {
    const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const files = [
      ['[Content_Types].xml', `${header}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ['_rels/.rels', `${header}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${header}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="${xmlEscape(this.name)}" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${header}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', this.#stylesXml()],
      ['xl/worksheets/sheet1.xml', this.#sheetXml()],
    ];
    return zipStore(files.map(([name, xml]) => ({name, data: encoder.encode(xml)})));
  }
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
