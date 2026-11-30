/**
 * request-tape.js, A REAL PLACE'S REQUESTS RECORDED AND REPLAYED (the driven mode only, electron/dev-harness.js;
 * an installed application never comes here). Every request of an import goes through real-place.js's `request`:
 *   - RECORD: a real import writes each answer into a folder (one file per answer, gzipped, and `index.json`);
 *   - REPLAY: the import reads that folder and never touches the network; a request the folder does not hold
 *     answers « network » and is listed in `missing`, which the test that replays the place checks.
 *
 * A request is known by its method, address and body. The Overpass mirrors are one address (`aliases`): whichever
 * answered when recording, the first one asked finds the answer when replaying. The map tiles of the window are
 * not the import's (`ignore`): never recorded, answered « network » when replaying, never listed as missing.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

/** 'record:<folder>' or 'replay:<folder>' → { mode, dir }; null when empty; thrown when it does not parse. PURE. */
function tapeOptions(value){
  if (typeof value !== 'string' || !value.trim()) return null;
  const m = /^(record|replay):(.+)$/.exec(value.trim());
  if (!m) throw new Error(`STORYBOARD_TAPE: "${value}" is not record:<folder> or replay:<folder>`);
  return { mode: m[1], dir: m[2] };
}

/** The address a request is known by: an alias's address replaced by its name. PURE. */
function tapeAddress(url, aliases = {}){
  for (const [name, urls] of Object.entries(aliases)) if (urls.includes(url)) return `${name}:`;
  return url;
}

/** The key of a request (40 hex characters). PURE. */
function tapeKey({ method = 'GET', url, body = null }, aliases = {}){
  return crypto.createHash('sha1').update(`${method} ${tapeAddress(url, aliases)}\n${body || ''}`).digest('hex');
}

/**
 * A tape over `dir`. `read(req)`: the recorded result, `null` for an ignored request, `undefined` (and listed in
 * `missing`) for one the folder does not hold. `write(req, result)`: records a result of `request`
 * ({ json, size } | { bytes } | { error, status }); a cancelled request is not one, and an error never replaces
 * an answer (the Overpass mirrors share a key).
 */
function createTape({ mode, dir, aliases = {}, ignore = null }){
  const indexFile = path.join(dir, 'index.json');
  let index = {};
  if (fs.existsSync(indexFile)) index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  else if (mode === 'replay') throw new Error(`request tape: no index.json in ${dir}`);
  const missing = [];
  const ignored = (req) => !!(ignore && ignore.test(req.url));

  function read(req){
    if (ignored(req)) return null;
    const e = index[tapeKey(req, aliases)];
    if (!e) { missing.push(`${req.method || 'GET'} ${req.url}`); return undefined; }
    if (e.kind === 'error') return { error: e.error, ...(e.status ? { status: e.status } : {}) };
    const data = zlib.gunzipSync(fs.readFileSync(path.join(dir, e.file)));
    if (e.kind === 'json') return { json: JSON.parse(data.toString('utf8')), size: data.length };
    return { bytes: new Uint8Array(data.buffer, data.byteOffset, data.length) };
  }

  function write(req, result){
    if (ignored(req) || !result || result.error === 'cancelled') return;
    const key = tapeKey(req, aliases);
    const entry = { method: req.method || 'GET', url: tapeAddress(req.url, aliases) };
    if (result.error) {
      if (index[key] && index[key].kind !== 'error') return;
      Object.assign(entry, { kind: 'error', error: result.error, ...(result.status ? { status: result.status } : {}) });
    } else {
      const json = result.json !== undefined;
      const data = json ? Buffer.from(JSON.stringify(result.json), 'utf8') : Buffer.from(result.bytes);
      entry.kind = json ? 'json' : 'bytes';
      entry.file = `${key}.${json ? 'json' : 'bin'}.gz`;
      entry.size = data.length;
      fs.mkdirSync(dir, { recursive: true });
      // No timestamp in the gzip header: the same answer gives the same file.
      fs.writeFileSync(path.join(dir, entry.file), zlib.gzipSync(data, { level: 9 }));
    }
    index[key] = entry;
    fs.mkdirSync(dir, { recursive: true });
    const sorted = Object.fromEntries(Object.keys(index).sort().map(k => [k, index[k]]));
    fs.writeFileSync(indexFile, JSON.stringify(sorted, null, 1) + '\n');
  }

  return { mode, dir, read, write, missing, entries: () => ({ ...index }) };
}

module.exports = { tapeOptions, tapeAddress, tapeKey, createTape };
