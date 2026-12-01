// Covers src/rails.js (a railway or tramway track: its three styles, where its sleepers and rails go, the
// sleepers as one geometry), what OpenStreetMap gives (src/osm-scene.js: railStyleOfTags, one way one Path),
// the Path object laid by an import (src/real-place-import.js), the track drawn by the real 3D code
// (src/scene3d.js, buildRailsGroup3D: its meshes, its building time) and the wiring of its menus and window.
// Excludes: how a track looks (tests/app/ draws the fixture's three tracks and the Comédie's tramway).

import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { sourceSansCommentaires } from './helpers/source.mjs';
import { RAIL_GAUGE_M, RAIL_HEAD_M, SLEEPER, RAIL_STYLES, RAIL_STYLE_DEFAULT, railStyle, railStyleOf, railBedWidth, railLines,
  sleeperLayout, sleepersGeometry, smoothRailLine, evenLine } from '../src/rails.js';
import { railStyleOfTags, pathKindOf, translateOsm } from '../src/osm-scene.js';
import { pathObject } from '../src/real-place-import.js';
import { TRACÉ_DEFAULTS } from '../src/constants.js';
import { LARGEUR_PAR_DEFAUT_M } from '../src/terrain-plan.js';
import { OBSTACLE_PATHS } from '../src/placement-clearance.js';

const { buildRailsGroup3D, railCentreLine3D } = await import('../src/scene3d.js');
const { hauteurSurLesRoutes } = await import('../src/terrain-relief.js');
const { nomDuTrace } = await import('../src/canvas-tools.js');
const source = (f) => sourceSansCommentaires(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const straight = (len) => [{ x: 0, z: 0 }, { x: len, z: 0 }];

describe('the three styles', () => {
  test('ballast, embedded, grass: a registry that throws on an unknown style', () => {
    assert.deepEqual([...RAIL_STYLES], ['ballast', 'noye', 'gazon']);
    assert.equal(RAIL_STYLE_DEFAULT, 'ballast');
    assert.throws(() => railStyle('monorail'), /unknown style/);
    assert.equal(railStyle('ballast').sleepers, true);
    assert.equal(railStyle('noye').sleepers, false);
    assert.equal(railStyle('gazon').sleepers, false);
  });
  test('the bed: 3 m of ballast, raised; a flat strip for the other two', () => {
    assert.equal(railBedWidth('ballast'), 3);
    assert.equal(railBedWidth('ballast'), LARGEUR_PAR_DEFAUT_M.rails, 'the kind\'s default width is the default style\'s');
    assert.ok(railStyle('ballast').bed > 0.1);
    for (const id of ['noye', 'gazon']) { assert.equal(railStyle(id).bed, 0); assert.ok(railBedWidth(id) > RAIL_GAUGE_M + 0.5); }
  });
  test('a Path\'s style: its own when it is one, else the default', () => {
    assert.equal(railStyleOf({ railStyle: 'gazon' }), 'gazon');
    assert.equal(railStyleOf({ railStyle: 'monorail' }), 'ballast');
    assert.equal(railStyleOf({}), 'ballast');
  });
  test('a track bars the way of the objects of an import, as a road does', () => {
    assert.equal(OBSTACLE_PATHS.rails, 3);
  });
});

describe('where the rails and the sleepers go', () => {
  test('the gauge is the standard one, fixed: 1.435 m between the rails\' inner faces', () => {
    assert.equal(RAIL_GAUGE_M, 1.435);
    const [left, right] = railLines(straight(10));
    const apart = Math.abs(left[0].z - right[0].z);
    assert.ok(Math.abs(apart - RAIL_HEAD_M - RAIL_GAUGE_M) < 1e-9, `centre lines ${apart} m apart`);
    assert.equal(left.length, 2);
  });
  test('a sleeper every 60 cm at most: a whole number, the same half gap at both ends', () => {
    const s = sleeperLayout(straight(6));
    assert.equal(s.length, 10);
    assert.ok(Math.abs(s[0].x - 0.3) < 1e-9 && Math.abs(s[9].x - 5.7) < 1e-9);
    const odd = sleeperLayout(straight(1));
    assert.equal(odd.length, 2, '1 m: two sleepers 50 cm apart, not one 60 cm from an end');
    assert.ok(Math.abs(odd[1].x - odd[0].x - 0.5) < 1e-9);
    assert.deepEqual(sleeperLayout([{ x: 1, z: 1 }]), []);
    assert.deepEqual(sleeperLayout([{ x: 1, z: 1 }, { x: 1, z: 1 }]), []);
  });
  test('round a bend, each sleeper lies across the track where it is', () => {
    const bend = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 3 }];
    const s = sleeperLayout(bend);
    assert.equal(s.length, 10);
    assert.deepEqual([s[0].tx, s[0].tz], [1, 0]);
    assert.deepEqual([s[9].tx, s[9].tz], [0, 1]);
    assert.ok(s.every(q => (q.z === 0 && q.x <= 3) || (q.x === 3 && q.z <= 3)), 'on the line');
  });
  test('⚠️ every sleeper of a track in ONE geometry: 8 vertices and 12 triangles each, across the track', () => {
    const layout = sleeperLayout(straight(6));
    const g = sleepersGeometry(layout, 1);
    assert.equal(g.count, 10);
    assert.equal(g.positions.length, 10 * 8 * 3);
    assert.equal(g.indices.length, 10 * 12 * 3);
    assert.equal(Math.max(...g.indices), 79, 'every index points into the geometry');
    // The first sleeper: 2.4 m across (z), 0.25 m along (x), from y = 1 up by its height.
    const xs = [], ys = [], zs = [];
    for (let c = 0; c < 8; c++) { xs.push(g.positions[c * 3]); ys.push(g.positions[c * 3 + 1]); zs.push(g.positions[c * 3 + 2]); }
    const span = (a) => Math.round((Math.max(...a) - Math.min(...a)) * 1000) / 1000;
    assert.deepEqual([span(xs), span(ys), span(zs)], [SLEEPER.width, SLEEPER.height, SLEEPER.length]);
    assert.equal(Math.min(...ys), 1);
  });
});

