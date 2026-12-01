// Covers src/timber-framing.js, A TRIAL (the framing a building asks for and its defaults; which levels and
// walls are framed; the beams of a facade: sill, plate, posts at the ends and beside the openings, lintel, rail
// under a window, a post so that no bay is too wide, the pattern of a solid bay; every beam outside its wall,
// its back sunk; the boxes wound outwards) and how it is drawn (src/batiment-3d.js: ONE mesh, none without
// `timber`).
// Excludes: the gables (not treated), any way of setting it in the application (none yet), how it looks
// (screenshots of the trial).

import './helpers/dom-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../node_modules/three/build/three.module.js';
import { TIMBER, TIMBER_PATTERNS, TIMBER_COLOUR, timberOf, timberBoxes, orientedBoxesGeometry } from '../src/timber-framing.js';
import { creerBatiment } from '../src/batiment.js';
import { ajouterMur } from '../src/batiment-trace.js';
import { ajouterEtage } from '../src/batiment-niveaux.js';
import { actualiserPieces } from '../src/batiment-pieces.js';
import { ajouterOuverture } from '../src/batiment-ouvertures.js';
import { construireBatiment3D, materiauxBatiment3D } from '../src/batiment-3d.js';

const fr = (en, f) => f;
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const W = 6, D = 4;

/** A house of `levels` levels, 6 × 4 m, walls 25 cm thick; `windows`: positions along the south wall (z = 4). */
function house(levels = 2, windows = []){
  const b = creerBatiment('Essai', fr);
  const pts = [{ x: 0, z: 0 }, { x: W, z: 0 }, { x: W, z: D }, { x: 0, z: D }];
  const ids = ['n0'];
  while (ids.length < levels) ids.push(ajouterEtage(b, fr).id);
  for (const id of ids) {
    for (let i = 0; i < 4; i++) ajouterMur(b, id, pts[i], pts[(i + 1) % 4], 0.25);
    actualiserPieces(b, id, fr);
    const south = b.murs.find(m => m.niveauId === id && m.a.z === D && m.b.z === D);
    for (const le of windows) ajouterOuverture(b, south.id, le, { type: 'fenetre', largeur: 1, hauteur: 1.2, y: 0.9 });
  }
  return { b, ids };
}
/** The beams lying on the south facade (their centre beyond z = 4), of the level whose floor is at `y0`. */
const south = (boxes, y0, H) => boxes.filter(x => x.c[2] > D && x.c[1] > y0 && x.c[1] < y0 + H);
const vertical = (x) => near(Math.abs(x.ax[1]), 1), level = (x) => near(x.ax[1], 0);
const slanted = (x) => !vertical(x) && !level(x);

describe('the framing a building asks for', () => {
  test('three patterns; none without `timber`; brown braces above the ground floor by default', () => {
    assert.deepEqual([...TIMBER_PATTERNS], ['posts', 'braces', 'cross']);
    assert.equal(timberOf({}), null);
    assert.equal(timberOf(null), null);
    assert.deepEqual(timberOf({ timber: {} }), { colour: TIMBER_COLOUR, pattern: 'braces', groundFloor: false });
  });
  test('its colour, pattern and ground floor are read; an unknown pattern is braces, an empty colour the wood', () => {
    assert.deepEqual(timberOf({ timber: { colour: '#222222', pattern: 'cross', groundFloor: true } }), { colour: '#222222', pattern: 'cross', groundFloor: true });
    assert.deepEqual(timberOf({ timber: { colour: '', pattern: 'zigzag', groundFloor: 1 } }), { colour: TIMBER_COLOUR, pattern: 'braces', groundFloor: false });
    assert.equal(timberOf({ timber: { pattern: 'posts' } }).pattern, 'posts');
  });
});

