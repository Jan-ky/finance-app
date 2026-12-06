import { useEffect, useState } from 'react';
import { KeyRound, Send, Check, ExternalLink, Zap, Copy, RefreshCw } from 'lucide-react';
import { Field } from './ui.jsx';
import { callAi, callHook } from '../lib/ai.js';

// Settings panel: the person's own Gemini key and their link to the Telegram bot.
export default function Assistant({ db }) {
  const p = db.profile;
  return (
    <div className="pn glass" id="assistant">
      <div className="ph"><h3>Помощник</h3></div>
      <p className="note top">
        Записывайте траты из Telegram: текстом, пересланным SMS банка, фото чека или голосом.
        Текст и SMS разбираются бесплатно и без ключа; фото и голос — через ваш ключ Gemini.
      </p>
      <GeminiKey has={p.ai_key} refresh={db.refreshProfile} />
      <Telegram name={p.tg_name} refresh={db.refreshProfile} />
      <AutoRecord hasTelegram={!!p.tg_name} />
    </div>
  );
}

const ago = (iso) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'только что';
  if (min < 60) return `${min} мин назад`;
  if (min < 24 * 60) return `${Math.round(min / 60)} ч назад`;
  return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
};

// A personal secret link the phone posts each bank payment to: Android via MacroDroid, iPhone via Shortcuts.
function AutoRecord({ hasTelegram }) {
  const [hook, setHook] = useState(undefined); // undefined: loading; { url, last_used_at }
  const [os, setOs] = useState(() => (/iPhone|iPad/i.test(navigator.userAgent) ? 'ios' : 'android'));
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    callHook('get').then(setHook).catch((x) => { setHook({ url: null }); setErr(x.message); });
  }, []);

  const run = (action) => async () => {
    setBusy(action); setErr(''); setCopied(false);
    try { setHook(await callHook(action)); } catch (x) { setErr(x.message); }
    setBusy('');
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(hook.url); setCopied(true); } catch { setErr('Не получилось скопировать — выделите ссылку и скопируйте сами.'); }
  };

  const on = !!hook?.url;
  return (
    <section className="asst">
      <div className="asth">
        <span className="si"><Zap className="i" aria-hidden="true" /></span>
        <div>
          <b>Автозапись из банка</b>
          <span>{hook === undefined ? 'Проверяю…' : !on ? 'Выключена' : hook.last_used_at ? `Последняя оплата пришла ${ago(hook.last_used_at)}` : 'Включена — ждёт первую оплату'}</span>
        </div>
        {on && <span className="pill n"><Check className="i" aria-hidden="true" />Вкл</span>}
      </div>

      {!on ? (
        <>
          <p className="note top">
            Телефон сам отправляет сюда каждую оплату Kaspi, и она появляется в операциях без вашего участия.
            На Android — по уведомлению Kaspi, на iPhone — при оплате через Apple Pay.
          </p>
          <div className="btns">
            <button type="button" className="btn pri" onClick={run('new')} disabled={!!busy || hook === undefined}>{busy === 'new' ? 'Создаю ссылку…' : 'Включить автозапись'}</button>
          </div>
        </>
      ) : (
        <>
          <Field id="ar-url" label="Ваша личная ссылка" hint="Это как пароль: не показывайте её никому. Если ссылка попала к чужим — нажмите «Новая ссылка».">
            <div className="arl">
              <input id="ar-url" readOnly value={hook.url} onFocus={(e) => e.target.select()} spellCheck={false} />
              <button type="button" className="btn" onClick={copy}>{copied ? <><Check className="i" aria-hidden="true" />Скопировано</> : <><Copy className="i" aria-hidden="true" />Скопировать</>}</button>
            </div>
          </Field>

          <div className="seg" role="group" aria-label="Ваш телефон">
            <button type="button" aria-pressed={os === 'android'} onClick={() => setOs('android')}>Android</button>
            <button type="button" aria-pressed={os === 'ios'} onClick={() => setOs('ios')}>iPhone</button>
          </div>

          {os === 'android' ? (
            <ol className="steps">
              <li>Установите <a href="https://play.google.com/store/apps/details?id=com.arlosoft.macrodroid" target="_blank" rel="noopener noreferrer">MacroDroid<ExternalLink className="i" aria-hidden="true" /></a> из Google Play и разрешите ему доступ к уведомлениям.</li>
              <li>«Добавить макрос» → триггер «Уведомление» → «Уведомление получено» → приложение <b>Kaspi.kz</b>.</li>
              <li>Действие «Веб-взаимодействие» → «HTTP-запрос»: метод <b>POST</b>, адрес — ссылка выше.</li>
              <li>В теле запроса (тип text/plain) через кнопку «…» вставьте «Заголовок уведомления» и «Текст уведомления».</li>
              <li>Сохраните макрос. После следующей покупки она запишется сама.</li>
            </ol>
          ) : (
            <ol className="steps">
              <li>Платите картой Kaspi через Apple Pay. Нужна iOS 17 или новее.</li>
              <li>Приложение «Команды» → «Автоматизация» → «+» → «Транзакция» → выберите карту Kaspi → «Запускать сразу».</li>
              <li>«Новая пустая автоматизация» → действие «Получить содержимое URL»: адрес — ссылка выше, метод <b>POST</b>, тело запроса <b>JSON</b>.</li>
              <li>Добавьте два поля: <b>amount</b> — «Входные данные команды → Сумма», <b>merchant</b> — «Входные данные команды → Продавец».</li>
              <li>Готово. Переводы и платежи внутри приложения Kaspi так не ловятся — их по-прежнему можно переслать боту.</li>
            </ol>
          )}

          <p className="note">
            Реклама и коды подтверждения отсеиваются. Если такая же оплата уже записана за этот день, запись не дублируется: бот спросит.
            {hasTelegram ? ' О каждой автозаписи бот напишет в Telegram — там можно сменить категорию или отменить.' : ' Подключите Telegram выше — бот будет сообщать о каждой автозаписи, и категорию можно будет поправить прямо там.'}
          </p>
          <div className="btns">
            <button type="button" className="btn" onClick={run('new')} disabled={!!busy}><RefreshCw className="i" aria-hidden="true" />{busy === 'new' ? 'Создаю…' : 'Новая ссылка'}</button>
            <button type="button" className="btn ghost danger" onClick={run('off')} disabled={!!busy}>{busy === 'off' ? 'Выключаю…' : 'Выключить'}</button>
          </div>
        </>
      )}
      {err && <p className="err" role="alert">{err}</p>}
    </section>
  );
}

