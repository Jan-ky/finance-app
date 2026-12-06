import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { supabase } from './lib/supabase.js';
import { useData } from './lib/store.js';
import { NAV } from './lib/constants.js';
import { today } from './lib/format.js';
import { defaultPeriod } from './lib/period.js';
import { invoiceState } from './lib/invoice.js';
import { useHashRoute } from './useHashRoute.js';
import { page } from './motion.jsx';
import Auth, { NewPassword } from './components/Auth.jsx';
import Sidebar from './components/Sidebar.jsx';
import Topbar from './components/Topbar.jsx';
import TabBar from './components/TabBar.jsx';
import { Confirm, Toast } from './components/ui.jsx';
import { TxModal, TaskModal, EventModal } from './components/forms.jsx';
import { SmartModal } from './components/SmartEntry.jsx';
import Overview from './views/Overview.jsx';

// The home screen comes with the app; the others load the first time they are opened,
// and all of them in the background soon after, so they open without internet too.
const LOADERS = [
  () => import('./views/Transactions.jsx'), () => import('./views/Analytics.jsx'), () => import('./views/Invoices.jsx'),
  () => import('./views/Goals.jsx'), () => import('./views/Budgets.jsx'), () => import('./views/Tasks.jsx'),
  () => import('./views/Schedule.jsx'), () => import('./views/Settings.jsx'),
];
const [Transactions, Analytics, Invoices, Goals, Budgets, Tasks, Schedule, Settings] = LOADERS.map((f) => lazy(f));

// Who was signed in last, so the app still opens without internet when the sign-in cannot be refreshed.
const LAST_USER = 'fin-user';
function remember(s) {
  if (s) localStorage.setItem(LAST_USER, JSON.stringify({ user: { id: s.user.id, email: s.user.email } }));
  return s;
}
function lastUser() {
  if (navigator.onLine) return null;
  try { return JSON.parse(localStorage.getItem(LAST_USER)); } catch { return null; }
}

const ITEMS = NAV.flatMap((g) => g.items);
const IDS = ITEMS.map((i) => i.id);
const VIEWS = { overview: Overview, transactions: Transactions, analytics: Analytics, budgets: Budgets, invoices: Invoices, goals: Goals, tasks: Tasks, schedule: Schedule, settings: Settings };

export default function App() {
  const [session, setSession] = useState(undefined);
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(remember(data.session) || lastUser()));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT') localStorage.removeItem(LAST_USER);
      setSession(remember(s) || (event === 'SIGNED_OUT' ? null : lastUser()));
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <div className="splash" aria-busy="true"><span className="logo">₸</span></div>;
  if (recovery) return <NewPassword onDone={() => setRecovery(false)} />;
  if (!session) return <Auth />;
  return <Shell key={session.user.id} user={session.user} />;
}

// Categories the person already uses come first in the form, most used first.
function usedCategories(transactions) {
  const out = {};
  for (const kind of ['expense', 'income']) {
    const n = {};
    transactions.filter((t) => t.kind === kind).forEach((t) => { n[t.category] = (n[t.category] || 0) + 1; });
    out[kind] = Object.keys(n).sort((a, b) => n[b] - n[a]);
  }
  return out;
}

const DELETE_TEXT = {
  transactions: ['Удалить операцию?', 'Сумма пропадёт из всех итогов.'],
  tasks: ['Удалить дело?', 'Дело исчезнет из списка и календаря.'],
  events: ['Удалить событие?', 'Событие исчезнет из календаря.'],
  invoices: ['Удалить счёт?', 'Если по счёту была оплата, она останется в операциях.'],
  budgets: ['Удалить бюджет?', 'Лимит для категории исчезнет. Сами операции останутся.'],
  goals: ['Удалить цель?', 'Цель и накопленная в ней сумма пропадут из списка. Операции не изменятся.'],
};

