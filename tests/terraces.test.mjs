// Covers src/terraces.js (café terraces of an imported place: which facade, how many tables, what they keep
// clear of, the parasols, the group) and what src/osm-scene.js collects for it (`terraces`, `doors`).
// Excludes: the 3D look of a terrace (tests/app/terrace.test.mjs draws one in the real application) and the
// group's gestures (tests/object-group.test.mjs).

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { terraceFacade, facadeTerrace, areaTerrace, layTerraces, TERRACE_WIDTH_M, TABLE_PITCH_M, TERRACE_ROWS,
  AREA_TABLES_MAX, PARASOL_COLOURS, TERRACE_COLOURS } from '../src/terraces.js';
import { translateOsm, hasOutdoorSeating } from '../src/osm-scene.js';

// A 12 × 8 m building, its south facade (z = 4) along a street that runs east-west at z = 12.
const RING = [{ x: -6, z: -4 }, { x: 6, z: -4 }, { x: 6, z: 4 }, { x: -6, z: 4 }];
const STREET = [{ x: -30, z: 12 }, { x: 30, z: 12 }];
const NONE = { rings: [], lines: [] };
const count = (els, t) => els.filter(e => e.objType === t).length;

describe('hasOutdoorSeating', () => {
  test('yes and the places OSM names; not « no », not silence', () => {
    for (const v of ['yes', 'sidewalk', 'terrace', 'street', 'pedestrian_zone']) assert.equal(hasOutdoorSeating({ outdoor_seating: v }), true, v);
    for (const tags of [{ outdoor_seating: 'no' }, { outdoor_seating: 'none' }, {}, { outdoor_seating: '' }]) assert.equal(hasOutdoorSeating(tags), false);
  });
});

describe('terraceFacade: the facade nearest to a street', () => {
  test('the facade on the street, with its outward normal', () => {
    const f = terraceFacade(RING, { x: 0, z: 0 }, [STREET]);
    assert.deepEqual([f.a.z, f.b.z], [4, 4]);
    assert.deepEqual([Math.round(f.n.x), Math.round(f.n.z)], [0, 1], 'towards the street');
  });
  test('a wall shared with a neighbour is no facade, even when it is the nearest to the street', () => {
    const neighbour = [{ x: -6, z: 4 }, { x: 6, z: 4 }, { x: 6, z: 10 }, { x: -6, z: 10 }];
    const f = terraceFacade(RING, { x: 0, z: 0 }, [STREET], [neighbour]);
    assert.notDeepEqual([f.a.z, f.b.z], [4, 4]);
  });
  test('no street near (a large square): the facade nearest to the café\'s own point', () => {
    const f = terraceFacade(RING, { x: -5.5, z: 0 }, []);
    assert.deepEqual([f.a.x, f.b.x], [-6, -6], 'the west facade');
    assert.deepEqual([Math.round(f.n.x), Math.round(f.n.z) + 0], [-1, 0]);
  });
  test('a footprint with no edge long enough: none', () => {
    assert.equal(terraceFacade([{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 1, z: 1.5 }], { x: 1, z: 0.5 }, []), null);
  });
});