function GeminiKey({ has, refresh }) {
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');

  const save = async (e) => {
    e.preventDefault();
    if (!key.trim()) { setErr('Вставьте ключ'); return; }
    setBusy('save'); setErr(''); setDone('');
    try {
      await callAi('set-key', { key: key.trim() });
      await refresh();
      setKey(''); setEditing(false); setDone('Ключ проверен и сохранён');
    } catch (x) { setErr(x.message); }
    setBusy('');
  };
  const remove = async () => {
    setBusy('remove'); setErr(''); setDone('');
    try { await callAi('remove-key'); await refresh(); setDone('Ключ удалён'); } catch (x) { setErr(x.message); }
    setBusy('');
  };

  return (
    <section className="asst">
      <div className="asth">
        <span className="si"><KeyRound className="i" aria-hidden="true" /></span>
        <div><b>Ключ Gemini</b><span>{has ? 'Подключён — фото и голос работают' : 'Не добавлен'}</span></div>
        {has && <span className="pill n"><Check className="i" aria-hidden="true" />Есть</span>}
      </div>
      {has && !editing ? (
        <div className="btns">
          <button type="button" className="btn" onClick={() => { setEditing(true); setDone(''); }}>Заменить</button>
          <button type="button" className="btn ghost danger" onClick={remove} disabled={!!busy}>{busy === 'remove' ? 'Удаляю…' : 'Удалить'}</button>
          {done && <span className="ok" role="status">{done}</span>}
        </div>
      ) : (
        <form onSubmit={save} noValidate>
          <ol className="steps">
            <li>Откройте <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">aistudio.google.com/apikey<ExternalLink className="i" aria-hidden="true" /></a> и войдите в Google.</li>
            <li>Нажмите «Create API key» и скопируйте ключ.</li>
            <li>Вставьте его сюда.</li>
          </ol>
          <Field id="as-key" label="Ключ Gemini API" error={err}>
            <input
              id="as-key" type="password" autoComplete="off" spellCheck={false} placeholder="Вставьте ключ"
              value={key} onChange={(e) => { setKey(e.target.value); setErr(''); }} aria-invalid={!!err}
            />
          </Field>
          <div className="btns">
            <button type="submit" className="btn pri" disabled={!!busy}>{busy === 'save' ? 'Проверяю…' : 'Проверить и сохранить'}</button>
            {editing && <button type="button" className="btn" onClick={() => { setEditing(false); setKey(''); setErr(''); }}>Отмена</button>}
            {done && <span className="ok" role="status">{done}</span>}
          </div>
          <p className="note">
            Ключ хранится на сервере и не виден в браузере. Бесплатный тариф Google ограничен по числу запросов,
            и Google может использовать присланные фото для улучшения своих сервисов — не отправляйте скриншоты с номером карты целиком.
          </p>
        </form>
      )}
    </section>
  );
}

