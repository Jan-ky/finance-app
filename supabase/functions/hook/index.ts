// Auto-record: the person's phone posts each bank payment here by itself.
// Android (MacroDroid) sends the text of Kaspi's notification; iPhone (Shortcuts, Wallet automation) sends amount and merchant.
// verify_jwt is off: a phone cannot hold a Supabase session, so the personal secret link (?t=…) identifies the person.
// Without ?t= the same function lets the signed-in app create, show and turn off that link.
import { admin, understand, geminiKey, json, cors, Draft } from '../_shared/core.ts';
import { AiError } from '../_shared/gemini.ts';
import { CATEGORIES } from '../_shared/categories.js';
import { today, tg } from '../_shared/format.js';
import { catKey } from '../_shared/budget.js';

const BOT = Deno.env.get('TELEGRAM_BOT_TOKEN') || '';
const BASE = `${Deno.env.get('SUPABASE_URL')}/functions/v1/hook`;
const sb = admin();

const say = (chat_id: number, text: string, keyboard?: unknown[][]) => fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ chat_id, text, ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}) }),
}).catch(() => null);

const dayText = (d: string) => (d === today() ? 'сегодня' : d.split('-').reverse().slice(0, 2).join('.'));
const kindWord = (k: string) => (k === 'income' ? 'доход' : 'расход');
const catButtons = (kind: string, prefix: string, extra: { text: string; callback_data: string }) => {
  const list = CATEGORIES[kind as 'expense'];
  const rows: unknown[][] = [];
  for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2).map((c, j) => ({ text: c, callback_data: `${prefix}:${i + j}` })));
  rows.push([extra]);
  return rows;
};

const newToken = () => {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  return [...a].map((b) => 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 56]).join('');
};

// Bank notifications that are not a payment: offers, loans, codes.
const PAYMENT = /(покупк|оплат|плат[её]ж|перевод|перевели|пополнен|поступлен|зачислен|списан|снят|возврат|пришл[оа]|получен)/i;
const MONEY = /₸|тг\b|тенге|kzt/i;
const NOT_PAYMENT = /(акци|скидк|%|рассрочк|кредит|розыгрыш|выигра|успейте|узнайте|подключите|код подтверждения|никому не сообщайте)/i;

// «₸330,00», «330.00 KZT», «1 250,5 ₸» → 330 / 1250.5
function toNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return raw > 0 ? raw : null;
  const s = String(raw ?? '').replace(/[\s  ]/g, '').match(/\d[\d.,]*/)?.[0];
  if (!s) return null;
  const m = s.match(/^(.*?)[.,](\d{1,2})$/);
  const n = m ? Number(`${m[1].replace(/[.,]/g, '')}.${m[2]}`) : Number(s.replace(/[.,]/g, ''));
  return n > 0 ? n : null;
}

// Already recorded: same kind, amount and day, and the same payee (or no payee on one side).
async function recorded(userId: string, d: Draft) {
  const { data } = await sb.from('transactions').select('note')
    .eq('user_id', userId).eq('kind', d.kind).eq('amount', d.amount).eq('date', d.date).limit(20);
  return (data || []).some((t) => !t.note || !d.note || catKey(t.note) === catKey(d.note));
}

