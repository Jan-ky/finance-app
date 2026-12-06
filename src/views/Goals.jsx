import { useMemo, useState } from 'react';
import { Plus, Target, PiggyBank, Trophy, Flag, Pencil, Trash2 } from 'lucide-react';
import { Card, Reveal, Fill } from '../motion.jsx';
import { Modal, Field, Empty } from '../components/ui.jsx';
import { parseAmount } from '../components/forms.jsx';
import { tg, today, parse, dayFull, plural } from '../lib/format.js';

const COLORS = ['#2f5bea', '#7b61ff', '#27b39b', '#f2a541', '#e2678a', '#5fa8ff'];

// How a goal stands today: share saved, what is left, and what a month must bring to make the date.
function progress(g) {
  const left = Math.max(g.target - g.saved, 0);
  const pct = Math.min(Math.round((g.saved / g.target) * 100), 100);
  const done = left === 0;
  let days = null;
  let perMonth = null;
  if (g.due && !done) {
    days = Math.round((parse(g.due) - parse(today())) / 864e5);
    if (days > 0) perMonth = left / Math.max(1, Math.ceil(days / 30.44));
  }
  return { left, pct, done, days, perMonth };
}

function GoalCard({ g, onEdit, onMove }) {
  const p = progress(g);
  let plan = '';
  if (p.done) plan = 'Цель достигнута — можно потратить или поставить новую.';
  else if (p.days !== null && p.days < 0) plan = `Срок прошёл ${dayFull(g.due)}. Осталось собрать ${tg(p.left)}.`;
  else if (p.days === 0) plan = `Срок сегодня. Осталось собрать ${tg(p.left)}.`;
  else if (p.perMonth) plan = `Чтобы успеть, откладывайте ${tg(p.perMonth)} в месяц.`;
  else plan = `Осталось собрать ${tg(p.left)}. Срок не задан.`;

  return (
    <Card className={`goal glass${p.done ? ' done' : ''}`} style={{ '--gc': g.color }}>
      <div className="gtop">
        <span className="gi"><Target className="i" aria-hidden="true" /></span>
        <div className="gtt">
          <h3>{g.title}</h3>
          <span>{g.due ? `до ${dayFull(g.due)}` : 'без срока'}{p.days > 0 ? ` · ${p.days} ${plural(p.days, ['день', 'дня', 'дней'])}` : ''}</span>
        </div>
        <button type="button" className="ib" onClick={() => onEdit(g)} aria-label={`Изменить цель «${g.title}»`}>
          <Pencil className="i" aria-hidden="true" />
        </button>
      </div>
      <div className="gsum">
        <strong>{tg(g.saved)}</strong>
        <span>из {tg(g.target)}</span>
        <b className="gpct">{p.pct}%</b>
      </div>
      <div className="gbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.pct} aria-label={`Накоплено ${p.pct}%`}>
        <Fill pct={p.pct} color={g.color} />
      </div>
      <p className="gplan">{plan}</p>
      <div className="btns">
        <button type="button" className="btn pri sm" onClick={() => onMove(g, 'in')}>
          <Plus className="i" aria-hidden="true" />Пополнить
        </button>
        {g.saved > 0 && <button type="button" className="btn sm" onClick={() => onMove(g, 'out')}>Снять</button>}
      </div>
    </Card>
  );
}

