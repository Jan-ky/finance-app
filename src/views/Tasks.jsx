import { useState } from 'react';
import { Check, Plus, ListChecks } from 'lucide-react';
import { Reveal } from '../motion.jsx';
import { Empty } from '../components/ui.jsx';
import { today, addDays, dayRel, plural } from '../lib/format.js';

// A task with a round check: the check toggles, the text opens the editor.
export function TaskRow({ task, ctx }) {
  const t = today();
  const late = !task.done && task.due && task.due < t;
  const toggle = () => ctx.db.save('tasks', { id: task.id, done: !task.done });
  return (
    <div className={`tk${task.done ? ' done' : ''}`}>
      <button
        type="button" role="checkbox" aria-checked={task.done} className="chk" onClick={toggle}
        aria-label={task.done ? `Вернуть «${task.title}» в работу` : `Отметить «${task.title}» сделанным`}
      >
        <Check className="i" aria-hidden="true" />
      </button>
      <button type="button" className="tkb" onClick={() => ctx.openTask(task)}>
        <b>{task.title}</b>
        {(task.due || task.note) && (
          <span>
            {task.due && <em className={late ? 'late' : ''}>{late ? `просрочено · ${dayRel(task.due)}` : dayRel(task.due)}</em>}
            {task.due && task.note ? ' · ' : ''}{task.note}
          </span>
        )}
      </button>
    </div>
  );
}

function groups(tasks) {
  const t = today();
  const tm = addDays(t, 1);
  const g = [
    ['Просрочено', (x) => x.due && x.due < t],
    ['Сегодня', (x) => x.due === t],
    ['Завтра', (x) => x.due === tm],
    ['Позже', (x) => x.due && x.due > tm],
    ['Без срока', (x) => !x.due],
  ];
  return g
    .map(([title, fit]) => [title, tasks.filter(fit).sort((a, b) => (a.due || '').localeCompare(b.due || '') || a.created_at.localeCompare(b.created_at))])
    .filter(([, list]) => list.length);
}

export default function Tasks({ ctx }) {
  const { db } = ctx;
  const [tab, setTab] = useState('open');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(today());
  const [busy, setBusy] = useState(false);

  const open = db.tasks.filter((x) => !x.done);
  const done = db.tasks.filter((x) => x.done).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const late = open.filter((x) => x.due && x.due < today()).length;

  const add = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    const ok = await db.save('tasks', { title: title.trim(), due: due || null });
    setBusy(false);
    if (ok) { setTitle(''); setTab('open'); }
  };

  return (
    <>
      <Reveal className="head">
        <div>
          <h1>Дела</h1>
          <p className="sub">
            {open.length
              ? `${open.length} ${plural(open.length, ['дело', 'дела', 'дел'])} в работе${late ? `, ${late} просрочено` : ''} · ${done.length} сделано`
              : 'Все дела сделаны'}
          </p>
        </div>
        <div className="seg" role="group" aria-label="Какие дела показать">
          <button type="button" aria-pressed={tab === 'open'} onClick={() => setTab('open')}>В работе</button>
          <button type="button" aria-pressed={tab === 'done'} onClick={() => setTab('done')}>Сделано</button>
        </div>
      </Reveal>

      <Reveal>
        <form className="quick glass" onSubmit={add}>
          <input aria-label="Новое дело" placeholder="Новое дело, например «Оплатить интернет»" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          <input type="date" aria-label="Срок" value={due} onChange={(e) => setDue(e.target.value)} />
          <button type="submit" className="btn pri" disabled={busy || !title.trim()}>
            <Plus className="i" aria-hidden="true" />Добавить
          </button>
        </form>
      </Reveal>

      <Reveal className="pn glass">
        {tab === 'open' && (open.length
          ? groups(open).map(([g, list]) => (
            <div className="tg" key={g}>
              <h3 className={g === 'Просрочено' ? 'late' : ''}>{g} <span>{list.length}</span></h3>
              {list.map((x) => <TaskRow key={x.id} task={x} ctx={ctx} />)}
            </div>
          ))
          : <Empty icon={ListChecks} title="Дел в работе нет" text="Запишите дело в строке выше — с датой оно появится и в календаре." />)}
        {tab === 'done' && (done.length
          ? done.map((x) => <TaskRow key={x.id} task={x} ctx={ctx} />)
          : <p className="none">Сделанных дел пока нет.</p>)}
      </Reveal>
    </>
  );
}
