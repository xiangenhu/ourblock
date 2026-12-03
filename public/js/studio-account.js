// Thin adapter for the same central Profile & AI panel used by the Studio apps.
const loadStudio = () => import('https://oauth.skoonline.org/sdk/studio.js');
export function bindAccountLauncher(host, { api, t = text => text, load = loadStudio, win = window } = {}) {
  let disposed = false, launcher;
  const alive = () => !disposed && host.isConnected;
  async function mount() {
    try {
      const [sdk, config] = await Promise.all([load(), api.get('/api/studio/config')]);
      if (!alive()) return;
      if (typeof sdk.mountAccountLauncher !== 'function' || typeof sdk.openGenAISetup !== 'function') throw Error('Account settings unavailable');
      const connect = async () => {
        if (!alive()) return;
        const result = await api.post('/api/studio/ai/link', {});
        if (!alive()) return;
        if (result.loginUrl === '/api/auth/google/start') { win.location.assign(result.loginUrl); return; }
        await sdk.openGenAISetup({handoff:result.handoff,gatewayOrigin:config.origin,t});
      };
      launcher = sdk.mountAccountLauncher(host, {
        t, capacityOnly:true, showOverallSetup:config.enabled,
        account:{load:async()=>{
          const {account}=await api.get('/api/auth/settings');
          return {configured:true,message:[account.name,account.email,account.role,account.isAdmin?'Admin':''].filter(Boolean).join(' · ')};
        }},
        genai:{
          capabilities:['text'],
          load:()=>api.get('/api/studio/ai/settings'),
          connect, add:connect, edit:connect,
          select:(connection,capability)=>api.put('/api/studio/ai/selection',{connection,capability}),
          disconnect:()=>api.post('/api/studio/ai/disconnect',{})
        }
      });
    } catch {
      if (!alive()) return;
      const retry=host.ownerDocument.createElement('button');
      retry.type='button';retry.textContent=t('Profile & AI')+' — '+t('Retry');
      retry.onclick=()=>{retry.disabled=true;void mount();};
      host.replaceChildren(retry);
    }
  }
  void mount();
  return {destroy(){if(disposed)return;disposed=true;launcher?.destroy();}};
}
