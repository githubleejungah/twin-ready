// 표시 형식만
export const usd = (v) => (v === null || v === undefined ? '—' : `$${Math.round(v).toLocaleString('ko-KR')}`);
export const krw = (v) => (v === null || v === undefined ? '—' : `${Math.round(v).toLocaleString('ko-KR')}원`);
export const pct = (v, d = 1) => (v === null || v === undefined ? '—' : `${(v * 100).toFixed(d)}%`);
export const won억 = (v) => {
  if (v === null || v === undefined) return '—';
  if (Math.abs(v) >= 1e8) return `${(v / 1e8).toFixed(2)}억 원`;
  if (Math.abs(v) >= 1e4) return `${Math.round(v / 1e4).toLocaleString('ko-KR')}만 원`;
  return `${Math.round(v)}원`;
};
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
