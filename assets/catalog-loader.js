// 맞춤 견적 페이지용 데이터 불러오기: 저장된 스냅샷(data/catalog.json)을 먼저 보여주고, 구글 시트가 열리면 최신 값으로 바꿉니다.
// (estimate.html 의 quote.js 와 같은 방식이며, 시트 연결 규칙은 catalog.js 의 SHEET_ID / SHEETS 를 공유합니다.)
import {SHEET_ID, SHEETS, buildCatalog, parseTierSheet, validateCatalog, parseCSV} from './catalog.js';

export async function loadSnapshot(base = '') {
  const response = await fetch(`${base}data/catalog.json`, {cache: 'no-cache'});
  if (!response.ok) throw Error('저장된 견적 읽기 실패');
  return validateCatalog(await response.json());
}

export async function loadLiveCatalog(timeoutMs = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const tables = await Promise.all(SHEETS.map(async sheet => {
      const url = new URL(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/export`);
      url.searchParams.set('format', 'csv'); url.searchParams.set('gid', sheet.gid); url.searchParams.set('_', Date.now());
      const response = await fetch(url, {cache: 'no-store', credentials: 'omit', signal: controller.signal});
      if (!response.ok || !response.headers.get('content-type')?.includes('text/csv')) throw Error(`${sheet.name}: 시트 연결 실패`);
      return [sheet.name, parseCSV(await response.text())];
    }));
    return buildCatalog(Object.fromEntries(tables));
  } finally { clearTimeout(timer); controller.abort(); }
}

// 메인 페이지용: 티어 이름·설명만 필요해서 [M]TIER 시트 하나만 읽어 옵니다 (5개 시트를 모두 받지 않아요).
export async function loadLiveTiers(timeoutMs = 8000) {
  const sheet = SHEETS.find(s => s.name === '[M]TIER');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = new URL(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/export`);
    url.searchParams.set('format', 'csv'); url.searchParams.set('gid', sheet.gid); url.searchParams.set('_', Date.now());
    const response = await fetch(url, {cache: 'no-store', credentials: 'omit', signal: controller.signal});
    if (!response.ok || !response.headers.get('content-type')?.includes('text/csv')) throw Error(`${sheet.name}: 시트 연결 실패`);
    return parseTierSheet(parseCSV(await response.text()));
  } finally { clearTimeout(timer); controller.abort(); }
}