describe('from OpenStreetMap', () => {
  test('rail → ballast; tram and light rail → embedded, or on grass when OSM says so; a tunnel, nothing', () => {
    assert.equal(railStyleOfTags({ railway: 'rail' }), 'ballast');
    assert.equal(railStyleOfTags({ railway: 'tram' }), 'noye');
    assert.equal(railStyleOfTags({ railway: 'light_rail' }), 'noye');
    assert.equal(railStyleOfTags({ railway: 'tram', surface: 'grass' }), 'gazon');
    assert.equal(railStyleOfTags({ railway: 'tram', landcover: 'grass' }), 'gazon');
    assert.equal(railStyleOfTags({ railway: 'tram', tunnel: 'yes' }), null);
    assert.equal(railStyleOfTags({ railway: 'rail', tunnel: 'no' }), 'ballast');
    for (const other of ['platform', 'station', 'abandoned', 'subway', 'narrow_gauge']) assert.equal(railStyleOfTags({ railway: other }), null, other);
    assert.deepEqual(pathKindOf({ railway: 'tram' }), { kind: 'rails', railStyle: 'noye' });
  });
  test('one OSM way, one Path, with its style; a tunnel is counted as skipped', () => {
    const centre = { lat: 43.6, lon: 3.88 };
    const way = (id, tags) => ({ type: 'way', id, tags, geometry: [{ lat: centre.lat, lon: centre.lon - 0.0003 }, { lat: centre.lat, lon: centre.lon + 0.0003 }] });
    const r = translateOsm({ elements: [way(1, { railway: 'tram', name: 'Ligne 1' }), way(2, { railway: 'rail' }), way(3, { railway: 'tram', tunnel: 'yes' })] }, { centre, halfSize: 100 });
    const rails = r.paths.filter(p => p.kind === 'rails');
    assert.deepEqual(rails.map(p => [p.osmId, p.railStyle, p.name]), [[1, 'noye', 'Ligne 1'], [2, 'ballast', undefined]]);
    assert.equal(r.skipped.tunnels, 1);
    // At the « Simple » level too.
    assert.equal(translateOsm({ elements: [way(1, { railway: 'tram' })] }, { centre, halfSize: 100, detail: 'simple' }).paths.length, 1);
  });
  test('the Path object: its style, its style\'s bed as its width, a name that says railway or tramway', () => {
    let n = 0;
    const make = (railStyle, name) => pathObject({ kind: 'rails', railStyle, name, world: { pts: straight(20) } }, { panelId: 'P', newId: () => `r${++n}`, nameOf: nomDuTrace });
    const tram = make('noye'), train = make('ballast'), named = make('gazon', 'Ligne 1');
    assert.deepEqual([tram.tracéType, tram.railStyle, tram.world.width, tram.name], ['rails', 'noye', 2.6, 'Tramway']);
    assert.deepEqual([train.railStyle, train.world.width, train.name], ['ballast', 3, 'Voie ferrée']);
    assert.equal(named.name, 'Ligne 1');
    assert.equal(train.width, TRACÉ_DEFAULTS.rails.width, 'the plan\'s stroke: the default for the default width');
    assert.ok(tram.width < train.width, 'in proportion for a narrower bed');
  });
});

