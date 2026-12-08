// The site's server on Railway: serves the Vite build in dist/ (what Caddy
// did before), plus a private stats page at /stats behind a login.
//
// /stats reads GoatCounter's API with a key that never reaches the browser.
// Everything private comes from Railway variables, never from the repo:
//   STATS_EMAIL          the login's email
//   STATS_PASSWORD_HASH  scrypt:<salt>:<hash>, made by `npm run stats-password`
//   STATS_SECRET         random; signs the session cookie
//   GOATCOUNTER_TOKEN    a GoatCounter API key with "Read statistics"
//   GOATCOUNTER_SITE     optional, the <code> in <code>.goatcounter.com
//
// No dependencies: Node's own http, fs, zlib and crypto.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const DIST = path.resolve(ROOT, '../dist');
const PORT = Number(process.env.PORT) || 8080;

const env = {
  email: (process.env.STATS_EMAIL || '').trim().toLowerCase(),
  hash: process.env.STATS_PASSWORD_HASH || '',
  secret: process.env.STATS_SECRET || '',
  token: process.env.GOATCOUNTER_TOKEN || '',
  site: process.env.GOATCOUNTER_SITE || 'shikharhjoshi',
};
const statsReady = Boolean(env.email && env.hash && env.secret && env.token);

// ── static files ───────────────────────────────────────────────────────────
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json',
};
const COMPRESS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.wasm', '.txt', '.md', '.xml', '.ttf', '.webmanifest']);

// compressed copies, made once per file version and kept in memory
const packed = new Map(); // `${file}:${mtime}:${enc}` → Buffer
const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);

async function compressed(file, stat, enc, raw) {
  const key = `${file}:${stat.mtimeMs}:${enc}`;
  if (!packed.has(key)) {
    const p =
      enc === 'br'
        ? brotli(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
        : gzip(raw, { level: 6 });
    packed.set(key, p);
    p.catch(() => packed.delete(key));
  }
  return packed.get(key);
}

async function find(urlPath) {
  let rel;
  try {
    rel = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const file = path.resolve(DIST, `.${path.posix.normalize(rel)}`);
  if (file !== DIST && !file.startsWith(DIST + path.sep)) return null;
  for (const f of [file, path.join(file, 'index.html')]) {
    try {
      const stat = await fs.stat(f);
      if (stat.isFile()) return { file: f, stat };
    } catch {
      /* not there */
    }
  }
  return null;
}

// The 3DS Player's emulator runs on threads, which need SharedArrayBuffer, which
// browsers only allow on a cross-origin-isolated page. `credentialless` (not
// `require-corp`) keeps the GoatCounter script loading: other sites' files
// still load, just without cookies. Browsers without it (Safari) ignore it and
// the page isn't isolated, so the 3DS Player there says it can't play.
const ISOLATION = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

async function serveStatic(req, res, url) {
  let hit = await find(url.pathname);
  // like Caddy's try_files: a page path that isn't a file gets the app
  if (!hit && !path.extname(url.pathname)) hit = await find('/index.html');
  if (!hit) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });

  const { file, stat } = hit;
  const ext = path.extname(file).toLowerCase();
  const etag = `"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`;
  const headers = {
    'Content-Type': TYPES[ext] || 'application/octet-stream',
    ETag: etag,
    'Cache-Control': url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, no-cache',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Accept-Encoding',
    ...ISOLATION,
  };
  if (req.headers['if-none-match'] === etag) return send(res, 304, null, headers);

  const accept = String(req.headers['accept-encoding'] || '');
  const enc = !COMPRESS.has(ext) || stat.size < 1024 ? null : /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null;
  if (!enc) {
    headers['Content-Length'] = stat.size;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    const fh = await fs.open(file);
    return fh.createReadStream().pipe(res);
  }
  const body = await compressed(file, stat, enc, await fs.readFile(file));
  headers['Content-Encoding'] = enc;
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body ?? undefined);
}

// ── login ──────────────────────────────────────────────────────────────────
const scrypt = promisify(crypto.scrypt);
const COOKIE = '__Host-stats';
const SESSION_DAYS = 30;

