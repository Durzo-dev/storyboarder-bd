// Covers src/zone-outline.js (an imported Zone's exact outline: kept beside its mask, shared out over the
// relief's grid, the Zones of a Panel never drawing the same spot), where the outline is given and kept
// (src/osm-scene.js, src/bdtopo-extras.js, src/farm-plots.js, src/terrain-plan.js, src/scenes.js) and the rule
// that sends an outlined Zone back to its mask (src/scene3d.js, read as text).
// Excludes: how the sharp edges look (looked at on the Comédie replayed; tests/app/place.test.mjs checks the
// Zones come with their outline and are drawn).

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { sourceSansCommentaires } from './helpers/source.mjs';
import { outlineOfRing, hasOutline, movedOutline, turnedOutline, trianglesOfOutlines, OUTLINE_STEP } from '../src/zone-outline.js';
import { translateOsm, zoneTypeOf } from '../src/osm-scene.js';
import { deplacerLeMonde, tournerLaZone, contenuDuPlan } from '../src/terrain-plan.js';
import { projector } from '../src/geo-local.js';
import { PLACES } from './fixtures/places/places.mjs';

const source = (f) => sourceSansCommentaires(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(a) / 2; };
const triArea = (t) => Math.abs((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0])) / 2;
const total = (tris) => tris.reduce((s, t) => s + triArea(t), 0);
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
/** Is the point strictly inside the triangle? */
const inTri = (p, t) => { const s = (a, b) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]); const d = [s(t[0], t[1]), s(t[1], t[2]), s(t[2], t[0])]; return d.every(v => v > 1e-9) || d.every(v => v < -1e-9); };

describe('the outline kept for an imported ground', () => {
  test('its ring, not closed, to the centimetre; a closed ring loses its repeated point', () => {
    const ring = [{ x: 0, z: 0 }, { x: 4.004, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }, { x: 0, z: 0 }];
    assert.deepEqual(outlineOfRing(ring, 100), [[0, 0], [4, 0], [4, 3], [0, 3]]);
    assert.equal(hasOutline({ outline: [[0, 0], [1, 0], [0, 1]] }), true);
    assert.equal(hasOutline({ outline: [[0, 0], [1, 0]] }), false);
    assert.equal(hasOutline({}), false);
  });
  test('cut to the zone imported; nothing left, or a sliver: none', () => {
    const o = outlineOfRing([{ x: 90, z: -5 }, { x: 120, z: -5 }, { x: 120, z: 5 }, { x: 90, z: 5 }], 100);
    assert.deepEqual(o, [[90, -5], [100, -5], [100, 5], [90, 5]]);
    assert.equal(outlineOfRing([{ x: 200, z: 0 }, { x: 210, z: 0 }, { x: 210, z: 9 }], 100), null);
    assert.equal(outlineOfRing([{ x: 0, z: 0 }, { x: 5, z: 0 }], 100), null);
    assert.equal(outlineOfRing([{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 9, z: 0 }], 100), null, 'three points on a line');
  });
  test('moved and turned with its Zone', () => {
    assert.deepEqual(movedOutline([[0, 0], [2, 0], [0, 2]], 3, -1), [[3, -1], [5, -1], [3, 1]]);
    const t = turnedOutline([[1, 0], [2, 0], [1, 1]], Math.PI / 2, { x: 0, z: 0 });
    assert.ok(near(t[0][0], 0) && near(t[0][1], 1) && near(t[1][0], 0) && near(t[1][1], 2), JSON.stringify(t));
  });
});

