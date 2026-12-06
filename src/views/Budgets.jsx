import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, WalletCards, Wallet, Receipt, PiggyBank } from 'lucide-react';
import { Card, Reveal, Fill } from '../motion.jsx';
import { Modal, Field, Empty } from '../components/ui.jsx';
import { parseAmount } from '../components/forms.jsx';
import MonthPicker from '../components/MonthPicker.jsx';
import { CATEGORIES } from '../lib/constants.js';
import { tg, monthOf, monthGen, plural } from '../lib/format.js';
import { budgetRows, spentByCategory, catKey, daysLeft } from '../lib/budget.js';

const BAR = { ok: 'var(--wine)', warn: '#f2a541', bad: 'var(--bad)' };

// A round limit a little above what was spent: 23 400 → 25 000.
const suggest = (spent) => {
  const step = spent >= 100000 ? 10000 : spent >= 10000 ? 5000 : 1000;
  return Math.ceil((spent * 1.1) / step) * step;
};

function BudgetCard({ b, isCurrent, onEdit }) {
  let note;
  if (b.rest < 0) note = <span className="bad">Перерасход {tg(-b.rest)}</span>;
  else if (b.rest === 0) note = 'Лимит исчерпан ровно';
  else if (isCurrent && b.perDay) note = <>Осталось {tg(b.rest)} · можно ≈ {tg(b.perDay)} в день</>;
  else note = <>Осталось {tg(b.rest)}</>;

  return (
    <Card className={`bud glass t-${b.tone}`}>
      <div className="btop">
        <h3>{b.category}</h3>
        <span className={`pill ${b.tone === 'bad' ? 'bad' : b.tone === 'warn' ? 'warn' : 'n'}`}>{b.pct}%</span>
        <button type="button" className="ib" onClick={() => onEdit(b)} aria-label={`Изменить бюджет «${b.category}»`}>
          <Pencil className="i" aria-hidden="true" />
        </button>
      </div>
      <div className="gsum">
        <strong>{tg(b.spent)}</strong>
        <span>из {tg(b.amount)}</span>
      </div>
      <div className="gbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(b.pct, 100)} aria-label={`Потрачено ${b.pct}% бюджета`}>
        <Fill pct={Math.min(b.pct, 100)} color={BAR[b.tone]} />
      </div>
      <p className="gplan">{note}</p>
    </Card>
  );
}

