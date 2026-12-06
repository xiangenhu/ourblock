// Native preference/token adapter. The central header owns the only picker.
const choices = new Set(['light', 'dark', 'system', 'glass']);
const normalize = value => choices.has(value) ? value : 'glass';

export function readAppearance(storage) {
  try { return normalize((storage || window.localStorage).getItem('ob.theme')); }
  catch { return 'glass'; }
}

export function applyAppearance(value, { doc = document, win = window, storage, persist = true } = {}) {
  const theme = normalize(value), root = doc.documentElement;
  const dark = theme === 'dark' || theme === 'system' && !!win.matchMedia?.('(prefers-color-scheme: dark)').matches;
  if (theme === 'glass') root.setAttribute('data-theme', 'glass');
  else root.removeAttribute('data-theme');
  root.setAttribute('data-studio-theme', theme === 'glass' ? 'light' : theme);
  root.setAttribute('data-mode', dark ? 'dark' : 'light');
  if (persist) try { (storage || win.localStorage).setItem('ob.theme', theme); } catch { /* Private storage never breaks rendering. */ }
  return theme;
}

export function watchAppearance({ doc = document, win = window, storage } = {}) {
  const sync = () => applyAppearance(readAppearance(storage), { doc, win, storage, persist: false });
  sync();
  const query = win.matchMedia?.('(prefers-color-scheme: dark)');
  query?.addEventListener?.('change', sync);
  return () => query?.removeEventListener?.('change', sync);
}