function GoalForm({ row, ctx, onClose, onDelete }) {
  const [f, setF] = useState({
    title: row.title || '',
    target: row.target ? String(row.target).replace('.', ',') : '',
    saved: row.saved ? String(row.saved).replace('.', ',') : '',
    due: row.due || '',
    color: row.color || COLORS[ctx.db.goals.length % COLORS.length],
  });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const target = parseAmount(f.target);
    const saved = f.saved.trim() ? parseAmount(f.saved) : 0;
    const next = {};
    if (!f.title.trim()) next.title = 'Назовите цель: например, «Отпуск» или «Подушка безопасности»';
    if (!(target > 0)) next.target = 'Введите сумму больше нуля';
    if (!(saved >= 0)) next.saved = 'Введите сумму или оставьте пустым';
    setErrs(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const ok = await ctx.db.save('goals', { id: row.id, title: f.title.trim(), target, saved, due: f.due || null, color: f.color });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <form onSubmit={submit} noValidate>
      <Field id="gl-title" label="На что копите" error={errs.title}>
        <input id="gl-title" maxLength={120} value={f.title} onChange={set('title')} aria-invalid={!!errs.title} placeholder="Например, отпуск в Турции" />
      </Field>
      <div className="row2">
        <Field id="gl-target" label="Нужно, ₸" error={errs.target}>
          <input id="gl-target" inputMode="decimal" autoComplete="off" value={f.target} onChange={set('target')} aria-invalid={!!errs.target} placeholder="0" />
        </Field>
        <Field id="gl-saved" label="Уже накоплено, ₸" error={errs.saved} hint={row.id ? undefined : 'Можно оставить пустым'}>
          <input id="gl-saved" inputMode="decimal" autoComplete="off" value={f.saved} onChange={set('saved')} aria-invalid={!!errs.saved} placeholder="0" />
        </Field>
      </div>
      <Field id="gl-due" label="Срок" hint="Подскажем, сколько откладывать в месяц">
        <input id="gl-due" type="date" min={today()} value={f.due} onChange={set('due')} />
      </Field>
      <fieldset className="fs fld">
        <legend className="lgnd">Цвет</legend>
        <div className="swatches">
          {COLORS.map((c) => (
            <button
              type="button" key={c} className="sw-c" style={{ background: c }} aria-pressed={f.color === c}
              aria-label={`Цвет ${COLORS.indexOf(c) + 1}`} onClick={() => setF({ ...f, color: c })}
            />
          ))}
        </div>
      </fieldset>
      <div className="btns dlg-f">
        {row.id && (
          <button type="button" className="btn ghost danger" onClick={() => onDelete(row)}>
            <Trash2 className="i" aria-hidden="true" />Удалить
          </button>
        )}
        <span className="grow" />
        <button type="button" className="btn" onClick={onClose}>Отмена</button>
        <button type="submit" className="btn pri" disabled={busy}>{busy ? 'Сохраняю…' : row.id ? 'Сохранить' : 'Создать цель'}</button>
      </div>
    </form>
  );
}

// Put money into a goal, or take some back out.
function MoveForm({ goal, dir, ctx, onClose }) {
  const [kind, setKind] = useState(dir);
  const [amount, setAmount] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const left = Math.max(goal.target - goal.saved, 0);

  const submit = async (e) => {
    e.preventDefault();
    const v = parseAmount(amount);
    if (!(v > 0)) { setErr('Введите сумму больше нуля'); return; }
    if (kind === 'out' && v > goal.saved) { setErr(`В цели только ${tg(goal.saved)}`); return; }
    setBusy(true);
    const ok = await ctx.db.save('goals', { ...goal, saved: kind === 'in' ? goal.saved + v : goal.saved - v });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <form onSubmit={submit} noValidate>
      <p className="dlg-t">Накоплено {tg(goal.saved)} из {tg(goal.target)}{left ? `, осталось ${tg(left)}` : ' — цель достигнута'}.</p>
      <div className="seg kind" role="group" aria-label="Пополнить или снять">
        <button type="button" aria-pressed={kind === 'in'} onClick={() => { setKind('in'); setErr(''); }}>Пополнить</button>
        <button type="button" aria-pressed={kind === 'out'} disabled={!goal.saved} onClick={() => { setKind('out'); setErr(''); }}>Снять</button>
      </div>
      <Field id="gm-amount" label="Сумма, ₸" error={err}>
        <input id="gm-amount" inputMode="decimal" autoComplete="off" placeholder="0" value={amount} onChange={(e) => { setAmount(e.target.value); setErr(''); }} aria-invalid={!!err} />
      </Field>
      {kind === 'in' && left > 0 && (
        <div className="chips" aria-label="Быстрый выбор суммы">
          {[5000, 10000, 50000].filter((n) => n < left).map((n) => (
            <button type="button" key={n} onClick={() => setAmount(String(n))}>{tg(n)}</button>
          ))}
          <button type="button" onClick={() => setAmount(String(left))}>Всё, что осталось</button>
        </div>
      )}
      <div className="btns dlg-f">
        <span className="grow" />
        <button type="button" className="btn" onClick={onClose}>Отмена</button>
        <button type="submit" className="btn pri" disabled={busy}>{busy ? 'Сохраняю…' : kind === 'in' ? 'Пополнить' : 'Снять'}</button>
      </div>
    </form>
  );
}

