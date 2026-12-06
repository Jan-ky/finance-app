import { useEffect, useState } from 'react';

// Routes on a plain #name so each screen can be bookmarked without a router.
export function useHashRoute(valid, fallback) {
  const read = () => {
    const h = window.location.hash.slice(1);
    return valid.includes(h) ? h : fallback;
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => { setRoute(read()); window.scrollTo({ top: 0 }); };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return route;
}
