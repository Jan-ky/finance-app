import { catKey } from './budget.js';
import { today, addDays } from './format.js';

// Turns a phrase («расход на кофе 5000 тг») or a bank message
// («Покупка: 330 ₸ IP ASANOV A.A. Доступно: 673,33 ₸») into a draft operation.
// Everything runs in the browser; nothing is sent anywhere.

const CUR = '(?:₸|тг\\.?|тенге|kzt|т\\.?(?![а-яё]))';
const BALANCE = /(доступно|баланс|остаток|available|balance)\s*:?\s*$/i;
const LABEL = /(покупка|оплата|платеж|платёж|списание|сумма|перевод|пополнение|зачисление|поступление|расход|доход|трата)[^\d\n]{0,20}$/i;

const INCOME = /(^|[^а-яё])(доход|зарплат|зп(?![а-яё])|получил|пришл[оа]|пополнени|поступлени|зачислени|перевод от|возврат|кэшбэк|кешбэк|cashback|аванс|преми[яи])/i;

// Words that say how money moved, not where: dropped from the comment.
const NOISE = [
  /(^|\s)(расходы?|траты?|потратил[аи]?|купил[аи]?|оплатил[аи]?|заплатил[аи]?|покупка|оплата|платеж|платёж|списание|сумма|доходы?|получил[аи]?|пополнение|зачисление|поступление|перевод|вам|пришл[оа]|перевели|получено)(?=[\s:.,!-]|$)/gi,
  /(^|\s)(сегодня|вчера|позавчера)(?=[\s,.!]|$)/gi,
  /(^|\s)(на|в|во|за|по|для|с|со|из|от)(?=\s|$)/gi,
  /(^|\s)(kaspi\.kz|kaspi gold|kaspi|каспи|карт[аыойу]+|счёт|счет)(?=[\s:.,]|$)/gi,
  /[*•]\s?\d{2,4}/g,
];

// Shop and word stems → category. Checked in order; the first hit wins.
const WORDS = {
  expense: [
    ['Наличные', ['банкомат', 'снятие налич']],
    ['Кафе и рестораны', ['кофе', 'кафе', 'coffee', 'cafe', 'кофейн', 'ресторан', 'restaurant', 'starbucks', 'бургер', 'burger', 'kfc', 'mcdonald', 'макдон', 'пицц', 'pizza', 'суши', 'sushi', 'шаурм', 'донер', 'doner', 'обед', 'ужин', 'завтрак', 'чайхан', 'столов', 'glovo', 'wolt', 'chocofood', 'доставк еды']],
    ['Продукты', ['продукт', 'magnum', 'магнум', 'small', 'смолл', 'galmart', 'галмарт', 'анвар', 'anvar', 'супермаркет', 'гипермаркет', 'minimarket', 'минимаркет', 'magazin', 'аппарат самообслуживания', 'market', 'маркет', 'ашан', 'auchan', 'arbuz', 'арбуз', 'airba', 'хлеб', 'молоко', 'овощ', 'фрукт', 'мясо', 'магазин']],
    ['Транспорт', ['такси', 'taxi', 'yandex go', 'яндекс го', 'uber', 'indrive', 'индрайв', 'бензин', 'азс', 'заправ', 'helios', 'sinooil', 'qazaq oil', 'автобус', 'onay', 'онай', 'парковк', 'parking', 'avtobys', 'kaspi travel', 'aviata', 'chocotravel', 'проезд', 'поезд', 'авиабилет', 'air astana', 'scat', 'fly arystan']],
    ['Жильё и коммунальные', ['аренд', 'квартир', 'коммунал', 'электроэнерг', 'свет', 'отоплен', 'жкх', 'оси ', 'алсеко', 'алматыэнерго', 'водоканал']],
    ['Связь и интернет', ['связь', 'интернет', 'beeline', 'билайн', 'kcell', 'tele2', 'теле2', 'altel', 'алтел', 'kazakhtelecom', 'казахтелеком', 'мобильн']],
    ['Здоровье', ['аптек', 'apteka', 'pharm', 'лекарств', 'таблет', 'врач', 'клиник', 'clinic', 'стоматолог', 'анализ', 'invitro', 'europharma', 'биосфера']],
    ['Одежда', ['одежд', 'обувь', 'кроссовк', 'zara', 'lc waikiki', 'waikiki', 'befree', 'adidas', 'nike', 'футболк', 'куртк', 'джинс']],
    ['Дом', ['ikea', 'икеа', 'леруа', 'мебель', 'посуд', 'sulpak', 'сулпак', 'technodom', 'технодом', 'mechta', 'мечта', 'бытов', 'хозтовар']],
    ['Развлечения', ['кино', 'kino', 'cinema', 'chaplin', 'kinopark', 'кинопарк', 'театр', 'концерт', 'steam', 'playstation', 'боулинг', 'караоке', 'karaoke', 'ticketon', 'kassir']],
    ['Подписки', ['подписк', 'netflix', 'spotify', 'youtube', 'apple.com', 'icloud', 'яндекс плюс', 'chatgpt', 'openai', 'claude', 'anthropic', 'google one']],
    ['Образование', ['курс', 'книг', 'обучен', 'школ', 'университет', 'вузы и колледж', 'репетитор', 'udemy', 'coursera']],
    ['Подарки', ['подар', 'цвет']],
  ],
  income: [
    ['Наличные', ['в kaspi терминале', 'в kaspi банкомате', 'внесение налич']],
    ['Зарплата', ['зарплат', 'зп', 'аванс', 'преми']],
    ['Подработка', ['подработ', 'фриланс', 'заказ']],
    ['Проценты и кэшбэк', ['кэшбэк', 'кешбэк', 'cashback', 'бонус', 'процент', 'депозит', 'вознагражден']],
    ['Подарки', ['подар']],
  ],
};

