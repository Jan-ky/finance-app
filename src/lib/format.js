// Money, dates and words. Dates travel as 'YYYY-MM-DD' strings in local time.

const num = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const num2 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const tg = (v) => `${num.format(Math.round(v))} ₸`;
export const tg2 = (v) => `${num2.format(v)} ₸`;
export const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${tg(Math.abs(v))}`;
// Short form for chart axes: 1,2 млн ₸, 350 тыс ₸
export const tgShort = (v) => {
  const a = Math.abs(v);
  if (a >= 1e6) return `${(v / 1e6).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} млн`;
  if (a >= 1e3) return `${Math.round(v / 1e3).toLocaleString('ru-RU')} тыс`;
  return num.format(v);
};

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
export const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
export const monthKey = (s) => s.slice(0, 7);
export const monthOf = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const shiftMonth = (key, n) => { const [y, m] = key.split('-').map(Number); return monthOf(new Date(y, m - 1 + n, 1)); };

export const dayLong = (s) => parse(s).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
export const dayFull = (s) => parse(s).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
export const monthName = (key) => parse(`${key}-01`).toLocaleDateString('ru-RU', { month: 'long' });
export const monthYear = (key) => parse(`${key}-01`).toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }).replace(' г.', '');
export const monthShort = (key) => parse(`${key}-01`).toLocaleDateString('ru-RU', { month: 'short' }).replace('.', '');
// «декабря» (итог декабря) and «декабре» (в декабре)
export const monthGen = (key) => parse(`${key}-01`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }).replace(/^\d+\s*/, '');
export const monthIn = (key) => { const n = monthName(key); return /[ьй]$/.test(n) ? `${n.slice(0, -1)}е` : `${n}е`; };
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Relative day for lists: «сегодня», «завтра», «вчера», else «5 декабря»
export function dayRel(s) {
  const t = today();
  if (s === t) return 'сегодня';
  if (s === addDays(t, 1)) return 'завтра';
  if (s === addDays(t, -1)) return 'вчера';
  return dayLong(s);
}

export const time = (t) => (t ? t.slice(0, 5) : '');

// Russian plural: plural(3, ['дело', 'дела', 'дел'])
export function plural(n, [one, few, many]) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

export const initials = (name) =>
  name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
