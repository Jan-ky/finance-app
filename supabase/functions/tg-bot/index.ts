// Telegram webhook: text, forwarded bank messages, receipt photos and voice → operations in the person's account.
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';
import { admin, understand, geminiKey, webhookSecret, Draft } from '../_shared/core.ts';
import { AiError } from '../_shared/gemini.ts';
import { CATEGORIES } from '../_shared/categories.js';
import { today, tg, dayOf } from '../_shared/format.js';
import { catKey } from '../_shared/budget.js';

const BOT = Deno.env.get('TELEGRAM_BOT_TOKEN') || '';
const APP = 'https://finance-app-gray-ten.vercel.app';
const sb = admin();

const api = (method: string, body: unknown) => fetch(`https://api.telegram.org/bot${BOT}/${method}`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}).then((r) => r.json());
const say = (chat_id: number, text: string, keyboard?: unknown[][]) =>
  api('sendMessage', { chat_id, text, ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}) });
const edit = (chat_id: number, message_id: number, text: string, keyboard?: unknown[][]) =>
  api('editMessageText', { chat_id, message_id, text, reply_markup: { inline_keyboard: keyboard || [] } });

const HELP = [
  'Пишите или пересылайте мне траты — я запишу их в «Мои финансы».',
  '',
  'Примеры:',
  '• кофе 1500',
  '• вчера такси 2400',
  '• 5 декабря обед 3000 или 05.12 обед 3000 — за другой день',
  '• зарплата 350 тыс',
  '• перешлите SMS или push банка: «Покупка: 330 ₸ IP … Доступно: …»',
  '• фото чека или скриншот, голосовое сообщение — нужен ваш ключ Gemini (Настройки в приложении)',
  '',
  'После записи можно сменить категорию или отменить.',
].join('\n');

const dayText = (d: string) => (d === today() ? 'сегодня' : d.split('-').reverse().slice(0, 2).join('.'));
const summary = (t: { kind: string; amount: number | null; category: string; note: string; date: string }) =>
  `✅ Записал ${t.kind === 'income' ? 'доход' : 'расход'} ${tg(Number(t.amount))}\n${[t.category, t.note, dayText(t.date)].filter(Boolean).join(' · ')}`;
const txButtons = (id: string) => [[{ text: '🏷 Категория', callback_data: `c:${id}` }, { text: '↩️ Отменить', callback_data: `u:${id}` }]];
const catButtons = (kind: string, prefix: string, extra: { text: string; callback_data: string }) => {
  const list = CATEGORIES[kind as 'expense'];
  const rows: unknown[][] = [];
  for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2).map((c, j) => ({ text: c, callback_data: `${prefix}:${i + j}` })));
  rows.push([extra]);
  return rows;
};

async function userOf(chatId: number): Promise<string | null> {
  const { data } = await sb.from('tg_chats').select('user_id').eq('chat_id', chatId).maybeSingle();
  return data?.user_id || null;
}

async function link(chatId: number, code: string, from: { username?: string; first_name?: string }) {
  const { data } = await sb.from('tg_links').select('user_id').eq('code', code).gt('expires_at', new Date().toISOString()).maybeSingle();
  if (!data) return say(chatId, 'Ссылка устарела или уже использована. В приложении откройте Настройки → Telegram и нажмите «Подключить» ещё раз.');
  await sb.from('tg_chats').delete().or(`chat_id.eq.${chatId},user_id.eq.${data.user_id}`);
  await sb.from('tg_chats').insert({ chat_id: chatId, user_id: data.user_id });
  await sb.from('tg_links').delete().eq('user_id', data.user_id);
  await sb.from('profiles').update({ tg_name: from.username ? `@${from.username}` : from.first_name || 'Telegram' }).eq('user_id', data.user_id);
  return say(chatId, `Готово, бот подключён к вашему аккаунту.\n\n${HELP}`);
}

async function download(fileId: string, mime: string) {
  const f = await api('getFile', { file_id: fileId });
  if (!f.ok) throw new Error('getFile failed');
  const r = await fetch(`https://api.telegram.org/file/bot${BOT}/${f.result.file_path}`);
  return { mime, data: encodeBase64(new Uint8Array(await r.arrayBuffer())) };
}

// Already there: same kind, amount and day, and the same payee (or no payee on one side).
async function recorded(userId: string, d: Draft) {
  const { data } = await sb.from('transactions').select('note')
    .eq('user_id', userId).eq('kind', d.kind).eq('amount', d.amount).eq('date', d.date).limit(20);
  return (data || []).some((t) => !t.note || !d.note || catKey(t.note) === catKey(d.note));
}

