/**
 * tests/building-reading.test.mjs: reading a building for the connected AI (src/building-reading.js), what a Scene's
 * grounds, paths and objects are (src/scene-reading.js), and the view from a standing point (mcp-tools.js,
 * cameraOfFrom). Buildings are made with the editor's own functions, then read.
 */
import './helpers/dom-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

const { creerBatiment } = await import('../src/batiment.js');
const { ajouterRectangle, ajouterMur } = await import('../src/batiment-trace.js');
const { ajouterEtage } = await import('../src/batiment-niveaux.js');
const { actualiserPieces } = await import('../src/batiment-pieces.js');
const { ajouterOuverture } = await import('../src/batiment-ouvertures.js');
const { fixerToit } = await import('../src/batiment-toits.js');
const { estUnBatimentPlace } = await import('../src/batiment-element.js');
const R = await import('../src/building-reading.js');
const { readSceneThings, zoneEntry, pathEntry, objectEntry } = await import('../src/scene-reading.js');
const { cameraOfFrom, cameraFieldOf, FROM_LIMITS } = await import('../src/mcp-tools.js');
const { framePanelCamera3D, panelCamBasis3D } = await import('../src/scene3d.js');
const { GROUND_Y_DEFAULT_3D } = await import('../src/constants.js');

const fr = (en, f) => f;
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} is not ${b} (± ${tol})`);

/**
 * A rectangular house of `w` (x) by `d` (z) metres, `levels` levels, its walls' box centred on its own origin, placed
 * at (x, z) of the Scene turned by `rot` radians. The ground floor's local south wall (z = +d/2) is wall `m?`: use
 * `wallAt`.
 */
function house({ id = 'h', x = 0, z = 0, rot = 0, w = 10, d = 6, levels = 2 } = {}){
  const b = creerBatiment(id, fr);
  ajouterRectangle(b, 'n0', { x: -w / 2, z: -d / 2 }, { x: w / 2, z: d / 2 }, 0.2);
  actualiserPieces(b, 'n0', fr);
  for (let k = 1; k < levels; k++) {
    const n = ajouterEtage(b, fr);
    ajouterRectangle(b, n.id, { x: -w / 2, z: -d / 2 }, { x: w / 2, z: d / 2 }, 0.2);
    actualiserPieces(b, n.id, fr);
  }
  return { id, type: 'objet3d', objType: 'batiment', name: id, batiment: b, wxFloor: x, wzFloor: z, rotY: rot };
}
/** The wall of a level whose middle is at the local point (px, pz). */
const wallAt = (o, levelId, px, pz) => o.batiment.murs.find(m => m.niveauId === levelId && Math.abs((m.a.x + m.b.x) / 2 - px) < 1e-6 && Math.abs((m.a.z + m.b.z) / 2 - pz) < 1e-6);
const window = (o, wall, le, extra = {}) => ajouterOuverture(o.batiment, wall.id, le, { type: 'fenetre', largeur: 1, hauteur: 1.2, y: 0.9, ...extra }).ouverture;
const nothing = { buildings: [], zones: [], paths: [] };
const around = (objects, except = 'h') => R.surroundingsOf(objects, except, estUnBatimentPlace);
const facadeFacing = (reading, word) => reading.facades.find(f => f.faces === word);

describe('the compass', () => {
  test('a bearing is 0 north, 90 east (x east, z south), in [0, 360[', () => {
    assert.equal(R.bearingOf({ x: 0, z: -1 }), 0);
    assert.equal(R.bearingOf({ x: 1, z: 0 }), 90);
    assert.equal(R.bearingOf({ x: 0, z: 1 }), 180);
    assert.equal(R.bearingOf({ x: -1, z: 0 }), 270);
    close(R.bearingOf({ x: 1, z: -1 }), 45, 1e-9);
  });
  test('eight words, each over its 45° sector', () => {
    assert.deepEqual([0, 44, 46, 90, 135, 180, 225, 270, 315, 359].map(R.compassWord), ['N', 'NE', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'N']);
  });
});

describe('the facades of a building', () => {
  test('one per outer wall of the ground floor, ids f0…, each facing OUT (its compass word is the side it stands on)', () => {
    const o = house();
    const r = R.readBuilding(o, nothing);
    assert.equal(r.facades.length, 4);
    assert.deepEqual(r.facades.map(f => f.id), ['f0', 'f1', 'f2', 'f3']);
    // The house is a 10 × 6 rectangle: its long sides face north and south, its short sides east and west.
    const by = Object.fromEntries(r.facades.map(f => [f.faces, f]));
    assert.deepEqual(Object.keys(by).sort(), ['E', 'N', 'S', 'W']);
    assert.equal(by.N.length_m, 10); assert.equal(by.S.length_m, 10); assert.equal(by.E.length_m, 6);
    // The facade's centre is on the side it faces.
    assert.ok(by.N.centre.z < 0 && by.S.centre.z > 0 && by.E.centre.x > 0 && by.W.centre.x < 0);
    // Each id names its ground wall.
    for (const f of r.facades) assert.ok(o.batiment.murs.some(m => m.id === f.wall_id && m.niveauId === 'n0'));
  });
  test('the building\'s place turns it: at 90° its local south wall faces east (three.js yaw), and it stands where it was put', () => {
    const o = house({ x: 40, z: -25, rot: Math.PI / 2 });
    window(o, wallAt(o, 'n0', 0, 3), 0.5);   // on the local south wall: the one that must come out facing east
    const r = R.readBuilding(o, nothing);
    const by = Object.fromEntries(r.facades.map(f => [f.faces, f]));
    // Local south (0, 1) → world (sin, cos) of the yaw: (1, 0), east.
    assert.equal(by.E.length_m, 10);
    assert.deepEqual(by.E.centre, { x: 43, z: -25 });
    assert.deepEqual([by.E.openings, by.W.openings], [1, 0], 'the window of the local south wall is on the east facade');
    assert.equal(r.position.rotation_deg, 90);
  });
  test('a partition is not a facade, an inside door is not on one', () => {
    const o = house();
    const b = o.batiment;
    ajouterMur(b, 'n0', { x: 0, z: -3 }, { x: 0, z: 3 }, 0.1);
    actualiserPieces(b, 'n0', fr);
    const part = wallAt(o, 'n0', 0, 0);
    assert.ok(part, 'the partition');
    ajouterOuverture(b, part.id, 0.5, { type: 'porte', largeur: 0.9, hauteur: 2, y: 0 });
    const r = R.readBuilding(o, nothing);
    assert.equal(r.partitions, 1);
    assert.ok(r.facades.every(f => f.wall_id !== part.id), 'the partition has no facade');
    assert.ok(r.facades.length >= 4 && r.facades.every(f => f.openings === 0), 'its door is on no facade');
    assert.match(r.notes.join(' '), /partitions/);
  });
  test('walls with no closed room: nothing says which side is out, so no facade (and it is said)', () => {
    const b = creerBatiment('open', fr);
    ajouterMur(b, 'n0', { x: 0, z: 0 }, { x: 5, z: 0 }, 0.2);
    const r = R.readBuilding({ id: 'w', type: 'objet3d', objType: 'batiment', batiment: b, wxFloor: 0, wzFloor: 0 }, nothing);
    assert.deepEqual(r.facades, []);
    assert.match(r.notes.join(' '), /No closed room/);
  });
  test('a courtyard\'s walls are facades that look at the courtyard', () => {
    const b = creerBatiment('court', fr);
    for (const [a, c] of [[[0, 0], [3, 6]], [[3, 0], [6, 2]], [[3, 2], [6, 6]], [[6, 0], [9, 6]], [[0, 6], [9, 9]]]) {
      ajouterRectangle(b, 'n0', { x: a[0] - 4.5, z: a[1] - 4.5 }, { x: c[0] - 4.5, z: c[1] - 4.5 }, 0.2);
      actualiserPieces(b, 'n0', fr);
    }
    const centre = b.pieces.find(p => Math.abs(p.repere.x - 0) < 1 && Math.abs(p.repere.z - -1.5) < 1.5);
    assert.ok(centre, 'the room in the middle');
    centre.vide = true;
    const o = { id: 'c', type: 'objet3d', objType: 'batiment', batiment: b, wxFloor: 0, wzFloor: 0 };
    const r = R.readBuilding(o, nothing);
    const kinds = r.facades.map(f => f.looks_at.kind);
    assert.equal(kinds.filter(k => k === 'courtyard').length, 4, 'four walls round the courtyard');
    assert.ok(r.facades.length > 4 && kinds.some(k => k !== 'courtyard'), 'and the outer ones');
  });
});

describe('what a facade looks at', () => {
  const north = (o) => facadeFacing(R.readBuilding(o, nothing), 'N');
  /** A named zone: a square of `side` metres, its centre at (cx, cz). */
  const zone = (id, name, cx, cz, side = 20) => ({ id, type: 'tracé', tracéType: 'terrain', name, terrainType: 'paves',
    world: { cx, cz, w: side, h: side, rotY: 0, corners: [{ x: cx - side / 2, z: cz - side / 2 }, { x: cx + side / 2, z: cz - side / 2 }, { x: cx + side / 2, z: cz + side / 2 }, { x: cx - side / 2, z: cz + side / 2 }] } });
  const road = (id, name, z, width = 6) => ({ id, type: 'tracé', tracéType: 'route', name, world: { pts: [{ x: -100, z }, { x: 100, z }], width } });
  const looks = (o, others) => R.readBuilding(o, around([o, ...others])).facades.find(f => f.faces === 'N').looks_at;

  test('a named zone in front: its name, kind, ground and how far', () => {
    const o = house();
    const l = looks(o, [zone('z1', 'Place du Marché', 0, -13, 20)]);   // spans z -23..-3: starts 0 m from the north wall (z = -3)
    assert.equal(l.kind, 'zone');
    assert.equal(l.name, 'Place du Marché');
    assert.equal(l.ground, 'paves');
    assert.equal(l.id, 'z1');
    assert.ok(l.distance_m <= 0.5, `right in front (${l.distance_m})`);
  });
  test('the NEAREST named thing is the answer, not the farthest', () => {
    const o = house();
    const l = looks(o, [road('r2', 'Rue Lointaine', -30), road('r1', 'Rue Proche', -9), zone('z9', 'Parc', 0, -60, 30)]);
    assert.equal(l.name, 'Rue Proche');
    assert.equal(l.kind, 'path');
    assert.equal(l.path_kind, 'route');
    close(l.distance_m, 3, 0.6, 'from the wall\'s face (z = −3.1) to the road\'s near edge (z = −6)');
    assert.deepEqual((l.also || []).map(x => x.name), ['Rue Lointaine', 'Parc'], 'the others met, nearest first');
  });
  test('a thing with the application\'s default name is not a name: skipped for the named one behind it', () => {
    const o = house();
    const pavement = { id: 'p0', type: 'tracé', tracéType: 'trottoir', name: 'Trottoir', world: { pts: [{ x: -50, z: -5 }, { x: 50, z: -5 }], width: 2 } };
    const l = looks(o, [pavement, road('r1', 'Rue Sicard', -14)]);
    assert.equal(l.name, 'Rue Sicard');
    assert.deepEqual(l.adjacent, { kind: 'path', path_kind: 'trottoir', name: null }, 'what lies right in front is still said');
  });
  test('a Path over a Zone: the Path answers where both cover the point', () => {
    const o = house();
    const l = looks(o, [zone('z1', 'Place', 0, -13, 20), road('r1', 'Rue', -4.2, 3)]);
    assert.equal(l.name, 'Rue');
  });
  test('nothing named, nothing in the way: open ground', () => {
    assert.equal(looks(house(), []).kind, 'open_ground');
  });
  test('a building across, nothing named: the building and its distance', () => {
    const o = house(), other = house({ id: 'k', x: 0, z: -20, w: 14, d: 6 });
    const l = looks(o, [other]);
    assert.equal(l.kind, 'building');
    assert.equal(l.id, 'k');
    close(l.distance_m, 14, 0.6, 'from the wall\'s face (z = −3.1) to the other\'s south wall (z = −17)');
  });
  test('a neighbour standing against most of the wall: a party wall, with who and how high', () => {
    const o = house(), next = house({ id: 'n', x: 0, z: -6, w: 10, d: 6, levels: 3 });
    const l = looks(o, [next]);
    assert.equal(l.kind, 'party_wall');
    assert.equal(l.against[0].id, 'n');
    assert.ok(l.against[0].height_m > 3, 'its height is said, so that the wall above it can be told');
  });
  test('a neighbour against a part only (under the share): not a party wall', () => {
    const o = house();
    // Covers x −5…−1.8 of the 10 m wall: 32 % of it.
    const side = house({ id: 'n', x: -3.4, z: -6, w: 3.2, d: 6 });
    assert.notEqual(looks(o, [side]).kind, 'party_wall');
    // 7 m of the 10: 70 %.
    const most = house({ id: 'm', x: -1.5, z: -6, w: 7, d: 6 });
    assert.equal(looks(o, [most]).kind, 'party_wall');
  });
  test('a neighbour a metre away is not against the wall', () => {
    const o = house(), gap = house({ id: 'g', x: 0, z: -7.5, w: 10, d: 6 });   // its south wall at z = −4.5: 1.5 m from the north wall's axis
    assert.notEqual(looks(o, [gap]).kind, 'party_wall');
  });
  test('the building itself is never what it looks at', () => {
    const o = house();
    assert.equal(R.surroundingsOf([o], 'h', estUnBatimentPlace).buildings.length, 0);
    assert.equal(north(o).looks_at.kind, 'open_ground');
  });
});

describe('the openings of a facade', () => {
  test('by level: the windows\' count and typical look, the bays, the exceptions', () => {
    const o = house({ levels: 2 });
    const wall0 = wallAt(o, 'n0', 0, -3), wall1 = wallAt(o, 'n1', 0, -3);
    for (const le of [0.15, 0.5, 0.85]) window(o, wall0, le, { volets: true, couleurVolets: '#336699' });
    for (const le of [0.15, 0.5]) window(o, wall1, le);
    window(o, wall1, 0.85, { largeur: 1.4, hauteur: 1.6, y: 0.3 });   // another size: an exception
    const f = facadeFacing(R.readBuilding(o, nothing), 'N');
    assert.equal(f.openings, 6);
    assert.equal(f.bays, 3);
    const [l0, l1] = f.levels;
    assert.equal(l0.level, 0); assert.equal(l1.level, 1);
    assert.equal(l0.windows, 3);
    assert.deepEqual(l0.window, { width_m: 1, height_m: 1.2, sill_m: 0.9, leaves: 2, shutters: 'open', shutter_colour: '#336699', count: 3 });
    assert.equal(l0.exceptions, undefined, 'all alike: no exception');
    assert.equal(l1.window.count, 2, 'the most common look is the typical one');
    assert.equal(l1.exceptions.length, 1);
    const ex = l1.exceptions[0];
    assert.deepEqual([ex.width_m, ex.height_m], [1.4, 1.6]);
    // Its place is read from the facade's left end, as the facade's `ends` say where that is.
    const x = wall1.a.x + (wall1.b.x - wall1.a.x) * o.batiment.ouvertures.find(q => q.id === ex.id).le;
    close(ex.from_left_m, Math.abs(x - f.ends.left.x), 0.01, 'from the left end');
    assert.equal(ex.bay, ex.from_left_m < 2 ? 1 : 3, 'at one end of the facade: bay 1 or bay 3');
  });
  test('a door is given with its bay and its place from the facade\'s left, which is the left of a person outside facing it', () => {
    const o = house({ w: 10 });
    // North wall, seen from outside (from the north, looking south): the viewer's right is WEST, his left EAST. A door
    // 2 m from the east end (x = 3 on a wall spanning −5…5) is 2 m from the left; a window at x = −2 is 7 m from it.
    const wall = wallAt(o, 'n0', 0, -3);
    const leAt = (m, x) => (x - m.a.x) / (m.b.x - m.a.x);
    ajouterOuverture(o.batiment, wall.id, leAt(wall, 3), { type: 'porte', largeur: 1, hauteur: 2, y: 0 });
    window(o, wall, leAt(wall, -2));
    const f = facadeFacing(R.readBuilding(o, nothing), 'N');
    const [door] = f.levels[0].doors;
    assert.equal(door.from_left_m, 2, 'from the east end: the viewer\'s left');
    assert.equal(door.bay, 1, 'the first bay from the left');
    assert.equal(f.levels[0].window.count, 1);
    assert.deepEqual(f.levels[0].bays, [1, 2]);
    assert.deepEqual([f.ends.left.x, f.ends.right.x], [5, -5], 'the facade\'s ends: left is east');
    // The same door (x = 3) on the SOUTH wall: the viewer outside faces north, EAST is on his right: 8 m from the left (west end).
    const south = wallAt(o, 'n0', 0, 3);
    ajouterOuverture(o.batiment, south.id, leAt(south, 3), { type: 'porte', largeur: 1, hauteur: 2, y: 0 });
    const s = facadeFacing(R.readBuilding(o, nothing), 'S');
    assert.equal(s.levels[0].doors[0].from_left_m, 8, 'from the south facade\'s left, its west end');
  });
  test('trim and balcony are read as the app reads them (surround colour, shutters closed, a balcony and its railing)', () => {
    const o = house({ levels: 2 });
    const w1 = wallAt(o, 'n1', 0, -3);
    window(o, w1, 0.5, { encadrement: '#e8dcc4', volets: true, voletsFermes: true, couleurVolets: '#5D7A8C', balcony: 'single', railing: 'glass' });
    const look = R.openingLook(o.batiment.ouvertures[0]);
    assert.deepEqual(look, { width_m: 1, height_m: 1.2, sill_m: 0.9, leaves: 2, shutters: 'closed', shutter_colour: '#5d7a8c', surround: '#e8dcc4', balcony: 'single', railing: 'glass' });
  });
  test('openings of an upper level that stands elsewhere than on the ground floor\'s walls belong to no facade, and it is said', () => {
    const o = house({ levels: 1 });
    const n1 = ajouterEtage(o.batiment, fr);
    ajouterRectangle(o.batiment, n1.id, { x: -2, z: -2 }, { x: 2, z: 2 }, 0.2);   // a smaller level on top
    actualiserPieces(o.batiment, n1.id, fr);
    window(o, wallAt(o, n1.id, 0, -2), 0.5);
    const r = R.readBuilding(o, nothing);
    assert.ok(r.facades.every(f => f.openings === 0));
    assert.match(r.notes.join(' '), /1 opening\(s\) are on no facade/);
  });
  test('the bays: openings within 0.6 m of the one before are in its column; numbered from the left', () => {
    const bays = R.bayNumbering([9, 1, 1.4, 5, 5.2, 5.7, 12]);
    assert.equal(bays.count, 4);
    assert.deepEqual([1, 1.4, 5, 5.7, 9, 12].map(bays.of), [1, 1, 2, 2, 3, 4]);
    assert.equal(R.bayNumbering([]).count, 0);
  });
  test('a facade with no opening says so, and lists no level', () => {
    const f = facadeFacing(R.readBuilding(house(), nothing), 'S');
    assert.equal(f.openings, 0);
    assert.equal(f.levels, undefined);
  });
});

describe('the rest of the reading', () => {
  test('levels ground first with heights and elevations; basements negative', () => {
    const o = house({ levels: 3 });
    const r = R.readBuilding(o, nothing);
    assert.deepEqual(r.levels.map(l => l.index), [0, 1, 2]);
    assert.equal(r.levels[0].elevation_m, 0);
    assert.ok(r.levels[1].elevation_m > r.levels[0].height_m);
    assert.equal(r.size.width_m > 10 && r.size.depth_m > 6, true);
    // A basement: elevation below 0, index −1; the ground floor stays 0.
    o.batiment.niveaux.unshift({ id: 'sub', nom: 'Basement', elevation: -2.4, hauteur: 2.2, dalle: 0.2 });
    const r2 = R.readBuilding(o, nothing);
    assert.deepEqual(r2.levels.map(l => [l.name, l.index]), [['Basement', -1], ['Ground floor', 0], ['Floor 1', 1], ['Floor 2', 2]].map(([n, i]) => [n === 'Ground floor' ? o.batiment.niveaux[1].nom : n === 'Floor 1' ? o.batiment.niveaux[2].nom : n === 'Floor 2' ? o.batiment.niveaux[3].nom : n, i]));
  });
  test('the facade finish and the top level\'s roof', () => {
    const o = house({ levels: 2 });
    o.batiment.facade = { texture: 'int:facade:pierre', couleur: '#8F8A82' };
    fixerToit(o.batiment, 'n1', { type: 'deux-pans', pente: 35, debord: 0.4, bordure: 'aucune', revetement: { texture: 'int:toit:tuiles-canal', couleur: '#aa5533' } });
    const r = R.readBuilding(o, nothing);
    assert.deepEqual(r.facade_finish, { material: 'pierre', texture: 'int:facade:pierre', colour: '#8f8a82' });
    assert.deepEqual([r.roof.level, r.roof.shape, r.roof.slope_deg, r.roof.overhang_m, r.roof.edge, r.roof.covering, r.roof.colour],
      [1, 'deux-pans', 35, 0.4, 'aucune', 'tuiles-canal', '#aa5533']);
    const flat = R.readBuilding(house(), nothing).roof;
    assert.equal(flat.shape, 'plat'); assert.equal(flat.slope_deg, null);
    assert.equal(R.readBuilding(house(), nothing).facade_finish, null);
  });
  test('the text says the ids, the compass, what each facade looks at, and the openings', () => {
    const o = house({ levels: 2 });
    window(o, wallAt(o, 'n0', 0, -3), 0.5);
    ajouterOuverture(o.batiment, wallAt(o, 'n0', 0, 3).id, 0.5, { type: 'porte', largeur: 1, hauteur: 2, y: 0 });
    const text = R.describeBuilding('h', R.readBuilding(o, nothing));
    assert.match(text, /Building h « h »/);
    assert.match(text, /- f\d \(wall m\d+\), 10 m, faces N \(0°\), looks at open ground/);
    assert.match(text, /1 opening in 1 bay/);
    assert.match(text, /door at bay 1, 5 m \(1 × 2 m\)/);
    assert.match(text, /No opening\./);
    assert.match(R.lookAtPhrase({ kind: 'zone', name: 'Place', ground: 'paves', distance_m: 0 }), /« Place » \(zone, paves\), right in front/);
    assert.match(R.lookAtPhrase({ kind: 'party_wall', against: [{ id: 'k', height_m: 7.7 }] }), /party wall, against k \(7.7 m high\)/);
  });
});

describe('standing among the buildings', () => {
  const objects = [house({ id: 'h', x: 10, z: 5, w: 10, d: 6, levels: 2 })];
  test('inside a footprint: the building and a way out; the way out is outside', () => {
    const inside = R.buildingAt(objects, { x: 10, z: 5 }, 1.6);
    assert.equal(inside.id, 'h');
    assert.ok(inside.height_m > 4);
    assert.equal(R.buildingAt(objects, inside.exit, 1.6), null, 'the way out is not in a building');
    // From the middle of a 10 × 6 house the nearest wall is a long one: 3 m away; out by 2 m.
    close(Math.hypot(inside.exit.x - 10, inside.exit.z - 5), 5, 0.6, 'out of the nearest wall');
  });
  test('outside it, or over its roof: nobody', () => {
    assert.equal(R.buildingAt(objects, { x: 10, z: 12 }, 1.6), null);
    assert.equal(R.buildingAt(objects, { x: 10, z: 5 }, 40), null, 'high above it');
  });
  test('against its wall counts as in it (the wall\'s own thickness), a metre off does not', () => {
    assert.equal(R.buildingAt(objects, { x: 10, z: 2 - 0.15 }, 1.6).id, 'h');
    assert.equal(R.buildingAt(objects, { x: 10, z: 2 - 1 }, 1.6), null);
  });
});

describe('a view from a standing point (cameraOfFrom)', () => {
  const page = { w: 480, h: 360, objects: [] };
  /** The camera as the application builds it from the fields: its position and the direction it looks. */
  function built(fields){
    const camera = new globalThis.THREE.PerspectiveCamera();
    framePanelCamera3D(camera, { ...fields }, page);
    const dir = new globalThis.THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    return { at: camera.position.toArray(), dir: dir.toArray(), fov: camera.fov };
  }
  const GROUND = GROUND_Y_DEFAULT_3D;

  test('the camera IS at the eye: x, z, and the eye\'s height above the ground', () => {
    const c = built(cameraOfFrom({ x: 12.5, z: -40, eye_height: 1.6, facing: 121, pitch: 0 }));
    close(c.at[0], 12.5, 1e-9, 'x'); close(c.at[2], -40, 1e-9, 'z'); close(c.at[1], GROUND + 1.6, 1e-9, 'y');
  });
  test('the eye stays put whatever the direction and the tilt', () => {
    for (const [facing, pitch] of [[0, 0], [90, 10], [200, -15], [359, 45], [-30, -60], [725, 80]]) {
      const c = built(cameraOfFrom({ x: -7, z: 33, eye_height: 3, facing, pitch }, 2.5));
      close(c.at[0], -7, 1e-9, `x (${facing}, ${pitch})`); close(c.at[2], 33, 1e-9, `z (${facing}, ${pitch})`); close(c.at[1], 5.5, 1e-9, `y (${facing}, ${pitch})`);
    }
  });
  test('it looks toward the compass direction asked (0 north is −z, 90 east is +x), level or tilted, up when negative', () => {
    const look = (facing, pitch) => built(cameraOfFrom({ x: 0, z: 0, facing, pitch })).dir;
    const eq = (v, w) => v.forEach((c, i) => close(c, w[i], 1e-9, `${v} vs ${w}`));
    eq(look(0, 0), [0, 0, -1]);
    eq(look(90, 0), [1, 0, 0]);
    eq(look(180, 0), [0, 0, 1]);
    eq(look(270, 0), [-1, 0, 0]);
    const s = Math.SQRT1_2;
    eq(look(0, 45), [0, -s, -s]);   // down
    eq(look(90, -45), [s, s, 0]);   // up
  });
  test('the orbit point is on the line of sight, ahead of the eye', () => {
    const f = cameraOfFrom({ x: 5, z: 5, eye_height: 1.6, facing: 90, pitch: 10 });
    const c = built(f);
    const orbit = [f.camWx, f.camWy, f.camWz];
    const d = orbit.map((v, i) => v - c.at[i]);
    const len = Math.hypot(...d);
    close(len, f.camDist, 1e-9, 'its distance');
    d.forEach((v, i) => close(v / len, c.dir[i], 1e-9, 'along the sight'));
    // The basis the application derives from rotX/rotY: its backward is minus the sight.
    const basis = panelCamBasis3D(f);
    close(basis.backward.x, -c.dir[0], 1e-9, 'backward'); close(basis.backward.z, -c.dir[2], 1e-9, 'backward');
  });
  test('the ground\'s height is the Scene\'s (relief), the default the Panel\'s ground', () => {
    close(built(cameraOfFrom({ x: 0, z: 0, facing: 0 })).at[1], GROUND + 1.6, 1e-9);
    close(built(cameraOfFrom({ x: 0, z: 0, facing: 0 }, GROUND + 0.8)).at[1], GROUND + 0.8 + 1.6, 1e-9);
  });
  test('defaults: eye 1.6 m, level; the point and the direction are required; out of bounds is refused', () => {
    assert.equal(cameraOfFrom({ x: 0, z: 0, facing: 0 }).camRotX, 0);
    assert.throws(() => cameraOfFrom({ x: 0, z: 0 }), /from\.facing must be a number/);
    assert.throws(() => cameraOfFrom({ z: 0, facing: 0 }), /from\.x must be a number/);
    assert.throws(() => cameraOfFrom({ x: 0, z: 0, facing: 0, eye_height: 0 }), /eye_height must be between 0\.3/);
    assert.throws(() => cameraOfFrom({ x: 0, z: 0, facing: 0, pitch: 85 }), /pitch must be between -80 and 80/);
    assert.throws(() => cameraOfFrom({ x: 1e6, z: 0, facing: 0 }), /from\.x must be between/);
    assert.deepEqual(FROM_LIMITS.pitch, [-80, 80]);
  });
  test('the field of view is the Scene camera\'s: what the application derives from the Scene\'s height, not a choice', () => {
    for (const [w, h] of [[480, 360], [1920, 1080], [600, 1000]]) {
      const c = new globalThis.THREE.PerspectiveCamera();
      framePanelCamera3D(c, { camDist: 10 }, { w, h, objects: [] });
      const field = cameraFieldOf({ w, h });
      close(field.vertical_deg, c.fov, 1e-9, `${w}×${h} vertical`);
      close(field.horizontal_deg, 2 * Math.atan(Math.tan(c.fov * Math.PI / 360) * c.aspect) * 180 / Math.PI, 1e-9, `${w}×${h} horizontal`);
    }
    close(cameraFieldOf({ w: 480, h: 360 }).vertical_deg, 17.06, 0.01);
    // A field asked for one image takes its place (the AI's previews); none, or zero: the Scene's own.
    const c = new globalThis.THREE.PerspectiveCamera();
    framePanelCamera3D(c, { camDist: 10, _previewFovY: 40 }, { w: 480, h: 360, objects: [] });
    assert.equal(c.fov, 40);
    framePanelCamera3D(c, { camDist: 10, _previewFovY: 0 }, { w: 480, h: 360, objects: [] });
    close(c.fov, 17.06, 0.01);
  });
});

describe('what a Scene\'s grounds, paths and objects are', () => {
  const zone = { id: 'z1', type: 'tracé', tracéType: 'terrain', name: 'Place', terrainType: 'paves', terrainColor: '#aa9988',
    world: { cx: 5, cz: 5, w: 10, h: 10, rotY: 0, corners: [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }, { x: 0, z: 10 }], masque: { pas: 1, x0: 0, z0: 0, nx: 10, nz: 10, plein: '1'.repeat(50) + '0'.repeat(50) } } };
  const path = { id: 'p1', type: 'tracé', tracéType: 'muret', name: 'Muret', traceTexture: 'int:facade:pierre', color: '#606060', wallHeight: 2, world: { pts: [{ x: 0, z: 0 }, { x: 3, z: 4 }, { x: 3, z: 10 }], width: 0.4 } };
  const tree = { id: 't1', type: 'objet3d', objType: 'arbre', name: 'Tree', essence: 'Erable', realHeightFloor: 13, wxFloor: 21.702, wzFloor: 69.73, color: '#3E5FA8' };
  const model = { id: 'm1', type: 'objet3d', objType: 'modele', name: 'Street Bollard', modelFile: 'bank--borne-1.glb', realHeightFloor: 0.9, wxFloor: 76.54, wzFloor: -44.68, rotY: Math.PI / 2 };
  test('a Zone: its ground, tint, the area it really covers (painted cells), its box', () => {
    assert.deepEqual(zoneEntry(zone), { id: 'z1', name: 'Place', ground: 'paves', tint: '#aa9988', bounds: { min_x: 0, max_x: 10, min_z: 0, max_z: 10 }, area_m2: 50 });
  });
  test('a Path: kind, texture, colour, width, height, ends, length, box (the width added)', () => {
    assert.deepEqual(pathEntry(path), { id: 'p1', kind: 'muret', name: 'Muret', texture: 'int:facade:pierre', colour: '#606060', width_m: 0.4, height_m: 2,
      from: { x: 0, z: 0 }, to: { x: 3, z: 10 }, length_m: 11, bounds: { min_x: -0.2, max_x: 3.2, min_z: -0.2, max_z: 10.2 } });
  });
  test('objects: a tree with its species and height, a model with its file and turn', () => {
    assert.deepEqual(objectEntry(tree), { id: 't1', type: 'arbre', name: 'Tree', x: 21.7, z: 69.7, height_m: 13, species: 'Erable', colour: '#3E5FA8' });
    assert.deepEqual(objectEntry(model), { id: 'm1', type: 'modele', name: 'Street Bollard', x: 76.5, z: -44.7, height_m: 0.9, rotation_deg: 90, model: 'bank--borne-1.glb' });
  });
  test('the lists: buildings are not objects; a radius keeps what is within it; a cap says what was left out', () => {
    const all = readSceneThings([zone, path, tree, model, house()], {});
    assert.deepEqual([all.zone_list.length, all.path_list.length, all.object_list.length], [1, 1, 2]);
    assert.equal(all.omitted, undefined);
    const near = readSceneThings([zone, path, tree, model], { near: { x: 0, z: 0, radius_m: 12 } });
    assert.deepEqual([near.zone_list.length, near.path_list.length, near.object_list.length], [1, 1, 0]);
    const capped = readSceneThings([tree, { ...tree, id: 't2' }, { ...tree, id: 't3' }], { max: 2 });
    assert.equal(capped.object_list.length, 2);
    assert.deepEqual(capped.omitted, { object_list: 1 });
  });
});
