import { monthKey, monthOf } from './format.js';

// A category is the same whatever its case or stray spaces: «Кафе » and «кафе» share one budget.
export const catKey = (s) => String(s ?? '').trim().toLowerCase().replace(/ё/g, 'е');

// Share of a limit at which a budget turns amber.
export const WARN_AT = 80;

// Expenses of one month, summed by category.
export function spentByCategory(transactions, month) {
  const out = new Map();
  transactions.forEach((t) => {
    if (t.kind !== 'expense' || monthKey(t.date) !== month) return;
    const k = catKey(t.category);
    const cur = out.get(k) || { name: t.category.trim(), spent: 0 };
    cur.spent += t.amount;
    out.set(k, cur);
  });
  return out;
}

// Days left in the month, today included; 0 for a past month.
export function daysLeft(month) {
  const cur = monthOf();
  if (month < cur) return 0;
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  if (month > cur) return last;
  return last - new Date().getDate() + 1;
}

// Each budget with what was spent against it in the month.
export function budgetRows(budgets, transactions, month) {
  const spent = spentByCategory(transactions, month);
  const left = daysLeft(month);
  return budgets.map((b) => {
    const s = spent.get(catKey(b.category))?.spent || 0;
    const pct = Math.round((s / b.amount) * 100);
    const rest = b.amount - s;
    return {
      ...b,
      spent: s,
      pct,
      rest,
      tone: pct >= 100 ? 'bad' : pct >= WARN_AT ? 'warn' : 'ok',
      perDay: rest > 0 && left > 0 ? rest / left : 0,
    };
  });
}
