// Covers a café terrace in the real application, on the place de la Comédie replayed offline: the terraces
// are laid as groups of objects, the list of Elements shows each under its header, and the header's gestures
// handle the whole group: selected, dragged (every member by the same ground vector), turned from its menu,
// taken apart, deleted, each undone in one step.
// Excludes: how a terrace looks (looked at on screenshots, APP_SHOTS_DIR). Run with `npm run test:app`.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchApp, settle } from '../../tools/app-driver.mjs';
import { importPlace } from '../../tools/record-place.mjs';
import { PLACES, placeDir } from '../fixtures/places/places.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = process.env.APP_SHOTS_DIR || null;
let driven, scene;

/** The groups of the Scene's page: { id: { label, n, selected, members: [[x, z, rotY]…] } }. */
const groups = () => driven.page.evaluate(async () => {
  const { S, currentPage } = await import('./state.js');
  const out = {};
  for (const o of currentPage().objects) {
    if (!o.groupId) continue;
    const g = (out[o.groupId] = out[o.groupId] || { label: o.groupLabel, n: 0, members: [], types: {} });
    g.n++; g.members.push([o.wxFloor, o.wzFloor, o.rotY || 0]); g.types[o.objType] = (g.types[o.objType] || 0) + 1;
  }
  return { groups: out, selected: S.selectedGroupId, selectedId: S.selectedId, objects: currentPage().objects.length };
});
const header = (id) => driven.page.locator(`.piece-group-header[data-group-id="${id}"]`);
const shot = async (name) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, name), await driven.page.screenshot({ animations: 'disabled' }));
};
/** The Scene's Panel selected again (an undo gives back the selection of before, often none): the list shows its Elements. */
const showList = () => driven.page.evaluate(async () => {
  const { S, currentPage } = await import('./state.js');
  const { drawCurrentPage } = await import('./draw.js');
  if (!S.selectedGroupId) { S.selectedId = currentPage().objects.find(o => o.type === 'panel').id; drawCurrentPage(); }
});
const undo = async () => { await driven.page.keyboard.press('Control+z'); await settle(driven.page, 300); await showList(); await settle(driven.page, 200); };

before(async () => {
  driven = await launchApp({ tape: `replay:${join(ROOT, placeDir('comedie'))}`, env: { STORYBOARD_SIMULER_STORE: '1' }, lang: 'fr', size: '1600x1000' });
  await settle(driven.page, 1000);
  scene = await importPlace(driven, PLACES.comedie, { timeoutMs: 180000 });
  await settle(driven.page, 1500);
});
after(async () => { if (driven) await driven.close(); });

test('the cafés with seats outside have their terrace: tables for two, chairs, a parasol for two tables', async () => {
  const g = Object.values((await groups()).groups);
  // Real values: 5 terraces (Café Riche, Les Trois Grâces, Pizza Papa: 8 tables each; Yam's 4; McDonald's 3).
  assert.ok(g.length >= 4, `${g.length} terraces`);
  for (const t of g) {
    assert.match(t.label, /^Terrasse, /);
    assert.ok(t.types.table >= 1 && t.types.chaise === 2 * t.types.table, `${t.label}: ${JSON.stringify(t.types)}`);
    assert.ok((t.types.parasol || 0) <= Math.ceil(t.types.table / 2));
  }
  assert.ok(g.some(t => t.label === 'Terrasse, Café Riche' && t.types.table === 8 && t.types.parasol === 4));
});

test('the list shows each terrace under its header; a click selects the whole group', async () => {
  const { groups: g } = await groups();
  const id = Object.keys(g).find(k => g[k].label === 'Terrasse, Café Riche');
  await header(id).scrollIntoViewIfNeeded();
  await header(id).click();
  await settle(driven.page, 400);
  const after1 = await groups();
  assert.equal(after1.selected, id);
  assert.match(await header(id).getAttribute('class'), /\bactive\b/);
  await shot('terrace-1-selected.png');
});