async function save(userId: string, d: Draft, category: string) {
  const row = { user_id: userId, kind: d.kind, amount: d.amount, category, date: d.date, note: d.note || '' };
  const { data, error } = await sb.from('transactions').insert(row).select('id').single();
  if (error) { console.error(error); return null; }
  return { ...row, id: data.id as string };
}

async function onMessage(msg: any) {
  if (msg.chat?.type !== 'private') return;
  const chatId = msg.chat.id;
  const text: string = (msg.text || msg.caption || '').trim();

  if (text.startsWith('/start')) {
    const c = text.split(/\s+/)[1];
    if (c) return link(chatId, c, msg.from || {});
    if (await userOf(chatId)) return say(chatId, HELP);
    return say(chatId, `Привет! Я записываю траты в «Мои финансы».\nЧтобы подключить меня, откройте приложение → Настройки → Telegram → «Подключить».\n${APP}/#settings`);
  }

  const userId = await userOf(chatId);
  if (!userId) return say(chatId, `Сначала подключите бот: откройте приложение → Настройки → Telegram → «Подключить».\n${APP}/#settings`);
  if (text === '/help') return say(chatId, HELP);

  let media: { id: string; mime: string; size?: number } | null = null;
  if (msg.photo?.length) { const p = msg.photo[msg.photo.length - 1]; media = { id: p.file_id, mime: 'image/jpeg', size: p.file_size }; }
  else if (msg.document && /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(msg.document.mime_type || '')) media = { id: msg.document.file_id, mime: msg.document.mime_type, size: msg.document.file_size };
  else if (msg.voice) media = { id: msg.voice.file_id, mime: 'audio/ogg', size: msg.voice.file_size };
  else if (msg.audio) media = { id: msg.audio.file_id, mime: msg.audio.mime_type || 'audio/mpeg', size: msg.audio.file_size };
  else if (!text) return say(chatId, 'Пришлите текст, пересланное сообщение банка, фото чека или голосовое.');

  const key = await geminiKey(sb, userId);
  if (media && !key) {
    return say(chatId, `Фото и голосовые я читаю через Gemini, а ключа пока нет.\nДобавьте свой бесплатный ключ в приложении: Настройки → Помощник.\n${APP}/#settings\n\nТекст и SMS банка разбираю и без ключа.`);
  }
  if (media?.size && media.size > 15 * 1024 * 1024) return say(chatId, 'Файл больше 15 МБ — пришлите поменьше.');

  api('sendChatAction', { chat_id: chatId, action: 'typing' });
  // The day of the message, not of its processing; for a forward, the day the original was sent (the bank's push).
  const sent = msg.forward_origin?.date || msg.forward_date || msg.date;
  const base = sent ? dayOf(sent) : today();
  let d: Draft | null;
  try {
    d = await understand(sb, userId, { text, media: media ? await download(media.id, media.mime) : undefined }, key, base);
  } catch (e) {
    if (e instanceof AiError) return say(chatId, e.message);
    throw e;
  }
  const heard = d?.heard ? `Услышал: «${d.heard}»\n` : '';
  if (!d?.amount) return say(chatId, `${heard}Не нашёл сумму. Напишите, например: «кофе 1500» или перешлите сообщение банка.`);

  // The same purchase often arrives twice: as the bank's message and as a screenshot. Ask before recording it again.
  if (await recorded(userId, d)) {
    const { data: draft } = await sb.from('tg_drafts').insert({ user_id: userId, payload: d }).select('id').single();
    const what = `${d.kind === 'income' ? 'доход' : 'расход'} ${tg(d.amount)}${d.note ? ` · ${d.note}` : ''}`;
    return say(chatId, `${heard}Похоже, это уже записано: ${what} за ${dayText(d.date)}.\nЗаписать ещё раз?`, [[
      { text: '➕ Записать ещё раз', callback_data: `a:${draft!.id}` },
      { text: '✖️ Не записывать', callback_data: `x:${draft!.id}` },
    ]]);
  }

  if (d.category) {
    const t = await save(userId, d, d.category);
    if (!t) return say(chatId, 'Не получилось сохранить. Попробуйте ещё раз.');
    return say(chatId, heard + summary(t) + (d.source === 'memory' ? '\n(категория — как в прошлый раз)' : ''), txButtons(t.id));
  }

  const { data: draft } = await sb.from('tg_drafts').insert({ user_id: userId, payload: d }).select('id').single();
  const why = d.seller ? 'По названию ИП не понять, что это. Выберите категорию — в следующий раз подставлю сам.' : 'Какая категория?';
  return say(chatId, `${heard}${d.kind === 'income' ? 'Доход' : 'Расход'} ${tg(d.amount)}${d.note ? ` · ${d.note}` : ''}\n${why}`,
    catButtons(d.kind, `d:${draft!.id}`, { text: '✖️ Не записывать', callback_data: `x:${draft!.id}` }));
}

