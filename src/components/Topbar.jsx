import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search, Plus, X, ArrowLeftRight, FileText, ListChecks, CalendarDays, Sun, Moon, Target } from 'lucide-react';
import { NAV } from '../lib/constants.js';
import { signed, tg, dayRel, time } from '../lib/format.js';
import Avatar from './Avatar.jsx';
import { invoiceTotal } from '../lib/invoice.js';
import { currentTheme, setTheme } from '../lib/theme.js';
import Notifications from './Notifications.jsx';

const ITEMS = NAV.flatMap((g) => g.items);
const LIMIT = 5;

// Lower-case and fold ё, so «счет» finds «счёт».
const norm = (s) => String(s ?? '').toLowerCase().replace(/ё/g, 'е');

// Everything the person has, matched against what they typed; a few of each kind.
function find(q, db) {
  const t = norm(q.trim());
  if (!t) return [];
  const digits = t.replace(/\s/g, '');
  const isNum = /^\d+$/.test(digits);
  const has = (...fields) => fields.some((f) => norm(f).includes(t));
  const amountHit = (v) => isNum && String(Math.round(v)).includes(digits);
  const groups = [];
  const add = (label, rows) => { if (rows.length) groups.push([label, rows.slice(0, LIMIT)]); };

  add('Разделы', ITEMS.filter((i) => has(i.label)).map((i) => ({
    key: `nav-${i.id}`, icon: i.icon, title: i.label, meta: 'перейти в раздел', go: { nav: i.id },
  })));
  add('Операции', [...db.transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((x) => has(x.category, x.note) || amountHit(x.amount))
    .map((x) => ({
      key: `tx-${x.id}`, icon: ArrowLeftRight, title: x.note || x.category,
      meta: [x.note ? x.category : '', dayRel(x.date)].filter(Boolean).join(' · '),
      right: signed(x.kind === 'income' ? x.amount : -x.amount), cls: x.kind, go: { tx: x },
    })));
  add('Счета', db.invoices
    .filter((i) => has(i.client, `№${i.number}`, `счёт ${i.number}`, i.note) || (isNum && String(i.number) === digits) || amountHit(invoiceTotal(i)))
    .map((i) => ({
      key: `inv-${i.id}`, icon: FileText, title: `Счёт №${i.number} · ${i.client}`,
      meta: `от ${dayRel(i.issued)}`, right: tg(invoiceTotal(i)), go: { invoice: i },
    })));
  add('Цели', (db.goals || []).filter((g) => has(g.title)).map((g) => ({
    key: `goal-${g.id}`, icon: Target, title: g.title,
    meta: `${tg(g.saved)} из ${tg(g.target)}`, go: { nav: 'goals' },
  })));
  add('Дела', db.tasks.filter((x) => has(x.title, x.note)).map((x) => ({
    key: `task-${x.id}`, icon: ListChecks, title: x.title,
    meta: x.done ? 'сделано' : x.due ? dayRel(x.due) : 'без срока', go: { task: x },
  })));
  add('События', db.events.filter((x) => has(x.title, x.place)).map((x) => ({
    key: `ev-${x.id}`, icon: CalendarDays, title: x.title,
    meta: [dayRel(x.date), x.time && time(x.time), x.place].filter(Boolean).join(' · '), go: { event: x },
  })));
  return groups;
}

// Search across all records, a quick-add button and the person's chip, above the work panel.
export default function Topbar({ ctx, profile, email }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef(null);
  const listId = useId();
  const [theme, setThemeState] = useState(currentTheme);
  const flipTheme = () => { const next = theme === 'dark' ? 'light' : 'dark'; setTheme(next); setThemeState(next); };

  const groups = useMemo(() => find(q, ctx.db), [q, ctx.db]);
  const flat = groups.flatMap(([, rows]) => rows);
  const shown = open && q.trim() !== '';

  useEffect(() => { setActive(0); }, [q]);

  // «/» or Ctrl+K from anywhere outside a field jumps into the search.
  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
      if ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) {
        if (document.querySelector('dialog[open]')) return;
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pick = (row) => {
    const g = row.go;
    if (g.nav) window.location.hash = g.nav;
    if (g.tx) ctx.openTx(g.tx);
    if (g.task) ctx.openTask(g.task);
    if (g.event) ctx.openEvent(g.event);
    if (g.invoice) ctx.openInvoice(g.invoice);
    setOpen(false);
    setQ('');
    input.current?.blur();
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (q) setQ(''); else input.current?.blur();
      return;
    }
    if (!flat.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => (a + 1) % flat.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + flat.length) % flat.length); }
    if (e.key === 'Enter' && shown) { e.preventDefault(); pick(flat[active]); }
  };

  const name = profile.name || email;
  let n = -1;

  return (
    <header className="top">
      <div className="tsearch" role="search">
        <Search className="i" aria-hidden="true" />
        <input
          ref={input}
          type="search"
          value={q}
          placeholder="Поиск: операции, счета, дела…"
          aria-label="Поиск по операциям, счетам, делам и событиям"
          role="combobox"
          aria-expanded={shown}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={shown && flat.length ? `${listId}-${active}` : undefined}
          autoComplete="off"
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        {q
          ? <button type="button" className="tclr" onMouseDown={(e) => e.preventDefault()} onClick={() => { setQ(''); input.current?.focus(); }} aria-label="Очистить поиск"><X className="i" aria-hidden="true" /></button>
          : <kbd aria-hidden="true">/</kbd>}
        {shown && (
          <div className="tres" id={listId} role="listbox" aria-label="Результаты поиска">
            {groups.map(([label, rows]) => (
              <div role="group" aria-label={label} key={label}>
                <p className="trg" aria-hidden="true">{label}</p>
                {rows.map((r) => {
                  n += 1;
                  const k = n;
                  const Icon = r.icon;
                  return (
                    <div
                      key={r.key} id={`${listId}-${k}`} role="option" aria-selected={k === active}
                      className={`tro${k === active ? ' on' : ''}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setActive(k)}
                      onClick={() => pick(r)}
                    >
                      <span className="si"><Icon className="i" aria-hidden="true" /></span>
                      <span className="txm"><b>{r.title}</b><span>{r.meta}</span></span>
                      {r.right && <strong className={r.cls}>{r.right}</strong>}
                    </div>
                  );
                })}
              </div>
            ))}
            {!flat.length && <p className="tnone">Ничего не нашлось по «{q.trim()}». Попробуйте другое слово или сумму.</p>}
          </div>
        )}
      </div>
      <button
        type="button" className="tround" onClick={flipTheme}
        aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
        title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
      >
        {theme === 'dark' ? <Sun className="i" aria-hidden="true" /> : <Moon className="i" aria-hidden="true" />}
      </button>
      <Notifications ctx={ctx} />
      <button type="button" className="tadd" onClick={ctx.openSmart} aria-label="Быстрая запись: сказать или вставить сообщение банка" title="Быстрая запись">
        <Plus className="i" aria-hidden="true" />
      </button>
      <a className="tme" href="#settings" title="Настройки профиля">
        <Avatar url={ctx.db.avatarUrl} name={name} />
        <span className="tnm"><b>{name}</b><small>{profile.role || email}</small></span>
      </a>
    </header>
  );
}
