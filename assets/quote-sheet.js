// 맞춤 견적 → 엑셀(.xlsx). 구글 시트 [원본] 견적서의 Master 탭 양식을 그대로 따릅니다.
//   · 1~14행(A:M) = 고정 머리말: 제목 / 수신·공급자 / 견적명·날짜·유효기간 / 최종 견적 / 계약 기간 / 구역 제목
//   · 15행부터 = 고른 서비스에 따라 줄 수가 달라지는 표 (분류별 소계) → 공급가액·부가세·총액·비고가 그만큼 아래로 밀립니다.
import {Sheet, excelDate} from './xlsx.js';
import {VAT_RATE} from './custom-quote-core.js';

const G = 'thin:D9D9D9', K = 'medium:000000', O = 'thin:FF9900', BK = 'thin:000000';
const GRAY = 'F3F3F3', YELLOW = 'FFF2CC';
const WON = '₩#,##0;[Red](₩#,##0)';
// 템플릿 열 너비 (G 는 체크박스 대신 TRUE/FALSE 글자가 보이도록 3.5 → 7.5 로 넓힘)
const COL_WIDTHS = [3.63, 12.75, 8.88, 36.25, 3.75, 9.88, 7.5, 13.0, 3.5, 13.38, 3.5, 17.88, 4.38];
export const COMPANY = {registration: '225-81-27534', name: '주식회사 굿먼데이', ceo: '송승훈', email: 'Hello@GoodMonday.me'};
const NOTES = [
  '※ 수량·개월수와 단가는 브랜드별로 협의해 확정합니다. 월 항목의 기간은 견적 상단의 계약 개월수와 연동되며 항목별로 조정할 수 있습니다.',
  '※ 광고 매체비, 인플루언서·배송 등 실비와 성과 수수료는 합의한 기준에 따라 정산합니다.',
  '※ 별도 체결한 계약서의 조건을 적용합니다.',
];
export const VALIDITY = '견적일로부터 14일';
// 엑셀 비고란과 화면 ‘견적 세부내용’이 같은 문구를 쓰도록 한 곳에서 만듭니다.
export function quoteNotes(quote) {
  const notes = [...NOTES];
  if (quote.lines.some(l => l.skuLinked)) notes.push(`※ SKU 기준 항목은 견적 작성 시 입력한 SKU 수(${quote.sku}개)를 기준으로 계산했습니다.`);
  return notes;
}
const GRID = {l: G, r: G, t: G, b: G};
const centered = (extra = {}) => ({h: 'center', v: 'center', ...extra});

const displayWidth = text => [...text].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 0x2E7F ? 2 : 1), 0);
function rowHeightFor(text, columns = 46) {
  const lines = text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(displayWidth(line) / columns)), 0);
  return Math.max(28.5, lines * 14.5 + 10);
}

// 구글 시트 템플릿 수식과 같은 규칙 (엑셀 호환 함수로 변환): 체크 해제 → "-", 숫자 단가 → 수량×단가, 글자 단가 → 별도 정산/포함/단가 확정
const amountFormula = row => `IF(NOT(G${row}),"-",IF(ISNUMBER(J${row}),IF(AND(ISNUMBER(H${row}),H${row}>0),H${row}*J${row},"수량 입력"),IF(J${row}="","단가 입력",IF(OR(ISNUMBER(SEARCH("실비",J${row})),ISNUMBER(SEARCH("%",J${row})),ISNUMBER(SEARCH("별도",J${row}))),"별도 정산",IF(OR(ISNUMBER(SEARCH("포함",J${row})),ISNUMBER(SEARCH("해당 티어",J${row}))),"포함","단가 확정")))))`;

function columnHeader(sheet, row, {first}) {
  const base = {b: true, fill: GRAY, ...centered(), bd: {l: G, r: G, t: first ? K : G, b: G}};
  sheet.set(`B${row}`, '번 호', base);
  sheet.set(`C${row}`, '분 류', base);
  sheet.set(`D${row}`, '항 목', base); sheet.fill(`E${row}:F${row}`, base); sheet.merge(`D${row}:F${row}`);
  sheet.set(`G${row}`, '체크', base);
  sheet.set(`H${row}`, '수량/개월수', base); sheet.set(`I${row}`, '', base);
  sheet.set(`J${row}`, '단 가', base); sheet.set(`K${row}`, '', base);
  sheet.set(`L${row}`, '금액 (VAT 별도)', base);
  sheet.rowHeight(row, 28.5);
}

