import {guestHeaders} from './studio-guest.js';
// Thin fetch wrapper. Cookies carry the session; we also keep a token in
// localStorage as a fallback for environments that strip cookies.
const TOKEN_KEY = 'ob_token';

function authHeaders() {
  const t = localStorage.getItem(TOKEN_KEY);
  return t ? { Authorization: `Bearer ${t}` } : {};
}

async function request(method, url, body) {
  const opts = { method, credentials: 'same-origin', headers: { ...authHeaders(),...(method==='POST'&&(/^\/api\/posts(?:\/|$)/.test(url)||url==='/api/i18n/register')?await guestHeaders().catch(()=>({})):{} ) } };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if(!res.ok)throw Object.assign(new Error(data.error||`Request failed (${res.status})`),{status:res.status,code:data.code});
  return data;
}

export const api = {
  get: (u) => request('GET', u),
  post: (u, b) => request('POST', u, b),
  put: (u, b) => request('PUT', u, b),
  del: (u) => request('DELETE', u),

  async upload(file) {
    const fd = new FormData();
    fd.append('media', file);
    const res = await fetch('/api/upload', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { ...authHeaders() },
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Upload failed');
    return data;
  },

  /** Ask the LLM for a {title, description} from a photo and/or a note (not stored).
   *  Pass `style` (id from /api/ai/styles) to rewrite in a culturally-iconic voice. */
  async compose({ file, note, stream, lang, style } = {}) {
    const fd = new FormData();
    if (file) fd.append('media', await prepareVisionImage(file));
    if (note) fd.append('note', note);
    if (stream) fd.append('stream', stream);
    if (lang) fd.append('lang', lang);
    if (style) fd.append('style', style);
    const res = await fetch('/api/ai/describe', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { ...authHeaders(),...await guestHeaders() },
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Compose failed');
    return data; // { title, description }
  },

  /** Photo-only convenience wrapper used by the signed-in capture screen. */
  describeImage(file, stream, lang) {
    return this.compose({ file, stream, lang });
  },

  saveToken: (t) => t && localStorage.setItem(TOKEN_KEY, t),
  clearToken: () => localStorage.removeItem(TOKEN_KEY),
};

// Only the AI request receives this bounded copy; the original upload remains intact.
async function prepareVisionImage(file){if(typeof createImageBitmap!=='function')throw Error('Resize the photo to at most 1024 pixels per side before using AI description.');const bitmap=await createImageBitmap(file);try{const scale=Math.min(1,1024/bitmap.width,1024/bitmap.height),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.85));if(!blob||blob.size>2*1024*1024)throw Error('Choose a smaller photo for AI description.');return new File([blob],'ai-photo.jpg',{type:'image/jpeg'});}finally{bitmap.close?.();}}
