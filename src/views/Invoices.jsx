import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2, Printer, Hourglass, CircleCheck, CircleAlert, FileText, X } from 'lucide-react';
import { Card, CountUp, Reveal } from '../motion.jsx';
import { Modal, Field, Empty } from '../components/ui.jsx';
import { parseAmount } from '../components/forms.jsx';
import { INVOICE_STATUS } from '../lib/constants.js';
import { tg, tg2, today, addDays, dayFull, dayLong, plural } from '../lib/format.js';
import { invoiceTotal, invoiceState, lineTotal, nextNumber } from '../lib/invoice.js';

const FILTERS = [['all', 'Все'], ['draft', 'Черновики'], ['sent', 'Ждут оплаты'], ['overdue', 'Просрочены'], ['paid', 'Оплачены']];

function Pill({ inv }) {
  const [label, cls] = INVOICE_STATUS[invoiceState(inv)];
  return <span className={`pill ${cls}`}>{label}{inv.status === 'paid' && inv.paid_on ? ` ${dayLong(inv.paid_on)}` : ''}</span>;
}

// ——— Editor ———

const blankItem = () => ({ name: '', qty: '1', price: '' });

function Editor({ inv, ctx, onClose, onPrint }) {
  const { db } = ctx;
  const locked = inv.status === 'paid';
  const [f, setF] = useState({
    number: String(inv.number),
    client: inv.client || '',
    client_details: inv.client_details || '',
    issued: inv.issued || today(),
    due: inv.due || '',
    note: inv.note || '',
    items: inv.items?.length ? inv.items.map((it) => ({ name: it.name, qty: String(it.qty), price: String(it.price).replace('.', ',') })) : [blankItem()],
  });
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setItem = (k, key) => (e) => setF({ ...f, items: f.items.map((it, j) => (j === k ? { ...it, [key]: e.target.value } : it)) });

  const items = f.items.map((it) => ({ name: it.name.trim(), qty: parseAmount(it.qty), price: parseAmount(it.price) }));
  const total = items.reduce((a, it) => a + lineTotal(it), 0);

  const validate = () => {
    const next = {};
    const n = Number(f.number);
    if (!Number.isInteger(n) || n < 1) next.number = 'Целое число больше нуля';
    else if (db.invoices.some((i) => i.number === n && i.id !== inv.id)) next.number = `Счёт №${n} уже есть`;
    if (!f.client.trim()) next.client = 'Кому выставлен счёт';
    if (!f.issued) next.issued = 'Укажите дату';
    if (f.due && f.issued && f.due < f.issued) next.due = 'Срок раньше даты счёта';
    const filled = items.filter((it) => it.name || it.price);
    if (!filled.length) next.items = 'Добавьте хотя бы одну услугу или товар';
    else if (filled.some((it) => !it.name || !(it.qty > 0) || !(it.price > 0))) next.items = 'У каждой строки нужны название, количество и цена больше нуля';
    setErrs(next);
    return Object.keys(next).length === 0;
  };

  const persist = async (extra = {}) => {
    if (!validate()) return null;
    setBusy(true);
    const saved = await db.save('invoices', {
      id: inv.id,
      number: Number(f.number),
      client: f.client.trim(),
      client_details: f.client_details.trim(),
      issued: f.issued,
      due: f.due || null,
      note: f.note.trim(),
      items: items.filter((it) => it.name),
      status: inv.status || 'draft',
      ...extra,
    });
    setBusy(false);
    return saved;
  };

  const submit = async (e) => { e.preventDefault(); if (await persist()) onClose(); };
  const send = async () => { if (await persist({ status: 'sent' })) onClose(); };
  const print = async () => {
    const saved = locked ? inv : await persist();
    if (saved) onPrint(saved);
  };

  // Paying an invoice records the money as income, linked to the invoice.
  const pay = async () => {
    const saved = await persist({ status: 'paid', paid_on: today() });
    if (!saved) return;
    await db.save('transactions', {
      kind: 'income', amount: invoiceTotal(saved), category: 'Оплата счёта',
      note: `Счёт №${saved.number} · ${saved.client}`.slice(0, 200), date: today(), invoice_id: saved.id,
    });
    onClose();
  };
  const unpay = async () => {
    setBusy(true);
    const ok = await db.save('invoices', { id: inv.id, status: 'sent', paid_on: null });
    if (ok) {
      for (const t of db.transactions.filter((x) => x.invoice_id === inv.id)) await db.remove('transactions', t.id);
    }
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <form onSubmit={submit} noValidate>
      {locked && <p className="note top">Счёт оплачен {dayFull(inv.paid_on)} — чтобы изменить его, сначала отмените оплату.</p>}
      <fieldset disabled={locked} className="fs">
        <div className="row3">
          <Field id="iv-num" label="Номер" error={errs.number}>
            <input id="iv-num" inputMode="numeric" value={f.number} onChange={set('number')} aria-invalid={!!errs.number} />
          </Field>
          <Field id="iv-issued" label="Дата счёта" error={errs.issued}>
            <input id="iv-issued" type="date" value={f.issued} onChange={set('issued')} />
          </Field>
          <Field id="iv-due" label="Оплатить до" error={errs.due}>
            <input id="iv-due" type="date" value={f.due} onChange={set('due')} />
          </Field>
        </div>
        <Field id="iv-client" label="Клиент" error={errs.client}>
          <input id="iv-client" list="iv-clients" autoComplete="off" maxLength={120} value={f.client} onChange={set('client')} aria-invalid={!!errs.client} />
          <datalist id="iv-clients">{[...new Set(db.invoices.map((i) => i.client))].map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field id="iv-cd" label="Реквизиты клиента" hint="БИН, адрес, контакт — печатаются в счёте">
          <textarea id="iv-cd" rows={2} maxLength={400} value={f.client_details} onChange={set('client_details')} />
        </Field>

        <div className="items" role="group" aria-labelledby="iv-items-l">
          <div className="it-h" id="iv-items-l"><span>Услуга или товар</span><span>Кол-во</span><span>Цена, ₸</span><span className="num">Сумма</span><span /></div>
          {f.items.map((it, k) => (
            <div className="it" key={k}>
              <input aria-label={`Строка ${k + 1}: название`} value={it.name} onChange={setItem(k, 'name')} placeholder="Например, дизайн логотипа" maxLength={160} />
              <input aria-label={`Строка ${k + 1}: количество`} inputMode="decimal" value={it.qty} onChange={setItem(k, 'qty')} />
              <input aria-label={`Строка ${k + 1}: цена`} inputMode="decimal" value={it.price} onChange={setItem(k, 'price')} placeholder="0" />
              <strong className="num">{tg(lineTotal(items[k]))}</strong>
              <button
                type="button" className="ib" aria-label={`Удалить строку ${k + 1}`} disabled={f.items.length === 1}
                onClick={() => setF({ ...f, items: f.items.filter((_, j) => j !== k) })}
              >
                <X className="i" aria-hidden="true" />
              </button>
            </div>
          ))}
          {errs.items && <small className="err">{errs.items}</small>}
          <div className="it-f">
            <button type="button" className="lnk" onClick={() => setF({ ...f, items: [...f.items, blankItem()] })}>+ Добавить строку</button>
            <span>Итого <b>{tg2(total)}</b></span>
          </div>
        </div>

        <Field id="iv-note" label="Примечание" hint="Например, «Оплата по безналичному расчёту»">
          <input id="iv-note" maxLength={400} value={f.note} onChange={set('note')} />
        </Field>
      </fieldset>

      <div className="btns dlg-f">
        {inv.id && !locked && (
          <button type="button" className="btn ghost danger" onClick={() => ctx.askDelete('invoices', inv)}>
            <Trash2 className="i" aria-hidden="true" />Удалить
          </button>
        )}
        <button type="button" className="btn" onClick={print} disabled={busy}><Printer className="i" aria-hidden="true" />Печать</button>
        <span className="grow" />
        {locked && <button type="button" className="btn" onClick={unpay} disabled={busy}>Отменить оплату</button>}
        {!locked && (inv.status || 'draft') === 'draft' && <button type="button" className="btn" onClick={send} disabled={busy}>Отправлен клиенту</button>}
        {!locked && inv.status === 'sent' && <button type="button" className="btn" onClick={pay} disabled={busy}>Оплачен сегодня</button>}
        {!locked && <button type="submit" className="btn pri" disabled={busy}>{busy ? 'Сохраняю…' : 'Сохранить'}</button>}
      </div>
    </form>
  );
}

// ——— Printable sheet ———

function Sheet({ inv, profile, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const total = invoiceTotal(inv);
  const me = [
    profile.biz_id && `ИИН/БИН ${profile.biz_id}`, profile.address, profile.phone,
  ].filter(Boolean);
  const bank = [profile.bank, profile.iban && `IBAN ${profile.iban}`].filter(Boolean);
  return createPortal(
    <div className="print-wrap" role="dialog" aria-modal="true" aria-label={`Счёт №${inv.number}`}>
      <div className="print-bar">
        <span>Проверьте счёт и нажмите «Печать». Чтобы сохранить PDF, выберите «Сохранить как PDF» в окне печати.</span>
        <button type="button" className="btn pri" onClick={() => window.print()}><Printer className="i" aria-hidden="true" />Печать</button>
        <button type="button" className="btn" onClick={onClose}>Закрыть</button>
      </div>
      <article className="sheet">
        <header className="sh-top">
          <div>
            <h1>Счёт на оплату №{inv.number}</h1>
            <p>от {dayFull(inv.issued)}{inv.due ? ` · оплатить до ${dayFull(inv.due)}` : ''}</p>
          </div>
          {inv.status === 'paid' && <span className="stamp">Оплачено</span>}
        </header>
        <section className="sh-parties">
          <div>
            <h2>Исполнитель</h2>
            <b>{profile.biz_name || profile.name || '—'}</b>
            {me.map((l) => <p key={l}>{l}</p>)}
            {bank.map((l) => <p key={l}>{l}</p>)}
          </div>
          <div>
            <h2>Заказчик</h2>
            <b>{inv.client}</b>
            {inv.client_details.split('\n').filter(Boolean).map((l) => <p key={l}>{l}</p>)}
          </div>
        </section>
        <table className="sh-tbl">
          <thead><tr><th>№</th><th>Наименование</th><th className="num">Кол-во</th><th className="num">Цена, ₸</th><th className="num">Сумма, ₸</th></tr></thead>
          <tbody>
            {inv.items.map((it, k) => (
              <tr key={k}>
                <td>{k + 1}</td><td>{it.name}</td>
                <td className="num">{it.qty.toLocaleString('ru-RU')}</td>
                <td className="num">{tg2(it.price).replace(' ₸', '')}</td>
                <td className="num">{tg2(lineTotal(it)).replace(' ₸', '')}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={4}>Итого к оплате</td><td className="num">{tg2(total)}</td></tr></tfoot>
        </table>
        <p className="sh-sum">Всего {inv.items.length} {plural(inv.items.length, ['позиция', 'позиции', 'позиций'])} на сумму {tg2(total)}.</p>
        {inv.note && <p className="sh-note">{inv.note}</p>}
        <footer className="sh-sign"><span>Исполнитель</span><i /><span>{profile.biz_name || profile.name}</span></footer>
      </article>
    </div>,
    document.body,
  );
}

// ——— List ———

export default function Invoices({ ctx }) {
  const { db } = ctx;
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null);
  const [printing, setPrinting] = useState(null);
  // An invoice picked in the top search opens here, once.
  useEffect(() => {
    if (ctx.invoiceToOpen) { setEditing(ctx.invoiceToOpen); ctx.clearInvoiceToOpen(); }
  }, [ctx.invoiceToOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const withState = useMemo(
    () => db.invoices.map((i) => ({ ...i, state: invoiceState(i), total: invoiceTotal(i) })).sort((a, b) => b.number - a.number),
    [db.invoices],
  );
  const list = filter === 'all' ? withState : withState.filter((i) => i.state === filter);
  const unpaid = withState.filter((i) => i.state === 'sent' || i.state === 'overdue');
  const overdue = withState.filter((i) => i.state === 'overdue');
  const year = String(new Date().getFullYear());
  const paidYear = withState.filter((i) => i.state === 'paid' && (i.paid_on || '').startsWith(year));
  const sum = (l) => l.reduce((a, i) => a + i.total, 0);

  const create = () => setEditing({ number: nextNumber(db.invoices), issued: today(), due: addDays(today(), 7), items: [], status: 'draft', client_details: '' });

  const cards = [
    { label: 'Ждёт оплаты', value: sum(unpaid), note: `${unpaid.length} ${plural(unpaid.length, ['счёт', 'счёта', 'счетов'])}`, icon: Hourglass },
    { label: 'Просрочено', value: sum(overdue), note: `${overdue.length} ${plural(overdue.length, ['счёт', 'счёта', 'счетов'])}`, icon: CircleAlert, hot: overdue.length > 0 },
    { label: `Оплачено в ${year}`, value: sum(paidYear), note: `${paidYear.length} ${plural(paidYear.length, ['счёт', 'счёта', 'счетов'])}`, icon: CircleCheck },
  ];

  return (
    <>
      <Reveal className="head">
        <div>
          <h1>Счета</h1>
          <p className="sub">
            {overdue.length
              ? `${tg(sum(overdue))} просрочено: напомните ${[...new Set(overdue.map((i) => i.client))].join(', ')}.`
              : 'Выставляйте счета клиентам, печатайте и отмечайте оплату — она сама попадёт в доходы.'}
          </p>
        </div>
        <button type="button" className="btn pri" onClick={create}><Plus className="i" aria-hidden="true" />Новый счёт</button>
      </Reveal>

      <Reveal className="st st3">
        {cards.map(({ label, value, note, icon: Icon, hot }) => (
          <Card key={label} className={`stat glass${hot ? ' hot' : ''}`}>
            <div className="stt"><span className="si"><Icon className="i" aria-hidden="true" /></span></div>
            <CountUp value={value} format={tg} />
            <p><b>{label}</b>{note}</p>
          </Card>
        ))}
      </Reveal>

      <Reveal className="pn glass tw">
        <div className="ph">
          <div className="seg" role="group" aria-label="Статус счёта">
            {FILTERS.map(([k, l]) => <button type="button" key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
          </div>
        </div>
        {list.length ? (
          <table className="tbl stack">
            <thead>
              <tr><th>Счёт</th><th>Клиент</th><th>Дата</th><th>Оплатить до</th><th className="num">Сумма</th><th>Статус</th><th><span className="vh">Действие</span></th></tr>
            </thead>
            <tbody>
              {list.map((i) => (
                <tr key={i.id}>
                  <td data-l="Счёт" className="nw"><b>№{i.number}</b></td>
                  <td data-l="Клиент">{i.client}</td>
                  <td data-l="Дата" className="nw">{dayLong(i.issued)}</td>
                  <td data-l="Оплатить до" className="nw">{i.due ? dayLong(i.due) : '—'}</td>
                  <td data-l="Сумма" className="num"><b>{tg(i.total)}</b></td>
                  <td data-l="Статус"><Pill inv={i} /></td>
                  <td data-l="" className="act-c">
                    <button type="button" className="btn sm" onClick={() => setEditing(i)}>Открыть</button>
                    <button type="button" className="ib" onClick={() => setPrinting(i)} aria-label={`Печать счёта №${i.number}`}><Printer className="i" aria-hidden="true" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : withState.length
          ? <p className="none">Таких счетов нет.</p>
          : <Empty icon={FileText} title="Счетов пока нет" text="Сначала заполните реквизиты в настройках — они попадут в шапку счёта." action={<button type="button" className="btn pri" onClick={create}>Выставить первый счёт</button>} />}
      </Reveal>

      <Modal open={!!editing && (!editing.id || db.invoices.some((i) => i.id === editing.id))} onClose={() => setEditing(null)} title={editing ? `Счёт №${editing.number}` : ''} wide>
        {editing && (
          <Editor
            key={editing.id || 'new'} inv={editing} ctx={ctx} onClose={() => setEditing(null)}
            onPrint={(saved) => { setEditing(null); setPrinting(saved); }}
          />
        )}
      </Modal>
      {printing && <Sheet inv={printing} profile={db.profile} onClose={() => setPrinting(null)} />}
    </>
  );
}