test('dragged in the Scene, every member moves by the same ground vector; one undo puts it back', async () => {
  const before1 = await groups();
  const id = before1.selected;
  const box = await driven.page.locator('#board').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await driven.page.mouse.move(cx, cy);
  await driven.page.mouse.down();
  await driven.page.mouse.move(cx + 40, cy + 10, { steps: 4 });
  await driven.page.mouse.move(cx + 80, cy + 20, { steps: 4 });
  await driven.page.mouse.up();
  await settle(driven.page, 400);
  const moved = await groups();
  const a = before1.groups[id].members, b = moved.groups[id].members;
  const dx = b[0][0] - a[0][0], dz = b[0][1] - a[0][1];
  assert.ok(Math.hypot(dx, dz) > 0.5, `the terrace moved by ${Math.hypot(dx, dz).toFixed(2)} m`);
  for (let i = 0; i < a.length; i++) {
    assert.ok(Math.abs(b[i][0] - a[i][0] - dx) < 0.01 && Math.abs(b[i][1] - a[i][1] - dz) < 0.01, `member ${i} by the same vector`);
    assert.equal(b[i][2], a[i][2], 'facing as before');
  }
  assert.equal(moved.selected, id, 'still selected after the drag');
  await shot('terrace-2-moved.png');
  await undo();
  assert.deepEqual((await groups()).groups[id].members, a);
});

test('its menu turns it about its middle (15° a click), in one undo step each', async () => {
  const { groups: g } = await groups();
  const id = Object.keys(g).find(k => g[k].label === 'Terrasse, Café Riche');
  const a = g[id].members;
  for (let k = 0; k < 2; k++) {
    // The list is rebuilt by each change: the header is brought back into view first (a scroll closes menus).
    await header(id).scrollIntoViewIfNeeded();
    await settle(driven.page, 200);
    await header(id).click({ button: 'right' });
    await driven.page.locator('#ctxGroupTurnRight').click();
    await settle(driven.page, 300);
    assert.equal(await driven.page.locator('#groupContextMenu').isVisible(), false, 'the menu closes on its choice');
  }
  const b = (await groups()).groups[id].members;
  const mid = (m) => m.reduce((s, p) => [s[0] + p[0] / m.length, s[1] + p[1] / m.length], [0, 0]);
  const ma = mid(a), mb = mid(b);
  assert.ok(Math.hypot(ma[0] - mb[0], ma[1] - mb[1]) < 0.02, 'about its middle');
  for (let i = 0; i < a.length; i++) {
    assert.ok(Math.abs(Math.abs(b[i][2] - a[i][2]) - Math.PI / 6) < 1e-6, 'each member turned by 30°');
    const ra = Math.hypot(a[i][0] - ma[0], a[i][1] - ma[1]), rb = Math.hypot(b[i][0] - mb[0], b[i][1] - mb[1]);
    assert.ok(Math.abs(ra - rb) < 0.02, 'at the same distance from the middle');
  }
  await shot('terrace-3-turned.png');
  await undo(); await undo();
  const back = (await groups()).groups[id].members;
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(back[i][0] - a[i][0]) < 0.01 && Math.abs(back[i][2] - a[i][2]) < 1e-6);
});

test('« Dissocier » leaves the objects, without their group; « Supprimer la terrasse » removes them all', async () => {
  const start = await groups();
  const ids = Object.keys(start.groups);
  const [first, second] = ids;
  await header(first).scrollIntoViewIfNeeded();
  await header(first).click({ button: 'right' });
  assert.match(await driven.page.locator('#ctxGroupDelete').textContent(), /Supprimer la terrasse/);
  await driven.page.locator('#ctxGroupDissolve').click();
  await settle(driven.page, 300);
  const apart = await groups();
  assert.ok(!(first in apart.groups));
  assert.equal(apart.objects, start.objects, 'no object lost');
  await header(second).scrollIntoViewIfNeeded();
  await header(second).click({ button: 'right' });
  await driven.page.locator('#ctxGroupDelete').click();
  await settle(driven.page, 300);
  const gone = await groups();
  assert.ok(!(second in gone.groups));
  assert.equal(gone.objects, start.objects - start.groups[second].n);
  await undo();
  assert.equal((await groups()).objects, start.objects, 'one undo brings the terrace back');
});

test('the Delete key removes the selected terrace, and only it', async () => {
  const start = await groups();
  const id = Object.keys(start.groups)[0];
  await header(id).scrollIntoViewIfNeeded();
  await header(id).click();
  await settle(driven.page, 200);
  assert.equal((await groups()).selected, id);
  await driven.page.keyboard.press('Delete');
  await settle(driven.page, 300);
  const end = await groups();
  assert.equal(end.objects, start.objects - start.groups[id].n);
  assert.equal(end.selected, null);
});

test('nothing was thrown in the page', () => {
  assert.deepEqual(driven.errors, []);
  assert.ok(scene.objects > 100, `${scene.objects} objects in the Scene`);
});
