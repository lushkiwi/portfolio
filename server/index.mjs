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

// one call at a time, a little apart: the API allows only a few a second.
// gcCall(endpoint, { params, method, body, raw, retry }): raw gives
// { status, buf } instead of parsed JSON; retry: false fails at once on 429
// (the export's limit is an hour, not a second). A GET that fails with a
// 404 or a 5xx is tried once more: GoatCounter's API now and then answers a
// good request with a 404 that's gone a moment later.
let chain = Promise.resolve();
function gcCall(endpoint, { params = {}, method = 'GET', body, raw = false, retry = true } = {}) {
  const run = async () => {
    const wait = lastCall + 300 - Date.now();
    if (wait > 0) await pause(wait);
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v));
    let again = method === 'GET' && !raw;
    for (let attempt = 0; attempt < 3; attempt++) {
      lastCall = Date.now();
      const r = await fetch(`${API}${endpoint}${q.size ? `?${q}` : ''}`, {
        method,
        headers: { Authorization: `Bearer ${env.token}`, Accept: raw ? '*/*' : 'application/json', ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
      });
      if (r.status === 429 && retry) {
        await pause(1000 * (attempt + 1));
        continue;
      }
      if (!r.ok && again && (r.status === 404 || r.status >= 500)) {
        again = false;
        console.error(`GoatCounter ${endpoint}: ${r.status}, trying once more`);
        await r.body?.cancel().catch(() => {});
        await pause(1000);
        attempt--;
        continue;
      }
      if (!r.ok) {
        const text = await r.text().catch(() => '');
        let why = '';
        try {
          why = JSON.parse(text).error || '';
        } catch {}
        throw new Error(`GoatCounter ${endpoint}: ${r.status}${why ? ` ${typeof why === 'string' ? why : JSON.stringify(why)}` : ''}`);
      }
      return raw ? { status: r.status, buf: Buffer.from(await r.arrayBuffer()) } : r.json();
    }
    throw new Error(`GoatCounter ${endpoint}: rate limited`);
  };
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}
const gc = (endpoint, params = {}) => gcCall(endpoint, { params });

