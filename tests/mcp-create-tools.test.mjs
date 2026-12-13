/**
 * tests/mcp-create-tools.test.mjs: the tools that create (add_building, add_path, add_zone, src/mcp-create-tools.js) on a real Scene
 * (tests/helpers/ground-scene.mjs), first through a stand-in `deps.change` that runs `apply` on the live objects (labels, group, ids,
 * the states that frame the images, refusals), then through the REAL journal wrapper (src/ai-changes.js): one undo step per call, a
 * creation refused then validated leaves the Scene as it was. The decisions are in tests/scene-creations.test.mjs.
 */
import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { groundScene } from './helpers/ground-scene.mjs';

const { handleMessage } = await import('../src/mcp-protocol.js');
const { makeTools } = await import('../src/mcp-tools.js');
const { makeAiChangeRunner } = await import('../src/ai-changes.js');
const { buildingAddedLabel, pathAddedLabel, zoneAddedLabel } = await import('../src/mcp-create-tools.js');
const { groundRingsOf } = await import('../src/building-reading.js');
const { estUnBatimentPlace } = await import('../src/batiment-element.js');

const call = (tools, name, args) => handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { tools, serverInfo: { name: 'storyboarder', version: 't' } });
const text = (r) => r.result.content[0].text;
const insideRing = (p, q) => { let d = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i].z > p.z) !== (q[j].z > p.z) && p.x < (q[j].x - q[i].x) * (p.z - q[i].z) / (q[j].z - q[i].z) + q[i].x) d = !d; return d; };

/** Free ground 30 m a side in the Scene. */
function freeSpot(objects){
  const rings = objects.filter(estUnBatimentPlace).flatMap(o => groundRingsOf(o));
  for (let x = -80; x <= 80; x += 5) for (let z = -80; z <= 80; z += 5) {
    let ok = true;
    for (let dx = -15; dx <= 15 && ok; dx += 1.5) for (let dz = -15; dz <= 15 && ok; dz += 1.5) if (rings.some(r => insideRing({ x: x + dx, z: z + dz }, r))) ok = false;
    if (ok) return { x, z };
  }
  return null;
}

/** A Scene and its tools through a stand-in `deps.change`; `calls` records each meta. */
function setup(){
  const g = groundScene();
  const calls = [];
  const tools = makeTools({ scenes: () => [g.scene], translate: (en) => en, change: async (s, meta, apply) => { calls.push(meta); return apply(g.objects); } });
  return { ...g, tools, calls, ids: { scene_id: g.scene.id }, spot: freeSpot(g.objects), state: () => JSON.stringify(g.objects) };
}

/** The same with the REAL journal wrapper; `views` records the states each call's images are framed on. */
function journaled(){
  const g = groundScene();
  const stack = [], views = [];
  const runner = makeAiChangeRunner({
    sceneObjects: (id) => (id === g.scene.id ? g.objects : null), sceneName: () => g.scene.name, busy: () => null, open: async () => {},
    view: (states, area) => { views.push({ states: states.map(s => s.id), area }); return null; }, image: async () => null,
    snapshot: () => stack.push(JSON.stringify(g.objects)), dropSnapshot: () => stack.pop(), undoDepth: () => stack.length, undoStack: () => stack,
    render: () => {}, changed: () => {},
  });
  const undo = () => { const s = JSON.parse(stack.pop()); g.objects.splice(0, g.objects.length, ...s); runner.reconcile(); };
  const tools = makeTools({ scenes: () => [g.scene], translate: (en) => en, change: (s, meta, apply) => runner.change(s, meta, apply) });
  return { ...g, tools, runner, stack, views, undo, ids: { scene_id: g.scene.id }, spot: freeSpot(g.objects), state: () => JSON.stringify(g.objects) };
}

