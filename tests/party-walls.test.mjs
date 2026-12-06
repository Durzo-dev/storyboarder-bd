// Covers the party walls of an imported place (src/osm-scene.js, closePartyWindows): a window whose wall
// stands against another building is taken off, as high as that building goes and no higher; the walls in
// the open keep theirs; a building alone loses none.
// Excludes: doors (kept where OSM maps them) and the look of the result (screenshots of a replayed place).

import './helpers/dom-stub.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { translateOsm, closePartyWindows } from '../src/osm-scene.js';
import { projector } from '../src/geo-local.js';

const centre = { lat: 48.86, lon: 2.31 };
const { toGeo } = projector(centre);
const way = (id, [x, z, w, d], levels) => ({ type: 'way', id, tags: { building: 'apartments', 'building:levels': String(levels) },
  geometry: [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]].map(([px, pz]) => toGeo({ x: px, z: pz })).map(p => ({ lat: p.lat, lon: p.lon })) });
const road = { type: 'way', id: 9, tags: { highway: 'residential' }, geometry: [toGeo({ x: -60, z: 16 }), toGeo({ x: 60, z: 16 })].map(p => ({ lat: p.lat, lon: p.lon })) };
const place = (...ways) => translateOsm({ elements: [road, ...ways] }, { centre, halfSize: 75 });
// The windows of a building on its wall at x = `x` (place's metres), by level (0 the ground floor).
const windowsAt = (entry, x) => {
  const b = entry.building, levels = b.niveaux.slice().sort((p, q) => p.elevation - q.elevation);
  const counts = levels.map(() => 0);
  for (const o of b.ouvertures.filter(q => q.type === 'fenetre')) {
    const w = b.murs.find(m => m.id === o.murId);
    if (Math.abs(entry.x + w.a.x - x) < 0.3 && Math.abs(entry.x + w.b.x - x) < 0.3) counts[levels.findIndex(n => n.id === w.niveauId)]++;
  }
  return counts;
};
const of = (t, id) => t.buildings.find(e => e.osmId === id);

test('⚠️ two blocks side by side: no window in the wall they share, on either side; the other walls keep theirs', () => {
  // A of 20 × 10 m and four levels, B against its east wall (x = 0), as high.
  const t = place(way(1, [-20, 0, 20, 10], 4), way(2, [0, 0, 20, 10], 4));
  assert.deepEqual(windowsAt(of(t, 1), 0), [0, 0, 0, 0]);
  assert.deepEqual(windowsAt(of(t, 2), 0), [0, 0, 0, 0]);
  // Real values: 3 windows a level on a wall of 10 m.
  assert.deepEqual(windowsAt(of(t, 1), -20), [3, 3, 3, 3], 'the west wall of A, in the open');
  assert.deepEqual(windowsAt(of(t, 2), 20), [3, 3, 3, 3], 'the east wall of B, in the open');
  assert.equal(t.partyWindows, 24);
});

test('a lower neighbour: the wall is blind as high as it goes, and has its windows above', () => {
  const t = place(way(1, [-20, 0, 20, 10], 4), way(2, [0, 0, 20, 10], 2));
  assert.deepEqual(windowsAt(of(t, 1), 0), [0, 0, 3, 3]);
  assert.deepEqual(windowsAt(of(t, 2), 0), [0, 0]);
});

test('a building alone, or two a street apart, lose none', () => {
  const alone = place(way(1, [-20, 0, 20, 10], 4));
  assert.equal(alone.partyWindows, 0);
  assert.deepEqual(windowsAt(of(alone, 1), 0), [3, 3, 3, 3]);
  const apart = place(way(1, [-20, 0, 20, 10], 4), way(2, [4, 0, 20, 10], 4));
  assert.equal(apart.partyWindows, 0, '4 m between them');
});

test('closePartyWindows: doors stay, and nothing is taken twice', () => {
  const t = place(way(1, [-20, 0, 20, 10], 4), way(2, [0, 0, 20, 10], 4));
  const doors = t.buildings.map(e => e.building.ouvertures.filter(o => o.type === 'porte').length);
  assert.ok(doors.every(n => n >= 1), `${doors}`);
  assert.equal(closePartyWindows(t.buildings), 0, 'already closed');
});

test('how close is « against »: 30 cm between two outlines is a party wall, a passage of 80 cm is not', () => {
  const close = place(way(1, [-20, 0, 20, 10], 2), way(2, [0.3, 0, 20, 10], 2));
  assert.deepEqual(windowsAt(of(close, 1), 0), [0, 0]);
  const passage = place(way(1, [-20, 0, 20, 10], 2), way(2, [0.8, 0, 20, 10], 2));
  assert.deepEqual(windowsAt(of(passage, 1), 0), [3, 3]);
});

test('a door in a party wall stays', () => {
  const t = place(way(1, [-20, 0, 20, 10], 2), way(2, [0, 0, 20, 10], 2));
  const e = of(t, 1), b = e.building;
  const ground = b.niveaux.reduce((p, q) => (q.elevation < p.elevation ? q : p));
  const shared = b.murs.find(m => m.niveauId === ground.id && Math.abs(e.x + m.a.x) < 0.3 && Math.abs(e.x + m.b.x) < 0.3);
  b.ouvertures.push({ id: 'door-x', murId: shared.id, type: 'porte', le: 0.5, largeur: 0.9, hauteur: 2.1, y: 0 });
  b.ouvertures.push({ id: 'window-x', murId: shared.id, type: 'fenetre', le: 0.2, largeur: 1, hauteur: 1.3, y: 0.9 });
  assert.equal(closePartyWindows(t.buildings), 1);
  assert.deepEqual(b.ouvertures.filter(o => o.murId === shared.id).map(o => o.id), ['door-x']);
});
