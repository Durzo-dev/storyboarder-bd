// Covers electron/bibliotheque/request-tape.js (a real place's requests recorded and replayed, the driven mode
// only), its wiring into real-place.js's `request`, and the recorded places of tests/fixtures/places/ (size,
// licences). Excludes the replay itself in the application (tests/app/place.test.mjs, `npm run test:app`).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { PLACES, placeDir } from './fixtures/places/places.mjs';

const require = createRequire(import.meta.url);
const { tapeOptions, tapeKey, tapeAddress, createTape } = require('../electron/bibliotheque/request-tape.js');
const { harnessOptions } = require('../electron/dev-harness.js');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

const ALIASES = { overpass: ['https://a.example/api', 'https://b.example/api'] };
const fresh = () => mkdtempSync(join(tmpdir(), 'tape-test-'));

test('tapeOptions: record and replay parsed, nothing for nothing, anything else refused', () => {
  assert.deepEqual(tapeOptions('record:/tmp/x'), { mode: 'record', dir: '/tmp/x' });
  assert.deepEqual(tapeOptions('replay:C:\\places\\a'), { mode: 'replay', dir: 'C:\\places\\a' });
  assert.equal(tapeOptions(''), null);
  assert.equal(tapeOptions(undefined), null);
  assert.throws(() => tapeOptions('/tmp/x'), /record:<folder> or replay:<folder>/);
  assert.throws(() => tapeOptions('play:/tmp/x'), /STORYBOARD_TAPE/);
});

test('harnessOptions: the tape is read in development and ignored by an installed application', () => {
  assert.deepEqual(harnessOptions({ packaged: false, env: { STORYBOARD_TAPE: 'replay:/t' } }),
    { userData: null, hidden: false, size: null, tape: { mode: 'replay', dir: '/t' } });
  assert.equal(harnessOptions({ packaged: true, env: { STORYBOARD_TAPE: 'replay:/t' } }), null);
});

test('tapeKey: method, address and body tell requests apart; the mirrors of an alias are one address', () => {
  const a = tapeKey({ url: 'https://x.example/a' });
  assert.match(a, /^[0-9a-f]{40}$/);
  assert.notEqual(a, tapeKey({ url: 'https://x.example/b' }));
  assert.notEqual(a, tapeKey({ url: 'https://x.example/a', method: 'POST' }));
  assert.notEqual(tapeKey({ url: 'https://x.example/a', method: 'POST', body: '1' }), tapeKey({ url: 'https://x.example/a', method: 'POST', body: '2' }));
  assert.equal(tapeKey({ url: ALIASES.overpass[0], method: 'POST', body: 'q' }, ALIASES), tapeKey({ url: ALIASES.overpass[1], method: 'POST', body: 'q' }, ALIASES));
  assert.notEqual(tapeKey({ url: ALIASES.overpass[0] }), tapeKey({ url: ALIASES.overpass[1] }));
  assert.equal(tapeAddress(ALIASES.overpass[1], ALIASES), 'overpass:');
});

