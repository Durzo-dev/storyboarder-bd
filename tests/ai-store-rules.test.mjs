/**
 * tests/ai-store-rules.test.mjs: what an AI may take from the stores and what becomes of it (src/ai-store-rules.js,
 * docs/en/mcp.md « The stores »): the caps per Scene, whether a texture serves a place, which Sketchfab models are
 * offered, the credit line, and which downloads « Validate » may delete. Pure: no DOM.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

const R = await import('../src/ai-store-rules.js');
const { MAX_DOWNLOADS, FACES, MAX_BYTES } = await import('../src/realistic-models.js');

const dl = (kind, n) => Array.from({ length: n }, (_, i) => ({ kind, id: `${kind}${i}` }));
/** A Sketchfab result as the store gives it, fit by default. */
const model = (o = {}) => ({ id: 'm1', source: 'sketchfab', nom: 'Park Bench', auteur: { nom: 'Ann' }, licence: { code: 'cc0', libelle: 'CC0' }, poids: 2e6, details: { faces: 4000, anime: false }, ...o });

describe('AI store rules, the caps per Scene', () => {
  test('6 textures and the Realistic import\'s 14 models; the cap is reached at the cap, not before', () => {
    assert.deepEqual([R.STORE_CAPS.texture, R.STORE_CAPS.model], [6, MAX_DOWNLOADS]);
    assert.equal(MAX_DOWNLOADS, 14);
    assert.equal(R.capState('texture', dl('texture', 5)).reached, false);
    assert.equal(R.capState('texture', dl('texture', 6)).reached, true);
    assert.equal(R.capState('model', dl('model', 13)).reached, false);
    assert.equal(R.capState('model', dl('model', 14)).reached, true);
  });
  test('each kind counts its own: 14 models do not fill the textures, nor the reverse', () => {
    assert.equal(R.capState('texture', dl('model', 14)).count, 0);
    assert.equal(R.capState('model', dl('texture', 6)).count, 0);
    assert.deepEqual(R.capState('texture', [...dl('texture', 2), ...dl('model', 3)]).ids, ['texture0', 'texture1']);
  });
  test('the sentence names what the Scene holds, the cap, and that nothing is lost', () => {
    const s = R.capSentence('texture', R.capState('texture', dl('texture', 6)));
    assert.match(s, /already has 6 textures downloaded for it: texture0, texture1.*texture5/);
    assert.match(s, /costs no download/);
    assert.match(R.capSentence('model', R.capState('model', dl('model', 14))), /already has 14 models/);
  });
});

describe('AI store rules, whether a texture serves a place', () => {
  test('a texture serves the places its usages name, and any place when none is asked', () => {
    assert.equal(R.textureServes(['sol', 'route'], 'sol'), true);
    assert.equal(R.textureServes(['sol-int', 'mur-int'], 'sol'), false);
    assert.equal(R.textureServes(['sol'], undefined), true);
    assert.equal(R.textureServes(null, 'sol'), false);
    assert.equal(R.textureServes([], 'sol'), false);
  });
  test('the refusal gives the usages, why it matters for that place, and what to search instead', () => {
    const ground = R.textureRefusal('Granite', ['sol-int'], 'sol');
    assert.match(ground, /"Granite" does not serve the ground \(a Zone\) \(its usages: sol-int; .*flat colour on the ground and on a Path\)/);
    assert.match(ground, /use: "sol"/);
    assert.match(R.textureRefusal('Slabs', ['sol'], 'mur-ext'), /does not serve an exterior wall \(its usages: sol; .*flat colour on a wall or a roof\)/);
    assert.match(R.textureRefusal('X', [], 'toit'), /usages: none/);
  });
  test('the places an AI can lay are the ground, the Paths, walls and roofs, each with the tool that lays it', () => {
    assert.deepEqual([...R.TEXTURE_USES], ['sol', 'route', 'chemin', 'muret', 'cloture', 'haie', 'mur-ext', 'toit']);
    for (const u of R.TEXTURE_USES) assert.match(R.TEXTURE_PLACES[u].tool, /set_ground|set_building/);
  });
  test('the ground and the Paths need the relief image, walls and roofs do not', () => {
    for (const u of ['sol', 'route', 'chemin', 'muret', 'cloture', 'haie']) assert.equal(R.textureNeedsGrain(u), true, u);
    for (const u of ['mur-ext', 'toit']) assert.equal(R.textureNeedsGrain(u), false, u);
  });
  test('the texture library\'s own entries match by name and materials, with the usage; one without a grain is not offered', () => {
    const lib = [
      { cle: 'polyhaven:a', dossier: 'a', nom: 'Red Bricks', matieres: ['brique'], usages: ['sol', 'mur-ext'], grain: 'g' },
      { cle: 'polyhaven:b', dossier: 'b', nom: 'Red Plaster', matieres: [], usages: ['mur-ext'], grain: 'g' },
      { cle: 'polyhaven:c', dossier: 'c', nom: 'Red Tiles', matieres: [], usages: ['sol'], grain: null },
    ];
    assert.deepEqual(R.ownedTextureMatches(lib, { text: 'red' }).map(e => e.dossier), ['a', 'b'], 'the grainless one is left out');
    assert.deepEqual(R.ownedTextureMatches(lib, { text: 'red', usage: 'sol' }).map(e => e.dossier), ['a']);
    assert.deepEqual(R.ownedTextureMatches(lib, { text: 'brique' }).map(e => e.dossier), ['a'], 'a material word finds it');
    assert.deepEqual(R.ownedTextureMatches(lib, { text: 'red brick' }).map(e => e.dossier), ['a'], 'every word');
    assert.deepEqual(R.ownedTextureMatches(lib, { text: 'granite' }), []);
  });
});

