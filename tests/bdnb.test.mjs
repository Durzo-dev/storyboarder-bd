// Covers the BDNB read at the import of a real place in France (#482g): src/bdnb.js (Lambert-93 both ways and
// the zone's box; the land registry's words as material digits; the rows read; a record attached to the
// building whose centre it holds; a survey completed by its record), what the import makes of it
// (src/osm-scene.js: the levels counted where OSM is silent, within what the measured height allows; the year
// kept; the credit; src/building-survey.js: a brick wall shows its bricks), the pages asked
// (electron/bibliotheque/pages.js: read until a short page, a failure or the cap; real-place.js: the request).
// Fixtures: fictitious rows, and the REAL answers recorded for Eguisheim (tests/fixtures/places/eguisheim,
// © CSTB, BDNB and © IGN, Licence Ouverte 2.0) to check the projection against the IGN's own footprints.
// Excludes: the request itself (the driven application replays it: tests/app/place.test.mjs).

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { sourceSansCommentaires } from './helpers/source.mjs';
import { BDNB_ATTRIBUTION, lambert93, fromLambert93, bdnbBox, wallDigits, roofDigits, readBdnb, matchBdnb, completedSurvey } from '../src/bdnb.js';
import { readBdTopo, wallFinishOf, roofFinishOf, BRICK_TINT } from '../src/building-survey.js';
import { translateOsm, levelsOf, LEVEL_MIN } from '../src/osm-scene.js';
import { sceneContentOf } from '../src/real-place-import.js';
import { projector } from '../src/geo-local.js';
import { PLACES } from './fixtures/places/places.mjs';

const require = createRequire(import.meta.url);
const { readPages } = require('../electron/bibliotheque/pages.js');
const source = (f) => sourceSansCommentaires(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const near = (a, b, e) => Math.abs(a - b) < e;

const centre = { lat: 48.0426, lon: 7.3058 };
const { toGeo } = projector(centre);
/** A fictitious row: a rectangle in local metres (x east, z south) around `centre`, as the API gives it. */
function row(id, [x, z, w, d], facts = {}){
  const ring = [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]].map(([px, pz]) => { const p = lambert93(toGeo({ x: px, z: pz })); return [p.x, p.y]; });
  return { batiment_groupe_id: id, annee_construction: null, nb_niveau: null, mat_mur_txt: null, mat_toit_txt: null,
    geom_groupe: { type: 'MultiPolygon', crs: { type: 'name', properties: { name: 'EPSG:2154' } }, coordinates: [[ring]] }, ...facts };
}
const rect = (x, z, w, d) => [{ x, z }, { x: x + w, z }, { x: x + w, z: z + d }, { x, z: z + d }];
/** A fictitious OSM building (a way with its geometry) on a rectangle in local metres. */
function way(id, [x, z, w, d], tags = {}){
  const ring = [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]].map(([px, pz]) => toGeo({ x: px, z: pz }));
  return { type: 'way', id, tags: { building: 'yes', ...tags }, geometry: ring.map(p => ({ lat: p.lat, lon: p.lon })) };
}