// ── days in the site's time zone ───────────────────────────────────────────
// GoatCounter counts days in the time zone set on the site, so a "day" here
// is midnight to midnight there; the API takes exact UTC times.
let zone = '';
async function siteZone() {
  if (zone) return zone;
  const raw = String((await gc('/me')).user?.settings?.timezone || 'UTC'); // e.g. "US.America/Chicago"
  const tz = raw.includes('.') ? raw.slice(raw.indexOf('.') + 1) : raw;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    zone = tz;
  } catch {
    zone = 'UTC';
  }
  return zone;
}
const dayIn = (tz, t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
// how far ahead of UTC the zone is at instant t, in ms
function offsetAt(tz, t) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
      .formatToParts(t)
      .map((x) => [x.type, Number(x.value)]),
  );
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000;
}
// the instant day d (YYYY-MM-DD) begins in the zone
function midnight(tz, d) {
  const guess = Date.parse(`${d}T00:00:00Z`);
  const t = guess - offsetAt(tz, guess);
  return guess - offsetAt(tz, t); // again, in case a clock change falls between
}
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const iso = (t) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');
const daysFrom = (first, last) => {
  const out = [];
  for (let d = first; d <= last && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
};

// the last `days` days through today, or the one day `day`
async function spanOf({ days, day }) {
  const tz = await siteZone();
  const last = day || dayIn(tz);
  const first = day || addDays(last, -(days - 1));
  return { tz, first, last, start: iso(midnight(tz, first)), end: iso(midnight(tz, addDays(last, 1)) - 1000) };
}

// every path and event in a span, a page of 100 at a time
async function allHits(span, extra = {}) {
  const hits = [];
  for (let page = 0; page < 10; page++) {
    const r = await gc('/stats/hits', { start: span.start, end: span.end, limit: 100, ...extra, exclude_paths: hits.map((h) => h.path_id).join(',') });
    hits.push(...r.hits);
    if (!r.more || !r.hits.length) break;
  }
  return hits;
}

// where the visitors to these paths came from and what they used
async function breakdowns(span, ids, names = ['locations', 'toprefs', 'browsers', 'systems', 'sizes']) {
  const out = {};
  for (const name of names) {
    out[name] = ids.length ? (await gc(`/stats/${name}`, { start: span.start, end: span.end, include_paths: ids.join(','), limit: 20 })).stats || [] : [];
  }
  const plain = (rows) => rows.map((r) => ({ name: r.name, count: r.count }));
  return {
    ...(out.toprefs && { toprefs: out.toprefs.map((r) => ({ name: r.name || '(direct or unknown)', count: r.count })) }),
    ...(out.campaigns && { campaigns: plain(out.campaigns) }),
    ...(out.locations && { locations: out.locations.map((r) => ({ id: r.id || '', name: r.name || r.id || '(unknown)', count: r.count })) }),
    ...(out.browsers && { browsers: plain(out.browsers) }),
    ...(out.systems && { systems: plain(out.systems) }),
    ...(out.sizes && { sizes: out.sizes.filter((r) => r.count).map((r) => ({ name: r.id, count: r.count })) }),
  };
}

const RANGES = new Set([7, 30, 90]);
const pathOf = (h) => ({ id: h.path_id, path: h.path, title: h.title, count: h.count });

async function collect(days) {
  const span = await spanOf({ days });
  const hits = await allHits(span, { daily: true });
  const pages = hits.filter((h) => !h.event);
  // breakdowns over the page views only: events would count each visitor again
  const b = await breakdowns(span, pages.map((h) => h.path_id), ['toprefs', 'campaigns', 'locations', 'browsers', 'systems', 'sizes']);

  // visitors per day, all pages together
  const perDay = new Map();
  for (const h of pages) for (const s of h.stats || []) perDay.set(s.day, (perDay.get(s.day) || 0) + (s.daily || 0));

  return {
    days,
    start: span.first,
    end: span.last,
    tz: span.tz,
    updated: new Date().toISOString(),
    site: env.site,
    visitors: pages.reduce((n, h) => n + h.count, 0),
    daily: daysFrom(span.first, span.last).map((d) => ({ day: d, n: perDay.get(d) || 0 })),
    pages: pages.map(pathOf),
    events: hits.filter((h) => h.event).map(pathOf),
    ...b,
  };
}

// hourly visitors on one day, from /stats/hits rows fetched with daily=false
function hourly(rows, d) {
  const hours = Array(24).fill(0);
  for (const h of rows) for (const s of h.stats || []) if (s.day === d) (s.hourly || []).forEach((n, i) => i < 24 && (hours[i] += n || 0));
  return hours;
}

// one day: visitors by hour, where they came from, and everything they did
async function dayDetail(d) {
  const span = await spanOf({ day: d });
  const hits = await allHits(span, { daily: false });
  const pages = hits.filter((h) => !h.event);
  return {
    day: d,
    tz: span.tz,
    visitors: pages.reduce((n, h) => n + h.count, 0),
    hourly: hourly(pages, d),
    pages: pages.map(pathOf),
    events: hits.filter((h) => h.event).map(pathOf),
    ...(await breakdowns(span, pages.map((h) => h.path_id))),
  };
}

// some paths or events, over the range or on one day: who, from where, on what
async function pathDetail(ids, when) {
  const span = await spanOf(when);
  const r = await gc('/stats/hits', { start: span.start, end: span.end, include_paths: ids.join(','), daily: !when.day, limit: 100 });
  const perDay = new Map();
  for (const h of r.hits) for (const s of h.stats || []) perDay.set(s.day, (perDay.get(s.day) || 0) + (s.daily || 0));
  return {
    tz: span.tz,
    visitors: r.hits.reduce((n, h) => n + h.count, 0),
    paths: r.hits.map(pathOf),
    ...(when.day ? { hourly: hourly(r.hits, when.day) } : { daily: daysFrom(span.first, span.last).map((d) => ({ day: d, n: perDay.get(d) || 0 })) }),
    ...(await breakdowns(span, ids)),
  };
}

// a country's states or regions, for these paths (GoatCounter has them for some countries only)
async function regionDetail(ids, country, when) {
  const span = await spanOf(when);
  const r = await gc(`/stats/locations/${country}`, { start: span.start, end: span.end, include_paths: ids.join(','), limit: 50 });
  return { regions: (r.stats || []).map((x) => ({ name: x.name || '', count: x.count })) };
}

// answers kept five minutes; one fetch per question at a time, however many tabs ask
const cache = new Map(); // key → { at, data, pending }
const FRESH = 5 * 60e3;
function cached(key, make, fresh) {
  const hit = cache.get(key);
  if (hit?.data && !fresh && Date.now() - hit.at < FRESH) return hit.data;
  if (hit?.pending) return hit.pending;
  const pending = make()
    .then((data) => {
      cache.delete(key); // re-added at the end: the oldest go first below
      cache.set(key, { at: Date.now(), data });
      for (const [k, v] of cache) {
        if (cache.size <= 300) break;
        if (!v.pending) cache.delete(k);
      }
      return data;
    })
    .catch((err) => {
      if (hit?.data) cache.set(key, { at: hit.at, data: hit.data });
      else cache.delete(key);
      throw err;
    });
  cache.set(key, { ...hit, pending });
  return pending;
}
const stats = (days, fresh) => cached(`range:${days}`, () => collect(days), fresh);

// ── app opens, for everyone ────────────────────────────────────────────────
// The home menu's coin counter quietly shows how many visitors have opened the
// selected app. Public, so it's one small answer kept half an hour: however
// many people load the page, GoatCounter sees a few calls an hour at most.
const OPENS_FROM = '2026-11-27'; // the first day apps were counted
const OPENS_FRESH = 30 * 60e3;
const opensCache = { at: 0, data: null, pending: null };
async function countOpens() {
  const tz = await siteZone();
  const span = { start: iso(midnight(tz, OPENS_FROM)), end: iso(midnight(tz, addDays(dayIn(tz), 1)) - 1000) };
  const opens = {};
  for (const h of await allHits(span, { daily: true })) {
    const m = h.event && /^\/?app\/([a-z0-9-]+)$/.exec(h.path);
    if (m) opens[m[1]] = (opens[m[1]] || 0) + h.count;
  }
  return { updated: new Date().toISOString(), opens };
}
function appOpens() {
  if (opensCache.data && Date.now() - opensCache.at < OPENS_FRESH) return opensCache.data;
  opensCache.pending ||= countOpens()
    .then((data) => Object.assign(opensCache, { at: Date.now(), data }).data)
    .catch((err) => {
      if (!opensCache.data) throw err;
      opensCache.at = Date.now() - OPENS_FRESH + 5 * 60e3; // keep the old numbers, try again in five minutes
      console.error('opens:', err.message || err);
      return opensCache.data;
    })
    .finally(() => (opensCache.pending = null));
  return opensCache.pending;
}

// ── visitor journeys ───────────────────────────────────────────────────────
// The stats API has only totals. GoatCounter's export has every hit, with an
// anonymous session id that ties one visit's page view and events together,
// so a visit can be followed step by step. An export can be started only
// once an hour, so the server keeps the hits in memory and each hour asks
// for the ones after the last it has. A restart (a deploy) starts over, and
// waits for GoatCounter's next free hour if the last export was recent.
const HOUR = 3600e3;
const KEEP_DAYS = 120;
const GAP = 30 * 60e3; // a pause this long within one session starts a new visit
const J = {
  hits: [], // { t, p, s, l, r, b, o, z }, oldest first
  paths: [], // { path, title, event }
  pathAt: new Map(), // path → index in paths
  lastHitId: 0,
  visits: [],
  updated: 0, // when the last export was merged
  next: 0, // when the next export will be tried
  running: false,
  waiting: false, // on GoatCounter's hourly limit
  error: '',
  timer: null,
};

// RFC 4180: quoted fields may hold commas, quotes ("") and newlines
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

// Go's "59m52.38s" → ms
const goDuration = (s) => {
  let ms = 0;
  for (const [, n, u] of String(s).matchAll(/([\d.]+)(h|ms|m|s)/g)) ms += Number(n) * { h: HOUR, m: 60e3, s: 1e3, ms: 1 }[u];
  return ms;
};

function pathIndex(path, title, event) {
  let i = J.pathAt.get(path);
  if (i === undefined) {
    i = J.paths.length;
    J.paths.push({ path, title, event });
    J.pathAt.set(path, i);
  } else if (title) J.paths[i].title = title; // the newest title wins
  return i;
}

function addHits(rows) {
  // the header's first cell carries the format version: "2Path" (the docs
  // say "2,Path"; take either, and split cells too)
  const head = (rows[0] || []).map((h) => h.trim().toLowerCase().replace(/[^a-z0-9,]/g, ''));
  if (/^\d+$/.test(head[0]) && head[1] === 'path') head.shift();
  const version = /^(\d+),?path$/.exec(head[0]);
  if (version) head[0] = 'path';
  if (version && version[1] !== '2') throw new Error(`export: format version ${version[1]}, expected 2`);
  const col = (name) => head.indexOf(name);
  const c = {
    path: col('path'),
    title: col('title'),
    event: col('event'),
    browser: col('browser'),
    system: col('system'),
    session: col('session'),
    bot: col('bot'),
    ref: col('referrer'),
    scheme: col('referrerscheme'),
    size: col('screensize'),
    loc: col('location'),
    date: col('date'),
  };
  if (c.path < 0 || c.date < 0 || c.session < 0) throw new Error(`export: unexpected columns (${head.join(', ')})`);
  const keepFrom = Date.now() - KEEP_DAYS * 864e5;
  let added = 0;
  for (const r of rows.slice(1)) {
    if (r.length < head.length) continue;
    const bot = r[c.bot];
    if (bot && bot !== '0') continue;
    const t = Date.parse(r[c.date]);
    if (!(t >= keepFrom)) continue;
    const event = /^(true|1)$/i.test(r[c.event]);
    J.hits.push({
      t,
      p: pathIndex(r[c.path], r[c.title], event),
      s: r[c.session],
      l: r[c.loc] || '',
      r: r[c.ref] || '',
      rs: r[c.scheme] || '', // h: a URL, c: a campaign, g: a name like "Email", o: an app
      b: r[c.browser] || '',
      o: r[c.system] || '',
      z: r[c.size] || '',
    });
    added++;
  }
  J.hits.sort((a, b) => a.t - b.t);
  const first = J.hits.findIndex((h) => h.t >= keepFrom);
  if (first > 0) J.hits.splice(0, first);
  return added;
}

// hits → visits: one session's hits in time order, split at long pauses
function buildVisits() {
  const by = new Map();
  for (const h of J.hits) {
    const k = h.s || `solo:${h.t}:${h.p}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(h);
  }
  const visits = [];
  const close = (hits) => {
    if (!hits.length) return;
    const first = hits[0];
    const page = hits.find((h) => !J.paths[h.p].event) || first;
    const src = (k) => page[k] || hits.find((h) => h[k])?.[k] || '';
    visits.push({
      t: first.t,
      d: hits[hits.length - 1].t - first.t,
      l: src('l'),
      ...(() => {
        const from = page.r && !J.paths[page.p].event ? page : hits.find((h) => h.r && !J.paths[h.p].event);
        return { r: from?.r || '', rs: from?.rs || '' };
      })(),
      b: src('b'),
      o: src('o'),
      z: src('z'),
      steps: hits.map((h) => [Math.round((h.t - first.t) / 1000), h.p]),
    });
  };
  for (const hits of by.values()) {
    let cur = [];
    for (const h of hits) {
      if (cur.length && h.t - cur[cur.length - 1].t > GAP) {
        close(cur);
        cur = [];
      }
      cur.push(h);
    }
    close(cur);
  }
  J.visits = visits.sort((a, b) => b.t - a.t);
}

async function exportOnce() {
  const started = await gcCall('/export', { method: 'POST', body: { format: 'csv', ...(J.lastHitId && { start_from_hit_id: J.lastHitId }) }, retry: false });
  console.log(`journeys: export ${started.id} started${J.lastHitId ? ` after hit ${J.lastHitId}` : ''}`);
  let info = started;
  for (let i = 0; i < 120 && !info.finished_at; i++) {
    await pause(5000);
    info = await gc(`/export/${started.id}`);
  }
  if (!info.finished_at) throw new Error('export: still not finished after ten minutes');
  if (info.error) throw new Error(`export: ${info.error}`);
  let added = 0;
  if (info.num_rows > 0) {
    let got;
    for (let i = 0; i < 12; i++) {
      got = await gcCall(`/export/${started.id}/download`, { raw: true });
      if (got.status !== 202) break;
      await pause(5000);
    }
    const buf = got.buf[0] === 0x1f && got.buf[1] === 0x8b ? zlib.gunzipSync(got.buf) : got.buf;
    added = addHits(parseCSV(buf.toString('utf8')));
  }
  if (info.last_hit_id > J.lastHitId) J.lastHitId = info.last_hit_id;
  return added;
}

async function exportLoop() {
  if (J.running) return;
  J.running = true;
  try {
    const added = await exportOnce();
    buildVisits();
    J.updated = Date.now();
    J.error = '';
    J.waiting = false;
    J.next = Date.now() + HOUR + 60e3;
    console.log(`journeys: ${added} new hits, ${J.hits.length} kept, ${J.visits.length} visits`);
  } catch (err) {
    const msg = String(err.message || err);
    const wait = /rate limit/i.test(msg) ? goDuration(msg.split(/try again in/i)[1] || '') : 0;
    J.waiting = wait > 0;
    J.error = J.waiting ? '' : msg;
    J.next = Date.now() + (J.waiting ? wait + 30e3 : 10 * 60e3);
    console.error(`journeys: ${msg}`);
  } finally {
    J.running = false;
    clearTimeout(J.timer);
    J.timer = setTimeout(exportLoop, Math.max(5e3, J.next - Date.now()));
    J.timer.unref?.();
  }
}
// JOURNEYS_CSV=<file>: for trying the page locally, read a saved export
// instead of using up GoatCounter's one export an hour
if (process.env.JOURNEYS_CSV) {
  fs.readFile(process.env.JOURNEYS_CSV, 'utf8').then((text) => {
    addHits(parseCSV(text));
    buildVisits();
    J.updated = Date.now();
    console.log(`journeys: ${J.visits.length} visits from ${process.env.JOURNEYS_CSV}`);
  });
} else if (statsReady) setTimeout(exportLoop, 3000).unref?.();

// the visits that began in the range, newest first, in a compact form
async function journeys(days) {
  const span = await spanOf({ days });
  const from = Date.parse(span.start);
  const visits = J.visits.filter((v) => v.t >= from);
  const used = new Set(visits.flatMap((v) => v.steps.map((s) => s[1])));
  return {
    days,
    tz: span.tz,
    start: span.first,
    end: span.last,
    updated: J.updated ? new Date(J.updated).toISOString() : null,
    next: J.next ? new Date(J.next).toISOString() : null,
    running: J.running,
    waiting: J.waiting,
    error: J.error,
    paths: J.paths.map((p, i) => (used.has(i) ? p : null)),
    visits,
  };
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
// JSON, gzipped when it's big and the browser takes it (journeys can be large)
function sendJSON(req, res, status, data) {
  const raw = Buffer.from(JSON.stringify(data));
  if (raw.length > 2048 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
    const body = zlib.gzipSync(raw, { level: 6 });
    return send(res, status, body, { ...PRIVATE, 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Content-Length': body.length });
  }
  return send(res, status, raw, { ...PRIVATE, 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': raw.length });
}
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

  if (route === '/stats/journeys' && req.method === 'GET') {
    if (!signedIn(req)) {
      const body = JSON.stringify({ error: 'signed-out' });
      return send(res, 401, body, json(body));
    }
    const days = Number(url.searchParams.get('days'));
    try {
      return sendJSON(req, res, 200, await journeys(RANGES.has(days) ? days : 30));
    } catch (err) {
      console.error(err);
      return sendJSON(req, res, 502, { error: 'goatcounter', message: String(err.message || err) });
    }
  }

  // details for one day, some events, or a country's regions, on demand:
  //   ?day=2026-12-02                    that day
  //   ?ids=1,2&days=30 (or &day=…)       those paths or events
  //   ?ids=1,2&country=US&days=30        that country's regions, for those
  if (route === '/stats/detail' && req.method === 'GET') {
    if (!signedIn(req)) {
      const body = JSON.stringify({ error: 'signed-out' });
      return send(res, 401, body, json(body));
    }
    const q = url.searchParams;
    const d = q.get('day') || '';
    const okDay = /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
    const days = RANGES.has(Number(q.get('days'))) ? Number(q.get('days')) : 30;
    const when = okDay ? { day: d } : { days };
    const ids = [...new Set((q.get('ids') || '').split(','))].filter((x) => /^\d{1,15}$/.test(x)).slice(0, 60);
    const country = q.get('country') || '';
    let key, make;
    if (country && /^[A-Z]{2}$/.test(country) && ids.length) [key, make] = [`region:${country}:${ids}:${d || days}`, () => regionDetail(ids, country, when)];
    else if (!country && ids.length) [key, make] = [`paths:${ids}:${d || days}`, () => pathDetail(ids, when)];
    else if (!country && okDay) [key, make] = [`day:${d}`, () => dayDetail(d)];
    else {
      const body = JSON.stringify({ error: 'bad-request' });
      return send(res, 400, body, json(body));
    }
    try {
      const body = JSON.stringify(await cached(key, make, q.has('fresh')));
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
    if (url.pathname === '/api/opens' && req.method === 'GET') {
      if (!statsReady) return send(res, 404, 'Not found');
      try {
        const body = JSON.stringify(await appOpens());
        return send(res, 200, body, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=600', 'Content-Length': Buffer.byteLength(body) });
      } catch (err) {
        console.error(err);
        return send(res, 503, '{}', { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      }
    }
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