export default function Goals({ ctx }) {
  const { db } = ctx;
  const [editing, setEditing] = useState(null);
  const [moving, setMoving] = useState(null); // [goal, 'in' | 'out']

  const goals = useMemo(() => [...db.goals].sort((a, b) => {
    const da = a.saved >= a.target;
    const dbb = b.saved >= b.target;
    if (da !== dbb) return da ? 1 : -1;
    return (a.due || '9999').localeCompare(b.due || '9999') || a.created_at.localeCompare(b.created_at);
  }), [db.goals]);

  const total = goals.reduce((a, g) => a + g.saved, 0);
  const left = goals.reduce((a, g) => a + Math.max(g.target - g.saved, 0), 0);
  const reached = goals.filter((g) => g.saved >= g.target).length;
  const movingGoal = moving && db.goals.find((g) => g.id === moving[0].id);

  return (
    <>
      <Reveal className="head">
        <div>
          <h1>Цели</h1>
          <p className="sub">Копите на важное: отпуск, подушку безопасности, новую технику.</p>
        </div>
        <button type="button" className="btn pri" onClick={() => setEditing({})}>
          <Plus className="i" aria-hidden="true" />Новая цель
        </button>
      </Reveal>

      {goals.length > 0 && (
        <Reveal className="st st3">
          <Card className="stat glass">
            <div className="stt"><span className="si"><PiggyBank className="i" aria-hidden="true" /></span></div>
            <strong>{tg(total)}</strong>
            <p><b>Накоплено</b>во всех целях</p>
          </Card>
          <Card className="stat glass">
            <div className="stt"><span className="si"><Flag className="i" aria-hidden="true" /></span></div>
            <strong>{tg(left)}</strong>
            <p><b>Осталось собрать</b>до всех целей</p>
          </Card>
          <Card className="stat glass">
            <div className="stt"><span className="si"><Trophy className="i" aria-hidden="true" /></span></div>
            <strong>{reached} из {goals.length}</strong>
            <p><b>Достигнуто</b>{reached ? 'отличная работа' : 'первая уже близко'}</p>
          </Card>
        </Reveal>
      )}

      <Reveal>
        {goals.length ? (
          <div className="goals">
            {goals.map((g) => <GoalCard key={g.id} g={g} onEdit={setEditing} onMove={(x, dir) => setMoving([x, dir])} />)}
            <button type="button" className="goal add" onClick={() => setEditing({})}>
              <span className="gi"><Plus className="i" aria-hidden="true" /></span>
              <b>Новая цель</b>
              <span>Отпуск, машина, ремонт — что угодно</span>
            </button>
          </div>
        ) : (
          <div className="pn glass">
            <Empty
              icon={Target} title="Целей пока нет"
              text="Поставьте сумму и срок — покажем прогресс и сколько откладывать каждый месяц."
              action={<button type="button" className="btn pri" onClick={() => setEditing({})}>Поставить первую цель</button>}
            />
          </div>
        )}
      </Reveal>

      <Modal
        open={!!editing && (!editing.id || db.goals.some((g) => g.id === editing.id))}
        onClose={() => setEditing(null)} title={editing?.id ? 'Цель' : 'Новая цель'}
      >
        {editing && <GoalForm key={editing.id || 'new'} row={editing} ctx={ctx} onClose={() => setEditing(null)} onDelete={(r) => ctx.askDelete('goals', r)} />}
      </Modal>
      <Modal open={!!movingGoal} onClose={() => setMoving(null)} title={movingGoal ? movingGoal.title : ''}>
        {movingGoal && <MoveForm key={`${movingGoal.id}-${moving[1]}`} goal={movingGoal} dir={moving[1]} ctx={ctx} onClose={() => setMoving(null)} />}
      </Modal>
    </>
  );
}
