/**
 * tests/scene-corrections.test.mjs: the decisions that correct a Scene's ground and objects (src/scene-corrections.js) on a
 * real Scene (Eguisheim laid as an import lays it, tests/helpers/ground-scene.mjs, © OpenStreetMap contributors, ODbL).
 * The tools around them (labels, the journal, the answers) are tested in tests/mcp-scene-tools.test.mjs.
 */
import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { groundScene, newObject } from './helpers/ground-scene.mjs';

const C = await import('../src/scene-corrections.js');
const { installerTexturesUtilisateur } = await import('../src/textures-utilisateur.js');
const { WALL_PX_PER_UNIT_3D } = await import('../src/constants.js');

const S = () => groundScene();
const state = (objects) => JSON.stringify(objects);
const refused = (fn, re) => assert.throws(fn, (e) => e instanceof C.SceneCorrectionError && re.test(e.message), String(re));
/** A texture of « My textures » as the registry holds it. */
const userTexture = (dossier, usages, extra = {}) => ({ dossier, grain: `g-${dossier}`, usages, nom: `Texture ${dossier}`, teinte: '#aaaaaa', nature: 'couleur', ...extra });

describe('ground materials: the application\'s own', () => {
  afterEach(() => installerTexturesUtilisateur([]));

  test('a Zone takes a ground kind by its id, its English or French name, accents ignored; an unknown one is refused with the list', () => {
    assert.equal(C.resolveZoneMaterial('paves'), 'paves');
    assert.equal(C.resolveZoneMaterial('Cobbles'), 'paves');
    assert.equal(C.resolveZoneMaterial('Pavés'), 'paves');
    assert.equal(C.resolveZoneMaterial('beton'), 'béton');
    assert.equal(C.resolveZoneMaterial('int:sol:gravier'), 'gravier');
    refused(() => C.resolveZoneMaterial('unobtainium'), /Unknown ground "unobtainium".*Valid: .*herbe \(Grass\).*paves \(Cobbles\).*eau \(Water\)/);
    refused(() => C.resolveZoneMaterial(''), /ground kind/);
  });

  test('a user texture is refused for the ground when its usages do not include "sol", with its usages in the sentence', () => {
    installerTexturesUtilisateur([userTexture('granite', ['sol-int', 'mur-int']), userTexture('slabs', ['sol', 'route'])]);
    refused(() => C.resolveZoneMaterial('tex:granite'), /does not serve the ground \(its usages: sol-int, mur-int/);
    assert.equal(C.resolveZoneMaterial('tex:slabs'), 'tex:slabs');
    refused(() => C.resolveZoneMaterial('tex:nowhere'), /No texture "tex:nowhere" is available/);
  });

  test('a Path takes what the Path window offers for its kind; the kind\'s own texture is "original"', () => {
    assert.equal(C.resolvePathMaterial('route', 'paves'), 'int:sol:paves');
    assert.equal(C.resolvePathMaterial('route', 'int:sol:paves'), 'int:sol:paves');
    assert.equal(C.resolvePathMaterial('chemin', 'gravier'), 'int:sol:gravier');
    assert.equal(C.resolvePathMaterial('muret', 'Dressed stone'), 'int:facade:pierre');
    assert.equal(C.resolvePathMaterial('route', 'original'), null);
    refused(() => C.resolvePathMaterial('route', 'gravier'), /Unknown material "gravier" for a route \(road\)\. Valid: .*paves/);
    refused(() => C.resolvePathMaterial('trottoir', 'paves'), /takes no texture/);
    refused(() => C.resolvePathMaterial('barriere', 'paves'), /takes no texture/);
  });

  test('a user texture for a Path must serve the kind: its usages are checked', () => {
    installerTexturesUtilisateur([userTexture('slabs', ['sol', 'route']), userTexture('bricks', ['mur-ext', 'muret'])]);
    assert.equal(C.resolvePathMaterial('route', 'tex:slabs'), 'tex:slabs');
    refused(() => C.resolvePathMaterial('chemin', 'tex:slabs'), /does not serve a chemin \(path\) \(its usages: sol, route.*include "chemin"/);
    refused(() => C.resolvePathMaterial('route', 'tex:bricks'), /does not serve a route \(road\) \(its usages: mur-ext, muret/);
    assert.equal(C.resolvePathMaterial('muret', 'tex:bricks'), 'tex:bricks');
  });
});

describe('set_ground: choosing, and changing', () => {
  afterEach(() => installerTexturesUtilisateur([]));

  test('a filter by name takes every Zone and Path of that name, and only those; ids take exactly theirs', () => {
    const { objects, fenceIds } = S();
    assert.equal(objects.filter(o => o.type === 'tracé' && o.name === 'Palace gate').length, 3);
    assert.deepEqual(C.selectGround(objects, { where: { name: 'palace GATE' } }).map(o => o.id), fenceIds);
    const roads = objects.filter(o => o.tracéType === 'route');
    assert.deepEqual(C.selectGround(objects, { where: { kind: 'route' } }).map(o => o.id), roads.map(o => o.id));
    assert.deepEqual(C.selectGround(objects, { where: { kind: 'haie' } }).map(o => o.id), ['hedge0']);
    assert.deepEqual(C.selectGround(objects, { ids: ['fence1'] }).map(o => o.id), ['fence1']);
    assert.ok(roads.length > 5 && roads.length < objects.filter(o => o.type === 'tracé').length, 'the filter is a strict subset of the Scene\'s ground');
  });

  test('a filter that names nothing, matches nothing, or mixes ids and filter is refused; buildings and objects go to their tools', () => {
    const { objects } = S();
    refused(() => C.selectGround(objects, { where: {} }), /would match everything/);
    refused(() => C.selectGround(objects, { where: { name: 'Nowhere Street' } }), /No Zone or Path matches/);
    refused(() => C.selectGround(objects, { where: { kind: 'tank' } }), /where\.kind "tank" is unknown/);
    refused(() => C.selectGround(objects, { ids: ['fence0'], where: { kind: 'route' } }), /not both/);
    refused(() => C.selectGround(objects, {}), /Name what to change/);
    refused(() => C.selectGround(objects, { ids: ['nope'] }), /No Zone or Path has the id "nope"/);
    refused(() => C.selectGround(objects, { ids: [objects.find(o => o.objType === 'batiment').id] }), /is a building.*set_building/);
    refused(() => C.selectGround(objects, { ids: [objects.find(o => o.objType === 'arbre').id] }), /is an object: use edit_objects/);
  });

  test('a Zone and the roads that cross it take one material and one tint in a call; the account counts Zones and Paths', () => {
    const { objects, zone } = S();
    const roads = objects.filter(o => o.tracéType === 'route' && !o.traceTexture).slice(0, 3);
    for (const r of roads) r.name = 'La Place';
    zone.name = 'La Place';
    const a = C.correctGround(objects, { where: { name: 'La Place' }, material: 'paves', colour: '#e8e4dc' });
    assert.equal(a.zones.changed, 1);
    assert.equal(a.paths.changed, 3);
    assert.deepEqual(a.paths.by_kind, { route: 3 });
    assert.equal(zone.terrainType, 'paves');
    assert.equal(zone.terrainColor, '#e8e4dc');
    for (const r of roads) assert.deepEqual([r.traceTexture, r.color], ['int:sol:paves', '#e8e4dc']);
    assert.equal(a.selected, 4);
  });

  test('a Zone given another material loses its tint (the terrain window\'s rule), unless a colour comes with it', () => {
    const { objects, zone } = S();
    zone.terrainColor = '#aa8855';
    const a = C.correctGround(objects, { ids: [zone.id], material: 'gravier' });
    assert.equal(zone.terrainType, 'gravier');
    assert.equal(zone.terrainColor, undefined);
    assert.match(a.notes.join(' '), /had a tint: cleared/);
    C.correctGround(objects, { ids: [zone.id], material: 'sable', colour: '#c8b080' });
    assert.deepEqual([zone.terrainType, zone.terrainColor], ['sable', '#c8b080']);
  });

  test('the material\'s own colour stores no tint; "natural" clears it; water takes none', () => {
    const { objects, zone } = S();
    zone.terrainColor = '#112233';
    const a = C.correctGround(objects, { ids: [zone.id], colour: '#928B80' });   // paves' swatch
    assert.equal(zone.terrainColor, undefined);
    assert.match(a.notes.join(' '), /own colour: no tint is stored/);
    zone.terrainColor = '#112233';
    C.correctGround(objects, { ids: [zone.id], colour: 'natural' });
    assert.equal(zone.terrainColor, undefined);
    const before = state(objects);
    refused(() => C.correctGround(objects, { ids: ['pond0'], colour: '#223344' }), /Water takes no tint/);
    refused(() => C.correctGround(objects, { ids: [zone.id, 'pond0'], colour: '#223344' }), /Water takes no tint/);
    assert.equal(state(objects), before, 'a refusal writes nothing');
  });

  test('a height is for walls, fences, hedges and barriers: refused on a road, a Zone, a pavement; within 0.1 to 10 m', () => {
    const { objects, zone, fenceIds } = S();
    const before = state(objects);
    const road = objects.find(o => o.tracéType === 'route');
    refused(() => C.correctGround(objects, { ids: [road.id], height_m: 2 }), /height_m applies to .*cloture \(fence\).*route \(road\)/);
    refused(() => C.correctGround(objects, { ids: [zone.id], height_m: 2 }), /height_m applies to .*Zone/);
    refused(() => C.correctGround(objects, { ids: [...fenceIds, road.id], height_m: 2 }), /route/);
    refused(() => C.correctGround(objects, { ids: fenceIds, height_m: 0.01 }), /between 0.1 and 10/);
    refused(() => C.correctGround(objects, { ids: fenceIds, height_m: 11 }), /between 0.1 and 10/);
    assert.equal(state(objects), before, 'every refusal wrote nothing, the fences kept their height');
    const a = C.correctGround(objects, { ids: fenceIds, height_m: 3.4, colour: '#26282b' });
    assert.equal(a.paths.changed, 3);
    for (const id of fenceIds) { const f = objects.find(o => o.id === id); assert.deepEqual([f.wallHeight, f.color], [3.4, '#26282b']); }
  });

  test('an invalid colour or an unknown material is refused with the choices, nothing written; nothing asked is refused', () => {
    const { objects, fenceIds } = S();
    const before = state(objects);
    refused(() => C.correctGround(objects, { ids: fenceIds, colour: 'black' }), /#rrggbb/);
    refused(() => C.correctGround(objects, { ids: fenceIds, material: 'chrome' }), /Unknown material "chrome" for a cloture \(fence\)\. Valid: .*cloture/);
    refused(() => C.correctGround(objects, { ids: fenceIds }), /Say what to change/);
    assert.equal(state(objects), before);
  });

  test('a path\'s colour stays when its texture changes, and the account says it tints the new one', () => {
    const { objects } = S();
    const road = objects.find(o => o.tracéType === 'route' && !o.traceTexture);
    road.color = '#556677';
    const a = C.correctGround(objects, { ids: [road.id], material: 'paves' });
    assert.equal(road.color, '#556677');
    assert.match(a.notes.join(' '), /keep the colour they had/);
    C.correctGround(objects, { ids: [road.id], colour: 'natural' });
    assert.equal(road.color, '#888888');
    C.correctGround(objects, { ids: [road.id], material: 'original' });
    assert.equal(road.traceTexture, undefined);
  });

  test('a call that changes nothing reports nothing changed', () => {
    const { objects, fenceIds } = S();
    C.correctGround(objects, { ids: fenceIds, height_m: 3.4 });
    const a = C.correctGround(objects, { ids: fenceIds, height_m: 3.4 });
    assert.deepEqual(a.changed_ids, []);
    assert.equal(a.paths.unchanged, 3);
  });
});

describe('edit_objects: the foot stays, the targets are the objects\' only', () => {
  const ctxOf = (panel, owned = []) => ({ panel, owned });
  const trees = (objects) => objects.filter(o => o.objType === 'arbre');
  const foot = (o) => ({ wx: o.wxFloor, wz: o.wzFloor, bottom: o.y + o.h, centre: o.x + o.w / 2 });

  test('a tree brought to 4.5 m keeps its foot: the world position AND the box\'s bottom and centre; proportions kept', () => {
    const { objects, panel } = S();
    const t = trees(objects)[4];
    const before = { ...foot(t), ratio: t.w / t.h, h: t.realHeightFloor };
    assert.equal(before.h, 12);
    C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [t.id], height_m: 4.5 }] });
    const after = foot(t);
    assert.equal(t.realHeightFloor, 4.5);
    assert.equal(after.wx, before.wx); assert.equal(after.wz, before.wz);
    assert.ok(Math.abs(after.bottom - before.bottom) < 1e-9, 'the bottom of the box');
    assert.ok(Math.abs(after.centre - before.centre) < 1e-9, 'the centre of the box');
    assert.ok(Math.abs(t.w / t.h - before.ratio) < 1e-9, 'proportions kept');
    assert.ok(Math.abs(t.h - 4.5 * WALL_PX_PER_UNIT_3D) < 1e-6 || t.h < 12 * WALL_PX_PER_UNIT_3D, 'the box shrank with the tree');
  });

  test('a filter brings every tree of a species: exactly those, and the other objects are untouched', () => {
    const { objects, panel } = S();
    const linden = trees(objects)[4];
    linden.essence = 'Tilleul';
    const others = JSON.stringify(objects.filter(o => o.objType !== 'arbre'));
    const a = C.correctObjects(objects, ctxOf(panel), { edits: [{ where: { type: 'arbre', species: 'Platane' }, height_m: 4.5 }] });
    assert.equal(a.totals.resized, 4);
    for (const t of trees(objects).slice(0, 4)) assert.equal(t.realHeightFloor, 4.5);
    assert.equal(linden.realHeightFloor, 12, 'the linden is not a plane tree');
    assert.equal(JSON.stringify(objects.filter(o => o.objType !== 'arbre')), others);
    const conifer = objects.find(o => o.objType === 'conifere');
    assert.equal(conifer.realHeightFloor, 12);
  });

  test('a filter by radius or box takes what is inside; a filter matching nothing or nothing named is refused', () => {
    const { objects } = S();
    const near = C.selectObjects(objects, { where: { near: { x: -30, z: 12, radius_m: 7 } } }, 0);
    assert.deepEqual(near.map(o => o.objType), ['arbre', 'arbre']);
    const box = C.selectObjects(objects, { where: { type: 'banc', box: { min_x: 0, max_x: 12, min_z: 15, max_z: 25 } } }, 0);
    assert.equal(box.length, 1);
    refused(() => C.selectObjects(objects, { where: { type: 'banc', near: { x: 500, z: 500, radius_m: 3 } } }, 2), /edits\[2\]: no object matches/);
    refused(() => C.selectObjects(objects, { where: {} }, 0), /would match everything/);
    refused(() => C.selectObjects(objects, { where: { colour: 'red' } }, 0), /would match everything|not a filter/);
    refused(() => C.selectObjects(objects, { ids: ['x'], where: { type: 'banc' } }, 0), /not both/);
  });

  test('a model is chosen by its use: the two fountains are "fontaine", and are removed', () => {
    const { objects, panel } = S();
    const fountains = objects.filter(o => o.usage === 'fontaine');
    assert.equal(fountains.length, 2);
    const a = C.correctObjects(objects, ctxOf(panel), { edits: [{ where: { type: 'fontaine' }, remove: true }] });
    assert.equal(a.totals.removed, 2);
    assert.equal(objects.filter(o => o.usage === 'fontaine').length, 0);
    assert.equal(a.objects[0].type, 'fontaine');
  });

  test('buildings, Zones, Paths and the Panel are not objects: refused with the tool to use instead', () => {
    const { objects, panel, zone } = S();
    const b = objects.find(o => o.objType === 'batiment');
    const before = state(objects);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [b.id], remove: true }] }), /is a building.*set_building/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [b.id], height_m: 5 }] }), /set_building/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [zone.id], remove: true }] }), /set_ground/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [panel.id], remove: true }] }), /Scene's Panel/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ where: { type: 'batiment' }, remove: true }] }), /no object matches/);
    assert.equal(state(objects), before);
  });

  test('a filter by name or type never matches a building even when it shares the name', () => {
    const { objects } = S();
    const b = objects.find(o => o.objType === 'batiment' && o.name);
    refused(() => C.selectObjects(objects, { where: { name: b.name } }, 0), /no object matches/);
  });

  test('move_to puts ONE object on the Ground at (x, z), inside the zone; many, or outside, are refused', () => {
    const { objects, panel } = S();
    const bench = objects.find(o => o.objType === 'banc');
    const y0 = bench.y;
    C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [bench.id], move_to: { x: 20, z: -5 } }] });
    assert.deepEqual([bench.wxFloor, bench.wzFloor], [20, -5]);
    assert.ok(Math.abs(bench.x + bench.w / 2 - (panel.x + panel.w / 2 + 20 * WALL_PX_PER_UNIT_3D)) < 1e-6, 'the box is centred on x');
    assert.ok(Math.abs(bench.y - y0) < 1e-6, 'still on the ground: the bottom of its box did not move');
    const before = state(objects);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [bench.id], move_to: { x: 101, z: 0 } }] }), /outside the Scene's zone, 200 m a side/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [bench.id], move_to: { x: 0, z: -100.5 } }] }), /outside/);
    const two = objects.filter(o => o.objType === 'banc').map(o => o.id);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: two, move_to: { x: 0, z: 0 } }] }), /move_to moves ONE object/);
    assert.equal(state(objects), before);
  });

  test('a turn, a species and a model: each within its rules, with the list when refused', () => {
    const { objects, panel } = S();
    const tree = trees(objects)[0], fountain = objects.find(o => o.usage === 'fontaine'), bench = objects.find(o => o.objType === 'banc');
    C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [bench.id], rotation_deg: 90 }, { ids: [tree.id], species: 'Tilleul' }, { ids: [fountain.id], model: 'bank--fontaine-2.glb' }] });
    assert.ok(Math.abs(bench.rotY - Math.PI / 2) < 1e-12);
    assert.equal(tree.essence, 'Tilleul');
    assert.equal(fountain.modelFile, 'bank--fontaine-2.glb');
    const before = state(objects);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [tree.id], species: 'Cedre' }] }), /is a conifere.*chosen among its type's \(Platane \(Plane\)/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [tree.id], species: 'Baobab' }] }), /Unknown species "Baobab"\. For a arbre: Platane/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [bench.id], species: 'Platane' }] }), /has no species/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [tree.id], model: 'bank--banc-1.glb' }] }), /model changes the model of a MODEL object/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [fountain.id], model: 'nope.glb' }] }), /No model "nope.glb".*bundled: bank--fontaine-1.glb.*none of yours/);
    refused(() => C.correctObjects(objects, ctxOf(panel, ['mine.glb']), { edits: [{ ids: [fountain.id], model: 'nope.glb' }] }), /yours \(« My models »\): mine\.glb/);
    assert.equal(state(objects), before, 'the refusals wrote nothing');
    assert.equal(C.correctObjects(objects, ctxOf(panel, ['mine.glb']), { edits: [{ ids: [fountain.id], model: 'mine.glb' }] }).totals.model, 1);
    assert.equal(fountain.modelFile, 'mine.glb');
  });

  test('remove stands alone; an object removed cannot be edited again; an edit says what to do; heights are bounded', () => {
    const { objects, panel } = S();
    const t = trees(objects)[0];
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [t.id], remove: true, height_m: 3 }] }), /remove stands alone/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [t.id] }] }), /say what to do/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [t.id], height_m: 0 }] }), /between 0.05 and 200/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [t.id], height_m: 500 }] }), /between 0.05 and 200/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [t.id], remove: true }, { ids: [t.id], height_m: 3 }] }), /no object has the id/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [t.id], scale: 2 }] }), /scale is not known/);
    refused(() => C.correctObjects(objects, ctxOf(panel), { edits: [] }), /a list of edits/);
  });

  test('a height beyond the editor\'s 10 to 400 % of the size slider rebases it: the result is still representable', () => {
    const { objects, panel } = S();
    const t = trees(objects)[0];
    C.correctObjects(objects, ctxOf(panel), { edits: [{ ids: [t.id], height_m: 60 }] });
    assert.equal(t.realHeightFloor, 60);
    assert.ok(Math.abs(t.baseH - t.h) < 1e-9, 'the base follows when the slider could not reach it');
  });
});

