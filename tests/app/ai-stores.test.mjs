// Covers the AI's store tools in the real application, on a real place replayed offline (Eguisheim,
// tests/fixtures/places/), with the stores SIMULATED (STORYBOARD_SIMULER_STORE: recorded answers, no request, no
// download): the searches go through the real IPC and the real normalisers; a download answers « simulation » and
// leaves nothing; a texture the user owned (written in the driven Projects folder) is laid by set_ground and
// survives a refused change and « Validate »; and the deletion « Validate » carries out is run on the application's
// own libraries (a texture folder and a model file written in the driven folder): gone from disk, from the
// registry, from the Scene's credits; what the user owned before, and what another object still uses, kept.
// Excludes: a real download (no network by design: the user's own trial), the Sketchfab account (not connected here),
// the decisions (tests/ai-store-rules.test.mjs, tests/mcp-store-tools.test.mjs). Run with `npm run test:app`.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { mkdirSync, writeFileSync, copyFileSync, existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { launchApp, settle } from '../../tools/app-driver.mjs';
import { importPlace } from '../../tools/record-place.mjs';
import { PLACES, placeDir } from '../fixtures/places/places.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const BIB = require('../../electron/bibliotheque/bibliotheque-textures.js');
const PH = require('../../electron/bibliotheque/store-textures-polyhaven.js');
const catalogue = PH.catalogueNormalise(JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'polyhaven-textures.json'), 'utf8')));
const polyhaven = (id) => catalogue.find(e => e.r.id === id).r;

