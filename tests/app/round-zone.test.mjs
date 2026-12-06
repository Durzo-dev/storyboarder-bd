// Covers a round Zone in the real application, by real clicks: the terrain editor is opened from the Scene's
// right-click menu, the Zone is laid with the gesture (a click, the mouse moved away, a second click), Escape
// drops a gesture under way and nothing else, and the wheel on the Zone selected changes its size (a circle
// stays one; one undo step for a turn of the wheel; Ctrl + wheel zooms the plan instead).
// Also: a flight of steps laid with the editor's Paths tool.
// Excludes: the Zone's look in 3D (looked at on screenshots) and its import (tests/app/place.test.mjs).
// Run with `npm run test:app`.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchApp, settle } from '../../tools/app-driver.mjs';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'driven-project.json');
let driven, page, plan;

const at = (fx, fy) => [plan.x + plan.width * fx, plan.y + plan.height * fy];
const zones = () => page.evaluate(async () => {
  const { S } = await import('./state.js');
  return S.scenes[0].pages[0].objects.filter(o => o.tracéType === 'terrain').map(o => ({ shape: o.world.shape, w: o.world.w, h: o.world.h, cx: o.world.cx, cz: o.world.cz }));
});
const editor = () => page.evaluate(() => ({
  tool: (document.querySelector('.terrain-outil.actif') || {}).id,
  windows: [...document.querySelectorAll('.modal-overlay:not(.hidden)')].map(m => m.id),
  help: document.getElementById('terrainAide').textContent,
}));

before(async () => {
  driven = await launchApp({ project: FIXTURE, lang: 'fr' });
  page = driven.page;
  await settle(page, 1200);
  await page.evaluate(async () => {
    const { S } = await import('./state.js');
    const { openScene } = await import('./scenes.js');
    if (S.editingSceneId !== 'sc4') openScene('sc4', { progressif: false });
  });
  await settle(page, 800);
});
after(async () => { if (driven) await driven.close(); });

test('the Scene\'s right-click menu opens the terrain editor; it has neither « Tracer » nor « Zone »', async () => {
  const board = await page.locator('#board').boundingBox();
  await page.mouse.click(board.x + board.width * 0.15, board.y + board.height * 0.9, { button: 'right' });
  await settle(page, 300);
  assert.equal(await page.locator('#ctxModifierTerrain').isVisible(), true);
  // What the menu offers on a Scene seen from above: no « Tracer », no « Zone ».
  const entries = (await page.locator('#panelContextMenu > button:visible').allTextContents()).map(t => t.replace(/\s+/g, ' ').replace(' ▶', '').trim());
  assert.deepEqual(entries, ['Ajouter', 'Créer un bâtiment', 'Importer un modèle', 'Modifier le terrain', 'Mesure', 'Vider la scène']);
  assert.equal(await page.locator('[id^="ctxTracer"], [id^="ctxZone"]').count(), 0);
  await page.locator('#ctxModifierTerrain').click();
  await settle(page, 1500);
  plan = await page.locator('#terrainPlan').boundingBox();
  assert.ok(plan && plan.width > 300);
});

test('« Ronde »: Escape drops the gesture under way and keeps the tool; click, move away, click lays a circle', async () => {
  await page.locator('#terrainOutilZone').click();
  assert.deepEqual((await page.locator('#terrainSortesZone button').allTextContents()).map(t => t.trim()), ['Rectangle', 'Ronde', 'Pinceau']);
  await page.locator('#terrainSortesZone button[data-valeur="ronde"]').click();
  await page.mouse.click(...at(0.6, 0.9));
  await page.mouse.move(...at(0.66, 0.9), { steps: 4 });
  await page.keyboard.press('Escape');
  await settle(page, 300);
  assert.deepEqual([(await editor()).tool, (await editor()).windows, (await zones()).length], ['terrainOutilZone', [], 0]);
  await page.mouse.click(...at(0.2, 0.85));
  await page.mouse.move(...at(0.25, 0.88), { steps: 5 });
  await page.mouse.click(...at(0.28, 0.85));
  await settle(page, 500);
  const [z] = await zones();
  assert.equal(z.shape, 'round');
  assert.ok(Math.abs(z.w - z.h) < 1e-9 && z.w > 2, `a circle ${z.w} m across`);
  const e = await editor();
  assert.equal(e.tool, 'terrainOutilSelection', 'laid, it is selected and the Selection tool is taken');
  assert.match(e.help, /Zone ronde choisie : molette = sa taille, Ctrl \+ molette = zoom\./);
});

test('the wheel on the round Zone selected changes its size; Ctrl + wheel zooms instead', async () => {
  const [first] = await zones();
  await page.mouse.move(...at(0.2, 0.85));
  // Three notches in a row, as a turn of the wheel sends them (a pause between two would make two gestures).
  for (let k = 0; k < 3; k++) await page.mouse.wheel(0, -100);
  await settle(page, 300);
  const [grown] = await zones();
  assert.ok(Math.abs(grown.w - first.w * 1.1 ** 3) < 1e-6 && Math.abs(grown.h - grown.w) < 1e-9, `${first.w} → ${grown.w}`);
  assert.deepEqual([grown.cx, grown.cz], [first.cx, first.cz], 'its centre stays');
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await settle(page, 300);
  assert.equal((await zones())[0].w, grown.w, 'Ctrl + wheel zooms the plan');
  await page.mouse.wheel(0, 100);
  await settle(page, 300);
  assert.ok(Math.abs((await zones())[0].w - first.w * 1.1 ** 2) < 1e-6, 'a notch back');
});