describe('facadeTerrace: two rows of tables for two', () => {
  const facade = terraceFacade(RING, { x: 0, z: 0 }, [STREET]);
  test('8 m of facade at most: 4 tables a row, 2 rows, 2 chairs each, 1 parasol for 2 tables', () => {
    const { elements, tables } = facadeTerrace(facade);
    assert.equal(TERRACE_WIDTH_M / TABLE_PITCH_M, 4);
    assert.equal(tables, 4 * TERRACE_ROWS);
    assert.equal(count(elements, 'table'), 8);
    assert.equal(count(elements, 'chaise'), 16);
    assert.equal(count(elements, 'parasol'), 4);
  });
  test('everything stands outside the building, within 4 m of the facade', () => {
    for (const e of facadeTerrace(facade).elements) assert.ok(e.z > 4.2 && e.z < 8, `${e.objType} at z = ${e.z}`);
  });
  test('centred on the middle of the facade; on a door when OSM maps one, kept within the facade', () => {
    const xs = (els) => els.filter(e => e.objType === 'table').map(e => e.x);
    const mid = xs(facadeTerrace(facade).elements);
    assert.equal((Math.min(...mid) + Math.max(...mid)) / 2, 0);
    const door = xs(facadeTerrace(facade, { centre: { x: 1.5, z: 4 } }).elements);
    assert.equal((Math.min(...door) + Math.max(...door)) / 2, 1.5);
    const corner = xs(facadeTerrace(facade, { centre: { x: 5.8, z: 4 } }).elements);
    assert.ok(Math.max(...corner) <= 6 - 0.25 - TABLE_PITCH_M / 2 + 1e-9, 'not past the building\'s corner');
  });
  test('a chair faces its table', () => {
    const els = facadeTerrace(facade).elements;
    const table = els[0], chair = els[1];
    assert.equal(table.objType, 'table'); assert.equal(chair.objType, 'chaise');
    // An object whose rotY is θ looks along (sin θ, cos θ).
    const look = { x: Math.sin(chair.rotY), z: Math.cos(chair.rotY) };
    const to = { x: table.x - chair.x, z: table.z - chair.z };
    assert.ok(look.x * to.x + look.z * to.z > 0.7, 'towards the table');
  });
  test('⚠️ never on the carriageway: a road 3 m from the facade leaves one row; against it, none', () => {
    const road = (z, width = 6) => ({ rings: [], lines: [{ pts: [{ x: -30, z }, { x: 30, z }], half: width / 2, kind: 'route' }] });
    // Carriageway edge at 4 + 3 = 7 (centre 10, half 3): the first row fits (it ends at 6.2 with the table's clearance), not the second.
    const one = facadeTerrace(facade, { obstacles: road(10) });
    assert.equal(one.tables, 4);
    assert.equal(count(one.elements, 'parasol'), 2, 'one parasol for two tables of the row');
    assert.equal(facadeTerrace(facade, { obstacles: road(8) }).tables, 0, 'the pavement is too narrow');
  });
  test('a footpath is no obstacle (terraces stand on pedestrian streets)', () => {
    const path = { rings: [], lines: [{ pts: [{ x: -30, z: 6 }, { x: 30, z: 6 }], half: 2, kind: 'chemin' }] };
    assert.equal(facadeTerrace(facade, { obstacles: path }).tables, 8);
  });
  test('⚠️ never on an object already there: the table by a tree is left out, with its chairs', () => {
    const full = facadeTerrace(facade);
    const t = full.elements.find(e => e.objType === 'table');
    const { elements, tables } = facadeTerrace(facade, { taken: [{ x: t.x, z: t.z }] });
    assert.equal(tables, 6, 'that table, and the one behind it in its column');
    assert.ok(!elements.some(e => Math.hypot(e.x - t.x, e.z - t.z) < 1));
  });
  test('a short facade: fewer tables; under one table\'s room, none', () => {
    const short = (len) => facadeTerrace({ a: { x: 0, z: 0 }, b: { x: len, z: 0 }, n: { x: 0, z: 1 } }).tables;
    assert.equal(short(5), 4, 'two tables a row');
    assert.equal(short(2.4), 0);
  });
});

describe('areaTerrace: a seating area filled with tables', () => {
  test('rows along the longest side, every table inside, a parasol for two', () => {
    const ring = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 4 }, { x: 0, z: 4 }];
    const { elements, tables } = areaTerrace(ring, { obstacles: NONE });
    assert.equal(tables, 10, '5 along 10 m, 2 rows in 4 m');
    assert.equal(count(elements, 'chaise'), 20);
    assert.equal(count(elements, 'parasol'), 4, 'two pairs a row; the fifth table has none');
    for (const e of elements) assert.ok(e.x > 0 && e.x < 10 && e.z > 0 && e.z < 4, `${e.objType} inside`);
  });
  test('a whole square mapped as seating stays a terrace: a ceiling on its tables', () => {
    const ring = [{ x: 0, z: 0 }, { x: 80, z: 0 }, { x: 80, z: 60 }, { x: 0, z: 60 }];
    assert.equal(areaTerrace(ring).tables, AREA_TABLES_MAX);
  });
});

