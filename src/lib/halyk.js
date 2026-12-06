// Halyk Bank account statement (PDF «Выписка по счету»): one row per operation —
// «21.11.2025 21.11.2025 Перевод на другую карту -50 000,00 KZT 0,00 -50 200,00 0,00 4003…»
// The description may wrap onto the next lines; those lines carry no dates.

export const isHalyk = (lines) => lines.some((l) => /Народный Банк Казахстана|halykbank/i.test(l));

const N = '-?\\d[\\d \\u00a0]*,\\d{2}';
const ROW = new RegExp(`^(\\d{2})\\.(\\d{2})\\.(\\d{4}) \\d{2}\\.\\d{2}\\.\\d{4} (.*?) ?(${N}) (?:([A-Z]{3}) )?(${N}) (${N}) (${N})(?: \\S+)?(?: \\([A-Z]{3}\\))?$`);
// Table headings and page footers that come between the rows.
const NOT_TEXT = /^(Дата|Сумма|проведения|операции|Выписка по счету|Выписка действительна|Место печати|Всего|KZT )/i;
const num = (s) => Number(s.replace(/[\s ]/g, '').replace(',', '.'));

// What the bank's wording means, and the short note kept for the operation.
const KINDS = [
  [/^Перевод на другую карту/i, 'Перевод', 'Перевод на другую карту', true],
  [/^Операция оплаты у коммерсанта\s*/i, 'Покупка'],
  [/^Снятие денег через банкомат\s*/i, 'Снятие', 'Снятие наличных'],
  [/^Ежемесячная комиссия за обслуживание карточки.*/i, 'Комиссия', 'Комиссия за обслуживание карты'],
  [/^Поступление перевода\s*/i, 'Перевод'],
  [/^OpenAPI перевод на сч[её]т\s*/i, 'Перевод'],
  [/^Поступление на сч[её]т\s*/i, 'Поступление'],
];

export function halykRows(lines) {
  const raw = [];
  for (const line of lines) {
    const m = line.match(ROW);
    if (m) { raw.push({ m, more: [] }); continue; }
    const last = raw[raw.length - 1];
    if (last && last.more.length < 4 && !NOT_TEXT.test(line) && !/^\d{2}\.\d{2}\.\d{4}/.test(line)) last.more.push(line);
  }
  const out = [];
  for (const { m, more } of raw) {
    const [, d, mo, y, desc0, amountS, , inS, outS, feeS] = m;
    const text = [desc0, ...more].join(' ').replace(/\((KZT|USD|EUR)\)/g, ' ').replace(/Regular Charge/i, ' ')
      .replace(/["«»]/g, '').replace(/\s+/g, ' ')
      // A phone number is not worth keeping in a note.
      .replace(/Перевод НПК по номеру телефона\s*\+?\d+,?/i, ' ').replace(/\s+/g, ' ').trim();
    const rule = KINDS.find(([re]) => re.test(text));
    const type = rule ? rule[1] : '';
    const rest = rule ? text.replace(rule[0], '').trim() : text;
    const note = ((rule && rule[2]) || rest || type || 'Операция').slice(0, 200);
    const date = `${y}-${mo}-${d}`;
    const income = num(inS);
    const spent = Math.abs(num(outS));
    const fee = Math.abs(num(feeS));
    const sum = Math.abs(num(amountS));
    if (income > 0) { out.push({ date, kind: 'income', amount: income, type, note, own: false }); continue; }
    const own = !!(rule && rule[3]);
    if (own) {
      // The money itself moves to the person's own card; the bank's charge for it is a real expense.
      out.push({ date, kind: 'expense', amount: sum, type, note, own: true });
      const charge = Math.round((spent - sum + fee) * 100) / 100;
      if (charge > 0) out.push({ date, kind: 'expense', amount: charge, type: 'Комиссия', note: 'Комиссия за перевод', own: false });
      continue;
    }
    const amount = Math.round((spent + fee) * 100) / 100;
    if (amount > 0) out.push({ date, kind: 'expense', amount, type, note, own: false });
  }
  return out.map((r) => ({ ...r, bank: 'halyk' }));
}
