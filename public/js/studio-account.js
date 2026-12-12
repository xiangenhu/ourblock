// Thin adapter for the same central Profile & AI panel used by the Studio apps.
const loadStudio = () => import('https://oauth.skoonline.org/sdk/studio.js');
export function bindAccountLauncher(host, { api, t = text => text, load = loadStudio, win = window, onReady=()=>{} } = {}) {
  let disposed = false, launcher,requestId;
  const alive = () => !disposed && host.isConnected;
  async function mount() {
    try {
      const [sdk, config] = await Promise.all([load(), api.get('/api/studio/config')]);
      if (!alive()) return;
      if (typeof sdk.mountAccountLauncher !== 'function' || typeof sdk.openGenAISetup !== 'function') throw Error('Account settings unavailable');
      const connect = async (options={}) => {
        if (!alive()) return;
        const result = await api.post('/api/studio/ai/link', {});
        if (!alive()) return;
        if (result.loginUrl === '/api/auth/google/start') { win.location.assign(result.loginUrl); return; }
        await sdk.openGenAISetup({handoff:result.handoff,gatewayOrigin:config.origin,t,container:options.container,signal:options.signal,onReady:options.onReady});
      };
      launcher = sdk.mountAccountLauncher(host, {
        t, launcher:false, capacityOnly:true, showOverallSetup:config.enabled,appAIRequirements:config.appAIRequirements,
        account:{load:async()=>{
          const {account}=await api.get('/api/auth/settings');
          return {configured:true,message:[account.name,account.email,account.role,account.isAdmin?'Admin':''].filter(Boolean).join(' · ')};
        }},
        appModels:{load:async()=>{const [data,selected]=await Promise.all([api.get('/api/auth/settings'),api.get('/api/studio/ai/settings')]);const current=(selected.mode||'app')==='app'?data.appModels.current:null;return {...data.appModels,current,currentByCapability:{text:current},models:data.appModels.models.map(m=>({...m,name:m.displayName,capability:'text'}))};},select:(id,capability)=>api.post('/api/studio/ai/native',{id,capability})},
        smtp:{load:()=>api.get('/api/studio/email'),actions:[{label:'Email me a test',run:async()=>{requestId??=crypto.randomUUID();try{const result=await api.post('/api/studio/email/test',{requestId});requestId=null;return result;}catch(error){if(error.status&&error.status<500&&error.status!==409)requestId=null;throw error;}}}]},
        genai:{
          capabilities:['text','speech'],
          load:()=>api.get('/api/studio/ai/settings'),refreshConnections:()=>api.get('/api/studio/ai/settings'),saveCapacities:(document,options)=>api.put('/api/studio/ai/capacities'+(options?.capabilities===undefined?'':'/intent/'+encodeURIComponent(options.capabilities.join(',')||'none')),document),saveRouting:(capability,route)=>api.put('/api/studio/ai/routing',{capability,...route}),
          connect, add:connect, edit:connect,
          select:(connection,capability)=>api.put('/api/studio/ai/selection',{connection,capability}),
          disconnect:()=>api.post('/api/studio/ai/disconnect',{})
        }
      });
      onReady({open:()=>launcher.open()});
    } catch {
      if (!alive()) return;
      onReady(null);
    }
  }
  void mount();
  return {destroy(){if(disposed)return;disposed=true;launcher?.destroy();onReady(null);}};
}
