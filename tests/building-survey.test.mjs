/**
 * tests/building-survey.test.mjs: the IGN BD TOPO read and matched to OpenStreetMap (src/building-survey.js,
 * src/osm-scene.js). Fixtures: Eguisheim's old town, the same zone in both (tests/fixtures/osm-eguisheim.json,
 * © OpenStreetMap contributors, ODbL; tests/fixtures/bdtopo-eguisheim.json, © IGN BD TOPO®, Etalab 2.0,
 * a real WFS answer of 12 Nov. 2026 reduced to the properties read).
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { readBdTopo, matchSurvey, innerPoint, surveyedRoof, wallFinishOf, roofFinishOf, buildingTypeOf, BRICK_TINT, BDTOPO_ATTRIBUTION, pitchWithin, MAX_GUESSED_RISE } from '../src/building-survey.js';
import { translateOsm, levelsOf } from '../src/osm-scene.js';
import { sceneContentOf } from '../src/real-place-import.js';
import { projector } from '../src/geo-local.js';

const osm = JSON.parse(readFileSync(new URL('./fixtures/osm-eguisheim.json', import.meta.url), 'utf8'));
const bd = JSON.parse(readFileSync(new URL('./fixtures/bdtopo-eguisheim.json', import.meta.url), 'utf8'));
const centre = { lat: (osm.bbox.sud + osm.bbox.nord) / 2, lon: (osm.bbox.ouest + osm.bbox.est) / 2 };
const survey = readBdTopo(bd, centre);
const square = (x, z, w, d = w) => [{ x, z }, { x: x + w, z }, { x: x + w, z: z + d }, { x, z: z + d }];

describe('a footprint whose centre of mass is outside it', () => {
  // A palace in a U round its forecourt, open to the south: 40 × 30 m, wings of 8 m.
  const u = [{ x: 0, z: 0 }, { x: 40, z: 0 }, { x: 40, z: 30 }, { x: 32, z: 30 }, { x: 32, z: 8 }, { x: 8, z: 8 }, { x: 8, z: 30 }, { x: 0, z: 30 }];
  const inside = (p, q) => { let d = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i].z > p.z) !== (q[j].z > p.z) && p.x < (q[j].x - q[i].x) * (p.z - q[i].z) / (q[j].z - q[i].z) + q[i].x) d = !d; return d; };
  test('its inner point is inside it; a convex footprint keeps its centre of mass', () => {
    const p = innerPoint(u);
    assert.ok(inside(p, u), JSON.stringify(p));
    assert.ok(p.z > 8 && (p.x < 8 || p.x > 32), 'in a wing, at the height of the centre of mass');
    assert.deepEqual(innerPoint(square(0, 0, 10)), { x: 5, z: 5 });
    // Wings of 12 and 4 m: the point is in the wide one (the widest stretch of the line).
    const lop = [{ x: 0, z: 0 }, { x: 40, z: 0 }, { x: 40, z: 30 }, { x: 36, z: 30 }, { x: 36, z: 4 }, { x: 12, z: 4 }, { x: 12, z: 30 }, { x: 0, z: 30 }];
    const q = innerPoint(lop);
    assert.ok(inside(q, lop) && Math.abs(q.x - 6) < 1e-9, JSON.stringify(q));
  });
  test('⚠️ the survey reads the centre of such a building inside it', () => {
    const { toGeo } = projector(centre);
    const ring = u.concat([u[0]]).map(p => toGeo({ x: p.x, z: p.z })).map(g => [g.lon, g.lat, 200]);
    const [s] = readBdTopo({ features: [{ type: 'Feature', id: 'batiment.1', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { hauteur: 9 } }] }, centre);
    assert.ok(inside(s.centre, s.footprint), JSON.stringify(s.centre));
  });
  test('⚠️ the survey\'s same palace is matched (seen: Dijon, laid twice, each blind against the other)', () => {
    const shifted = u.map(p => ({ x: p.x + 0.3, z: p.z - 0.2 }));
    const palace = { id: 'p', footprint: shifted, area: 656, centre: innerPoint(shifted) };
    assert.equal(matchSurvey(u, [palace]), palace);
    // Whatever the survey's own centre (here in the forecourt): the footprint's inner point is in its outline.
    const off = { ...palace, id: 'q', centre: { x: 20, z: 20 } };
    assert.equal(matchSurvey(u, [off]), off);
    // A house in the forecourt is not the palace.
    const lodge = { id: 'l', footprint: square(16, 14, 8), area: 64, centre: { x: 20, z: 18 } };
    assert.equal(matchSurvey(u, [lodge]), null);
  });
  test('⚠️ at the import: one palace, not two, and it keeps its windows', () => {
    const { toGeo } = projector(centre);
    const geo = (pts) => pts.concat([pts[0]]).map(p => toGeo({ x: p.x - 20, z: p.z - 15 })).map(g => ({ lat: g.lat, lon: g.lon }));
    const way = { type: 'way', id: 1, tags: { building: 'government', 'building:levels': '3' }, geometry: geo(u) };
    const road = { type: 'way', id: 9, tags: { highway: 'residential' }, geometry: [toGeo({ x: -60, z: 30 }), toGeo({ x: 60, z: 30 })].map(g => ({ lat: g.lat, lon: g.lon })) };
    const local = u.map(p => ({ x: p.x - 19.7, z: p.z - 15.2 }));
    const surveys = [{ id: 's', footprint: local, holes: [], area: 656, centre: innerPoint(local), eaves: 9, roofRise: 2, use: 'Commercial et services', walls: [], roof: [], light: false }];
    const t = translateOsm({ elements: [road, way] }, { centre, halfSize: 75, survey: surveys, detail: 'realistic' });
    assert.equal(t.buildings.length, 1);
    assert.ok(t.buildings[0].building.ouvertures.filter(o => o.type === 'fenetre').length > 40);
  });
});

describe('BD TOPO, read', () => {
  test('every feature with a footprint of 1 m² or more, in local metres, with its measures', () => {
    assert.equal(survey.length, 78, 'of 84: six slivers under 1 m² left out');
    assert.ok(survey.every(s => s.footprint.length >= 3 && s.area > 1 && Number.isFinite(s.centre.x)));
    assert.ok(survey.every(s => Math.abs(s.centre.x) < 120 && Math.abs(s.centre.z) < 120), 'around the centre');
    assert.ok(survey.filter(s => s.eaves > 0).length / survey.length > 0.85, 'the eaves height, nearly always');
    assert.ok(survey.filter(s => s.roofRise !== null).length > 60);
    const s0 = survey[0], first = bd.features.find(f => String(f.id) === s0.id).properties;
    assert.equal(s0.eaves, first.hauteur);
    assert.ok(Math.abs(s0.roofRise - (first.altitude_maximale_toit - first.altitude_minimale_toit)) < 1e-9);
  });
  test('material codes: each digit a material, 0 or empty unknown', () => {
    const s = readBdTopo({ features: [{ id: 'a', geometry: { type: 'Polygon', coordinates: [[[7.3, 48], [7.3001, 48], [7.3001, 48.0001], [7.3, 48.0001], [7.3, 48]]] },
      properties: { materiaux_des_murs: '16', materiaux_de_la_toiture: '00' } }] }, { lat: 48, lon: 7.3 });
    assert.deepEqual(s[0].walls, [1, 6]);
    assert.deepEqual(s[0].roof, []);
    assert.deepEqual(readBdTopo({ features: [{ geometry: null }] }, centre), [], 'no footprint: left out');
    assert.deepEqual(readBdTopo(null, centre), []);
  });
});

describe('BD TOPO, matched to OSM', () => {
  const plain = translateOsm(osm, { centre, halfSize: 100 });
  const surveyed = translateOsm(osm, { centre, halfSize: 100, survey });
  test('nearly every OSM building finds its surveyed twin; the survey\'s missing ones are added', () => {
    const matched = surveyed.buildings.filter(b => b.osmId && b.surveyId);
    assert.ok(matched.length >= 0.9 * plain.buildings.length, `${matched.length} of ${plain.buildings.length}`);
    assert.equal(new Set(matched.map(b => b.surveyId)).size, matched.length, 'one surveyed building per OSM building');
    const added = surveyed.buildings.filter(b => !b.osmId);
    assert.ok(added.every(b => b.surveyId && b.building.niveaux.length >= 1));
    assert.equal(surveyed.surveyAttribution, BDTOPO_ATTRIBUTION);
    assert.equal(plain.surveyAttribution, undefined, 'no survey, no credit');
  });
  test('the credit follows into the Scene\'s credits', () => {
    const c = sceneContentOf(surveyed, { panelId: 'P', newId: () => 'x' });
    assert.ok(c.credits.includes(BDTOPO_ATTRIBUTION));
  });
  test('a surveyed building takes its materials: stone walls, flat tiles', () => {
    const stone = surveyed.buildings.filter(b => b.building.facade && b.building.facade.texture === 'int:facade:pierre');
    assert.ok(stone.length >= 3);
    const tiles = surveyed.buildings.filter(b => b.building.niveaux.some(n => n.toit && n.toit.revetement && n.toit.revetement.texture === 'int:toit:tuiles-plates'));
    assert.ok(tiles.length >= 10);
    assert.ok(plain.buildings.every(b => b.building.facade && b.building.facade.texture === 'int:facade:enduit'), 'OSM alone says nothing of it here: the render');
  });
  test('the area must compare: a shed is not the house it stands in', () => {
    const house = { id: 'h', footprint: square(0, 0, 10), area: 100, centre: { x: 5, z: 5 } };
    assert.equal(matchSurvey(square(4, 4, 2), [house]), null);
    assert.equal(matchSurvey(square(0.5, 0.5, 9), [house]), house);
    const taken = new Set(['h']);
    assert.equal(matchSurvey(square(0.5, 0.5, 9), [house], taken), null, 'taken already');
  });
});

describe('BD TOPO, what it decides', () => {
  test('levels from the eaves height when OSM gives neither levels nor height', () => {
    assert.deepEqual(levelsOf({ building: 'house' }, undefined, { eaves: 5.7 }), { count: 2, height: 2.85 });
    assert.deepEqual(levelsOf({ building: 'house' }, undefined, { eaves: 1.4 }), { count: 1, height: 2 }, 'a shed: one level, the least height');
    assert.equal(levelsOf({ building: 'house', 'building:levels': '3' }, undefined, { eaves: 5.7 }).count, 3, 'OSM first');
  });
  test('the roof: flat under 0.5 m, else its pitch over half the narrow width', () => {
    assert.deepEqual(surveyedRoof({ roofRise: 0.3 }, square(0, 0, 8, 12)), { flat: true });
    assert.deepEqual(surveyedRoof({ roofRise: 4 }, square(0, 0, 8, 12)), { flat: false, pitch: 45 });
    assert.deepEqual(surveyedRoof({ roofRise: 40 }, square(0, 0, 8, 12)), { flat: false, pitch: 60 }, 'bounded');
    assert.equal(surveyedRoof({ roofRise: null }, square(0, 0, 8)), null);
    assert.equal(surveyedRoof(null, square(0, 0, 8)), null);
  });
  test('materials: OSM first, then the survey; every other wall its render; only half-timbering kept plain', () => {
    assert.deepEqual(wallFinishOf({}, { walls: [1] }), { texture: 'int:facade:pierre', couleur: null }, 'dressed stone: the bundled stone, untinted');
    assert.deepEqual(wallFinishOf({}, { walls: [6] }), { texture: 'int:trace:cloture', couleur: null });
    assert.equal(wallFinishOf({}, { walls: [1, 6] }), null, 'half-timbered: its facade is for later');
    assert.deepEqual(wallFinishOf({}, { walls: [3, 4] }), { texture: 'int:facade:enduit', couleur: null }, 'concrete, breeze block: rendered');
    assert.deepEqual(wallFinishOf({}, null), { texture: 'int:facade:enduit', couleur: null }, 'nothing known: the render (it was the plain colour)');
    assert.deepEqual(wallFinishOf({ 'building:colour': 'yellow' }, { walls: [1] }), { texture: 'int:facade:enduit', couleur: '#e2c46a' }, 'a colour alone tints the render');
    assert.deepEqual(wallFinishOf({ 'building:material': 'brick' }), { texture: 'int:trace:muret', couleur: BRICK_TINT }, 'brick: the low wall\'s bricks, reddened');
    assert.deepEqual(wallFinishOf({ 'building:material': 'stone', 'building:colour': '#AABBCC' }), { texture: 'int:facade:pierre', couleur: '#aabbcc' });
    assert.deepEqual(wallFinishOf({ 'building:material': 'concrete' }, { walls: [1] }), { texture: 'int:facade:enduit', couleur: null }, 'OSM before the survey');
    assert.deepEqual(roofFinishOf({}, { roof: [1] }), { texture: 'int:toit:tuiles-plates', couleur: null });
    assert.deepEqual(roofFinishOf({}, { roof: [1], south: true }), { texture: 'int:toit:tuiles-canal', couleur: null }, 'the south: barrel tiles');
    assert.equal(readBdTopo(bd, { lat: 43.61, lon: 3.877 })[0].south, true, 'Montpellier is in the south');
    assert.equal(survey[0].south, false, 'Eguisheim is not');
    assert.deepEqual(roofFinishOf({}, { roof: [2] }), { texture: 'int:toit:ardoise', couleur: null });
    assert.deepEqual(roofFinishOf({ 'roof:material': 'slate' }, { roof: [1] }), { texture: 'int:toit:ardoise', couleur: null });
    assert.deepEqual(roofFinishOf({ 'roof:colour': '#AA3322' }, null), { texture: null, couleur: '#aa3322' });
    assert.equal(roofFinishOf({}, { roof: [] }), null);
  });
  test('a building only the survey knows takes its type from its use', () => {
    assert.equal(buildingTypeOf({ use: 'Religieux' }), 'church');
    assert.equal(buildingTypeOf({ use: 'Indifférencié', light: true }), 'shed');
    assert.equal(buildingTypeOf({ use: 'Indifférencié' }), 'yes');
  });
  test('the main process asks the WFS for the zone and only the properties read', async () => {
    const net = readFileSync(new URL('../electron/bibliotheque/real-place.js', import.meta.url), 'utf8');
    for (const k of ['hauteur', 'altitude_minimale_toit', 'altitude_maximale_toit', 'usage_1', 'materiaux_des_murs', 'materiaux_de_la_toiture', 'construction_legere']) {
      assert.match(net, new RegExp(`'${k}'`));
    }
    assert.match(net, /TYPENAMES=BDTOPO_V3:batiment/);
  });
});

describe('the level of detail', async () => {
  const { DETAIL_LEVELS } = await import('../src/osm-scene.js');
  test('simple: OSM\'s volumes and default roofs, no survey, no materials; detailed: all of it', () => {
    assert.deepEqual(DETAIL_LEVELS, ['simple', 'detailed', 'realistic']);
    const simple = translateOsm(osm, { centre, halfSize: 100, survey, detail: 'simple' });
    const detailed = translateOsm(osm, { centre, halfSize: 100, survey });
    assert.ok(simple.buildings.every(b => !b.surveyId && !b.building.facade), 'no survey, no facade');
    assert.ok(simple.buildings.every(b => b.building.niveaux.every(n => !n.toit || !n.toit.revetement || n.toit.revetement.couleur === '#8f8b84')),
      'roofs: only the grey of a flat roof');
    assert.equal(simple.surveyAttribution, undefined);
    assert.ok(simple.buildings.length < detailed.buildings.length, 'the survey\'s own buildings are not added');
    assert.ok(detailed.buildings.some(b => b.building.facade));
  });
  test('simple: no pavements beside the roads, a mapped one is a path; trees and lamps only', () => {
    const data = { elements: [
      { type: 'way', id: 1, tags: { highway: 'residential', sidewalk: 'both' }, geometry: [[48, 7], [48, 7.001]] },
      { type: 'way', id: 2, tags: { highway: 'footway', footway: 'sidewalk' }, geometry: [[48.0002, 7], [48.0002, 7.001]] },
      { type: 'node', id: 3, lat: 48, lon: 7.0002, tags: { amenity: 'bench' } },
      { type: 'node', id: 4, lat: 48, lon: 7.0003, tags: { natural: 'tree' } },
    ] };
    const opts = { centre: { lat: 48, lon: 7.0005 }, halfSize: 100 };
    const s = translateOsm(data, { ...opts, detail: 'simple' }), d = translateOsm(data, opts);
    assert.deepEqual(s.paths.map(p => p.kind).sort(), ['chemin', 'route']);
    assert.deepEqual(s.elements.map(e => e.objType), ['arbre']);
    assert.equal(d.paths.filter(p => p.kind === 'trottoir').length, 3);
    assert.deepEqual(d.elements.map(e => e.objType), ['banc', 'arbre']);
  });
});

describe('a pitched roof no higher than it should be (#484: a 48 × 55 m block, its roof at 35° rising 17 m)', () => {
  const block = square(0, 0, 48, 55), house = square(0, 0, 8, 12);
  test('a wide footprint: the pitch lowered so the roof rises no more than asked; a house\'s kept', () => {
    const p = pitchWithin(35, MAX_GUESSED_RISE, block);
    assert.ok(Math.abs(Math.tan(p * Math.PI / 180) * 24 - MAX_GUESSED_RISE) < 0.25, `${p}°`);
    assert.equal(pitchWithin(35, MAX_GUESSED_RISE, house), 35, 'a house of 8 m: 35° rises 2.8 m');
    assert.equal(pitchWithin(35, 0.2, block), 5, '5° at the least');
    assert.equal(pitchWithin(35, null, block), 35, 'nothing to bound it by');
  });
  test('the LiDAR\'s pitch, no higher than the roof it measured (top over eaves)', () => {
    const lidar = { flat: false, pitch: 35, hip: true, ridge: null, eaves: 16, top: 21 };
    const r = surveyedRoof({ lidar }, block);
    assert.ok(Math.abs(Math.tan(r.pitch * Math.PI / 180) * 24 - 5) < 0.25, `${r.pitch}°`);
    assert.equal(surveyedRoof({ lidar }, house).pitch, 35);
    assert.equal(surveyedRoof({ lidar: { ...lidar, top: undefined } }, block).pitch, 35, 'no top measured: as read');
  });
});
