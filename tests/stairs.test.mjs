// Covers a flight of steps: src/stairs.js (the number of steps, the treads going up the ground under the line,
// the flight's triangles), its drawing by the real 3D code (src/scene3d.js, buildStairsMesh3D: one mesh, never
// draped), its import (src/osm-scene.js: `highway=steps`, its width, its `step_count`) and its wiring as a kind
// of Path (defaults, names, the terrain editor, the Path's window).
// Excludes: what it looks like (looked at on screenshots) and the terrain editor's gestures (tests/app/).

import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stairTreads, stairsGeometry, stairsProfile, stepsFor, stepCountOf, STEP_RISE_M, STEP_RISE_MAX_M, STEP_GOING_MIN_M, STAIRS_WIDTH_M, STEPS_MAX } from '../src/stairs.js';
import { pathKindOf, translateOsm } from '../src/osm-scene.js';
import { pathObject } from '../src/real-place-import.js';
import { TRACÉ_DEFAULTS } from '../src/constants.js';
import { LARGEUR_PAR_DEFAUT_M } from '../src/terrain-plan.js';
import { nomDuTrace } from '../src/canvas-tools.js';

const { buildStairsMesh3D } = await import('../src/scene3d.js');
const source = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

// A slope along x: 1 m up every 2 m (26.6°), flat across; and a gentle one, 1 m up over the 6 m of the line.
const slope = (x) => x / 2;
const gentle = (x) => x / 6;
const line = [{ x: 0, z: 0 }, { x: 6, z: 0 }];

describe('the number of steps', () => {
  test('a known number is a whole number from 1 to STEPS_MAX; anything else is not known', () => {
    assert.equal(stepCountOf('5'), 5);
    assert.equal(stepCountOf(12), 12);
    for (const v of [0, -3, 2.5, 'many', '', null, undefined, STEPS_MAX + 1]) assert.equal(stepCountOf(v), null, String(v));
    assert.equal(STEP_RISE_M, 0.17);
    assert.equal(STAIRS_WIDTH_M, 1.5);
  });

  test('without one, the rise gives it: a step every 17 cm of height', () => {
    // 3 m to climb: 18 steps (3 / 0.17 = 17.6).
    assert.equal(stairTreads(line, slope).length, 18);
    // A known number wins, as long as its steps are no higher than 18 cm: 1 m in 6 steps, yes.
    assert.equal(stairTreads(line, gentle, { count: 6 }).length, 6);
    assert.equal(stairTreads(line, gentle, { count: 20 }).length, 20, 'more steps than needed: kept');
    // Nothing to climb: one slab.
    assert.equal(stairTreads(line, () => 0).length, 1);
    assert.deepEqual(stairTreads([], slope), []);
    assert.deepEqual(stairTreads([{ x: 1, z: 1 }], slope), []);
  });
});

describe('steps are for people: none higher than 18 cm', () => {
  test('a known number that would make them higher gives way: more steps are made', () => {
    assert.equal(STEP_RISE_MAX_M, 0.18);
    // 2 m to climb: OSM says 5 steps (40 cm each): 12 are made (2 / 0.18 = 11.1).
    assert.equal(stepsFor(2, 5), 12);
    assert.equal(stepsFor(2, 12), 12);
    assert.equal(stepsFor(2, 30), 30, 'more than needed: the known number');
    // Without a number: one every 17 cm, which is under the limit already.
    assert.equal(stepsFor(2), 12);
    // Steps of 18 cm exactly: 1.08 m is 6 of them and 0.54 m is 3, not one more for a rounding error
    // (1.08 / 0.18 is 6.000000000000001 in floating point).
    assert.equal(stepsFor(1.08, 6), 6);
    assert.equal(stepsFor(0.54, 3), 3);
    assert.equal(stepsFor(0), 1);
    assert.equal(stepsFor(-2, 5), 12, 'going down: the same');
    assert.equal(stepsFor(1000), STEPS_MAX);
    assert.equal(stepsFor(NaN), 1);
  });

  test('on the ground: whatever the number given, no step of the flight is higher than 18 cm', () => {
    for (const count of [null, 1, 3, 5, 40]) {
      const treads = stairTreads(line, slope, { count });   // 3 m to climb
      const rises = treads.slice(1).map((t, i) => t.y - treads[i].y);
      assert.ok(Math.max(...rises) <= STEP_RISE_MAX_M + 1e-6, `count ${count}: a step of ${Math.max(...rises).toFixed(3)} m`);
    }
    assert.equal(stairTreads(line, slope, { count: 5 }).length, 17, '3 m: 17 steps, not the 5 asked');
  });
});