describe('Lambert-93', () => {
  test('its origin (46.5° N, 3° E) is 700 000, 6 600 000; east and north grow with the degrees', () => {
    const o = lambert93({ lat: 46.5, lon: 3 });
    assert.ok(near(o.x, 700000, 1e-6) && near(o.y, 6600000, 1e-6), JSON.stringify(o));
    assert.ok(lambert93({ lat: 46.5, lon: 4 }).x > o.x + 70000);
    assert.ok(lambert93({ lat: 47.5, lon: 3 }).y > o.y + 110000);
  });
  test('there and back to under a millimetre, across France', () => {
    for (const p of [{ lat: 48.0426, lon: 7.3058 }, { lat: 43.6084, lon: 3.8795 }, { lat: 48.39, lon: -4.49 }, { lat: 51.03, lon: 2.37 }, { lat: 42.7, lon: 9.45 }]) {
      const back = fromLambert93(lambert93(p));
      assert.ok(near(back.lat, p.lat, 1e-9) && near(back.lon, p.lon, 1e-9), JSON.stringify(back));
    }
  });
  test('⚠️ on REAL answers: the BDNB\'s outlines of Eguisheim fall on the IGN\'s footprints of the same buildings', () => {
    const dir = new URL('./fixtures/places/eguisheim/', import.meta.url);
    const index = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));
    const answer = (e) => JSON.parse(gunzipSync(readFileSync(new URL(e.file, dir))).toString('utf8'));
    const entries = Object.values(index);
    const rows = entries.filter(e => e.url.startsWith('https://api.bdnb.io/') && e.kind === 'json').flatMap(answer);
    const place = { lat: PLACES.eguisheim.lat, lon: PLACES.eguisheim.lon };
    const records = readBdnb(rows, place);
    const survey = readBdTopo(answer(entries.find(e => e.url.includes('TYPENAMES=BDTOPO_V3:batiment'))), place);
    assert.ok(rows.length >= 60 && records.length >= 60, `${rows.length} rows, ${records.length} records`);
    assert.equal(new Set(rows.map(r => r.batiment_groupe_id)).size, rows.length, 'no row twice: the pages are ordered');
    // A surveyed building of 30 m² or more near the centre: the record that holds its centre.
    const large = survey.filter(s => s.area >= 30 && Math.hypot(s.centre.x, s.centre.z) < 60);
    const matched = large.filter(s => matchBdnb(s.footprint, records));
    assert.ok(large.length >= 30, `${large.length} surveyed buildings`);
    assert.ok(matched.length / large.length > 0.85, `${matched.length} of ${large.length} surveyed buildings have their record`);
    assert.ok(records.filter(r => r.year !== null).length / records.length > 0.8, 'a year, nearly always');
    assert.ok(records.some(r => r.year < 1800) && records.some(r => r.walls.includes(6)), 'an old town of half-timbered houses');
  });
  test('the box of a zone: whole metres, holding its four corners', () => {
    const bbox = { south: 48.042, west: 7.305, north: 48.0432, east: 7.3066 };
    const box = bdnbBox(bbox);
    assert.ok(Object.values(box).every(Number.isInteger));
    for (const [lat, lon] of [[bbox.south, bbox.west], [bbox.south, bbox.east], [bbox.north, bbox.west], [bbox.north, bbox.east]]) {
      const p = lambert93({ lat, lon });
      assert.ok(p.x >= box.xmin && p.x <= box.xmax && p.y >= box.ymin && p.y <= box.ymax);
    }
    // The grid is turned 3° at Eguisheim: the box is a little larger than the zone, by a few metres only.
    assert.ok(box.xmax - box.xmin > 119 && box.xmax - box.xmin < 135, `${box.xmax - box.xmin}`);
    assert.ok(box.ymax - box.ymin > 133 && box.ymax - box.ymin < 150, `${box.ymax - box.ymin}`);
  });
});

describe('the land registry\'s words', () => {
  test('walls: each word a digit, in their order; unknown words left out', () => {
    assert.deepEqual(wallDigits('PIERRE'), [1]);
    assert.deepEqual(wallDigits('BOIS - BRIQUES'), [6, 4]);
    assert.deepEqual(wallDigits('MEULIERE - PIERRE'), [2, 1]);
    assert.deepEqual(wallDigits('BETON'), [3]);
    assert.deepEqual(wallDigits('AGGLOMERE - BETON'), [5, 3]);
    assert.deepEqual(wallDigits('briques'), [4]);
    assert.deepEqual(wallDigits('INDETERMINE'), []);
    assert.deepEqual(wallDigits('AUTRES'), []);
    assert.deepEqual(wallDigits(null), []);
    assert.deepEqual(wallDigits('PIERRE - PIERRE'), [1]);
  });
  test('roof: tiles, slate, zinc or aluminium, concrete', () => {
    assert.deepEqual(roofDigits('TUILES'), [1]);
    assert.deepEqual(roofDigits('ARDOISES - ZINC ALUMINIUM'), [2, 3]);
    assert.deepEqual(roofDigits('ZINC ALUMINIUM'), [3]);
    assert.deepEqual(roofDigits('BETON'), [4]);
    assert.deepEqual(roofDigits('INDETERMINE'), []);
    assert.deepEqual(roofDigits(undefined), []);
  });
});

