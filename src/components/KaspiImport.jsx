import { useMemo, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { Modal } from './ui.jsx';
import { CATEGORIES } from '../lib/constants.js';
import { pdfLines, matchRows, bankName } from '../lib/kaspi.js';
import { readStatement } from '../lib/statement.js';
import { catKey } from '../lib/budget.js';
import { periodLabel } from '../lib/period.js';
import { tg, signed, dayRel, dayFull, today, plural } from '../lib/format.js';

// A bank statement in PDF (Kaspi Gold, Halyk, Freedom): everything not yet recorded — transfers, Kaspi Alaqan, card payments — in one go.
export function KaspiImportModal({ open, onClose, ctx }) {
  return (
    <Modal open={open} onClose={onClose} title="Выписка банка" wide>
      {open && <KaspiImport ctx={ctx} onClose={onClose} />}
    </Modal>
  );
}

const why = (r) => (r.recorded ? 'уже записано' : r.twin ? 'перевод между своими картами, есть и в Kaspi' : r.own ? 'между своими счетами' : '');

function KaspiImport({ ctx, onClose }) {
  const { db, categories, setPeriod } = ctx;
  const fileRef = useRef(null);
  const [rows, setRows] = useState(null);
  const [pick, setPick] = useState({}); // id → { on, category }
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState(0);
  const [span, setSpan] = useState(null); // { mode: 'custom', from, to } the statement covers
  const [report, setReport] = useState(null);
  const [bank, setBank] = useState('');
  const [dropTwins, setDropTwins] = useState(true);
  const [removed, setRemoved] = useState(0);

  const options = useMemo(() => ({
    expense: [...new Set([...categories.expense, ...CATEGORIES.expense])],
    income: [...new Set([...categories.income, ...CATEGORIES.income])],
  }), [categories]);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErr(''); setRows(null); setDone(0); setBusy('read');
    try {
      const lines = await pdfLines(file);
      const { bank: b, rows: found, period: p } = readStatement(lines);
      if (!found.length) {
        setErr('В этом файле не нашёл операций. Сейчас подходят выписки Kaspi Gold, Halyk и Freedom в формате PDF — как их получить, написано выше.');
      } else {
        const list = matchRows(found, db.transactions).sort((a, b) => b.date.localeCompare(a.date));
        setBank(b);
        setDropTwins(true);
        setSpan(p && { mode: 'custom', ...p });
        setRows(list);
        setPick(Object.fromEntries(list.map((r) => [r.id, { on: !why(r), category: r.category || 'Другое' }])));
      }
    } catch (x) {
      setErr(/password/i.test(x?.message || '') ? 'Файл защищён паролем — сохраните выписку без пароля.' : 'Не получилось открыть файл. Выберите PDF-выписку банка.');
    }
    setBusy('');
  };

  const chosen = rows ? rows.filter((r) => pick[r.id]?.on) : [];
  // Kaspi copies of moves between the person's own cards that this statement shows too.
  const twins = rows ? rows.filter((r) => r.twin).map((r) => r.twin) : [];
  const save = async () => {
    setBusy('save');
    let n = 0;
    if (chosen.length) {
      n = await db.saveMany('transactions', chosen.map((r) => ({
        kind: r.kind, amount: r.amount, date: r.date, note: r.note, category: pick[r.id].category, bank: r.bank,
      })));
    }
    let gone = 0;
    if ((n || !chosen.length) && dropTwins && twins.length) gone = await db.removeMany('transactions', twins.map((t) => t.id));
    setBusy('');
    if (n || gone) { setReport(analyse(rows, pick)); setDone(n); setRemoved(gone); setRows(null); }
  };
  // Show the statement's dates on Operations or Analytics.
  const open = (route) => { if (span) setPeriod(span); onClose(); window.location.hash = route; };
  const set = (id, patch) => setPick((p) => ({ ...p, [id]: { ...p[id], ...patch } }));
  // A category picked for one row goes to every row with the same payee that still has its first guess.
  const setCategory = (r, category) => setPick((p) => {
    const next = { ...p, [r.id]: { ...p[r.id], category, mine: true } };
    for (const x of rows) {
      if (x.id !== r.id && x.kind === r.kind && !p[x.id].mine && catKey(x.note) === catKey(r.note)) next[x.id] = { ...p[x.id], category };
    }
    return next;
  });

  if (done || removed) {
    return (
      <>
        <p className="okm" role="status">
          {bankName(bank)}: добавлено {done} {plural(done, ['операция', 'операции', 'операций'])}{span ? ` · ${periodLabel(span)}` : ''}.
          {removed ? ` Из Kaspi убрано ${removed} ${plural(removed, ['повтор', 'повтора', 'повторов'])} переводов между своими картами.` : ''}
        </p>
        {report && <Report r={report} />}
        <div className="btns end dlg-f">
          <button type="button" className="btn" onClick={() => open('analytics')}>Аналитика за период</button>
          <button type="button" className="btn pri" onClick={() => open('transactions')}>Операции за период</button>
        </div>
      </>
    );
  }

  const skipped = rows ? rows.filter((r) => why(r)).length : 0;
  return (
    <>
      {!rows && (
        <>
          <ol className="steps">
            <li><b>Kaspi:</b> Kaspi.kz → Kaspi Gold → «Выписка» → период → «Отправить».</li>
            <li><b>Halyk:</b> Halyk Homebank → карта или счёт → «Выписка» → период → PDF.</li>
            <li><b>Freedom:</b> Freedom Bank → карта → «Выписка» → период → PDF.</li>
            <li>Сохраните PDF в «Файлы» (на компьютере — просто скачайте) и выберите его здесь.</li>
          </ol>
          <p className="note">Файл читается прямо на вашем устройстве. На сервер уходят только операции, которые вы отметите.</p>
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={onFile} />
          <div className="btns">
            <button type="button" className="btn pri" onClick={() => fileRef.current.click()} disabled={!!busy}>
              <FileUp className="i" aria-hidden="true" />{busy === 'read' ? 'Читаю выписку…' : 'Выбрать PDF'}
            </button>
          </div>
        </>
      )}
      {err && <p className="err" role="alert">{err}</p>}

      {rows && (
        <>
          <p className="dlg-t">
            Выписка {bankName(bank)}: {rows.length} {plural(rows.length, ['операция', 'операции', 'операций'])}{span ? ` за ${periodLabel(span)}` : ''}. Каждая встанет на свою дату.
            {skipped ? ` ${skipped} не отмечены: уже записаны или это переводы между своими счетами — отметьте, если нужно.` : ''}
            {' '}Проверьте категории и нажмите «Добавить».
          </p>
          {!!twins.length && (
            <label className="ktw">
              <input type="checkbox" checked={dropTwins} onChange={(e) => setDropTwins(e.target.checked)} />
              <span>
                Убрать из Kaspi {twins.length} {plural(twins.length, ['перевод', 'перевода', 'переводов'])} между своими картами
                на {tg(twins.reduce((a, t) => a + Number(t.amount), 0))}: {twinWords(twins)}. Это одни и те же деньги, они уже видны в этой выписке — иначе посчитаются дважды.
              </span>
            </label>
          )}
          <ul className="kimp">
            {rows.map((r) => (
              <li key={r.id} className={pick[r.id].on ? '' : 'off'}>
                <input type="checkbox" id={`k${r.id}`} checked={pick[r.id].on} onChange={(e) => set(r.id, { on: e.target.checked })} />
                <label htmlFor={`k${r.id}`}>
                  <b>{r.note || 'Без описания'}</b>
                  <span>{[r.date.slice(0, 4) === today().slice(0, 4) ? dayRel(r.date) : dayFull(r.date), r.type, why(r)].filter(Boolean).join(' · ')}</span>
                </label>
                <select aria-label={`Категория: ${r.note}`} value={pick[r.id].category} onChange={(e) => setCategory(r, e.target.value)} disabled={!pick[r.id].on}>
                  {[...new Set([pick[r.id].category, ...options[r.kind]])].map((c) => <option key={c}>{c}</option>)}
                </select>
                <strong className={r.kind}>{signed(r.kind === 'income' ? r.amount : -r.amount)}</strong>
              </li>
            ))}
          </ul>
          <div className="btns end dlg-f">
            <button type="button" className="btn" onClick={() => { setRows(null); setErr(''); }} disabled={!!busy}>Другой файл</button>
            <button type="button" className="btn pri" onClick={save} disabled={!!busy || (!chosen.length && !(dropTwins && twins.length))}>
              {busy === 'save' ? 'Добавляю…' : chosen.length ? `Добавить ${chosen.length}` : dropTwins && twins.length ? 'Убрать повторы' : 'Ничего не отмечено'}
            </button>
          </div>
        </>
      )}
    </>
  );
}

