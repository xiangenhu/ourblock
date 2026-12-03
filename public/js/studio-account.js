// The shared SDK owns the Profile & AI button and complete account dialog.
const loadStudio = () => import('https://oauth.skoonline.org/sdk/studio.js');
export function bindAccountLauncher(host, { request, t = text => text, load = loadStudio } = {}) {
  let disposed = false, launcher;
  async function mount() {
    try {
      const sdk = await load();
      if (disposed || !host.isConnected) return;
      if (typeof sdk.mountAccountLauncher !== 'function') throw Error('Account settings unavailable');
      launcher = sdk.mountAccountLauncher(host, {
        t, capacityOnly: true, showOverallSetup: false,
        account: { load: async () => {
          const { account } = await request();
          return { configured: true, message: [account.name, account.email, account.role, account.isAdmin ? 'Admin' : ''].filter(Boolean).join(' · ') };
        } },
        genai: { capabilities: ['text'], load: async () => (await request()).personalAI }
      });
    } catch {
      if (disposed || !host.isConnected) return;
      const retry = host.ownerDocument.createElement('button');
      retry.type = 'button'; retry.textContent = t('Profile & AI') + ' — ' + t('Retry');
      retry.onclick = () => { retry.disabled = true; void mount(); };
      host.replaceChildren(retry);
    }
  }
  void mount();
  return { destroy() { if (disposed) return; disposed = true; launcher?.destroy(); } };
}