describe('the rows read', () => {
  test('a record: its outline in local metres (to the centimetre), its year, levels and materials', () => {
    const [r] = readBdnb([row('bg-1', [10, -20, 8, 6], { annee_construction: 1756, nb_niveau: 2, mat_mur_txt: 'BOIS - PIERRE', mat_toit_txt: 'TUILES' })], centre);
    assert.equal(r.id, 'bg-1');
    assert.equal(r.outlines.length, 1);
    assert.equal(r.outlines[0].length, 4, 'the closing point dropped');
    rect(10, -20, 8, 6).forEach((p, i) => assert.ok(near(r.outlines[0][i].x, p.x, 0.01) && near(r.outlines[0][i].z, p.z, 0.01), JSON.stringify(r.outlines[0][i])));
    assert.deepEqual([r.year, r.levels, r.walls, r.roof, r.south], [1756, 2, [6, 1], [1], false]);
    assert.equal(readBdnb([row('s', [0, 0, 5, 5], { annee_construction: 1900 })], { lat: 43.6, lon: 3.88 })[0].south, true, 'Montpellier is in the south');
  });
  test('each polygon of a group is an outline; a Polygon is read too', () => {
    const a = row('a', [0, 0, 5, 5], { annee_construction: 1900 }), b = row('b', [20, 0, 5, 5]);
    a.geom_groupe.coordinates.push(b.geom_groupe.coordinates[0]);
    assert.equal(readBdnb([a], centre)[0].outlines.length, 2);
    const single = row('p', [0, 0, 5, 5], { nb_niveau: 3 });
    single.geom_groupe = { type: 'Polygon', coordinates: single.geom_groupe.coordinates[0] };
    assert.equal(readBdnb([single], centre)[0].outlines.length, 1);
  });
  test('left out: a row that says nothing, one without an outline, a sliver; a year or a count out of bounds is unknown', () => {
    assert.deepEqual(readBdnb([row('nothing', [0, 0, 5, 5], { mat_mur_txt: 'INDETERMINE' })], centre), []);
    assert.deepEqual(readBdnb([{ batiment_groupe_id: 'x', annee_construction: 1900, geom_groupe: null }], centre), []);
    assert.deepEqual(readBdnb([row('sliver', [0, 0, 0.5, 0.5], { annee_construction: 1900 })], centre), []);
    assert.deepEqual(readBdnb(null, centre), []);
    assert.deepEqual(readBdnb({ message: 'error' }, centre), []);
    const [r] = readBdnb([row('odd', [0, 0, 5, 5], { annee_construction: 9999, nb_niveau: 0, mat_mur_txt: 'PIERRE' })], centre);
    assert.deepEqual([r.year, r.levels], [null, null]);
    assert.equal(readBdnb([row('half', [0, 0, 5, 5], { annee_construction: 1900.5, nb_niveau: 2 })], centre)[0].year, null);
    assert.deepEqual([1000, 2100, 999, 2101].map(y => readBdnb([row('y', [0, 0, 5, 5], { annee_construction: y, nb_niveau: 1 })], centre)[0].year), [1000, 2100, null, null]);
    assert.deepEqual([1, 60, 61].map(n => readBdnb([row('n', [0, 0, 5, 5], { annee_construction: 1900, nb_niveau: n })], centre)[0].levels), [1, 60, null]);
  });
});

