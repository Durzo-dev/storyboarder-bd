/**
 * tests/scene-creations.test.mjs: the decisions that create a building, a Path and a Zone in a Scene (src/scene-creations.js) on a
 * real Scene (Eguisheim laid as an import lays it, tests/helpers/ground-scene.mjs, © OpenStreetMap contributors, ODbL). A building
 * made here is read back with read_building's reading and corrected with set_building's and set_openings' own functions. The tools
 * around them (labels, the journal) are tested in tests/mcp-create-tools.test.mjs.
 */
import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { groundScene } from './helpers/ground-scene.mjs';

const C = await import('../src/scene-creations.js');
const { SceneCorrectionError } = await import('../src/scene-corrections.js');
const { readBuilding, surroundingsOf, groundRingsOf, groundShapesOf } = await import('../src/building-reading.js');
const { estUnBatimentPlace, creerElementBatiment } = await import('../src/batiment-element.js');
const { correctBuilding } = await import('../src/building-corrections.js');
const { buildingOf } = await import('../src/osm-scene.js');
const { placeOnGround } = await import('../src/real-place-lay.js');
const { pathObject } = await import('../src/real-place-import.js');

const refused = (fn, re) => assert.throws(fn, (e) => e instanceof SceneCorrectionError && re.test(e.message), String(re));
const insideRing = (p, q) => { let d = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i].z > p.z) !== (q[j].z > p.z) && p.x < (q[j].x - q[i].x) * (p.z - q[i].z) / (q[j].z - q[i].z) + q[i].x) d = !d; return d; };

/** The Scene, its context, and a free square of ground 30 m a side (no building within it), found by scanning. */
function world(){
  const g = groundScene();
  const rings = g.objects.filter(estUnBatimentPlace).flatMap(o => groundRingsOf(o));
  let spot = null;
  for (let x = -80; x <= 80 && !spot; x += 5) for (let z = -80; z <= 80 && !spot; z += 5) {
    let ok = true;
    for (let dx = -15; dx <= 15 && ok; dx += 1.5) for (let dz = -15; dz <= 15 && ok; dz += 1.5) if (rings.some(r => insideRing({ x: x + dx, z: z + dz }, r))) ok = false;
    if (ok) spot = { x, z };
  }
  assert.ok(spot, 'Eguisheim has free ground');
  return { ...g, spot, ctx: { panel: g.panel, scene: g.scene, translate: (en) => en }, state: () => JSON.stringify(g.objects) };
}
const reading = (objects, id) => { const o = objects.find(x => x.id === id); return readBuilding(o, surroundingsOf(objects, id, estUnBatimentPlace)); };

