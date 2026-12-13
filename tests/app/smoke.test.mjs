// Covers the real application, started unseen by tools/app-driver.mjs: it opens a Project, draws, never
// shows its window, answers the AI connection (MCP) and sends nothing out to the desktop.
// Excludes: what a populated 3D Scene looks like (the fixture's Scene holds three fictitious tracks and a
// bench; place.test.mjs imports a real place offline). Not part of `npm test` (Electron starts here: ~20 s); run with `npm run test:app`.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { getPriority, constants } from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchApp, settle } from '../../tools/app-driver.mjs';
import { decodePng, diffImages } from '../../tools/png-diff.mjs';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'driven-project.json');
let driven;
// APP_SHOTS_DIR: where to keep the screenshots taken, to look at them (local runs only: never uploaded).
const SHOTS = process.env.APP_SHOTS_DIR || null;
async function keep(name, png) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, name), png);
}

before(async () => {
  driven = await launchApp({ project: FIXTURE, size: '1280x860' });
  await settle(driven.page, 1500);
});
after(async () => { if (driven) await driven.close(); });

test('the window exists at the size asked, and is never shown', async () => {
  const state = await driven.app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0];
    return { visible: w.isVisible(), focused: w.isFocused(), size: w.getContentSize() };
  });
  assert.equal(state.visible, false);
  assert.equal(state.focused, false);
  assert.deepEqual(state.size, [1280, 860]);
});

test('the Project given is opened, with its Scene', async () => {
  await driven.page.getByText('Scene 1', { exact: true }).first().waitFor({ timeout: 10000 });
  const r = await driven.mcp('list_scenes', {});
  assert.equal(r.structuredContent.scenes.length, 1);
  assert.equal(r.structuredContent.scenes[0].name, 'Scene 1');
});

test('every process of the application runs at a low priority', async () => {
  // Inherited from the driver (os.setPriority): the main process, the renderer, the GPU process.
  // Windows maps PRIORITY_LOW to the « Low » class (19), Linux to nice 19; « below normal » (10) is
  // the most a process may be raised to and still leave the computer responsive.
  const pids = await driven.app.evaluate(({ app }) => app.getAppMetrics().map(m => ({ pid: m.pid, type: m.type })));
  assert.ok(pids.length >= 2, 'at least the main process and a renderer');
  for (const { pid, type } of pids) {
    let p;
    try { p = getPriority(pid); } catch { continue; } // gone meanwhile (a utility process)
    assert.ok(p >= constants.priority.PRIORITY_BELOW_NORMAL, `${type} (pid ${pid}) at priority ${p}`);
  }
});

test('the data folder is the driven one, never the user\'s', async () => {
  const userData = await driven.app.evaluate(({ app }) => app.getPath('userData'));
  assert.ok(userData.startsWith(driven.dir), userData);
});

test('WebGL 2 is available to the page', async () => {
  const version = await driven.page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    return gl ? gl.getParameter(gl.VERSION) : null;
  });
  assert.match(String(version), /WebGL 2/);
});

test('the AI connection lists its tools and draws a Scene', async () => {
  const { tools } = await driven.mcp(null);
  assert.deepEqual(tools.map(t => t.name).sort(), ['add_building', 'add_object', 'add_path', 'add_zone', 'correction_guide', 'create_scene_from_place', 'edit_objects', 'list_scenes', 'place_photos', 'read_building', 'read_scene', 'scene_preview', 'search_models', 'search_textures', 'set_building', 'set_ground', 'set_openings', 'use_model', 'use_texture']);
  const r = await driven.mcp('scene_preview', { scene_id: 'sc4' });
  const img = r.content.find(p => p.type === 'image');
  assert.equal(img.mimeType, 'image/jpeg');
  assert.ok(Buffer.from(img.data, 'base64').length > 1000);
  await keep('4-scene-preview.jpg', Buffer.from(img.data, 'base64'));
});

test('the fixture\'s three tracks (ballast, embedded, grass) are drawn in 3D', async () => {
  const read = await driven.mcp('read_scene', { scene_id: 'sc4' });
  assert.match(read.content.find(p => p.type === 'text').text, /3 paths/);
  const r = await driven.mcp('scene_preview', { scene_id: 'sc4', view: { distance: 26, pitch: 30, facing: 20 } });
  const bytes = Buffer.from(r.content.find(p => p.type === 'image').data, 'base64');
  await keep('5-tracks.jpg', bytes);
  // Real values: 160 KB with a graphics card, 49 KB on the Windows CI machine (drawn by the processor, plainer
  // grounds). A Scene that draws nothing: 9 KB (seen while the fixture held Paths only: a Scene without any
  // Element is not drawn in 3D).
  assert.ok(bytes.length > 25000, `the preview weighs ${bytes.length} bytes`);
});

test('a screenshot sees a change: opening Settings changes pixels, closing it gives the screen back', async () => {
  const shots = [];
  const shot = async () => { const png = await driven.page.screenshot({ animations: 'disabled' }); shots.push(png); return decodePng(png); };
  const first = await shot();
  await driven.page.locator('#settingsBtn').click();
  await settle(driven.page, 600);
  const open = await shot();
  await driven.page.keyboard.press('Escape');
  await settle(driven.page, 600);
  const closed = await shot();
  // Real values 0.9999 (the modal and the veil behind it change nearly every pixel) and 0.0011 (the hovered
  // button). Plausible regressions: a modal that does not open gives 0; one that does not close, 0.9999.
  assert.ok(diffImages(first, open).ratio > 0.5, 'Settings opened');
  assert.ok(diffImages(first, closed).ratio < 0.01, 'Settings closed');
  await Promise.all(['1-start.png', '2-settings.png', '3-closed.png'].map((n, i) => keep(n, shots[i])));
  // Not blank: the window's chrome is dark and the page white; a capture of one colour would mean the
  // page was never drawn (seen with hidden windows on some systems).
  const colours = new Set();
  for (let i = 0; i < first.data.length; i += 4 * 997) colours.add(first.data.readUInt32BE(i));
  assert.ok(colours.size > 5, `the screenshot has ${colours.size} colours: blank`);
});

test('a link opened is recorded, not sent to the user\'s browser', async () => {
  await driven.app.evaluate(({ shell }) => shell.openExternal('https://example.org/'));
  const calls = await driven.calls();
  assert.ok(calls.some(c => c.name === 'shell.openExternal' && c.args[0] === 'https://example.org/'));
});

test('nothing was thrown in the page, from the start to the last test', () => {
  // Real value: none. Three before the screen asked whether there is a Volume to show: the fonts, the 3D
  // grains and the user's textures finish loading before the Project is read, and each asked for a redraw.
  assert.deepEqual(driven.errors, []);
});