describe('a flight too steep to be walked is said', () => {
  test('its profile: its steps, the height it climbs, its length, the height and the going of one step', () => {
    const p = stairsProfile(line, slope);   // 3 m over 6 m: 26.6°
    assert.equal(p.steps, 18);
    assert.ok(near(p.length, 6));
    assert.ok(near(p.going, 6 / 18));
    assert.ok(Math.abs(p.rise - 3 * 17 / 18) < 0.15, `between its first and last tread: ${p.rise}`);
    assert.ok(p.stepRise > 0.15 && p.stepRise <= STEP_RISE_MAX_M);
    assert.equal(p.tooSteep, false, '33 cm of going: walked');
    assert.equal(stairsProfile([], slope), null);
  });

  test('steeper than about 35°, its steps are shorter than 25 cm: too steep; a flat ground never is', () => {
    assert.equal(STEP_GOING_MIN_M, 0.25);
    const at = (deg) => stairsProfile(line, (x) => x * Math.tan(deg * Math.PI / 180));
    assert.equal(at(30).tooSteep, false);
    assert.equal(at(33).tooSteep, false, `33°: ${at(33).going.toFixed(3)} m of going`);
    assert.equal(at(38).tooSteep, true, `38°: ${at(38).going.toFixed(3)} m of going`);
    assert.equal(at(63).tooSteep, true, 'the hill of the first screenshots: 9 cm of going');
    assert.ok(at(63).going < 0.1);
    assert.equal(stairsProfile(line, () => 0).tooSteep, false);
    // Flat: one step, nothing to climb (a slab); a slope is not.
    assert.equal(stairsProfile(line, () => 0).flat, true);
    assert.equal(stairsProfile(line, () => 4).flat, true, 'a flat ground, at any height');
    assert.equal(at(30).flat, false);
    assert.equal(at(38).flat, false);
    // A slab 20 cm long on a flat ground: one step, shorter than 25 cm, and still nothing to climb.
    assert.equal(stairsProfile([{ x: 0, z: 0 }, { x: 0.2, z: 0 }], () => 0).tooSteep, false);
    // A number of steps given does not hide it: the steps needed for 18 cm are made, and counted.
    assert.equal(stairsProfile(line, (x) => x * 2, { count: 3 }).tooSteep, true);
  });

  test('the terrain editor says so under « Sélection », for a flight of steps on a relief, and only then', () => {
    const ui = source('src/terrain-editeur-ui.js');
    const has = (text) => assert.ok(ui.includes(text), text);
    has("if (!sc || !obj || obj.tracéType !== 'escalier' || !obj.world || !Array.isArray(obj.world.pts)) return null;");
    has('if (reliefPlat(r)) return null;');
    has('if (!p || !p.tooSteep) return null;');
    has('Pente trop forte pour un escalier (${steep.degrees}°, marches de ${steep.goingCm} cm de profondeur) : allongez-le ou tracez-le en biais.');
    has('Too steep for steps (${steep.degrees}°, steps ${steep.goingCm} cm deep): draw it longer, or across the slope.');
    // Taken off when it no longer holds, and not kept across the settings rebuilt.
    has('} else if (boite._steep) { boite._steep.remove(); boite._steep = null; }');
    has('boite.dataset.cle = cle;\n    boite._steep = null;');
    // A flat ground is said too, as a plain hint, and never with the warning.
    has('const steep = tooSteepStairs(obj), flat = !steep && flatStairs(obj);');
    has("hint.className = steep ? 'empty-hint avertissement' : 'empty-hint';");
    has('if (reliefPlat(r)) return true;');
    has('return !!(p && p.flat);');
    has('Le terrain est plat sous cet escalier : il est dessiné comme une dalle. Donnez du relief au terrain pour voir ses marches.');
    has('The ground is flat under these steps: they are drawn as a slab. Give the ground some relief to see them.');
  });
});

