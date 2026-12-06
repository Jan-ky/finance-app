import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal, Field } from './ui.jsx';
import { CATEGORIES } from '../lib/constants.js';
import { today, tg, plural } from '../lib/format.js';
import { catKey } from '../lib/budget.js';

// «12 500,50» → 12500.5
export const parseAmount = (s) => Number(String(s).replace(/[\s ₸]/g, '').replace(',', '.'));

function Actions({ busy, onDelete, onClose, label = 'Сохранить' }) {
  return (
    <div className="btns dlg-f">
      {onDelete && (
        <button type="button" className="btn ghost danger" onClick={onDelete}>
          <Trash2 className="i" aria-hidden="true" />Удалить
        </button>
      )}
      <span className="grow" />
      <button type="button" className="btn" onClick={onClose}>Отмена</button>
      <button type="submit" className="btn pri" disabled={busy}>{busy ? 'Сохраняю…' : label}</button>
    </div>
  );
}

// The modal stays mounted; the form inside remounts for each row (key) so drafts never leak.
export function TxModal({ row, onClose, save, onDelete, categories, transactions = [], updateMany }) {
  return (
    <Modal open={!!row} onClose={onClose} title={row?.id ? 'Операция' : 'Новая операция'}>
      {row && <TxForm key={row.id || row.kind} row={row} onClose={onClose} save={save} onDelete={onDelete} categories={categories} transactions={transactions} updateMany={updateMany} />}
    </Modal>
  );
}

