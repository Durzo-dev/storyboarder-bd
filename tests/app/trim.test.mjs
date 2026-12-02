// Covers the « Trim » of an opening in the real application's building editor, on a fictitious house: the
// sub-section shows at the bottom of the form of the opening to lay, its choices are kept, « Apply to the whole
// building » dresses the facades' windows in the 3D preview, and ONE undo takes it all off.
// The same on an opening CHOSEN on the plan by a real click (Selection tool).
// Excludes: how a trim looks (screenshots, APP_SHOTS_DIR). Run with `npm run test:app`.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { launchApp, settle } from '../../tools/app-driver.mjs';
import { decodePng, diffImages } from '../../tools/png-diff.mjs';

const SHOTS = process.env.APP_SHOTS_DIR || null;
let driven;
const form = () => driven.page.locator('#batimentReglagesOuverture');
const shot = async (name) => {
  // The mouse off the buttons: a tooltip would be part of the picture.
  await driven.page.mouse.move(700, 700);
  await settle(driven.page, 300);
  const png = await driven.page.screenshot({ animations: 'disabled' });
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, name), png); }
  return previewOf(decodePng(png), await driven.page.locator('#batimentApercuFenetre canvas').first().boundingBox(), await driven.page.evaluate(() => window.devicePixelRatio));
};
/** The 3D preview's own pixels: the panel beside it is rebuilt (and scrolled) by every change. */
function previewOf(img, box, ratio) {
  const x0 = Math.round(box.x * ratio), y0 = Math.round(box.y * ratio), w = Math.round(box.width * ratio), h = Math.round(box.height * ratio);
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) img.data.copy(data, y * w * 4, ((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4);
  return { width: w, height: h, data };
}

before(async () => {
  driven = await launchApp({ lang: 'fr', size: '1600x1000' });
  await settle(driven.page, 1200);
  // A fictitious house, 8 × 5 m, three windows and a door on its south facade, two windows on the north one.
  await driven.page.evaluate(async () => {
    const tr = (en, fr) => fr;
    const { creerBatiment } = await import('./batiment.js');
    const { ajouterMur } = await import('./batiment-trace.js');
    const { actualiserPieces } = await import('./batiment-pieces.js');
    const { ajouterOuverture } = await import('./batiment-ouvertures.js');
    const { ouvrirEditeurDeBatiment } = await import('./batiment-editeur-ui.js');
    const b = creerBatiment('Maison d\'essai', tr);
    const pts = [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 5 }, { x: 0, z: 5 }];
    for (let i = 0; i < 4; i++) ajouterMur(b, 'n0', pts[i], pts[(i + 1) % 4], 0.2);
    actualiserPieces(b, 'n0', tr);
    const south = b.murs.find(m => m.a.z === 5 && m.b.z === 5), north = b.murs.find(m => m.a.z === 0 && m.b.z === 0);
    const win = { type: 'fenetre', largeur: 1, hauteur: 1.3, y: 0.9 };
    for (const le of [0.15, 0.4, 0.85]) ajouterOuverture(b, south.id, le, win);
    ajouterOuverture(b, south.id, 0.62, { type: 'porte', largeur: 0.9, hauteur: 2.05, y: 0 });
    for (const le of [0.3, 0.7]) ajouterOuverture(b, north.id, le, win);
    ouvrirEditeurDeBatiment({ batiment: b });
  });
  await settle(driven.page, 1500);
});
after(async () => { if (driven) await driven.close(); });

test('the form of the opening to lay ends with « Habillage »: a door has a surround, a window shutters too', async () => {
  await driven.page.locator('#batimentOutilOuverture').click();
  await settle(driven.page, 300);
  const titles = () => form().locator('.batiment-sous-section > h3').allTextContents();
  assert.equal((await titles()).at(-1), 'Habillage');
  assert.equal(await form().locator('input[data-cle="surround"]').count(), 1);
  assert.equal(await form().locator('button[data-valeur="closed"]').count(), 0, 'a door: no shutters');
  // The window: the second of the four types.
  await form().locator('.choix-types button').nth(1).click();
  await settle(driven.page, 300);
  assert.equal((await titles()).at(-1), 'Habillage');
  assert.deepEqual((await form().locator('button[data-valeur]').allTextContents()).map(t => t.trim()),
    ['Aucun', 'Ouverts', 'Fermés', 'Aucun', 'Individuel', 'Filant', 'À cet étage', 'À tout le bâtiment']);
  assert.match(await form().locator('button[data-valeur="none"]').getAttribute('class'), /\bactif\b/);
  assert.equal(await form().locator('input[data-cle="shutterColour"]').isDisabled(), true, 'no shutters: no colour to choose');
  // A passage has no trim (a bay has its balcony).
  await form().locator('.choix-types button').nth(3).click();
  await settle(driven.page, 300);
  assert.notEqual((await titles()).at(-1), 'Habillage');
  await form().locator('.choix-types button').nth(1).click();
  await settle(driven.page, 300);
  // On the ground floor, a balcony is refused: « Individuel » and « Filant » greyed, the reason in their tooltip.
  assert.equal(await form().locator('button[data-valeur="kind:single"]').isDisabled(), true);
  assert.equal(await form().locator('button[data-valeur="kind:running"]').getAttribute('title'), 'Pas de balcon au rez-de-chaussée');
  assert.equal(await form().locator('button[data-valeur="kind:none"]').isDisabled(), false);
});

