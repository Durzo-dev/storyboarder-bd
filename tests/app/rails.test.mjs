// Covers a track's window in the real application, on the fixture's three fictitious tracks: it opens with a
// « Style » list in the width's place, and saving another style changes the track (its style, its bed's width)
// and what is drawn.
// A Scene left with its Paths only (no Element) is still drawn.
// Excludes: drawing a track with the mouse (the tool is the roads' one), and the look of each style (looked
// at on screenshots, APP_SHOTS_DIR). Run with `npm run test:app`.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchApp, settle } from '../../tools/app-driver.mjs';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'driven-project.json');
const SHOTS = process.env.APP_SHOTS_DIR || null;
let driven;

const track = (id) => driven.page.evaluate(async (tid) => {
  const { S } = await import('./state.js');
  const o = S.scenes[0].pages[0].objects.find(x => x.id === tid);
  return { railStyle: o.railStyle, width: o.world.width, name: o.name };
}, id);
const openWindow = (id) => driven.page.evaluate(async (tid) => {
  const { S } = await import('./state.js');
  const { openScene } = await import('./scenes.js');
  const { openTracéModal } = await import('./modals.js');
  if (S.editingSceneId !== 'sc4') openScene('sc4', { progressif: false });
  openTracéModal(S.scenes[0].pages[0].objects.find(x => x.id === tid));
}, id);
const preview = async (name) => {
  const r = await driven.mcp('scene_preview', { scene_id: 'sc4', view: { distance: 9, pitch: 24, facing: 60, look_at_x: -4, look_at_z: 0 } });
  const bytes = Buffer.from(r.content.find(p => p.type === 'image').data, 'base64');
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, name), bytes); }
  return bytes;
};

before(async () => {
  driven = await launchApp({ project: FIXTURE, lang: 'fr' });
  await settle(driven.page, 1200);
});
after(async () => { if (driven) await driven.close(); });

test('a track\'s window: its title, a « Style » list on its style, no width field', async () => {
  await openWindow('o7');
  await settle(driven.page, 300);
  assert.equal(await driven.page.locator('#tracéModalTitle').textContent(), 'Tramway');
  assert.equal(await driven.page.locator('#tracéRailStyleField').isVisible(), true);
  assert.equal(await driven.page.locator('#tracéRailStyleInput').inputValue(), 'noye');
  assert.deepEqual((await driven.page.locator('#tracéRailStyleInput option').allTextContents()).map(t => t.trim()), ['Voie sur ballast', 'Noyé dans la chaussée', 'Sur gazon']);
  assert.equal(await driven.page.locator('#tracéWidthField').isVisible(), false);
});

test('another style saved: the track changes, its bed\'s width with it, and so does the picture', async () => {
  const before1 = await preview('rails-1-embedded.jpg');
  await openWindow('o7');
  await driven.page.locator('#tracéRailStyleInput').selectOption('ballast');
  await driven.page.locator('#tracéModalSave').click();
  await settle(driven.page, 400);
  assert.deepEqual(await track('o7'), { railStyle: 'ballast', width: 3, name: 'Tramway' });
  const after1 = await preview('rails-2-ballast.jpg');
  assert.notDeepEqual(after1, before1, 'the ballast and its sleepers are drawn in the strip\'s place');
  await openWindow('o7');
  assert.equal(await driven.page.locator('#tracéModalTitle').textContent(), 'Voie ferrée');
  await driven.page.locator('#tracéRailStyleInput').selectOption('gazon');
  await driven.page.locator('#tracéModalSave').click();
  await settle(driven.page, 400);
  assert.deepEqual(await track('o7'), { railStyle: 'gazon', width: 2.6, name: 'Tramway' });
  await preview('rails-3-grass.jpg');
});

test('a road\'s window is unchanged: no « Style » list', async () => {
  // The fixture has no road: the field's rule is read on a track turned into one for the time of the check.
  const shown = await driven.page.evaluate(async () => {
    const { openTracéModal } = await import('./modals.js');
    openTracéModal({ id: 'tmp', type: 'tracé', tracéType: 'route', name: 'Route', color: '#888888', width: 10, world: { pts: [{ x: 0, z: 0 }, { x: 5, z: 0 }], width: 5 } });
    const r = { style: document.getElementById('tracéRailStyleField').style.display, width: document.getElementById('tracéWidthField').style.display };
    document.getElementById('tracéModal').classList.add('hidden');
    return r;
  });
  assert.deepEqual(shown, { style: 'none', width: '' });
});

test('⚠️ a Scene left with its Paths only is still drawn in 3D (it stayed white: its canvas was drawn for Elements alone)', async () => {
  const left = await driven.page.evaluate(async () => {
    const { S } = await import('./state.js');
    const page = S.scenes[0].pages[0];
    page.objects = page.objects.filter(o => o.type === 'tracé' || o.type === 'panel');
    return page.objects.map(o => o.type);
  });
  assert.deepEqual(left, ['panel', 'tracé', 'tracé', 'tracé']);
  const bytes = await preview('rails-4-paths-only.jpg');
  // Real values: 120 KB drawn (the ground and the three tracks); 6 KB when the picture is all white.
  assert.ok(bytes.length > 50000, `${bytes.length} bytes`);
});

test('nothing was thrown in the page', () => {
  assert.deepEqual(driven.errors, []);
});
