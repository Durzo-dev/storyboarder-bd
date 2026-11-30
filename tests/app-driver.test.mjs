// Covers the pure parts of the driven mode: electron/dev-harness.js (what the environment variables
// change), tools/app-driver.mjs (Electron switches, the driven settings, the command line) and
// tools/png-diff.mjs (decoding, encoding and comparing screenshots).
// Excludes starting the application itself: that is tests/app/ (`npm run test:app`), which needs Electron.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import { electronSwitches, drivenSettings, parseArgs } from '../tools/app-driver.mjs';
import { decodePng, encodePng, diffImages } from '../tools/png-diff.mjs';

const require = createRequire(import.meta.url);
const { harnessOptions } = require('../electron/dev-harness.js');

test('harnessOptions: off when packaged, whatever the environment', () => {
  const env = { STORYBOARD_USER_DATA: '/tmp/x', STORYBOARD_HIDDEN: '1', STORYBOARD_SIZE: '1280x860' };
  assert.equal(harnessOptions({ packaged: true, env }), null);
});

test('harnessOptions: off with no variable', () => {
  assert.equal(harnessOptions({ packaged: false, env: {} }), null);
  assert.equal(harnessOptions({ packaged: false, env: { STORYBOARD_HIDDEN: '0', STORYBOARD_USER_DATA: '  ' } }), null);
});

test('harnessOptions: each variable read', () => {
  assert.deepEqual(
    harnessOptions({ packaged: false, env: { STORYBOARD_USER_DATA: ' /tmp/d ', STORYBOARD_HIDDEN: '1', STORYBOARD_SIZE: '1600x1000' } }),
    { userData: '/tmp/d', hidden: true, size: { width: 1600, height: 1000 }, tape: null });
  assert.deepEqual(harnessOptions({ packaged: false, env: { STORYBOARD_HIDDEN: '1' } }), { userData: null, hidden: true, size: null, tape: null });
});

test('harnessOptions: a size that does not parse, or below the minimum, is refused', () => {
  assert.throws(() => harnessOptions({ packaged: false, env: { STORYBOARD_SIZE: '1280*860' } }), /WIDTHxHEIGHT/);
  assert.throws(() => harnessOptions({ packaged: false, env: { STORYBOARD_SIZE: '800x860' } }), /minimum/);
  assert.throws(() => harnessOptions({ packaged: false, env: { STORYBOARD_SIZE: '1280x500' } }), /minimum/);
});

test('main.js applies the driven mode before the data folder is first read, and never shows a hidden window', async () => {
  const { readFileSync } = await import('node:fs');
  const main = readFileSync(new URL('../electron/main.js', import.meta.url), 'utf-8');
  const setPath = main.indexOf("app.setPath('userData', harness.userData)");
  assert.ok(setPath > 0, 'userData redirected');
  assert.ok(setPath < main.indexOf("app.getPath('userData')"), 'before the first getPath(userData)');
  assert.match(main, /show: !\(harness && harness\.hidden\)/);
  // maximize() shows a window on Windows: never on a hidden or sized one.
  assert.match(main, /win\.maximize\(\)/);
  // Windows shrinks a window larger than the screen at creation: the size is set again afterwards.
  assert.match(main, /if \(harness && harness\.size\) win\.setContentSize\(harness\.size\.width, harness\.size\.height\);/);
  assert.match(main, /useContentSize: !!\(harness && harness\.size\)/);
  assert.match(main, /enregistre\.maximized === true && !\(harness && \(harness\.hidden \|\| harness\.size\)\)\) win\.maximize\(\)/);
});

test('electronSwitches: software WebGL on Linux or when asked, never elsewhere by default', () => {
  assert.ok(electronSwitches({ platform: 'linux' }).includes('--use-angle=swiftshader'));
  assert.ok(!electronSwitches({ platform: 'win32' }).includes('--use-angle=swiftshader'));
  assert.ok(electronSwitches({ platform: 'win32', software: true }).includes('--use-angle=swiftshader'));
  assert.ok(electronSwitches({ platform: 'win32' }).includes('--renderer-process-limit=2'));
});