describe('the AI\'s store tools, on Eguisheim replayed, the stores simulated', () => {
  let driven, page, sid, zoneId;
  const text = (r) => r.content[0].text;
  const scene = () => page.evaluate(async (sid) => {
    const { S } = await import('./state.js');
    const o = S.scenes.find(s => s.id === sid).pages[0].objects;
    return { zones: o.filter(x => x.type === 'tracé' && x.tracéType === 'terrain').map(x => [x.id, x.terrainType]), credits: (o.find(x => x.type === 'panel').creditsDuLieu || []).slice() };
  }, sid);
  /** A texture written in the driven « My textures » as the application's own store files one. */
  const fileTexture = (id) => {
    const entry = BIB.entreeTexture(polyhaven(id), { resolution: '1k', cartes: ['couleur'], cuisson: { fichier: 'grain.png', teinte: '#8a8a8a', nature: 'couleur', raccordVisible: false } });
    const root = join(driven.dir, 'Projets', BIB.DOSSIER);
    mkdirSync(join(root, entry.dossier), { recursive: true });
    copyFileSync(join(ROOT, 'assets', 'textures', 'bitume.png'), join(root, entry.dossier, 'grain.png'));
    const file = join(root, BIB.FICHIER);
    const lib = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : BIB.vide();
    writeFileSync(file, JSON.stringify(BIB.ajouter(lib, entry)));
    return entry;
  };
  const library = () => page.evaluate(async () => (await window.storyboarderAPI.texturesMes()).map(t => t.dossier));

  before(async () => {
    driven = await launchApp({ tape: `replay:${join(ROOT, placeDir('eguisheim'))}`, env: { STORYBOARD_SIMULER_STORE: '1' } });
    page = driven.page;
    await settle(page, 1000);
    sid = (await importPlace(driven, PLACES.eguisheim, { timeoutMs: 180000 })).id;
    await settle(page, 800);
    zoneId = (await scene()).zones[0][0];
  });
  after(async () => { if (driven) await driven.close(); });

  test('search_textures reads the recorded catalogues through the real IPC; nothing is downloaded or written', async () => {
    const before = JSON.stringify(await scene());
    const r = await driven.mcp('search_textures', { query: 'brick' });
    assert.ok(!r.isError, text(r));
    const ids = r.structuredContent.results.map(f => `${f.source}:${f.id}`);
    assert.ok(ids.includes('polyhaven:brick_wall_001'), ids.join());
    assert.match(text(r), /polyhaven:brick_wall_001 "Brick Wall 001": usages muret, mur-ext, mur-int/);
    const serving = await driven.mcp('search_textures', { query: 'snow', use: 'route', source: 'polyhaven' });
    assert.deepEqual(serving.structuredContent.results.map(f => f.id).sort(), ['asphalt_snow', 'snow_02']);
    assert.equal(JSON.stringify(await scene()), before);
    assert.deepEqual(await library(), []);
  });

  test('use_texture: the simulated store downloads nothing, and says so; nothing is declared, credited or written', async () => {
    const before = JSON.stringify(await scene());
    const r = await driven.mcp('use_texture', { scene_id: sid, source: 'polyhaven', id: 'asphalt_snow', for: 'sol' });
    assert.equal(r.isError, true);
    assert.match(text(r), /Could not download the texture "Asphalt Snow"\. The application runs against recorded store answers/);
    assert.equal(JSON.stringify(await scene()), before);
    assert.deepEqual(await library(), []);
    const counts = await page.evaluate(async (sid) => (await import('./mcp-link.js')).aiReview.counts(sid), sid);
    assert.deepEqual(counts, { kept: 0, refused: 0, downloads: 0 });
  });

  test('search_models without a Sketchfab account: the bundled models, and the answer says why not more', async () => {
    const r = await driven.mcp('search_models', { query: 'bench' });
    assert.ok(!r.isError, text(r));
    assert.ok(r.structuredContent.results.length >= 1 && r.structuredContent.results.every(f => f.source === 'bank'));
    assert.match(text(r), /Sketchfab account is not connected/);
    const u = await driven.mcp('use_model', { scene_id: sid, id: 'whatever' });
    assert.equal(u.isError, true);
    assert.match(text(u), /call search_models first/);
  });

  test('a texture the user owned is taken with no download, credited once, laid by set_ground; refused and validated, it is never deleted', async () => {
    fileTexture('asphalt_snow');
    assert.deepEqual(await library(), ['polyhaven-asphalt_snow']);
    const search = await driven.mcp('search_textures', { query: 'asphalt', use: 'sol' });
    assert.equal(search.structuredContent.results[0].texture_id, 'tex:polyhaven-asphalt_snow');
    assert.equal(search.structuredContent.results[0].owned, true);
    const zoneBefore = (await scene()).zones.find(z => z[0] === zoneId)[1];
    const use = await driven.mcp('use_texture', { scene_id: sid, source: 'polyhaven', id: 'asphalt_snow', for: 'sol' });
    assert.ok(!use.isError, text(use));
    assert.equal(use.structuredContent.downloaded, false);
    assert.equal((await scene()).credits.filter(l => l.includes('Asphalt Snow')).length, 1);
    await driven.mcp('use_texture', { scene_id: sid, source: 'polyhaven', id: 'asphalt_snow' });
    assert.equal((await scene()).credits.filter(l => l.includes('Asphalt Snow')).length, 1, 'credited once');
    const set = await driven.mcp('set_ground', { scene_id: sid, ids: [zoneId], material: 'tex:polyhaven-asphalt_snow' });
    assert.ok(!set.isError, text(set));
    assert.equal((await scene()).zones.find(z => z[0] === zoneId)[1], 'tex:polyhaven-asphalt_snow');
    // The review: one change, no download to delete; refused and validated, the Zone is back and the texture stays.
    const review = await page.evaluate(async (sid) => {
      const { aiReview } = await import('./mcp-link.js');
      const [c] = aiReview.changes(sid);
      aiReview.mark(c.id, true, sid);
      return { counts: aiReview.counts(sid), downloads: c.downloads };
    }, sid);
    assert.deepEqual(review, { counts: { kept: 0, refused: 1, downloads: 0 }, downloads: [] });
    const done = await page.evaluate(async (sid) => (await import('./mcp-link.js')).aiReview.validate(sid), sid);
    assert.deepEqual(done, { restored: 1, deleted: [] });
    assert.equal((await scene()).zones.find(z => z[0] === zoneId)[1], zoneBefore);
    assert.deepEqual(await library(), ['polyhaven-asphalt_snow'], 'the user\'s texture is still there');
  });

  test('what « Validate » deletes is deleted by the application\'s own gestures; what is still used, or was the user\'s, is not', async () => {
    fileTexture('snow_02');
    const model = Array.from(readFileSync(join(ROOT, 'tests', 'fixtures', 'pave-1m75.glb')));
    const out = await page.evaluate(async ({ sid, zoneId, model }) => {
      const api = window.storyboarderAPI;
      const { S } = await import('./state.js');
      const { aiDownloads } = await import('./mcp-stores-link.js');
      const { chargerTexturesUtilisateur } = await import('./textures-utilisateur.js');
      const { GROUND_TYPE_DEFS } = await import('./constants.js');
      await chargerTexturesUtilisateur(api, null);
      await api.writeModelFile('AI test bench.glb', new Uint8Array(model));
      const d = aiDownloads(() => {});
      const objects = S.scenes.find(s => s.id === sid).pages[0].objects;
      const panel = objects.find(o => o.type === 'panel');
      const tex = { kind: 'texture', id: 'tex:polyhaven-snow_02' }, mod = { kind: 'model', id: 'AI test bench.glb' };
      panel.creditsDuLieu = [...(panel.creditsDuLieu || []), '"Snow 02" by Rob Tuytel, CC0, Poly Haven'];
      const r = { registered: GROUND_TYPE_DEFS.some(g => g.id === tex.id) };
      // Used by an object nobody journaled: kept. Not used: not kept.
      r.keepFree = [d.keep(tex, [], sid), d.keep(mod, [], sid)];
      const zone = objects.find(o => o.id === zoneId);
      const was = zone.terrainType;
      zone.terrainType = tex.id;
      const obj = { id: 'ai-test-obj', type: 'objet3d', objType: 'modele', modelFile: mod.id, name: 'Bench' };
      objects.push(obj);
      r.keepUsed = [d.keep(tex, [], sid), d.keep(mod, [], sid)];
      r.keepJournaled = [d.keep(tex, [zoneId], sid), d.keep(mod, ['ai-test-obj'], sid)];
      r.uses = [d.uses(zone, tex), d.uses(zone, mod), d.uses(obj, mod)];
      // Then nothing uses them: deleted, with their credit lines.
      zone.terrainType = was;
      objects.splice(objects.indexOf(obj), 1);
      panel.creditsDuLieu.push('"AI test bench" by Ann, CC0, Sketchfab');
      await d.remove([tex, mod], sid);
      r.after = { textures: (await api.texturesMes()).map(t => t.dossier), models: (await api.listModelFiles()).filter(f => f.startsWith('AI test')), registered: GROUND_TYPE_DEFS.some(g => g.id === tex.id), credits: panel.creditsDuLieu.filter(l => l.includes('Snow 02')) };
      return r;
    }, { sid, zoneId, model });
    assert.equal(out.registered, true, 'the texture was registered with the Ground');
    assert.deepEqual(out.keepFree, [false, false]);
    assert.deepEqual(out.keepUsed, [true, true]);
    assert.deepEqual(out.keepJournaled, [false, false], 'the journal\'s own objects do not count');
    assert.deepEqual(out.uses, [true, false, true]);
    assert.deepEqual(out.after.textures, ['polyhaven-asphalt_snow'], 'the user\'s texture stays, the AI\'s is gone from disk');
    assert.deepEqual(out.after.models, []);
    assert.equal(out.after.registered, false, 'and from the Ground\'s menu');
    assert.deepEqual(out.after.credits, [], 'and its credit from the Scene');
    assert.ok(!existsSync(join(driven.dir, 'Projets', BIB.DOSSIER, 'polyhaven-snow_02')));
    assert.ok(existsSync(join(driven.dir, 'Projets', BIB.DOSSIER, 'polyhaven-asphalt_snow')));
    assert.deepEqual(driven.errors.filter(e => /ai-downloads|mcp-stores/.test(String(e))), []);
  });
});
