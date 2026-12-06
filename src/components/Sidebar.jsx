import { useEffect, useRef } from 'react';
import { NAV } from '../lib/constants.js';
import { Brand } from './Auth.jsx';

export default function Sidebar({ route, badges }) {
  const navRef = useRef(null);

  // On the phone the menu is a scrolling strip: keep the open screen in view.
  useEffect(() => {
    const cur = navRef.current?.querySelector('.nav.on');
    if (cur && window.innerWidth <= 900) cur.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [route]);

  return (
    <aside className="side glass">
      <Brand />
      <nav ref={navRef} aria-label="Разделы">
        {NAV.map(({ group, items }) => (
          <div className="g" key={group}>
            <p>{group}</p>
            {items.map(({ id, label, icon: Icon }) => (
              <a
                key={id}
                href={`#${id}`}
                className={`nav${route === id ? ' on' : ''}`}
                aria-current={route === id ? 'page' : undefined}
              >
                <Icon className="i" aria-hidden="true" />
                <span>{label}</span>
                {badges[id] ? <em title={badges[id][1]}>{badges[id][0]}</em> : null}
              </a>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );
}