test('its choices are kept: a surround, closed shutters', async () => {
  await form().locator('input[data-cle="surround"]').check();
  await settle(driven.page, 200);
  await form().locator('button[data-valeur="closed"]').click();
  await settle(driven.page, 200);
  assert.equal(await form().locator('input[data-cle="surround"]').isChecked(), true);
  assert.match(await form().locator('button[data-valeur="closed"]').getAttribute('class'), /\bactif\b/);
  assert.equal(await form().locator('input[data-cle="shutterColour"]').isDisabled(), false);
  assert.equal(await form().locator('input[data-cle="surroundColour"]').isDisabled(), false);
});

test('« À tout le bâtiment » dresses the facades in the 3D preview; one undo takes it all off', async () => {
  const bare = await shot('trim-1-bare.png');
  await form().locator('button[data-valeur="building"]').click();
  await settle(driven.page, 900);
  const dressed = await shot('trim-2-closed-shutters.png');
  // Measured on the preview alone. Real value: 24 % (the six windows' shutters and surrounds, the preview framed
  // again around them). Nothing applied: 0.
  const changed = diffImages(bare, dressed).ratio;
  assert.ok(changed > 0.003, `${(changed * 100).toFixed(3)} % of the preview changed`);
  await driven.page.keyboard.press('Control+z');
  await settle(driven.page, 900);
  const undone = await shot('trim-3-undone.png');
  assert.ok(diffImages(bare, undone).ratio < changed / 20, 'one undo: the facades as they were');
  // Applied again with open shutters, for the screenshot.
  await form().locator('button[data-valeur="open"]').click();
  await settle(driven.page, 200);
  await form().locator('button[data-valeur="building"]').click();
  await settle(driven.page, 900);
  await shot('trim-4-open-shutters.png');
});

test('an opening CHOSEN on the plan has the same « Habillage »: set on it alone, then « À cet étage », one undo', async () => {
  const chosen = driven.page.locator('#batimentFormOuverture');
  // One undo takes the open shutters of the test above off: the facades are bare again.
  await driven.page.keyboard.press('Control+z');
  await settle(driven.page, 900);
  const bare = await shot('trim-5-bare-again.png');
  // The Selection tool, a real click on the first window of the south facade on the plan.
  await driven.page.locator('#batimentOutilSelection').click();
  await settle(driven.page, 300);
  // The panel at its top, as it is when one comes to the plan: the form to come is then far out of sight.
  const toTop = () => driven.page.locator('#batimentSectionAide').evaluate(el => { let p = el.parentElement; while (p && p.scrollHeight <= p.clientHeight) p = p.parentElement; if (p) p.scrollTop = 0; });
  await toTop();
  await settle(driven.page, 300);
  await driven.page.mouse.click(452, 826);
  await settle(driven.page, 600);
  assert.deepEqual(await chosen.locator('.batiment-sous-section > h3').allTextContents(), ['Type', 'Dimensions', 'Habillage']);
  // The panel has scrolled to it: the title of its section is in sight (it stood 1255 px down a 1000 px window).
  const inSight = () => driven.page.locator('#batimentSectionSelection').evaluate(el => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), height: window.innerHeight }; });
  const seen = await inSight();
  assert.ok(seen.top >= 0 && seen.top < seen.height / 2, `the section's top at ${seen.top} px of ${seen.height}`);
  // Scrolled back up by hand, then retouched: the panel does not jump again.
  await toTop();
  await settle(driven.page, 300);
  const up = await inSight();
  assert.ok(up.top > seen.top + 100, `scrolled back up: ${up.top} px`);
  // (Clicked from the page: a click of the driver would scroll the box into view by itself.)
  const toggle = () => chosen.locator('input[data-cle="surround"]').evaluate(el => el.click());
  await toggle();
  await settle(driven.page, 700);
  assert.ok(Math.abs((await inSight()).top - up.top) < 40, 'retouched: the panel stays where the hand left it');
  await toggle();
  await settle(driven.page, 500);
  assert.deepEqual((await chosen.locator('button[data-valeur]').allTextContents()).map(t => t.trim()).slice(-2), ['À cet étage', 'À tout le bâtiment']);
  // Closed shutters on THIS window: the preview changes.
  await chosen.locator('button[data-valeur="closed"]').click();
  await settle(driven.page, 900);
  const one = await shot('trim-6-one-window.png');
  const alone = diffImages(bare, one).ratio;
  assert.ok(alone > 0.0005, `${(alone * 100).toFixed(3)} % of the preview changed for one window`);
  // « À cet étage »: the other facade windows follow. Real values: 11.4 % of the preview for one window (the
  // preview is framed again), 18.3 % for the level.
  await chosen.locator('button[data-valeur="level"]').click();
  await settle(driven.page, 900);
  const level = diffImages(bare, await shot('trim-7-level.png')).ratio;
  assert.ok(level > alone * 1.3, `the level (${(level * 100).toFixed(3)} %) against one window (${(alone * 100).toFixed(3)} %)`);
  await driven.page.keyboard.press('Control+z');
  await settle(driven.page, 900);
  assert.ok(diffImages(one, await shot('trim-8-undone.png')).ratio < alone / 5, 'one undo: this window alone again');
});

test('nothing was thrown in the page', () => {
  assert.deepEqual(driven.errors, []);
});
