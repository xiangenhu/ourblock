// Declarative binding only: the gateway renders and operates all common controls.
const canonical = 'https://oauth.skoonline.org/sdk/studio.js';
export async function bindHeader({doc=document,win=window,read,load=()=>import(canonical)}) {
  const host=doc.getElementById('studio-header-host');
  if(!host)return;
  if(win.self!==win.top){host.removeAttribute('data-studio-header-reserve');host.removeAttribute('data-studio-header-host');return;}
  let header,disposed=false;
  const config=()=>{
    const p=read(),user=p.user;
    const unavailable=reason=>({available:false,reason});
    return {appId:'ourblock',appUrl:win.location.origin,t:p.t,pageKey:p.page,
      identity:{name:'Our Block',subtitle:p.t('Civic wellbeing'),logo:'/ourblock-mark.svg',home:'/#/',navigate:()=>p.home()},
      navigation: [...(p.navigation || []), publicStoryLink(p.language)],
      language:{value:p.language,options:p.languages,change:p.changeLanguage},
      theme:{value:p.theme,options:p.themes,change:p.changeTheme},
      help:win.contextualHelp?{open:context=>win.contextualHelp.open({studioContext:context})}:unavailable('Contextual Help is loading or unavailable.'),
      feedback:unavailable('Authorized manual BugFix reporting is not connected. U09 dependency.'),
      auth:user?{authenticated:true,identity:{name:user.name||p.t('Neighbour'),email:user.email},role:user.isAdmin?'admin':user.role||'resident',effectiveRole:user.role||'resident'}:{authenticated:false},
      login:{open:p.signIn},
      profile:user&&p.profile?{open:()=>p.profile.open()}:unavailable('The existing central Profile & AI service is loading or unavailable.'),
      accountSettings:user?{open:p.account}:unavailable('Sign in to manage your application account.'),
      logoutApp:{open:()=>p.signOut('application')},
      logoutStudio:user&&p.studioBound?{open:()=>p.signOut('studio')}:unavailable('Studio-wide logout requires a verified Studio session.'),
    };
  };
  const update=()=>{if(!disposed)header?.update(config());};
  try{const sdk=await load();if(!disposed)header=sdk.mountStudioHeader(host,config());}
  catch{host.textContent='The shared header is unavailable. Reload to retry.';host.setAttribute('role','status');}
  const ready=()=>update();win.addEventListener('ourblock:help-ready',ready);
  return {update,destroy(){disposed=true;win.removeEventListener('ourblock:help-ready',ready);header?.destroy();}};
}

export function restoreHeaderFocus(key='Profile & AI',doc=document){
  const root=doc.getElementById('studio-header-host')?.shadowRoot;
  const trigger=[...(root?.querySelectorAll('[data-studio-focus]')||[])].find(n=>n.dataset.studioFocus===key&&!n.disabled);
  (trigger||root?.querySelector('.studio-identity'))?.focus();
}


// The public story is a static document, outside the application router.
function publicStoryLink(locale) {
  const lang = String(locale || 'en').toLowerCase();
  if (/^zh[-_](?:tw|hk|hant)/.test(lang)) {
    return { id: 'usecases', label: '應用案例', href: '/usecases#zh-Hant' };
  }
  if (/^zh(?:$|[-_])/.test(lang)) {
    return { id: 'usecases', label: '应用案例', href: '/usecases#zh' };
  }
  return { id: 'usecases', label: 'Use cases', href: '/usecases' };
}