async function ingest(req: Request, token: string) {
  if (!/^[A-Za-z0-9]{32}$/.test(token)) return json({ ok: false, error: 'Ссылка неверная.' }, 404);
  const { data: hook } = await sb.from('user_hooks').select('user_id').eq('token', token).maybeSingle();
  if (!hook) return json({ ok: false, error: 'Ссылка отключена. Создайте новую в Настройках приложения.' }, 404);
  const userId = hook.user_id as string;

  const raw = (await req.text()).slice(0, 4000);
  let text = '';
  let fromWallet = false;
  try {
    const o = JSON.parse(raw);
    if (o && typeof o === 'object') {
      const amount = toNumber(o.amount);
      if (amount) {
        fromWallet = true;
        text = `Покупка: ${String(amount).replace('.', ',')} ₸ ${String(o.merchant || '').trim()}`;
      } else {
        text = [o.title, o.text, o.body].filter((x) => typeof x === 'string').join('\n');
      }
    } else text = raw;
  } catch { text = raw; }
  text = text.trim().slice(0, 2000);

  if (!text) return json({ ok: false, skipped: 'пустое сообщение' });
  if (!fromWallet && (!PAYMENT.test(text) || !MONEY.test(text) || NOT_PAYMENT.test(text))) {
    return json({ ok: true, skipped: 'это не похоже на оплату или перевод' });
  }

  await sb.from('user_hooks').update({ last_used_at: new Date().toISOString() }).eq('user_id', userId);

  // Free rules first; the person's Gemini key only if the rules could not name a category.
  let d = await understand(sb, userId, { text }, '');
  if (d?.amount && !d.category) {
    const key = await geminiKey(sb, userId);
    if (key) {
      try { d = (await understand(sb, userId, { text }, key)) || d; } catch (e) { if (!(e instanceof AiError)) throw e; }
    }
  }
  if (!d?.amount) return json({ ok: true, skipped: 'не нашёл сумму' });

  const { data: chat } = await sb.from('tg_chats').select('chat_id').eq('user_id', userId).maybeSingle();
  const chatId = BOT && chat ? Number(chat.chat_id) : 0;
  const what = `${kindWord(d.kind)} ${tg(d.amount)}${d.note ? ` · ${d.note}` : ''}`;

  // The same payment may also have been forwarded to the bot by hand: ask instead of recording it twice.
  if (await recorded(userId, d)) {
    if (!chatId) return json({ ok: true, skipped: 'уже записано' });
    const { data: draft } = await sb.from('tg_drafts').insert({ user_id: userId, payload: d }).select('id').single();
    await say(chatId, `🤖 Пришла оплата: ${what} за ${dayText(d.date)}.\nПохоже, она уже записана. Записать ещё раз?`, [[
      { text: '➕ Записать ещё раз', callback_data: `a:${draft!.id}` },
      { text: '✖️ Не записывать', callback_data: `x:${draft!.id}` },
    ]]);
    return json({ ok: true, asked: 'похоже на повтор' });
  }

  const category = d.category || 'Другое';
  const row = { user_id: userId, kind: d.kind, amount: d.amount, category, date: d.date, note: d.note || '', auto: true };
  const { data: tx, error } = await sb.from('transactions').insert(row).select('id').single();
  if (error) { console.error(error); return json({ ok: false, error: 'Не получилось сохранить.' }, 500); }

  if (chatId) {
    if (d.category) {
      await say(chatId, `🤖 Записал автоматически: ${kindWord(d.kind)} ${tg(d.amount)}\n${[category, d.note, dayText(d.date)].filter(Boolean).join(' · ')}`,
        [[{ text: '🏷 Категория', callback_data: `c:${tx.id}` }, { text: '↩️ Отменить', callback_data: `u:${tx.id}` }]]);
    } else {
      await say(chatId, `🤖 Записал автоматически: ${what} · ${dayText(d.date)}\nПока в «Другое». Выберите категорию — в следующий раз подставлю сам:`,
        catButtons(d.kind, `s:${tx.id}`, { text: '↩️ Отменить запись', callback_data: `u:${tx.id}` }));
    }
  }
  return json({ ok: true, recorded: { kind: d.kind, amount: d.amount, category, note: d.note } });
}

async function manage(req: Request) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await sb.auth.getUser(jwt);
  if (!user) return json({ error: 'Войдите в приложение заново.' }, 401);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty */ }

  if (body.action === 'new') {
    const token = newToken();
    const { error } = await sb.from('user_hooks').upsert({ user_id: user.id, token, created_at: new Date().toISOString(), last_used_at: null });
    if (error) { console.error(error); return json({ error: 'Не получилось создать ссылку. Попробуйте ещё раз.' }, 500); }
    return json({ url: `${BASE}?t=${token}`, last_used_at: null });
  }
  if (body.action === 'off') {
    await sb.from('user_hooks').delete().eq('user_id', user.id);
    return json({ url: null });
  }
  const { data } = await sb.from('user_hooks').select('token,last_used_at').eq('user_id', user.id).maybeSingle();
  return json({ url: data ? `${BASE}?t=${data.token}` : null, last_used_at: data?.last_used_at || null });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const token = new URL(req.url).searchParams.get('t');
  try {
    return token !== null ? await ingest(req, token) : await manage(req);
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: 'Что-то пошло не так на сервере.' }, 500);
  }
});
