import { useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Wallet, TrendingUp, TrendingDown, Hourglass, ArrowLeftRight, ListChecks,
  ArrowUpRight, Mic, FilePlus2, ListPlus, CalendarPlus, CalendarRange,
} from 'lucide-react';
import { Card, CountUp, Reveal, ease } from '../motion.jsx';
import { Empty } from '../components/ui.jsx';
import { TaskRow } from './Tasks.jsx';
import { TxRow } from './Transactions.jsx';
import {
  tg, signed, monthOf, shiftMonth, monthKey, monthIn, monthGen, monthYear, cap, today, iso, time, plural, addDays,
} from '../lib/format.js';
import { invoiceTotal, invoiceState, nextNumber } from '../lib/invoice.js';
import { accountsTotal } from '../lib/accounts.js';
import { AccountsCard } from '../components/Accounts.jsx';

const DAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

export function sumBy(list, kind) {
  return list.reduce((a, t) => (t.kind === kind ? a + t.amount : a), 0);
}

function Ring({ pct, note }) {
  const C = 2 * Math.PI * 52;
  return (
    <div className="ring">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="tr" cx="60" cy="60" r="52" />
        <motion.circle
          className="pr" cx="60" cy="60" r="52" strokeDasharray={C}
          initial={{ strokeDashoffset: C }}
          animate={{ strokeDashoffset: C * (1 - Math.min(pct ?? 0, 100) / 100) }}
          transition={{ duration: 1.2, ease }}
        />
      </svg>
      <div><b>{pct === null ? '—' : `${pct}%`}</b><span>{pct === null ? 'доходов пока нет' : note}</span></div>
    </div>
  );
}

// Change against last month: for expenses a rise is bad news, for income it is good.
function Delta({ now, before, goodWhenUp }) {
  if (!before) return null;
  const pct = Math.round(((now - before) / before) * 100);
  if (!pct) return <span className="dl">как в прошлом</span>;
  const good = goodWhenUp ? pct > 0 : pct < 0;
  return <span className={`dl${good ? '' : ' bad'}`}>{pct > 0 ? '+' : '−'}{Math.abs(pct)}%</span>;
}

function Stat({ icon: Icon, label, value, note, delta, hot }) {
  return (
    <Card className={`stat glass${hot ? ' hot' : ''}`}>
      <div className="stt">
        <span className="si"><Icon className="i" aria-hidden="true" /></span>
        {delta}
      </div>
      <CountUp value={value} format={tg} />
      <p><b>{label}</b>{note}</p>
    </Card>
  );
}