describe('MCP, the tools that create, on a real Scene', () => {
  test('three tools after the ground tools, closed schemas, descriptions that say the frame, the refusals and the tools to correct with', () => {
    const { tools } = setup();
    const names = tools.map(t => t.name);
    for (const n of ['add_building', 'add_path', 'add_zone']) {
      assert.ok(names.includes(n), n);
      assert.ok(names.indexOf(n) > names.indexOf('add_object'), `${n} after add_object`);
      const t = tools.find(x => x.name === n);
      assert.equal(t.inputSchema.additionalProperties, false);
      assert.match(t.description, /x east, z south/);
    }
    const b = tools.find(t => t.name === 'add_building').description;
    assert.match(b, /ON another building.*AGAINST one is right/);
    assert.match(b, /crosses itself/);
    assert.match(b, /read_building.*set_building and set_openings/);
    assert.match(tools.find(t => t.name === 'add_path').description, /route, chemin, trottoir, muret, cloture, haie/);
    assert.match(tools.find(t => t.name === 'add_zone').description, /herbe, gazon.*paves/);
  });

  test('add_building: one call, labelled in both languages with no id nor colour code, grouped under its name, framed on the building it makes', async () => {
    const { tools, calls, ids, spot, objects } = setup();
    const r = await call(tools, 'add_building', { ...ids, centre: spot, width_m: 12, depth_m: 8, levels: { heights_m: [4.3, 3] }, roof: { shape: 'deux-pans' }, facade: { colour: '#e9dfc6' }, name: 'Kiosk' });
    assert.ok(!r.result.isError, text(r));
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0].label, { en: 'Building added, 2 levels, gable roof, pale beige facade', fr: 'Bâtiment ajouté, 2 niveaux, toit à deux pans, façade beige clair' });
    assert.equal(calls[0].group, 'Kiosk');
    const id = r.result.structuredContent.account.id;
    assert.deepEqual(calls[0].ids, [id], 'ids: what is created');
    assert.equal(calls[0].created.length, 1);
    assert.equal(calls[0].created[0].id, id, 'the dry run\'s state has the id the live one gets');
    assert.equal(calls[0].created[0].batiment.murs.length, objects.find(o => o.id === id).batiment.murs.length);
    for (const l of [calls[0].label.en, calls[0].label.fr]) { assert.doesNotMatch(l, /#|o\d+/); }
    assert.match(text(r), /2 levels \(4.3, 3 m, ground floor first\), roof deux-pans/);
    assert.match(text(r), /read_building/);
  });

  test('add_path and add_zone: labels with length, height, area and the tint named; the zone named by its ground', async () => {
    const { tools, calls, ids } = setup();
    const p = await call(tools, 'add_path', { ...ids, kind: 'cloture', points: [{ x: 0, z: 40 }, { x: 24, z: 40 }], height_m: 1.8, colour: '#26282b' });
    assert.ok(!p.result.isError, text(p));
    assert.deepEqual(calls[0].label, { en: 'Fence added, 24 m, 1.8 m high, black', fr: 'Clôture ajoutée, 24 m, 1,8 m de haut, noire' });
    const w = await call(tools, 'add_path', { ...ids, kind: 'muret', points: [{ x: 0, z: 44 }, { x: 10, z: 44 }], material: 'pierre' });
    assert.ok(!w.result.isError, text(w));
    assert.deepEqual(calls[1].label, { en: 'Low wall added, 10 m, dressed stone', fr: 'Muret ajouté, 10 m, pierre de taille' });
    const z = await call(tools, 'add_zone', { ...ids, outline: [{ x: 0, z: 50 }, { x: 20, z: 50 }, { x: 20, z: 60 }, { x: 0, z: 60 }], material: 'herbe', colour: '#3f7a35' });
    assert.ok(!z.result.isError, text(z));
    assert.match(calls[2].label.en, /^Grass zone added, 200 m², .+ tint$/);
    assert.match(calls[2].label.fr, /^Zone d'herbe ajoutée, 200 m², teinte .+$/);
    const pv = await call(tools, 'add_zone', { ...ids, outline: [{ x: 0, z: 62 }, { x: 10, z: 62 }, { x: 10, z: 72 }], material: 'paves' });
    assert.equal(calls[3].label.fr, `Zone de pavés ajoutée, ${pv.result.structuredContent.account.area_m2} m²`);
  });

  test('the labels, pure: a single level, blind walls, a flat roof; a path with width; a texture of « My textures »', () => {
    assert.deepEqual(buildingAddedLabel({ levels: [3], roof: { shape: 'plat' }, facade: null, openings: { windows: 0, doors: 0 } }),
      { en: 'Building added, 1 level, flat roof, blind walls', fr: 'Bâtiment ajouté, 1 niveau, toit plat, murs aveugles' });
    const stone = { levels: [3, 3], roof: { shape: 'quatre-pans' }, facade: { material: 'int:facade:pierre', colour: '#e9dfc6' }, openings: { windows: 8, doors: 1 } };
    assert.deepEqual(buildingAddedLabel(stone, { facade: { material: 'pierre', colour: '#e9dfc6' } }),
      { en: 'Building added, 2 levels, hipped roof, dressed stone facade, pale beige', fr: 'Bâtiment ajouté, 2 niveaux, toit à quatre pans, façade en pierre de taille, beige clair' });
    assert.deepEqual(buildingAddedLabel(stone, {}), { en: 'Building added, 2 levels, hipped roof', fr: 'Bâtiment ajouté, 2 niveaux, toit à quatre pans' }, 'the default finish is not named');
    assert.deepEqual(pathAddedLabel({ width_m: 7 }, { kind: 'route', length_m: 70, material: 'original' }), { en: 'Road added, 70 m, 7 m wide', fr: 'Route ajoutée, 70 m, 7 m de large' });
    assert.deepEqual(zoneAddedLabel({ material: 'tex:slabs', area_m2: 12, colour: null }), { en: 'slabs zone added, 12 m²', fr: 'Zone de slabs ajoutée, 12 m²' });
  });

  test('a refused call calls no change and writes nothing: on the palace-like building, outside, crossing, a wrong kind', async () => {
    const { tools, calls, ids, objects, state } = setup();
    const s = state();
    const other = objects.find(estUnBatimentPlace);
    for (const [name, args, re] of [
      ['add_building', { centre: { x: other.wxFloor, z: other.wzFloor }, width_m: 6, depth_m: 6 }, /stands on the building/],
      ['add_building', { centre: { x: 98, z: 0 }, width_m: 8, depth_m: 8 }, /outside the Scene's zone/],
      ['add_zone', { outline: [{ x: 0, z: 0 }, { x: 10, z: 10 }, { x: 10, z: 0 }, { x: 0, z: 10 }], material: 'herbe' }, /crosses itself/],
      ['add_path', { kind: 'route', points: [{ x: 0, z: 0 }, { x: 10, z: 0 }], height_m: 3 }, /height_m applies to/],
    ]) {
      const r = await call(tools, name, { ...ids, ...args });
      assert.equal(r.result.isError, true, name);
      assert.match(text(r), re);
    }
    assert.equal(calls.length, 0);
    assert.equal(state(), s);
  });

  test('the real journal: one undo step per creation; the images framed on the new building; undo removes exactly it', async () => {
    const w = journaled();
    const s0 = w.state();
    const r = await call(w.tools, 'add_building', { ...w.ids, centre: w.spot, width_m: 10, depth_m: 8 });
    assert.ok(!r.result.isError, text(r));
    const id = r.result.structuredContent.account.id;
    assert.deepEqual(w.views[0].states, [id], 'the view is computed on the building to be made');
    assert.equal(w.stack.length, 1);
    const changes = w.runner.changes(w.scene.id);
    assert.equal(changes.length, 1);
    assert.deepEqual(changes[0].objectIds, [id], 'the change created the building and touched nothing else');
    await call(w.tools, 'add_path', { ...w.ids, kind: 'route', points: [{ x: 0, z: 40 }, { x: 30, z: 40 }] });
    assert.equal(w.stack.length, 2);
    w.undo();
    assert.equal(w.runner.changes(w.scene.id).length, 1, 'the path\'s change left the review');
    w.undo();
    assert.equal(w.state(), s0, 'the Scene as before the AI');
    assert.equal(w.runner.changes(w.scene.id).length, 0);
  });

  test('the real journal: a building, a path and a zone refused then validated leave the Scene as it was; one kept stays', async () => {
    const w = journaled();
    const s0 = JSON.parse(w.state());
    const b = await call(w.tools, 'add_building', { ...w.ids, centre: w.spot, width_m: 10, depth_m: 8 });
    const p = await call(w.tools, 'add_path', { ...w.ids, kind: 'haie', points: [{ x: 0, z: 40 }, { x: 30, z: 40 }], height_m: 1.5 });
    const z = await call(w.tools, 'add_zone', { ...w.ids, outline: [{ x: 0, z: 50 }, { x: 20, z: 50 }, { x: 20, z: 60 }], material: 'gazon' });
    const [cb, cp, cz] = w.runner.changes(w.scene.id);
    w.runner.mark(w.scene.id, cb.id, true);
    w.runner.mark(w.scene.id, cz.id, true);
    const v = await w.runner.validate(w.scene.id);
    assert.equal(v.restored, 2);
    const ids = w.objects.map(o => o.id);
    assert.ok(!ids.includes(b.result.structuredContent.account.id), 'the building is gone');
    assert.ok(!ids.includes(z.result.structuredContent.account.id), 'the zone is gone');
    assert.ok(ids.includes(p.result.structuredContent.account.id), 'the kept hedge stays');
    assert.ok(cp && !cp.refused);
    const left = w.objects.filter(o => o.id !== p.result.structuredContent.account.id);
    assert.equal(JSON.stringify(left), JSON.stringify(s0), 'everything else as before the AI');
  });
});
