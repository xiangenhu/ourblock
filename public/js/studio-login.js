// Thin binding: the central SDK owns the complete Google sign-in interface.
const loadStudio = () => import('https://oauth.skoonline.org/sdk/studio.js');
export function bindGoogleSignIn(host, { doc = document, win = window, load = loadStudio, central=true, t = text => text } = {}) {
  let disposed = false, mounted, sdk, attempt = 0;
  const alive = () => !disposed && host.isConnected;
  const language = () => doc.documentElement.lang || 'en';
  function mount() {
    mounted = sdk.mountLogin(host, {emailStart:'/api/auth/studio/email',
      appId:'ourblock',appName:'Our Block',inline:true,methods:central?['google','email']:['google'],language:language(),
      t: text => text === 'Google sign-in' ? 'Our Block' : t(text),
      onSignIn(method,{signal}={}) {
        if(!alive()||signal?.aborted)return;
        if(method==='email'&&central)return win.location.assign('/api/auth/studio/email');
        if(method!=='google')throw Error('Unsupported sign-in method');
        win.location.assign('/api/auth/google/start?origin=' + encodeURIComponent(win.location.origin));
      }
    });
  }
  const refresh = () => {
    if (!alive() || !mounted) return;
    if (typeof mounted.update === 'function') mounted.update({language:language()});
    else { mounted.destroy(); mount(); }
  };
  async function start() {
    const current = ++attempt;
    try {
      const loaded = await load();
      if (!alive() || current !== attempt) return;
      sdk = loaded;
      if (typeof sdk.mountLogin !== 'function') throw Error('Google sign-in unavailable');
      mount();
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

