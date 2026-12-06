import { useState } from 'react';
import { Plus, LayoutGrid, Sun, Moon } from 'lucide-react';
import { NAV } from '../lib/constants.js';
import { currentTheme, setTheme } from '../lib/theme.js';
import { Modal } from './ui.jsx';

const ITEMS = NAV.flatMap((g) => g.items);
const MAIN = ['overview', 'transactions', 'analytics'];
const REST = ITEMS.filter((i) => !MAIN.includes(i.id));
const byId = (id) => ITEMS.find((i) => i.id === id);

// The phone's menu: the three screens used most, a big «+» in the middle, everything else under «Ещё».
// On a wider screen the sidebar does this job and the bar is hidden by the stylesheet.
export default function TabBar({ route, badges, onAdd }) {
  const [more, setMore] = useState(false);
  const [theme, setThemeState] = useState(currentTheme);
  const flipTheme = () => { const next = theme === 'dark' ? 'light' : 'dark'; setTheme(next); setThemeState(next); };

  const inRest = REST.some((i) => i.id === route);
  const restCount = REST.reduce((a, i) => a + (badges[i.id]?.[0] || 0), 0);

  const tab = (id) => {
    const { label, icon: Icon } = byId(id);
    const on = route === id;
    return (
      <a key={id} href={`#${id}`} className={`tb${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
        <Icon className="i" aria-hidden="true" />
        <span>{label}</span>
      </a>
    );
  };

  return (
    <>
      <nav className="tabbar" aria-label="Разделы">
        {tab('overview')}
        {tab('transactions')}
        <button type="button" className="tbadd" onClick={onAdd} aria-label="Записать: сказать или вставить сообщение банка">
          <Plus className="i" aria-hidden="true" />
        </button>
        {tab('analytics')}
        <button type="button" className={`tb${inRest ? ' on' : ''}`} onClick={() => setMore(true)} aria-haspopup="dialog">
          <LayoutGrid className="i" aria-hidden="true" />
          <span>Ещё</span>
          {restCount ? <em aria-label={`требуют внимания: ${restCount}`}>{restCount}</em> : null}
        </button>
      </nav>

      <Modal open={more} onClose={() => setMore(false)} title="Все разделы">
        <ul className="more">
          {REST.map(({ id, label, icon: Icon }) => (
            <li key={id}>
              <a href={`#${id}`} className={route === id ? 'on' : ''} aria-current={route === id ? 'page' : undefined} onClick={() => setMore(false)}>
                <span className="si"><Icon className="i" aria-hidden="true" /></span>
                <b>{label}</b>
                {badges[id] ? <em title={badges[id][1]}>{badges[id][0]}</em> : null}
              </a>
            </li>
          ))}
        </ul>
        <div className="more-f">
          <button type="button" className="btn" onClick={flipTheme}>
            {theme === 'dark' ? <Sun className="i" aria-hidden="true" /> : <Moon className="i" aria-hidden="true" />}
            {theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          </button>
        </div>
      </Modal>
    </>
  );
}