describe('a record attached to a building', () => {
  const records = readBdnb([row('plot', [0, 0, 30, 20], { annee_construction: 1850 }), row('house', [2, 2, 8, 8], { annee_construction: 1920 }),
    row('far', [100, 100, 10, 10], { annee_construction: 2000 })], centre);
  test('the one whose outline holds the building\'s centre; several buildings may share one', () => {
    assert.equal(matchBdnb(rect(15, 5, 10, 10), records).id, 'plot');
    assert.equal(matchBdnb(rect(18, 12, 4, 4), records).id, 'plot', 'a barn on the same plot');
    assert.equal(matchBdnb(rect(101, 101, 6, 6), records).id, 'far');
  });
  test('of two outlines that hold it, the smallest; none: null', () => {
    assert.equal(matchBdnb(rect(3, 3, 6, 6), records).id, 'house');
    assert.equal(matchBdnb(rect(3, 3, 6, 6), records.slice().reverse()).id, 'house', 'whatever their order');
    assert.equal(matchBdnb(rect(50, 50, 6, 6), records), null);
    assert.equal(matchBdnb(rect(3, 3, 6, 6), []), null);
    assert.equal(matchBdnb(rect(3, 3, 6, 6), null), null);
    assert.equal(matchBdnb([{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 }], records), null, 'a flat footprint has no centre');
  });
  test('the centre of MASS, not the middle of the box (an L whose box\'s middle is outside it)', () => {
    const L = [{ x: 40, z: 0 }, { x: 60, z: 0 }, { x: 60, z: 4 }, { x: 44, z: 4 }, { x: 44, z: 20 }, { x: 40, z: 20 }];
    const corner = readBdnb([row('corner', [40, 0, 8, 8], { annee_construction: 1700 }), row('middle', [48.5, 8.5, 3, 3], { annee_construction: 1990 })], centre);
    assert.equal(matchBdnb(L, corner).id, 'corner');
  });
});

describe('a survey completed by its record', () => {
  const record = { id: 'r', outlines: [], year: 1756, levels: 3, walls: [6, 1], roof: [2], south: true };
  test('the survey\'s materials kept, the record\'s where it is silent; year and levels added', () => {
    assert.deepEqual(completedSurvey({ id: 's', eaves: 6, walls: [3], roof: [], south: false }, record),
      { id: 's', eaves: 6, walls: [3], roof: [2], south: false, year: 1756, levels: 3 });
    assert.deepEqual(completedSurvey({ id: 's', walls: [], roof: [1] }, record).walls, [6, 1]);
  });
  test('no survey: the record alone; no record: the survey itself; unknown year and levels not added', () => {
    assert.deepEqual(completedSurvey(null, record), { walls: [6, 1], roof: [2], south: true, year: 1756, levels: 3 });
    const s = { id: 's', walls: [1], roof: [] };
    assert.equal(completedSurvey(s, null), s);
    assert.equal(completedSurvey(null, null), null);
    const bare = completedSurvey(null, { ...record, year: null, levels: null });
    assert.ok(!('year' in bare) && !('levels' in bare));
  });
  test('the finishes read it as a survey: stone, wood, bricks show their texture; a mixed wall its render', () => {
    assert.equal(wallFinishOf({}, completedSurvey(null, { ...record, walls: [1] })).texture, 'int:facade:pierre');
    assert.equal(wallFinishOf({}, completedSurvey(null, { ...record, walls: [6] })).texture, 'int:trace:cloture');
    assert.deepEqual(wallFinishOf({}, completedSurvey(null, { ...record, walls: [4] })), { texture: 'int:trace:muret', couleur: BRICK_TINT });
    assert.equal(wallFinishOf({}, completedSurvey(null, { ...record, walls: [4, 3] })).texture, 'int:facade:enduit');
    assert.equal(wallFinishOf({ 'building:colour': 'white' }, completedSurvey(null, { ...record, walls: [4] })).texture, 'int:facade:enduit', 'OSM\'s colour first');
    assert.equal(wallFinishOf({}, completedSurvey(null, record)), null, 'half-timbered: the plain render');
    assert.equal(roofFinishOf({}, completedSurvey(null, record)).texture, 'int:toit:ardoise');
    assert.equal(roofFinishOf({}, completedSurvey(null, { ...record, roof: [1] })).texture, 'int:toit:tuiles-canal', 'tiles in the south');
  });
});

