import { useRef, useState } from 'react';
import { Download, LogOut, Camera } from 'lucide-react';
import { Reveal } from '../motion.jsx';
import { Field } from '../components/ui.jsx';
import { supabase } from '../lib/supabase.js';
import { today } from '../lib/format.js';
import Avatar from '../components/Avatar.jsx';
import Assistant from '../components/Assistant.jsx';

const FIELDS = ['name', 'role', 'biz_name', 'biz_id', 'address', 'phone', 'bank', 'iban'];

function Switch({ id, on, onChange, title, note }) {
  return (
    <div className="sw-row">
      <div><b id={`${id}-l`}>{title}</b><span>{note}</span></div>
      <button type="button" role="switch" id={id} className="sw" aria-checked={on} aria-labelledby={`${id}-l`} onClick={() => onChange(!on)} />
    </div>
  );
}

export default function Settings({ ctx }) {
  const { db, user } = ctx;
  const pick = (p) => Object.fromEntries(FIELDS.map((k) => [k, p[k] ?? '']));
  const [draft, setDraft] = useState(() => pick(db.profile));
  const [state, setState] = useState(''); // '' | saving | saved
  const dirty = FIELDS.some((k) => draft[k] !== (db.profile[k] ?? ''));
  const iinOk = !draft.biz_id || /^\d{12}$/.test(draft.biz_id.trim());

  const set = (k) => (e) => { setDraft({ ...draft, [k]: e.target.value }); setState(''); };
  const save = async (e) => {
    e.preventDefault();
    if (!iinOk) return;
    setState('saving');
    const trimmed = Object.fromEntries(FIELDS.map((k) => [k, draft[k].trim()]));
    const ok = await db.saveProfile({ ...trimmed, iban: trimmed.iban.replace(/\s+/g, '').toUpperCase() });
    if (ok) { setDraft(pick(ok)); setState('saved'); } else setState('');
  };

  // A full copy of the person's data as one JSON file.
  const exportAll = () => {
    const { transactions, invoices, tasks, events, goals, budgets, profile } = db;
    const blob = new Blob([JSON.stringify({ exported: new Date().toISOString(), profile, transactions, invoices, budgets, goals, tasks, events }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `finansy-${today()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // Photo: pick a file, it is cropped to a square and uploaded at once.
  const fileRef = useRef(null);
  const [photo, setPhoto] = useState(''); // '' | uploading | removing
  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type)) { db.setError('Это не фото. Выберите JPG, PNG или WEBP.'); return; }
    if (file.size > 15 * 1024 * 1024) { db.setError('Фото больше 15 МБ. Выберите поменьше.'); return; }
    setPhoto('uploading');
    await db.setAvatar(file);
    setPhoto('');
  };
  const dropPhoto = async () => { setPhoto('removing'); await db.removeAvatar(); setPhoto(''); };

  const input = (k, props = {}) => (
    <input id={`st-${k}`} value={draft[k]} onChange={set(k)} {...props} />
  );

  return (
    <>
      <Reveal className="head">
        <div>
          <h1>Настройки</h1>
          <p className="sub">Профиль, реквизиты для счетов, помощник и аккаунт.</p>
        </div>
      </Reveal>

      <Reveal className="set">
        <form className="pn glass" onSubmit={save} noValidate>
          <div className="ph"><h3>Профиль</h3></div>
          <div className="prof">
            <button type="button" className="avbtn" onClick={() => fileRef.current?.click()} disabled={!!photo} aria-label={db.avatarUrl ? 'Сменить фото' : 'Загрузить фото'}>
              <Avatar url={db.avatarUrl} name={draft.name || user.email} className="big" />
              <span className="avcam" aria-hidden="true"><Camera className="i" /></span>
            </button>
            <div>
              <b>{draft.name || 'Без имени'}</b><span>{user.email}</span>
              <div className="avact">
                <button type="button" className="lnk" onClick={() => fileRef.current?.click()} disabled={!!photo}>
                  {photo === 'uploading' ? 'Загружаю…' : db.avatarUrl ? 'Сменить фото' : 'Загрузить фото'}
                </button>
                {db.avatarUrl && (
                  <button type="button" className="lnk mute" onClick={dropPhoto} disabled={!!photo}>
                    {photo === 'removing' ? 'Убираю…' : 'Убрать'}
                  </button>
                )}
              </div>
            </div>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onPhoto} />
          </div>
          <div className="row2">
            <Field id="st-name" label="Имя">{input('name', { autoComplete: 'name', maxLength: 80 })}</Field>
            <Field id="st-role" label="Подпись под именем" hint="Видна в верхней панели, например «Фрилансер»">{input('role', { maxLength: 80 })}</Field>
          </div>

          <div className="ph sp"><h3>Реквизиты для счетов</h3></div>
          <p className="note top">Эти данные печатаются в шапке каждого счёта. Заполните только то, что нужно вашим клиентам.</p>
          <Field id="st-biz_name" label="Исполнитель" hint="ИП, ТОО или ваше полное имя">{input('biz_name', { maxLength: 120, autoComplete: 'organization' })}</Field>
          <div className="row2">
            <Field id="st-biz_id" label="ИИН / БИН" error={iinOk ? '' : 'ИИН и БИН — это 12 цифр'}>
              {input('biz_id', { inputMode: 'numeric', maxLength: 12, 'aria-invalid': !iinOk })}
            </Field>
            <Field id="st-phone" label="Телефон">{input('phone', { type: 'tel', autoComplete: 'tel', maxLength: 40 })}</Field>
          </div>
          <Field id="st-address" label="Адрес">{input('address', { autoComplete: 'street-address', maxLength: 200 })}</Field>
          <div className="row2">
            <Field id="st-bank" label="Банк">{input('bank', { maxLength: 120 })}</Field>
            <Field id="st-iban" label="IBAN (ИИК)">{input('iban', { maxLength: 34, placeholder: 'KZ…' })}</Field>
          </div>

          <div className="btns">
            <button type="submit" className="btn pri" disabled={!dirty || !iinOk || state === 'saving'}>
              {state === 'saving' ? 'Сохраняю…' : 'Сохранить'}
            </button>
            <button type="button" className="btn" disabled={!dirty} onClick={() => { setDraft(pick(db.profile)); setState(''); }}>Отменить</button>
            {state === 'saved' && !dirty && <span className="ok" role="status">Сохранено</span>}
          </div>
        </form>

        <div className="scol">
        <Assistant db={db} />
        <div className="pn glass">
          <div className="ph"><h3>Интерфейс</h3></div>
          <Switch
            id="pf-anim" on={db.profile.animations} onChange={(v) => db.saveProfile({ animations: v })}
            title="Анимации" note="Плавное появление блоков, счётчики и графики"
          />
          <div className="ph sp"><h3>Данные</h3></div>
          <p className="note top">
            Всё хранится в вашей базе Supabase и видно только вам после входа.
            Сейчас: {db.transactions.length} операций, {db.invoices.length} счетов, {db.goals.length} целей, {db.tasks.length} дел, {db.events.length} событий.
          </p>
          <div className="btns">
            <button type="button" className="btn" onClick={exportAll}><Download className="i" aria-hidden="true" />Скачать копию (JSON)</button>
          </div>
          <div className="ph sp"><h3>Аккаунт</h3></div>
          <p className="note top">Вы вошли как {user.email}.</p>
          <div className="btns">
            <button type="button" className="btn" onClick={() => supabase.auth.signOut()}><LogOut className="i" aria-hidden="true" />Выйти</button>
          </div>
        </div>
        </div>
      </Reveal>
    </>
  );
}