function TxForm({ row, onClose, save, onDelete, categories, transactions, updateMany }) {
  const [f, setF] = useState({
    kind: row.kind || 'expense',
    amount: row.amount ? String(row.amount).replace('.', ',') : '',
    category: row.category || '',
    date: row.date || today(),
    note: row.note || '',
  });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  // After saving: the seller's other operations that still carry another category.
  const [same, setSame] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const amount = parseAmount(f.amount);
    const next = {};
    if (!(amount > 0)) next.amount = 'Введите сумму больше нуля';
    if (!f.category.trim()) next.category = 'Выберите или впишите категорию';
    if (!f.date) next.date = 'Укажите дату';
    setErrs(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const ok = await save('transactions', {
      id: row.id, kind: f.kind, amount, category: f.category.trim(), date: f.date, note: f.note.trim(),
    });
    setBusy(false);
    if (!ok) return;
    const key = catKey(f.note);
    const cat = catKey(f.category);
    const others = key && updateMany
      ? transactions.filter((t) => t.id !== ok.id && t.kind === f.kind && catKey(t.note) === key && catKey(t.category) !== cat)
      : [];
    if (others.length) setSame({ rows: others, category: f.category.trim(), note: f.note.trim() });
    else onClose();
  };

  const applyAll = async () => {
    setBusy(true);
    await updateMany('transactions', same.rows.map((t) => t.id), { category: same.category });
    setBusy(false);
    onClose();
  };

  if (same) {
    const n = same.rows.length;
    const was = [...new Set(same.rows.map((t) => t.category))];
    return (
      <div role="alertdialog" aria-labelledby="same-q" aria-describedby="same-d">
        <p className="okm" role="status">Сохранено.</p>
        <p id="same-q" className="dlg-t"><b>Поменять категорию у всех операций «{same.note}»?</b></p>
        <p id="same-d" className="note">
          Ещё {n} {plural(n, ['операция', 'операции', 'операций'])} на {tg(same.rows.reduce((a, t) => a + t.amount, 0))} записаны
          как «{was.slice(0, 3).join('», «')}»{was.length > 3 ? '…' : ''}. Станут «{same.category}», и новые тоже будут попадать сюда.
        </p>
        <div className="btns end dlg-f">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Только эту</button>
          <button type="button" className="btn pri" onClick={applyAll} disabled={busy} autoFocus>
            {busy ? 'Меняю…' : `Поменять все ${n + 1}`}
          </button>
        </div>
      </div>
    );
  }

  const suggestions = [...new Set([...categories[f.kind], ...CATEGORIES[f.kind]])];

  return (
    <form onSubmit={submit} noValidate>
      <div className="seg kind" role="group" aria-label="Тип операции">
        <button type="button" aria-pressed={f.kind === 'expense'} onClick={() => setF({ ...f, kind: 'expense', category: '' })}>Расход</button>
        <button type="button" aria-pressed={f.kind === 'income'} onClick={() => setF({ ...f, kind: 'income', category: '' })}>Доход</button>
      </div>
      <div className="row2">
        <Field id="tx-amount" label="Сумма, ₸" error={errs.amount}>
          <input
            id="tx-amount" inputMode="decimal" autoComplete="off" autoFocus placeholder="0"
            value={f.amount} onChange={set('amount')} aria-invalid={!!errs.amount}
          />
        </Field>
        <Field id="tx-date" label="Дата" error={errs.date}>
          <input id="tx-date" type="date" value={f.date} onChange={set('date')} />
        </Field>
      </div>
      <Field id="tx-cat" label="Категория" error={errs.category}>
        <input id="tx-cat" list="tx-cats" autoComplete="off" value={f.category} onChange={set('category')} aria-invalid={!!errs.category} />
        <datalist id="tx-cats">{suggestions.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      <div className="chips" aria-label="Быстрый выбор категории">
        {CATEGORIES[f.kind].slice(0, 8).map((c) => (
          <button type="button" key={c} className={f.category === c ? 'on' : ''} onClick={() => setF({ ...f, category: c })}>{c}</button>
        ))}
      </div>
      <Field id="tx-note" label="Комментарий">
        <input id="tx-note" maxLength={200} value={f.note} onChange={set('note')} placeholder="Необязательно" />
      </Field>
      <Actions busy={busy} onClose={onClose} onDelete={row.id ? () => onDelete(row) : null} />
    </form>
  );
}

export function TaskModal({ row, onClose, save, onDelete }) {
  return (
    <Modal open={!!row} onClose={onClose} title={row?.id ? 'Дело' : 'Новое дело'}>
      {row && <TaskForm key={row.id || 'new'} row={row} onClose={onClose} save={save} onDelete={onDelete} />}
    </Modal>
  );
}

function TaskForm({ row, onClose, save, onDelete }) {
  const [f, setF] = useState({ title: row.title || '', due: row.due || '', note: row.note || '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (!f.title.trim()) { setErr('Напишите, что нужно сделать'); return; }
    setBusy(true);
    const ok = await save('tasks', { id: row.id, title: f.title.trim(), due: f.due || null, note: f.note.trim() });
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <form onSubmit={submit} noValidate>
      <Field id="tk-title" label="Что сделать" error={err}>
        <input id="tk-title" autoFocus maxLength={200} value={f.title} onChange={set('title')} aria-invalid={!!err} />
      </Field>
      <Field id="tk-due" label="Срок" hint="Можно оставить пустым">
        <input id="tk-due" type="date" value={f.due} onChange={set('due')} />
      </Field>
      <Field id="tk-note" label="Заметка">
        <textarea id="tk-note" rows={3} maxLength={400} value={f.note} onChange={set('note')} />
      </Field>
      <Actions busy={busy} onClose={onClose} onDelete={row.id ? () => onDelete(row) : null} />
    </form>
  );
}

export function EventModal({ row, onClose, save, onDelete }) {
  return (
    <Modal open={!!row} onClose={onClose} title={row?.id ? 'Событие' : 'Новое событие'}>
      {row && <EventForm key={row.id || row.date || 'new'} row={row} onClose={onClose} save={save} onDelete={onDelete} />}
    </Modal>
  );
}

function EventForm({ row, onClose, save, onDelete }) {
  const [f, setF] = useState({
    title: row.title || '', date: row.date || today(), time: row.time ? row.time.slice(0, 5) : '', place: row.place || '',
  });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!f.title.trim()) next.title = 'Назовите событие';
    if (!f.date) next.date = 'Укажите дату';
    setErrs(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const ok = await save('events', { id: row.id, title: f.title.trim(), date: f.date, time: f.time || null, place: f.place.trim() });
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <form onSubmit={submit} noValidate>
      <Field id="ev-title" label="Название" error={errs.title}>
        <input id="ev-title" autoFocus maxLength={120} value={f.title} onChange={set('title')} aria-invalid={!!errs.title} />
      </Field>
      <div className="row2">
        <Field id="ev-date" label="Дата" error={errs.date}>
          <input id="ev-date" type="date" value={f.date} onChange={set('date')} />
        </Field>
        <Field id="ev-time" label="Время" hint="Пусто — на весь день">
          <input id="ev-time" type="time" value={f.time} onChange={set('time')} />
        </Field>
      </div>
      <Field id="ev-place" label="Где">
        <input id="ev-place" maxLength={120} value={f.place} onChange={set('place')} placeholder="Необязательно" />
      </Field>
      <Actions busy={busy} onClose={onClose} onDelete={row.id ? () => onDelete(row) : null} />
    </form>
  );
}
