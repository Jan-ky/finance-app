import { monthOf, shiftMonth, parse, iso, today, cap, monthYear } from './format.js';

// A stretch of days the screens show: { mode, from, to }, dates as 'YYYY-MM-DD', both ends included.
// mode: month | 3m | 6m | year | custom. The preset ones end on the month they are anchored to.
export const MODES = [['month', 'Месяц'], ['3m', '3 мес'], ['6m', 'Полгода'], ['year', 'Год'], ['custom', 'Свой']];
const LEN = { month: 1, '3m': 3, '6m': 6 };

const lastDay = (key) => { const [y, m] = key.split('-').map(Number); return iso(new Date(y, m, 0)); };

// The preset period that ends with the month `key` (for a year: that calendar year).
export function makePeriod(mode, key = monthOf()) {
  if (mode === 'year') { const y = key.slice(0, 4); return { mode, from: `${y}-01-01`, to: `${y}-12-31` }; }
  if (mode === 'custom') return { mode, from: `${shiftMonth(key, -2)}-01`, to: today() };
  return { mode, from: `${shiftMonth(key, 1 - LEN[mode])}-01`, to: lastDay(key) };
}

export const defaultPeriod = () => makePeriod('month');

// The same kind of period one step back or forward.
export function shiftPeriod(p, dir) {
  if (p.mode === 'year') return makePeriod('year', `${Number(p.from.slice(0, 4)) + dir}-01`);
  if (p.mode === 'custom') return p;
  return makePeriod(p.mode, shiftMonth(p.to.slice(0, 7), dir * LEN[p.mode]));
}

// Switching the kind keeps the end month: «Ноябрь» → «3 мес» shows сентябрь–ноябрь.
export const switchMode = (p, mode) => (mode === 'custom' ? { mode, from: p.from, to: p.to } : makePeriod(mode, p.to.slice(0, 7) > monthOf() ? monthOf() : p.to.slice(0, 7)));

export const inPeriod = (date, p) => date >= p.from && date <= p.to;
export const isFuture = (p) => p.to >= today();

const short = (s) => parse(s).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).replace(' г.', '');
const mon = (key, year) => parse(`${key}-01`).toLocaleDateString('ru-RU', year ? { month: 'short', year: 'numeric' } : { month: 'short' }).replace(' г.', '').replace('.', '');

// «Ноябрь 2025», «Сен – ноя 2025», «2025 год», «5 сент. 2025 – 30 нояб. 2025»
export function periodLabel(p) {
  if (p.mode === 'month') return cap(monthYear(p.from.slice(0, 7)));
  if (p.mode === 'year') return `${p.from.slice(0, 4)} год`;
  if (p.mode === 'custom') return `${short(p.from)} – ${short(p.to)}`;
  const a = p.from.slice(0, 7);
  const b = p.to.slice(0, 7);
  return cap(`${mon(a, a.slice(0, 4) !== b.slice(0, 4))} – ${mon(b, true)}`);
}

// Months the period touches, oldest first: ['2025-09', '2025-10', '2025-11'].
export function monthsOf(p) {
  const out = [];
  for (let k = p.from.slice(0, 7); k <= p.to.slice(0, 7); k = shiftMonth(k, 1)) out.push(k);
  return out;
}