describe('the outline of a building', () => {
  test('selfCrossing: none for a square or an L, the two sides for a figure of eight, a touching corner, a side folded back', () => {
    assert.equal(C.selfCrossing([{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }, { x: 0, z: 10 }]), null);
    assert.equal(C.selfCrossing([{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 4 }, { x: 4, z: 4 }, { x: 4, z: 10 }, { x: 0, z: 10 }]), null);
    assert.deepEqual(C.selfCrossing([{ x: 0, z: 0 }, { x: 10, z: 10 }, { x: 10, z: 0 }, { x: 0, z: 10 }]), [0, 2]);
    // A corner touching another side, and a side going back over itself.
    assert.ok(C.selfCrossing([{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 5, z: 0.0 }, { x: 5, z: 5 }]));
    assert.ok(C.selfCrossing([{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }, { x: 5, z: 0 }, { x: 0, z: 10 }]));
  });

  test('a rectangle: its width runs east at 0°, south at 90° (clockwise seen from above); the corners are at the centre ± the halves', () => {
    const { panel } = world();
    const at0 = C.footprintOf({ centre: { x: 10, z: 20 }, width_m: 12, depth_m: 6 }, panel);
    assert.deepEqual(at0, [{ x: 4, z: 17 }, { x: 16, z: 17 }, { x: 16, z: 23 }, { x: 4, z: 23 }]);
    const at90 = C.footprintOf({ centre: { x: 10, z: 20 }, width_m: 12, depth_m: 6, rotation_deg: 90 }, panel);
    assert.deepEqual(at90.map(p => ({ x: Math.round(p.x), z: Math.round(p.z) })), [{ x: 13, z: 14 }, { x: 13, z: 26 }, { x: 7, z: 26 }, { x: 7, z: 14 }]);
  });

  test('refused before anything: both or neither of outline and rectangle, a side out of bounds, a corner or a point outside the zone, the same point twice', () => {
    const { panel } = world();
    refused(() => C.footprintOf({}, panel), /`outline`.*OR as a rectangle/);
    refused(() => C.footprintOf({ outline: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 5 }], centre: { x: 0, z: 0 } }, panel), /one of the two/);
    refused(() => C.footprintOf({ centre: { x: 0, z: 0 }, width_m: 1.4, depth_m: 6 }, panel), /width_m must be between 1.5 and 300/);
    refused(() => C.footprintOf({ centre: { x: 0, z: 0 }, width_m: 6 }, panel), /depth_m must be between/);
    refused(() => C.footprintOf({ centre: { x: 97, z: 0 }, width_m: 8, depth_m: 6 }, panel), /A corner of the rectangle, \(101, -3\), is outside the Scene's zone, 200 m a side/);
    // Inside by a hair: accepted.
    assert.equal(C.footprintOf({ centre: { x: 96, z: 0 }, width_m: 8, depth_m: 6 }, panel).length, 4);
    refused(() => C.footprintOf({ outline: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 101, z: 5 }] }, panel), /outline\[2\] \(101, 5\) is outside/);
    refused(() => C.footprintOf({ outline: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 0.01 }, { x: 0, z: 5 }] }, panel), /outline\[1\] and outline\[2\] are the same point/);
    refused(() => C.footprintOf({ outline: [{ x: 0, z: 0 }, { x: 5, z: 0 }] }, panel), /from 3 to 200 points \(2 given/);
    // A closing repeat of the first point is dropped, not counted.
    assert.equal(C.footprintOf({ outline: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 5 }, { x: 0, z: 0 }] }, panel).length, 3);
  });
});

