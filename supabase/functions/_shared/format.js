// Server copy of the few date helpers parse.js and budget.js need, in Kazakhstan time (the server runs in UTC).
const ZONE = 'Asia/Almaty';
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());
// The Kazakhstan day of a Unix time in seconds (Telegram's message date).
export const dayOf = (unix) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date(unix * 1000));
export const addDays = (s, n) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
export const monthKey = (s) => s.slice(0, 7);
export const monthOf = () => today().slice(0, 7);
const num = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
export const tg = (v) => `${num.format(v)} ₸`;