function Today({ ctx }) {
  const { events, tasks } = ctx.db;
  const t = today();
  const now = new Date();
  const mon = new Date(now);
  mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const week = DAYS.map((name, k) => {
    const d = new Date(mon);
    d.setDate(mon.getDate() + k);
    const key = iso(d);
    return { name, key, date: d.getDate(), busy: events.some((e) => e.date === key) };
  });
  const list = events.filter((e) => e.date === t).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const due = tasks.filter((x) => !x.done && x.due === t).length;

  return (
    <Card className="cal glass">
      <div className="ctop">
        <span className="dnum">{String(now.getDate()).padStart(2, '0')}</span>
        <div>
          <b>{now.toLocaleDateString('ru-RU', { weekday: 'long' })}</b>
          <span>{now.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</span>
        </div>
      </div>
      <div className="wk">
        {week.map((w) => (
          <div key={w.key} className={`${w.key === t ? 'td' : ''}${w.busy ? ' busy' : ''}`}>{w.name}<b>{w.date}</b></div>
        ))}
      </div>
      <div>
        {list.map((e) => (
          <button type="button" className="mt" key={e.id} onClick={() => ctx.openEvent(e)}>
            <time>{e.time ? time(e.time) : 'весь день'}</time>
            <div><b>{e.title}</b>{e.place && <span>{e.place}</span>}</div>
          </button>
        ))}
        {!list.length && <p className="free">На сегодня событий нет{due ? `, но ${due} ${plural(due, ['дело', 'дела', 'дел'])} в списке` : ''}.</p>}
        <button type="button" className="lnk" onClick={() => ctx.openEvent({ date: t })}>+ Добавить событие</button>
      </div>
    </Card>
  );
}

// The everyday jobs one tap away, each with a line of what is waiting behind it.
function QuickActions({ ctx }) {
  const { db, openTx, openSmart, openTask, openEvent, openInvoice } = ctx;
  const t = today();
  const now = new Date();
  const mon = new Date(now);
  mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const weekStart = iso(mon);
  const weekEnd = addDays(weekStart, 6);

  const spentToday = db.transactions.reduce((a, x) => (x.kind === 'expense' && x.date === t ? a + x.amount : a), 0);
  const earnedMonth = sumBy(db.transactions.filter((x) => monthKey(x.date) === monthOf()), 'income');
  const waiting = db.invoices.filter((i) => ['sent', 'overdue'].includes(invoiceState(i))).length;
  const dueToday = db.tasks.filter((x) => !x.done && x.due && x.due <= t).length;
  const eventsToday = db.events.filter((e) => e.date === t).length;
  const weekCount = db.events.filter((e) => e.date >= weekStart && e.date <= weekEnd).length
    + db.tasks.filter((x) => !x.done && x.due && x.due >= weekStart && x.due <= weekEnd).length;

  const actions = [
    { icon: Mic, title: 'Сказать или вставить', note: spentToday ? `сегодня потрачено ${tg(spentToday)}` : '«кофе 5000» или SMS банка', run: openSmart },
    { icon: ArrowUpRight, title: 'Записать доход', note: earnedMonth ? `за месяц ${tg(earnedMonth)}` : 'в этом месяце пока нет', run: () => openTx({ kind: 'income' }), tone: 'ok' },
    {
      icon: FilePlus2, title: 'Выставить счёт', note: waiting ? `${waiting} ${plural(waiting, ['ждёт', 'ждут', 'ждут'])} оплаты` : 'все оплачены',
      run: () => openInvoice({ number: nextNumber(db.invoices), issued: t, due: addDays(t, 7), items: [], status: 'draft', client_details: '' }),
    },
    { icon: ListPlus, title: 'Добавить дело', note: dueToday ? `${dueToday} на сегодня` : 'на сегодня пусто', run: () => openTask({ due: t }) },
    { icon: CalendarPlus, title: 'Новое событие', note: eventsToday ? `${eventsToday} сегодня` : 'сегодня свободно', run: () => openEvent({ date: t }) },
    { icon: CalendarRange, title: 'План недели', note: weekCount ? `${weekCount} ${plural(weekCount, ['пункт', 'пункта', 'пунктов'])}` : 'неделя свободна', run: () => { window.location.hash = 'schedule'; } },
  ];

  return (
    <Reveal className="qa">
      <ul aria-label="Быстрые действия">
        {actions.map((a) => {
          const Icon = a.icon;
          return (
            <li key={a.title}>
              <motion.button
                type="button" className={`qab${a.tone ? ` ${a.tone}` : ''}`} onClick={a.run}
                whileHover={{ y: -3 }} transition={{ type: 'spring', stiffness: 320, damping: 22 }}
              >
                <span className="si"><Icon className="i" aria-hidden="true" /></span>
                <span className="txm"><b>{a.title}</b><span>{a.note}</span></span>
              </motion.button>
            </li>
          );
        })}
      </ul>
    </Reveal>
  );
}

export default function Overview({ ctx }) {
  const { db, openTx } = ctx;
  const { transactions, invoices, tasks, profile, accounts } = db;
  const m = monthOf();
  const prev = shiftMonth(m, -1);

  const s = useMemo(() => {
    const cur = transactions.filter((t) => monthKey(t.date) === m);
    const old = transactions.filter((t) => monthKey(t.date) === prev);
    const income = sumBy(cur, 'income');
    const expense = sumBy(cur, 'expense');
    const byCat = {};
    cur.filter((t) => t.kind === 'expense').forEach((t) => { byCat[t.category] = (byCat[t.category] || 0) + t.amount; });
    const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
    const unpaid = invoices.filter((i) => ['sent', 'overdue'].includes(invoiceState(i)));
    const overdue = unpaid.filter((i) => invoiceState(i) === 'overdue');
    return {
      income, expense, top,
      prevIncome: sumBy(old, 'income'),
      prevExpense: sumBy(old, 'expense'),
      balance: sumBy(transactions, 'income') - sumBy(transactions, 'expense'),
      held: accounts.length ? accountsTotal(accounts, transactions) : null,
      owed: unpaid.reduce((a, i) => a + invoiceTotal(i), 0),
      unpaid: unpaid.length,
      overdue: overdue.length,
    };
  }, [transactions, invoices, accounts, m, prev]);

  const recent = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at))
    .slice(0, 6);
  const t = today();
  const upcoming = tasks
    .filter((x) => !x.done)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))
    .slice(0, 5);

  const now = new Date();
  const hr = now.getHours();
  const hello = hr < 5 ? 'Доброй ночи' : hr < 12 ? 'Доброе утро' : hr < 18 ? 'Добрый день' : 'Добрый вечер';
  const first = (profile?.name || '').trim().split(/\s+/)[0];
  const net = s.income - s.expense;
  const days = now.getDate();
  const spentPct = s.income ? Math.round((s.expense / s.income) * 100) : null;
  const todayCount = tasks.filter((x) => !x.done && x.due && x.due <= t).length;

  return (
    <>
      <Reveal className="head">
        <div>
          <span className="eyebrow">{now.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <h1>{first ? <>{hello}, <span className="nm">{first}</span></> : hello}</h1>
          <p className="sub">
            {todayCount
              ? `${todayCount} ${plural(todayCount, ['дело', 'дела', 'дел'])} на сегодня`
              : 'Дел на сегодня нет — можно заняться деньгами.'}
          </p>
        </div>
      </Reveal>

      <QuickActions ctx={ctx} />

      <Reveal className="g-top">
        <Card className="hero">
          <div>
            <span className="tag">{cap(monthYear(m))} · {days}-й день</span>
            {s.income || s.expense ? (
              <>
                <h2><em>Итог {monthGen(m)}</em> {signed(net)}</h2>
                <p>
                  Доходы минус расходы за месяц по всем картам: {tg(s.income)} − {tg(s.expense)}.
                  {net < 0 ? ' Потрачено больше, чем пришло.' : ''}
                  {s.top ? ` Больше всего ушло на «${s.top[0]}» — ${tg(s.top[1])}.` : ''}
                </p>
              </>
            ) : (
              <>
                <h2><em>Новый</em> месяц, чистый лист</h2>
                <p>Запишите первый доход или расход — здесь появится итог {monthGen(m)}.</p>
              </>
            )}
            <div className="hs">
              <div><b>{tg(s.income)}</b><span>доходы</span></div>
              <div><b>{tg(s.expense)}</b><span>расходы</span></div>
              <div><b>{tg(s.expense / days)}</b><span>в среднем в день</span></div>
            </div>
            <div className="btns">
              <button type="button" className="btn wh" onClick={() => openTx({ kind: 'expense' })}>Записать расход</button>
              <button type="button" className="btn lt" onClick={() => openTx({ kind: 'income' })}>Записать доход</button>
            </div>
          </div>
          <Ring pct={spentPct} note="дохода потрачено" />
        </Card>
        <Today ctx={ctx} />
      </Reveal>

      <Reveal className="st">
        {s.held === null
          ? <Stat icon={Wallet} label="Баланс" value={s.balance} note="все доходы минус все расходы в записях" />
          : <Stat icon={Wallet} label="На счетах" value={s.held} note={`${accounts.length} ${plural(accounts.length, ['счёт', 'счёта', 'счетов'])}, по вашим остаткам`} />}
        <Stat
          icon={TrendingUp} label="Доходы за месяц" value={s.income} note={`в ${monthIn(prev)}: ${tg(s.prevIncome)}`}
          delta={<Delta now={s.income} before={s.prevIncome} goodWhenUp />}
        />
        <Stat
          icon={TrendingDown} label="Расходы за месяц" value={s.expense} note={`в ${monthIn(prev)}: ${tg(s.prevExpense)}`}
          delta={<Delta now={s.expense} before={s.prevExpense} />}
        />
        <Stat
          icon={Hourglass} label="Ждёт оплаты" value={s.owed} hot={s.overdue > 0}
          note={s.unpaid ? `${s.unpaid} ${plural(s.unpaid, ['счёт', 'счёта', 'счетов'])}${s.overdue ? `, ${s.overdue} просрочено` : ''}` : 'неоплаченных счетов нет'}
        />
      </Reveal>

      <Reveal className="g-acc">
        <AccountsCard ctx={ctx} />
      </Reveal>

      <Reveal className="g-bot">
        <Card className="pn glass">
          <div className="ph"><h3>Последние операции</h3><a href="#transactions">Все операции</a></div>
          {recent.length
            ? <div className="txl">{recent.map((x) => <TxRow key={x.id} tx={x} onOpen={openTx} showDate />)}</div>
            : <Empty icon={ArrowLeftRight} title="Операций пока нет" text="Начните с сегодняшних трат: кофе, продукты, такси." action={<button type="button" className="btn pri" onClick={() => openTx({ kind: 'expense' })}>Записать расход</button>} />}
        </Card>
        <Card className="pn glass">
          <div className="ph"><h3>Дела</h3><a href="#tasks">Все дела</a></div>
          {upcoming.length
            ? upcoming.map((x) => <TaskRow key={x.id} task={x} ctx={ctx} />)
            : <Empty icon={ListChecks} title="Список дел пуст" text="Запишите, что нужно не забыть: оплатить интернет, позвонить, сдать отчёт." action={<button type="button" className="btn" onClick={() => ctx.openTask({})}>Добавить дело</button>} />}
        </Card>
      </Reveal>
    </>
  );
}
