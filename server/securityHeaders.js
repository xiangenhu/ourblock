import { readFileSync } from 'node:fs';

const registry = JSON.parse(readFileSync(new URL('./studio-preview-origins.json', import.meta.url), 'utf8'));
const publicPages = new Set(['/factsheet.html', '/teasers/about.html']);

// The app owns its framing policy. A caller's Origin/Referer never grants access.
export function createSecurityHeaders(origins = registry.origins) {
  if (!Array.isArray(origins) || !origins.length || new Set(origins).size !== origins.length || origins.some(origin => {
    try { const url = new URL(origin); return url.protocol !== 'https:' || url.origin !== origin || url.hostname.includes('*') || !!url.username || !!url.password; }
    catch { return true; }
  })) throw new Error('Invalid Studio preview origin registry.');
  const showcase = [
    "default-src 'none'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:", "font-src 'self'", "connect-src 'self'", "media-src 'self'",
    "frame-src 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'",
    "frame-ancestors *",
  ].join('; ');
  return function securityHeaders(req, res, next) {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    if (publicPages.has(req.path)) {
      res.removeHeader('X-Frame-Options');
      res.set('Content-Security-Policy', showcase);
    } else if (req.path === '/api/ai/callback') {
      // Existing AI setup returns into an app-owned same-origin iframe.
      // studioRoutes supplies its stronger default-src 'none' CSP.
      res.set({ 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "frame-ancestors 'self'" });
    } else {
      res.set({ 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" });
    }
    next();
  };
}

export const securityHeaders = createSecurityHeaders();