function Shell({ user }) {
  const db = useData(user);
  const route = useHashRoute(IDS, 'overview');
  const label = ITEMS.find((i) => i.id === route)?.label ?? '';

  const [tx, setTx] = useState(null);
  // One period for Operations and Analytics, so switching screens keeps what the person is looking at.
  const [period, setPeriod] = useState(defaultPeriod);
  const [smart, setSmart] = useState(false);
  const [task, setTask] = useState(null);
  const [event, setEvent] = useState(null);
  const [del, setDel] = useState(null); // [table, row]
  const [invoiceToOpen, setInvoiceToOpen] = useState(null); // picked in the search, opened by the Invoices screen

  const categories = useMemo(() => usedCategories(db.transactions), [db.transactions]);

  useEffect(() => {
    if (db.status !== 'ready' || !navigator.onLine) return undefined;
    const t = setTimeout(() => LOADERS.forEach((f) => f().catch(() => {})), 2500);
    return () => clearTimeout(t);
  }, [db.status]);

  const askDelete = (table, row) => setDel([table, row]);
  const confirmDelete = async () => {
    const [table, row] = del;
    setDel(null);
    if (await db.remove(table, row.id)) {
      if (table === 'transactions') setTx(null);
      if (table === 'tasks') setTask(null);
      if (table === 'events') setEvent(null);
    }
  };

  const badges = useMemo(() => {
    const t = today();
    const due = db.tasks.filter((x) => !x.done && x.due && x.due <= t).length;
    const overdue = db.invoices.filter((i) => invoiceState(i) === 'overdue').length;
    return {
      tasks: due ? [due, 'на сегодня и просрочено'] : null,
      invoices: overdue ? [overdue, 'просрочено'] : null,
    };
  }, [db.tasks, db.invoices]);

  const ctx = {
    db, user, categories, period, setPeriod,
    openTx: (row = {}) => setTx(row),
    openSmart: () => setSmart(true),
    openTask: (row = {}) => setTask(row),
    openEvent: (row = {}) => setEvent(row),
    openInvoice: (row) => { setInvoiceToOpen(row); window.location.hash = 'invoices'; },
    invoiceToOpen,
    clearInvoiceToOpen: () => setInvoiceToOpen(null),
    askDelete,
  };

  const View = VIEWS[route];
  const animations = db.profile?.animations ?? true;

  return (
    <MotionConfig reducedMotion={animations ? 'user' : 'always'}>
      <div className="app">
        <Sidebar route={route} badges={badges} />
        <div className="mcol">
          <Topbar ctx={ctx} profile={db.profile || { name: '', role: '' }} email={user.email} />
          <main>
            {db.status === 'ready' && <NetLine db={db} />}
            {db.status === 'loading' && <div className="loading" aria-busy="true">Загружаю ваши данные…</div>}
            {db.status === 'failed' && (
              <div className="loading">
                <p>{db.error}</p>
                <div className="btns">
                  <button type="button" className="btn pri" onClick={() => { db.setError(''); db.reload(); }}>Повторить</button>
                  <button type="button" className="btn" onClick={() => supabase.auth.signOut()}>Выйти</button>
                </div>
              </div>
            )}
            {db.status === 'ready' && (
              <AnimatePresence mode="wait">
                <motion.section key={route} aria-label={label} variants={page} initial="hidden" animate="show" exit="exit">
                  <Suspense fallback={<div className="loading" aria-busy="true">Открываю…</div>}>
                    <View ctx={ctx} />
                  </Suspense>
                </motion.section>
              </AnimatePresence>
            )}
          </main>
        </div>
      </div>
      <TabBar route={route} badges={badges} onAdd={() => setSmart(true)} />

      <TxModal row={tx} onClose={() => setTx(null)} save={db.save} categories={categories} transactions={db.transactions} updateMany={db.updateMany} onDelete={(r) => askDelete('transactions', r)} />
      <SmartModal open={smart} onClose={() => setSmart(false)} ctx={ctx} categories={categories} />
      <TaskModal row={task} onClose={() => setTask(null)} save={db.save} onDelete={(r) => askDelete('tasks', r)} />
      <EventModal row={event} onClose={() => setEvent(null)} save={db.save} onDelete={(r) => askDelete('events', r)} />
      <Confirm
        open={!!del}
        title={del ? DELETE_TEXT[del[0]][0] : ''}
        text={del ? DELETE_TEXT[del[0]][1] : ''}
        onYes={confirmDelete}
        onNo={() => setDel(null)}
      />
      <Toast text={db.status === 'ready' ? db.error : ''} onClose={() => db.setError('')} />
    </MotionConfig>
  );
}

// Without internet: what happens to new records. Back online: that they were sent.
function NetLine({ db }) {
  const n = db.pending;
  const waiting = n ? ` Ждут отправки: ${n}.` : '';
  let text = '';
  if (!db.online) text = `Нет интернета — записи сохранятся здесь и отправятся сами.${waiting}`;
  else if (n) text = `Отправляю записи, сделанные без интернета: ${n}…`;
  else if (db.synced) text = 'Записи, сделанные без интернета, отправлены.';
  return <p className={`net${text ? '' : ' off'}`} role="status">{text}</p>;
}
