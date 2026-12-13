/**
 * tests/mcp-store-tools.test.mjs: the tools that fetch from the stores (search_textures, use_texture, search_models,
 * use_model, src/mcp-store-tools.js) on a real Scene (tests/helpers/ground-scene.mjs), with a stand-in for the stores'
 * gestures (deps.stores) that serves the REAL normalised results of recorded answers (tests/fixtures: Poly Haven,
 * ambientCG, Sketchfab) and the library's real entry format, and the REAL journal wrapper (src/ai-changes.js) around
 * set_ground and add_object: what « Validate » deletes, what it never does. No network, no download: the stand-in files
 * a fictitious texture or model in memory. The decisions are in tests/ai-store-rules.test.mjs.
 */
import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { groundScene, newObject } from './helpers/ground-scene.mjs';

const require = createRequire(import.meta.url);
const PH = require('../electron/bibliotheque/store-textures-polyhaven.js');
const ACG = require('../electron/bibliotheque/store-textures-ambientcg.js');
const SK = require('../electron/bibliotheque/store-sketchfab.js');
const BIB = require('../electron/bibliotheque/bibliotheque-textures.js');
const fixture = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8'));

const { handleMessage } = await import('../src/mcp-protocol.js');
const { makeTools } = await import('../src/mcp-tools.js');
const { makeAiChangeRunner } = await import('../src/ai-changes.js');
const { installerTexturesUtilisateur } = await import('../src/textures-utilisateur.js');
const { holds, citedElsewhere, STORE_CAPS } = await import('../src/ai-store-rules.js');
const { bankModels } = await import('../src/scene-corrections.js');

const call = (tools, name, args) => handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { tools, serverInfo: { name: 'storyboarder', version: 't' } });
const text = (r) => r.result.content[0].text;
const clone = (v) => JSON.parse(JSON.stringify(v));

/** What Poly Haven and ambientCG recorded, plus synthetic textures for the caps (same shape, normalised by the same code). */
const PH_CATALOGUE = PH.catalogueNormalise(fixture('polyhaven-textures.json'));
const ACG_RESULTS = ACG.pageDepuis(fixture('ambientcg-textures.json'), {}).resultats;
const SYNTHETIC = Array.from({ length: 9 }, (_, i) => ({ ...PH_CATALOGUE[0].r, id: `slab_${i}`, nom: `Slab ${i}`, usages: ['sol', 'route'], mots: ['slab'] }));
/** A Sketchfab result as the store normalises it, fit for the rules (the recorded ones are too heavy). */
const SKETCHFAB = SK.pageNormalisee(fixture('sketchfab-recherche.json')).resultats;
const fitModel = (o = {}) => ({ ...SKETCHFAB[0], id: 'bench1', nom: 'Park Bench', poids: 2e6, details: { ...SKETCHFAB[0].details, faces: 4000, anime: false }, licence: { code: 'cc0', libelle: 'CC0', url: null, attribution: false }, auteur: { nom: 'Ann', url: null }, ...o });

/**
 * A fresh Scene, the REAL journal wrapper around it, the tools, and the stores' stand-in. `calls` records each
 * `deps.change` meta; `w.library` is « My textures » (real entries), `w.files` « My models », `w.removed` what « Validate » deleted.
 */
