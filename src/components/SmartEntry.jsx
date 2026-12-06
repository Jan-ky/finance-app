import { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, Square, ClipboardPaste, Sparkles, Camera } from 'lucide-react';
import { Modal, Field } from './ui.jsx';
import { parseAmount } from './forms.jsx';
import { CATEGORIES } from '../lib/constants.js';
import { parseEntry } from '../lib/parse.js';
import { today, tg } from '../lib/format.js';
import { callAi, shrinkImage } from '../lib/ai.js';

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

const MIC_ERRORS = {
  'not-allowed': 'Браузер не дал доступ к микрофону. Разрешите его в настройках сайта.',
  'service-not-allowed': 'Браузер не дал доступ к микрофону. Разрешите его в настройках сайта.',
  'no-speech': 'Ничего не услышал — попробуйте ещё раз, чуть громче.',
  'audio-capture': 'Микрофон не найден.',
  network: 'Распознавание речи не работает без интернета.',
};

export function SmartModal({ open, onClose, ctx, categories }) {
  return (
    <Modal open={open} onClose={onClose} title="Быстрая запись">
      {open && <SmartForm ctx={ctx} categories={categories} onClose={onClose} />}
    </Modal>
  );
}

function SmartForm({ ctx, categories, onClose }) {
  const { db } = ctx;
  const [text, setText] = useState('');
  // Fields the person changed by hand; the parser no longer touches them.
  const [own, setOwn] = useState({});
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState('');
  const rec = useRef(null);
  const base = useRef('');
  const photoRef = useRef(null);
  const [reading, setReading] = useState(false);
  const [fromPhoto, setFromPhoto] = useState(null); // what Gemini read off the last photo

  const guess = useMemo(() => parseEntry(text, db.transactions), [text, db.transactions]);

  const f = {
    kind: own.kind ?? guess?.kind ?? 'expense',
    amount: own.amount ?? (guess?.amount ? String(guess.amount).replace('.', ',') : ''),
    category: own.category ?? guess?.category ?? '',
    date: own.date ?? guess?.date ?? today(),
    note: own.note ?? guess?.note ?? '',
  };
  const set = (k) => (e) => setOwn({ ...own, [k]: e.target.value });
  const setKind = (kind) => setOwn({ ...own, kind, category: kind === f.kind ? f.category : '' });

  useEffect(() => () => rec.current?.abort(), []);

  const listen = () => {
    if (listening) { rec.current?.stop(); return; }
    setMicNote('');
    const r = new Recognition();
    r.lang = 'ru-RU';
    r.interimResults = true;
    r.continuous = false;
    base.current = text ? `${text.trim()} ` : '';
    r.onresult = (e) => {
      const said = [...e.results].map((x) => x[0].transcript).join('');
      setText(base.current + said);
    };
    r.onerror = (e) => setMicNote(MIC_ERRORS[e.error] || 'Не получилось распознать речь.');
    r.onend = () => setListening(false);
    rec.current = r;
    try { r.start(); setListening(true); } catch { setMicNote('Не получилось включить микрофон.'); }
  };

  const paste = async () => {
    try {
      const got = await navigator.clipboard.readText();
      if (got.trim()) { setText(got.trim()); setOwn({}); } else setMicNote('Буфер обмена пуст.');
    } catch {
      setMicNote('Браузер не дал прочитать буфер — вставьте в поле сами (долгое нажатие → «Вставить» или Ctrl+V).');
    }
  };

  // A receipt photo goes to Gemini (the person's own key) through our server; its answer fills the form.
  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!db.profile?.ai_key) { setMicNote('Чтобы читать фото, добавьте свой ключ Gemini: Настройки → Помощник.'); return; }
    setMicNote(''); setReading(true); setFromPhoto(null);
    try {
      const image = await shrinkImage(file);
      const { draft } = await callAi('parse', { image });
      if (!draft?.amount) { setMicNote('На фото не нашёл сумму. Сфотографируйте чек ближе или впишите сумму сами.'); }
      else {
        setFromPhoto(draft);
        setOwn({
          kind: draft.kind, amount: String(draft.amount).replace('.', ','), category: draft.category || '',
          date: draft.date || today(), note: draft.note || '',
        });
      }
    } catch (x) { setMicNote(x.message); }
    setReading(false);
  };

  const submit = async (e) => {
    e.preventDefault();
    const amount = parseAmount(f.amount);
    const next = {};
    if (!(amount > 0)) next.amount = text.trim() ? 'Не нашёл сумму — впишите её' : 'Введите сумму больше нуля';
    if (!f.category.trim()) next.category = 'Выберите категорию';
    if (!f.date) next.date = 'Укажите дату';
    setErrs(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const ok = await db.save('transactions', {
      kind: f.kind, amount, category: f.category.trim(), date: f.date, note: f.note.trim(),
    });
    setBusy(false);
    if (ok) onClose();
  };

  const suggestions = [...new Set([...(categories[f.kind] || []), ...CATEGORIES[f.kind]])];
  const fromGuess = !own.category && guess?.category;
  let catHint = null;
  if (fromPhoto && own.category === fromPhoto.category && fromPhoto.category) catHint = fromPhoto.source === 'memory' ? `Как в прошлый раз для «${fromPhoto.note}»` : 'Gemini определил по чеку — поправьте, если не так';
  else if (fromPhoto && !f.category && fromPhoto.seller) catHint = 'По названию ИП не понять, что это за магазин. Выберите один раз — дальше подставлю сам.';
  else if (fromGuess && guess.source === 'memory') catHint = `Как в прошлый раз для «${guess.note}»`;
  else if (fromGuess) catHint = 'Определил по тексту — поправьте, если не так';
  else if (!f.category && guess?.seller) catHint = 'По названию ИП не понять, что это за магазин. Выберите один раз — дальше подставлю сам.';
  else if (!f.category && f.note) catHint = 'Выберите категорию — для этого получателя запомню её.';

  return (
    <form onSubmit={submit} noValidate>
      <Field id="sm-text" label="Скажите или вставьте сообщение банка" hint={micNote || undefined}>
        <textarea
          id="sm-text" rows={3} maxLength={1000} autoFocus value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'Например: «расход на кофе 5000 тг»\nили «Покупка: 330 ₸ IP ASANOV A.A. Доступно: 673,33 ₸»'}
        />
      </Field>
      <div className="smt">
        {Recognition && (
          <button type="button" className={`btn${listening ? ' rec' : ''}`} onClick={listen} aria-pressed={listening}>
            {listening ? <Square className="i" aria-hidden="true" /> : <Mic className="i" aria-hidden="true" />}
            {listening ? 'Слушаю… остановить' : 'Сказать'}
          </button>
        )}
        <button type="button" className="btn" onClick={paste}>
          <ClipboardPaste className="i" aria-hidden="true" />Вставить из буфера
        </button>
        <button type="button" className="btn" onClick={() => photoRef.current?.click()} disabled={reading}>
          <Camera className="i" aria-hidden="true" />{reading ? 'Читаю чек…' : 'Фото чека'}
        </button>
        <input ref={photoRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onPhoto} />
      </div>

      {fromPhoto && (
        <p className="smg" role="status">
          <Sparkles className="i" aria-hidden="true" />
          По фото: {fromPhoto.kind === 'income' ? 'доход' : 'расход'} {tg(fromPhoto.amount)}{fromPhoto.note ? ` · ${fromPhoto.note}` : ''}
        </p>
      )}
      {guess && !fromPhoto && (
        <p className="smg" role="status">
          <Sparkles className="i" aria-hidden="true" />
          {guess.amount
            ? <>Понял: {guess.kind === 'income' ? 'доход' : 'расход'} {tg(guess.amount)}{guess.note ? ` · ${guess.note}` : ''}</>
            : 'Сумму не нашёл — впишите её ниже'}
        </p>
      )}

      <div className="seg kind" role="group" aria-label="Тип операции">
        <button type="button" aria-pressed={f.kind === 'expense'} onClick={() => setKind('expense')}>Расход</button>
        <button type="button" aria-pressed={f.kind === 'income'} onClick={() => setKind('income')}>Доход</button>
      </div>
      <div className="row2">
        <Field id="sm-amount" label="Сумма, ₸" error={errs.amount}>
          <input id="sm-amount" inputMode="decimal" autoComplete="off" placeholder="0" value={f.amount} onChange={set('amount')} aria-invalid={!!errs.amount} />
        </Field>
        <Field id="sm-date" label="Дата" error={errs.date}>
          <input id="sm-date" type="date" value={f.date} onChange={set('date')} />
        </Field>
      </div>
      <Field id="sm-cat" label="Категория" error={errs.category} hint={catHint}>
        <input id="sm-cat" list="sm-cats" autoComplete="off" value={f.category} onChange={set('category')} aria-invalid={!!errs.category} />
        <datalist id="sm-cats">{suggestions.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      <div className="chips" aria-label="Быстрый выбор категории">
        {CATEGORIES[f.kind].slice(0, 8).map((c) => (
          <button type="button" key={c} className={f.category === c ? 'on' : ''} onClick={() => setOwn({ ...own, category: c })}>{c}</button>
        ))}
      </div>
      <Field id="sm-note" label="Где или за что">
        <input id="sm-note" maxLength={200} value={f.note} onChange={set('note')} placeholder="Необязательно" />
      </Field>
      <div className="btns dlg-f">
        <span className="grow" />
        <button type="button" className="btn" onClick={onClose}>Отмена</button>
        <button type="submit" className="btn pri" disabled={busy}>{busy ? 'Сохраняю…' : 'Добавить'}</button>
      </div>
    </form>
  );
}