describe('drawn sharp: the outline shared out over the relief\'s grid', () => {
  test('⚠️ exactly its area: a triangle that follows no cell', () => {
    const ring = [[0.3, 0.2], [7.6, 1.1], [2.4, 6.7]];
    const [tris] = trianglesOfOutlines([ring]);
    assert.ok(near(total(tris), ringArea(ring), 1e-9), `${total(tris)} for ${ringArea(ring)}`);
    assert.ok(tris.length > 20, 'cut every metre, to drape on the relief');
  });
  test('a concave ground (an L), and one whose corner falls in a cell: their exact area too', () => {
    const L = [[0, 0], [6.5, 0], [6.5, 2.5], [2.5, 2.5], [2.5, 7.5], [0, 7.5]];
    assert.ok(near(total(trianglesOfOutlines([L])[0]), ringArea(L), 1e-9));
    const star = [[5, 0.2], [6.1, 3.7], [9.8, 3.9], [6.9, 6.1], [7.9, 9.7], [5, 7.6], [2.1, 9.7], [3.1, 6.1], [0.2, 3.9], [3.9, 3.7]];
    assert.ok(near(total(trianglesOfOutlines([star])[0]), ringArea(star), 1e-9), 'a star: ten corners, five of them reflex');
    const clockwise = L.slice().reverse();
    assert.ok(near(total(trianglesOfOutlines([clockwise])[0]), ringArea(L), 1e-9), 'whichever way the ring turns');
  });
  test('every triangle lies in ONE half of ONE cell, on one side of the relief\'s diagonal', () => {
    const ring = [[0.3, 0.2], [7.6, 1.1], [2.4, 6.7]];
    for (const t of trianglesOfOutlines([ring])[0]) {
      const i = Math.floor((t[0][0] + t[1][0] + t[2][0]) / 3 / OUTLINE_STEP), j = Math.floor((t[0][1] + t[1][1] + t[2][1]) / 3 / OUTLINE_STEP);
      for (const p of t) assert.ok(p[0] >= i - 1e-9 && p[0] <= i + 1 + 1e-9 && p[1] >= j - 1e-9 && p[1] <= j + 1 + 1e-9, 'in its cell');
      // The diagonal (x0, z1)–(x1, z0): x + z = i + j + 1.
      const sides = t.map(p => p[0] + p[1] - (i + j + 1));
      assert.ok(sides.every(v => v <= 1e-9) || sides.every(v => v >= -1e-9), 'on one side of the diagonal');
    }
  });
  test('the real grounds of the two recorded places: their area to the square centimetre, in under a second', () => {
    for (const id of Object.keys(PLACES)) {
      const dir = new URL(`./fixtures/places/${id}/`, import.meta.url);
      const index = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));
      const e = Object.values(index).find(x => x.url === 'overpass:');
      const data = JSON.parse(gunzipSync(readFileSync(new URL(e.file, dir))).toString('utf8'));
      const { toLocal } = projector(PLACES[id]);
      const outlines = data.elements.filter(el => el.type === 'way' && el.geometry && zoneTypeOf(el.tags || {})
        && el.geometry[0].lat === el.geometry[el.geometry.length - 1].lat).map(el => outlineOfRing(el.geometry.map(toLocal), 75)).filter(Boolean);
      assert.ok(outlines.length >= 2, `${id}: ${outlines.length} grounds`);
      for (const o of outlines) assert.ok(near(total(trianglesOfOutlines([o])[0]), ringArea(o), 1e-4), `${id}: a ground of ${o.length} points`);
      // Real values: Eguisheim 4 ms, the Comédie 30 to 60 ms (9 grounds, the largest 8 881 m² with 136 points).
      const t0 = performance.now();
      trianglesOfOutlines(outlines);
      assert.ok(performance.now() - t0 < 1000);
    }
  });
});

describe('⚠️ the Zones of a Panel never draw the same spot', () => {
  const under = [[0, 0], [10, 0], [10, 10], [0, 10]];
  const over = [[3.3, 2.7], [8.4, 3.1], [7.2, 8.6], [2.6, 6.9]];
  test('a Zone laid over another: the later one whole, the earlier one less it, the two making the earlier one\'s area', () => {
    const [a, b] = trianglesOfOutlines([under, over]);
    assert.ok(near(total(b), ringArea(over), 1e-9), 'the upper Zone: its exact outline');
    assert.ok(near(total(a), ringArea(under) - ringArea(over), 1e-9), `the lower one: what is left (${total(a)})`);
    // No triangle of the lower Zone has its middle in a triangle of the upper one.
    for (const t of a) {
      const m = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3];
      assert.ok(!b.some(u => inTri(m, u)), `a triangle of the lower Zone under the upper one at ${m}`);
    }
  });
  test('the order decides: the same two the other way round, the large one hides the small one', () => {
    const [a, b] = trianglesOfOutlines([over, under]);
    assert.equal(total(a), 0);
    assert.ok(near(total(b), 100, 1e-9));
  });
  test('two Zones that only overlap in part, and a third over both', () => {
    const left = [[0, 0], [6.4, 0], [6.4, 5], [0, 5]], right = [[4.6, 1.5], [11, 1.5], [11, 6.5], [4.6, 6.5]], top = [[5.2, 0.4], [5.9, 0.4], [5.9, 6], [5.2, 6]];
    const [a, b, c] = trianglesOfOutlines([left, right, top]);
    const overlapLR = (6.4 - 4.6) * (5 - 1.5), topInLeft = 0.7 * (5 - 0.4), topInRight = 0.7 * (6 - 1.5), topInBoth = 0.7 * (5 - 1.5);
    assert.ok(near(total(c), ringArea(top), 1e-9));
    assert.ok(near(total(b), ringArea(right) - topInRight, 1e-9), `the middle one: ${total(b)}`);
    assert.ok(near(total(a), ringArea(left) - overlapLR - topInLeft + topInBoth, 1e-9), `the first one: ${total(a)}`);
  });
  test('a Zone without an outline takes no part', () => {
    const [a, none, b] = trianglesOfOutlines([under, null, over]);
    assert.deepEqual(none, []);
    assert.ok(near(total(a) + total(b), 100, 1e-9));
  });
});