function world({ owned = [], ownedFiles = [], connected = true, sketchfab = [fitModel()], noGrain = false } = {}){
  const g = groundScene();
  const w = { ...g, library: owned.map(clone), files: new Set(ownedFiles), removed: [], downloaded: [], searched: [], calls: [], stack: [], fail: null, failModel: null,
    connected, sketchfab, others: [], tomes: [], ownedByResult: new Map() };
  installerTexturesUtilisateur(w.library);
  w.scenes = () => [g.scene, ...w.others];
  const catalogue = [...PH_CATALOGUE.map(e => e.r), ...SYNTHETIC];
  w.stores = {
    textures: {
      owned: async () => { installerTexturesUtilisateur(w.library); return w.library.map(clone); },
      search: async ({ source, text, usage }) => {
        w.searched.push({ source, text, usage });
        if (w.fail === 'search') return { erreur: 'reseau' };
        if (source === 'polyhaven') return { resultats: PH.pageLocale(catalogue.map(r => ({ r, telechargements: 0, date: 0 })), { texte: text, usage }).resultats };
        const words = String(text).toLowerCase().split(/\s+/);
        return { resultats: ACG_RESULTS.filter(r => (!usage || r.usages.includes(usage)) && words.every(x => r.nom.toLowerCase().includes(x))) };
      },
      download: async (source, id) => {
        w.downloaded.push(`${source}:${id}`);
        if (w.fail) return { erreur: w.fail };
        const r = source === 'polyhaven' ? catalogue.find(x => x.id === id) : ACG_RESULTS.find(x => x.id === id);
        if (!r) return { erreur: 'reponse' };
        const entree = BIB.entreeTexture(r, { resolution: '1k', cartes: ['couleur', 'normal'], cuisson: noGrain ? null : { fichier: 'grain.png', teinte: '#8a8a8a', nature: 'couleur', raccordVisible: false } });
        w.library.push(entree);
        installerTexturesUtilisateur(w.library);
        return { entree: clone(entree) };
      },
    },
    models: {
      connected: async () => w.connected,
      search: async ({ text }) => { w.searched.push({ source: 'sketchfab', text }); return w.failModel === 'search' ? { erreur: 'reseau' } : { resultats: w.sketchfab.map(clone) }; },
      owned: async (r) => w.ownedByResult.get(r.id) || null,
      download: async (r) => {
        w.downloaded.push(`sketchfab:${r.id}`);
        if (w.failModel) return { ok: false, erreur: w.failModel };
        const file = `${r.nom}.glb`;
        w.files.add(file); w.ownedByResult.set(r.id, file);
        return { ok: true, fichier: file };
      },
    },
  };
  const objects = g.objects;
  w.runner = makeAiChangeRunner({
    sceneObjects: (id) => (id === g.scene.id ? objects : null),
    sceneName: () => g.scene.name,
    busy: () => w.busy || null,
    open: async () => {},
    view: () => null,
    image: async () => null,
    snapshot: () => w.stack.push(JSON.stringify(objects)),
    dropSnapshot: () => w.stack.pop(),
    undoDepth: () => w.stack.length,
    undoStack: () => w.stack,
    render: () => {},
    downloads: {
      uses: (state, d) => holds(state, d),
      keep: (d, ids, sceneId) => citedElsewhere({ scenes: w.scenes(), tomes: w.tomes }, sceneId, ids).has(d.id),
      remove: async (list, sceneId) => {
        w.removedFor = sceneId;
        for (const d of list) {
          w.removed.push(d);
          if (d.kind === 'texture') w.library = w.library.filter(e => `tex:${e.dossier}` !== d.id);
          else w.files.delete(d.id);
        }
        installerTexturesUtilisateur(w.library);
      },
    },
    changed: () => {},
  });
  w.tools = makeTools({
    scenes: w.scenes,
    ownedModels: async () => [...w.files],
    newObject,
    change: async (s, meta, apply) => { w.calls.push(meta); return w.runner.change(s, meta, apply); },
    noteDownload: (s, d) => w.runner.noteDownload(s.id, d),
    downloadsOf: (s) => w.runner.downloadsOf(s.id),
    translate: (en) => en,
    stores: w.stores,
  });
  w.ids = { scene_id: g.scene.id };
  // The Scene's things: the Panel (its credit lines) apart.
  w.state = () => JSON.stringify(objects.filter(o => o.type !== 'panel'));
  w.downloadsOfScene = () => w.runner.downloadsOf(g.scene.id);
  w.library = w.library;
  return w;
}

