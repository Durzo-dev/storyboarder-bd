// Covers the facades BY ERA of a real place at the « Realistic » level (#477b): src/facade-style.js (the six
// periods and their bounds; what each shows: window, spacing, shutters, surround, balconies by count of levels;
// only a dwelling of a known year follows them, the region keeping the colours; where a balcony hangs) and what
// the import makes of it (src/osm-scene.js: the era's windows on every wall, cut under a low ceiling; balconies
// on the street side only, never on the ground floor, the window behind going down to the floor; a building
// without a known year as before).
// Fixtures: fictitious buildings and records. Excludes: how a facade looks (screenshots), the timber framing
// (#471, not plugged in), the rules by region.

import './helpers/dom-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { ERAS, ERA_RULES, eraOf, balconyAt, facadeStyleOf, ruleRegionOf, PLAIN_WINDOW, PLAIN_SPACING } from '../src/facade-style.js';
import { translateOsm, WINDOW_HEAD } from '../src/osm-scene.js';
import { readBdnb, lambert93 } from '../src/bdnb.js';
import { balconiesOf, RAILING_COLOURS } from '../src/balconies.js';
import { projector } from '../src/geo-local.js';

describe('the six periods', () => {
  test('their bounds: before 1700, 1700-1849, 1850-1914, 1915-1945, 1946-1975, after 1975', () => {
    assert.deepEqual([...ERAS], ['before-1700', '1700-1849', '1850-1914', '1915-1945', '1946-1975', 'after-1975']);
    assert.deepEqual([1640, 1699, 1700, 1849, 1850, 1914, 1915, 1945, 1946, 1975, 1976, 2024].map(eraOf),
      ['before-1700', 'before-1700', '1700-1849', '1700-1849', '1850-1914', '1850-1914', '1915-1945', '1915-1945', '1946-1975', '1946-1975', 'after-1975', 'after-1975']);
  });
  test('no usable year: no era', () => {
    assert.deepEqual([null, undefined, NaN, 0, 999, 2101, '1900'].map(eraOf), [null, null, null, null, null, null, null]);
    assert.equal(eraOf(1000), 'before-1700');
    assert.equal(eraOf(2100), 'after-1975');
  });
  test('every period has its rules: a window that fits a level, a spacing wider than it, balconies well formed', () => {
    assert.deepEqual(Object.keys(ERA_RULES), [...ERAS]);
    for (const era of ERAS) {
      const r = ERA_RULES[era];
      assert.ok(r.window.largeur >= 0.6 && r.window.largeur <= 2 && r.window.hauteur >= 0.8 && r.window.y >= 0.4 && r.window.y + r.window.hauteur <= 2.6, era);
      assert.ok(r.spacing >= r.window.largeur + 1, `${era}: a pier of a metre at least between two windows`);
      if (r.shutters) assert.ok(r.spacing >= 2 * r.window.largeur + 0.4 - 1e-9, `${era}: two open leaves and 40 cm between two windows (seen: shutters touching)`);
      assert.equal(typeof r.shutters, 'boolean');
      assert.equal(typeof r.surround, 'boolean');
      for (const b of r.balconies) {
        assert.ok(['single', 'running'].includes(b.kind) && ['bars', 'wall', 'glass'].includes(b.railing) && ['noble', 'first', 'upper'].includes(b.levels), era);
        assert.ok(b.from >= 3 && b.depth >= 0.4 && b.depth <= 3, `${era}: never on a house of two levels`);
      }
    }
  });
});

