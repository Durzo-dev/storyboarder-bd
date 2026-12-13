/**
 * tests/mcp-scene-tools.test.mjs: the tools that correct the ground and the objects (set_ground, edit_objects, add_object,
 * src/mcp-scene-tools.js) on a real Scene (tests/helpers/ground-scene.mjs), through a stand-in for `deps.change` that runs
 * `apply` on the Scene's live objects as the journal's wrapper does. The decisions are in tests/scene-corrections.test.mjs;
 * the wrapper's own in tests/ai-changes.test.mjs.
 */
import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { groundScene } from './helpers/ground-scene.mjs';

const { handleMessage } = await import('../src/mcp-protocol.js');
const { makeTools } = await import('../src/mcp-tools.js');
const { groundLabel, editLabel, addLabel } = await import('../src/mcp-scene-tools.js');
const { colourName } = await import('../src/colour-name.js');
const { installerTexturesUtilisateur } = await import('../src/textures-utilisateur.js');

const call = (tools, name, args) => handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { tools, serverInfo: { name: 'storyboarder', version: 't' } });

/** A fresh Scene and its tools; `calls` records each `deps.change` meta, `owned` « My models ». */
function setup(owned = []){
  const g = groundScene();
  const calls = [];
  const tools = makeTools({
    scenes: () => [g.scene],
    ownedModels: async () => owned,
    change: async (s, meta, apply) => { calls.push(meta); return apply(g.objects); },
  });
  return { ...g, tools, calls, ids: { scene_id: g.scene.id }, state: () => JSON.stringify(g.objects) };
}
const text = (r) => r.result.content[0].text;

