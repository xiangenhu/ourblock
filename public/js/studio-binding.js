// Our Block adapter: native i18n owns the locale, gateway owns the complete footer.
export const STUDIO_RELEASE = '2.0.0-preview.2';
const loadStudio = () => import('https://oauth.skoonline.org/sdk/v2.0.0-preview.2/studio.js');
export async function bindFooter(doc, win, load = loadStudio) {
  const host = doc.getElementById('studio-footer-host');
  if (!host || host.dataset.studioMount) return;
  host.dataset.studioMount = 'pending';
  let mounted, language;
  function refresh() {
    const next = doc.documentElement.lang || 'en';
    if (next === language) return;
    mounted?.destroy();
    mounted = sdk.mountStudioFooter(host, {language: next, appUrl: doc.location.origin});
    language = next;
  }
  let sdk;
  function destroy() {
    win.removeEventListener('i18n:languagechange', refresh);
    mounted?.destroy();
    delete host.dataset.studioMount;
  }
  try {
    sdk = await load();
    if (sdk.STUDIO_RELEASE !== STUDIO_RELEASE || typeof sdk.mountStudioFooter !== 'function') throw Error('Studio release mismatch');
    refresh();
    win.addEventListener('i18n:languagechange', refresh);
    host.dataset.studioMount = 'ready';
    return {destroy};
  } catch {
    destroy();
  }
}
if (typeof document !== 'undefined') {
  void bindFooter(document, window).then(binding => {
    if (binding) window.addEventListener('pagehide', e => {
      if (!e.persisted) binding.destroy();
    });
  });
}
