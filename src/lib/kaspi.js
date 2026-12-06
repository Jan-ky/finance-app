import { guessCategory } from './parse.js';
import { addDays } from './format.js';

// Kaspi Gold statement (PDF): one row per operation —
// «05.11.25   - 1 500,00 ₸   Покупка   MAGNUM CASH&CARRY».
// The file is read here, in the browser; only the rows the person keeps are sent to the server.

// Text of a PDF, line by line: pieces at the same height are one line, left to right.
export async function pdfLines(file) {
  const pdfjs = await import('pdfjs-dist');
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const lines = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n);
    const { items } = await page.getTextContent();
    const rows = [];
    for (const it of items) {
      if (!it.str?.trim()) continue;
      const y = it.transform[5];
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) { row = { y, parts: [] }; rows.push(row); }
      row.parts.push({ x: it.transform[4], s: it.str });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) lines.push(r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ').replace(/\s+/g, ' ').trim());
  }
  return lines;
}

const ROW = /^(\d{2})\.(\d{2})\.(\d{2}|\d{4})\s+([+\-−–])\s*(\d[\d   ]*(?:[.,]\d{1,2})?)\s*(?:₸|т|KZT)?\s*(.*)$/i;
// Money moved between the person's own accounts is neither spending nor income.
const OWN = /(депозит|между своими|сво(й|его|ей|их) (сч|карт)|на свой)/i;
// Money from another bank's card is the person's income arriving there first, so it stays income.
// A bank fee is spent money, even when its text mentions another bank.
const FEE = /комисси/i;
// «Айдар С.», «Aliya K.»: a person, so a transfer — not a purchase.
const PERSON = /^[A-ZА-ЯЁӘҒҚҢӨҰҮҺІƏ][a-zа-яёәғқңөұүһіə]+ [A-ZА-ЯЁӘҒҚҢӨҰҮҺІƏ]\.?$/;

// The dates the statement covers, from its heading «за период с 01.11.25 по 30.11.25»; else from its rows.
export function kaspiPeriod(lines, rows) {
  const d = (x) => { const [dd, mm, yy] = x.split('.'); return `${yy.length === 2 ? `20${yy}` : yy}-${mm}-${dd}`; };
  for (const line of lines) {
    const m = line.match(/с\s+(\d{2}\.\d{2}\.\d{2,4})\s+по\s+(\d{2}\.\d{2}\.\d{2,4})/i);
    if (m) return { from: d(m[1]), to: d(m[2]) };
  }
  const dates = rows.map((r) => r.date).sort();
  return dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null;
}

// Rows of the statement; anything that is not an operation (headers, totals, balance) is skipped.
export function kaspiRows(lines) {
  const out = [];
  for (const line of lines) {
    const m = line.match(ROW);
    if (!m) continue;
    const [, d, mo, y, sign, num, restRaw] = m;
    const amount = Number(num.replace(/[\s  ]/g, '').replace(',', '.'));
    if (!(amount > 0)) continue;
    const rest = restRaw.replace(/^(₸|т)\s*/, '').trim();
    const t = rest.match(/^(Покупка|Пополнение|Перевод|Снятие|Платеж|Платёж|Оплата|Возврат|Разное|Бонусы|Бонус)(?![а-яё])\s*(.*)$/i);
    const type = t ? t[1] : '';
    const details = (t ? t[2] : rest).trim();
    out.push({
      date: `${y.length === 2 ? `20${y}` : y}-${mo}-${d}`,
      kind: sign === '+' ? 'income' : 'expense',
      amount: Math.round(amount * 100) / 100,
      type,
      note: (details || type).slice(0, 200),
      own: OWN.test(rest) && !FEE.test(rest),
      bank: 'kaspi',
    });
  }
  return out;
}

const FROM_OTHER_BANK = /с карты (другого|др\.) банка/i;
const BANKS = { kaspi: 'Kaspi', halyk: 'Halyk', freedom: 'Freedom' };
// How a Kaspi transfer to or from that bank's card reads.
const OTHER_NOTE = { halyk: /halyk|народн/i, freedom: /freedom/i };
export const bankName = (b) => BANKS[b] || b;

// Each statement row against what is already recorded. One recorded operation answers for one row only,
// so two coffees at the same price on one day stay two. Same day first, then a day either side.
export function matchRows(rows, transactions) {
  const pool = transactions.map((t) => ({ t, used: false }));
  // The seller is not compared: Apple Pay, the bot and the statement spell it differently.
  // Another bank's statement is other money: a 200 ₸ fee at Halyk is not a 200 ₸ purchase on Kaspi that day.
  const find = (r, date) => pool.find((p) => !p.used && (!p.t.bank || p.t.bank === r.bank) && p.t.kind === r.kind && Number(p.t.amount) === r.amount && p.t.date === date);
  const seen = rows.map(() => null);
  const twin = rows.map(() => null);
  // A move between the person's own cards shows in both statements. Money sent from another bank to Kaspi
  // is a transfer out there and «С карты другого банка» here; money sent from Kaspi to that bank is
  // «На карту Freedom…» here and a top-up there. It is counted once, in that bank's statement, so the Kaspi copy goes.
  rows.forEach((r, i) => {
    if (!r.own || r.bank === 'kaspi') return;
    const kaspiSide = r.kind === 'expense'
      ? (t) => t.kind === 'income' && FROM_OTHER_BANK.test(t.note || '')
      : (t) => t.kind === 'expense' && (OTHER_NOTE[r.bank] || /$^/).test(t.note || '');
    const look = (date) => pool.find((p) => !p.used && p.t.bank === 'kaspi' && kaspiSide(p.t) && Number(p.t.amount) === r.amount && p.t.date === date);
    const hit = look(r.date) || look(addDays(r.date, 1)) || look(addDays(r.date, -1));
    if (hit) { hit.used = true; twin[i] = hit.t; }
  });
  // The other way round: that bank's statement is already in, so a Kaspi «С карты другого банка» is a move between own accounts.
  const span = (pick) => { const ds = transactions.filter(pick).map((t) => t.date).sort(); return ds.length ? [ds[0], addDays(ds[ds.length - 1], 1)] : null; };
  const inSpan = (s, d) => !!s && d >= s[0] && d <= s[1];
  const other = span((t) => t.bank && t.bank !== 'kaspi');
  const byBank = Object.fromEntries(Object.keys(OTHER_NOTE).map((b) => [b, span((t) => t.bank === b)]));
  // A Kaspi transfer to that bank's card, once that bank's statement is in, is a move between own cards.
  const toOwnCard = (r) => r.kind === 'expense' && Object.entries(OTHER_NOTE).some(([b, re]) => re.test(r.note) && inSpan(byBank[b], r.date));
  for (const pass of [0, 1]) {
    rows.forEach((r, i) => {
      if (seen[i] || r.own) return;
      const hit = pass === 0 ? find(r, r.date) : (find(r, addDays(r.date, -1)) || find(r, addDays(r.date, 1)));
      if (hit) { hit.used = true; seen[i] = hit.t; }
    });
  }
  return rows.map((r, i) => {
    let { category } = guessCategory(r.note, r.kind, transactions, `${r.type} ${r.note}`);
    if (!category && PERSON.test(r.note)) category = 'Переводы';
    const own = r.own || (r.bank === 'kaspi' && ((r.kind === 'income' && FROM_OTHER_BANK.test(r.note) && inSpan(other, r.date)) || toOwnCard(r)));
    return { ...r, own, id: i, category, recorded: seen[i], twin: twin[i] };
  });
}