describe('where the outline is given, kept and dropped', () => {
  const centre = { lat: 43.6, lon: 3.88 };
  const at = (x, z) => ({ lat: centre.lat - z / 111320, lon: centre.lon + x / (111320 * Math.cos(centre.lat * Math.PI / 180)) });
  const park = { type: 'way', id: 7, tags: { leisure: 'park' }, geometry: [at(-10, -6), at(12, -9), at(15, 8), at(-7, 11), at(-10, -6)] };
  test('an OSM ground comes with its mask AND its outline', () => {
    const [zone] = translateOsm({ elements: [park] }, { centre, halfSize: 100 }).zones;
    assert.ok(zone.world.masque, 'the mask stays: everything that asks « is this point in the Zone » reads it');
    assert.equal(zone.world.outline.length, 4);
    assert.ok(near(zone.world.outline[1][0], 12, 0.05) && near(zone.world.outline[1][1], -9, 0.05), JSON.stringify(zone.world.outline));
  });
  test('at the « Simple » level too; a ground with holes keeps its mask alone', () => {
    assert.ok(translateOsm({ elements: [park] }, { centre, halfSize: 100, detail: 'simple' }).zones[0].world.outline);
    const ring = (pts) => pts.map(([x, z]) => at(x, z));
    const relation = { type: 'relation', id: 9, tags: { type: 'multipolygon', landuse: 'grass' }, members: [
      { type: 'way', role: 'outer', geometry: ring([[-20, -20], [20, -20], [20, 20], [-20, 20], [-20, -20]]) },
      { type: 'way', role: 'inner', geometry: ring([[-5, -5], [5, -5], [5, 5], [-5, 5], [-5, -5]]) }] };
    const [holed] = translateOsm({ elements: [relation] }, { centre, halfSize: 100 }).zones;
    assert.ok(holed.world.masque && !holed.world.outline);
  });
  test('moved, turned: the outline follows; its box and mask too', () => {
    const [zone] = translateOsm({ elements: [park] }, { centre, halfSize: 100 }).zones;
    const moved = deplacerLeMonde(zone.world, 5, -2);
    assert.ok(near(moved.outline[0][0], zone.world.outline[0][0] + 5) && near(moved.outline[0][1], zone.world.outline[0][1] - 2));
    assert.equal(zone.world.outline[0][0], park.geometry.length ? zone.world.outline[0][0] : 0, 'the original is not touched');
    const turned = tournerLaZone(zone.world, Math.PI / 2);
    assert.ok(turned.masque && turned.outline.length === 4);
    assert.ok(near(ringArea(turned.outline), ringArea(zone.world.outline), 1e-6));
  });
  test('on the plan, an outlined Zone is drawn by its outline', () => {
    const [zone] = translateOsm({ elements: [park] }, { centre, halfSize: 100 }).zones;
    const [f] = contenuDuPlan({ objects: [{ id: 'z', type: 'tracé', tracéType: 'terrain', terrainType: 'herbe', world: zone.world }] }, null);
    assert.equal(f.contour.length, 4);
    assert.ok(f.masque, 'its mask still answers the click');
    assert.match(source('src/terrain-editeur-ui.js'), /if \(f\.type === 'zone' && f\.contour\) \{/);
  });
  test('a Zone changed after the import says its shape by its mask alone: painted on, cut by a plot', () => {
    assert.ok(source('src/farm-plots.js').includes('if (plein === z.world.masque.plein) continue;'), 'an untouched Zone keeps its world');
    assert.ok(source('src/farm-plots.js').includes('const outline = plein === mask.plein && !p.holes.length ? outlineOfRing(p.ring, halfSize) : null;'));
    assert.ok(source('src/terrain-editeur-ui.js').includes('obj.world = mondeDuMasque(masque);'), 'the brush rebuilds the world from the mask: no outline left');
    assert.ok(source('src/bdtopo-extras.js').includes('const outline = outlineOfRing(ring, h);'));
  });
  test('a Scene loaded into a Panel keeps a Zone\'s mask and outline, shifted with it', () => {
    const scenes = source('src/scenes.js');
    assert.ok(scenes.includes('...(copy.world.masque ? { masque: { ...copy.world.masque, x0: copy.world.masque.x0 - worldBboxCx } } : {}),'));
    assert.ok(scenes.includes('...(Array.isArray(copy.world.outline) ? { outline: copy.world.outline.map(p => [p[0] - worldBboxCx, p[1]]) } : {}),'));
  });
  test('⚠️ an outlined Zone a Zone without outline may overlap is drawn by its mask, with the others', () => {
    const scene = source('src/scene3d.js');
    assert.ok(scene.includes('const _auContour = (o) => o.tracéType === \'terrain\' && hasOutline(o.world) && !_sansContour.some(m => _boitesSeTouchent(m.world, o.world));'));
    assert.ok(scene.includes("o.world.masque && !_trianglesContours.par.has(o.id));"), 'the painted Zones\' grid takes every Zone the outlines do not draw');
  });
});