describe('which levels and walls are framed', () => {
  test('no beam without `timber`', () => {
    assert.deepEqual(timberBoxes(house().b), []);
  });
  test('the ground floor is left bare unless asked; the upper level is framed on its four facades', () => {
    const { b } = house(2);
    b.timber = { pattern: 'posts' };
    const up = b.niveaux[1].elevation, boxes = timberBoxes(b);
    assert.ok(boxes.length > 0);
    assert.ok(boxes.every(x => x.c[1] > up), 'no beam below the upper floor');
    for (const side of [x => x.c[2] > D, x => x.c[2] < 0, x => x.c[0] > W, x => x.c[0] < 0]) assert.ok(boxes.some(side));
    b.timber = { pattern: 'posts', groundFloor: true };
    const all = timberBoxes(b);
    assert.equal(all.length, boxes.length * 2);
    assert.ok(all.some(x => x.c[1] < up));
  });
  test('only the levels named are framed', () => {
    const { b, ids } = house(3);
    b.timber = { groundFloor: true };
    const one = timberBoxes(b, new Set([ids[1]])), all = timberBoxes(b);
    assert.equal(one.length * 3, all.length);
    assert.ok(one.every(x => x.c[1] > b.niveaux[1].elevation && x.c[1] < b.niveaux[2].elevation));
    assert.deepEqual(timberBoxes(b, new Set()), []);
  });
  test('a wall between two rooms is not framed', () => {
    const { b } = house(1);
    ajouterMur(b, 'n0', { x: 3, z: 0 }, { x: 3, z: D }, 0.25);
    actualiserPieces(b, 'n0', fr);
    b.timber = { pattern: 'posts', groundFloor: true };
    assert.ok(timberBoxes(b).every(x => x.c[0] < 0 || x.c[0] > W || x.c[2] < 0 || x.c[2] > D), 'every beam is outside the house');
  });
});

