// Thin binding: the central SDK owns the complete Google sign-in interface.
const loadStudio = () => import('https://oauth.skoonline.org/sdk/studio.js');
export function bindGoogleSignIn(host, { doc = document, win = window, load = loadStudio } = {}) {
  let disposed = false, mounted, attempt = 0;
  const alive = () => !disposed && host.isConnected;
  const language = () => doc.documentElement.lang || 'en';
  const refresh = () => { if (alive()) mounted?.updateLanguage?.(language()); };
  async function start() {
    const current = ++attempt;
    try {
      const sdk = await load();
      if (!alive() || current !== attempt) return;
      if (typeof sdk.mountGoogleSignIn !== 'function') throw Error('Google sign-in unavailable');
      mounted = sdk.mountGoogleSignIn(host, {
        appName: 'Our Block',
        language: language(),
        signIn() {
          if (!alive()) return;
          win.location.assign('/api/auth/google/start?origin=' + encodeURIComponent(win.location.origin));
        }
      });
    } catch {
      if (!alive() || current !== attempt) return;
      const message = doc.createElement('p');
      message.textContent = 'Google sign-in is temporarily unavailable.';
      const retry = doc.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Retry Google sign-in';
      retry.addEventListener('click', () => { retry.disabled = true; void start(); }, { once: true });
      host.replaceChildren(message, retry);
    }
  }
  win.addEventListener('i18n:languagechange', refresh);
  void start();
  return { destroy() {
    if (disposed) return;
    disposed = true; attempt++;
    win.removeEventListener('i18n:languagechange', refresh);
    mounted?.destroy();
  } };
}
