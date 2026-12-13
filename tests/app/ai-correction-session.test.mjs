// Covers a whole correction session of an AI, in the real application, on a real place replayed offline (the
// Place de la Comédie, tests/fixtures/places/), through the tools the AI calls: it reads the Scene and a
// building, corrects the building (levels, windows, finish), the ground and the objects, adds an object, reads
// the guide; then the journal holds ONE change per writing call with its label in both languages, ONE Ctrl+Z
// undoes ONE call, and a refusal followed by « Validate » gives the building back byte for byte as the import
// made it, the rest of the session kept. The stores are simulated (nothing leaves the computer).
// Excludes: what each tool decides (tests/mcp-*.test.mjs, tests/building-corrections.test.mjs,
// tests/scene-corrections.test.mjs), the review's window (tests/app/ai-review.test.mjs), the stores' tools
// (tests/app/ai-stores.test.mjs), the photos (none is recorded). Run with `npm run test:app`.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchApp, settle } from '../../tools/app-driver.mjs';
import { importPlace } from '../../tools/record-place.mjs';
import { PLACES, placeDir } from '../fixtures/places/places.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('a correction session of an AI, on the Place de la Comédie replayed', () => {
  let driven, page, sid, A, facadeId, tree, zoneId, beforeA, beforeScene, benches0;
  const text = (r) => r.content.filter(p => p.type === 'text').map(p => p.text).join('\n');
  const journal = () => page.evaluate(async (sid) => (await import('./mcp-link.js')).aiReview.changes(sid), sid);
  const objectJson = (id) => page.evaluate(async ({ sid, id }) => {
    const { S } = await import('./state.js');
    return JSON.stringify(S.scenes.find(s => s.id === sid).pages[0].objects.find(o => o.id === id) || null);
  }, { sid, id });
  const sceneJson = () => page.evaluate(async (sid) => {
    const { S } = await import('./state.js');
    return JSON.stringify(S.scenes.find(s => s.id === sid).pages[0].objects);
  }, sid);
  const countModels = (file) => page.evaluate(async ({ sid, file }) => {
    const { S } = await import('./state.js');
    return S.scenes.find(s => s.id === sid).pages[0].objects.filter(o => JSON.stringify(o).includes(file)).length;
  }, { sid, file });
  /** A tool that writes: it must succeed and add exactly ONE change to the journal. */
  const write = async (tool, args) => {
    const n = (await journal()).length;
    const r = await driven.mcp(tool, { scene_id: sid, ...args });
    assert.ok(!r.isError, `${tool}: ${text(r)}`);
    await settle(page, 300);
    assert.equal((await journal()).length, n + 1, `${tool} is one change in the review`);
    return r;
  };

  before(async () => {
    driven = await launchApp({ tape: `replay:${join(ROOT, placeDir('comedie'))}`, env: { STORYBOARD_SIMULER_STORE: '1' } });
    page = driven.page;
    await settle(page, 1000);
    sid = (await importPlace(driven, PLACES.comedie, { timeoutMs: 180000 })).id;
    await settle(page, 800);
    beforeScene = await sceneJson();
  });
  after(async () => { if (driven) await driven.close(); });

  test('the AI reads the guide first: the whole text, no change, no cost to the Scene', async () => {
    const r = await driven.mcp('correction_guide', {});
    assert.ok(!r.isError);
    const t = text(r);
    assert.match(t, /^# Correcting an imported Scene/);
    for (const part of ['order', 'looking', 'counting', 'review']) assert.match(t, new RegExp(`\\(${part}\\)`));
    assert.ok(t.length > 6000 && t.length < 12000, `${t.length} characters`);
    assert.equal((await journal()).length, 0, 'reading is not a change');
    assert.equal(await sceneJson(), beforeScene);
    const one = await driven.mcp('correction_guide', { topic: 'stop' });
    assert.match(text(one), /^## When to stop \(stop\)/);
    const { tools } = await driven.mcp(null);
    assert.ok(tools.some(x => x.name === 'correction_guide'), 'the tool is listed to the client');
  });

  test('the AI reads the Scene, then a building: its levels, its facades, what each looks at', async () => {
    const s = (await driven.mcp('read_scene', { scene_id: sid })).structuredContent;
    assert.ok(s.building_list.length >= 28 && s.zone_list.length >= 5);
    const tall = s.building_list.filter(b => b.levels >= 3);
    assert.ok(tall.length, 'a building of three levels or more');
    // A building with a facade on a street or a square that already has windows.
    for (const b of tall) {
      const bld = (await driven.mcp('read_building', { scene_id: sid, building_id: b.id })).structuredContent;
      const f = bld.facades.find(x => !x.minor && x.length_m >= 6 && x.openings > 2 && ['zone', 'path'].includes(x.looks_at.kind));
      if (f) { A = b.id; facadeId = f.id; break; }
    }
    assert.ok(A, 'a building with a dressed facade on a street');
    tree = s.object_list.find(o => o.type === 'arbre' && o.height_m > 5);
    assert.ok(tree, 'a tree taller than 5 m');
    zoneId = s.zone_list[0].id;
    benches0 = await countModels('banc-1.glb');
    beforeA = await objectJson(A);
    assert.equal((await journal()).length, 0, 'reading is not a change');
  });

  test('the AI corrects the building: levels, then windows on a facade, then the finish: one change each', async () => {
    const levels = (await driven.mcp('read_building', { scene_id: sid, building_id: A })).structuredContent.levels.filter(l => l.index >= 0);
    assert.ok(levels.length >= 3);
    const r1 = await write('set_building', { building_id: A, levels: { heights_m: [4.6, 3.8] } });
    assert.match(text(r1), /levels/);
    const after = (await driven.mcp('read_building', { scene_id: sid, building_id: A })).structuredContent;
    assert.equal(after.levels.filter(l => l.index >= 0).length, 2, 'two levels now');
    const f = after.facades.find(x => x.id === facadeId);
    assert.ok(f && f.length_m >= 6, 'the facade is still there under the same id');
    const r2 = await write('set_openings', { building_id: A, facades: [facadeId], windows: { bays: 3, width_m: 1.3, height_m: 2.4, sill_m: 0.9 } });
    assert.match(text(r2), /3/);
    const bays = (await driven.mcp('read_building', { scene_id: sid, building_id: A })).structuredContent.facades.find(x => x.id === facadeId);
    assert.equal(bays.bays, 3, 'three bays on the facade, as laid');
    await write('set_building', { building_id: A, facade: { material: 'pierre', colour: '#cdbf9f' } });
    assert.notEqual(await objectJson(A), beforeA);
  });

  test('the AI corrects the ground and the trees, and adds a bench: one change each', async () => {
    await write('set_ground', { ids: [zoneId], material: 'pierre', colour: '#cfc8b8' });
    await write('edit_objects', { edits: [{ ids: [tree.id], height_m: 4.5 }] });
    const r = await write('add_object', { model: 'bank--banc-1.glb', at: [{ x: 4, z: 6 }] });
    assert.match(text(r), /bench|banc/i);
    const read = (await driven.mcp('read_scene', { scene_id: sid })).structuredContent;
    const t = read.object_list.find(o => o.id === tree.id);
    assert.equal(t.height_m, 4.5);
    assert.ok(Math.abs(t.x - tree.x) < 0.11 && Math.abs(t.z - tree.z) < 0.11, 'the foot of the tree stays where it stood');
    assert.equal(await countModels('banc-1.glb'), benches0 + 1);
  });

  test('the AI reads the guide again before it reports: still no change', async () => {
    const n = (await journal()).length;
    const r = await driven.mcp('correction_guide', { topic: 'review' });
    assert.ok(!r.isError);
    assert.equal((await journal()).length, n);
  });

  test('the journal: six changes, one per call, each with its words in English and in French, grouped', async () => {
    const list = await journal();
    assert.equal(list.length, 6);
    for (const c of list) {
      assert.ok(c.label.en && c.label.fr, `a label in both languages: ${JSON.stringify(c.label)}`);
      assert.ok(!c.refused);
    }
    assert.deepEqual(list.slice(0, 3).map(c => c.group), [list[0].group, list[0].group, list[0].group], 'the three on the building share its group');
    assert.notEqual(list[3].group, list[0].group);
    assert.match(list[0].label.en, /levels/);
    assert.match(list[0].label.fr, /niveaux/);
    assert.match(list[1].label.en, /[Ww]indows/);
    assert.match(list[1].label.fr, /[Ff]en[êe]tres/);
    assert.match(list[4].label.fr, /arbre|mètres|m\b/);
    const banner = await page.evaluate(() => document.getElementById('aiReviewBannerText').textContent);
    assert.equal(banner, 'Your AI changed this Scene: 6 changes to review');
  });

  test('one Ctrl+Z undoes ONE call (the bench), and its line leaves the review', async () => {
    await page.keyboard.press('Control+z');
    await settle(page, 500);
    assert.equal(await countModels('banc-1.glb'), benches0, 'the bench is gone');
    const list = await journal();
    assert.equal(list.length, 5);
    assert.equal(list[4].label.en.includes('bench'), false);
    const t = (await driven.mcp('read_scene', { scene_id: sid })).structuredContent.object_list.find(o => o.id === tree.id);
    assert.equal(t.height_m, 4.5, 'the call before it stands');
  });

  test('a refusal then « Validate »: the building is back byte for byte, the rest of the session stays', async () => {
    const list = await journal();
    const changed = await page.evaluate(async ({ sid, id }) => (await import('./mcp-link.js')).aiReview.mark(id, true, sid), { sid, id: list[0].id });
    assert.equal(changed.length, 3, 'refusing the first change refuses the two that stood on it');
    assert.notEqual(await objectJson(A), beforeA, 'a mark undoes nothing yet');
    const counts = await page.evaluate(async (sid) => (await import('./mcp-link.js')).aiReview.counts(sid), sid);
    assert.deepEqual(counts, { kept: 2, refused: 3, downloads: 0 });
    await page.evaluate(async (sid) => (await import('./mcp-link.js')).aiReview.validate(sid), sid);
    await settle(page, 1000);
    assert.equal(await objectJson(A), beforeA, 'the building as the import made it');
    const read = (await driven.mcp('read_scene', { scene_id: sid })).structuredContent;
    assert.equal(read.object_list.find(o => o.id === tree.id).height_m, 4.5, 'the trees stay corrected');
    assert.equal(read.zone_list.find(z => z.id === zoneId).ground, 'pierre', 'the ground stays corrected');
    assert.equal((await page.evaluate(() => document.getElementById('aiReviewBanner').hidden)), true, 'the banner goes away with the validation');
  });
});