describe('add_object: a built-in object, a tree, a model, a copy', () => {
  const ctxOf = (panel, scene, owned = []) => ({ panel, scene, newObject, owned });

  test('a bench stands on the Ground at (x, z), at its usual height, named without clashing', () => {
    const { objects, panel, scene } = S();
    const n0 = objects.length;
    const a = C.addObjects(objects, ctxOf(panel, scene), { type: 'banc', at: [{ x: 5, z: 6 }, { x: 8, z: 6, rotation_deg: 180 }] });
    assert.equal(objects.length, n0 + 2);
    assert.equal(a.added.length, 2);
    const [b1, b2] = objects.slice(-2);
    assert.deepEqual([b1.objType, b1.wxFloor, b1.wzFloor, b1.realHeightFloor], ['banc', 5, 6, 0.85]);
    assert.ok(Math.abs(b1.x + b1.w / 2 - (panel.x + panel.w / 2 + 5 * WALL_PX_PER_UNIT_3D)) < 1e-6);
    assert.ok(Math.abs(b2.rotY - Math.PI) < 1e-12);
    assert.notEqual(b1.name, b2.name);
    assert.ok(![...objects.slice(0, -2)].some(o => o.name === b1.name || o.name === b2.name), 'a new name clashes with none');
    assert.deepEqual(a.added.map(x => x.id), [b1.id, b2.id]);
  });

  test('a tree of a species: its type, its essence, a variant, its usual height or the one asked; the foot stays on its position', () => {
    const { objects, panel, scene } = S();
    C.addObjects(objects, ctxOf(panel, scene), { species: 'Platane', at: [{ x: 1, z: 2 }, { x: 3, z: 4, height_m: 5.5 }], height_m: 7 });
    const [t1, t2] = objects.slice(-2);
    assert.deepEqual([t1.objType, t1.essence, t1.realHeightFloor], ['arbre', 'Platane', 7]);
    assert.ok(t1.variante >= 1 && t1.variante <= 3);
    assert.equal(t2.realHeightFloor, 5.5);
    C.addObjects(objects, ctxOf(panel, scene), { species: 'Platane', at: [{ x: 9, z: 9 }] });
    assert.equal(objects[objects.length - 1].realHeightFloor, 18, 'the species\' usual height');
    for (const t of [t1, t2]) assert.ok(Math.abs(t.x + t.w / 2 - (panel.x + panel.w / 2 + t.wxFloor * WALL_PX_PER_UNIT_3D)) < 1e-6, 'centred on its position');
  });

  test('a model: a bundled one takes its use, its ratio and a name; an owned one by its file name; an unknown one is refused with the lists', () => {
    const { objects, panel, scene } = S();
    C.addObjects(objects, ctxOf(panel, scene), { model: 'bank--fontaine-1.glb', at: [{ x: -10, z: -10 }] });
    const m = objects[objects.length - 1];
    assert.deepEqual([m.objType, m.modelFile, m.usage, m.realHeightFloor], ['modele', 'bank--fontaine-1.glb', 'fontaine', 1.8]);
    C.addObjects(objects, ctxOf(panel, scene, ['statue.glb']), { model: 'statue.glb', at: [{ x: -12, z: -10 }], height_m: 3 });
    const own = objects[objects.length - 1];
    assert.deepEqual([own.modelFile, own.realHeightFloor, own.usage], ['statue.glb', 3, undefined]);
    refused(() => C.addObjects(objects, ctxOf(panel, scene), { model: 'unknown.glb', at: [{ x: 0, z: 0 }] }), /No model "unknown.glb".*bundled: .*yours/);
  });

  test('a copy keeps the source\'s height, turn, species and model, takes the new position, leaves its group', () => {
    const { objects, panel, scene } = S();
    const src = objects.find(o => o.objType === 'arbre');
    src.rotY = 1; src.groupId = 'terrace-1'; src.groupLabel = 'Row';
    const a = C.addObjects(objects, ctxOf(panel, scene), { copy_of: src.id, at: [{ x: 40, z: 40 }, { x: 44, z: 40, height_m: 6 }] });
    const [c1, c2] = objects.slice(-2);
    assert.deepEqual([c1.essence, c1.realHeightFloor, c1.rotY, c1.wxFloor, c1.wzFloor], [src.essence, src.realHeightFloor, 1, 40, 40]);
    assert.equal(c1.groupId, undefined);
    assert.equal(c2.realHeightFloor, 6);
    assert.notEqual(c1.id, src.id);
    assert.equal(src.groupId, 'terrace-1', 'the source is untouched');
    assert.equal(a.source, src.id);
    assert.equal(new Set(objects.map(o => o.id)).size, objects.length);
  });

  test('an object outside the Scene\'s zone, an unknown type, nothing or several things to add, a building to copy: refused, nothing written', () => {
    const { objects, panel, scene } = S();
    const before = state(objects);
    const ctx = ctxOf(panel, scene);
    refused(() => C.addObjects(objects, ctx, { type: 'banc', at: [{ x: 0, z: 0 }, { x: 150, z: 0 }] }), /at\[1\] \(150, 0\) is outside the Scene's zone, 200 m a side/);
    refused(() => C.addObjects(objects, ctx, { type: 'banc', at: [{ x: 0, z: -100.5 }] }), /outside/);
    refused(() => C.addObjects(objects, ctx, { type: 'throne', at: [{ x: 0, z: 0 }] }), /Unknown object type "throne"\. Built-in objects: .*banc \(Bench\)/);
    refused(() => C.addObjects(objects, ctx, { type: 'mur', at: [{ x: 0, z: 0 }] }), /Unknown object type "mur"/);
    refused(() => C.addObjects(objects, ctx, { at: [{ x: 0, z: 0 }] }), /exactly one of type/);
    refused(() => C.addObjects(objects, ctx, { type: 'banc', species: 'Platane', at: [{ x: 0, z: 0 }] }), /exactly one of type.*type, species were given/);
    refused(() => C.addObjects(objects, ctx, { copy_of: objects.find(o => o.objType === 'batiment').id, at: [{ x: 0, z: 0 }] }), /is a building/);
    refused(() => C.addObjects(objects, ctx, { type: 'banc', at: [] }), /a list of positions/);
    refused(() => C.addObjects(objects, ctx, { type: 'banc', at: [{ x: 0, z: 0 }], height_m: 0 }), /height_m must be between/);
    assert.equal(state(objects), before);
  });

  test('the catalogue is the « Add » menu\'s: no wall, opening, light, building or model', () => {
    const types = C.builtInObjectTypes().map(t => t.type);
    for (const t of ['arbre', 'banc', 'lampadaire', 'fontaine', 'voiture']) assert.ok(types.includes(t), t);
    for (const t of ['mur', 'mur_coin', 'fenetre_ouverte', 'porte_ouverte', 'escalier', 'baie_vitree', 'lumiere', 'modele', 'batiment']) assert.ok(!types.includes(t), t);
  });

  test('areaOfPositions frames the positions with a margin', () => {
    assert.deepEqual(C.areaOfPositions([{ x: 1, z: 2 }, { x: 5, z: -3 }], 2), { minX: -1, maxX: 7, minZ: -5, maxZ: 4 });
  });
});