describe('the beams of a facade', () => {
  test('a solid facade of 6 m: a sill, a plate, a post at each end and three more (no bay over 1.5 m), no brace', () => {
    const { b } = house(1);
    b.timber = { pattern: 'posts', groundFloor: true };
    const H = b.niveaux[0].hauteur, s = south(timberBoxes(b), 0, H);
    const flat = s.filter(level), posts = s.filter(vertical);
    assert.equal(flat.length, 2);
    assert.deepEqual(flat.map(x => Math.round(x.c[1] * 1000) / 1000).sort((p, q) => p - q), [TIMBER.beam / 2, H - TIMBER.beam / 2].map(v => Math.round(v * 1000) / 1000));
    assert.ok(flat.every(x => near(x.h[0], W / 2)), 'sill and plate run the whole wall');
    assert.equal(posts.length, 5);
    const xs = posts.map(x => x.c[0]).sort((p, q) => p - q);
    assert.ok(near(xs[0], TIMBER.beam / 2) && near(xs[4], W - TIMBER.beam / 2), `a post at each end of the wall, got ${xs}`);
    for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] <= TIMBER.bayMax + 1e-6, 'no bay wider than bayMax');
    assert.ok(posts.every(x => near(x.h[0], (H - 2 * TIMBER.beam) / 2)), 'the posts stand between sill and plate');
    assert.equal(s.filter(slanted).length, 0);
  });
  test('braces: one per solid bay, leaning one way then the other; cross: two per bay', () => {
    const { b } = house(1);
    b.timber = { pattern: 'braces', groundFloor: true };
    const H = b.niveaux[0].hauteur;
    const braces = south(timberBoxes(b), 0, H).filter(slanted).sort((p, q) => p.c[0] - q.c[0]);
    assert.equal(braces.length, 4);
    const lean = braces.map(x => Math.sign(x.ax[0] * x.ax[1]));
    for (let i = 1; i < lean.length; i++) assert.equal(lean[i], -lean[i - 1], 'neighbours lean opposite ways');
    b.timber = { pattern: 'cross', groundFloor: true };
    assert.equal(south(timberBoxes(b), 0, H).filter(slanted).length, 8);
  });
  test('a window: a post on each side, a lintel over it, a rail under it, no brace across it', () => {
    const { b } = house(1, [0.5]);
    b.timber = { pattern: 'braces', groundFloor: true };
    const H = b.niveaux[0].hauteur, s = south(timberBoxes(b), 0, H);
    const posts = s.filter(vertical).map(x => Math.round(x.c[0] * 1000) / 1000);
    assert.ok(posts.includes(2.5 - TIMBER.beam / 2) && posts.includes(3.5 + TIMBER.beam / 2), JSON.stringify(posts));
    const short = s.filter(x => level(x) && near(x.h[0], 0.5));
    assert.deepEqual(short.map(x => Math.round(x.c[1] * 1000) / 1000).sort((p, q) => p - q), [0.9 - TIMBER.beam / 2, 2.1 + TIMBER.beam / 2].map(v => Math.round(v * 1000) / 1000));
    assert.ok(s.filter(slanted).every(x => x.c[0] < 2.5 || x.c[0] > 3.5), 'no brace in front of the window');
    assert.ok(s.filter(slanted).length >= 2);
  });
  test('a door has a lintel and no rail; a passage is left alone', () => {
    const { b } = house(1);
    const wall = b.murs.find(m => m.a.z === D && m.b.z === D);
    ajouterOuverture(b, wall.id, 0.5, { type: 'porte', largeur: 0.9, hauteur: 2.05, y: 0 });
    b.timber = { pattern: 'posts', groundFloor: true };
    const short = timberBoxes(b).filter(x => x.c[2] > D && level(x) && near(x.h[0], 0.45));
    assert.equal(short.length, 1);
    assert.ok(near(short[0].c[1], 2.05 + TIMBER.beam / 2));
    const open = house(1).b, solid = house(1).b;
    ajouterOuverture(open, open.murs.find(m => m.a.z === D && m.b.z === D).id, 0.5, { type: 'passage', largeur: 0.9, hauteur: 2.05, y: 0 });
    open.timber = solid.timber = { pattern: 'posts', groundFloor: true };
    assert.equal(timberBoxes(open).length, timberBoxes(solid).length, 'a passage adds no post nor lintel');
  });
  test('a bay narrower than bayMin is not braced; a wall shorter than two beams is not framed', () => {
    const { b } = house(1, [0.2, 0.45]);
    b.timber = { pattern: 'braces', groundFloor: true };
    // The south wall runs from x = 6 to x = 0: the windows span x 4.3–5.3 and 2.8–3.8, 34 cm between their posts
    // (less than bayMin), and 54 cm are left between the first one's post and the wall's end.
    const s = south(timberBoxes(b), 0, b.niveaux[0].hauteur);
    assert.ok(s.filter(slanted).every(x => x.c[0] < 2.8));
    assert.equal(s.filter(x => vertical(x) && x.c[0] > 3.8 && x.c[0] < 4.3).length, 2, 'the two windows keep their posts');
    const tiny = creerBatiment('Essai', fr);
    ajouterMur(tiny, 'n0', { x: 0, z: 0 }, { x: 0.3, z: 0 }, 0.25);
    tiny.timber = { groundFloor: true };
    assert.deepEqual(timberBoxes(tiny), []);
  });
  test('every beam lies OUTSIDE its wall, proud by 3.5 cm, its back sunk 1.5 cm in (never in the wall\'s own face)', () => {
    const { b } = house(1);
    b.timber = { pattern: 'cross', groundFloor: true };
    for (const x of south(timberBoxes(b), 0, b.niveaux[0].hauteur)) {
      assert.deepEqual(x.az.map(v => Math.round(v)), [0, 0, 1], 'out of the south wall');
      const back = x.c[2] - x.h[2], front = x.c[2] + x.h[2], face = D + 0.125;
      assert.ok(near(back, face - TIMBER.sunk), `back ${back}`);
      assert.ok(near(front, face + TIMBER.proud - TIMBER.sunk), `front ${front}`);
      assert.ok(near(x.h[1], TIMBER.beam / 2));
      assert.ok(near(Math.hypot(...x.ax), 1) && near(Math.hypot(...x.ay), 1));
      assert.ok(near(x.ax[0] * x.ay[0] + x.ax[1] * x.ay[1] + x.ax[2] * x.ay[2], 0), 'the beam\'s two axes are square');
    }
  });
});

