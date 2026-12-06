import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Bell, FileText, ListChecks, CalendarDays, TrendingDown, CheckCheck, WalletCards } from 'lucide-react';
import { tg, today, addDays, dayRel, time, monthOf, shiftMonth, monthKey, plural } from '../lib/format.js';
import { invoiceTotal, invoiceState } from '../lib/invoice.js';
import { budgetRows } from '../lib/budget.js';

// What deserves a nudge, worked out from the person's own records; nothing is stored on the server.
// Each key carries the date or state it is about, so a moved deadline comes back as a new notice.
function build(db) {
  const t = today();
  const soon = addDays(t, 3);
  const out = [];

  db.invoices.forEach((i) => {
    const st = invoiceState(i);
    if (st === 'overdue') {
      out.push({ key: `inv-over-${i.id}-${i.due}`, tone: 'bad', icon: FileText, title: `Счёт №${i.number} просрочен`, text: `${i.client} · ${tg(invoiceTotal(i))}, срок был ${dayRel(i.due)}`, go: { invoice: i }, rank: 0 });
    } else if (st === 'sent' && i.due && i.due >= t && i.due <= soon) {
      out.push({ key: `inv-soon-${i.id}-${i.due}`, tone: 'warn', icon: FileText, title: `Счёт №${i.number}: срок ${dayRel(i.due)}`, text: `${i.client} · ждёт оплаты ${tg(invoiceTotal(i))}`, go: { invoice: i }, rank: 2 });
    }
  });

  db.tasks.filter((x) => !x.done && x.due && x.due <= t).forEach((x) => {
    const late = x.due < t;
    out.push({ key: `task-${x.id}-${x.due}`, tone: late ? 'bad' : 'warn', icon: ListChecks, title: x.title, text: late ? `Дело просрочено · было на ${dayRel(x.due)}` : 'Дело на сегодня', go: { task: x }, rank: late ? 1 : 3 });
  });

  const tomorrow = addDays(t, 1);
  db.events.filter((e) => e.date === t || e.date === tomorrow).forEach((e) => {
    out.push({ key: `ev-${e.id}-${e.date}-${e.time || ''}`, tone: 'info', icon: CalendarDays, title: e.title, text: [dayRel(e.date), e.time ? `в ${time(e.time)}` : 'весь день', e.place].filter(Boolean).join(' · '), go: { event: e }, rank: e.date === t ? 3 : 4 });
  });

  // Spending this month has passed all of last month's.
  const m = monthOf();
  const spent = (key) => db.transactions.reduce((a, x) => (x.kind === 'expense' && monthKey(x.date) === key ? a + x.amount : a), 0);
  const now = spent(m);
  const before = spent(shiftMonth(m, -1));
  if (before > 0 && now > before) {
    out.push({ key: `spend-${m}`, tone: 'warn', icon: TrendingDown, title: 'Расходы выше прошлого месяца', text: `Уже ${tg(now)} — это на ${tg(now - before)} больше, чем за весь прошлый месяц`, go: { nav: 'analytics' }, rank: 5 });
  }

  // Budgets of this month: amber from 80 %, red once over the limit.
  budgetRows(db.budgets || [], db.transactions, m).forEach((b) => {
    if (b.tone === 'ok') return;
    const over = b.tone === 'bad';
    out.push({
      key: `bud-${b.id}-${m}-${b.tone}`, tone: over ? 'bad' : 'warn', icon: WalletCards,
      title: over ? `Бюджет «${b.category}» превышен` : `Бюджет «${b.category}»: потрачено ${b.pct}%`,
      text: over ? `${tg(b.spent)} из ${tg(b.amount)} — сверх лимита ${tg(-b.rest)}` : `Осталось ${tg(b.rest)} из ${tg(b.amount)} до конца месяца`,
      go: { nav: 'budgets' }, rank: over ? 1 : 4,
    });
  });

  return out.sort((a, b) => a.rank - b.rank);
}

const storeKey = (userId) => `seen:${userId}`;
function loadSeen(userId) {
  try { return new Set(JSON.parse(localStorage.getItem(storeKey(userId)) || '[]')); } catch { return new Set(); }
}

export default function Notifications({ ctx }) {
  const userId = ctx.user?.id || 'local';
  const items = useMemo(() => build(ctx.db), [ctx.db]);
  const [seen, setSeen] = useState(() => loadSeen(userId));
  const [open, setOpen] = useState(false);
  const wrap = useRef(null);
  const btn = useRef(null);
  const panelId = useId();

  // Keep only keys that still mean something, so the list in the browser never grows without end.
  const save = (next) => {
    const live = new Set(items.map((i) => i.key));
    const kept = [...next].filter((k) => live.has(k));
    setSeen(new Set(kept));
    try { localStorage.setItem(storeKey(userId), JSON.stringify(kept)); } catch { /* private mode */ }
  };

  const unread = items.filter((i) => !seen.has(i.key)).length;

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!wrap.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const pick = (n) => {
    save(new Set([...seen, n.key]));
    setOpen(false);
    const g = n.go;
    if (g.nav) window.location.hash = g.nav;
    if (g.task) ctx.openTask(g.task);
    if (g.event) ctx.openEvent(g.event);
    if (g.invoice) ctx.openInvoice(g.invoice);
  };

  const label = unread ? `Уведомления: ${unread} ${plural(unread, ['новое', 'новых', 'новых'])}` : 'Уведомления';

  return (
    <div className="tbell" ref={wrap}>
      <button
        ref={btn} type="button" className="tround" onClick={() => setOpen(!open)}
        aria-expanded={open} aria-controls={panelId} aria-label={label} title="Уведомления"
      >
        <Bell className="i" aria-hidden="true" />
        {unread > 0 && <span className="tbadge" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="tpanel" id={panelId} role="region" aria-label="Уведомления">
          <div className="tph">
            <b>Уведомления</b>
            {unread > 0 && (
              <button type="button" className="lnk" onClick={() => save(new Set(items.map((i) => i.key)))}>
                <CheckCheck className="i" aria-hidden="true" />Прочитать все
              </button>
            )}
          </div>
          {items.length ? (
            <ul className="tnl">
              {items.map((n) => {
                const Icon = n.icon;
                const isNew = !seen.has(n.key);
                return (
                  <li key={n.key}>
                    <button type="button" className={`tni ${n.tone}${isNew ? ' new' : ''}`} onClick={() => pick(n)}>
                      <span className="si"><Icon className="i" aria-hidden="true" /></span>
                      <span className="txm"><b>{n.title}</b><span>{n.text}</span></span>
                      {isNew && <span className="tdot"><span className="vh">новое</span></span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="tnone">Всё спокойно: просроченных счетов и дел нет, на сегодня и завтра событий нет.</p>
          )}
        </div>
      )}
    </div>
  );
}
