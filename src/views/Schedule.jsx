import { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Reveal } from '../motion.jsx';
import { TaskRow } from './Tasks.jsx';
import { today, addDays, parse, iso, time, plural } from '../lib/format.js';

const DAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

const mondayOf = (s) => { const d = parse(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };

export default function Schedule({ ctx }) {
  const { events, tasks } = ctx.db;
  const t = today();
  const [start, setStart] = useState(mondayOf(t));

  const week = DAYS.map((name, k) => {
    const key = addDays(start, k);
    return {
      key, name,
      date: parse(key).getDate(),
      today: key === t,
      past: key < t,
      events: events.filter((e) => e.date === key).sort((a, b) => (a.time || '').localeCompare(b.time || '')),
      tasks: tasks.filter((x) => x.due === key),
    };
  });
  const end = addDays(start, 6);
  const o = { day: 'numeric', month: 'long' };
  const range = `${parse(start).toLocaleDateString('ru-RU', o)} — ${parse(end).toLocaleDateString('ru-RU', o)}`;
  const nEv = week.reduce((a, d) => a + d.events.length, 0);
  const nTk = week.reduce((a, d) => a + d.tasks.filter((x) => !x.done).length, 0);
  const thisWeek = start === mondayOf(t);

  return (
    <>
      <Reveal className="head">
        <div>
          <h1>Календарь</h1>
          <p className="sub">
            {range} · {nEv} {plural(nEv, ['событие', 'события', 'событий'])}, {nTk} {plural(nTk, ['дело', 'дела', 'дел'])}
          </p>
        </div>
        <div className="btns">
          <div className="mp" role="group" aria-label="Неделя">
            <button type="button" className="ib" onClick={() => setStart(addDays(start, -7))} aria-label="Предыдущая неделя"><ChevronLeft className="i" aria-hidden="true" /></button>
            <button type="button" className="btn sm" disabled={thisWeek} onClick={() => setStart(mondayOf(t))}>Эта неделя</button>
            <button type="button" className="ib" onClick={() => setStart(addDays(start, 7))} aria-label="Следующая неделя"><ChevronRight className="i" aria-hidden="true" /></button>
          </div>
          <button type="button" className="btn pri" onClick={() => ctx.openEvent({ date: thisWeek ? t : start })}>
            <Plus className="i" aria-hidden="true" />Событие
          </button>
        </div>
      </Reveal>

      <Reveal className="week">
        {week.map((d) => (
          <div key={d.key} className={`day glass${d.today ? ' today' : ''}${d.past ? ' past' : ''}`}>
            <div className="dh">
              <b>{d.date}</b>
              <span>{d.today ? 'Сегодня' : d.name}</span>
              <button type="button" className="ib add" onClick={() => ctx.openEvent({ date: d.key })} aria-label={`Добавить событие на ${d.date}, ${d.name.toLowerCase()}`}>
                <Plus className="i" aria-hidden="true" />
              </button>
            </div>
            <div className="evs">
              {d.events.map((e) => (
                <button type="button" className="ev" key={e.id} onClick={() => ctx.openEvent(e)}>
                  <time>{e.time ? time(e.time) : 'Весь день'}</time>
                  <b>{e.title}</b>
                  {e.place && <span>{e.place}</span>}
                </button>
              ))}
              {d.tasks.map((x) => <TaskRow key={x.id} task={x} ctx={ctx} />)}
              {!d.events.length && !d.tasks.length && <p className="free">Свободно</p>}
            </div>
          </div>
        ))}
      </Reveal>
    </>
  );
}
