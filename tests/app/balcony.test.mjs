// Covers the balconies in the real application's building editor, on a fictitious two-level house, by real
// clicks: upstairs (the plan's own level control), a window chosen on the plan takes a balcony of its own, three
// neighbours « Filant » share one, and that ONE balcony's railing and depth are set from ANY of its windows
// (the form of another one then shows the same); a window whose balcony is taken off goes back up to the size it
// had; on the ground floor a balcony is refused.
// Excludes: how a balcony looks (screenshots, APP_SHOTS_DIR) and its geometry (tests/balconies.test.mjs).
// Run with `npm run test:app`.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { launchApp, settle } from '../../tools/app-driver.mjs';

const SHOTS = process.env.APP_SHOTS_DIR || null;
let driven, page;
const form = () => page.locator('#batimentFormOuverture');
// The three windows of the south facade on the plan (a window of 1600 × 1000: the house is framed the same).
const WINDOWS = [[452, 826], [874, 826], [1108, 826]];
const choose = async (i) => { await page.mouse.click(...WINDOWS[i]); await settle(page, 700); };
const active = (group) => form().locator(`button[data-valeur^="${group}:"].actif`).evaluateAll(bs => bs.map(b => b.dataset.valeur));
// The chosen opening's width, height and sill (cm), as its form shows them.
const sizes = () => form().locator('.batiment-sous-section').nth(1).locator('input').evaluateAll(is => is.map(i => i.value));
const shot = async (name) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.locator('#batimentApercuPlein').click();
  await settle(page, 1200);
  await page.screenshot({ path: join(SHOTS, name), animations: 'disabled' });
  await page.locator('#batimentApercuPlein').click();
  await settle(page, 700);
};

before(async () => {
  driven = await launchApp({ lang: 'fr', size: '1600x1000' });
  page = driven.page;
  await settle(page, 1200);
  // A fictitious house of two levels, 8 × 5 m: on each, three windows on the south facade, two on the north one.
  await page.evaluate(async () => {
    const tr = (en, fr) => fr;
    const { creerBatiment } = await import('./batiment.js');
    const { ajouterMur } = await import('./batiment-trace.js');
    const { actualiserPieces } = await import('./batiment-pieces.js');
    const { ajouterOuverture } = await import('./batiment-ouvertures.js');
    const { ajouterEtage } = await import('./batiment-niveaux.js');
    const { ouvrirEditeurDeBatiment } = await import('./batiment-editeur-ui.js');
    const b = creerBatiment('Immeuble d\'essai', tr);
    ajouterEtage(b, tr);
    const pts = [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 5 }, { x: 0, z: 5 }];
    for (const level of b.niveaux) {
      for (let i = 0; i < 4; i++) ajouterMur(b, level.id, pts[i], pts[(i + 1) % 4], 0.2);
      actualiserPieces(b, level.id, tr);
      const walls = b.murs.filter(m => m.niveauId === level.id);
      const south = walls.find(m => m.a.z === 5 && m.b.z === 5), north = walls.find(m => m.a.z === 0 && m.b.z === 0);
      const win = { type: 'fenetre', largeur: 1, hauteur: 1.3, y: 0.9 };
      for (const le of [0.15, 0.4, 0.85]) ajouterOuverture(b, south.id, le, win);
      for (const le of [0.3, 0.7]) ajouterOuverture(b, north.id, le, win);
    }
    ouvrirEditeurDeBatiment({ batiment: b });
  });
  await settle(page, 1500);
  await page.locator('#batimentOutilSelection').click();
  await settle(page, 300);
});
after(async () => { if (driven) await driven.close(); });

test('on the ground floor a window chosen is refused a balcony: the two kinds greyed, the reason in their tooltip', async () => {
  await choose(0);
  assert.deepEqual(await active('kind'), ['kind:none']);
  assert.equal(await form().locator('button[data-valeur="kind:single"]').isDisabled(), true);
  assert.equal(await form().locator('button[data-valeur="kind:running"]').getAttribute('title'), 'Pas de balcon au rez-de-chaussée');
});

test('upstairs, a window chosen takes a balcony of its own: it goes down to the floor, 90 cm deep, with bars', async () => {
  // Up one level by the plan's own control.
  await page.locator('#batimentNiveauxPlan button').first().click();
  await settle(page, 800);
  assert.match(await page.locator('#batimentNiveauxPlan button').nth(1).getAttribute('class'), /\bactif\b/);
  await choose(0);
  assert.equal(await form().locator('button[data-valeur="kind:single"]').isDisabled(), false);
  await form().locator('button[data-valeur="kind:single"]').click();
  await settle(page, 800);
  assert.deepEqual(await active('kind'), ['kind:single']);
  assert.deepEqual(await active('railing'), ['railing:bars']);
  assert.equal(await form().locator('input[data-cle="balconyDepth"]').inputValue(), '90');
  // The opening behind a balcony goes down to the floor: 130 cm high at 90 cm becomes 220 cm at 0.
  assert.deepEqual(await sizes(), ['100', '220', '0']);
  await shot('balcony-1-single.png');
});

test('three neighbours « Filant » share ONE balcony: its railing and its depth are set from any of its windows', async () => {
  for (const i of [0, 1, 2]) {
    await choose(i);
    await form().locator('button[data-valeur="kind:running"]').click();
    await settle(page, 700);
  }
  await shot('balcony-2-running.png');
  // A glass railing, set from the FIRST window on the plan (it is not the first of the run in the data: set
  // there alone, nothing of the balcony changed).
  await choose(0);
  await form().locator('button[data-valeur="railing:glass"]').click();
  await settle(page, 800);
  // Its depth typed with the keyboard from the MIDDLE one.
  await choose(1);
  assert.deepEqual(await active('railing'), ['railing:glass'], 'the middle window says glass too');
  await form().locator('input[data-cle="balconyDepth"]').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('150');
  await page.keyboard.press('Enter');
  await settle(page, 800);
  for (const i of [0, 1, 2]) {
    await choose(i);
    assert.deepEqual([await active('railing'), await form().locator('input[data-cle="balconyDepth"]').inputValue()], [['railing:glass'], '150'], `window ${i}`);
  }
  await shot('balcony-3-glass-150.png');
  // One undo takes the depth off the three of them at once.
  await page.keyboard.press('Control+z');
  await settle(page, 800);
  await choose(2);
  assert.equal(await form().locator('input[data-cle="balconyDepth"]').inputValue(), '90');
});

test('the middle one back to « Aucun » cuts the balcony in two: the others keep theirs, set apart from then on', async () => {
  await choose(1);
  await form().locator('button[data-valeur="kind:none"]').click();
  await settle(page, 800);
  // Its balcony taken off, the middle window goes back up to the size it had: 130 cm high at 90 cm.
  assert.deepEqual(await sizes(), ['100', '130', '90']);
  await choose(0);
  await form().locator('button[data-valeur="railing:wall"]').click();
  await settle(page, 800);
  await choose(2);
  assert.deepEqual(await active('railing'), ['railing:glass'], 'the third window, on its own run now, keeps its glass');
  await choose(0);
  assert.deepEqual(await active('railing'), ['railing:wall']);
  await shot('balcony-4-cut-in-two.png');
});

test('nothing was thrown in the page', () => {
  assert.deepEqual(driven.errors, []);
});