// A stem counts only at the start of a word: «бар» must not hit «барбер».
const hits = (text, stem) => new RegExp(`(^|[^a-zа-яё])${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text);

// Spaces as wide as what they replace, so positions in the text stay put.
const blank = (s, re) => s.replace(re, (m) => ' '.repeat(m.length));

function findAmount(text) {
  // Dates and times look like numbers; hide them first.
  let s = hideDates(text);
  s = blank(s, /\b\d{1,2}:\d{2}(:\d{2})?\b/g);
  s = blank(s, /[*•]\s?\d{2,6}/g); // card endings like *1234

  const re = /(\d{1,3}(?:[   ]\d{3})+|\d+)(?:[.,](\d{1,2}))?(?!\d)/g;
  const found = [];
  let m;
  while ((m = re.exec(s))) {
    const before = s.slice(Math.max(0, m.index - 40), m.index).split('\n').pop();
    const after = s.slice(re.lastIndex, re.lastIndex + 12);
    if (BALANCE.test(before)) continue;
    let value = Number(m[1].replace(/\D/g, '') + (m[2] ? `.${m[2]}` : ''));
    let end = re.lastIndex;
    const mult = after.match(/^\s?(тыс\.?|тысяч[аи]?|к|k)(?![a-zа-яё])/i);
    if (mult) { value *= 1000; end += mult[0].length; }
    const cur = s.slice(end).match(new RegExp(`^\\s?${CUR}`, 'i'));
    if (cur) end += cur[0].length;
    let score = 0;
    if (cur) score += 3;
    if (LABEL.test(before)) score += 2;
    if (m[1].length >= 9 && !cur) score -= 5; // long bare digit runs are ids, not sums
    found.push({ value, start: m.index, end, score });
  }
  if (!found.length) return null;
  return found.reduce((best, f) => (f.score > best.score ? f : best));
}

// Dates written without a year: «05.12», «5/12», «5 декабря», «5 дек».
const SHORT_DATE = /(^|[^\d.,])(\d{1,2})[./](\d{2})(?![\d.,])(?!\s?(?:₸|тг|тенге|kzt))/gi;
const WORD_DATE = /(^|[^\d])(\d{1,2})\s+(январ[ья]|феврал[ья]|марта?|апрел[ья]|ма[йя]|июн[ья]|июл[ья]|августа?|сентябр[ья]|октябр[ья]|ноябр[ья]|декабр[ья]|янв|фев|мар|апр|авг|сент?|окт|ноя|дек)\.?(?![а-яё])/gi;
const MONTH = ['янв', 'фев', 'мар', 'апр', 'ма', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const monthOfWord = (w) => MONTH.findIndex((k) => w.toLowerCase().startsWith(k)) + 1;
const two = (n) => String(n).padStart(2, '0');

// The latest such day not after `base`: «28.12» written in January is last December.
function withYear(day, month, base) {
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null;
  const y = Number(base.slice(0, 4));
  let s = `${y}-${two(month)}-${two(day)}`;
  if (s > base) s = `${y - 1}-${two(month)}-${two(day)}`;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null;
}

// Every written date replaced by spaces, so it is not taken for a sum or kept in the comment.
function hideDates(text) {
  let s = blank(text, /\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b/g);
  s = s.replace(WORD_DATE, (m, pre) => pre + ' '.repeat(m.length - pre.length));
  return s.replace(SHORT_DATE, (m, pre, d, mo) => (withYear(Number(d), Number(mo), '9999-12-31') ? pre + ' '.repeat(m.length - pre.length) : m));
}

// `base` is the day the entry was made: today in the app, the message's day in the bot.
function findDate(text, base) {
  if (/(^|[^а-яё])позавчера/i.test(text)) return addDays(base, -2);
  if (/(^|[^а-яё])вчера/i.test(text)) return addDays(base, -1);
  const m = text.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})\b/);
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    const iso = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime()) && iso <= base) return iso;
  }
  for (const w of text.matchAll(WORD_DATE)) {
    const iso = withYear(Number(w[2]), monthOfWord(w[3]), base);
    if (iso) return iso;
  }
  for (const w of text.matchAll(SHORT_DATE)) {
    const iso = withYear(Number(w[2]), Number(w[3]), base);
    if (iso) return iso;
  }
  return base;
}

function findNote(text, amount) {
  let s = amount ? text.slice(0, amount.start) + ' '.repeat(amount.end - amount.start) + text.slice(amount.end) : text;
  // The balance clause and the rest of its line say nothing about the purchase.
  s = s.replace(/(доступно|баланс|остаток|available|balance)\s*:?[^\n]*/gi, ' ');
  s = hideDates(s).replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ');
  s = s.replace(new RegExp(`(^|\\s)${CUR}(?=\\s|$|[.,])`, 'gi'), ' ');
  NOISE.forEach((re) => { s = s.replace(re, ' '); });
  s = s.replace(/\s+/g, ' ').replace(/^[\s:;,.—–-]+|[\s:;,—–-]+$/g, '').trim();
  return s.length > 1 ? (s.charAt(0).toUpperCase() + s.slice(1)).slice(0, 200) : '';
}

// The category this seller had last time, so a once-picked category sticks.
export function remembered(note, kind, transactions) {
  const key = catKey(note);
  if (key.length < 2) return '';
  const past = transactions
    .filter((t) => t.kind === kind && t.note && t.category)
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const same = past.find((t) => catKey(t.note) === key)
    || past.find((t) => { const k = catKey(t.note); return k.length >= 4 && key.length >= 4 && (k.includes(key) || key.includes(k)); });
  return same ? same.category.trim() : '';
}

// «IP …», «ИП …», «ТОО …»: a registered seller's name, which says nothing about what it sells.
export const isSellerName = (note) => /^(ip|ип|too|тоо|llp|ооо|чп)[\s.]/i.test(note.trim());

// The seller's category from last time, else one named by a known word (Magnum → Продукты).
export function guessCategory(note, kind, transactions = [], raw = note) {
  const mem = remembered(note, kind, transactions);
  if (mem) return { category: mem, source: 'memory' };
  const hay = ` ${String(raw).toLowerCase()} `;
  const hit = WORDS[kind].find(([, stems]) => stems.some((st) => hits(hay, st)));
  return hit ? { category: hit[0], source: 'words' } : { category: '', source: '' };
}

export function parseEntry(text, transactions = [], base = today()) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const amount = findAmount(raw);
  const kind = INCOME.test(raw) ? 'income' : 'expense';
  const note = findNote(raw, amount);
  const date = findDate(raw, base);

  const { category, source } = guessCategory(note, kind, transactions, raw);
  return { kind, amount: amount ? amount.value : null, note, date, category, source, seller: !category && isSellerName(note) };
}
