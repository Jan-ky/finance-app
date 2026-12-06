import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cap, monthOf, monthYear, shiftMonth } from '../lib/format.js';

export default function MonthPicker({ value, onChange }) {
  const cur = monthOf();
  return (
    <div className="mp" role="group" aria-label="Месяц">
      <button type="button" className="ib" onClick={() => onChange(shiftMonth(value, -1))} aria-label="Предыдущий месяц">
        <ChevronLeft className="i" aria-hidden="true" />
      </button>
      <b aria-live="polite">{cap(monthYear(value))}</b>
      <button type="button" className="ib" onClick={() => onChange(shiftMonth(value, 1))} aria-label="Следующий месяц" disabled={value >= cur}>
        <ChevronRight className="i" aria-hidden="true" />
      </button>
      {value !== cur && <button type="button" className="lnk" onClick={() => onChange(cur)}>Текущий</button>}
    </div>
  );
}