describe('AI store rules, the models offered', () => {
  test('a name says the query: every word, a plural\'s s dropped, accents and case ignored', () => {
    assert.equal(R.nameSays('Wooden PARK bench 02', 'park bench'), true);
    assert.equal(R.nameSays('Park benches', 'park bench'), true);
    assert.equal(R.nameSays('Bench', 'park bench'), false, 'park is missing');
    assert.equal(R.nameSays('Treehouse', 'plane tree'), false);
    assert.equal(R.nameSays('Église romane', 'eglise'), true);
    assert.deepEqual(R.queryWords('Street lamps of the town'), ['street', 'lamp', 'the', 'town'], 'words of 3 letters and more');
  });
  test('only free, still, light, plain-named models, each once (the Realistic import\'s rules)', () => {
    const fit = model();
    const bad = [
      model({ id: 'x1', licence: { code: 'by-nc', libelle: 'CC BY-NC' } }),
      model({ id: 'x2', licence: { code: 'by-sa', libelle: 'CC BY-SA' } }),
      model({ id: 'x3', details: { faces: 4000, anime: true } }),
      model({ id: 'x4', details: { faces: FACES.min - 1, anime: false } }),
      model({ id: 'x5', details: { faces: FACES.max + 1, anime: false } }),
      model({ id: 'x6', poids: MAX_BYTES + 1 }),
      model({ id: 'x7', poids: 0 }),
      model({ id: 'x8', nom: 'Park Bench Pack' }),
      model({ id: 'x9', nom: 'Cartoon park bench' }),
      model({ id: 'x10', nom: 'Fountain' }),
    ];
    const edges = [model({ id: 'e1', licence: { code: 'by', libelle: 'CC BY' } }), model({ id: 'e2', details: { faces: FACES.min, anime: false } }),
      model({ id: 'e3', details: { faces: FACES.max, anime: false } }), model({ id: 'e4', poids: MAX_BYTES })];
    const offered = R.offeredModels([fit, ...bad, ...edges, model()], 'park bench');
    assert.deepEqual(offered.map(r => r.id), ['m1', 'e1', 'e2', 'e3', 'e4'], 'the boundaries are inside, the duplicate once');
    assert.deepEqual(R.offeredModels(null, 'bench'), []);
  });
  test('a result that fails the rules is refused with the rule; a fit one is not', () => {
    assert.equal(R.notOffered(model()), null);
    assert.match(R.notOffered(model({ licence: { code: 'by-nc', libelle: 'x' } })), /does not meet the rules.*free licence/);
    assert.match(R.notOffered(null), /Unknown model/);
  });
});

describe('AI store rules, the credit line', () => {
  test('the import\'s line, in both languages; CC0 and CC BY by their names, an unknown author said', () => {
    assert.equal(R.creditLine({ name: 'Park Bench', author: 'Ann', licence: 'CC BY 4.0', source: 'sketchfab' }), '"Park Bench" by Ann, CC BY 4.0, Sketchfab');
    const fr = (en, f) => f;
    assert.equal(R.creditLine({ name: 'Park Bench', author: 'Ann', licence: 'CC BY 4.0', source: 'sketchfab' }, fr), '« Park Bench » par Ann, CC BY 4.0, Sketchfab');
    assert.equal(R.creditLine({ name: 'Bricks', author: 'Rob', licence: 'cc0', source: 'polyhaven' }), '"Bricks" by Rob, CC0, Poly Haven');
    assert.equal(R.creditLine({ name: 'Bricks', licence: 'cc0', source: 'ambientcg' }), '"Bricks" by unknown author, CC0, ambientCG');
    assert.equal(R.creditLine({ name: 'M', author: 'A' }), '"M" by A, licence unknown');
  });
  test('a line is added once', () => {
    assert.deepEqual(R.withCredit(undefined, 'a'), ['a']);
    assert.deepEqual(R.withCredit(['a'], 'b'), ['a', 'b']);
    assert.equal(R.withCredit(['a', 'b'], 'a'), null);
  });
});