describe('MCP, the tools that correct the ground and the objects, on a real Scene', () => {
  afterEach(() => installerTexturesUtilisateur([]));

  test('the three tools are listed after the building tools, with closed schemas and descriptions that name their handles', () => {
    const { tools } = setup();
    const mine = tools.filter(t => ['set_ground', 'edit_objects', 'add_object'].includes(t.name));
    assert.deepEqual(mine.map(t => t.name), ['set_ground', 'edit_objects', 'add_object']);
    assert.ok(tools.findIndex(t => t.name === 'set_ground') > tools.findIndex(t => t.name === 'set_openings'));
    for (const t of mine) {
      assert.equal(t.inputSchema.additionalProperties, false);
      assert.match(t.description, /read_scene/);
      assert.ok(t.description.length > 600, `${t.name} says enough for a first call`);
    }
    assert.match(tools.find(t => t.name === 'set_ground').description, /herbe, gazon.*paves/);
    assert.match(tools.find(t => t.name === 'set_ground').description, /cloture: original/);
    assert.match(tools.find(t => t.name === 'edit_objects').description, /FOOT STAYS/);
    assert.match(tools.find(t => t.name === 'add_object').description, /lampadaire.*banc/);
  });

  test('set_ground: three fences to 3.4 m and black in one journaled call; the label and group say so in both languages', async () => {
    const { tools, calls, ids, fenceIds, objects } = setup();
    const r = await call(tools, 'set_ground', { ...ids, where: { name: 'Palace gate' }, height_m: 3.4, colour: '#26282b' });
    assert.ok(!r.result.isError, text(r));
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].label, { en: 'Fences 3.4 m, black', fr: 'Clôtures de 3,4 m, noires' });
    assert.equal(calls[0].group, 'Palace gate');
    assert.deepEqual(calls[0].ids.sort(), [...fenceIds].sort());
    for (const id of fenceIds) assert.deepEqual([objects.find(o => o.id === id).wallHeight, objects.find(o => o.id === id).color], [3.4, '#26282b']);
    assert.equal(r.result.structuredContent.account.paths.changed, 3);
    assert.match(text(r), /0 Zones and 3 Paths \(cloture: 3\) changed: colour → #26282b; height → 3.4 m/);
    assert.match(text(r), /scene_preview/);
  });

  test('set_ground: a Zone and the roads of the same name, 14-style, in one call; labels name the place', async () => {
    const { tools, calls, ids, zone, objects } = setup();
    const roads = objects.filter(o => o.tracéType === 'route' && !o.traceTexture).slice(0, 5);
    for (const r of roads) r.name = 'Place du Marché aux Saules';
    const named = objects.filter(o => o.type === 'tracé' && o.name === 'Place du Marché aux Saules' && o.id !== zone.id);
    assert.ok(named.length >= 5);
    const toChange = named.filter(o => o.traceTexture !== 'int:sol:paves' || o.color !== '#dddddd').length;
    const others = objects.filter(o => o.type === 'tracé' && o.name !== 'Place du Marché aux Saules').map(o => JSON.stringify(o));
    const r = await call(tools, 'set_ground', { ...ids, where: { name: 'Place du Marché aux Saules' }, material: 'paves', colour: '#dddddd' });
    assert.ok(!r.result.isError, text(r));
    assert.deepEqual(calls[0].label, { en: 'Cobbles, pale grey on Place du Marché aux Saules', fr: 'Pavés, gris clair sur Place du Marché aux Saules' });
    assert.equal(calls[0].group, 'Place du Marché aux Saules');
    assert.deepEqual([zone.terrainType, zone.terrainColor], ['paves', '#dddddd']);
    assert.equal(r.result.structuredContent.account.paths.changed, toChange);
    for (const p of named) assert.equal(p.traceTexture, 'int:sol:paves');
    assert.deepEqual(objects.filter(o => o.type === 'tracé' && o.name !== 'Place du Marché aux Saules').map(o => JSON.stringify(o)), others, 'nothing else moved');
  });

  test('set_ground: an unknown material is refused with the list; a refusal writes nothing and goes through no journal', async () => {
    const { tools, calls, ids, state, fenceIds, zone } = setup();
    const before = state(), n0 = calls.length;
    const cases = [
      [{ ...ids, ids: [zone.id], material: 'unobtainium' }, /Unknown ground "unobtainium" for a Zone\. Valid: neutre \(Neutral\), herbe \(Grass\), gazon \(Lawn\).*paves \(Cobbles\)/],
      [{ ...ids, ids: fenceIds, material: 'unobtainium' }, /Valid: .*cloture/],
      [{ ...ids, where: { kind: 'route' }, height_m: 3 }, /height_m applies to .*cloture \(fence\)/],
      [{ ...ids, ids: [zone.id], height_m: 3 }, /height_m applies to/],
      [{ ...ids, where: { name: 'Nowhere' }, colour: '#112233' }, /No Zone or Path matches/],
      [{ ...ids, where: {}, colour: '#112233' }, /would match everything/],
      [{ ...ids, ids: ['pond0'], colour: '#112233' }, /Water takes no tint/],
      [{ ...ids, ids: fenceIds, colour: 'black' }, /#rrggbb/],
      [{ ...ids, ids: fenceIds }, /Say what to change/],
      [{ ...ids, ids: fenceIds, height_m: 40 }, /at most 10/],
      [{ ...ids, ids: fenceIds, colour: '#112233', extra: 1 }, /extra: is not a known argument/],
    ];
    for (const [args, re] of cases) {
      const r = await call(tools, 'set_ground', args);
      assert.equal(r.result.isError, true, JSON.stringify(args));
      assert.match(text(r), re);
    }
    assert.equal(state(), before, 'the Scene is byte-identical');
    assert.equal(calls.length, n0, 'no change was asked of the journal');
  });

  test('set_ground: a texture of « My textures » whose usages do not serve the place is refused with its usages, before anything is written', async () => {
    installerTexturesUtilisateur([{ dossier: 'granite', grain: 'g', usages: ['sol-int'], nom: 'Granite', teinte: '#999999' }, { dossier: 'slabs', grain: 'h', usages: ['sol', 'route'], nom: 'Light slabs', teinte: '#cccccc', nature: 'couleur' }]);
    const { tools, calls, ids, state, zone, objects } = setup();
    const before = state();
    const bad = await call(tools, 'set_ground', { ...ids, ids: [zone.id], material: 'tex:granite' });
    assert.equal(bad.result.isError, true);
    assert.match(text(bad), /does not serve the ground \(its usages: sol-int/);
    assert.equal(state(), before);
    const road = objects.find(o => o.tracéType === 'route' && !o.traceTexture);
    road.name = 'Place du Marché aux Saules';
    const afterRename = state();
    const wrongKind = await call(tools, 'set_ground', { ...ids, where: { name: 'Place du Marché aux Saules' }, material: 'tex:slabs' });
    assert.equal(wrongKind.result.isError, true, 'a path of that name does not take a texture meant for roads');
    assert.match(text(wrongKind), /does not serve a chemin \(path\) \(its usages: sol, route/);
    assert.equal(state(), afterRename);
    const ok = await call(tools, 'set_ground', { ...ids, ids: [zone.id, road.id], material: 'tex:slabs', colour: '#dddddd' });
    assert.ok(!ok.result.isError, text(ok));
    assert.deepEqual(calls[calls.length - 1].label, { en: 'Light slabs, pale grey on Place du Marché aux Saules', fr: 'Light slabs, gris clair sur Place du Marché aux Saules' });
    assert.deepEqual([zone.terrainType, road.traceTexture], ['tex:slabs', 'tex:slabs']);
  });

  test('set_ground: a call that changes nothing says so and is not journaled', async () => {
    const { tools, calls, ids, state } = setup();
    await call(tools, 'set_ground', { ...ids, ids: ['fence0'], height_m: 2 });
    const n0 = calls.length, before = state();
    const r = await call(tools, 'set_ground', { ...ids, ids: ['fence0'], height_m: 2 });
    assert.ok(!r.result.isError);
    assert.match(text(r), /nothing changed/);
    assert.equal(r.result.structuredContent.changed, false);
    assert.equal(calls.length, n0);
    assert.equal(state(), before);
  });

  test('edit_objects: five trees brought to 4.5 m keep their feet (world position and the box\'s bottom and centre), one journaled change', async () => {
    const { tools, calls, ids, objects, scene } = setup();
    const trees = objects.filter(o => o.objType === 'arbre');
    const before = trees.map(t => ({ id: t.id, wx: t.wxFloor, wz: t.wzFloor, bottom: t.y + t.h, centre: t.x + t.w / 2, h: t.realHeightFloor }));
    assert.deepEqual(before.map(b => b.h), [8, 9, 10, 11, 12]);
    const r = await call(tools, 'edit_objects', { ...ids, edits: [{ where: { type: 'arbre', species: 'Platane' }, height_m: 4.5 }] });
    assert.ok(!r.result.isError, text(r));
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].label, { en: '5 trees brought to 4.5 m', fr: '5 arbres ramenés à 4,5 m' });
    assert.equal(calls[0].group, scene.name);
    assert.equal(calls[0].ids.length, 5);
    for (const b of before) {
      const t = objects.find(o => o.id === b.id);
      assert.equal(t.realHeightFloor, 4.5);
      assert.equal([t.wxFloor, t.wzFloor].join(), [b.wx, b.wz].join());
      assert.ok(Math.abs(t.y + t.h - b.bottom) < 1e-9, 'bottom');
      assert.ok(Math.abs(t.x + t.w / 2 - b.centre) < 1e-9, 'centre');
    }
    assert.match(text(r), /5 resized \(feet kept/);
    assert.match(text(r), /height 8 → 4.5 m, foot at \(-30, 12\) kept/);
  });

  test('edit_objects: the two fountains removed, one by one or by filter; labels are right in French (feminine) and English', async () => {
    const { tools, calls, ids, objects } = setup();
    const r = await call(tools, 'edit_objects', { ...ids, edits: [{ where: { type: 'fontaine' }, remove: true }] });
    assert.ok(!r.result.isError, text(r));
    assert.deepEqual(calls[0].label, { en: '2 fountains removed', fr: '2 fontaines retirées' });
    assert.equal(objects.filter(o => o.usage === 'fontaine').length, 0);
    assert.match(text(r), /2 removed/);
    const bench = objects.find(o => o.objType === 'banc');
    await call(tools, 'edit_objects', { ...ids, edits: [{ ids: [bench.id], remove: true }] });
    assert.deepEqual(calls[1].label, { en: '1 bench removed', fr: '1 banc retiré' });
    assert.equal(calls[1].group, bench.name, 'one object: its own name');
  });

  test('edit_objects: several edits of one call, merged in the label; each acts on the Scene the earlier ones left', async () => {
    const { tools, calls, ids, objects } = setup();
    const [t0, t1] = objects.filter(o => o.objType === 'arbre');
    const r = await call(tools, 'edit_objects', { ...ids, edits: [{ ids: [t0.id], height_m: 6 }, { ids: [t1.id], height_m: 6 }, { where: { type: 'banc' }, rotation_deg: 90 }, { ids: [t0.id], species: 'Tilleul' }] });
    assert.ok(!r.result.isError, text(r));
    assert.equal(calls[0].label.en, '2 trees brought to 6 m; 2 benches turned to 90°; 1 tree changed to linden');
    assert.equal(calls[0].label.fr, '2 arbres ramenés à 6 m; 2 bancs tournés à 90°; 1 arbre passé en tilleul');
    assert.equal(t0.essence, 'Tilleul');
  });

  test('edit_objects: buildings are not objects here; zones, paths and the Panel neither; outside the zone, nothing happens', async () => {
    const { tools, calls, ids, objects, panel, state, zone } = setup();
    const before = state(), n0 = calls.length;
    const b = objects.find(o => o.objType === 'batiment');
    const bench = objects.find(o => o.objType === 'banc');
    const cases = [
      [{ ids: [b.id], remove: true }, /is a building.*set_building/],
      [{ ids: [b.id], height_m: 3 }, /set_building/],
      [{ ids: [zone.id], remove: true }, /use set_ground/],
      [{ ids: [panel.id], remove: true }, /Scene's Panel/],
      [{ ids: [bench.id], move_to: { x: 500, z: 0 } }, /outside the Scene's zone, 200 m a side/],
      [{ ids: [bench.id], height_m: 0.001 }, /at least 0.05/],
      [{ where: { type: 'banc' }, move_to: { x: 1, z: 1 } }, /moves ONE object/],
      [{ where: { type: 'unicorn' }, remove: true }, /no object matches/],
      [{ ids: [bench.id] }, /say what to do/],
    ];
    for (const [edit, re] of cases) {
      const r = await call(tools, 'edit_objects', { ...ids, edits: [{ ids: [bench.id], height_m: 1 }, edit] });
      assert.equal(r.result.isError, true, JSON.stringify(edit));
      assert.match(text(r), re);
    }
    assert.equal(state(), before, 'a refusal in the 2nd edit leaves even the 1st one unwritten');
    assert.equal(calls.length, n0);
  });

  test('add_object: benches at positions, a label, the images framed on them (area), the group the Scene\'s', async () => {
    const { tools, calls, ids, objects, scene } = setup();
    const n0 = objects.length;
    const r = await call(tools, 'add_object', { ...ids, type: 'banc', at: [{ x: 5, z: 6 }, { x: 9, z: 6 }], rotation_deg: 90 });
    assert.ok(!r.result.isError, text(r));
    assert.equal(objects.length, n0 + 2);
    assert.deepEqual(calls[0].label, { en: '2 benches added', fr: '2 bancs ajoutés' });
    assert.equal(calls[0].group, scene.name);
    assert.deepEqual(calls[0].area, { minX: 1, maxX: 13, minZ: 2, maxZ: 10 });
    const [b1] = objects.slice(-2);
    assert.deepEqual([b1.wxFloor, b1.wzFloor, b1.realHeightFloor], [5, 6, 0.85]);
    assert.match(text(r), /2 objects added \(banc\)/);
    assert.equal(r.result.structuredContent.account.added[0].rotation_deg, 90);
  });

  test('add_object: one tree of a species is grouped under its own name; a copy; a model of the bank', async () => {
    const { tools, calls, ids, objects } = setup();
    const t = await call(tools, 'add_object', { ...ids, species: 'Tilleul', at: [{ x: 3, z: 3 }] });
    assert.ok(!t.result.isError, text(t));
    assert.deepEqual(calls[0].label, { en: '1 tree (linden) added', fr: '1 arbre (tilleul) ajouté' });
    assert.equal(calls[0].group, objects[objects.length - 1].name);
    const src = objects.find(o => o.objType === 'banc');
    const c = await call(tools, 'add_object', { ...ids, copy_of: src.id, at: [{ x: 20, z: 3 }, { x: 24, z: 3 }] });
    assert.ok(!c.result.isError, text(c));
    assert.equal(calls[1].label.en, '2 benches added (copies)');
    assert.match(text(c), /copies of /);
    const m = await call(tools, 'add_object', { ...ids, model: 'bank--fontaine-1.glb', at: [{ x: -20, z: -20 }] });
    assert.ok(!m.result.isError, text(m));
    assert.deepEqual(calls[2].label, { en: '1 fountain added', fr: '1 fontaine ajoutée' });
  });

  test('add_object: outside the zone, no type, an unknown model: refused with the way out, nothing written, no journal', async () => {
    const { tools, calls, ids, state } = setup();
    const before = state(), n0 = calls.length;
    const cases = [
      [{ type: 'banc', at: [{ x: 120, z: 0 }] }, /outside the Scene's zone/],
      [{ at: [{ x: 0, z: 0 }] }, /exactly one of type/],
      [{ model: 'nope.glb', at: [{ x: 0, z: 0 }] }, /No model "nope.glb".*bundled: /],
      [{ type: 'banc', at: [] }, /at: must have at least 1 items/],
      [{ copy_of: 'zzz', at: [{ x: 0, z: 0 }] }, /no object has the id "zzz"/],
    ];
    for (const [args, re] of cases) {
      const r = await call(tools, 'add_object', { ...ids, ...args });
      assert.equal(r.result.isError, true, JSON.stringify(args));
      assert.match(text(r), re);
    }
    assert.equal(state(), before);
    assert.equal(calls.length, n0);
  });

  test('add_object: an owned model is offered through deps.ownedModels', async () => {
    const { tools, ids, objects } = setup(['statue.glb']);
    const r = await call(tools, 'add_object', { ...ids, model: 'statue.glb', at: [{ x: 2, z: 2 }], height_m: 3 });
    assert.ok(!r.result.isError, text(r));
    assert.deepEqual([objects[objects.length - 1].modelFile, objects[objects.length - 1].realHeightFloor], ['statue.glb', 3]);
  });

  test('the labels read well: colours named for both languages, genders and numbers', () => {
    assert.equal(colourName('#26282b', 'en'), 'black');
    assert.equal(colourName('#26282b', 'fr', { fem: true, n: 3 }), 'noires');
    assert.equal(colourName('#26282b', 'fr', { fem: false, n: 1 }), 'noir');
    assert.equal(colourName('#dddddd', 'en'), 'pale grey');
    assert.equal(colourName('#dddddd', 'fr'), 'gris clair');
    assert.equal(colourName('#e8e4dc', 'en'), 'pale beige');
    assert.equal(colourName('#808080', 'en'), 'grey');
    assert.equal(colourName('#7a5230', 'en'), 'brown');
    assert.equal(colourName('#3a7a3a', 'fr', { fem: true, n: 2 }), 'vertes');
    assert.equal(colourName('#c8a24a', 'en'), 'yellow');
    // A sand-coloured stone is beige, a saturated pale yellow stays yellow (saturation 0.46 and 1; the limit is 0.6).
    assert.equal(colourName('#e6d8bc', 'en'), 'pale beige');
    assert.equal(colourName('#ffe680', 'en'), 'pale yellow');
    assert.equal(colourName('#ffffff', 'fr', { fem: true, n: 2 }), 'blanches');
    const fence = { id: 'f', type: 'tracé', tracéType: 'cloture', name: '' };
    assert.deepEqual(groundLabel({ height_m: 1.2 }, { material: undefined }, [fence]), { en: 'Fence 1.2 m', fr: 'Clôture de 1,2 m' });
    assert.deepEqual(groundLabel({ colour: 'natural' }, {}, [{ ...fence, name: 'Gate' }]), { en: 'Natural colour on Gate', fr: 'Couleur naturelle sur Gate' });
    // The colour agrees with « teinte », not with the fences: « noires » here would be a fault.
    const tint = groundLabel({ colour: '#26282b' }, {}, [fence, { ...fence, id: 'x2' }, { ...fence, id: 'x3' }]);
    assert.match(tint.fr, /^Teinte noire sur /);
    assert.match(tint.en, /^Black tint on /);
    assert.deepEqual(editLabel({ edits: [{ ids: ['a'], remove: true }] }, { edits: [{ ids: ['a'] }], objects: [{ id: 'a', type: 'fontaine' }] }), { en: '1 fountain removed', fr: '1 fontaine retirée' });
    assert.deepEqual(addLabel({ species: 'Platane' }, { what: 'arbre', added: [{}, {}] }), { en: '2 trees (plane) added', fr: '2 arbres (platane) ajoutés' });
    assert.deepEqual(addLabel({ type: 'poubelle' }, { what: 'poubelle', added: [{}] }), { en: '1 litter bin added', fr: '1 poubelle ajoutée' });
  });
});
