// Covers the real application, started unseen by tools/app-driver.mjs: it opens a Project, draws, never
// shows its window, answers the AI connection (MCP) and sends nothing out to the desktop.
// Excludes: what a populated 3D Scene looks like (the fixture's Scene is empty), and a real place import
// (it needs the network). Not part of `npm test` (Electron starts here: ~20 s); run with `npm run test:app`.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchApp, settle } from '../../tools/app-driver.mjs';
import { decodePng, diffImages } from '../../tools/png-diff.mjs';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'driven-project.json');
let driven;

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
  assert.deepEqual(tools.map(t => t.name).sort(), ['create_scene_from_place', 'list_scenes', 'read_scene', 'scene_preview']);
  const r = await driven.mcp('scene_preview', { scene_id: 'sc4' });
  const img = r.content.find(p => p.type === 'image');
  assert.equal(img.mimeType, 'image/jpeg');
  assert.ok(Buffer.from(img.data, 'base64').length > 1000);
});

test('a screenshot sees a change: opening Settings changes pixels, closing it gives the screen back', async () => {
  const shot = async () => decodePng(await driven.page.screenshot({ animations: 'disabled' }));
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
});

test('a link opened is recorded, not sent to the user\'s browser', async () => {
  await driven.app.evaluate(({ shell }) => shell.openExternal('https://example.org/'));
  const calls = await driven.calls();
  assert.ok(calls.some(c => c.name === 'shell.openExternal' && c.args[0] === 'https://example.org/'));
});