describe('the treads', () => {
  test('equal goings all along the line, each tread flat and above all the ground under it', () => {
    const slope = gentle;   // 6 steps of 1 m: 17 cm each
    const treads = stairTreads(line, slope, { count: 6 });
    assert.deepEqual(treads.map(t => [Math.round(t.from * 1000) / 1000, Math.round(t.to * 1000) / 1000]), [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]]);
    treads.forEach((t, i) => {
      // The ground under it tops at its high end (and 20 cm beyond, read on purpose): the tread is above it.
      assert.ok(t.y >= slope(t.to) + 0.02 - 1e-9, `tread ${i} at ${t.y} over a ground at ${slope(t.to)}`);
      assert.ok(t.y <= slope(t.to) + 0.02 + 0.2, `tread ${i} not far above it: ${t.y}`);
      if (i) assert.ok(t.y > treads[i - 1].y, 'going up');
    });
  });

  test('drawn downhill, the same flight: its treads go down, and the line\'s order is kept', () => {
    const up = stairTreads(line, gentle, { count: 6 }), down = stairTreads([line[1], line[0]], gentle, { count: 6 });
    assert.deepEqual(down.map(t => Math.round(t.y * 1000)), up.map(t => Math.round(t.y * 1000)).reverse());
    assert.ok(down.every((t, i) => !i || t.from >= down[i - 1].to - 1e-9), 'in the order of the line');
  });

  test('a hollow on the way does not make a step go back down', () => {
    // Up 1 m, down 40 cm, up again.
    const bumpy = (x) => (x < 2 ? x / 2 : x < 3 ? 1 - (x - 2) * 0.4 : 0.6 + (x - 3) * 0.8);
    const treads = stairTreads(line, bumpy, { count: 20 });
    assert.ok(treads.every((t, i) => !i || t.y >= treads[i - 1].y), JSON.stringify(treads.map(t => +t.y.toFixed(2))));
  });

  test('the ground is read all across the flight: on a ground leaning sideways, the tread clears its high edge', () => {
    const leaning = (x, z) => z;   // 1 m up per metre across
    const [t] = stairTreads(line, leaning, { width: 2, count: 1 });
    assert.ok(t.y >= 1, `above its high edge (1 m): ${t.y}`);
    assert.ok(t.low <= -1, `its sides go down to its low edge: ${t.low}`);
  });
});

describe('the triangles', () => {
  test('each tread is a block as wide as the flight: its top flat at the tread\'s height, its sides under its lowest ground', () => {
    const slope = (x) => x / 12;   // 50 cm to climb: 3 steps of 17 cm
    const { positions, treads } = stairsGeometry(line, slope, { width: 2, count: 3 });
    assert.equal(treads, 3);
    // Each tread 2 m long: 8 cuts of 25 cm, each a top and two sides (3 quads), and two risers: 26 quads, 52 triangles.
    assert.equal(positions.length / 9, 3 * (8 * 3 + 2) * 2);
    let zMin = Infinity, zMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (let i = 0; i < positions.length; i += 3) { zMin = Math.min(zMin, positions[i + 2]); zMax = Math.max(zMax, positions[i + 2]); yMin = Math.min(yMin, positions[i + 1]); yMax = Math.max(yMax, positions[i + 1]); }
    assert.ok(near(zMin, -1) && near(zMax, 1), 'its width');
    const tops = stairTreads(line, slope, { width: 2, count: 3 });
    assert.ok(near(yMax, tops[2].y, 1e-6), 'the highest tread');
    assert.ok(yMin < 0, 'under the lowest ground');
    assert.equal(stairsGeometry([], slope).treads, 0);
    assert.equal(stairsGeometry([], slope).positions.length, 0);
  });
});

describe('drawn by the real 3D code', () => {
  test('one mesh for the whole flight, in the Path\'s colour; a flat ground makes one slab', () => {
    const o = { id: 's', tracéType: 'escalier', color: '#aa8866', world: { pts: line, width: 2 } };
    const flat = buildStairsMesh3D(o, null);
    assert.equal(flat.userData.treads, 1);
    assert.equal('#' + flat.material.color.getHexString(), '#aa8866');
    assert.equal(buildStairsMesh3D({ ...o, stepCount: 4 }, null).userData.treads, 4, 'its known number of steps');
    assert.equal(buildStairsMesh3D({ tracéType: 'escalier', world: { pts: [line[0]] } }, null), null);
  });

  test('it is built at the relief\'s heights and never draped (draped, its treads would slope)', () => {
    const scene = source('src/scene3d.js');
    assert.match(scene, /\} else if \(o\.tracéType === 'escalier'\) \{\n[^\n]*\n\s*const stairs = buildStairsMesh3D\(o, _relief\);/);
    assert.match(scene, /else if \(!\(o\.tracéType === 'terrain' && o\.terrainType === 'eau'\) && o\.tracéType !== 'escalier'\) draperSurLeRelief3D\(group, _relief\);/);
    assert.match(scene, /count: o\.stepCount \}\);/);
  });
});