describe('the levels counted by the BDNB', () => {
  test('where OSM counts none: the record\'s count, the height shared out', () => {
    assert.deepEqual(levelsOf({ building: 'house' }, undefined, { eaves: 9, levels: 3 }), { count: 3, height: 3 });
    assert.equal(levelsOf({ building: 'house' }, undefined, { eaves: 9 }).count, 3);
    assert.deepEqual(levelsOf({ building: 'house' }, undefined, { eaves: 9, levels: 2 }), { count: 2, height: 4.5 });
  });
  test('OSM\'s count first', () => {
    assert.equal(levelsOf({ building: 'house', 'building:levels': '4' }, undefined, { eaves: 9, levels: 2 }).count, 4);
    assert.equal(levelsOf({ building: 'house', 'building:levels': '4' }, undefined, { lidar: { eaves: 9 }, levels: 2 }).count, 4);
  });
  test('⚠️ never more levels than the measured height allows (2.2 m each at least: the BDNB may count an attic)', () => {
    assert.equal(LEVEL_MIN, 2.2);
    assert.equal(levelsOf({ building: 'house' }, undefined, { eaves: 5, levels: 4 }).count, 2);
    assert.equal(levelsOf({ building: 'house' }, undefined, { eaves: 6.6, levels: 3 }).count, 3);
    assert.equal(levelsOf({ building: 'house' }, undefined, { eaves: 6.5, levels: 3 }).count, 2);
    assert.equal(levelsOf({ building: 'house' }, undefined, { eaves: 1.5, levels: 2 }).count, 1, 'one level at least');
  });
  test('the heights stay the LiDAR\'s: its eaves shared out among the record\'s levels', () => {
    const l = levelsOf({ building: 'house' }, undefined, { eaves: 20, lidar: { eaves: 9 }, levels: 3 });
    assert.equal(l.count, 3);
    assert.ok(near(l.height, 9 / 3 - 0.2, 1e-9));
    assert.equal(levelsOf({ building: 'house' }, undefined, { lidar: { eaves: 5 }, levels: 4 }).count, 2);
  });
  test('no measured height at all: the record\'s count before the type\'s default', () => {
    assert.equal(levelsOf({ building: 'house' }, undefined, { levels: 5 }).count, 5);
    assert.equal(levelsOf({ building: 'house', height: '6' }, undefined, { levels: 5 }).count, 2, 'OSM\'s height first');
  });
});

