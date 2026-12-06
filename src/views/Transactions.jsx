import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Plus, Search, ArrowLeftRight, FileText, Zap, FileUp } from 'lucide-react';
import { KaspiImportModal } from '../components/KaspiImport.jsx';
import { Reveal } from '../motion.jsx';
import { Empty } from '../components/ui.jsx';
import PeriodPicker from '../components/PeriodPicker.jsx';
import { inPeriod, periodLabel } from '../lib/period.js';
import {
  tg, signed, parse, dayRel, dayFull, today, cap, plural,
} from '../lib/format.js';

// One operation: category, comment, amount. Income in green with a plus.
export function TxRow({ tx, onOpen, showDate }) {
  return (
    <button type="button" className="tx" onClick={() => onOpen(tx)}>
      <span className={`txk ${tx.kind}`} aria-hidden="true">{tx.kind === 'income' ? '+' : '−'}</span>
      <span className="txm">
        <b>{tx.category}{tx.invoice_id && <FileText className="i sm" aria-label="оплата счёта" />}{tx.auto && <Zap className="i sm" aria-label="записано автоматически" />}</b>
        <span>{[showDate && dayRel(tx.date), tx.note].filter(Boolean).join(' · ') || ' '}</span>
      </span>
      <strong className={tx.kind}>{signed(tx.kind === 'income' ? tx.amount : -tx.amount)}</strong>
    </button>
  );
}

const KINDS = [['all', 'Все'], ['expense', 'Расходы'], ['income', 'Доходы']];
// A year holds well over a thousand operations: draw them in portions, so the screen stays quick.
const STEP = 150;

export default function Transactions({ ctx }) {
  const { db, openTx, period, setPeriod } = ctx;
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [importing, setImporting] = useState(false);
  const [shown, setShown] = useState(STEP);
  // Typing stays instant; the list catches up a moment later.
  const q = useDeferredValue(query.trim().toLowerCase());
  useEffect(() => setShown(STEP), [period, kind, q]);

  const inRange = useMemo(() => db.transactions.filter((t) => inPeriod(t.date, period)), [db.transactions, period]);
  const income = inRange.reduce((a, t) => (t.kind === 'income' ? a + t.amount : a), 0);
  const expense = inRange.reduce((a, t) => (t.kind === 'expense' ? a + t.amount : a), 0);

  const days = useMemo(() => {
    const list = inRange
      .filter((t) => (kind === 'all' || t.kind === kind) && `${t.category} ${t.note}`.toLowerCase().includes(q))
      .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
    const groups = [];
    for (const t of list) {
      const last = groups[groups.length - 1];
      if (last?.date === t.date) last.items.push(t); else groups.push({ date: t.date, items: [t] });
    }
    return groups;
  }, [inRange, kind, q]);

  const count = days.reduce((a, d) => a + d.items.length, 0);
  // Whole days up to the portion size; the day that crosses it is shown whole.
  const visible = [];
  let drawn = 0;
  for (const d of days) {
    if (drawn >= shown) break;
    visible.push(d);
    drawn += d.items.length;
  }
  const rest = count - drawn;
  const net = income - expense;
  const label = periodLabel(period);
  // An older year is named, so a long period reads without guessing.
  const dayName = (d) => (d.slice(0, 4) === today().slice(0, 4) ? dayRel(d) : dayFull(d));

  return (
    <>
      <Reveal className="head">
        <div>
          <h1>Операции</h1>
          <p className="sub">
            {inRange.length
              ? `${inRange.length} ${plural(inRange.length, ['операция', 'операции', 'операций'])} · ${label} · итог ${signed(net)}`
              : `${label}: операций нет`}
          </p>
        </div>
        <div className="btns">
          <button type="button" className="btn" onClick={() => setImporting(true)}>
            <FileUp className="i" aria-hidden="true" />Выписка банка
          </button>
          <button type="button" className="btn pri" onClick={() => openTx({ kind: kind === 'income' ? 'income' : 'expense' })}>
            <Plus className="i" aria-hidden="true" />Операция
          </button>
        </div>
      </Reveal>
      <KaspiImportModal open={importing} onClose={() => setImporting(false)} ctx={ctx} />

      <Reveal className="bar glass">
        <PeriodPicker value={period} onChange={setPeriod} />
        <div className="seg" role="group" aria-label="Тип">
          {KINDS.map(([k, l]) => (
            <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>
          ))}
        </div>
        <label className="srch">
          <Search className="i" aria-hidden="true" />
          <input type="search" placeholder="Категория или комментарий" aria-label="Найти операцию" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </Reveal>

      <Reveal className="sum3">
        <div><span>Доходы</span><b className="income">{tg(income)}</b></div>
        <div><span>Расходы</span><b className="expense">{tg(expense)}</b></div>
        <div><span>Итог периода</span><b>{signed(net)}</b></div>
      </Reveal>

      <Reveal className="pn glass">
        {visible.map((d) => {
          const total = d.items.reduce((a, t) => a + (t.kind === 'income' ? t.amount : -t.amount), 0);
          return (
            <div className="day-g" key={d.date}>
              <div className="day-h">
                <b>{cap(dayName(d.date))}</b>
                <span>{parse(d.date).toLocaleDateString('ru-RU', { weekday: 'long' })}</span>
                <strong>{signed(total)}</strong>
              </div>
              <div className="txl">{d.items.map((t) => <TxRow key={t.id} tx={t} onOpen={openTx} />)}</div>
            </div>
          );
        })}
        {rest > 0 && (
          <button type="button" className="btn more" onClick={() => setShown((n) => n + STEP * 2)}>
            Показать ещё {Math.min(rest, STEP * 2)} из {rest}
          </button>
        )}
        {!count && (inRange.length
          ? <p className="none">Ничего не нашлось. Измените фильтр или запрос.</p>
          : <Empty icon={ArrowLeftRight} title={`${label}: операций нет`} text="Выберите другой период, загрузите выписку Kaspi или запишите операцию." action={<button type="button" className="btn pri" onClick={() => openTx({ kind: 'expense' })}>Записать расход</button>} />)}
      </Reveal>
    </>
  );
}
