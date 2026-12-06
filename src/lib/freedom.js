// Freedom Bank card statement (PDF «Выписка по карте»): one row per operation —
// «04.12.2026 -12,637.00 ₸ KZT Платеж /услугу/продукты/товар заказ».
// The «Детали» column wraps over several lines, centred on the row: about as many lines above it as below.

export const isFreedom = (lines) => lines.some((l) => /Фридом Банк|bankffin\.kz/i.test(l));

const ROW = /^(\d{2})\.(\d{2})\.(\d{4}) ([+-])([\d,]+\.\d{2}) (₸|\$) ([A-Z]{3}) (Платеж по кредиту|Пополнение|Платеж|Перевод|Покупка|Снятие|Погашение|Другое)\s*(.*)$/;
// A row whose amount slipped onto the next line: «08.12.2025 KZT Перевод …» + «+3,463.44 ₸».
const DATE_ONLY = /^(\d{2}\.\d{2}\.\d{4}) ([A-Z]{3}) (.*)$/;
const AMOUNT_ONLY = /^([+-][\d,]+\.\d{2}) (₸|\$)$/;
const NOT_TEXT = /^(Подлинность справки|просканировав|https?:|Дата Сумма Валюта)/i;
const HEADER = /^Дата Сумма Валюта/i;
// Lines that open the details of the next operation, never the end of the one before.
const START = /^(ТОО|ИП|АО|Пополнение\.|Перевод валюты|Возмещение|Дата и время)/;

const num = (s) => Number(s.replace(/,/g, ''));
// Account and phone numbers never go into a note.
const scrub = (s) => s.replace(/KZ\w{14,}/g, ' ').replace(/\+?7\d{9,10}/g, ' ').replace(/\s+/g, ' ').trim();

// «Серіков Айдар Болатұлы» → «Айдар С.», the way Kaspi writes a person.
function person(raw) {
  const w = raw.replace(/\s+\.$/, '').trim().split(/\s+/);
  if (w.length >= 3) return `${w[1]} ${w[0][0]}.`; // Surname Name Patronymic
  return w.join(' ');
}

// What the details say, as a short note; own: money between the person's own cards.
function describe(type, text) {
  if (/Перевод валюты/i.test(text)) return { note: 'Обмен валюты (USD → KZT)' };
  if (type === 'Пополнение' && /(из другого Банка|с карты на карту)/i.test(text)) {
    return { note: /CASPKZKA/.test(text) ? 'Пополнение с Kaspi' : 'Перевод с карты на карту', own: true };
  }
  const back = text.match(/Возврат денег за заказ\s+\d*\s*(.+)$/i);
  if (back) return { note: `Возврат: ${back[1].trim()}` };
  if (/^Пополнение\.?$/i.test(text)) return { note: 'Вознаграждение на остаток' };
  const firm = text.match(/(?:ТОО|ИП|АО)\s*"([^"]+)"/);
  if (firm) return { note: firm[1].replace(/\s*\(.*$/, '').trim() };
  const gift = text.match(/^(.+?)\s*Безвозмездный\s+перевод/i);
  if (gift) return { note: person(gift[1]) };
  if (/Возмещение за QR/i.test(text)) return { note: 'QR-оплата' };
  if (/Списание со сч[её]та/i.test(text)) return { note: 'Списание с карты по терминалу', own: true };
  if (/Отмена покупки/i.test(text)) return { note: 'Отмена покупки' };
  return { note: scrub(text).slice(0, 120) || type };
}

export function freedomRows(lines) {
  // Only the table: the summary above it has amounts too.
  const start = lines.findIndex((l) => HEADER.test(l));
  const body = [];
  for (let i = start + 1; start >= 0 && i < lines.length; i += 1) {
    const l = lines[i];
    if (NOT_TEXT.test(l)) continue;
    const d = l.match(DATE_ONLY);
    const a = d && lines[i + 1]?.match(AMOUNT_ONLY);
    if (d && a) { body.push(`${d[1]} ${a[1]} ${a[2]} ${d[2]} ${d[3]}`); i += 1; continue; }
    body.push(l);
  }

  const rows = [];
  let pending = [];
  for (const l of body) {
    const m = l.match(ROW);
    if (m) { rows.push({ m, above: pending, below: [] }); pending = []; continue; }
    const last = rows[rows.length - 1];
    // The previous row takes back as many lines below as it had above, until a new operation starts.
    if (last && !pending.length && last.below.length < last.above.length && !START.test(l)) last.below.push(l);
    else pending.push(l);
  }

  const out = [];
  for (const { m, above, below } of rows) {
    const [, d, mo, y, sign, amountS, , cur, type, rest] = m;
    if (cur !== 'KZT') continue;
    const amount = Math.round(num(amountS) * 100) / 100;
    if (!(amount > 0)) continue;
    const text = [...above, rest, ...below].join(' ').replace(/\s+/g, ' ').trim();
    const { note, own = false } = describe(type, text);
    out.push({ date: `${y}-${mo}-${d}`, kind: sign === '+' ? 'income' : 'expense', amount, type, note: note.slice(0, 200), own, bank: 'freedom' });
  }
  return out;
}
