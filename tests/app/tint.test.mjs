// Covers the « Colour » field of an object's window in the real application, on the fixture's bench: shown
// with the bench's tint, saving another one changes the bench and what is drawn, one undo gives the first
// back, and a type that takes no tint (a tree) hides the field.
// Excludes: the list of tinted types (tests/object-tint.test.mjs). Run with `npm run test:app`.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchApp, settle } from '../../tools/app-driver.mjs';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'driven-project.json');
const SHOTS = process.env.APP_SHOTS_DIR || null;
let driven;

const bench = () => driven.page.evaluate(async () => {
  const { S } = await import('./state.js');
  const o = S.scenes[0].pages[0].objects.find(x => x.id === 'o9');
  return { color: o.color, objType: o.objType };
});
const openWindow = () => driven.page.evaluate(async () => {
  const { S } = await import('./state.js');
  const { openScene } = await import('./scenes.js');
  const { openObjectModal } = await import('./modals.js');
  if (S.editingSceneId !== 'sc4') openScene('sc4', { progressif: false });
  openObjectModal(S.scenes[0].pages[0].objects.find(x => x.id === 'o9'));
});
const preview = async (name) => {
  const r = await driven.mcp('scene_preview', { scene_id: 'sc4', view: { distance: 5, pitch: 30, facing: 20, look_at_x: 0, look_at_z: 4.5 } });
  const bytes = Buffer.from(r.content.find(p => p.type === 'image').data, 'base64');
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, name), bytes); }
  return bytes;
};

before(async () => {
  driven = await launchApp({ project: FIXTURE, lang: 'fr' });
  await settle(driven.page, 1200);
});
after(async () => { if (driven) await driven.close(); });

test('a bench\'s window has a « Couleur » field, on the bench\'s tint', async () => {
  await openWindow();
  await settle(driven.page, 300);
  assert.equal(await driven.page.locator('#objectTintField').isVisible(), true);
  assert.equal(await driven.page.locator('#objectTintField label').textContent(), 'Couleur');
  assert.equal(await driven.page.locator('#objectTintInput').inputValue(), '#3e5fa8');
});

test('a type that takes no tint hides the field; back on the bench it shows again', async () => {
  await driven.page.locator('#objectTypeSelect').selectOption('arbre');
  assert.equal(await driven.page.locator('#objectTintField').isVisible(), false);
  await driven.page.locator('#objectTypeSelect').selectOption('banc');
  assert.equal(await driven.page.locator('#objectTintField').isVisible(), true);
  await driven.page.locator('#objectModalCancel').click();
  await settle(driven.page, 300);
  assert.deepEqual(await bench(), { color: '#3E5FA8', objType: 'banc' }, 'cancelled: nothing written');
});

test('another tint saved: the bench changes, and so does the picture; one undo gives the first back', async () => {
  const blue = await preview('tint-1-blue.jpg');
  await openWindow();
  await driven.page.locator('#objectTintInput').fill('#c0392b');
  await driven.page.locator('#objectModalSave').click();
  await settle(driven.page, 400);
  assert.deepEqual(await bench(), { color: '#c0392b', objType: 'banc' });
  const red = await preview('tint-2-red.jpg');
  assert.notDeepEqual(red, blue, 'the bench is drawn in its new tint');
  await driven.page.keyboard.press('Control+z');
  await settle(driven.page, 400);
  assert.deepEqual(await bench(), { color: '#3E5FA8', objType: 'banc' });
});

test('nothing was thrown in the page', () => {
  assert.deepEqual(driven.errors || [], []);
});
