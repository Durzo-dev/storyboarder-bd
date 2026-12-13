// Covers the halls of an imported place (a church, a cathedral, a chapel…: facade-style.js HALL_TYPES):
// levelsOf cuts their height in as few levels as a level may be high instead of floors of rooms, and their
// windows are tall and far apart. A hall whose levels OSM counts, and any other building, are unchanged.
// Excludes: the look of the result (screenshots of a replayed place) and a monument's model (monuments.js).

import './helpers/dom-stub.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { translateOsm, levelsOf, LEVEL_MAX } from '../src/osm-scene.js';
import { HALL_TYPES, HALL_SPACING, hallWindow } from '../src/facade-style.js';
import { projector } from '../src/geo-local.js';

const lidar = (eaves) => ({ lidar: { eaves } });

test('⚠️ a cathedral of 35 m with no count of levels: four tall levels, not thirteen floors (seen: Lille)', () => {
  const { count, height } = levelsOf({ building: 'cathedral' }, undefined, lidar(35));
  assert.equal(count, 4);
  assert.ok(height > 8 && height <= LEVEL_MAX, `${height} m a level`);
  // The same height on a block of flats: its floors, as before.
  assert.equal(levelsOf({ building: 'apartments' }, undefined, lidar(35)).count, 13);
});

test('a hall as high as a level may be, or lower, is ONE level; just above, two', () => {
  assert.equal(levelsOf({ building: 'church' }, undefined, lidar(10)).count, 1);
  assert.equal(levelsOf({ building: 'chapel' }, undefined, lidar(6)).count, 1);
  assert.equal(levelsOf({ building: 'church' }, undefined, lidar(10.5)).count, 2);
});

test('every source of height: the LiDAR, the survey\'s eaves, OSM\'s height', () => {
  assert.equal(levelsOf({ building: 'church' }, undefined, { eaves: 18 }).count, 2);
  assert.deepEqual(levelsOf({ building: 'church', height: '12' }), { count: 2, height: 6 });
  // The survey's own count of levels (the BDNB) does not make floors of a nave.
  assert.equal(levelsOf({ building: 'church' }, undefined, { lidar: { eaves: 18 }, levels: 6 }).count, 2);
});

test('a hall whose levels OSM counts keeps them; a hall with no height keeps its type\'s default', () => {
  assert.equal(levelsOf({ building: 'church', 'building:levels': '3' }, undefined, lidar(18)).count, 3);
  assert.equal(levelsOf({ building: 'church' }).count, 3);
});

test('the types that are halls, and what is not', () => {
  for (const type of ['cathedral', 'church', 'chapel', 'basilica', 'temple', 'mosque', 'synagogue']) assert.ok(HALL_TYPES.includes(type), type);
  for (const type of ['house', 'apartments', 'yes', 'school', 'castle', 'tower']) assert.ok(!HALL_TYPES.includes(type), type);
});

test('a hall\'s window: tall, narrow, set high; never lower than a plain one', () => {
  assert.deepEqual(hallWindow(10), { largeur: 1.4, hauteur: 5.5, y: 2.5 });
  assert.deepEqual(hallWindow(2), { largeur: 1.4, hauteur: 1.3, y: 0.9 });
});

test('⚠️ at the import (« Realistic »): a church of 9 m has one level of tall windows far apart; the house beside it its own', () => {
  const centre = { lat: 48.86, lon: 2.31 }, { toGeo } = projector(centre);
  const way = (id, [x, z, w, d], tags) => ({ type: 'way', id, tags, geometry: [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]].map(([px, pz]) => toGeo({ x: px, z: pz })).map(p => ({ lat: p.lat, lon: p.lon })) });
  const road = { type: 'way', id: 9, tags: { highway: 'residential' }, geometry: [toGeo({ x: -60, z: 30 }), toGeo({ x: 60, z: 30 })].map(p => ({ lat: p.lat, lon: p.lon })) };
  const t = translateOsm({ elements: [road, way(1, [-30, 0, 30, 12], { building: 'church', height: '9' }), way(2, [10, 0, 30, 12], { building: 'house', height: '9' })] }, { centre, halfSize: 75, detail: 'realistic' });
  const [church, house] = [1, 2].map(id => t.buildings.find(e => e.osmId === id).building);
  assert.equal(church.niveaux.length, 1);
  assert.equal(house.niveaux.length, 3);
  const windows = (b) => b.ouvertures.filter(o => o.type === 'fenetre');
  assert.ok(windows(church).length >= 4);
  assert.ok(windows(church).every(o => o.largeur === 1.4 && o.hauteur > 4 && o.y > 2), JSON.stringify(windows(church)[0]));
  // A wall of 30 m: 5 windows 5 m apart on the church, 11 on a level of the house.
  const long = (b) => { const w = b.murs.filter(m => m.niveauId === b.niveaux[0].id).sort((p, q) => Math.hypot(q.b.x - q.a.x, q.b.z - q.a.z) - Math.hypot(p.b.x - p.a.x, p.b.z - p.a.z))[1]; return windows(b).filter(o => o.murId === w.id).length; };
  assert.ok(long(church) <= Math.floor(29.2 / HALL_SPACING) && long(church) >= 4, `${long(church)} on the church's long wall`);
  assert.ok(long(house) >= 9, `${long(house)} on the house's`);
});