describe('at the import', () => {
  const osm = { elements: [way(1, [0, 0, 10, 8]), way(2, [30, 0, 10, 8]), way(3, [-40, -40, 6, 6], { 'building:levels': '1' })] };
  const rows = [row('old', [-1, -1, 12, 10], { annee_construction: 1640, nb_niveau: 3, mat_mur_txt: 'BRIQUES', mat_toit_txt: 'ARDOISES' }),
    row('levels', [-41, -41, 8, 8], { nb_niveau: 4, mat_mur_txt: 'PIERRE' })];
  const records = readBdnb(rows, centre);
  const plain = translateOsm(osm, { centre, halfSize: 75 });
  const with_ = translateOsm(osm, { centre, halfSize: 75, records });
  const of = (t, id) => t.buildings.find(b => b.osmId === id);
  test('the building takes its record: the year kept, the levels, the bricks, the slate', () => {
    assert.equal(plain.buildings.length, 3);
    assert.equal(of(with_, 1).year, 1640);
    assert.equal(of(with_, 1).building.niveaux.filter(n => n.elevation >= 0).length, 3);
    assert.deepEqual(of(with_, 1).building.facade, { texture: 'int:trace:muret', couleur: BRICK_TINT });
    assert.equal(of(with_, 1).roofKnown, true);
    assert.equal(of(plain, 1).year, undefined);
    assert.notDeepEqual(of(plain, 1).building.facade, of(with_, 1).building.facade);
  });
  test('a building without a record is as before; a record without a year gives none; OSM\'s levels stay', () => {
    assert.deepEqual(of(with_, 2).building, of(plain, 2).building);
    assert.equal(of(with_, 2).year, undefined);
    assert.equal(of(with_, 3).year, undefined);
    assert.equal(of(with_, 3).building.niveaux.filter(n => n.elevation >= 0).length, 1);
    assert.equal(of(with_, 3).building.facade.texture, 'int:facade:pierre');
  });
  test('the credit, only when a record was used, and into the Scene\'s credits', () => {
    assert.equal(BDNB_ATTRIBUTION, '© CSTB, BDNB');
    assert.equal(with_.recordAttribution, BDNB_ATTRIBUTION);
    assert.equal(plain.recordAttribution, undefined);
    assert.equal(translateOsm(osm, { centre, halfSize: 75, records: readBdnb([row('far', [300, 300, 9, 9], { annee_construction: 1900 })], centre) }).recordAttribution, undefined);
    assert.ok(sceneContentOf(with_, { panelId: 'P', newId: () => 'x' }).credits.includes(BDNB_ATTRIBUTION));
    assert.ok(!sceneContentOf(plain, { panelId: 'P', newId: () => 'x' }).credits.includes(BDNB_ATTRIBUTION));
  });
  test('the « Simple » level reads no record', () => {
    const simple = translateOsm(osm, { centre, halfSize: 75, records, detail: 'simple' });
    assert.equal(simple.recordAttribution, undefined);
    assert.equal(of(simple, 1).year, undefined);
  });
  test('a surveyed building OSM lacks takes its record too', () => {
    const ring = [[60, 20], [70, 20], [70, 28], [60, 28], [60, 20]].map(([x, z]) => { const p = toGeo({ x, z }); return [p.lon, p.lat]; });
    const survey = readBdTopo({ features: [{ id: 'bd1', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { hauteur: 6 } }] }, centre);
    const t = translateOsm(osm, { centre, halfSize: 75, survey, records: readBdnb([row('lone', [59, 19, 12, 10], { annee_construction: 1890, mat_mur_txt: 'PIERRE' })], centre) });
    const added = t.buildings.find(b => b.surveyId === 'bd1');
    assert.equal(added.year, 1890);
    assert.equal(added.building.facade.texture, 'int:facade:pierre');
    assert.equal(t.recordAttribution, BDNB_ATTRIBUTION);
  });
  test('asked with the BD TOPO, France only, never at « Simple »; an answer that failed changes nothing', () => {
    const ui = source('src/real-place-ui.js');
    assert.match(ui, /if \(country === 'fr' && niveau !== 'simple' && api\.realPlaceBdTopo\) \{\s*const asked = api\.realPlaceBdnb \? api\.realPlaceBdnb\(bdnbBox\(bbox\)\)\.catch\(\(\) => null\) : null;/);
    assert.match(ui, /if \(r && Array\.isArray\(r\.rows\)\) records = readBdnb\(r\.rows, centre\);/);
    assert.match(ui, /translateOsm\(extrait\.json, \{[^}]*\brecords\b/);
    assert.match(source('electron/preload.js'), /realPlaceBdnb: \(box\) => ipcRenderer\.invoke\('realplace:bdnb', box\)/);
    assert.match(source('electron/main.js'), /ipcMain\.handle\('realplace:bdnb', async \(event, box\) => realPlace\.bdnb\(box\)\)/);
  });
});

describe('the pages asked', () => {
  const pagesOf = (total, size = 10) => (page) => Promise.resolve({ json: Array.from({ length: Math.max(0, Math.min(size, total - page * size)) }, (_, i) => page * size + i) });
  test('read until a page comes short: every row once, in order', async () => {
    const asked = [];
    const r = await readPages((p) => { asked.push(p); return pagesOf(25)(p); }, { size: 10, atOnce: 1, max: 60 });
    assert.deepEqual(r.rows, Array.from({ length: 25 }, (_, i) => i));
    assert.deepEqual([r.pages, r.complete, r.failure], [3, true, null]);
    assert.deepEqual(asked, [0, 1, 2]);
  });
  test('several at once: asked together, kept in order; the pages beyond the last one are not counted', async () => {
    const asked = [];
    const r = await readPages((p) => { asked.push(p); return pagesOf(25)(p); }, { size: 10, atOnce: 8, max: 60 });
    assert.deepEqual(asked, [0, 1, 2, 3, 4, 5, 6, 7]);
    assert.equal(r.rows.length, 25);
    assert.deepEqual([r.pages, r.complete], [3, true]);
  });
  test('a full last page: one more (empty) page ends it', async () => {
    const r = await readPages(pagesOf(20), { size: 10, atOnce: 1, max: 60 });
    assert.deepEqual([r.rows.length, r.pages, r.complete], [20, 3, true]);
    const none = await readPages(pagesOf(0), { size: 10, atOnce: 4, max: 60 });
    assert.deepEqual([none.rows.length, none.pages, none.complete], [0, 1, true]);
  });
  test('⚠️ the cap: never more pages asked than `max`; what was read is kept, not complete', async () => {
    const asked = [];
    const r = await readPages((p) => { asked.push(p); return pagesOf(10000)(p); }, { size: 10, atOnce: 8, max: 20 });
    assert.equal(asked.length, 20);
    assert.equal(Math.max(...asked), 19);
    assert.deepEqual([r.rows.length, r.pages, r.complete, r.failure], [200, 20, false, null]);
  });
  test('a page that fails stops the reading: the pages before it kept, its error told', async () => {
    const r = await readPages((p) => (p === 2 ? Promise.resolve({ error: 'quota', status: 429 }) : pagesOf(1000)(p)), { size: 10, atOnce: 4, max: 60 });
    assert.deepEqual([r.rows.length, r.pages, r.complete, r.failure], [20, 2, false, 'quota']);
    const odd = await readPages(() => Promise.resolve({ json: { message: 'no' } }), { size: 10, atOnce: 2, max: 60 });
    assert.deepEqual([odd.rows.length, odd.complete, odd.failure], [0, false, 'response']);
  });
  test('the request: 10 a page, 8 at once, 60 pages at most, only the fields read, only the groups that say something', () => {
    const s = source('electron/bibliotheque/real-place.js');
    assert.match(s, /BDNB_PAGE = 10, BDNB_AT_ONCE = 8, BDNB_PAGES_MAX = 60/);
    assert.match(s, /readPages\(page => request\(bdnbUrl\(box, page\)\), \{ size: BDNB_PAGE, atOnce: BDNB_AT_ONCE, max: BDNB_PAGES_MAX \}\)/);
    assert.match(s, /BDNB_FIELDS = \['batiment_groupe_id', 'annee_construction', 'nb_niveau', 'mat_mur_txt', 'mat_toit_txt', 'geom_groupe'\]/);
    assert.match(s, /&or=\(annee_construction\.not\.is\.null,mat_mur_txt\.not\.is\.null\)&order=batiment_groupe_id&limit=\$\{BDNB_PAGE\}&offset=\$\{page \* BDNB_PAGE\}/);
    assert.match(s, /if \(!rows\.length && failure\) return \{ error: failure \};/);
    assert.match(s, /if \(complete\) records\.set\(key, out\);/);
  });
});