describe('MCP, the stores\' tools', () => {
  afterEach(() => installerTexturesUtilisateur([]));

  test('four tools, after the ground tools, with closed schemas, the caps and the deletion rule in their descriptions', () => {
    const { tools } = world();
    const names = tools.map(t => t.name);
    assert.deepEqual(['search_textures', 'use_texture', 'search_models', 'use_model'].map(n => names.indexOf(n) > names.indexOf('add_object')), [true, true, true, true]);
    for (const n of ['search_textures', 'use_texture', 'search_models', 'use_model']) {
      const t = tools.find(x => x.name === n);
      assert.equal(t.inputSchema.additionalProperties, false, n);
      assert.ok(t.description.length > 500, `${n} says enough for a first call`);
    }
    const use = tools.find(x => x.name === 'use_texture');
    assert.match(use.description, /At most 6 textures/);
    assert.match(use.description, /DELETED when the user validates/);
    assert.deepEqual(use.inputSchema.properties.for.enum, ['sol', 'route', 'chemin', 'muret', 'cloture', 'haie', 'mur-ext', 'toit']);
    assert.match(tools.find(x => x.name === 'use_model').description, /At most 14 models/);
    assert.match(tools.find(x => x.name === 'search_models').description, /300 to 30,000 faces, 8 MB/);
  });

  describe('search_textures', () => {
    test('searches both stores, shows each result with its usages and a place to go on; downloads nothing, writes nothing', async () => {
      const w = world();
      const before = w.state();
      const r = await call(w.tools, 'search_textures', { query: 'brick' });
      assert.ok(!r.result.isError, text(r));
      const found = r.result.structuredContent.results;
      assert.deepEqual(found.map(f => `${f.source}:${f.id}`).sort(), ['ambientcg:Bricks113A', 'polyhaven:brick_wall_001']);
      assert.deepEqual(found.find(f => f.id === 'brick_wall_001').usages, ['muret', 'mur-ext', 'mur-int']);
      assert.match(text(r), /polyhaven:brick_wall_001 "Brick Wall 001": usages muret, mur-ext, mur-int; materials brique/);
      assert.match(text(r), /use_texture/);
      assert.deepEqual(w.searched.map(s => s.source), ['polyhaven', 'ambientcg']);
      assert.equal(w.downloaded.length, 0);
      assert.equal(w.state(), before);
      assert.equal(w.calls.length, 0);
      assert.equal(w.stack.length, 0, 'no undo step');
    });
    test('`use` keeps the textures that serve the place and is passed to the stores; one store alone on request', async () => {
      const w = world();
      const r = await call(w.tools, 'search_textures', { query: 'grass', use: 'haie', source: 'ambientcg' });
      assert.deepEqual(r.result.structuredContent.results.map(f => f.id), ['Grass005', 'Grass001']);
      assert.deepEqual(w.searched, [{ source: 'ambientcg', text: 'grass', usage: 'haie' }]);
      const none = await call(w.tools, 'search_textures', { query: 'grass', use: 'toit', source: 'ambientcg' });
      assert.ok(!none.result.isError);
      assert.match(text(none), /No texture found for "grass" serving a roof/);
      assert.deepEqual(none.result.structuredContent.results, []);
    });
    test('the textures the user already has come first, marked owned with their tex:… id, and cost no download', async () => {
      const w = world();
      await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'brick_wall_001' });
      const r = await call(w.tools, 'search_textures', { query: 'brick' });
      const [first, ...rest] = r.result.structuredContent.results;
      assert.deepEqual([first.owned, first.texture_id, first.source], [true, 'tex:polyhaven-brick_wall_001', 'polyhaven']);
      assert.ok(rest.every(f => f.id !== 'brick_wall_001'), 'not listed twice');
      assert.match(text(r), /ALREADY OWNED: tex:polyhaven-brick_wall_001 \(lay it with no download\)/);
      assert.equal(rest[0].owned, false);
    });
    test('a store that does not answer is said, the other still serves; none answering is an error', async () => {
      const w = world();
      let n = 0;
      const search = w.stores.textures.search;
      w.stores.textures.search = (p) => (n++ === 0 ? Promise.resolve({ erreur: 'quota' }) : search(p));
      const r = await call(w.tools, 'search_textures', { query: 'brick' });
      assert.ok(!r.result.isError, text(r));
      assert.match(text(r), /Poly Haven did not answer\. The store is limiting requests/);
      assert.deepEqual(r.result.structuredContent.results.map(f => f.source), ['ambientcg']);
      w.fail = 'search';
      const dead = await call(w.tools, 'search_textures', { query: 'brick' });
      assert.equal(dead.result.isError, true);
      assert.match(text(dead), /No texture store answered/);
    });
    test('invalid input is refused with the schema\'s words', async () => {
      const w = world();
      for (const [args, re] of [[{}, /query/], [{ query: 'x' }, /query/], [{ query: 'brick', use: 'floor' }, /use/], [{ query: 'brick', source: 'turbosquid' }, /source/], [{ query: 'brick', page: 2 }, /page: is not a known argument/]]) {
        const r = await call(w.tools, 'search_textures', args);
        assert.equal(r.result.isError, true, JSON.stringify(args));
        assert.match(text(r), re);
      }
      assert.equal(w.searched.length, 0, 'no search was made');
    });
  });

  describe('use_texture', () => {
    test('downloads the texture, declares it to the journal, adds its credit to the Scene (one non-journaled call), and says where to lay it', async () => {
      const w = world();
      const before = w.state();
      const r = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow', for: 'route' });
      assert.ok(!r.result.isError, text(r));
      assert.deepEqual(w.downloaded, ['polyhaven:asphalt_snow']);
      const d = r.result.structuredContent;
      assert.deepEqual([d.texture_id, d.downloaded, d.usages, d.name], ['tex:polyhaven-asphalt_snow', true, ['sol', 'route', 'chemin'], 'Asphalt Snow']);
      assert.deepEqual(w.downloadsOfScene(), [{ kind: 'texture', id: 'tex:polyhaven-asphalt_snow' }]);
      assert.deepEqual(w.panel.creditsDuLieu.slice(-1), ['"Asphalt Snow" by eye-candy.xyz, CC0, Poly Haven'], 'the credit, as the Realistic import words it');
      assert.equal(d.credit, w.panel.creditsDuLieu.slice(-1)[0]);
      assert.equal(w.calls.length, 1, 'one writing: the credit');
      assert.deepEqual(w.calls[0].label, { en: 'Credit for "Asphalt Snow"', fr: 'Crédit de « Asphalt Snow »' });
      assert.equal(w.runner.changes(w.scene.id).length, 0, 'the credit is not a change to review');
      assert.equal(w.stack.length, 0, 'nor an undo step');
      assert.equal(w.state(), before, 'no object moved');
      assert.match(text(r), /tex:polyhaven-asphalt_snow/);
      assert.match(text(r), /Lay it with: sol \(set_ground.*route \(set_ground.*chemin/);
      assert.equal(w.runner.counts(w.scene.id).downloads, 1, 'laid nowhere yet: « Validate » would delete it');
    });
    test('a texture already owned is not downloaded, not declared, and not credited twice', async () => {
      const w = world();
      await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow' });
      const calls = w.calls.length, downloads = w.downloaded.length;
      const r = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow', for: 'sol' });
      assert.ok(!r.result.isError, text(r));
      assert.equal(r.result.structuredContent.downloaded, false);
      assert.match(text(r), /is already in the user's « My textures »/);
      assert.equal(w.downloaded.length, downloads);
      assert.equal(w.calls.length, calls, 'its credit was there');
      assert.equal(w.panel.creditsDuLieu.filter(l => l.includes('Asphalt Snow')).length, 1);
      assert.equal(w.downloadsOfScene().length, 1);
    });
    test('one the user owned BEFORE the AI is never declared, so it can never be deleted', async () => {
      const mine = BIB.entreeTexture(PH_CATALOGUE[0].r, { resolution: '1k', cartes: ['couleur'], cuisson: { fichier: 'g.png', teinte: '#999999', nature: 'couleur', raccordVisible: false } });
      const w = world({ owned: [mine] });
      const r = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow', for: 'sol' });
      assert.ok(!r.result.isError, text(r));
      assert.deepEqual(w.downloadsOfScene(), []);
      assert.equal(w.runner.counts(w.scene.id).downloads, 0);
      assert.deepEqual(await w.runner.validate(w.scene.id), { restored: 0, deleted: [] });
      assert.deepEqual(w.removed, []);
      assert.equal(w.library.length, 1);
    });
    test('refused BEFORE the download when the search showed it does not serve the place: nothing downloaded, declared, credited or written', async () => {
      const w = world();
      await call(w.tools, 'search_textures', { query: 'carpet' });
      const before = w.state(), credits = clone(w.panel.creditsDuLieu || []);
      const r = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'dirty_carpet', for: 'sol' });
      assert.equal(r.result.isError, true);
      assert.match(text(r), /"Dirty Carpet" does not serve the ground \(a Zone\) \(its usages: sol-int; .*flat colour on the ground and on a Path\)/);
      assert.match(text(r), /Search again with use: "sol"/);
      assert.deepEqual(w.downloaded, []);
      assert.deepEqual(w.downloadsOfScene(), []);
      assert.deepEqual(w.panel.creditsDuLieu || [], credits);
      assert.equal(w.calls.length, 0);
      assert.equal(w.state(), before);
      assert.equal(w.stack.length, 0);
    });
    test('refused AFTER the download when the store did not say: the sentence explains, and the download is declared (deleted at « Validate »)', async () => {
      const w = world();
      const r = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'dirty_carpet', for: 'sol' });
      assert.equal(r.result.isError, true);
      assert.match(text(r), /does not serve the ground \(a Zone\) \(its usages: sol-int/);
      assert.deepEqual(w.downloaded, ['polyhaven:dirty_carpet']);
      assert.deepEqual(w.downloadsOfScene(), [{ kind: 'texture', id: 'tex:polyhaven-dirty_carpet' }]);
      assert.equal(w.runner.counts(w.scene.id).downloads, 1);
      assert.equal(w.calls.length, 0, 'no credit for a texture that is refused');
      assert.deepEqual(await w.runner.validate(w.scene.id), { restored: 0, deleted: [{ kind: 'texture', id: 'tex:polyhaven-dirty_carpet' }] });
      assert.equal(w.library.length, 0, 'gone from « My textures »');
    });
    test('without a place asked, any texture is taken (its usages are said)', async () => {
      const w = world();
      const r = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'dirty_carpet' });
      assert.ok(!r.result.isError, text(r));
      assert.deepEqual(r.result.structuredContent.usages, ['sol-int']);
      assert.doesNotMatch(text(r), /Lay it with/, 'nothing lays an interior texture');
    });
    test('a texture without a relief image serves walls and roofs only: refused for the ground, taken for a wall', async () => {
      const w = world({ noGrain: true });
      const bad = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow', for: 'sol' });
      assert.equal(bad.result.isError, true);
      assert.match(text(bad), /has no relief image.*cannot serve the ground \(a Zone\)/);
      assert.equal(w.downloadsOfScene().length, 1, 'downloaded all the same: declared');
      const ok = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'brick_wall_001', for: 'mur-ext' });
      assert.ok(!ok.result.isError, text(ok));
    });
    test('the cap: 6 downloads are taken, the 7th is refused BEFORE its download, one already owned still serves', async () => {
      const w = world();
      for (let i = 0; i < 5; i++) {
        const r = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: `slab_${i}`, for: 'sol' });
        assert.ok(!r.result.isError, `${i}: ${text(r)}`);
      }
      assert.equal(w.downloadsOfScene().length, 5);
      const sixth = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'slab_5', for: 'sol' });
      assert.ok(!sixth.result.isError, 'the 6th is within the cap');
      assert.equal(STORE_CAPS.texture, 6);
      const before = w.downloaded.length, state = w.state();
      const seventh = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'slab_6', for: 'sol' });
      assert.equal(seventh.result.isError, true);
      assert.match(text(seventh), /already has 6 textures downloaded for it: tex:polyhaven-slab_0, .*tex:polyhaven-slab_5\./);
      assert.equal(w.downloaded.length, before, 'refused before the download');
      assert.equal(w.downloadsOfScene().length, 6);
      assert.equal(w.state(), state);
      const again = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'slab_3', for: 'sol' });
      assert.ok(!again.result.isError, 'owned: no download, no cap');
    });
    test('the models\' downloads do not fill the textures\' cap', async () => {
      const w = world();
      for (let i = 0; i < 14; i++) w.runner.noteDownload(w.scene.id, { kind: 'model', id: `m${i}.glb` });
      const r = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'slab_0', for: 'sol' });
      assert.ok(!r.result.isError, text(r));
    });
    test('a store error is a sentence, and leaves nothing: not declared, not credited, the Scene byte-identical', async () => {
      for (const [code, re] of [['reseau', /no network connection/], ['quota', /limiting requests/], ['tropLourd', /too heavy/], ['corrompu', /damaged/], ['simulation', /nothing is downloaded/], ['reponse', /did not answer as expected/]]) {
        const w = world();
        w.fail = code;
        const before = w.state();
        const r = await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow', for: 'sol' });
        assert.equal(r.result.isError, true, code);
        assert.match(text(r), /Could not download the texture "asphalt_snow"/);
        assert.match(text(r), re);
        assert.deepEqual(w.downloadsOfScene(), [], code);
        assert.equal(w.calls.length, 0);
        assert.equal(w.state(), before);
      }
    });
    test('invalid input is refused before anything is downloaded', async () => {
      const w = world();
      const cases = [
        [{ source: 'polyhaven', id: 'x' }, /scene_id/], [{ ...w.ids, id: 'x' }, /source/], [{ ...w.ids, source: 'polyhaven' }, /id/],
        [{ scene_id: 'nope', source: 'polyhaven', id: 'asphalt_snow' }, /Scene/], [{ ...w.ids, source: 'turbosquid', id: 'x' }, /source/],
        [{ ...w.ids, source: 'polyhaven', id: '' }, /id/], [{ ...w.ids, source: 'polyhaven', id: 'asphalt_snow', for: 'moon' }, /for/],
        [{ ...w.ids, source: 'polyhaven', id: 'asphalt_snow', resolution: '4k' }, /resolution: is not a known argument/],
      ];
      for (const [args, re] of cases) {
        const r = await call(w.tools, 'use_texture', args);
        assert.equal(r.result.isError, true, JSON.stringify(args));
        assert.match(text(r), re);
      }
      assert.deepEqual(w.downloaded, []);
      assert.deepEqual(w.downloadsOfScene(), []);
    });
    test('a connection without the stores\' gestures refuses in words, and downloads nothing', async () => {
      const w = world();
      const bare = makeTools({ scenes: w.scenes, change: async () => { throw new Error('no writing'); }, noteDownload: () => { throw new Error('no declaring'); } });
      for (const [tool, args] of [['search_textures', { query: 'brick' }], ['use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow' }], ['search_models', { query: 'bench' }], ['use_model', { ...w.ids, id: 'x' }]]) {
        const r = await call(bare, tool, args);
        assert.equal(r.result.isError, true, tool);
        assert.match(text(r), tool === 'use_model' ? /No Sketchfab model|stores are not available/ : /stores are not available/);
      }
    });
  });

  describe('search_models and use_model', () => {
    test('search_models: the bundled bank, the user\'s models, then Sketchfab\'s fit results; nothing downloaded', async () => {
      const w = world({ ownedFiles: ['Old Bench.glb', 'Statue.glb', 'bank--banc-1.glb'], sketchfab: [fitModel(), fitModel({ id: 'bad1', nom: 'Park Bench Pack' }), fitModel({ id: 'bad2', licence: { code: 'by-nc', libelle: 'CC BY-NC' } }), fitModel({ id: 'bad3', nom: 'Fountain' })] });
      const before = w.state();
      const r = await call(w.tools, 'search_models', { query: 'bench' });
      assert.ok(!r.result.isError, text(r));
      const found = r.result.structuredContent.results;
      assert.deepEqual(found.map(f => f.source), [...found.filter(f => f.source === 'bank').map(() => 'bank'), 'mine', 'sketchfab']);
      assert.ok(found.some(f => f.file === 'bank--banc-1.glb'), 'the bundled bench');
      assert.deepEqual(found.filter(f => f.source === 'bank').map(f => f.file), bankModels().filter(m => /bench|banc/i.test(`${m.name} ${m.fr} ${m.file}`)).map(m => m.file), 'the bundled ones that say bench');
      assert.deepEqual(found.find(f => f.source === 'mine'), { source: 'mine', file: 'Old Bench.glb', name: 'Old Bench', owned: true });
      const sk = found.filter(f => f.source === 'sketchfab');
      assert.deepEqual(sk.map(f => f.id), ['bench1'], 'the pack, the non-free licence and the fountain are left out');
      assert.deepEqual([sk[0].author, sk[0].licence, sk[0].faces, sk[0].owned], ['Ann', 'CC0', 4000, false]);
      assert.match(text(r), /sketchfab:bench1 "Park Bench" by Ann: CC0; 2\.0 MB; 4,000 faces; to download/);
      assert.deepEqual(w.downloaded, []);
      assert.equal(w.state(), before);
    });
    test('without a connected Sketchfab account only the first two are searched, and the answer says so; use_model is refused', async () => {
      const w = world({ connected: false });
      const r = await call(w.tools, 'search_models', { query: 'fountain' });
      assert.ok(!r.result.isError);
      assert.match(text(r), /Sketchfab account is not connected, so only the bundled models and « My models » were searched/);
      assert.ok(r.result.structuredContent.results.every(f => f.source === 'bank'));
      assert.equal(w.searched.length, 0, 'Sketchfab was not asked');
      const nothing = await call(w.tools, 'search_models', { query: 'zeppelin' });
      assert.match(text(nothing), /No model for "zeppelin"\. The user's Sketchfab account is not connected/);
    });
    test('Sketchfab answering nothing that fits, or failing, is said; the bundled ones are still shown', async () => {
      const w = world({ sketchfab: [fitModel({ id: 'p', nom: 'Bench pack' })] });
      const r = await call(w.tools, 'search_models', { query: 'bench' });
      assert.match(text(r), /Sketchfab has nothing that meets the rules for "bench"/);
      assert.ok(r.result.structuredContent.results.length >= 1);
      w.failModel = 'search';
      assert.match(text(await call(w.tools, 'search_models', { query: 'bench' })), /Sketchfab did not answer/);
    });
    test('an owned Sketchfab result is marked with its file, and use_model takes it with no download', async () => {
      const w = world();
      w.ownedByResult.set('bench1', 'Park Bench.glb'); w.files.add('Park Bench.glb');
      const s = await call(w.tools, 'search_models', { query: 'park bench' });
      assert.match(text(s), /ALREADY OWNED: Park Bench\.glb \(no download\)/);
      const r = await call(w.tools, 'use_model', { ...w.ids, id: 'bench1' });
      assert.ok(!r.result.isError, text(r));
      assert.deepEqual([r.result.structuredContent.file, r.result.structuredContent.downloaded], ['Park Bench.glb', false]);
      assert.deepEqual(w.downloaded, []);
      assert.deepEqual(w.downloadsOfScene(), [], 'owned before: never declared');
      assert.deepEqual(w.panel.creditsDuLieu.slice(-1), ['"Park Bench" by Ann, CC0, Sketchfab']);
    });
    test('use_model: downloads a model search_models offered, declares its file, credits the Scene, and says how to place it', async () => {
      const w = world();
      await call(w.tools, 'search_models', { query: 'park bench' });
      const r = await call(w.tools, 'use_model', { ...w.ids, id: 'bench1' });
      assert.ok(!r.result.isError, text(r));
      assert.deepEqual(w.downloaded, ['sketchfab:bench1']);
      assert.deepEqual(w.downloadsOfScene(), [{ kind: 'model', id: 'Park Bench.glb' }]);
      assert.deepEqual(w.panel.creditsDuLieu.slice(-1), ['"Park Bench" by Ann, CC0, Sketchfab']);
      assert.deepEqual(w.calls[0].label, { en: 'Credit for "Park Bench"', fr: 'Crédit de « Park Bench »' });
      assert.match(text(r), /add_object \{ model: "Park Bench\.glb"/);
      assert.equal(w.runner.counts(w.scene.id).downloads, 1);
      // And add_object takes it (it is in « My models » now).
      const add = await call(w.tools, 'add_object', { ...w.ids, model: 'Park Bench.glb', at: [{ x: 5, z: 5 }] });
      assert.ok(!add.result.isError, text(add));
      assert.equal(w.runner.changes(w.scene.id).length, 1);
      assert.deepEqual(w.runner.changes(w.scene.id)[0].downloads, [{ kind: 'model', id: 'Park Bench.glb' }], 'the change that placed it holds it');
    });
    test('use_model refuses an id nobody offered in this connection, before anything is downloaded', async () => {
      const w = world();
      const r = await call(w.tools, 'use_model', { ...w.ids, id: 'bench1' });
      assert.equal(r.result.isError, true);
      assert.match(text(r), /No Sketchfab model "bench1" was offered in this connection: call search_models first/);
      assert.deepEqual(w.downloaded, []);
    });
    test('use_model refuses once the account is no longer connected', async () => {
      const w = world();
      await call(w.tools, 'search_models', { query: 'park bench' });
      w.connected = false;
      const r = await call(w.tools, 'use_model', { ...w.ids, id: 'bench1' });
      assert.equal(r.result.isError, true);
      assert.match(text(r), /Sketchfab account is not connected/);
      assert.deepEqual(w.downloaded, []);
    });
    test('the cap: 14 models are taken, the 15th is refused BEFORE its download', async () => {
      const results = Array.from({ length: 16 }, (_, i) => fitModel({ id: `b${i}`, nom: `Park Bench ${i}` }));
      const w = world({ sketchfab: results });
      // A search shows 12 results at most: two searches show all 16.
      w.sketchfab = results.slice(0, 12);
      await call(w.tools, 'search_models', { query: 'park bench' });
      w.sketchfab = results.slice(8);
      await call(w.tools, 'search_models', { query: 'park bench' });
      for (let i = 0; i < 14; i++) {
        const r = await call(w.tools, 'use_model', { ...w.ids, id: `b${i}` });
        assert.ok(!r.result.isError, `${i}: ${text(r)}`);
      }
      assert.equal(w.downloadsOfScene().length, 14);
      const before = w.downloaded.length;
      const r = await call(w.tools, 'use_model', { ...w.ids, id: 'b14' });
      assert.equal(r.result.isError, true);
      assert.match(text(r), /already has 14 models downloaded for it: Park Bench 0\.glb/);
      assert.equal(w.downloaded.length, before);
      assert.equal(w.downloadsOfScene().length, 14);
    });
    test('a download error is a sentence and leaves nothing declared or credited', async () => {
      const w = world();
      await call(w.tools, 'search_models', { query: 'park bench' });
      w.failModel = 'tropLourd';
      const r = await call(w.tools, 'use_model', { ...w.ids, id: 'bench1' });
      assert.equal(r.result.isError, true);
      assert.match(text(r), /Could not download the model "Park Bench"\. It is too heavy/);
      assert.deepEqual(w.downloadsOfScene(), []);
      assert.equal(w.calls.length, 0);
    });
    test('invalid input is refused', async () => {
      const w = world();
      for (const [tool, args, re] of [['search_models', { query: 'b' }, /query/], ['search_models', {}, /query/], ['use_model', { id: 'x' }, /scene_id/], ['use_model', { ...w.ids }, /id/], ['use_model', { ...w.ids, id: 'x', source: 'bank' }, /source: is not a known argument/]]) {
        const r = await call(w.tools, tool, args);
        assert.equal(r.result.isError, true, JSON.stringify(args));
        assert.match(text(r), re);
      }
    });
  });

  describe('« Validate » deletes what was downloaded only for this Scene\'s corrections', () => {
    /** A texture downloaded and laid on the Zone by one change, and on a road by another. */
    async function laidTwice(){
      const w = world();
      const road = w.objects.find(o => o.tracéType === 'route' && !o.traceTexture);
      w.road = road;
      await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow', for: 'sol' });
      const a = await call(w.tools, 'set_ground', { ...w.ids, ids: [w.zone.id], material: 'tex:polyhaven-asphalt_snow' });
      assert.ok(!a.result.isError, text(a));
      const b = await call(w.tools, 'set_ground', { ...w.ids, ids: [road.id], material: 'tex:polyhaven-asphalt_snow' });
      assert.ok(!b.result.isError, text(b));
      return w;
    }
    test('a texture laid by a single change, refused, is deleted (and the Zone is as before the AI)', async () => {
      const w = world();
      const zoneBefore = clone(w.zone), zoneId = w.zone.id;
      await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow', for: 'sol' });
      const a = await call(w.tools, 'set_ground', { ...w.ids, ids: [w.zone.id], material: 'tex:polyhaven-asphalt_snow' });
      assert.ok(!a.result.isError, text(a));
      assert.equal(w.zone.terrainType, 'tex:polyhaven-asphalt_snow');
      const [change] = w.runner.changes(w.scene.id);
      assert.deepEqual(change.downloads, [{ kind: 'texture', id: 'tex:polyhaven-asphalt_snow' }]);
      assert.equal(w.runner.counts(w.scene.id).downloads, 0, 'kept: it is used');
      w.runner.mark(w.scene.id, change.id, true);
      assert.deepEqual(w.runner.counts(w.scene.id), { kept: 0, refused: 1, downloads: 1 }, 'the review counts it before « Validate »');
      assert.deepEqual(w.removed, [], 'nothing moves before « Validate »');
      const done = await w.runner.validate(w.scene.id);
      assert.deepEqual(done, { restored: 1, deleted: [{ kind: 'texture', id: 'tex:polyhaven-asphalt_snow' }] });
      assert.deepEqual(w.removed, [{ kind: 'texture', id: 'tex:polyhaven-asphalt_snow' }]);
      assert.equal(w.removedFor, w.scene.id, 'the deletion is told whose Scene it is (its credit lines go from that Scene)');
      assert.equal(JSON.stringify(w.objects.find(o => o.id === zoneId)), JSON.stringify(zoneBefore));
      assert.equal(w.library.length, 0);
    });
    test('laid by two changes of which one is kept, it stays (and the refused one is undone)', async () => {
      const w = await laidTwice();
      const [first, second] = w.runner.changes(w.scene.id);
      assert.deepEqual([first.downloads.length, second.downloads.length], [1, 1], 'each change that laid it holds it');
      w.runner.mark(w.scene.id, first.id, true);
      assert.deepEqual(w.runner.counts(w.scene.id), { kept: 1, refused: 1, downloads: 0 });
      const done = await w.runner.validate(w.scene.id);
      assert.deepEqual(done, { restored: 1, deleted: [] });
      assert.deepEqual(w.removed, []);
      assert.equal(w.library.length, 1);
      assert.equal(w.objects.find(o => o.id === w.road.id).traceTexture, 'tex:polyhaven-asphalt_snow');
      assert.equal(w.objects.find(o => o.id === w.zone.id).terrainType, 'paves', 'the Zone is as before the AI');
    });
    test('both refused: deleted; both kept: stays; the review counts follow the marks, in both directions', async () => {
      const w = await laidTwice();
      const [first, second] = w.runner.changes(w.scene.id);
      w.runner.mark(w.scene.id, first.id, true);
      assert.equal(w.runner.counts(w.scene.id).downloads, 0);
      w.runner.mark(w.scene.id, second.id, true);
      assert.equal(w.runner.counts(w.scene.id).downloads, 1, 'nothing kept uses it any more');
      w.runner.mark(w.scene.id, second.id, false);
      assert.equal(w.runner.counts(w.scene.id).downloads, 0, 'kept again: it stays');
      w.runner.markAll(w.scene.id, true);
      assert.equal(w.runner.counts(w.scene.id).downloads, 1);
      w.runner.markAll(w.scene.id, false);
      assert.deepEqual(await w.runner.validate(w.scene.id), { restored: 0, deleted: [] });
      assert.deepEqual(w.removed, []);
    });
    test('a download never laid anywhere is deleted too', async () => {
      const w = world();
      await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow', for: 'sol' });
      await call(w.tools, 'search_models', { query: 'park bench' });
      await call(w.tools, 'use_model', { ...w.ids, id: 'bench1' });
      assert.equal(w.runner.counts(w.scene.id).downloads, 2);
      const done = await w.runner.validate(w.scene.id);
      assert.deepEqual(done.deleted.map(d => d.kind).sort(), ['model', 'texture']);
      assert.equal(w.library.length, 0);
      assert.equal(w.files.size, 0);
    });
    test('what the user owned before is never deleted, even refused; what the AI downloaded beside it is', async () => {
      const mine = BIB.entreeTexture(PH_CATALOGUE[1].r, { resolution: '1k', cartes: ['couleur'], cuisson: { fichier: 'g.png', teinte: '#999999', nature: 'couleur', raccordVisible: false } });
      const w = world({ owned: [mine], ownedFiles: ['Old Bench.glb'] });
      await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'snow_02', for: 'sol' });
      await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow', for: 'sol' });
      const a = await call(w.tools, 'set_ground', { ...w.ids, ids: [w.zone.id], material: 'tex:polyhaven-snow_02' });
      assert.ok(!a.result.isError, text(a));
      const b = await call(w.tools, 'add_object', { ...w.ids, model: 'Old Bench.glb', at: [{ x: 3, z: 3 }] });
      assert.ok(!b.result.isError, text(b));
      w.runner.markAll(w.scene.id, true);
      const done = await w.runner.validate(w.scene.id);
      assert.deepEqual(done.deleted, [{ kind: 'texture', id: 'tex:polyhaven-asphalt_snow' }]);
      assert.deepEqual(w.library.map(e => e.dossier), ['polyhaven-snow_02']);
      assert.ok(w.files.has('Old Bench.glb'));
    });
    test('a download another Scene, a Volume or an object the review does not hold still uses is kept, whatever the review says', async () => {
      for (const where of ['other scene', 'volume', 'same scene, unjournaled']) {
        const w = world();
        await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow', for: 'sol' });
        const a = await call(w.tools, 'set_ground', { ...w.ids, ids: [w.zone.id], material: 'tex:polyhaven-asphalt_snow' });
        assert.ok(!a.result.isError, text(a));
        const other = { id: 'x1', type: 'tracé', tracéType: 'terrain', terrainType: 'tex:polyhaven-asphalt_snow' };
        if (where === 'other scene') w.others.push({ id: 'scene-2', pages: [{ objects: [other] }] });
        else if (where === 'volume') w.tomes.push({ pages: [{ objects: [other] }] });
        else w.objects.push(other);
        w.runner.markAll(w.scene.id, true);
        assert.equal(w.runner.counts(w.scene.id).downloads, 0, where);
        const done = await w.runner.validate(w.scene.id);
        assert.deepEqual(done.deleted, [], where);
        assert.equal(w.library.length, 1, where);
      }
    });
    test('a model placed by one change, refused, is deleted; kept, it stays', async () => {
      for (const refuse of [true, false]) {
        const w = world();
        await call(w.tools, 'search_models', { query: 'park bench' });
        await call(w.tools, 'use_model', { ...w.ids, id: 'bench1' });
        const add = await call(w.tools, 'add_object', { ...w.ids, model: 'Park Bench.glb', at: [{ x: 5, z: 5 }] });
        assert.ok(!add.result.isError, text(add));
        if (refuse) w.runner.markAll(w.scene.id, true);
        const done = await w.runner.validate(w.scene.id);
        assert.deepEqual(done.deleted, refuse ? [{ kind: 'model', id: 'Park Bench.glb' }] : [], `refused: ${refuse}`);
        assert.equal(w.files.has('Park Bench.glb'), !refuse);
        assert.equal(w.objects.some(o => o.modelFile === 'Park Bench.glb'), !refuse);
      }
    });
    test('the credit line stays on the Scene (it is the Panel\'s, never journaled)', async () => {
      const w = world();
      await call(w.tools, 'use_texture', { ...w.ids, source: 'polyhaven', id: 'asphalt_snow', for: 'sol' });
      assert.equal(w.panel.creditsDuLieu.filter(l => l.includes('Asphalt Snow')).length, 1);
    });
  });
});