export function buildQuoteSheet(quote, {date = new Date(), customer = quote.customer || ''} = {}) {
  const sheet = new Sheet({name: '견적서', colWidths: COL_WIDTHS});

  // ── 1~5행 제목 ──
  sheet.set('B2', '견 적 서', {b: true, sz: 24, ...centered()}); sheet.fill('B2:L4', {}); sheet.merge('B2:L4');
  [15, 15, 15, 15, 27.75].forEach((h, i) => sheet.rowHeight(i + 1, h));

  // ── 6~9행 수신/공급자 (표 전체 위는 굵은 검정선, 아래도 굵은 검정선) ──
  const edges = row => ({...GRID, ...(row === 6 ? {t: K} : {}), ...(row === 9 ? {b: K} : {})});
  const label = (row, style = {}) => ({b: true, fill: GRAY, ...centered(), bd: edges(row), ...style});
  const value = (row, style = {}) => ({...centered(), bd: edges(row), ...style});
  const put = (row, ref, text, kind, style = {}, range = null, opts = {}) => {
    const cellStyle = kind === 'label' ? label(row, style) : value(row, style);
    sheet.set(ref, text, cellStyle, opts);
    if (range) { sheet.fill(range, cellStyle); sheet.merge(range); }
  };
  put(6, 'B6', '수　신', 'label');
  put(6, 'C6', customer, 'value', {}, 'C6:D6');
  for (const r of [6, 7, 8, 9]) put(r, `E${r}`, r === 6 ? '공\n급\n자' : null, 'label', {w: true});
  sheet.merge('E6:E9');
  put(6, 'F6', '사업자등록번호', 'label', {}, 'F6:G6');
  put(6, 'H6', COMPANY.registration, 'value', {}, 'H6:L6');
  put(7, 'B7', '견 적 명', 'label');
  put(7, 'C7', quote.title, 'value', {b: true, w: true}, 'C7:D7');
  put(7, 'F7', '상 호 명', 'label', {}, 'F7:G7');
  put(7, 'H7', COMPANY.name, 'value', {}, 'H7:I7');
  put(7, 'J7', '대 표 자', 'label', {}, 'J7:K7');
  put(7, 'L7', COMPANY.ceo, 'value');
  put(8, 'B8', '견적 날짜', 'label');
  put(8, 'C8', excelDate(date), 'value', {nf: 'yyyy-mm-dd'}, 'C8:D8');
  put(8, 'F8', '주　소', 'label', {}, 'F8:G8');
  put(8, 'H8', '', 'value', {w: true}, 'H8:L8');
  put(9, 'B9', '유효 기간', 'label');
  put(9, 'C9', VALIDITY, 'value', {}, 'C9:D9');
  put(9, 'F9', '담당자 연락처', 'label', {}, 'F9:G9');
  put(9, 'H9', '', 'value', {}, 'H9:I9');
  put(9, 'J9', '담당자 이메일', 'label', {}, 'J9:K9');
  put(9, 'L9', COMPANY.email, 'value', {sz: 8, w: true});
  [28.5, quote.title.length > 24 ? 42 : 28.5, 28.5, 28.5, 28.5].forEach((h, i) => sheet.rowHeight(6 + i, h));
  sheet.merge('B10:L10');

  // ── 본문 표 (15행~): 위치를 먼저 계산해야 11행(최종 견적) 수식이 합계 칸을 가리킬 수 있습니다 ──
  const rows = [];            // 어디에 무엇을 놓을지 순서대로 기록
  let row = 15, number = 0;
  const subtotalCells = [], checkRanges = [], qtyRanges = [];
  quote.sections.forEach((section, index) => {
    if (index > 0) { rows.push({kind: 'gap', row}); row += 1; rows.push({kind: 'title', row, text: section.title}); row += 1; }
    rows.push({kind: 'header', row, first: index === 0}); row += 1;
    for (const group of section.groups) {
      const start = row;
      for (const line of group.lines) { rows.push({kind: 'line', row, line, no: ++number, groupStart: start, group}); row += 1; }
      rows.push({kind: 'subtotal', row, start, end: row - 1, group}); subtotalCells.push(`L${row}`); row += 1;
    }
  });
  const supplyRow = row, vatRow = row + 1, totalRow = row + 2, noteRow = row + 3;
  const supplyFormula = subtotalCells.length ? `SUM(${subtotalCells.join(',')})` : '0';

  // 11~14행
  const rule = row => ({...GRID, t: K, b: K});
  sheet.set('B11', '최종 견적', {b: true, fill: GRAY, ...centered(), bd: rule()});
  const finalText = `${Math.round(quote.totals.supply).toLocaleString('en-US')}원 (VAT 미포함)`;
  const finalStyle = {b: true, ...centered({w: true}), bd: rule()};
  sheet.set('C11', null, finalStyle, {f: `TEXT(L${supplyRow},"#,##0")&"원 (VAT 미포함)"`, v: finalText}); sheet.fill('D11:L11', finalStyle); sheet.merge('C11:L11');
  sheet.set('B12', '계약 기간', {b: true, fill: GRAY, ...centered(), bd: rule()});
  const monthsStyle = {b: true, ...centered(), nf: '0"개월"', bd: rule()};
  sheet.set('C12', quote.months, monthsStyle); sheet.fill('D12:L12', monthsStyle); sheet.merge('C12:L12');
  sheet.set('B13', '체크한 항목을 합산합니다. 월 운영 항목은 계약 개월수와 연동되며, 범위 단가는 브랜드별로 확정합니다.', {sz: 9, h: 'right', v: 'center', w: true}); sheet.merge('B13:L13');
  const firstTitle = quote.sections[0]?.title || '글로벌 마케팅';
  sheet.set('B14', firstTitle, {b: true, fill: YELLOW, ...centered()}); sheet.fill('C14:L14', {fill: YELLOW}); sheet.merge('B14:L14');
  [38.25, 28.5, 28.5, 28.5].forEach((h, i) => sheet.rowHeight(11 + i, h));
  sheet.rowHeight(10, 28.5);

  // 표 그리기
  for (const item of rows) {
    const r = item.row;
    if (item.kind === 'gap') { sheet.rowHeight(r, 15); continue; }
    if (item.kind === 'title') {
      sheet.set(`B${r}`, item.text, {b: true, fill: YELLOW, ...centered(), bd: {b: BK}}); sheet.fill(`C${r}:L${r}`, {fill: YELLOW, bd: {b: BK}}); sheet.merge(`B${r}:L${r}`);
      sheet.rowHeight(r, 29.25); continue;
    }
    if (item.kind === 'header') { columnHeader(sheet, r, {first: item.first}); continue; }
    if (item.kind === 'subtotal') {
      const style = {fill: GRAY, h: 'right', v: 'center', bd: {t: O, b: O}};
      sheet.set(`B${r}`, '소계', style); sheet.fill(`C${r}:K${r}`, style); sheet.merge(`B${r}:K${r}`);
      sheet.set(`L${r}`, null, {...style, b: true, nf: WON}, {f: `SUM(L${item.start}:L${item.end})`, v: item.group.subtotal});
      sheet.rowHeight(r, 23.25); continue;
    }
    const {line, no, group, groupStart} = item;
    const text = line.title; // 견적서에는 서비스 이름만 적습니다(설명·구성·혜택 문구는 넣지 않음).
    const first = r === groupStart, count = group.lines.length;
    sheet.set(`B${r}`, no, {...centered(), bd: GRID});
    if (first) sheet.set(`C${r}`, group.label, {fill: YELLOW, ...centered({w: true}), bd: GRID});
    else sheet.set(`C${r}`, '', {fill: YELLOW, ...centered({w: true}), bd: GRID});
    if (first && count > 1) sheet.merge(`C${r}:C${r + count - 1}`);
    sheet.set(`D${r}`, text, {...centered({w: true}), bd: GRID}); sheet.fill(`E${r}:F${r}`, {bd: GRID}); sheet.merge(`D${r}:F${r}`);
    sheet.set(`G${r}`, true, {...centered(), bd: GRID}); checkRanges.push(`G${r}`);
    const linkedToMonths = line.unit === '개월' && !line.overridden && line.qty === quote.months;
    sheet.set(`H${r}`, linkedToMonths ? null : line.qty, {...centered(), nf: '#,##0', bd: GRID}, linkedToMonths ? {f: '$C$12', v: line.qty} : {});
    qtyRanges.push(`H${r}`);
    sheet.set(`I${r}`, '×', {...centered(), bd: GRID});
    if (typeof line.unitPrice === 'number') sheet.set(`J${r}`, line.unitPrice, {h: 'right', v: 'center', w: true, nf: WON, bd: GRID});
    else sheet.set(`J${r}`, line.priceText, {h: 'right', v: 'center', w: true, bd: GRID});
    sheet.set(`K${r}`, '=', {...centered(), bd: GRID});
    sheet.set(`L${r}`, null, {h: 'right', v: 'center', w: true, nf: WON, bd: {l: G, t: G, b: G}}, {f: amountFormula(r), v: line.amount});
    sheet.rowHeight(r, rowHeightFor(text));
  }

  // ── 합계 ──
  const sumStyle = {h: 'right', v: 'center', bd: {b: G}};
  const money = {h: 'right', v: 'center', nf: WON, bd: {l: G, t: G, b: G}};
  sheet.set(`B${supplyRow}`, '공급가액 (VAT 별도)', sumStyle); sheet.fill(`C${supplyRow}:K${supplyRow}`, sumStyle); sheet.merge(`B${supplyRow}:K${supplyRow}`);
  sheet.set(`L${supplyRow}`, null, money, {f: supplyFormula, v: quote.totals.supply});
  sheet.set(`B${vatRow}`, '부가세 (VAT)', sumStyle); sheet.fill(`C${vatRow}:I${vatRow}`, sumStyle); sheet.merge(`B${vatRow}:I${vatRow}`);
  sheet.set(`J${vatRow}`, VAT_RATE, {...centered(), nf: '0%'}); sheet.set(`K${vatRow}`, '=', centered());
  sheet.set(`L${vatRow}`, null, money, {f: `ROUND(L${supplyRow}*J${vatRow},0)`, v: quote.totals.vat});
  sheet.set(`B${totalRow}`, '총액 (VAT 포함)', sumStyle); sheet.fill(`C${totalRow}:K${totalRow}`, sumStyle); sheet.merge(`B${totalRow}:K${totalRow}`);
  sheet.set(`L${totalRow}`, null, money, {f: `SUM(L${supplyRow}:L${vatRow})`, v: quote.totals.total});
  [supplyRow, vatRow, totalRow].forEach(r => sheet.rowHeight(r, 26.25));

  const notes = quoteNotes(quote);
  const noteText = notes.join('\n');
  sheet.set(`B${noteRow}`, '비고 및 특이사항', {b: true, fill: GRAY, ...centered({w: true}), bd: {b: K}}); sheet.fill(`C${noteRow}:C${noteRow}`, {fill: GRAY, bd: {b: K}}); sheet.merge(`B${noteRow}:C${noteRow}`);
  sheet.set(`D${noteRow}`, noteText, {h: 'left', v: 'top', w: true, bd: {b: K}}); sheet.fill(`E${noteRow}:L${noteRow}`, {bd: {b: K}}); sheet.merge(`D${noteRow}:L${noteRow}`);
  sheet.rowHeight(noteRow, Math.max(82.5, notes.length * 28 + 8));

  // ── 입력 확인(드롭다운·숫자만) ──
  if (checkRanges.length) sheet.validate({type: 'list', sqref: checkRanges.join(' '), formula1: '"TRUE,FALSE"'});
  if (qtyRanges.length) sheet.validate({type: 'decimal', operator: 'greaterThanOrEqual', sqref: ['C12', ...qtyRanges].join(' '), formula1: '0'});
  sheet.validate({type: 'decimal', operator: 'between', sqref: `J${vatRow}`, formula1: '0', formula2: '1'});
  sheet.layout = {supplyRow, vatRow, totalRow, noteRow, lastRow: noteRow};
  return sheet;
}

export function buildQuoteXlsx(quote, options) { return buildQuoteSheet(quote, options).toBytes(); }