describe('drawn by the real 3D code', () => {
  const track = (railStyle, len = 30, color = TRACÉ_DEFAULTS.rails.color) => ({ id: 't', tracéType: 'rails', railStyle, color, world: { pts: straight(len), width: railBedWidth(railStyle) } });
  const tris = (m) => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  test('ballast: a raised bed, ALL the sleepers in one mesh, two rails standing on them', () => {
    const o = track('ballast');
    const g = buildRailsGroup3D(o, o.world);
    assert.equal(g.children.length, 4, 'bed, sleepers, two rails');
    const [bed, sleepers, a, b] = g.children;
    assert.equal(tris(sleepers), 50 * 12, '30 m: 50 sleepers, one mesh');
    bed.geometry.computeBoundingBox(); sleepers.geometry.computeBoundingBox(); a.geometry.computeBoundingBox(); b.geometry.computeBoundingBox();
    assert.ok(a.geometry.boundingBox.max.y > sleepers.geometry.boundingBox.max.y, 'the rails above the sleepers');
    assert.ok(sleepers.geometry.boundingBox.max.y > bed.geometry.boundingBox.max.y, 'the sleepers above the ballast');
    assert.ok(Math.abs((bed.geometry.boundingBox.max.z - bed.geometry.boundingBox.min.z) - 3) < 0.01, 'a 3 m bed');
    const gap = Math.abs((a.geometry.boundingBox.min.z + a.geometry.boundingBox.max.z) / 2 - (b.geometry.boundingBox.min.z + b.geometry.boundingBox.max.z) / 2);
    assert.ok(Math.abs(gap - RAIL_GAUGE_M - RAIL_HEAD_M) < 0.01, `rails ${gap} m apart`);
  });
  test('embedded and grass: a flat strip drawn on the ground, no sleeper, the rails nearly flush', () => {
    for (const id of ['noye', 'gazon']) {
      const o = track(id);
      const g = buildRailsGroup3D(o, o.world);
      assert.equal(g.children.length, 3, `${id}: strip and two rails`);
      assert.equal(g.children[0].userData.dessinAuSol, true, 'the strip casts no shadow');
      g.children[1].geometry.computeBoundingBox(); g.children[0].geometry.computeBoundingBox();
      const rise = g.children[1].geometry.boundingBox.max.y - g.children[0].geometry.boundingBox.max.y;
      assert.ok(rise > 0 && rise < 0.08, `${id}: the rail ${rise.toFixed(3)} m above the strip`);
    }
  });
  test('the Path\'s own colour tints the bed; the kind\'s default leaves the style\'s', () => {
    const colourOf = (o) => '#' + buildRailsGroup3D(o, o.world).children[0].material.color.getHexString();
    assert.equal(colourOf(track('gazon')), railStyle('gazon').colour);
    assert.equal(colourOf(track('gazon', 30, '#aa3311')), '#aa3311');
  });
  test('a kilometre of railway is built in well under a second', () => {
    const o = track('ballast', 1000);
    const t0 = performance.now();
    const g = buildRailsGroup3D(o, o.world);
    const ms = performance.now() - t0;
    assert.equal(tris(g.children[1]), 1667 * 12, '1 667 sleepers, 20 004 triangles, one mesh');
    // Real value: 3 to 8 ms on the development computer (4 meshes, 20 022 triangles). One mesh per sleeper (1 667 meshes) would not show
    // here but in the frame; a quadratic layout would take seconds.
    assert.ok(ms < 400, `${ms.toFixed(1)} ms`);
  });
  test('a line of one point gives nothing', () => {
    assert.equal(buildRailsGroup3D({ tracéType: 'rails', world: { pts: [{ x: 0, z: 0 }] } }, { pts: [{ x: 0, z: 0 }] }), null);
  });
});

