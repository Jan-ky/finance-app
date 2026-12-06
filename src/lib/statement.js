import { kaspiRows, kaspiPeriod } from './kaspi.js';
import { isHalyk, halykRows } from './halyk.js';
import { isFreedom, freedomRows } from './freedom.js';

// Which bank a statement is from, and its operations in one shape:
// { date, kind, amount, type, note, own, bank }. Only text is read; nothing leaves the device here.
export function readStatement(lines) {
  if (isHalyk(lines)) {
    const rows = halykRows(lines);
    return { bank: 'halyk', rows, period: kaspiPeriod(lines, rows) };
  }
  if (isFreedom(lines)) {
    const rows = freedomRows(lines);
    return { bank: 'freedom', rows, period: kaspiPeriod(lines, rows) };
  }
  const rows = kaspiRows(lines);
  return { bank: 'kaspi', rows, period: kaspiPeriod(lines, rows) };
}
