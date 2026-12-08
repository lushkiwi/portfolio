// The game players' shelves: the games someone has added, their in-game saves
// and their save states, all in this browser's IndexedDB, one database per
// player (the GBA Player's is `gba-player`). Nothing here ever leaves the
// device; clearing the site's data clears the shelf.
//
//   games   { id, name, file, size, added, played }  plus `rom`, a Blob
//   saves   { id, data: Blob, at }                    the game's own save
//   states  { id, data: Blob, thumb: Blob, at }       one save state per game
// Every store is keyed by the game's id: the SHA-256 of the ROM, so adding the
// same game twice finds the one already on the shelf.

const STORES = ['games', 'saves', 'states'];

// openShelf('gba-player', { extensions: ['.gba'], maxRom }) → the shelf's API.
// Two options are for games too big to read into memory (the 3DS's run to
// gigabytes): `large` keys a game by samples of it instead of all of it, and
// keeps the file itself rather than a copy read into memory; `check(file)`
// gives a reason a file can't be played, or ''.
export function openShelf(dbName, { extensions, maxRom, large = false, check }) {
  let dbPromise = null;
  function db() {
    dbPromise ??= new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('no-idb'));
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        for (const name of STORES) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('blocked'));
    });
    dbPromise.catch(() => (dbPromise = null));
    return dbPromise;
  }

  async function store(name, mode = 'readonly') {
    return (await db()).transaction(name, mode).objectStore(name);
  }
  const get = async (name, id) => done((await store(name)).get(id));
  const put = async (name, value) => done((await store(name, 'readwrite')).put(value));
  const del = async (name, id) => done((await store(name, 'readwrite')).delete(id));

  return {
    extensions,

    // the shelf, most recently played first, without the ROMs themselves
    async listGames() {
      const all = await done((await store('games')).getAll());
      return all.map(({ rom, ...meta }) => meta).sort((a, b) => (b.played || b.added) - (a.played || a.added));
    },

    async loadRom(id) {
      return (await get('games', id))?.rom || null;
    },

    // addGame(file) → the game's metadata. Throws Error('type') or
    // Error('size'), or an error with a `reason` from check().
    async addGame(file) {
      const reason = check?.(file);
      if (reason) throw Object.assign(new Error('check'), { reason });
      const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      if (!extensions.includes(ext)) throw new Error('type');
      if (file.size < 192 || file.size > maxRom) throw new Error('size');
      const bytes = large ? null : await file.arrayBuffer();
      const id = large ? await sampleHash(file) : await hash(bytes, file);
      const existing = await get('games', id);
      if (existing) {
        const { rom, ...meta } = existing;
        return meta;
      }
      const meta = { id, name: prettyName(file.name), file: file.name, size: file.size, added: Date.now(), played: 0 };
      // a Blob of its own, so the stored game doesn't hang on to the File
      // handle; a large one is handed over as it is, and the browser copies
      // it into its storage without it passing through memory
      await put('games', { ...meta, rom: large ? file : new Blob([bytes]) });
      persist();
      return meta;
    },

    async touchGame(id) {
      const game = await get('games', id);
      if (game) await put('games', { ...game, played: Date.now() });
    },

    async removeGame(id) {
      await Promise.all(STORES.map((name) => del(name, id)));
    },

    getSave: (id) => get('saves', id),
    putSave: (id, data) => put('saves', { id, data, at: Date.now() }),
    getState: (id) => get('states', id),
    putState: (id, data, thumb) => put('states', { id, data, thumb, at: Date.now() }),
  };
}

// ── helpers ──────────────────────────────────────────────────────────────────
const done = (req) =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

async function hash(bytes, file) {
  try {
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    // no SubtleCrypto (an insecure origin): name and size will do
    return `${file.name}:${file.size}`;
  }
}

// A big file's key: SHA-256 over its size and nine 128 KB samples spread
// through it, so adding it reads about a megabyte, not gigabytes.
async function sampleHash(file) {
  const n = Math.min(file.size, 128 * 1024);
  const at = file.size <= n ? [0] : Array.from({ length: 9 }, (_, i) => Math.floor(((file.size - n) * i) / 8));
  const parts = await Promise.all(at.map((a) => file.slice(a, a + n).arrayBuffer()));
  const bytes = new Uint8Array(8 + parts.reduce((t, p) => t + p.byteLength, 0));
  new DataView(bytes.buffer).setBigUint64(0, BigInt(file.size), true);
  let o = 8;
  for (const p of parts) {
    bytes.set(new Uint8Array(p), o);
    o += p.byteLength;
  }
  return hash(bytes.buffer, file);
}

// "Some_Game (USA) [!].gba" → "Some Game"
function prettyName(fileName) {
  const base = fileName.replace(/\.[^.]+$/, '');
  const name = base
    .replace(/[_]+/g, ' ')
    .replace(/\s*[[(][^\])]*[\])]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return name || base;
}

// Ask the browser not to clear the shelf when space runs low. It may say no,
// and that's fine: it's a request, not a requirement.
let asked = false;
function persist() {
  if (asked) return;
  asked = true;
  navigator.storage?.persist?.().catch(() => {});
}
