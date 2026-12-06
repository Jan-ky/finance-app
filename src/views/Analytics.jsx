import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { ChartColumn } from 'lucide-react';
import { Reveal, Fill, ease } from '../motion.jsx';
import { Empty } from '../components/ui.jsx';
import PeriodPicker from '../components/PeriodPicker.jsx';
import { inPeriod, periodLabel, monthsOf } from '../lib/period.js';
import { PALETTE } from '../lib/constants.js';
import {
  tg, tgShort, signed, shiftMonth, monthKey, monthShort, monthYear, cap,
} from '../lib/format.js';

function niceTop(max) {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s * 4 >= max);
  return Math.ceil(max / step) * step;
}

function MonthsChart({ months }) {
  const top = niceTop(Math.max(...months.flatMap((m) => [m.income, m.expense])));
  const last = months.length - 1;
  return (
    <div className="plot">
      <div className="grid" aria-hidden="true">
        {[0, top / 2, top].map((v) => (
          <div key={v} className="gl" style={{ bottom: `${(v / top) * 100}%` }}><span>{tgShort(v)}</span></div>
        ))}
      </div>
      <div className={`bars${months.length > 7 ? ' many' : ''}`}>
        {months.map((m, k) => (
          <div key={m.key} className={`col${k === last ? ' cur' : ''}`} title={`${cap(monthYear(m.key))}: доходы ${tg(m.income)}, расходы ${tg(m.expense)}`}>
            <div className="pair">
              {[['in', m.income], ['out', m.expense]].map(([cls, v]) => (
                <motion.i
                  key={cls} className={cls} style={{ height: `${(v / top) * 100}%` }}
                  initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.8, ease, delay: k * 0.03 }}
                />
              ))}
            </div>
            <span>{monthShort(m.key)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Donut({ parts, total }) {
  const C = 2 * Math.PI * 52;
  let acc = 0;
  return (
    <div className="dnw">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        {parts.map((p, k) => {
          const len = (p.value / total) * C;
          const offset = -acc;
          acc += len;
          return (
            <motion.circle
              key={p.name} cx="60" cy="60" r="52" stroke={p.color} strokeDashoffset={offset}
              initial={{ strokeDasharray: `0 ${C}` }}
              animate={{ strokeDasharray: `${Math.max(len - (parts.length > 1 ? 1.6 : 0), 0)} ${C}` }}
              transition={{ duration: 0.9, ease, delay: k * 0.07 }}
            />
          );
        })}
      </svg>
      <div><b>{tgShort(total)}</b><span>₸ расходов</span></div>
    </div>
  );
}

export default function Analytics({ ctx }) {
  const { transactions } = ctx.db;
  const { period, setPeriod } = ctx;
  const label = periodLabel(period);

  // Bars for every month of the period; a short period still gets the half year before it, for comparison.
  const months = useMemo(() => {
    const own = new Set(monthsOf(period));
    let keys = [...own];
    if (keys.length < 3) { const end = keys[keys.length - 1]; keys = Array.from({ length: 6 }, (_, k) => shiftMonth(end, k - 5)); }
    return keys.map((key) => {
      // A month cut by custom dates counts only its days inside the period.
      const list = transactions.filter((t) => monthKey(t.date) === key && (!own.has(key) || inPeriod(t.date, period)));
      return {
        key,
        income: list.reduce((a, t) => (t.kind === 'income' ? a + t.amount : a), 0),
        expense: list.reduce((a, t) => (t.kind === 'expense' ? a + t.amount : a), 0),
      };
    });
  }, [transactions, period]);

  const cats = useMemo(() => {
    const by = {};
    transactions
      .filter((t) => t.kind === 'expense' && inPeriod(t.date, period))
      .forEach((t) => { by[t.category] = (by[t.category] || 0) + t.amount; });
    const sorted = Object.entries(by).sort((a, b) => b[1] - a[1]);
    const total = sorted.reduce((a, [, v]) => a + v, 0);
    // Six largest keep their own colour; the rest are summed into «Остальное».
    const shown = sorted.slice(0, 6).map(([name, value], k) => ({ name, value, color: PALETTE[k] }));
    const restSum = sorted.slice(6).reduce((a, [, v]) => a + v, 0);
    const parts = restSum ? [...shown, { name: 'Остальное', value: restSum, color: PALETTE[6] }] : shown;
    return { parts, all: sorted, total };
  }, [transactions, period]);

  const inside = new Set(monthsOf(period));
  const active = months.filter((m) => inside.has(m.key) && (m.income || m.expense));
  const totalIn = active.reduce((a, m) => a + m.income, 0);
  const totalOut = active.reduce((a, m) => a + m.expense, 0);
  const avgIn = active.length ? totalIn / active.length : 0;
  const avgOut = active.length ? totalOut / active.length : 0;
  const rate = avgIn ? Math.round(((avgIn - avgOut) / avgIn) * 100) : 0;
  const max = cats.all[0]?.[1] || 1;

  if (!transactions.length) {
    return (
      <>
        <Reveal className="head"><div><h1>Аналитика</h1><p className="sub">Графики появятся, когда будут операции.</p></div></Reveal>
        <Reveal className="pn glass">
          <Empty icon={ChartColumn} title="Пока нечего считать" text="Запишите доходы и расходы хотя бы за несколько дней — здесь появятся графики по месяцам и категориям." action={<button type="button" className="btn pri" onClick={() => ctx.openTx({ kind: 'expense' })}>Записать операцию</button>} />
        </Reveal>
      </>
    );
  }

  return (
    <>
      <Reveal className="head">
        <div>
          <h1>Аналитика</h1>
          <p className="sub">
            {!active.length ? `${label}: операций нет.`
              : inside.size === 1 ? `${label}: доходы ${tg(totalIn)}, расходы ${tg(totalOut)}, итог ${signed(totalIn - totalOut)}.`
                : `${label}: доходы ${tg(totalIn)}, расходы ${tg(totalOut)}. В среднем за месяц — ${tg(avgIn)} и ${tg(avgOut)}${avgIn ? `, откладывается ${rate}% дохода` : ''}.`}
          </p>
        </div>
      </Reveal>

      <Reveal className="bar glass"><PeriodPicker value={period} onChange={setPeriod} /></Reveal>

      <Reveal className="pn glass">
        <div className="ph">
          <h3>Доходы и расходы по месяцам</h3>
          <div className="lgd"><span><i className="in" />Доходы</span><span><i className="out" />Расходы</span></div>
        </div>
        <MonthsChart months={months} />
        <div className="scroll">
          <table className="tbl mini">
            <thead><tr><th>Месяц</th><th className="num">Доходы</th><th className="num">Расходы</th><th className="num">Итог</th></tr></thead>
            <tbody>
              {[...months].reverse().filter((m) => m.income || m.expense).map((m) => (
                <tr key={m.key}>
                  <td>{cap(monthYear(m.key))}</td>
                  <td className="num">{tg(m.income)}</td>
                  <td className="num">{tg(m.expense)}</td>
                  <td className="num"><b>{signed(m.income - m.expense)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Reveal>

      <Reveal className="g-cl">
        <div className="pn glass">
          <div className="ph"><h3>Расходы по категориям</h3><span className="pill p">{label}</span></div>
          {cats.all.length ? cats.all.map(([name, v]) => (
            <div className="br" key={name}>
              <b>{name}</b>
              <div><Fill pct={(v / max) * 100} /></div>
              <strong>{tg(v)}</strong>
            </div>
          )) : <p className="none">{label}: расходов нет.</p>}
        </div>
        <div className="pn glass">
          <div className="ph"><h3>Доля расходов</h3></div>
          {cats.total ? (
            <div className="dn">
              <Donut parts={cats.parts} total={cats.total} />
              <div className="lg">
                {cats.parts.map((p) => (
                  <div key={p.name}>
                    <i className="dot" style={{ background: p.color }} />
                    <span>{p.name}</span>
                    <strong>{Math.round((p.value / cats.total) * 100)}%</strong>
                  </div>
                ))}
              </div>
            </div>
          ) : <p className="none">{label}: расходов нет.</p>}
        </div>
      </Reveal>
    </>
  );
}
