export const SHEET_ID = '1ZTMNFVlRzYNNPVlv6gaKygb7oi2-6jbk5MrBJ0exwJE';
export const SHEET_GID = '1688265588';
export const SOURCE_COLUMNS = 'A,B,C,D,E,F,G,H,I,J,K,L,M,O,P,Q,R,S,T';

export function numeric(value) {
  if (value === '' || value == null) return null;
  const number = typeof value === 'number' ? value : Number(String(value).replaceAll(',', '').replace(/[₩원\s]/g, ''));
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function projectedRowsToServices(rows) {
  const services = [];
  const codes = new Set();
  for (const row of rows) {
    const id = String(row[0] ?? '').trim();
    if (!/^[A-Z]{2}-\d{2}(?:-\d+)?$/.test(id)) continue;
    if (codes.has(id)) throw new Error('중복 서비스 코드');
    codes.add(id);
    const existingPrice = numeric(row[8]);
    const newPrice = numeric(row[18]);
    const rawRate = row[9];
    let rate = typeof rawRate === 'string' && rawRate.includes('%') ? numeric(rawRate.replace('%', '')) : numeric(rawRate);
    if (rate !== null && typeof rawRate === 'string' && rawRate.includes('%')) rate /= 100;
    if (rate !== null && (rate < 0 || rate > 1)) throw new Error('유효하지 않은 요율');
    services.push({
      id, category: String(row[1] ?? '').trim(), type: String(row[2] ?? '').trim(),
      title: String(row[3] ?? '').trim(), group: String(row[4] ?? '').trim(),
      option: String(row[5] ?? '').trim(), billing: String(row[6] ?? '').trim(),
      unit: String(row[7] ?? '').trim(), price: newPrice ?? existingPrice, rate,
      rateBasis: String(row[10] ?? '').trim(), condition: String(row[11] ?? '').trim(),
      parentIds: String(row[12] ?? '').split(',').map(x => x.trim()).filter(Boolean),
      tiers: row.slice(13, 18).map(x => ['포함', '택1'].includes(x) ? x : ''),
    });
  }
  if (!services.length) throw new Error('서비스 데이터가 없습니다');
  return services;
}

function groupingKey(service) {
  if (service.group !== 'AD-03') return service.group || service.id;
  const channel = service.option.replace(/\s+\d+$/, '').trim();
  return `${service.group}:${channel}`;
}

export function groupServices(services) {
  const groups = new Map();
  for (const service of services) {
    const key = groupingKey(service);
    if (!groups.has(key)) groups.set(key, {
      id: key, title: service.title + (service.group === 'AD-03' ? ` · ${service.option.replace(/\s+\d+$/, '')}` : ''),
      category: service.category, type: service.type, options: [],
    });
    groups.get(key).options.push(service);
  }
  return [...groups.values()];
}

export function filterGroups(groups, {category = '전체', tier = 'all', query = ''} = {}) {
  const needle = query.trim().normalize('NFKC').toLocaleLowerCase();
  return groups.flatMap(group => {
    if (category !== '전체' && group.category !== category) return [];
    const options = tier === 'all' ? group.options : group.options.filter(option => option.tiers[Number(tier) - 1]);
    if (!options.length) return [];
    const haystack = [group.title, group.category, group.type, ...options.flatMap(o => [o.id, o.option, o.billing, o.condition])].join(' ').normalize('NFKC').toLocaleLowerCase();
    return needle && !haystack.includes(needle) ? [] : [{...group, options}];
  });
}

export function won(value) {
  return `${new Intl.NumberFormat('ko-KR', {maximumFractionDigits: 2}).format(value / 10000)}만원`;
}

function flatRange(numbers) {
  const min = Math.min(...numbers), max = Math.max(...numbers);
  return min === max ? won(min) : `${new Intl.NumberFormat('ko-KR', {maximumFractionDigits: 2}).format(min / 10000)}–${won(max)}`;
}

function percentageRange(numbers) {
  const min = Math.min(...numbers) * 100, max = Math.max(...numbers) * 100;
  const format = n => new Intl.NumberFormat('ko-KR', {maximumFractionDigits: 2}).format(n);
  return min === max ? `${format(min)}%` : `${format(min)}–${format(max)}%`;
}

export function priceSummary(options) {
  const billings = new Set(options.map(o => o.billing));
  if (billings.size === 1 && billings.has('상위 항목에 포함')) return {text: '상위 서비스에 포함', unit: '', note: '해당 서비스 계약 시 제공 · 별도 중복 과금 없음', kind: 'text'};
  if (billings.size === 1 && billings.has('티어 기본 제공')) return {text: '티어 기본 제공', unit: '', note: '해당 티어의 제공 범위를 확인해 주세요', kind: 'text'};
  if (billings.size === 1 && billings.has('실비')) return {text: '실비 별도', unit: '', note: '실제 발생 비용 기준', kind: 'text'};
  if (billings.size === 1 && billings.has('별도 계약')) return {text: '별도 협의', unit: '', note: '진행 방식과 계약 조건에 따라 산정', kind: 'text'};
  const rates = options.map(o => o.rate).filter(n => n != null);
  if (rates.length === options.length) {
    const extra = billings.has('실비 + 수수료');
    return {text: `${extra ? '실비 + ' : ''}${percentageRange(rates)}`, unit: '', note: [...new Set(options.map(o => o.rateBasis).filter(Boolean))].join(' / '), kind: 'rate'};
  }
  const prices = options.map(o => o.price).filter(n => n != null);
  if (prices.length !== options.length) return {text: prices.length ? `${won(Math.min(...prices))}부터 · 별도 문의` : '별도 문의', unit: '', note: '업무 범위와 진행 조건에 따라 산정', kind: 'text'};
  const sample = options[0];
  const unit = sample.billing === '월 정액' ? `/ ${sample.unit === '국가·월' ? '국가·월' : '월'}` : sample.billing === '단위당' ? `/ ${sample.unit}` : '';
  const startingAt = options.some(o => /이 금액부터|상한 없음/.test(o.condition));
  return {text: flatRange(prices) + (startingAt ? '부터' : ''), unit, note: sample.billing === '일회성' ? '일회성 비용' : sample.billing === '월 정액' ? '월 단위 운영 비용' : sample.billing === '단위당' ? `${sample.unit} 단위 과금` : sample.billing, kind: 'price'};
}

export function tierStatus(options, tier) {
  const states = options.map(o => o.tiers[tier - 1]).filter(Boolean);
  if (!states.length) return '';
  return states.includes('택1') ? '선택' : '제공';
}

export function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
}

export function googleResponseToServices(response) {
  if (response?.status !== 'ok' || !Array.isArray(response.table?.rows)) throw new Error('시트 읽기 실패');
  return projectedRowsToServices(response.table.rows.map(row => row.c.map(cell => cell?.v ?? '')));
}