describe('add_building: made as the import makes one', () => {
  test('a rectangle, two levels of 4.3 and 3 m, a hipped slate roof, a beige facade: exact, with windows and one door, on the ground at its centre', () => {
    const { objects, ctx, spot } = world();
    const n0 = objects.length;
    const a = C.createBuilding(objects, ctx, { centre: spot, width_m: 12, depth_m: 8, levels: { heights_m: [4.3, 3] }, roof: { shape: 'quatre-pans', covering: 'ardoise' }, facade: { material: 'enduit', colour: '#e6d8bc' }, name: 'Kiosk' });
    assert.equal(objects.length, n0 + 1);
    const o = objects[objects.length - 1];
    assert.equal(o.id, a.id);
    assert.ok(estUnBatimentPlace(o));
    assert.deepEqual([o.wxFloor, o.wzFloor], [spot.x, spot.z], 'its centre where asked');
    assert.equal(o.magnetGround, true, 'it stands on the Ground (the relief) as an imported building');
    assert.equal(o.rotY, 0, 'the rectangle is in its walls, not in a turn');
    assert.deepEqual(a.levels, [4.3, 3]);
    assert.deepEqual([a.roof.shape, a.roof.covering], ['quatre-pans', 'int:toit:ardoise']);
    assert.deepEqual(a.facade, { material: 'int:facade:enduit', colour: '#e6d8bc' });
    assert.equal(a.name, 'Kiosk');
    assert.equal(a.openings.doors, 1, 'one door, on the side of the nearest road');
    // Measured: 4 walls of 12 and 8 m at the import's step of 2.6 m: 4 + 2 + 4 + 2 a level, less the door's place.
    assert.ok(a.openings.windows >= 20 && a.openings.windows <= 24, `${a.openings.windows} windows`);
    assert.equal(a.party_windows_closed, 0);
    assert.ok(Math.abs(a.width_m - 12.2) < 0.05 && Math.abs(a.depth_m - 8.2) < 0.05, 'the walls\' outside: 12 × 8 m on their axes, 0.2 m thick');
  });

  test('read_building reads it as an imported building (four facades facing N, E, S, W); set_building and set_openings correct it', () => {
    const { objects, ctx, spot } = world();
    const a = C.createBuilding(objects, ctx, { centre: spot, width_m: 12, depth_m: 8, levels: { count: 2 } });
    const r = reading(objects, a.id);
    assert.equal(r.facades.length, 4);
    assert.deepEqual(r.facades.map(f => f.faces).sort(), ['E', 'N', 'S', 'W']);
    assert.deepEqual(r.facades.map(f => f.length_m).sort((p, q) => p - q), [8, 8, 12, 12]);
    assert.equal(r.levels.length, 2);
    assert.equal(r.roof.shape, 'deux-pans', 'the import\'s default roof');
    const o = objects.find(x => x.id === a.id);
    const north = r.facades.find(f => f.faces === 'N');
    const done = correctBuilding(o.batiment, { levels: { heights_m: [4, 3, 3] }, roof: { shape: 'plat', edge: 'acrotere' } }, {});
    assert.equal(done.changed, true);
    const doors = correctBuilding(o.batiment, { openings: { facades: [north.id], door: { from_left_m: 6, width_m: 1.4 } } }, {});
    assert.equal(doors.account.openings.door.facade, north.id);
    const again = readBuilding(o, surroundingsOf(objects, o.id, estUnBatimentPlace));
    assert.equal(again.levels.length, 3);
    assert.equal(again.roof.shape, 'plat');
    assert.ok(again.facades.find(f => f.id === north.id).levels[0].doors.some(d => d.width_m === 1.4));
  });

  test('a flat roof asked alone is the import\'s flat roof: its grey covering, no slope', () => {
    const { objects, ctx, spot } = world();
    const a = C.createBuilding(objects, ctx, { centre: spot, width_m: 10, depth_m: 8, roof: { shape: 'plat' } });
    assert.deepEqual([a.roof.shape, a.roof.slope_deg, a.roof.colour], ['plat', null, '#8f8b84']);
  });

  test('turned 90°: the long facades face east and west; a default building has the import\'s levels and its openings', () => {
    const { objects, ctx, spot } = world();
    const a = C.createBuilding(objects, ctx, { centre: spot, width_m: 14, depth_m: 7, rotation_deg: 90 });
    const r = reading(objects, a.id);
    assert.deepEqual(r.facades.filter(f => f.length_m === 14).map(f => f.faces).sort(), ['E', 'W']);
    assert.ok(a.levels.length >= 1 && a.levels.every(h => h >= 2.2 && h <= 3.5), `levels ${a.levels}`);
  });

  test('openings "none": blind walls, no door; refused: an unknown choice, an unknown key, an empty name', () => {
    const { objects, ctx, spot, state } = world();
    const a = C.createBuilding(objects, ctx, { centre: spot, width_m: 10, depth_m: 8, openings: 'none' });
    assert.deepEqual(a.openings, { windows: 0, doors: 0 });
    const s = state();
    refused(() => C.createBuilding(objects, ctx, { centre: { x: spot.x, z: spot.z + 12 }, width_m: 6, depth_m: 6, openings: 'some' }), /openings must be "import".*or "none"/);
    refused(() => C.createBuilding(objects, ctx, { centre: { x: spot.x, z: spot.z + 12 }, width_m: 6, depth_m: 6, colour: '#ffffff' }), /colour: not known/);
    refused(() => C.createBuilding(objects, ctx, { centre: { x: spot.x, z: spot.z + 12 }, width_m: 6, depth_m: 6, name: ' ' }), /name: a non-empty text/);
    assert.equal(state(), s);
  });

  test('refused with a sentence, nothing written: on another building (named, how deep), crossing itself, too small, too thin, bad levels, bad roof, bad finish', () => {
    const { objects, ctx, spot, state } = world();
    const other = objects.find(estUnBatimentPlace);
    const s = state();
    refused(() => C.createBuilding(objects, ctx, { centre: { x: other.wxFloor, z: other.wzFloor }, width_m: 6, depth_m: 6 }), new RegExp(`stands on the building ${other.id} « .+ » \\(\\d+(\\.\\d)? m into it\\).*against another.*not on it`));
    refused(() => C.createBuilding(objects, ctx, { outline: [{ x: spot.x, z: spot.z }, { x: spot.x + 8, z: spot.z + 8 }, { x: spot.x + 8, z: spot.z }, { x: spot.x, z: spot.z + 8 }] }), /crosses itself: its side from point 0 to 1 meets its side from point 2 to 3/);
    refused(() => C.createBuilding(objects, ctx, { centre: spot, width_m: 1.9, depth_m: 1.9 }), /3.6 m²: a building needs 4 m² at least/);
    refused(() => C.createBuilding(objects, ctx, { outline: [{ x: spot.x, z: spot.z }, { x: spot.x + 9, z: spot.z }, { x: spot.x + 9, z: spot.z + 1 }, { x: spot.x, z: spot.z + 1 }] }), /0.9 m wide on average: a building needs 1.5 m/);
    refused(() => C.createBuilding(objects, ctx, { centre: spot, width_m: 8, depth_m: 8, levels: { heights_m: [4, 11] } }), /heights_m\[1\].*between 2 and 10 m/);
    refused(() => C.createBuilding(objects, ctx, { centre: spot, width_m: 8, depth_m: 8, levels: { count: 2, heights_m: [3, 3] } }), /not both/);
    refused(() => C.createBuilding(objects, ctx, { centre: spot, width_m: 8, depth_m: 8, roof: { shape: 'dome' } }), /roof.shape must be one of plat, un-pan, deux-pans, quatre-pans/);
    refused(() => C.createBuilding(objects, ctx, { centre: spot, width_m: 8, depth_m: 8, roof: { slope_deg: 80 } }), /roof.slope_deg must be between 5 and 60/);
    refused(() => C.createBuilding(objects, ctx, { centre: spot, width_m: 8, depth_m: 8, facade: { material: 'gold' } }), /Unknown material "gold" for exterior walls/);
    assert.equal(state(), s);
  });

  test('against another building: 0.5 m into it is accepted (two outlines of an import meet so), 1 m is refused; the windows on the shared wall are left out', () => {
    const { objects, ctx, spot } = world();
    const a = C.createBuilding(objects, ctx, { centre: spot, width_m: 10, depth_m: 10 });
    // B east of A: their walls 0.5 m into each other, then 1 m.
    refused(() => C.createBuilding(objects, ctx, { centre: { x: spot.x + 9, z: spot.z }, width_m: 10, depth_m: 10 }), new RegExp(`stands on the building ${a.id}`));
    const b = C.createBuilding(objects, ctx, { centre: { x: spot.x + 9.5, z: spot.z }, width_m: 10, depth_m: 10 });
    assert.ok(b.party_windows_closed > 0, `${b.party_windows_closed} windows left out against A`);
    const west = reading(objects, b.id).facades.find(f => f.faces === 'W');
    assert.equal(west.looks_at.kind, 'party_wall');
    assert.equal(west.openings, 0, 'no window into A');
    // Exactly side by side: accepted, its west wall blind too.
    const c = C.createBuilding(objects, ctx, { centre: { x: spot.x, z: spot.z + 10 }, width_m: 10, depth_m: 10 });
    assert.equal(reading(objects, c.id).facades.find(f => f.faces === 'N').openings, 0);
  });

  test('in another building\'s courtyard: accepted; across its wall: refused (the courtyard is not the building)', () => {
    const { objects, ctx, spot } = world();
    const outer = [{ x: -12, z: -12 }, { x: 12, z: -12 }, { x: 12, z: 12 }, { x: -12, z: 12 }];
    const hole = [{ x: -7, z: -7 }, { x: 7, z: -7 }, { x: 7, z: 7 }, { x: -7, z: 7 }];
    const b = buildingOf(outer, { building: 'yes' }, spot, [], undefined, null, null, true, null, [], [hole]);
    const block = creerElementBatiment({ panel: ctx.panel, page: { w: ctx.scene.w, h: ctx.scene.h }, batiment: b });
    placeOnGround(block, ctx.panel, spot.x, spot.z);
    objects.push(block);
    assert.ok(groundShapesOf(block).some(sh => sh.holes.length === 1), 'the block has a courtyard, a hole in its room');
    assert.ok(groundRingsOf(block).length > groundShapesOf(block).length, 'the courtyard is a room of its own, left out');
    const inside = C.createBuilding(objects, ctx, { centre: spot, width_m: 6, depth_m: 6 });
    assert.ok(inside.id);
    refused(() => C.createBuilding(objects, ctx, { centre: { x: spot.x + 9, z: spot.z + 9 }, width_m: 4, depth_m: 4 }), new RegExp(`stands on the building ${block.id}`));
  });

  test('overlappingBuildings: none on free ground, the building and its depth when the outline reaches into it', () => {
    const { objects, spot } = world();
    const square = (x, z, s) => [{ x: x - s, z: z - s }, { x: x + s, z: z - s }, { x: x + s, z: z + s }, { x: x - s, z: z + s }];
    assert.deepEqual(C.overlappingBuildings(objects, square(spot.x, spot.z, 5)), []);
    const other = objects.find(estUnBatimentPlace);
    const hits = C.overlappingBuildings(objects, square(other.wxFloor, other.wzFloor, 3));
    assert.equal(hits[0].id, other.id);
    assert.ok(hits[0].depth_m >= 2.5 && hits[0].depth_m <= 3, `depth ${hits[0].depth_m}`);
  });
});