describe('AI store rules, what a download is used by', () => {
  const tex = { kind: 'texture', id: 'tex:slab' }, mod = { kind: 'model', id: 'Bench.glb' };
  test('an object cites a texture or a model by its whole value, wherever it is nested', () => {
    assert.equal(R.holds({ id: 'z', terrainType: 'tex:slab' }, tex), true);
    assert.equal(R.holds({ id: 'b', batiment: { facade: { texture: 'tex:slab' } } }, tex), true, 'a facade');
    assert.equal(R.holds({ id: 'b', batiment: { niveaux: [{ murs: [{ texture: 'tex:slab' }] }] } }, tex), true, 'in a list, as a building holds its levels');
    assert.equal(R.holds({ id: 'z', terrainType: 'tex:slab2' }, tex), false, 'another texture with the same start');
    assert.equal(R.holds({ id: 'z', terrainType: 'tex:slabs' }, tex), false);
    assert.equal(R.holds({ id: 'o', modelFile: 'Bench.glb' }, mod), true);
    assert.equal(R.holds({ id: 'o', modelFile: 'Bench (2).glb' }, mod), false);
    assert.equal(R.holds(null, tex), false);
  });
  const obj = (id, extra = {}) => ({ id, type: 'objet3d', ...extra });
  const project = (o = {}) => ({
    scenes: [{ id: 's1', pages: [{ objects: [obj('a', { g: 'tex:slab' }), obj('b')] }] }, { id: 's2', pages: [{ objects: [obj('a'), obj('c')] }] }],
    tomes: [], ...o,
  });
  test('the journaled objects of the reviewed Scene do not count: their states are the journal\'s to judge', () => {
    assert.equal(R.citedElsewhere(project(), 's1', ['a']).has(tex.id), false);
  });
  test('an object of the reviewed Scene the journal does not hold does', () => {
    assert.equal(R.citedElsewhere(project(), 's1', ['b']).has(tex.id), true);
    assert.equal(R.citedElsewhere(project(), 's1', []).has(tex.id), true);
  });
  test('another Scene does, even where it has an object of the same id as a journaled one', () => {
    const p = project();
    p.scenes[1].pages[0].objects[0].g = 'tex:slab';
    assert.equal(R.citedElsewhere(p, 's1', ['a']).has(tex.id), true);
  });
  test('a Volume\'s Panel content does, and so does a model file in a Case', () => {
    assert.equal(R.citedElsewhere(project({ tomes: [{ pages: [{ objects: [obj('k', { traceTexture: 'tex:slab' })] }] }] }), 's1', ['a']).has(tex.id), true);
    assert.equal(R.citedElsewhere(project({ tomes: [{ pages: [{ objects: [obj('k', { modelFile: 'Bench.glb' })] }] }] }), 's1', ['a']).has(mod.id), true);
    assert.equal(R.citedElsewhere(project(), 's1', ['a']).has(mod.id), false);
  });
  test('empty or odd projects use nothing', () => {
    assert.equal(R.citedElsewhere({}, 's1', ['a']).has(tex.id), false);
    assert.equal(R.citedElsewhere({ scenes: [{ id: 's1' }], tomes: [{ pages: [{}] }] }, 's1', null).has(tex.id), false);
  });
});

describe('AI store rules, the stores\' errors are sentences', () => {
  test('each code says what to do; an unknown one says the store did not answer', () => {
    const codes = ['reseau', 'quota', 'tropLourd', 'corrompu', 'simulation', 'ecriture', 'pont', 'source', 'licence'];
    assert.equal(new Set([...codes, '???'].map(R.storeError)).size, codes.length + 1, 'each its own sentence');
    assert.match(R.storeError('quota'), /wait a minute/);
    assert.match(R.storeError('simulation'), /nothing is downloaded/);
    assert.match(R.storeError('???'), /did not answer as expected/);
    assert.match(R.storeError(undefined), /did not answer as expected/);
  });
});
