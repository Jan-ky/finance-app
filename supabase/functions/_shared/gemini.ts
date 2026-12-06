// Calls Google's Gemini API with the person's own key. Nothing here is stored.
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
// The alias follows Google's current Flash model; the fixed name is a fallback.
// When one is overloaded, the next is tried; the lite model is the least busy.
const MODELS = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest'];

export class AiError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

const KEY_BAD = 'Google не принял ключ Gemini. Проверьте его в Настройках приложения.';
const LIMIT = 'Бесплатный лимит Gemini на сейчас исчерпан. Попробуйте через минуту или запишите текстом.';
const DOWN = 'Gemini сейчас перегружен и не отвечает. Попробуйте через пару минут или запишите текстом.';

// true: the key works; false: Google refused it.
export async function checkKey(key: string): Promise<boolean> {
  const r = await fetch(`${BASE}/models?pageSize=1`, { headers: { 'x-goog-api-key': key } });
  if (r.ok) return true;
  if (r.status === 400 || r.status === 401 || r.status === 403) return false;
  if (r.status === 429) return true; // valid key, just busy
  throw new AiError('down', DOWN);
}

export type Media = { mime: string; data: string }; // data: base64

export type Extracted = {
  found: boolean; kind: 'expense' | 'income'; amount: number; merchant: string;
  category: string; date: string; heard: string;
};

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    found: { type: 'BOOLEAN', description: 'true, если в записи есть денежная операция с суммой' },
    kind: { type: 'STRING', enum: ['expense', 'income'] },
    amount: { type: 'NUMBER', description: 'Сумма операции в тенге; 0, если суммы нет' },
    merchant: { type: 'STRING', description: 'Магазин, получатель или источник, как написано; коротко' },
    category: { type: 'STRING', description: 'Одна категория строго из списка или пустая строка' },
    date: { type: 'STRING', description: 'Дата операции YYYY-MM-DD, если видна или названа; иначе пустая строка' },
    heard: { type: 'STRING', description: 'Для голосового: что сказано, дословно; иначе пустая строка' },
  },
  required: ['found', 'kind', 'amount', 'merchant', 'category', 'date', 'heard'],
};

function prompt(categories: { expense: string[]; income: string[] }, today: string, text: string) {
  return [
    'Ты помощник личного учёта денег в Казахстане, валюта — тенге (₸, тг, KZT).',
    'Тебе дают одно из: фразу человека, уведомление банка (Kaspi, Halyk и др.), фото чека, скриншот или голосовое сообщение.',
    'Найди ОДНУ операцию и верни JSON по схеме.',
    'Правила:',
    '- amount — итог операции или чека («Итого», «Покупка», «К оплате»). Никогда не бери баланс: «Доступно», «Остаток», «Баланс».',
    '- kind: income — зарплата, пополнение, поступление, перевод ко мне, возврат, кэшбэк; иначе expense.',
    '- merchant — название магазина или получателя как есть (например «IP ASANOV A.A.», «Magnum»); для фразы — о чём трата («кофе»).',
    `- category — строго одна из списка расходов: ${categories.expense.join(', ')}; или доходов: ${categories.income.join(', ')}.`,
    '  Если по чеку видны товары — выбирай по товарам. Если есть только имя ИП/ТОО и ничего не понятно — пустая строка, не угадывай.',
    `- date — только если дата есть в записи или сказано «вчера»/«позавчера»; сегодня ${today}.`,
    '- Если суммы нет — found=false.',
    text ? `Запись:\n${text}` : 'Запись — во вложении.',
  ].join('\n');
}

export async function extract(
  key: string,
  input: { text?: string; media?: Media },
  categories: { expense: string[]; income: string[] },
  today: string,
): Promise<Extracted> {
  const parts: unknown[] = [{ text: prompt(categories, today, input.text || '') }];
  if (input.media) parts.push({ inline_data: { mime_type: input.media.mime, data: input.media.data } });
  // Thinking makes the answer slower and is not needed to read a receipt; turned off where the model allows it.
  const body = (think: boolean) => JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0,
      ...(think ? {} : { thinkingConfig: { thinkingBudget: 0 } }),
    },
  });

  let limited = false; // free quotas are per model, so a busy one does not end the search
  for (const model of MODELS) {
    for (const think of [false, true]) {
      let r: Response;
      const t0 = Date.now();
      try {
        r = await fetch(`${BASE}/models/${model}:generateContent`, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: body(think), signal: AbortSignal.timeout(25_000),
        });
      } catch {
        console.error('gemini', model, 'no answer in 25 s');
        break;
      }
      if (r.status === 404) break; // try the next model
      if (r.status === 429) { limited = true; break; }
      if (r.status === 400 || r.status === 401 || r.status === 403) {
        const t = await r.text();
        if (!think && r.status === 400 && /thinking/i.test(t)) continue; // this model insists on thinking
        if (/API_KEY|PERMISSION|api key/i.test(t) || r.status !== 400) throw new AiError('key', KEY_BAD);
        console.error('gemini 400', t.slice(0, 500));
        throw new AiError('input', 'Gemini не смог прочитать это вложение. Попробуйте другое фото или напишите текстом.');
      }
      // Overloaded («high demand») or failing: another model usually answers.
      if (!r.ok) { console.error('gemini', model, r.status, (await r.text()).slice(0, 200)); break; }
      const j = await r.json();
      console.log(`gemini ${model} thinking=${think} ${Date.now() - t0}ms`); // timing only, no content
      const out = j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || '';
      try { return JSON.parse(out); } catch { throw new AiError('down', DOWN); }
    }
  }
  throw limited ? new AiError('limit', LIMIT) : new AiError('down', DOWN);
}