describe('add_path', () => {
  test('a road along three points: the import\'s Path object, its width, its screen points; pushed at the end', () => {
    const { objects, ctx } = world();
    const a = C.createPath(objects, ctx, { kind: 'route', points: [{ x: 0, z: 0 }, { x: 30, z: 0 }, { x: 30, z: 40 }], width_m: 7, name: 'Rue Neuve' });
    const o = objects[objects.length - 1];
    assert.equal(o.id, a.id);
    const expected = pathObject({ kind: 'route', name: 'Rue Neuve', world: { pts: o.world.pts, width: 7 } }, { panelId: ctx.panel.id, newId: () => o.id });
    for (const k of ['type', 'tracéType', 'name', 'panelId', 'color', 'width', 'world']) assert.deepEqual(o[k], expected[k], k);
    assert.ok(Array.isArray(o.pts) && o.pts.length === 3, 'its points on the page (tracéUpdateScreenPts)');
    assert.deepEqual([a.length_m, a.width_m, a.material], [70, 7, 'original']);
  });

  test('default width, the kind\'s name; a fence\'s height and colour, a low wall\'s stone: set_ground\'s own; rails with a style', () => {
    const { objects, ctx } = world();
    const road = C.createPath(objects, ctx, { kind: 'chemin', points: [{ x: 0, z: 0 }, { x: 0, z: 10 }] });
    assert.equal(road.width_m, 1.5);
    assert.equal(road.name, 'Chemin de terre', 'the application\'s own name of a new Path (nomDuTrace)');
    const fence = C.createPath(objects, ctx, { kind: 'cloture', points: [{ x: 0, z: 0 }, { x: 10, z: 0 }], height_m: 1.8, colour: '#26282b' });
    const f = objects.find(o => o.id === fence.id);
    assert.deepEqual([f.wallHeight, f.color, fence.width_m], [1.8, '#26282b', undefined]);
    const wall = C.createPath(objects, ctx, { kind: 'muret', points: [{ x: 0, z: 0 }, { x: 10, z: 0 }], material: 'pierre' });
    assert.equal(objects.find(o => o.id === wall.id).traceTexture, 'int:facade:pierre');
    const tram = C.createPath(objects, ctx, { kind: 'rails', points: [{ x: 0, z: 0 }, { x: 40, z: 0 }], rail_style: 'noye' });
    assert.equal(objects.find(o => o.id === tram.id).railStyle, 'noye');
  });

  test('refused, nothing written: an unknown kind, a width for a fence, a height for a road, an unknown material, a style for a road, too short, outside, the same point twice', () => {
    const { objects, ctx, state } = world();
    const s = state();
    const line = [{ x: 0, z: 0 }, { x: 10, z: 0 }];
    refused(() => C.createPath(objects, ctx, { kind: 'motorway', points: line }), /not a Path kind. Valid: route, chemin/);
    refused(() => C.createPath(objects, ctx, { kind: 'cloture', points: line, width_m: 2 }), /width_m is for route, chemin, trottoir, riviere, escalier only.*has a height/);
    refused(() => C.createPath(objects, ctx, { kind: 'route', points: line, width_m: 31 }), /width_m must be between 0.2 and 30/);
    refused(() => C.createPath(objects, ctx, { kind: 'route', points: line, height_m: 2 }), /height_m applies to muret/);
    refused(() => C.createPath(objects, ctx, { kind: 'route', points: line, material: 'marble' }), /Unknown material "marble" for a route/);
    refused(() => C.createPath(objects, ctx, { kind: 'route', points: line, rail_style: 'noye' }), /rail_style is for kind "rails" only/);
    refused(() => C.createPath(objects, ctx, { kind: 'route', points: [{ x: 0, z: 0 }, { x: 0.5, z: 0 }] }), /0.5 m long/);
    refused(() => C.createPath(objects, ctx, { kind: 'route', points: [{ x: 0, z: 0 }, { x: 0, z: 120 }] }), /points\[1\] \(0, 120\) is outside/);
    refused(() => C.createPath(objects, ctx, { kind: 'route', points: [{ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 5, z: 0 }] }), /the same point/);
    refused(() => C.createPath(objects, ctx, { kind: 'route', points: line, colour: 'red' }), /colour must be written #rrggbb/);
    refused(() => C.createPath(objects, ctx, { kind: 'route', points: line, depth: 3 }), /depth: not known/);
    assert.equal(state(), s);
  });
});

describe('add_zone', () => {
  test('a lawn inside four points: the import\'s mask (its cells) and exact outline, laid right after the last Zone, under the Paths', () => {
    const { objects, ctx } = world();
    const lastZone = objects.map(o => o.type === 'tracé' && o.tracéType === 'terrain').lastIndexOf(true);
    const a = C.createZone(objects, ctx, { outline: [{ x: 0, z: 0 }, { x: 20, z: 0 }, { x: 20, z: 10 }, { x: 0, z: 10 }], material: 'Lawn', colour: '#3f7a35', name: 'Pelouse' });
    const o = objects[lastZone + 1];
    assert.equal(o.id, a.id);
    assert.deepEqual([o.tracéType, o.terrainType, o.name], ['terrain', 'gazon', 'Pelouse']);
    assert.equal(a.area_m2, 200, 'the cells of 1 m inside a 20 × 10 m rectangle');
    assert.deepEqual(o.world.outline, [[0, 0], [20, 0], [20, 10], [0, 10]]);
    assert.ok(o.world.masque && o.world.corners.length === 4);
    assert.ok(o.terrainColor, 'its tint, through teinteDuSol3D');
  });

  test('a Scene with no Zone: before its first Path; with no Path either: at the end', () => {
    const { objects, ctx } = world();
    const paths = objects.filter(o => o.type === 'tracé' && o.tracéType !== 'terrain');
    const noZones = objects.filter(o => !(o.type === 'tracé' && o.tracéType === 'terrain'));
    const a = C.createZone(noZones, ctx, { outline: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 5 }], material: 'herbe' });
    assert.equal(noZones.findIndex(o => o.id === a.id) + 1, noZones.indexOf(paths[0]));
    const bare = objects.filter(o => o.type !== 'tracé');
    const b = C.createZone(bare, ctx, { outline: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 5, z: 5 }], material: 'herbe' });
    assert.equal(bare[bare.length - 1].id, b.id);
  });

  test('refused, nothing written: no material, an unknown one, a tint on water, crossing itself, under one cell, outside', () => {
    const { objects, ctx, state } = world();
    const s = state();
    const sq = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }, { x: 0, z: 10 }];
    refused(() => C.createZone(objects, ctx, { outline: sq }), /material: the Zone's ground/);
    refused(() => C.createZone(objects, ctx, { outline: sq, material: 'lava' }), /Unknown ground "lava"/);
    refused(() => C.createZone(objects, ctx, { outline: sq, material: 'eau', colour: '#0000ff' }), /Water takes no tint/);
    refused(() => C.createZone(objects, ctx, { outline: [{ x: 0, z: 0 }, { x: 10, z: 10 }, { x: 10, z: 0 }, { x: 0, z: 10 }], material: 'herbe' }), /crosses itself/);
    refused(() => C.createZone(objects, ctx, { outline: [{ x: 0.1, z: 0.1 }, { x: 0.4, z: 0.1 }, { x: 0.2, z: 0.4 }], material: 'herbe' }), /less than one cell/);
    refused(() => C.createZone(objects, ctx, { outline: [{ x: 90, z: 0 }, { x: 110, z: 0 }, { x: 100, z: 10 }], material: 'herbe' }), /outline\[1\] \(110, 0\) is outside/);
    assert.equal(state(), s);
  });
});