describe('the boxes as one geometry', () => {
  /** Six times the signed volume enclosed by the triangles: positive when they are wound outwards. */
  const volume6 = (g) => {
    let v = 0;
    const p = (i) => [g.positions[i * 3], g.positions[i * 3 + 1], g.positions[i * 3 + 2]];
    for (let f = 0; f < g.indices.length; f += 3) {
      const [a, b, c] = [p(g.indices[f]), p(g.indices[f + 1]), p(g.indices[f + 2])];
      v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    return v;
  };
  test('8 vertices and 12 triangles a box, wound OUTWARDS whichever way its axes turn (seen: beams drawn inside out)', () => {
    const right = { c: [1, 2, 3], ax: [1, 0, 0], ay: [0, 1, 0], az: [0, 0, 1], h: [2, 0.5, 0.25] };
    const left = { ...right, az: [0, 0, -1] };
    for (const box of [right, left]) {
      const g = orientedBoxesGeometry([box]);
      assert.equal(g.positions.length, 24);
      assert.equal(g.indices.length, 36);
      assert.ok(near(volume6(g), 6 * 4 * 1 * 0.5, 1e-4), `volume ${volume6(g) / 6}`);
    }
    const both = orientedBoxesGeometry([right, left]);
    assert.equal(both.count, 2);
    assert.ok(Math.max(...both.indices.slice(36)) === 15 && Math.min(...both.indices.slice(36)) === 8);
  });
  test('the corners are the centre plus or minus each half size along each axis', () => {
    const g = orientedBoxesGeometry([{ c: [10, 0, 0], ax: [0, 1, 0], ay: [-1, 0, 0], az: [0, 0, 1], h: [3, 1, 0.5] }]);
    const xs = [], ys = [], zs = [];
    for (let i = 0; i < 8; i++) { xs.push(g.positions[i * 3]); ys.push(g.positions[i * 3 + 1]); zs.push(g.positions[i * 3 + 2]); }
    assert.deepEqual([Math.min(...xs), Math.max(...xs)], [9, 11]);
    assert.deepEqual([Math.min(...ys), Math.max(...ys)], [-3, 3]);
    assert.deepEqual([Math.min(...zs), Math.max(...zs)], [-0.5, 0.5]);
  });
  test('every beam of a real house is wound outwards', () => {
    const { b } = house(2, [0.3, 0.7]);
    b.timber = { pattern: 'cross', groundFloor: true };
    const boxes = timberBoxes(b);
    for (const box of boxes) assert.ok(volume6(orientedBoxesGeometry([box])) > 0);
  });
});

describe('drawn', () => {
  const meshes = (b) => { const list = []; construireBatiment3D(THREE, b, materiauxBatiment3D(THREE)).traverse(m => { if (m.isMesh && m.userData.colombages) list.push(m); }); return list; };
  test('ONE mesh for the whole framing, counting its beams, in the wood\'s colour', () => {
    const { b } = house(3, [0.5]);
    b.timber = { pattern: 'braces', colour: '#336699' };
    const list = meshes(b);
    assert.equal(list.length, 1);
    assert.equal(list[0].userData.colombages, timberBoxes(b).length);
    assert.equal(list[0].geometry.index.count, list[0].userData.colombages * 36);
    assert.equal('#' + list[0].material.color.getHexString(), '#336699');
  });
  test('no mesh without `timber`, nor when only the bare ground floor exists', () => {
    assert.equal(meshes(house(2).b).length, 0);
    const count = (b) => { let n = 0; construireBatiment3D(THREE, b, materiauxBatiment3D(THREE)).traverse(m => { if (m.isMesh) n++; }); return n; };
    const { b } = house(1);
    b.timber = {};
    assert.equal(count(b), count(house(1).b), 'not even an empty mesh');
  });
});
