import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { adminSessionFromRequest } from './pipAuth.js';
import { passkeyOrigin } from './adminPasskeys.js';

const minute = 60_000;
const buckets = new Map();
// The current Render service runs a single process (as do passkey challenges).
// Keep a hard memory limit even during bursts from many different addresses.
export function budget(group, limit, duration = minute) {
  return (req, res, next) => {
    const now = Date.now();
    const key = group + ':' + req.ip;
    let slot = buckets.get(key);
    if (!slot || slot.until <= now) {
      if (buckets.size >= 8192) {
        for (const [id, value] of buckets) if (value.until <= now) buckets.delete(id);
        if (buckets.size >= 8192) return res.set('Retry-After', '60').status(429).json({error:'busy'});
      }
      slot = {until: now + duration, count: 0};
      buckets.set(key, slot);
    }
    if (++slot.count > limit) return res.set('Retry-After', String(Math.ceil((slot.until - now) / 1000)))
      .status(429).json({error:group + '_rate_limited', message:'Please wait a minute and try again.'});
    next();
  };
}

const loginDocument = readFileSync(new URL('./admin-login.html',import.meta.url),'utf8');
export function adminDocument(req, res, file) {
  const nonce = randomBytes(20).toString('base64');
  const doc = adminSessionFromRequest(req) ? readFileSync(file,'utf8') : loginDocument;
  res.set({
    'X-Frame-Options':'DENY', 'X-Robots-Tag':'noindex, nofollow, noarchive',
    'Referrer-Policy':'no-referrer', 'Cross-Origin-Resource-Policy':'same-origin',
    'Content-Security-Policy':"default-src 'self'; script-src 'nonce-"+nonce+"'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
  });
  return res.type('html').send(doc.replaceAll('<script>', '<script nonce="'+nonce+'">'));
}

export function adminOrigin(req, res, next) {
  res.set('Cache-Control','private, no-store');
  const origin = req.get('origin');
  const prod = process.env.NODE_ENV === 'production';
  const trusted = prod ? passkeyOrigin() : req.protocol+'://'+req.get('host');
  if ((origin && origin !== trusted) || (req.get('sec-fetch-site') && !['same-origin','none'].includes(req.get('sec-fetch-site'))))
    return res.status(403).json({error:'origin_denied'});
  // API callers using a header key do not rely on browser cookies.
  if (prod && !origin && !['HEAD','GET'].includes(req.method) && req.get('cookie'))
    return res.status(403).json({error:'origin_required'});
  next();
}

export function adminInput(req, res, next) {
  if (req.method !== 'POST') return next();
  const verify = /\/verify\/?$/i.test(req.path);
  const body = req.body ?? {};
  const keys = Object.keys(body);
  const valid = typeof body === 'object' && !Array.isArray(body) && (verify ?
    (keys.length === 2 && typeof body.flowId === 'string' && /^[a-zA-Z0-9_-]{16,128}$/.test(body.flowId) &&
    body.response?.type === 'public-key' && typeof body.response.id === 'string' &&
    body.response.id.length > 0 && body.response.id.length <= 2048 &&
    typeof body.response.response?.clientDataJSON === 'string') : !keys.length);
  if (!valid) return res.status(400).json({error:'invalid_login_request'});
  next();
}