function BudgetForm({ row, ctx, used, onClose, onDelete }) {
  const { db } = ctx;
  const [f, setF] = useState({ category: row.category || '', amount: row.amount ? String(row.amount).replace('.', ',') : '' });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const taken = new Set(db.budgets.filter((b) => b.id !== row.id).map((b) => catKey(b.category)));
  const options = [...new Set([...used, ...CATEGORIES.expense])].filter((c) => !taken.has(catKey(c)));

  const submit = async (e) => {
    e.preventDefault();
    const amount = parseAmount(f.amount);
    const next = {};
    if (!f.category.trim()) next.category = 'Выберите или впишите категорию расходов';
    else if (taken.has(catKey(f.category))) next.category = 'Для этой категории бюджет уже есть';
    if (!(amount > 0)) next.amount = 'Введите сумму больше нуля';
    setErrs(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const ok = await db.save('budgets', { id: row.id, category: f.category.trim(), amount });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <form onSubmit={submit} noValidate>
      <Field id="bd-cat" label="Категория расходов" error={errs.category}>
        <input id="bd-cat" list="bd-cats" autoComplete="off" maxLength={80} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-invalid={!!errs.category} />
        <datalist id="bd-cats">{options.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>
      {!row.id && (
        <div className="chips" aria-label="Быстрый выбор категории">
          {options.slice(0, 8).map((c) => (
            <button type="button" key={c} className={f.category === c ? 'on' : ''} onClick={() => setF({ ...f, category: c })}>{c}</button>
          ))}
        </div>
      )}
      <Field id="bd-amount" label="Лимит в месяц, ₸" error={errs.amount} hint="Повторяется каждый месяц">
        <input id="bd-amount" inputMode="decimal" autoComplete="off" placeholder="0" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} aria-invalid={!!errs.amount} />
      </Field>
      <div className="btns dlg-f">
        {row.id && (
          <button type="button" className="btn ghost danger" onClick={() => onDelete(row)}>
            <Trash2 className="i" aria-hidden="true" />Удалить
          </button>
        )}
        <span className="grow" />
        <button type="button" className="btn" onClick={onClose}>Отмена</button>
        <button type="submit" className="btn pri" disabled={busy}>{busy ? 'Сохраняю…' : row.id ? 'Сохранить' : 'Создать бюджет'}</button>
      </div>
    </form>
  );
}

export default function Budgets({ ctx }) {
  const { db } = ctx;
  const [month, setMonth] = useState(monthOf());
  const [editing, setEditing] = useState(null);
  const isCurrent = month === monthOf();

  const rows = useMemo(
    () => budgetRows(db.budgets, db.transactions, month).sort((a, b) => b.pct - a.pct || a.category.localeCompare(b.category)),
    [db.budgets, db.transactions, month],
  );
  // Spending this month in categories that have no limit yet, largest first.
  const loose = useMemo(() => {
    const has = new Set(db.budgets.map((b) => catKey(b.category)));
    return [...spentByCategory(db.transactions, month).entries()]
      .filter(([k]) => !has.has(k)).map(([, v]) => v).sort((a, b) => b.spent - a.spent);
  }, [db.budgets, db.transactions, month]);
  const used = useMemo(() => [...spentByCategory(db.transactions, month).values()].map((v) => v.name), [db.transactions, month]);

  const limit = rows.reduce((a, b) => a + b.amount, 0);
  const spent = rows.reduce((a, b) => a + b.spent, 0);
  const rest = limit - spent;
  const over = rows.filter((b) => b.rest < 0).length;
  const days = daysLeft(month);

  return (
    <>
      <Reveal className="head">
        <div>
          <h1>Бюджеты</h1>
          <p className="sub">Лимиты трат по категориям. Задаются один раз и действуют каждый месяц.</p>
        </div>
        <div className="btns">
          <MonthPicker value={month} onChange={setMonth} />
          <button type="button" className="btn pri" onClick={() => setEditing({})}>
            <Plus className="i" aria-hidden="true" />Новый бюджет
          </button>
        </div>
      </Reveal>

      {rows.length > 0 && (
        <Reveal className="st st3">
          <Card className="stat glass">
            <div className="stt"><span className="si"><Wallet className="i" aria-hidden="true" /></span></div>
            <strong>{tg(limit)}</strong>
            <p><b>Бюджет на месяц</b>{rows.length} {plural(rows.length, ['категория', 'категории', 'категорий'])}</p>
          </Card>
          <Card className="stat glass">
            <div className="stt">
              <span className="si"><Receipt className="i" aria-hidden="true" /></span>
              {limit > 0 && <span className={`dl${spent > limit ? ' bad' : ''}`}>{Math.round((spent / limit) * 100)}%</span>}
            </div>
            <strong>{tg(spent)}</strong>
            <p><b>Потрачено</b>в этих категориях за {monthGen(month)}</p>
          </Card>
          <Card className={`stat glass${rest < 0 ? ' hot' : ''}`}>
            <div className="stt"><span className="si"><PiggyBank className="i" aria-hidden="true" /></span></div>
            <strong>{tg(Math.abs(rest))}</strong>
            <p>
              <b>{rest < 0 ? 'Перерасход' : 'Осталось'}</b>
              {over ? `превышено: ${over} ${plural(over, ['бюджет', 'бюджета', 'бюджетов'])}` : isCurrent && rest > 0 && days ? `≈ ${tg(rest / days)} в день до конца месяца` : 'все бюджеты в норме'}
            </p>
          </Card>
        </Reveal>
      )}

      <Reveal>
        {rows.length ? (
          <div className="goals">
            {rows.map((b) => <BudgetCard key={b.id} b={b} isCurrent={isCurrent} onEdit={setEditing} />)}
          </div>
        ) : (
          <div className="pn glass">
            <Empty
              icon={WalletCards} title="Бюджетов пока нет"
              text="Задайте лимит на категорию — например, 60 000 ₸ в месяц на кафе. Покажем, сколько осталось и сколько можно тратить в день."
              action={<button type="button" className="btn pri" onClick={() => setEditing({})}>Задать первый бюджет</button>}
            />
          </div>
        )}
      </Reveal>

      {loose.length > 0 && (
        <Reveal>
          <Card className="pn glass loose">
            <div className="ph"><h3>Траты без бюджета</h3><span className="hint">за {monthGen(month)}</span></div>
            {loose.map((c) => (
              <div className="lrow" key={c.name}>
                <b>{c.name}</b>
                <strong>{tg(c.spent)}</strong>
                <button type="button" className="btn sm" onClick={() => setEditing({ category: c.name, amount: suggest(c.spent) })}>Задать лимит</button>
              </div>
            ))}
          </Card>
        </Reveal>
      )}

      <Modal
        open={!!editing && (!editing.id || db.budgets.some((b) => b.id === editing.id))}
        onClose={() => setEditing(null)} title={editing?.id ? `Бюджет: ${editing.category}` : 'Новый бюджет'}
      >
        {editing && <BudgetForm key={editing.id || editing.category || 'new'} row={editing} ctx={ctx} used={used} onClose={() => setEditing(null)} onDelete={(r) => ctx.askDelete('budgets', r)} />}
      </Modal>
    </>
  );
}