describe('the import', () => {
  test('`highway=steps` is a flight of steps: its width, 1.5 m without one, its number of steps when OSM gives it', () => {
    assert.deepEqual(pathKindOf({ highway: 'steps' }), { kind: 'escalier', width: 1.5 });
    assert.deepEqual(pathKindOf({ highway: 'steps', width: '3', step_count: '5' }), { kind: 'escalier', width: 3, steps: 5 });
    assert.deepEqual(pathKindOf({ highway: 'steps', step_count: 'a few' }), { kind: 'escalier', width: 1.5 });
    assert.equal(pathKindOf({ highway: 'steps', tunnel: 'yes' }), null, 'under the ground');
    assert.equal(pathKindOf({ highway: 'footway' }).kind, 'chemin', 'a footway stays a path');
  });

  test('the Path laid keeps its number of steps (`stepCount`), its name and its width', () => {
    const centre = { lat: 48, lon: 7 };
    const dLat = 1 / 111320, dLon = 1 / (111320 * Math.cos(48 * Math.PI / 180));
    const at = (x, z) => ({ lat: 48 - z * dLat, lon: 7 + x * dLon });
    const t = translateOsm({ elements: [{ type: 'way', id: 1, tags: { highway: 'steps', step_count: '5' }, geometry: [at(0, 0), at(3, 0)] }] }, { centre, halfSize: 50 });
    assert.equal(t.paths.length, 1);
    assert.deepEqual([t.paths[0].kind, t.paths[0].steps, t.paths[0].world.width], ['escalier', 5, 1.5]);
    const o = pathObject(t.paths[0], { panelId: 'p', newId: () => 'o1', nameOf: nomDuTrace });
    assert.deepEqual([o.tracéType, o.stepCount, o.name, o.world.width], ['escalier', 5, 'Escalier', 1.5]);
    const bare = pathObject({ kind: 'escalier', world: { pts: [{ x: 0, z: 0 }, { x: 3, z: 0 }], width: 1.5 } }, { panelId: 'p', newId: () => 'o2', nameOf: nomDuTrace });
    assert.equal('stepCount' in bare, false, 'no number: no field');
  });
});

describe('a kind of Path like the others', () => {
  test('its defaults, its name, its width on the plan, its icon', () => {
    assert.deepEqual(TRACÉ_DEFAULTS.escalier, { color: '#B9B2A6', width: 6 });
    assert.equal(LARGEUR_PAR_DEFAUT_M.escalier, STAIRS_WIDTH_M);
    assert.equal(nomDuTrace('escalier'), 'Escalier');
    assert.match(source('src/icones.js'), /rails: 'rails', escalier: 'escalier',/);
  });

  test('the terrain editor offers it between the pavement and the tracks, with a width; its window too', () => {
    const ui = source('src/terrain-editeur-ui.js'), modals = source('src/modals.js');
    assert.match(ui, /const SORTES_DE_TRACE = \['route', 'chemin', 'trottoir', 'escalier', 'voie_ferree',/);
    assert.match(ui, /const AVEC_LARGEUR = \['route', 'chemin', 'trottoir', 'escalier', 'riviere'\];/);
    assert.match(ui, /escalier: tr\('Steps', 'Escalier'\)/);
    assert.match(ui, /obj\.tracéType === 'trottoir' \|\| obj\.tracéType === 'escalier'\)/, 'its width under « Sélection »');
    assert.match(modals, /escalier: tr\('Steps', 'Escalier'\)/);
  });

  test('objects and plants stand clear of it', () => {
    assert.match(source('src/placement-clearance.js'), /escalier: LARGEUR_PAR_DEFAUT_M\.escalier \}\);/);
    assert.match(source('src/vineyard.js'), /escalier: 1\.5,/);
  });
});