async function onCallback(q: any) {
  api('answerCallbackQuery', { callback_query_id: q.id });
  const chatId = q.message?.chat?.id;
  const mid = q.message?.message_id;
  if (!chatId) return;
  const userId = await userOf(chatId);
  if (!userId) return;
  const [op, id, idx] = String(q.data || '').split(':');

  if (op === 'd' || op === 'x' || op === 'a') {
    const { data: dr } = await sb.from('tg_drafts').select('payload').eq('id', id).eq('user_id', userId).maybeSingle();
    if (!dr) return edit(chatId, mid, 'Эта запись уже обработана.');
    const d = dr.payload as Draft;
    // «Record again» for an operation with no category yet: ask for it, keeping the draft.
    if (op === 'a' && !d.category) {
      return edit(chatId, mid, `${d.kind === 'income' ? 'Доход' : 'Расход'} ${tg(Number(d.amount))}${d.note ? ` · ${d.note}` : ''}\nКакая категория?`,
        catButtons(d.kind, `d:${id}`, { text: '✖️ Не записывать', callback_data: `x:${id}` }));
    }
    await sb.from('tg_drafts').delete().eq('id', id);
    if (op === 'x') return edit(chatId, mid, 'Хорошо, не записал.');
    const cat = op === 'a' ? d.category : CATEGORIES[d.kind][Number(idx)];
    const t = cat && await save(userId, d, cat);
    if (!t) return edit(chatId, mid, 'Не получилось сохранить. Пришлите ещё раз.');
    return edit(chatId, mid, summary(t), txButtons(t.id));
  }

  const { data: tx } = await sb.from('transactions').select('id,kind,amount,category,note,date').eq('id', id).eq('user_id', userId).maybeSingle();
  if (!tx) return edit(chatId, mid, 'Операция уже удалена.');
  if (op === 'u') {
    await sb.from('transactions').delete().eq('id', id).eq('user_id', userId);
    return edit(chatId, mid, `↩️ Отменил: ${tx.kind === 'income' ? 'доход' : 'расход'} ${tg(Number(tx.amount))}${tx.note ? ` · ${tx.note}` : ''}`);
  }
  if (op === 'c') return edit(chatId, mid, `${summary(tx)}\n\nВыберите категорию:`, catButtons(tx.kind, `s:${id}`, { text: '← Назад', callback_data: `b:${id}` }));
  if (op === 'b') return edit(chatId, mid, summary(tx), txButtons(id));
  if (op === 's') {
    const cat = CATEGORIES[tx.kind as 'expense'][Number(idx)];
    if (!cat) return;
    await sb.from('transactions').update({ category: cat }).eq('id', id).eq('user_id', userId);
    return edit(chatId, mid, summary({ ...tx, category: cat }) + '\n(запомнил)', txButtons(id));
  }
}

// Supabase keeps the function alive for work handed to waitUntil after the response is sent.
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

// Updates already taken, so a retry from Telegram is not recorded twice.
const seen = new Set<number>();

async function handle(u: any) {
  try {
    if (u.callback_query) await onCallback(u.callback_query);
    else if (u.message) await onMessage(u.message);
  } catch (e) {
    console.error(e);
  }
}

Deno.serve(async (req) => {
  if (!BOT || req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== await webhookSecret(BOT)) {
    return new Response('forbidden', { status: 403 });
  }
  let u: any;
  try { u = await req.json(); } catch { return new Response('ok'); }
  if (typeof u.update_id === 'number') {
    if (seen.has(u.update_id)) return new Response('ok');
    seen.add(u.update_id);
    if (seen.size > 500) seen.delete(seen.values().next().value!);
  }
  // Answer Telegram at once and do the slow part (Gemini) afterwards: a late answer makes Telegram resend the update.
  const work = handle(u);
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work);
  else await work;
  return new Response('ok');
});