describe('layTerraces: each terrace a group, laid on the translated place', () => {
  const place = () => ({
    buildings: [{ footprint: RING }], paths: [{ kind: 'route', world: { pts: STREET, width: 5 } }], elements: [{ objType: 'arbre', x: 40, z: 40 }],
    terraces: [{ kind: 'point', x: 0, z: 1, name: 'Café du Port', osmId: 42 }], doors: [{ x: 1, z: 4.1 }],
  });
  test('the elements join the place, grouped and named; the parasols share one cloth, the furniture its tints', () => {
    const p = place();
    const r = layTerraces(p, { obstacles: NONE, nameOf: (n) => `Terrasse, ${n}` });
    assert.deepEqual(r, { terraces: 1, tables: 8 });
    const laid = p.elements.filter(e => e.group);
    assert.equal(laid.length, 8 + 16 + 4);
    assert.ok(laid.every(e => e.group.key === 'terrace-42' && e.group.name === 'Terrasse, Café du Port'));
    const cloths = new Set(laid.filter(e => e.objType === 'parasol').map(e => e.color));
    assert.deepEqual([...cloths], [PARASOL_COLOURS[42 % PARASOL_COLOURS.length]]);
    assert.ok(laid.filter(e => e.objType === 'table').every(e => e.color === TERRACE_COLOURS.table));
    assert.ok(laid.filter(e => e.objType === 'chaise').every(e => e.color === TERRACE_COLOURS.chaise));
  });
  test('centred on the door OSM maps on that facade', () => {
    const p = place();
    layTerraces(p, { obstacles: NONE });
    const xs = p.elements.filter(e => e.objType === 'table').map(e => e.x);
    assert.equal((Math.min(...xs) + Math.max(...xs)) / 2, 1);
  });
  test('a café in no building (none within reach) gets no terrace; nor one whose facade has no room', () => {
    const far = place(); far.terraces[0].x = 30; far.terraces[0].z = -30;
    assert.equal(layTerraces(far, { obstacles: NONE }).terraces, 0);
    const p = place();
    const road = { rings: [], lines: [{ pts: STREET.map(q => ({ x: q.x, z: 6 })), half: 2, kind: 'route' }] };
    assert.equal(layTerraces(p, { obstacles: road }).terraces, 0);
    assert.ok(!p.elements.some(e => e.group));
  });
  test('two terraces side by side do not overlap: the second keeps clear of the first one\'s furniture', () => {
    const p = place();
    p.terraces.push({ kind: 'point', x: 1, z: 1, name: 'Bar', osmId: 43 });
    layTerraces(p, { obstacles: NONE });
    const a = p.elements.filter(e => e.group && e.group.key === 'terrace-42'), b = p.elements.filter(e => e.group && e.group.key === 'terrace-43');
    for (const e of b) for (const o of a) assert.ok(Math.hypot(e.x - o.x, e.z - o.z) >= 0.45, 'apart');
  });
});

describe('translateOsm: what it collects for the terraces', () => {
  const centre = { lat: 43.6, lon: 3.88 };
  const node = (id, tags, dlat = 0) => ({ type: 'node', id, lat: centre.lat + dlat, lon: centre.lon, tags });
  const data = { elements: [
    node(1, { amenity: 'cafe', name: 'Café Riche', outdoor_seating: 'yes' }),
    node(2, { amenity: 'restaurant', outdoor_seating: 'no' }),
    node(3, { shop: 'bakery', outdoor_seating: 'yes' }),
    node(4, { entrance: 'main' }, 0.0001),
    { type: 'way', id: 9, tags: { leisure: 'outdoor_seating', name: 'Buvette' }, geometry: [
      { lat: centre.lat + 0.0002, lon: centre.lon }, { lat: centre.lat + 0.0002, lon: centre.lon + 0.0001 },
      { lat: centre.lat + 0.0003, lon: centre.lon + 0.0001 }, { lat: centre.lat + 0.0002, lon: centre.lon }] },
  ] };
  test('Detailed: the cafés with seats outside (points), the seating areas, the doors', () => {
    const r = translateOsm(data, { centre, halfSize: 100 });
    assert.deepEqual(r.terraces.map(t => [t.kind, t.name, t.osmId]), [['point', 'Café Riche', 1], ['area', 'Buvette', 9]]);
    assert.equal(r.terraces[1].ring.length, 3, 'the ring, not closed');
    assert.equal(r.doors.length, 1);
  });
  test('Simple: no terrace', () => {
    assert.deepEqual(translateOsm(data, { centre, halfSize: 100, detail: 'simple' }).terraces, []);
  });
});
