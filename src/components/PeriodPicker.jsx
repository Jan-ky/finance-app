import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MODES, shiftPeriod, switchMode, periodLabel, isFuture, defaultPeriod } from '../lib/period.js';
import { today } from '../lib/format.js';

// Which stretch of time a screen shows: a month, 3 months, half a year, a year, or any dates.
export default function PeriodPicker({ value, onChange }) {
  const custom = value.mode === 'custom';
  const isNow = value.mode === 'month' && value.to >= today() && value.from <= today();
  return (
    <div className="pp">
      <div className="seg" role="group" aria-label="Период">
        {MODES.map(([m, l]) => (
          <button type="button" key={m} aria-pressed={value.mode === m} onClick={() => onChange(switchMode(value, m))}>{l}</button>
        ))}
      </div>
      {custom ? (
        <div className="ppd">
          <label>с <input type="date" value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} /></label>
          <label>по <input type="date" value={value.to} min={value.from} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} /></label>
        </div>
      ) : (
        <div className="mp" role="group" aria-label="Выбранный период">
          <button type="button" className="ib" onClick={() => onChange(shiftPeriod(value, -1))} aria-label="Раньше">
            <ChevronLeft className="i" aria-hidden="true" />
          </button>
          <b aria-live="polite">{periodLabel(value)}</b>
          <button type="button" className="ib" onClick={() => onChange(shiftPeriod(value, 1))} aria-label="Позже" disabled={isFuture(value)}>
            <ChevronRight className="i" aria-hidden="true" />
          </button>
          {!isNow && <button type="button" className="lnk" onClick={() => onChange(defaultPeriod())}>Текущий месяц</button>}
        </div>
      )}
    </div>
  );
}