async function passwordOk(password) {
  const [kind, salt, want] = env.hash.split(':');
  if (kind !== 'scrypt' || !salt || !want) return false;
  const wantBuf = Buffer.from(want, 'base64url');
  const got = await scrypt(String(password).normalize('NFKC'), Buffer.from(salt, 'base64url'), wantBuf.length);
  return crypto.timingSafeEqual(got, wantBuf);
}
function emailOk(email) {
  const a = Buffer.from(String(email).trim().toLowerCase());
  const b = Buffer.from(env.email);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// a session is its expiry, signed; a new password ends every session
const sign = (exp) => crypto.createHmac('sha256', env.secret).update(`${exp}.${env.hash}`).digest('base64url');
const session = () => {
  const exp = Date.now() + SESSION_DAYS * 864e5;
  return `${exp}.${sign(exp)}`;
};
function signedIn(req) {
  if (!statsReady) return false;
  const raw = String(req.headers.cookie || '')
    .split(/;\s*/)
    .find((c) => c.startsWith(`${COOKIE}=`));
  if (!raw) return false;
  const [exp, mac] = raw.slice(COOKIE.length + 1).split('.');
  if (!exp || !mac || !(Number(exp) > Date.now())) return false;
  const want = Buffer.from(sign(exp));
  const got = Buffer.from(mac);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
const cookie = (value, maxAge) => `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;

// failed sign-ins: at most 8 per address in 15 minutes
const failures = new Map(); // ip → { n, since }
const WINDOW = 15 * 60e3;
const ipOf = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?';
function lockedOut(ip) {
  const f = failures.get(ip);
  if (!f) return false;
  if (Date.now() - f.since > WINDOW) {
    failures.delete(ip);
    return false;
  }
  return f.n >= 8;
}
function failed(ip) {
  const f = failures.get(ip);
  if (!f || Date.now() - f.since > WINDOW) failures.set(ip, { n: 1, since: Date.now() });
  else f.n++;
}

function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('too big'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// a POST must come from this site's own pages
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // older browsers; SameSite=Strict still holds
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

// ── GoatCounter ────────────────────────────────────────────────────────────
const API = `https://${env.site}.goatcounter.com/api/v0`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;

// one call at a time, a little apart: the API allows only a few a second
let chain = Promise.resolve();
function gc(endpoint, params = {}) {
  const run = async () => {
    const wait = lastCall + 300 - Date.now();
    if (wait > 0) await pause(wait);
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v));
    for (let attempt = 0; attempt < 3; attempt++) {
      lastCall = Date.now();
      const r = await fetch(`${API}${endpoint}?${q}`, { headers: { Authorization: `Bearer ${env.token}`, Accept: 'application/json' } });
      if (r.status === 429) {
        await pause(1000 * (attempt + 1));
        continue;
      }
      if (!r.ok) throw new Error(`GoatCounter ${endpoint}: ${r.status}`);
      return r.json();
    }
    throw new Error(`GoatCounter ${endpoint}: rate limited`);
  };
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}

const day = (d) => d.toISOString().slice(0, 10);
const RANGES = new Set([7, 30, 90]);
const cache = new Map(); // days → { at, data }
const FRESH = 5 * 60e3;

async function collect(days) {
  const end = new Date(Date.now() + 864e5); // through today, wherever the site's day ends
  const start = new Date(Date.now() - (days - 1) * 864e5);
  const span = { start: day(start), end: day(end) };

  // every path and event, a page of 100 at a time
  const hits = [];
  for (let page = 0; page < 10; page++) {
    const r = await gc('/stats/hits', { ...span, limit: 100, daily: true, exclude_paths: hits.map((h) => h.path_id).join(',') });
    hits.push(...r.hits);
    if (!r.more || !r.hits.length) break;
  }
  const pages = hits.filter((h) => !h.event);
  // breakdowns over the page views only: events would count each visitor again
  const only = { ...span, include_paths: pages.map((h) => h.path_id).join(','), limit: 20 };
  const list = async (name) => (pages.length ? (await gc(`/stats/${name}`, only)).stats : []);
  const [toprefs, campaigns, locations, browsers, systems, sizes] = [
    await list('toprefs'),
    await list('campaigns'),
    await list('locations'),
    await list('browsers'),
    await list('systems'),
    await list('sizes'),
  ];

  // visitors per day, all pages together
  const perDay = new Map();
  for (const h of pages) for (const s of h.stats || []) perDay.set(s.day, (perDay.get(s.day) || 0) + (s.daily || 0));

  return {
    days,
    start: span.start,
    end: day(new Date()),
    updated: new Date().toISOString(),
    site: env.site,
    visitors: pages.reduce((n, h) => n + h.count, 0),
    daily: [...perDay].sort(([a], [b]) => a.localeCompare(b)).map(([d, n]) => ({ day: d, n })),
    pages: pages.map((h) => ({ path: h.path, title: h.title, count: h.count })),
    events: hits.filter((h) => h.event).map((h) => ({ path: h.path, title: h.title, count: h.count })),
    toprefs: toprefs.map((r) => ({ name: r.name || '(direct or unknown)', count: r.count })),
    campaigns: campaigns.map((r) => ({ name: r.name, count: r.count })),
    locations: locations.map((r) => ({ name: r.name || r.id, count: r.count })),
    browsers: browsers.map((r) => ({ name: r.name, count: r.count })),
    systems: systems.map((r) => ({ name: r.name, count: r.count })),
    sizes: sizes.filter((r) => r.count).map((r) => ({ name: r.id, count: r.count })),
  };
}