describe('menus and window', () => {
  test('a track\'s name: « Voie ferrée » on ballast, « Tramway » otherwise', () => {
    assert.equal(nomDuTrace('rails'), 'Voie ferrée');
    assert.equal(nomDuTrace('rails', 'ballast'), 'Voie ferrée');
    assert.equal(nomDuTrace('rails', 'noye'), 'Tramway');
    assert.equal(nomDuTrace('rails', 'gazon'), 'Tramway');
    assert.equal(nomDuTrace('route'), 'Route');
  });
  test('Tracer > Chemin offers « Voie ferrée » (ballast) and « Tramway » (embedded)', () => {
    const events = source('src/events.js'), html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
    assert.ok(events.includes("[['ctxTracerVoieFerree', 'ballast'], ['ctxTracerTramway', 'noye']]"));
    assert.ok(events.includes("startTraceTool(panel, 'rails', { railStyle })"));
    const menu = html.slice(html.indexOf('id="cheminsTracéSubmenu"'), html.indexOf('id="mursTracéSubmenu"'));
    assert.ok(menu.includes('id="ctxTracerVoieFerree"') && menu.includes('id="ctxTracerTramway"'));
  });
  test('the terrain editor offers the same two entries, both making a `rails` Path of their style', () => {
    const ui = source('src/terrain-editeur-ui.js');
    assert.match(ui, /const SORTES_DE_TRACE = \['route', 'chemin', 'trottoir', 'voie_ferree', 'tramway',/);
    assert.match(ui, /const SORTES_DE_RAILS = Object\.freeze\(\{ voie_ferree: 'ballast', tramway: 'noye' \}\);/);
    assert.match(ui, /if \(type === 'rails'\) \{ obj\.railStyle = SORTES_DE_RAILS\[sorte\]; obj\.world = \{ \.\.\.world, width: railBedWidth\(obj\.railStyle\) \}; \}/);
    assert.doesNotMatch(ui, /AVEC_LARGEUR = \[[^\]]*(rails|voie_ferree|tramway)/, 'no width setting: the style sets it');
  });
  test('the window: a « Style » list of the three styles, in the width\'s place; saving sets the style and its bed', () => {
    const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
    const options = [...html.slice(html.indexOf('id="tracéRailStyleInput"')).split('</select>')[0].matchAll(/value="(\w+)"/g)].map(m => m[1]);
    assert.deepEqual(options, [...RAIL_STYLES]);
    const modals = source('src/modals.js'), events = source('src/events.js');
    assert.ok(modals.includes("document.getElementById('tracéRailStyleField').style.display = obj.tracéType === 'rails' ? '' : 'none';"));
    assert.match(modals, /const _largeur = \(obj\.tracéType === 'route' \|\| obj\.tracéType === 'chemin' \|\| obj\.tracéType === 'trottoir'\)/, 'no width field for a track');
    assert.ok(events.includes('_t.railStyle = _style;') && events.includes('_t.world.width = railBedWidth(_style);'));
  });
  test('on a relief a bend stays round: the line as drawn is smoothed, THEN cut every 50 cm', () => {
    // A right angle. On a relief the caller hands the line cut every 50 cm: smoothing that one rounds nothing.
    const pts = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }];
    const cut = [];
    for (let x = 0; x <= 10; x += 0.5) cut.push({ x, z: 0 });
    for (let z = 0.5; z <= 10; z += 0.5) cut.push({ x: 10, z });
    // How far the centre line leaves the two straight legs (a smoothed bend swings off them; a line smoothed
    // AFTER being cut every 50 cm hugs them, its corner sharp).
    const off = (line) => Math.max(...line.map(q => Math.min(Math.hypot(q.x - Math.max(0, Math.min(10, q.x)), q.z), Math.hypot(q.x - 10, q.z - Math.max(0, Math.min(10, q.z))))));
    const o = { id: 't', tracéType: 'rails', railStyle: 'noye', world: { pts, width: railBedWidth('noye') } };
    const flat = off(railCentreLine3D(o, o.world)), relief = off(railCentreLine3D(o, { ...o.world, pts: cut }, true));
    assert.ok(flat > 0.3, `a smoothed bend leaves its legs: ${flat.toFixed(2)} m`);
    assert.ok(Math.abs(relief - flat) < 0.05, `the same bend on a relief (${relief.toFixed(2)} m) as on the flat (${flat.toFixed(2)} m)`);
    // And it is cut for the ground: no segment over 50 cm.
    const line = railCentreLine3D(o, { ...o.world, pts: cut }, true);
    assert.ok(line.every((q, i) => i === 0 || Math.hypot(q.x - line[i - 1].x, q.z - line[i - 1].z) <= 0.5 + 1e-6));
    assert.equal(railCentreLine3D(o, { pts: [{ x: 0, z: 0 }] }), null);
  });
  test('points a metre apart do not knot the rails: a spline that weighs each span by its length', () => {
    // An OSM tram way at a crossing: long legs, and three points within two metres of each other.
    const pts = [{ x: 0, z: 0 }, { x: 0, z: 19 }, { x: 0.2, z: 20 }, { x: 0.6, z: 22 }, { x: 2, z: 40 }];
    // The smoothed line passes through every point given, and two points stay a straight line.
    const smooth = smoothRailLine(pts);
    for (const q of pts) assert.ok(smooth.some(r => Math.hypot(r.x - q.x, r.z - q.z) < 1e-9), JSON.stringify(q));
    assert.deepEqual(smoothRailLine(pts.slice(0, 2)), pts.slice(0, 2));
    assert.deepEqual(smoothRailLine([pts[0], pts[0], pts[1]]), pts.slice(0, 2), 'a doubled point is one');
    // The rails never run backwards: every step of the centre line goes on along z.
    const o = { id: 't', tracéType: 'rails', railStyle: 'noye', world: { pts, width: railBedWidth('noye') } };
    for (const onRelief of [false, true]) {
      const line = railCentreLine3D(o, o.world, onRelief);
      const back = line.filter((q, i) => i > 0 && q.z < line[i - 1].z - 1e-9).length;
      assert.equal(back, 0, `${back} steps backwards (relief: ${onRelief})`);
      for (const rail of railLines(line)) assert.equal(rail.filter((q, i) => i > 0 && q.z < rail[i - 1].z - 1e-9).length, 0, 'nor its rails');
    }
  });
  test('a line walked again in equal steps: its ends kept, no short leftover', () => {
    const line = evenLine([{ x: 0, z: 0 }, { x: 3.2, z: 0 }, { x: 3.2, z: 4.1 }], 0.5);
    assert.deepEqual([line[0], line[line.length - 1]], [{ x: 0, z: 0 }, { x: 3.2, z: 4.1 }]);
    const steps = line.slice(1).map((q, i) => Math.hypot(q.x - line[i].x, q.z - line[i].z));
    // 7.3 m in 15 steps: each 0.487 m along the line (a little less across the corner).
    assert.equal(line.length, 16);
    assert.ok(Math.max(...steps) <= 0.5 + 1e-9 && Math.min(...steps) > 0.3, `steps from ${Math.min(...steps).toFixed(3)} to ${Math.max(...steps).toFixed(3)}`);
    assert.deepEqual(evenLine([{ x: 0, z: 0 }], 0.5), [{ x: 0, z: 0 }]);
  });
  test('a track passes OVER the roads it crosses, with no step at their edge', () => {
    // The track runs along x at height 0; a road 6 m wide crosses it at x = 20, bridging at height 1.
    const own = () => 0, road = { pts: [{ x: 20, z: -30 }, { x: 20, z: 30 }], demi: 3, profil: () => 1 };
    const h = hauteurSurLesRoutes(own, [road]);
    assert.equal(h(20, 0), 1, 'on the road: the road\'s height');
    assert.equal(h(23.4, 0), 1, 'to its edge and the margin');
    assert.equal(h(40, 0), 0, 'far from it: its own');
    const mid = h(25.5, 0);
    assert.ok(mid > 0.3 && mid < 0.7, `eased between the two: ${mid}`);
    let step = 0;
    for (let x = 0; x < 40; x += 0.5) step = Math.max(step, Math.abs(h(x + 0.5, 0) - h(x, 0)));
    assert.ok(step <= 0.13, `no step along the track: ${step.toFixed(3)} m in 50 cm`);
    // A road LOWER than the track leaves it alone; without a road, the profile itself.
    assert.equal(hauteurSurLesRoutes(() => 2, [road])(20, 0), 2);
    assert.equal(hauteurSurLesRoutes(own, []), own);
  });
  test('a track counts as a road for the relief and the crossings: cut under it, bridging, a path stops at its edge', () => {
    const scene = source('src/scene3d.js');
    assert.match(scene, /const lines = page\.objects\.filter\(o => o\.type === 'tracé' && o\.panelId === panel\.id && \(o\.tracéType === 'route' \|\| o\.tracéType === 'chemin' \|\| o\.tracéType === 'rails'\)/);
    // Over the streets it crosses, at a height the relief is cut to as well; then a road itself, for the paths.
    assert.match(scene, /const over = hauteurSurLesRoutes\(profiles\.get\(o\.id\), streets\);\n\s*profiles\.set\(o\.id, over\);\n\s*roads\.find\(r => r\.pts === o\.world\.pts\)\.profile = over;\n\s*routes\.push\(\{ pts: o\.world\.pts, demi: \(o\.world\.width \|\| 4\) \/ 2, profil: over \}\);/);
    assert.ok(scene.indexOf('const over = hauteurSurLesRoutes(') < scene.indexOf('const cut = cutUnderRoads(flattened, roads);'), 'before the relief is cut');
    // Draped with the same profile as the relief was cut with (else a path, bridging a hollow, lay over the rails).
    assert.match(scene, /else if \(o\.tracéType === 'route' \|\| o\.tracéType === 'chemin' \|\| o\.tracéType === 'rails'\) \{\n\s*const _profiles = _roadProfiles3D\.get\(_relief\);/);
  });
  test('the style is part of what redraws a track', () => {
    assert.equal(source('src/scene3d.js').match(/rs: o\.railStyle \|\| null/g).length, 2, 'the Path\'s mesh and the Panel\'s picture');
  });
});