// «3 расхода «На карту Freedom…» и 1 пополнение «С карты другого банка»»
function twinWords(twins) {
  const out = twins.filter((t) => t.kind === 'expense').length;
  const inc = twins.length - out;
  return [
    out && `${out} ${plural(out, ['расход', 'расхода', 'расходов'])} «на карту»`,
    inc && `${inc} ${plural(inc, ['пополнение', 'пополнения', 'пополнений'])} «С карты другого банка»`,
  ].filter(Boolean).join(' и ');
}

// What the statement says about the period: money in and out and where it went.
// Already-recorded rows count too (they are real operations); moves between own accounts do not, unless kept.
function analyse(rows, pick) {
  const real = rows.filter((r) => !r.own || pick[r.id]?.on);
  const sum = (k) => real.filter((r) => r.kind === k).reduce((a, r) => a + r.amount, 0);
  const by = {};
  real.filter((r) => r.kind === 'expense').forEach((r) => {
    const c = r.recorded?.category || pick[r.id]?.category || 'Другое';
    by[c] = (by[c] || 0) + r.amount;
  });
  return { income: sum('income'), expense: sum('expense'), top: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5) };
}

function Report({ r }) {
  return (
    <div className="krep">
      <div className="sum3">
        <div><span>Доходы</span><b className="income">{tg(r.income)}</b></div>
        <div><span>Расходы</span><b className="expense">{tg(r.expense)}</b></div>
        <div><span>Итог</span><b>{signed(r.income - r.expense)}</b></div>
      </div>
      {!!r.top.length && (
        <>
          <h3>Куда ушли деньги</h3>
          <ul>
            {r.top.map(([c, v]) => (
              <li key={c}><span>{c}</span><b>{tg(v)}</b><i>{r.expense ? Math.round((v / r.expense) * 100) : 0}%</i></li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