test('drivenSettings: own Projects folder, AI connection on, Project opened only when given', () => {
  assert.deepEqual(drivenSettings({ projectsDir: '/p' }), { projectsDir: '/p', lang: 'en', mcpEnabled: true });
  assert.deepEqual(drivenSettings({ projectsDir: '/p', lastFilePath: '/p/a.json', lang: 'fr', extra: { theme: 'dark' } }),
    { projectsDir: '/p', lang: 'fr', mcpEnabled: true, lastFilePath: '/p/a.json', theme: 'dark' });
});

test('parseArgs: flags and valued options', () => {
  assert.deepEqual(parseArgs(['shot', 'a.png', '--software', '--size', '1600x1000', '--strict']),
    { positional: ['shot', 'a.png'], options: { software: true, size: '1600x1000', strict: true } });
});

/** A small image: `w`×`h`, every pixel `rgba`, optionally one pixel changed. */
function image(w, h, rgba, changed = null) {
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(rgba, i * 4);
  if (changed) data.set(changed.rgba, (changed.y * w + changed.x) * 4);
  return { width: w, height: h, data };
}

test('PNG: encode then decode gives the same pixels', () => {
  const img = image(5, 3, [10, 20, 30, 255], { x: 4, y: 2, rgba: [200, 100, 50, 128] });
  assert.deepEqual(decodePng(encodePng(img)), img);
});

test('PNG: every line filter is undone (RGB, filters 0 to 4, on lines that differ)', () => {
  // The encoder below follows the PNG specification, filter by filter, on pseudo-random lines: the left,
  // upper and upper-left neighbours all differ, so a predictor mixed up (Paeth answering « up » instead of
  // « left ») shows.
  const w = 7, h = 10, bpp = 3, stride = w * bpp;
  let seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 256;
  const pixels = Array.from({ length: h }, () => Array.from({ length: stride }, rnd));
  const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
  const raw = [];
  for (let y = 0; y < h; y++) {
    const f = y % 5;
    raw.push(f);
    for (let x = 0; x < stride; x++) {
      const v = pixels[y][x], a = x >= bpp ? pixels[y][x - bpp] : 0, b = y ? pixels[y - 1][x] : 0, c = y && x >= bpp ? pixels[y - 1][x - bpp] : 0;
      const pred = [0, a, b, (a + b) >> 1, paeth(a, b, c)][f];
      raw.push((v - pred + 256) & 0xff);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const chunk = (type, body) => { const head = Buffer.alloc(8); head.writeUInt32BE(body.length); head.write(type, 4, 'latin1'); return Buffer.concat([head, body, Buffer.alloc(4)]); };
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.from(raw))), chunk('IEND', Buffer.alloc(0))]);
  const { data } = decodePng(png);
  for (let y = 0; y < h; y++) {
    const rgb = [];
    for (let x = 0; x < w; x++) rgb.push(...data.subarray((y * w + x) * 4, (y * w + x) * 4 + 3));
    assert.deepEqual(rgb, pixels[y], `line ${y} (filter ${y % 5})`);
  }
});

test('PNG: what cannot be read is refused, not misread', () => {
  assert.throws(() => decodePng(Buffer.from('not a png at all')), /not a PNG/);
  const sixteenBits = encodePng(image(1, 1, [0, 0, 0, 255]));
  sixteenBits[8 + 8 + 8] = 16; // IHDR depth
  assert.throws(() => decodePng(sixteenBits), /unsupported/);
});

test('diffImages: nothing changed, one pixel changed, noise under the tolerance', () => {
  const a = image(4, 4, [50, 50, 50, 255]);
  assert.equal(diffImages(a, a).changed, 0);
  assert.equal(diffImages(a, a).box, null);
  const b = image(4, 4, [50, 50, 50, 255], { x: 2, y: 1, rgba: [255, 50, 50, 255] });
  const d = diffImages(a, b);
  assert.equal(d.changed, 1);
  assert.deepEqual(d.box, { x: 2, y: 1, width: 1, height: 1 });
  assert.deepEqual([...d.image.data.subarray((1 * 4 + 2) * 4, (1 * 4 + 2) * 4 + 4)], [255, 0, 0, 255]);
  const noise = image(4, 4, [50, 50, 50, 255], { x: 0, y: 0, rgba: [58, 50, 50, 255] });
  assert.equal(diffImages(a, noise).changed, 0, 'a difference of 8 is under the default tolerance');
  assert.equal(diffImages(a, noise, { tolerance: 7 }).changed, 1);
  assert.throws(() => diffImages(a, image(3, 4, [0, 0, 0, 255])), /sizes differ/);
});