describe('the facade of a dwelling, by its era', () => {
  const of = (year, levels = 2, type = 'house') => facadeStyleOf({ type, levels, lat: 48.86, lon: 2.31, seed: 7, year });
  test('⚠️ without a known year, the facade as before: plain window, shutters, surround, no balcony', () => {
    const s = of(null);
    assert.deepEqual([s.era, s.window, s.spacing, s.balcony], [null, PLAIN_WINDOW, PLAIN_SPACING, null]);
    assert.deepEqual(PLAIN_WINDOW, { largeur: 1, hauteur: 1.3, y: 0.9 });
    assert.equal(PLAIN_SPACING, 2.6);
    assert.equal(s.shutters, true);
    assert.equal(s.surround, '#e3ddd0');
    assert.deepEqual(facadeStyleOf({ type: 'house', levels: 2, lat: 48.86, lon: 2.31, seed: 7 }), s, 'no year given at all');
  });
  test('the window and its spacing are the era\'s', () => {
    assert.deepEqual(of(1650).window, { largeur: 0.8, hauteur: 1.1, y: 1 });
    assert.deepEqual([1650, 1800, 1880, 1930, 1960, 2000].map(y => of(y).spacing), [3.2, 2.4, 2.6, 3, 3.4, 3.2]);
    assert.equal(of(2000).window.largeur, 1.5);
    assert.deepEqual(of(1880).window, { largeur: 1.1, hauteur: 2, y: 0.5 });
    assert.deepEqual(of(1960).window, { largeur: 1.6, hauteur: 1.4, y: 0.9 });
    assert.equal(of(1960).era, '1946-1975');
  });
  test('shutters until 1945, none after; a tall block never, whatever its era', () => {
    assert.deepEqual([1650, 1800, 1880, 1930, 1960, 2000].map(y => of(y).shutters), [true, true, true, true, false, false]);
    assert.equal(of(1960).shutterColour, null);
    assert.match(of(1930).shutterColour, /^#[0-9a-f]{6}$/);
    assert.equal(of(1800, 6, 'apartments').shutters, false);
  });
  test('⚠️ from 1850 to 1914, leaf shutters on three levels at most (street photos: no city block has any); four otherwise', () => {
    assert.deepEqual([1650, 1800, 1880].map(y => of(y, 3, 'apartments').shutters), [true, true, true]);
    // Seen at Pézenas and Uzès: the old houses of a small town, four levels high, wear theirs.
    assert.deepEqual([1650, 1800, 1880].map(y => of(y, 4, 'apartments').shutters), [true, true, false]);
    assert.deepEqual([1650, 1800, 1880].map(y => of(y, 5, 'apartments').shutters), [false, false, false]);
    assert.equal(of(1930, 4, 'apartments').shutters, true);
    assert.equal(of(1930, 5, 'apartments').shutters, false);
    assert.equal(of(undefined, 5, 'apartments').shutters, false, 'no known era: the general rule');
  });
  test('a guard of ironwork at the windows of 1700 to 1914, as shallow as a balcony may be; none before nor after', () => {
    const guard = { kind: 'single', railing: 'bars', depth: 0.4 };
    assert.deepEqual([1650, 1800, 1880, 1930, 1960, 2000].map(y => of(y, 5, 'apartments').guard), [null, guard, guard, null, null, null]);
    assert.equal(of(undefined, 5, 'apartments').guard, null);
    assert.equal(facadeStyleOf({ type: 'church', levels: 2, year: 1880 }).guard, null);
  });
  test('⚠️ no guard on a house of one floor: from three levels on', () => {
    assert.deepEqual([1, 2, 3, 4].map(n => !!of(1800, n, 'house').guard), [false, false, true, true]);
    assert.deepEqual([2, 3].map(n => !!of(1880, n, 'house').guard), [false, true]);
  });
  test('⚠️ Alsace before 1850 (seen at Eguisheim and Obernai): a low window on a sill, and no guard however tall', () => {
    const at = (year, levels, lat, lon) => facadeStyleOf({ type: 'house', levels, lat, lon, seed: 7, year });
    const alsace = at(1800, 3, 48.04, 7.3), south = at(1800, 3, 43.46, 3.42);
    assert.deepEqual(alsace.window, { largeur: 1, hauteur: 1.25, y: 0.95 });
    assert.equal(alsace.guard, null);
    assert.deepEqual(south.window, ERA_RULES['1700-1849'].window);
    assert.ok(south.guard);
    // The other periods of Alsace are the country's: a block of 1880 at Strasbourg has its guards.
    assert.deepEqual(at(1880, 5, 48.58, 7.75).window, ERA_RULES['1850-1914'].window);
    assert.ok(at(1880, 5, 48.58, 7.75).guard);
    assert.deepEqual(at(1650, 3, 48.04, 7.3).window, ERA_RULES['before-1700'].window);
    // Its window leaves room for two open leaves, as every period's does.
    assert.ok(ERA_RULES['1700-1849'].spacing >= 2 * alsace.window.largeur + 0.4 - 1e-9);
  });
  test('⚠️ Flanders and Artois before 1915 (seen at Lille and Arras): no leaf shutters, however low the house', () => {
    const at = (year, lat, lon, levels = 2) => facadeStyleOf({ type: 'house', levels, lat, lon, seed: 7, year });
    assert.deepEqual([1650, 1800, 1880].map(y => at(y, 50.64, 3.06).shutters), [false, false, false]);
    assert.equal(at(1800, 50.64, 3.06).shutterColour, null);
    assert.equal(at(1800, 50.29, 2.78).shutters, false, 'Arras');
    // From 1915 on, as the rest of the country; its guards and its window are the period's.
    assert.equal(at(1930, 50.64, 3.06).shutters, true);
    // Without a known year (most of an old centre: seen at Arras): none either; Paris keeps its own.
    assert.equal(at(undefined, 50.64, 3.06).shutters, false);
    assert.equal(at(undefined, 48.86, 2.35).shutters, true);
    assert.deepEqual(at(undefined, 50.64, 3.06).window, PLAIN_WINDOW);
    assert.ok(at(1800, 50.64, 3.06, 3).guard);
    assert.deepEqual(at(1800, 50.64, 3.06).window, ERA_RULES['1700-1849'].window);
    // Paris, Rouen and Strasbourg keep theirs.
    assert.deepEqual([[48.86, 2.35], [49.44, 1.1], [48.58, 7.75]].map(([lat, lon]) => at(1800, lat, lon).shutters), [true, true, true]);
    assert.deepEqual([[50.64, 3.06], [50.95, 1.86], [49.9, 2.3], [50.5, 1.4], [48.04, 7.3], [43.6, 3.88]].map(([lat, lon]) => ruleRegionOf(lat, lon)), ['flanders', 'flanders', 'north', 'north', 'alsace', 'south']);
  });
  test('a surround until 1914, none after', () => {
    assert.deepEqual([1650, 1800, 1880, 1930, 1960, 2000].map(y => of(y).surround), ['#e3ddd0', '#e3ddd0', '#e3ddd0', null, null, null]);
  });
  test('the region keeps the colours: the same era in Alsace and in the South', () => {
    const alsace = facadeStyleOf({ type: 'house', levels: 2, lat: 48.04, lon: 7.3, seed: 7, year: 1880 });
    const south = facadeStyleOf({ type: 'house', levels: 2, lat: 43.6, lon: 3.88, seed: 7, year: 1880 });
    assert.equal(alsace.surround, '#b9877a');
    assert.equal(south.surround, '#e8dcc4');
    assert.notEqual(alsace.shutterColour, south.shutterColour);
    assert.deepEqual(alsace.window, south.window);
  });
  test('balconies by era and count of levels', () => {
    assert.equal(of(1650, 6, 'apartments').balcony, null);
    assert.equal(of(1800, 6, 'apartments').balcony, null);
    assert.deepEqual(of(1880, 6, 'apartments').balcony, { from: 5, kind: 'running', railing: 'bars', depth: 0.8, levels: 'noble' });
    assert.equal(of(1880, 5, 'apartments').balcony.kind, 'running');
    assert.deepEqual(of(1880, 4).balcony, { from: 3, kind: 'single', railing: 'bars', depth: 0.6, levels: 'first' });
    assert.equal(of(1880, 3).balcony.kind, 'single');
    assert.equal(of(1880, 2).balcony, null, 'a house of two levels has none');
    assert.equal(of(1930, 3).balcony, null);
    // Seen at Lyon's États-Unis and Villeurbanne's Gratte-ciel: few balconies, one window in four, in a stack.
    assert.deepEqual([of(1930, 4).balcony.railing, of(1930, 4).balcony.every, of(1930, 4).balcony.alternate], ['wall', 4, undefined]);
    assert.equal(of(1960, 3).balcony, null);
    assert.deepEqual([of(1960, 4).balcony.kind, of(1960, 4).balcony.levels], ['running', 'upper']);
    assert.equal(of(2000, 2).balcony, null);
    // Seen at Bordeaux, Montpellier and Nantes: deep balconies, two windows wide, on every floor.
    assert.deepEqual(of(2000, 3).balcony, { from: 3, kind: 'running', railing: 'glass', depth: 1.5, levels: 'upper', group: 2, everySide: true });
    assert.deepEqual([0, 1, 2, 3, 4, 5].map(bay => !!balconyAt(of(2000, 3).balcony, 1, 3, bay)), [true, true, false, true, true, false]);
  });
  test('⚠️ only a dwelling follows its era: a church, a shop, a shed keep the plain facade', () => {
    for (const type of ['church', 'commercial', 'shed', 'industrial', 'school']) {
      const s = facadeStyleOf({ type, levels: 5, year: 1880 });
      assert.deepEqual([s.era, s.window, s.spacing, s.balcony, s.surround], [null, PLAIN_WINDOW, PLAIN_SPACING, null, null], type);
    }
    for (const type of ['house', 'apartments', 'residential', 'yes', 'farm']) assert.equal(facadeStyleOf({ type, levels: 2, year: 1880 }).era, '1850-1914', type);
  });
});

describe('where a balcony hangs', () => {
  const noble = { kind: 'running', railing: 'bars', depth: 0.8, levels: 'noble' };
  test('noble: the second floor and the top one', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5].map(l => !!balconyAt(noble, l, 6)), [false, false, true, false, false, true]);
    assert.deepEqual(balconyAt(noble, 2, 6), { kind: 'running', railing: 'bars', depth: 0.8 });
    assert.deepEqual([0, 1, 2, 3, 4].map(l => !!balconyAt(noble, l, 5)), [false, false, true, false, true]);
  });
  test('first: the first floor alone; upper: every floor above the ground', () => {
    assert.deepEqual([0, 1, 2, 3].map(l => !!balconyAt({ ...noble, levels: 'first' }, l, 4)), [false, true, false, false]);
    assert.deepEqual([0, 1, 2, 3].map(l => !!balconyAt({ ...noble, levels: 'upper' }, l, 4)), [false, true, true, true]);
  });
  test('⚠️ never on the ground floor, nor above the last level; alternate: one window in two; no rule, none', () => {
    for (const levels of ['noble', 'first', 'upper']) assert.equal(balconyAt({ ...noble, levels }, 0, 6), null, levels);
    assert.equal(balconyAt({ ...noble, levels: 'upper' }, 6, 6), null);
    assert.deepEqual([0, 1, 2, 3].map(bay => !!balconyAt({ ...noble, levels: 'upper', alternate: true }, 1, 4, bay)), [true, false, true, false]);
    assert.deepEqual([0, 1, 2].map(bay => !!balconyAt({ ...noble, levels: 'upper' }, 1, 4, bay)), [true, true, true]);
    // `every`: one window in so many, the middle one of each run (a wall of two windows has none), the same on every floor.
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(bay => !!balconyAt({ ...noble, levels: 'upper', every: 4 }, 1, 4, bay)), [false, false, true, false, false, false, true]);
    assert.deepEqual([1, 2, 3].map(level => !!balconyAt({ ...noble, levels: 'upper', every: 4 }, level, 4, 2)), [true, true, true]);
    assert.equal(balconyAt(null, 2, 6), null);
  });
  test('group: balconies two windows wide, a bare window between them', () => {
    const grouped = { ...noble, levels: 'upper', group: 2 };
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(bay => !!balconyAt(grouped, 1, 4, bay)), [true, true, false, true, true, false, true]);
    assert.deepEqual(balconyAt(grouped, 1, 4, 0), { kind: 'running', railing: 'bars', depth: 0.8 }, 'the fields of the rule stay out of the opening');
    assert.equal(balconyAt(grouped, 0, 4, 0), null);
  });
});

