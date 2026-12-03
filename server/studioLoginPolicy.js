export const SSO_ATTEMPT_COOKIE='ob_sso_attempt';
export const SSO_SUPPRESS_COOKIE='ob_sso_signedout';
export const SSO_RETURN_COOKIE='ob_sso_return';
export function studioReturnPath(value) {
  if(typeof value!=='string'||value.length>1600||!value.startsWith('/')||value.startsWith('//'))return null;
  let decoded=value;
  try { for(let i=0;i<3;i++){const next=decodeURIComponent(decoded);if(next===decoded)break;decoded=next;} } catch{return null;}
  if(decoded.startsWith('//')||/[\\\u0000-\u0020\u007f]/.test(decoded))return null;
  const url=new URL(value,'https://ourblock.invalid');
  if(url.origin!=='https://ourblock.invalid'||/^\/(?:api|auth|oauth|lti)(?:\/|$)/i.test(url.pathname)||/^#\/(?:login|auth|callback)(?:[/?]|$)/i.test(url.hash))return null;
  const fragmentQuery=url.hash.includes('?')?url.hash.slice(url.hash.indexOf('?')+1):url.hash.slice(1);
  for(const params of [url.searchParams,new URLSearchParams(fragmentQuery)])for(const key of params.keys()){
    if(/^(?:token|authToken|access[_-]?token|id[_-]?token|refresh[_-]?token|code|state|ticket|client_ticket|password|secret|api[_-]?key|lti(?:_.*)?)$/i.test(key))return null;
  }
  return url.pathname+url.search+url.hash;
}
export function rememberStudioDestination(service,path,now=Date.now()) {
  const destination=studioReturnPath(path);
  if(!destination)throw Object.assign(Error('Invalid application destination'),{status:400,expose:true});
  return Buffer.from(JSON.stringify(service.seal('ourblock/studio-return/v1',{path:destination,expires:now+1800000}))).toString('base64url');
}
export function rememberedStudioDestination(service,value,now=Date.now()) {
  try {
    if(typeof value!=='string'||value.length>4096)return null;
    const payload=service.unseal('ourblock/studio-return/v1',JSON.parse(Buffer.from(value,'base64url').toString()));
    return Number.isFinite(payload.expires)&&payload.expires>now&&payload.expires<=now+1800000?studioReturnPath(payload.path):null;
  } catch{return null;}
}