function Telegram({ name, refresh }) {
  const [link, setLink] = useState(null); // { url, bot }
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  // While the person is in Telegram, check every few seconds whether the bot has linked them.
  useEffect(() => {
    if (!link || name) return undefined;
    const started = Date.now();
    const id = setInterval(() => { if (Date.now() - started > 15 * 60e3) clearInterval(id); else refresh(); }, 3000);
    return () => clearInterval(id);
  }, [link, name, refresh]);
  useEffect(() => { if (name) setLink(null); }, [name]);

  const connect = async () => {
    setBusy('link'); setErr('');
    try { setLink(await callAi('tg-link')); } catch (x) {
      setErr(x.code === 'no-bot' ? `${x.message} Владельцу приложения нужно создать бота в @BotFather и добавить его токен в Supabase.` : x.message);
    }
    setBusy('');
  };
  const unlink = async () => {
    setBusy('unlink'); setErr('');
    try { await callAi('tg-unlink'); await refresh(); } catch (x) { setErr(x.message); }
    setBusy('');
  };

  return (
    <section className="asst">
      <div className="asth">
        <span className="si"><Send className="i" aria-hidden="true" /></span>
        <div><b>Telegram</b><span>{name ? `Подключён: ${name}` : 'Не подключён'}</span></div>
        {name && <span className="pill n"><Check className="i" aria-hidden="true" />Есть</span>}
      </div>
      {name ? (
        <div className="btns">
          <button type="button" className="btn ghost danger" onClick={unlink} disabled={!!busy}>{busy === 'unlink' ? 'Отключаю…' : 'Отключить'}</button>
        </div>
      ) : link ? (
        <>
          <div className="btns">
            <a className="btn pri" href={link.url} target="_blank" rel="noopener noreferrer">
              <Send className="i" aria-hidden="true" />Открыть @{link.bot}
            </a>
          </div>
          <p className="note" role="status">В Telegram нажмите «Старт». Ссылка действует 15 минут; эта страница сама увидит, что бот подключён.</p>
        </>
      ) : (
        <div className="btns">
          <button type="button" className="btn pri" onClick={connect} disabled={!!busy}>{busy === 'link' ? 'Готовлю ссылку…' : 'Подключить Telegram'}</button>
        </div>
      )}
      {err && <p className="err" role="alert">{err}</p>}
    </section>
  );
}