test('a recorded answer is replayed as it came: JSON, bytes, an error', () => {
  const dir = fresh();
  try {
    const rec = createTape({ mode: 'record', dir, aliases: ALIASES });
    rec.write({ url: 'https://x.example/j' }, { json: { a: [1, 'é'] }, size: 99 });
    rec.write({ url: 'https://x.example/b' }, { bytes: new Uint8Array([0, 255, 7, 128]) });
    rec.write({ url: 'https://x.example/e' }, { error: 'response', status: 400 });
    const play = createTape({ mode: 'replay', dir, aliases: ALIASES });
    assert.deepEqual(play.read({ url: 'https://x.example/j' }).json, { a: [1, 'é'] });
    assert.deepEqual([...play.read({ url: 'https://x.example/b' }).bytes], [0, 255, 7, 128]);
    assert.deepEqual(play.read({ url: 'https://x.example/e' }), { error: 'response', status: 400 });
    assert.deepEqual(play.missing, []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a request the folder does not hold is listed as missing; an ignored one never is, and is never recorded', () => {
  const dir = fresh();
  try {
    const ignore = /^https:\/\/tiles\.example\//;
    const rec = createTape({ mode: 'record', dir, ignore });
    rec.write({ url: 'https://x.example/j' }, { json: 1 });
    rec.write({ url: 'https://tiles.example/1.png' }, { bytes: new Uint8Array([1]) });
    assert.equal(Object.keys(rec.entries()).length, 1);
    const play = createTape({ mode: 'replay', dir, ignore });
    assert.equal(play.read({ url: 'https://x.example/other' }), undefined);
    assert.equal(play.read({ url: 'https://tiles.example/1.png' }), null);
    assert.deepEqual(play.missing, ['GET https://x.example/other']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a cancelled request is not recorded, and an error never replaces an answer (the mirrors share a key)', () => {
  const dir = fresh();
  try {
    const rec = createTape({ mode: 'record', dir, aliases: ALIASES });
    rec.write({ url: ALIASES.overpass[0], method: 'POST', body: 'q' }, { error: 'cancelled' });
    assert.equal(Object.keys(rec.entries()).length, 0);
    rec.write({ url: ALIASES.overpass[0], method: 'POST', body: 'q' }, { error: 'timeout' });
    rec.write({ url: ALIASES.overpass[1], method: 'POST', body: 'q' }, { json: { elements: [] } });
    rec.write({ url: ALIASES.overpass[0], method: 'POST', body: 'q' }, { error: 'network' });
    const play = createTape({ mode: 'replay', dir, aliases: ALIASES });
    assert.deepEqual(play.read({ url: ALIASES.overpass[0], method: 'POST', body: 'q' }).json, { elements: [] });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('replaying a folder with no recording is refused at once', () => {
  const dir = fresh();
  try { assert.throws(() => createTape({ mode: 'replay', dir }), /no index\.json/); }
  finally { rmSync(dir, { recursive: true, force: true }); }
});

test('real-place.js: every request goes through the tape, and a replay never reaches the network', () => {
  const src = read('electron/bibliotheque/real-place.js');
  // One caller of net.fetch, and only `request` calls it.
  assert.equal(src.match(/net\.fetch\(/g).length, 1);
  assert.equal(src.match(/fetchOnce\(/g).length, 3, 'its definition and the two calls of `request`');
  const body = src.slice(src.indexOf('async function request('), src.indexOf('async function fetchOnce('));
  const replay = body.indexOf("_tape.mode === 'replay'"), network = body.lastIndexOf('fetchOnce(');
  assert.ok(replay > 0 && body.slice(replay, network).includes("return { error: 'network' }"), 'a replay answers before the network is asked');
  assert.match(read('electron/main.js'), /if \(harness && harness\.tape\) globalThis\.__drivenTape = realPlace\.useTape\(harness\.tape\);/);
});

test('each recorded place: an index that matches its files, under 2 MB, every host credited', () => {
  const licences = read('tests/fixtures/places/LICENSES.md');
  for (const id of Object.keys(PLACES)) {
    const dir = join(ROOT, placeDir(id));
    assert.ok(existsSync(join(dir, 'index.json')), `${id}: recorded (node tools/record-place.mjs ${id})`);
    const index = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
    const files = readdirSync(dir).filter(f => f !== 'index.json').sort();
    assert.deepEqual(Object.values(index).filter(e => e.file).map(e => e.file).sort(), files, `${id}: files and index`);
    // Real values: Eguisheim 316 KB, the Comédie 269 KB. The ceiling agreed for a public repository: 2 MB a place.
    const bytes = readdirSync(dir).reduce((n, f) => n + statSync(join(dir, f)).size, 0);
    assert.ok(bytes < 2 * 1024 * 1024, `${id}: ${bytes} bytes`);
    for (const e of Object.values(index)) {
      const host = /^\w+:$/.test(e.url) ? e.url.slice(0, -1) : new URL(e.url).host;
      assert.ok(licences.includes(`| \`${host}\` |`), `${id}: ${host} has no line in tests/fixtures/places/LICENSES.md`);
      assert.doesNotMatch(e.url, /panoramax|sketchfab|ORTHOIMAGERY/i, `${id}: no photo nor store model in a recording`);
    }
  }
});
