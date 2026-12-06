// Called by the app for a signed-in person: their Gemini key, receipt photos, and linking Telegram.
import { admin, understand, geminiKey, json, cors, webhookSecret } from '../_shared/core.ts';
import { checkKey, AiError } from '../_shared/gemini.ts';

const BOT = Deno.env.get('TELEGRAM_BOT_TOKEN') || '';
const tgApi = (method: string, body: unknown) => fetch(`https://api.telegram.org/bot${BOT}/${method}`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}).then((r) => r.json());

const code = () => {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return [...a].map((b) => 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 56]).join('');
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const sb = admin();
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: { user } } = await sb.auth.getUser(jwt);
  if (!user) return json({ error: 'Войдите в приложение заново.' }, 401);

  let body: Record<string, any>;
  try { body = await req.json(); } catch { return json({ error: 'Пустой запрос.' }, 400); }

  try {
    switch (body.action) {
      case 'set-key': {
        const key = String(body.key || '').trim();
        // Google issues keys in more than one shape («AIza…», «AQ.…»); Google itself decides below whether it works.
        if (!/^[A-Za-z0-9_.\-]{20,200}$/.test(key)) return json({ error: 'Это не похоже на ключ Gemini: скопируйте его целиком, без пробелов и кавычек.' }, 400);
        if (!(await checkKey(key))) return json({ error: 'Google не принял этот ключ. Скопируйте его заново на aistudio.google.com.' }, 400);
        const { error } = await sb.from('user_keys').upsert({ user_id: user.id, gemini_key: key, updated_at: new Date().toISOString() });
        if (error) throw error;
        await sb.from('profiles').update({ ai_key: true }).eq('user_id', user.id);
        return json({ ok: true });
      }
      case 'remove-key': {
        await sb.from('user_keys').delete().eq('user_id', user.id);
        await sb.from('profiles').update({ ai_key: false }).eq('user_id', user.id);
        return json({ ok: true });
      }
      case 'parse': {
        const key = await geminiKey(sb, user.id);
        if (!key) return json({ error: 'Сначала добавьте ключ Gemini в Настройках.' }, 400);
        const img = body.image;
        if (img && (!/^image\/(jpeg|png|webp)$/.test(img.mime) || typeof img.data !== 'string' || img.data.length > 8_000_000)) {
          return json({ error: 'Фото не подходит: нужен JPG, PNG или WEBP до 6 МБ.' }, 400);
        }
        const draft = await understand(sb, user.id, { text: String(body.text || '').slice(0, 2000), media: img }, key);
        return json({ draft });
      }
      case 'tg-link': {
        if (!BOT) return json({ error: 'Telegram-бот ещё не настроен на сервере.', code: 'no-bot' }, 503);
        const me = await tgApi('getMe', {});
        if (!me.ok) return json({ error: 'Telegram не принял токен бота. Проверьте TELEGRAM_BOT_TOKEN в Supabase.', code: 'no-bot' }, 503);
        // Point Telegram at our webhook each time; it is idempotent and repairs a lost setting.
        await tgApi('setWebhook', {
          url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/tg-bot`,
          secret_token: await webhookSecret(BOT),
          allowed_updates: ['message', 'callback_query'],
        });
        await sb.from('tg_links').delete().eq('user_id', user.id);
        const c = code();
        await sb.from('tg_links').insert({ code: c, user_id: user.id, expires_at: new Date(Date.now() + 15 * 60e3).toISOString() });
        return json({ url: `https://t.me/${me.result.username}?start=${c}`, bot: me.result.username });
      }
      case 'tg-unlink': {
        const { data } = await sb.from('tg_chats').select('chat_id').eq('user_id', user.id).maybeSingle();
        await sb.from('tg_chats').delete().eq('user_id', user.id);
        await sb.from('profiles').update({ tg_name: null }).eq('user_id', user.id);
        if (data && BOT) await tgApi('sendMessage', { chat_id: data.chat_id, text: 'Бот отключён от вашего аккаунта. Подключить снова можно в Настройках приложения.' });
        return json({ ok: true });
      }
      default:
        return json({ error: 'Неизвестное действие.' }, 400);
    }
  } catch (e) {
    if (e instanceof AiError) return json({ error: e.message, code: e.code }, e.code === 'limit' ? 429 : 400);
    console.error(e);
    return json({ error: 'Что-то пошло не так на сервере. Попробуйте ещё раз.' }, 500);
  }
});
