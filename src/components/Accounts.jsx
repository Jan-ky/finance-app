import { useState } from 'react';
import { Landmark, PiggyBank, Banknote, Plus, X } from 'lucide-react';
import { Card } from '../motion.jsx';
import { Modal } from './ui.jsx';
import { parseAmount } from './forms.jsx';
import { KINDS, BANK_OPTIONS, SUGGESTED, accountNow } from '../lib/accounts.js';
import { tg, signed, today, dayFull, dayRel } from '../lib/format.js';

const ICONS = { card: Landmark, deposit: PiggyBank, cash: Banknote };
const kindName = (k) => KINDS.find(([v]) => v === k)?.[1] || '';
const bankName = (b) => BANK_OPTIONS.find(([v]) => v === b)?.[1] || '';
const when = (d) => (d.slice(0, 4) === today().slice(0, 4) ? dayRel(d) : dayFull(d));

// How much is on each card and deposit now, from the amounts the person entered.
export function AccountsCard({ ctx }) {
  const { accounts, transactions } = ctx.db;
  const [open, setOpen] = useState(false);
  const rows = accounts.map((a) => ({ a, ...accountNow(a, accounts, transactions) }));
  const total = rows.reduce((s, r) => s + r.now, 0);

  return (
    <Card className="pn glass acc">
      <div className="ph">
        <h3>Остатки на счетах</h3>
        {!!accounts.length && <button type="button" className="lnk" onClick={() => setOpen(true)}>Обновить</button>}
      </div>
      {accounts.length ? (
        <>
          <ul className="accl">
            {rows.map(({ a, now, moved }) => {
              const Icon = ICONS[a.kind] || Landmark;
              return (
                <li key={a.id}>
                  <span className="si"><Icon className="i" aria-hidden="true" /></span>
                  <span className="txm">
                    <b>{a.name}</b>
                    <span>
                      {[bankName(a.bank), kindName(a.kind)].filter(Boolean).join(' · ')}
                      {' · '}{tg(a.balance)} на {when(a.as_of)}{moved ? `, с тех пор ${signed(moved)}` : ''}
                    </span>
                  </span>
                  <strong>{tg(now)}</strong>
                </li>
              );
            })}
          </ul>
          <p className="acct"><span>Всего</span><b>{tg(total)}</b></p>
        </>
      ) : (
        <div className="acc0">
          <p>Сколько денег на картах и на депозите сейчас? Введите суммы из приложений банков один раз — дальше остатки будут меняться сами с каждой записанной операцией.</p>
          <button type="button" className="btn pri" onClick={() => setOpen(true)}>Указать остатки</button>
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Остатки на счетах" wide>
        {open && <AccountsForm ctx={ctx} onClose={() => setOpen(false)} />}
      </Modal>
    </Card>
  );
}

// «−1 200,50» → -1200.5: a card can go below zero.
const num = (s) => parseAmount(String(s).replace(/^\s*[−–]/, '-'));

const blank = () => ({ key: Math.random().toString(36).slice(2), name: '', bank: 'kaspi', kind: 'card', amount: '' });

function AccountsForm({ ctx, onClose }) {
  const { db } = ctx;
  const start = db.accounts.length
    ? db.accounts.map((a) => ({ key: a.id, id: a.id, name: a.name, bank: a.bank || '', kind: a.kind, amount: String(accountNow(a, db.accounts, db.transactions).now).replace('.', ',') }))
    : SUGGESTED.map((s) => ({ ...blank(), ...s }));
  const [rows, setRows] = useState(start);
  const [gone, setGone] = useState([]);
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const drop = (r) => { setRows((rs) => rs.filter((x) => x.key !== r.key)); if (r.id) setGone((g) => [...g, r.id]); };

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    // A new row left empty is simply not saved; a filled one needs a name and a number.
    const keep = rows.filter((r) => r.id || r.amount.trim() || (r.name.trim() !== '' && !SUGGESTED.some((s) => s.name === r.name)));
    keep.forEach((r) => {
      if (!r.name.trim()) next[`${r.key}n`] = 'Название';
      if (r.amount.trim() === '' || Number.isNaN(num(r.amount))) next[`${r.key}a`] = 'Сумма';
    });
    setErrs(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    let ok = true;
    for (const id of gone) ok = (await db.remove('accounts', id)) && ok;
    for (const r of keep) {
      const amount = num(r.amount);
      const old = r.id && db.accounts.find((a) => a.id === r.id);
      const shown = old && accountNow(old, db.accounts, db.transactions).now;
      const fields = { name: r.name.trim(), bank: r.bank || null, kind: r.kind };
      // A new amount starts counting from today; an untouched one keeps its date.
      const changed = !old || amount !== shown;
      const same = old && !changed && old.name === fields.name && (old.bank || null) === fields.bank && old.kind === fields.kind;
      if (same) continue;
      const row = { id: r.id, ...fields, ...(changed ? { balance: amount, as_of: today(), set_at: new Date().toISOString() } : {}) };
      ok = !!(await db.save('accounts', row)) && ok;
    }
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <form onSubmit={submit} noValidate>
      <p className="dlg-t">
        Впишите, сколько сейчас на каждом счёте — как в приложении банка. Пустые строки не сохранятся.
        Остаток карты дальше меняется с каждой операцией этого банка; операции без банка (вручную, бот, автозапись) считаются по Kaspi Gold.
        Депозит и наличные меняются, только когда вы их обновите.
      </p>
      <ul className="accf">
        {rows.map((r, i) => (
          <li key={r.key}>
            <input
              aria-label={`Счёт ${i + 1}: название`} placeholder="Название" maxLength={60} value={r.name}
              onChange={(e) => set(r.key, { name: e.target.value })} aria-invalid={!!errs[`${r.key}n`]}
            />
            <select aria-label={`${r.name || `Счёт ${i + 1}`}: банк`} value={r.bank} onChange={(e) => set(r.key, { bank: e.target.value })}>
              {BANK_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <select aria-label={`${r.name || `Счёт ${i + 1}`}: вид`} value={r.kind} onChange={(e) => set(r.key, { kind: e.target.value })}>
              {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <input
              aria-label={`${r.name || `Счёт ${i + 1}`}: сумма, ₸`} inputMode="decimal" placeholder="0 ₸" value={r.amount}
              onChange={(e) => set(r.key, { amount: e.target.value })} aria-invalid={!!errs[`${r.key}a`]}
            />
            <button type="button" className="ib" onClick={() => drop(r)} aria-label={`Убрать «${r.name || `счёт ${i + 1}`}»`}>
              <X className="i" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {Object.keys(errs).length > 0 && <p className="err" role="alert">Проверьте отмеченные поля: нужны название и сумма.</p>}
      <button type="button" className="lnk" onClick={() => setRows((rs) => [...rs, blank()])}>
        <Plus className="i" aria-hidden="true" /> Добавить счёт
      </button>
      <div className="btns end dlg-f">
        <button type="button" className="btn" onClick={onClose}>Отмена</button>
        <button type="submit" className="btn pri" disabled={busy}>{busy ? 'Сохраняю…' : 'Сохранить'}</button>
      </div>
    </form>
  );
}