test('a turn of the wheel is ONE undo step: three notches without a pause are undone together', async () => {
  // The notches are sent in one go (the driven application draws slowly: sent one by one, a pause could fall
  // between two of them and make two gestures); the wheel itself is the real one in the test above.
  await settle(page, 900);
  const [before] = await zones();
  const sent = await page.evaluate(() => {
    const plan = document.getElementById('terrainPlan'), r = plan.getBoundingClientRect();
    for (let k = 0; k < 3; k++) plan.dispatchEvent(new window.WheelEvent('wheel', { deltaY: -100, clientX: r.left + r.width * 0.2, clientY: r.top + r.height * 0.85, bubbles: true, cancelable: true }));
    return 3;
  });
  await settle(page, 400);
  assert.ok(Math.abs((await zones())[0].w - before.w * 1.1 ** sent) < 1e-6, 'three notches');
  await page.keyboard.press('Control+z');
  await settle(page, 400);
  const back = await zones();
  assert.ok(back.length === 1 && Math.abs(back[0].w - before.w) < 1e-9, 'one undo: ' + back.map(z => z.w) + ' for ' + before.w);
});

test('the Paths tool offers « Escalier »: two clicks and Enter lay a flight of steps, 1.5 m wide', async () => {
  await page.locator('#terrainOutilTrace').click();
  await settle(page, 300);
  const kinds = (await page.locator('#terrainSortesTrace button').allTextContents()).map(t => t.trim());
  assert.deepEqual(kinds.slice(0, 5), ['Route', 'Chemin', 'Trottoir', 'Escalier', 'Voie ferrée']);
  await page.locator('#terrainSortesTrace button[data-valeur="escalier"]').click();
  await page.mouse.click(...at(0.1, 0.6));
  await settle(page, 200);
  await page.mouse.click(...at(0.3, 0.62));
  await settle(page, 200);
  await page.keyboard.press('Enter');
  await settle(page, 500);
  const flights = await page.evaluate(async () => {
    const { S } = await import('./state.js');
    return S.scenes[0].pages[0].objects.filter(o => o.tracéType === 'escalier').map(o => [o.name, o.world.width, o.world.pts.length]);
  });
  assert.deepEqual(flights, [['Escalier', 1.5, 2]]);
});

test('a flight of steps too steep to be walked is said under « Sélection »; one on the flat ground is not', async () => {
  const hint = () => page.evaluate(() => { const h = document.querySelector('[data-role="stairsTooSteep"]'); return h && h.getBoundingClientRect().height > 0 ? h.textContent : null; });
  // The flight laid above, on the flat ground: selected, nothing is said.
  await page.locator('#terrainOutilSelection').click();
  await page.mouse.click(...at(0.2, 0.61));
  await settle(page, 400);
  assert.equal(await hint(), null);
  // What is said instead: it has nothing to climb and is drawn as a slab; a plain hint, not a warning.
  const flat = () => page.evaluate(() => { const h = document.querySelector('[data-role="stairsFlat"]'); return h && h.getBoundingClientRect().height > 0 ? [h.textContent, h.className] : null; });
  assert.deepEqual(await flat(), ['Le terrain est plat sous cet escalier : il est dessiné comme une dalle. Donnez du relief au terrain pour voir ses marches.', 'empty-hint']);
  if (process.env.APP_SHOTS_DIR) await page.screenshot({ path: process.env.APP_SHOTS_DIR + '/stairs-flat-hint.png', animations: 'disabled' });
  // A hill, with the Relief tool held in place, and a flight from the flat ground up its side.
  await page.locator('#terrainOutilRelief').click();
  await settle(page, 300);
  for (let k = 0; k < 6; k++) await page.mouse.wheel(0, -100);
  await page.mouse.move(...at(0.75, 0.9));
  await page.mouse.down();
  await settle(page, 3000);
  await page.mouse.up();
  await settle(page, 400);
  await page.locator('#terrainOutilTrace').click();
  await page.locator('#terrainSortesTrace button[data-valeur="escalier"]').click();
  await page.mouse.click(...at(0.6, 0.9));
  await settle(page, 200);
  await page.mouse.click(...at(0.74, 0.9));
  await settle(page, 200);
  await page.keyboard.press('Enter');
  await settle(page, 500);
  await page.locator('#terrainOutilSelection').click();
  await page.mouse.click(...at(0.67, 0.9));
  await settle(page, 500);
  const said = await hint();
  assert.match(said || '', /^Pente trop forte pour un escalier \(\d+°, marches de \d+ cm de profondeur\) : allongez-le ou tracez-le en biais\.$/);
  const degrees = Number(said.match(/\((\d+)°/)[1]);
  assert.ok(degrees > 36 && degrees < 90, said);
  assert.equal(await flat(), null, 'the steep one is not said flat');
});

test('nothing was thrown in the page', () => {
  assert.deepEqual(driven.errors, []);
});