async function stats(days, fresh) {
  const hit = cache.get(days);
  if (hit && !fresh && Date.now() - hit.at < FRESH) return hit.data;
  // one fetch per range at a time, however many tabs ask
  if (hit?.pending) return hit.pending;
  const pending = collect(days)
    .then((data) => {
      cache.set(days, { at: Date.now(), data });
      return data;
    })
    .catch((err) => {
      if (hit?.data) cache.set(days, hit);
      else cache.delete(days);
      throw err;
    });
  cache.set(days, { ...hit, pending });
  return pending;
}

// ── /stats ─────────────────────────────────────────────────────────────────
const PRIVATE = {
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
};
const html = (body) => ({ ...PRIVATE, 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
const json = (body) => ({ ...PRIVATE, 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
const page = (name) => fs.readFile(path.join(ROOT, name), 'utf8');

async function serveStats(req, res, url) {
  const route = url.pathname.replace(/\/+$/, '') || '/stats';

  if (!statsReady) {
    const body = '<!doctype html><meta charset="utf-8"><title>Stats</title><p style="font:16px system-ui;padding:2rem">The stats page isn’t set up on this server yet.</p>';
    return send(res, 503, body, html(body));
  }

  if (route === '/stats' && (req.method === 'GET' || req.method === 'HEAD')) {
    if (signedIn(req)) {
      const body = await page('stats.html');
      return send(res, 200, req.method === 'HEAD' ? null : body, html(body));
    }
    const note = url.searchParams.get('e');
    const message = note === 'locked' ? 'Too many tries. Wait 15 minutes, then try again.' : note ? 'That email and password don’t match.' : '';
    const body = (await page('login.html')).replace('<!--message-->', message ? `<p class="error" role="alert">${message}</p>` : '');
    return send(res, 200, req.method === 'HEAD' ? null : body, html(body));
  }

  if (route === '/stats/login' && req.method === 'POST') {
    if (!sameOrigin(req)) return send(res, 403, 'Forbidden');
    const ip = ipOf(req);
    if (lockedOut(ip)) return send(res, 303, null, { Location: '/stats?e=locked', 'Cache-Control': 'no-store' });
    let form;
    try {
      form = new URLSearchParams(await readBody(req));
    } catch {
      return send(res, 413, 'Too large');
    }
    // check the password even when the email is wrong, so both take as long
    const pwOk = await passwordOk(form.get('password') || '');
    if (emailOk(form.get('email') || '') && pwOk) {
      failures.delete(ip);
      return send(res, 303, null, { Location: '/stats', 'Set-Cookie': cookie(session(), SESSION_DAYS * 86400), 'Cache-Control': 'no-store' });
    }
    failed(ip);
    return send(res, 303, null, { Location: '/stats?e=1', 'Cache-Control': 'no-store' });
  }

  if (route === '/stats/logout' && req.method === 'POST') {
    if (!sameOrigin(req)) return send(res, 403, 'Forbidden');
    return send(res, 303, null, { Location: '/stats', 'Set-Cookie': cookie('', 0), 'Cache-Control': 'no-store' });
  }

  if (route === '/stats/data' && req.method === 'GET') {
    if (!signedIn(req)) {
      const body = JSON.stringify({ error: 'signed-out' });
      return send(res, 401, body, json(body));
    }
    const days = Number(url.searchParams.get('days'));
    try {
      const body = JSON.stringify(await stats(RANGES.has(days) ? days : 30, url.searchParams.has('fresh')));
      return send(res, 200, body, json(body));
    } catch (err) {
      console.error(err);
      const body = JSON.stringify({ error: 'goatcounter', message: String(err.message || err) });
      return send(res, 502, body, json(body));
    }
  }

  return send(res, 404, 'Not found', { ...PRIVATE, 'Content-Type': 'text/plain; charset=utf-8' });
}

// ── the server ─────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://local');
    if (url.pathname === '/stats' || url.pathname.startsWith('/stats/')) return await serveStats(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
    return await serveStatic(req, res, url);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) send(res, 500, 'Something went wrong');
    else res.destroy();
  }
});
server.listen(PORT, () => console.log(`Listening on ${PORT}${statsReady ? '' : ' (stats not set up: missing variables)'}`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