describe('at the import (« Realistic »)', () => {
  const centre = { lat: 48.86, lon: 2.31 };
  const { toGeo } = projector(centre);
  const ringOf = ([x, z, w, d]) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d], [x, z]].map(([px, pz]) => toGeo({ x: px, z: pz }));
  const way = (id, box, tags = {}) => ({ type: 'way', id, tags: { building: 'apartments', ...tags }, geometry: ringOf(box).map(p => ({ lat: p.lat, lon: p.lon })) });
  const row = (id, [x, z, w, d], year) => ({ batiment_groupe_id: id, annee_construction: year, nb_niveau: null, mat_mur_txt: null, mat_toit_txt: null,
    geom_groupe: { type: 'MultiPolygon', coordinates: [[ringOf([x - 1, z - 1, w + 2, d + 2]).map(p => { const q = lambert93(p); return [q.x, q.y]; })]] } });
  // A street along the south of three blocks of 20 × 10 m: one of 1880 with six levels, one of 1960 with four, one
  // without a known year with six.
  const BOXES = { 1: [-40, 0, 20, 10], 2: [0, 0, 20, 10], 3: [40, 0, 20, 10] };
  const road = { type: 'way', id: 9, tags: { highway: 'residential' }, geometry: [toGeo({ x: -70, z: 16 }), toGeo({ x: 70, z: 16 })].map(p => ({ lat: p.lat, lon: p.lon })) };
  const osm = { elements: [road, way(1, BOXES[1], { 'building:levels': '6' }), way(2, BOXES[2], { 'building:levels': '4' }), way(3, BOXES[3], { 'building:levels': '6' })] };
  const records = readBdnb([row('a', BOXES[1], 1880), row('b', BOXES[2], 1960)], centre);
  const realistic = translateOsm(osm, { centre, halfSize: 75, records, detail: 'realistic' });
  const plain = translateOsm(osm, { centre, halfSize: 75, detail: 'realistic' });
  const of = (t, id) => t.buildings.find(b => b.osmId === id).building;
  const windows = (b) => b.ouvertures.filter(o => o.type === 'fenetre');
  const levelOf = (b, o) => { const w = b.murs.find(m => m.id === o.murId); return b.niveaux.slice().sort((p, q) => p.elevation - q.elevation).findIndex(n => n.id === w.niveauId); };
  const south = (b, o) => { const w = b.murs.find(m => m.id === o.murId); return w.a.z > 4.9 && w.b.z > 4.9; };

  test('the block of 1880: tall French windows, surrounds, no shutters (six levels)', () => {
    const b = of(realistic, 1), old = of(plain, 1);
    const plainOnes = windows(b).filter(o => !o.balcony);
    assert.ok(plainOnes.length > 40);
    assert.ok(plainOnes.every(o => o.largeur === 1.1 && o.y === 0.5), 'the era\'s window');
    assert.equal(windows(b).length, windows(old).length, 'as far apart as the plain ones');
    assert.ok(windows(b).every(o => o.encadrement && !o.volets));
  });
  test('⚠️ a tall window is cut under the ceiling: its head leaves a lintel', () => {
    const b = of(realistic, 1);
    for (const o of windows(b)) {
      const level = b.niveaux.find(n => n.id === b.murs.find(m => m.id === o.murId).niveauId);
      assert.ok(o.y + o.hauteur <= level.hauteur - WINDOW_HEAD + 1e-6, `${o.y + o.hauteur} under ${level.hauteur}`);
    }
    assert.equal(WINDOW_HEAD, 0.3);
    // Levels of 3 m (France's default): the French window of 2 m from 0.5 fits whole.
    assert.ok(windows(b).filter(o => !o.balcony).every(o => o.hauteur === 2));
  });
  test('its two running balconies: second floor and top floor, on the STREET side only, of ironwork', () => {
    const b = of(realistic, 1);
    const hung = b.ouvertures.filter(o => o.balcony === 'running');
    assert.ok(hung.length >= 8, `${hung.length}`);
    assert.ok(hung.every(o => o.balcony === 'running' && o.railing === 'bars' && o.balconyDepth === 0.8 && o.railingColour === RAILING_COLOURS.bars));
    assert.deepEqual([...new Set(hung.map(o => levelOf(b, o)))].sort(), [2, 5]);
    assert.ok(hung.every(o => south(b, o)), 'the side of the street');
    assert.ok(hung.every(o => o.y === 0 && o.hauteur === 2.5), 'the window behind goes down to the floor, its head kept');
    const balconies = balconiesOf(b);
    assert.equal(balconies.filter(q => q.depth === 0.8).length, 2, 'one balcony a floor, from the first window to the last');
  });
  test('⚠️ its other upper windows of the street side each have their guard; none on the ground floor nor at the back', () => {
    const b = of(realistic, 1);
    const guards = b.ouvertures.filter(o => o.balcony === 'single');
    assert.deepEqual([...new Set(guards.map(o => levelOf(b, o)))].sort(), [1, 3, 4]);
    assert.ok(guards.every(o => south(b, o) && o.balconyDepth === 0.4 && o.railing === 'bars' && o.y === 0));
    const front = windows(b).filter(o => south(b, o) && levelOf(b, o) >= 1);
    assert.ok(front.length > 20 && front.every(o => o.balcony), 'every upper window of the street side');
    assert.ok(windows(b).filter(o => !south(b, o)).every(o => !o.balcony));
    // The block of 1960 has none: its era has no guard.
    assert.ok(of(realistic, 2).ouvertures.every(o => o.balcony !== 'single'));
  });
  test('the block of 1960: wide windows further apart, neither shutters nor surround, balconies two windows wide on every upper floor', () => {
    const b = of(realistic, 2);
    assert.ok(windows(b).filter(o => !o.balcony).every(o => o.largeur === 1.6 && o.hauteur === 1.4 && o.y === 0.9));
    assert.ok(windows(b).every(o => !o.volets && !o.encadrement));
    assert.ok(windows(b).length < windows(of(plain, 2)).length);
    const hung = b.ouvertures.filter(o => o.balcony);
    assert.deepEqual([...new Set(hung.map(o => levelOf(b, o)))].sort(), [1, 2, 3]);
    assert.ok(hung.every(o => o.balcony === 'running' && o.balconyDepth === 1 && south(b, o)));
    // Five windows on the street side of each floor: two with a balcony, a bare one, two with a balcony.
    const front = windows(b).filter(o => south(b, o) && levelOf(b, o) === 2).sort((p, q) => p.le - q.le);
    assert.deepEqual(front.map(o => !!o.balcony), [true, true, false, true, true]);
    assert.equal(balconiesOf(b).length, 6, 'two balconies a floor, never one over the whole facade');
  });
  test('⚠️ a block of 2010 (seen: Bordeaux): its balconies on EVERY side, its ends too; a block of 1960 on the street side only', () => {
    const t = translateOsm({ elements: [road, way(8, BOXES[2], { 'building:levels': '5' })] }, { centre, halfSize: 75, records: readBdnb([row('d', BOXES[2], 2010)], centre), detail: 'realistic' });
    const b = t.buildings[0].building;
    const sideOf = (o) => { const w = b.murs.find(m => m.id === o.murId); return Math.abs(w.a.z - w.b.z) > 1 ? 'end' : w.a.z > 4.9 ? 'front' : 'back'; };
    const hung = b.ouvertures.filter(o => o.balcony);
    assert.ok(hung.filter(o => sideOf(o) === 'front').length >= 8);
    assert.equal(hung.filter(o => sideOf(o) === 'back').length, hung.filter(o => sideOf(o) === 'front').length);
    assert.ok(hung.filter(o => sideOf(o) === 'end').length >= 4);
    assert.ok(hung.every(o => levelOf(b, o) >= 1 && o.railing === 'glass'));
    const old = of(realistic, 2);
    assert.ok(old.ouvertures.filter(o => o.balcony).every(o => south(old, o)));
    assert.equal(ERA_RULES['1946-1975'].balconies[0].everySide, undefined);
  });
  test('a block of 1930 with four levels: masonry balconies, one window in four', () => {
    const t = translateOsm({ elements: [road, way(7, BOXES[2], { 'building:levels': '4' })] }, { centre, halfSize: 75, records: readBdnb([row('c', BOXES[2], 1930)], centre), detail: 'realistic' });
    const b = t.buildings[0].building;
    const front = windows(b).filter(o => south(b, o) && levelOf(b, o) === 2).sort((p, q) => p.le - q.le);
    assert.ok(front.length >= 6, `${front.length} windows on the street side of the second floor`);
    const hung = front.map(o => !!o.balcony);
    assert.ok(hung.some(Boolean) && hung.some(v => !v));
    assert.deepEqual(hung, hung.map((_, i) => i % 4 === 2), 'one in four, the third of each run');
    assert.ok(b.ouvertures.filter(o => o.balcony).every(o => o.balcony === 'single' && o.railing === 'wall' && o.railingColour === RAILING_COLOURS.wall));
  });
  test('the street side is every wall that runs the way of the door wall: a facade in two walls, not the cut corner, not the back', () => {
    // The south facade in two walls 6° apart, a corner cut at 45° to the east, the back to the north.
    const pts = [[-10, 0], [10, 0], [10, 6], [6, 10], [0, 10.5], [-10, 10], [-10, 0]].map(([x, z]) => toGeo({ x, z }));
    const block = { type: 'way', id: 8, tags: { building: 'apartments', 'building:levels': '4' }, geometry: pts.map(p => ({ lat: p.lat, lon: p.lon })) };
    const t = translateOsm({ elements: [road, block] }, { centre, halfSize: 75, records: readBdnb([row('d', [-10, 0, 20, 10.5], 1960)], centre), detail: 'realistic' });
    const e = t.buildings[0], b = e.building;
    const wallOf = (o) => b.murs.find(m => m.id === o.murId);
    const midZ = (o) => e.z + (wallOf(o).a.z + wallOf(o).b.z) / 2, midX = (o) => e.x + (wallOf(o).a.x + wallOf(o).b.x) / 2;
    const upper = windows(b).filter(o => levelOf(b, o) >= 1);
    const front = upper.filter(o => midZ(o) > 9.9), corner = upper.filter(o => midX(o) > 7 && midZ(o) > 7 && midZ(o) < 9), back = upper.filter(o => midZ(o) < 0.1);
    assert.ok(front.length >= 6 && corner.length >= 3 && back.length >= 6, `${front.length} front, ${corner.length} corner, ${back.length} back`);
    assert.equal(new Set(front.map(o => o.murId)).size, 6, 'two walls on each of the three upper floors');
    assert.ok(front.every(o => o.balcony === 'running'), 'both walls of the facade');
    assert.ok(corner.every(o => !o.balcony), 'the cut corner turns 40°: not the side of the street');
    assert.ok(back.every(o => !o.balcony), 'the back runs the other way');
  });
  test('⚠️ no balcony on a ground floor, anywhere', () => {
    for (const entry of realistic.buildings) assert.ok(entry.building.ouvertures.filter(o => o.balcony).every(o => levelOf(entry.building, o) >= 1));
  });
  test('the block without a known year, and every block without records: as before', () => {
    assert.deepEqual(of(realistic, 3), of(plain, 3));
    const b = of(plain, 1);
    assert.ok(windows(b).every(o => o.largeur === 1 && o.hauteur === 1.3 && o.y === 0.9 && !o.balcony));
    assert.equal(plain.buildings.reduce((n, e) => n + balconiesOf(e.building).length, 0), 0);
  });
  test('the « Detailed » level reads the year but dresses no facade', () => {
    const detailed = translateOsm(osm, { centre, halfSize: 75, records });
    assert.equal(detailed.buildings.find(b => b.osmId === 1).year, 1880);
    assert.ok(windows(of(detailed, 1)).every(o => o.largeur === 1 && !o.balcony && !o.encadrement));
  });
  test('a low old house (levels of 2.2 m): its window still fits, cut if it must', () => {
    const house = { elements: [road, way(5, [0, 0, 8, 8], { building: 'house', 'building:levels': '2', height: '4.4' })] };
    const t = translateOsm(house, { centre, halfSize: 75, records: readBdnb([row('h', [0, 0, 8, 8], 1880)], centre), detail: 'realistic' });
    const b = t.buildings[0].building;
    assert.ok(windows(b).length >= 8, `${windows(b).length} windows`);
    assert.ok(windows(b).every(o => Math.abs(o.y + o.hauteur - (2.2 - WINDOW_HEAD)) < 1e-6), JSON.stringify(windows(b)[0]));
  });
});
