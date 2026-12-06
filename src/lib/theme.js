// Light or dark. With nothing chosen the app follows the device; a choice is kept in this browser.
// index.html applies the saved choice before the first paint, so the page never flashes the other theme.
const KEY = 'theme';

export function currentTheme() {
  const set = document.documentElement.dataset.theme;
  if (set === 'light' || set === 'dark') return set;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(KEY, theme); } catch { /* private mode: the choice lasts this visit */ }
}
