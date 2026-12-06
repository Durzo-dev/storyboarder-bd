// Covers src/balconies.js (a balcony belongs to an opening: single or running, its depth, its railing; which
// balconies a building has, from where to where, how running ones join; never on the ground floor; the opening
// behind goes down to the floor; « Apply »; the boxes of a balcony and all the bars as one geometry) and how they
// are drawn (src/batiment-3d.js: one mesh per matter for the whole building; the cost measured on a block).
// Excludes: the form's clicks (tests/app/trim.test.mjs) and how a balcony looks (screenshots).

import './helpers/dom-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import * as THREE from '../node_modules/three/build/three.module.js';
import { sourceSansCommentaires } from './helpers/source.mjs';
import { BALCONY, BALCONY_KINDS, RAILINGS, RAILING_COLOURS, takesBalcony, balconyOf, balconyFields, balconyAllowed, withBalcony,
  balconiesOf, balconyBoxes, boxesGeometry, applyBalcony, runOf, setRunBalcony } from '../src/balconies.js';
import { creerBatiment, normaliserBatiment } from '../src/batiment.js';
import { ajouterMur } from '../src/batiment-trace.js';
import { ajouterEtage } from '../src/batiment-niveaux.js';
import { actualiserPieces } from '../src/batiment-pieces.js';
import { ajouterOuverture, modifierOuverture } from '../src/batiment-ouvertures.js';
import { construireBatiment3D, materiauxBatiment3D } from '../src/batiment-3d.js';

const fr = (en, f) => f;
const source = (f) => sourceSansCommentaires(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const BARS = { kind: 'running', depth: 0.9, railing: 'bars', colour: RAILING_COLOURS.bars };

/**
 * A block of `levels` levels, 12 × 7 m: on each, four windows on the south facade (z = 7), two on the east, two
 * on the north, one on the west. Returns the building and, per level, its openings by facade.
 */
function block(levels = 2, { size = [12, 7] } = {}){
  const b = creerBatiment('Essai', fr);
  const [W, D] = size;
  const pts = [{ x: 0, z: 0 }, { x: W, z: 0 }, { x: W, z: D }, { x: 0, z: D }];
  const ids = ['n0'];
  while (ids.length < levels) ids.push(ajouterEtage(b, fr).id);
  const byLevel = ids.map(id => {
    for (let i = 0; i < 4; i++) ajouterMur(b, id, pts[i], pts[(i + 1) % 4], 0.25);
    actualiserPieces(b, id, fr);
    const walls = b.murs.filter(m => m.niveauId === id);
    const wall = { south: walls.find(m => m.a.z === D && m.b.z === D), east: walls.find(m => m.a.x === W && m.b.x === W),
      north: walls.find(m => m.a.z === 0 && m.b.z === 0), west: walls.find(m => m.a.x === 0 && m.b.x === 0) };
    const add = (w, le, type = 'fenetre') => ajouterOuverture(b, w.id, le, type === 'fenetre' ? { type, largeur: 1.1, hauteur: 1.4, y: 0.9 } : { type, largeur: 0.9, hauteur: 2.05, y: 0 }).ouverture;
    return { id, wall, south: [0.12, 0.37, 0.63, 0.88].map(le => add(wall.south, le)), east: [0.3, 0.7].map(le => add(wall.east, le)),
      north: [0.25, 0.75].map(le => add(wall.north, le)), west: [add(wall.west, 0.5)] };
  });
  const set = (o, balcony) => { const r = modifierOuverture(b, o.id, withBalcony(o, balcony)); assert.ok(r.ok, JSON.stringify(r)); };
  return { b, byLevel, set };
}
const onWall = (list, wall) => list.filter(x => x.murId === wall.id);

describe('a running balcony is ONE balcony: its depth, railing and colour are set on all the openings that share it', () => {
  test('the openings that share it: the neighbours of the same wall, all running; cut by one that is not', () => {
    const { b, byLevel, set } = block(2);
    const [s0, s1, s2, s3] = byLevel[1].south;
    for (const o of [s0, s1, s3]) set(o, BARS);
    const ids = (o) => runOf(b, o.id).map(x => x.id);
    assert.deepEqual(ids(s0), [s0.id, s1.id]);
    assert.deepEqual(ids(s1), [s0.id, s1.id], 'whichever of them is asked');
    assert.deepEqual(ids(s3), [s3.id], 'beyond the one that is not running: its own run');
    assert.deepEqual(ids(s2), [s2.id], 'no balcony: itself alone');
    set(s2, { ...BARS, kind: 'single' });
    assert.deepEqual(ids(s2), [s2.id], 'a balcony of its own: itself alone');
    assert.deepEqual(runOf(b, 'unknown'), []);
  });

  test('set from ANY of them, the whole balcony changes (it was drawn with the first opening only)', () => {
    const { b, byLevel, set } = block(2);
    const [s0, s1, s2] = byLevel[1].south;
    for (const o of [s0, s1, s2]) set(o, BARS);
    const drawn = () => { const run = balconiesOf(b).find(x => x.murId === byLevel[1].wall.south.id); return [run.railing, run.depth, run.colour]; };
    assert.deepEqual(drawn(), ['bars', 0.9, RAILING_COLOURS.bars]);
    // From the LAST opening of the run, then from the middle one.
    assert.equal(setRunBalcony(b, s2.id, { railing: 'glass', colour: RAILING_COLOURS.glass }), 3);
    assert.equal(drawn()[0], 'glass');
    assert.equal(setRunBalcony(b, s1.id, { depth: 1.5 }), 3);
    assert.equal(setRunBalcony(b, s0.id, { colour: '#884422' }), 3);
    assert.deepEqual(drawn(), ['glass', 1.5, '#884422']);
    // Every opening of the run says the same: the form of any of them shows what is drawn.
    for (const o of [s0, s1, s2]) assert.deepEqual(balconyOf(b.ouvertures.find(x => x.id === o.id)), { kind: 'running', depth: 1.5, railing: 'glass', colour: '#884422' });
    // The other level and the other walls are left alone.
    assert.ok(b.ouvertures.filter(x => ![s0.id, s1.id, s2.id].includes(x.id)).every(x => x.railing !== 'glass'));
  });

  test('all round a level, the balcony is one: set from the south, the north follows', () => {
    const { b, byLevel, set } = block(2);
    const all = [...byLevel[1].south, ...byLevel[1].east, ...byLevel[1].north, ...byLevel[1].west];
    for (const o of all) set(o, BARS);
    assert.equal(runOf(b, byLevel[1].south[0].id).length, all.length);
    assert.equal(setRunBalcony(b, byLevel[1].south[0].id, { railing: 'wall', colour: RAILING_COLOURS.wall }), all.length);
    assert.ok(balconiesOf(b).every(x => x.railing === 'wall'), 'every side of the level');
  });

  test('the form writes through it for a running balcony, in one undo step; the kind stays its own', () => {
    const ui = source('src/batiment-editeur-ui.js');
    assert.ok(ui.includes("const poser = (plus) => (v.id && balcon.kind === 'running' && !('kind' in plus)"));
    assert.ok(ui.includes('? modifier(b => setRunBalcony(b, v.id, plus))'));
  });
});

describe('a balcony belongs to an opening', () => {
  test('two kinds, three railings; windows, doors and bays may have one, a passage not', () => {
    assert.deepEqual([...BALCONY_KINDS], ['single', 'running']);
    assert.deepEqual([...RAILINGS], ['bars', 'wall', 'glass']);
    assert.deepEqual(['fenetre', 'porte', 'baie', 'passage'].map(takesBalcony), [true, true, true, false]);
  });
  test('read from the opening: none by default, 90 cm deep, bars; a depth out of bounds is brought back', () => {
    assert.deepEqual(balconyOf({ type: 'fenetre' }), { kind: 'none', depth: 0.9, railing: 'bars', colour: RAILING_COLOURS.bars });
    assert.deepEqual(balconyOf({ type: 'fenetre', balcony: 'running', balconyDepth: 1.4, railing: 'glass', railingColour: '#445566' }),
      { kind: 'running', depth: 1.4, railing: 'glass', colour: '#445566' });
    assert.equal(balconyOf({ type: 'fenetre', balcony: 'single', balconyDepth: 9 }).depth, BALCONY.depthMax);
    assert.equal(balconyOf({ type: 'fenetre', balcony: 'single', balconyDepth: 0.1 }).depth, BALCONY.depthMin);
    assert.equal(balconyOf({ type: 'fenetre', balcony: 'loggia' }).kind, 'none');
    assert.equal(balconyOf({ type: 'passage', balcony: 'single' }).kind, 'none');
    assert.equal(balconyOf({ type: 'fenetre', railing: 'wall' }).colour, RAILING_COLOURS.wall, 'a parapet\'s own default colour');
  });
  test('written as fields; an unknown kind or railing is refused', () => {
    assert.deepEqual(balconyFields(BARS, 'fenetre'), { balcony: 'running', balconyDepth: 0.9, railing: 'bars', railingColour: RAILING_COLOURS.bars });
    assert.equal(balconyFields({ ...BARS, kind: 'none' }, 'fenetre').balcony, false);
    assert.deepEqual(balconyFields(BARS, 'passage'), {});
    assert.throws(() => balconyFields({ ...BARS, kind: 'loggia' }, 'fenetre'), /unknown kind/);
    assert.throws(() => balconyFields({ ...BARS, railing: 'rope' }, 'fenetre'), /unknown railing/);
  });
  test('⚠️ the opening behind a balcony goes down to the floor, its top kept, and remembers the sill it had', () => {
    const o = { type: 'fenetre', y: 0.9, hauteur: 1.4, largeur: 1.1 };
    const f = withBalcony(o, BARS);
    assert.deepEqual([f.y, f.hauteur, f.sillBefore], [0, 2.3, 0.9]);
    const door = withBalcony({ type: 'porte', y: 0, hauteur: 2.05 }, BARS);
    assert.ok(!('y' in door) && !('hauteur' in door) && !('sillBefore' in door), 'already on the floor: nothing to remember');
    // From one kind to the other, the sill remembered is not written over (the opening is on the floor by then).
    assert.ok(!('sillBefore' in withBalcony({ ...o, ...f }, { ...BARS, kind: 'single' })));
  });
  test('the balcony taken off, the opening goes back UP to the sill it had, its top kept where it is now (asked)', () => {
    const o = { type: 'fenetre', y: 0.9, hauteur: 1.4, largeur: 1.1 };
    const on = { ...o, ...withBalcony(o, BARS) };
    const off = withBalcony(on, { ...BARS, kind: 'none' });
    assert.deepEqual([off.balcony, off.y, off.hauteur, off.sillBefore], [false, 0.9, 1.4, undefined]);
    // Made taller meanwhile: its top stays where the user put it.
    assert.deepEqual([0.9, 1.6], (({ y, hauteur }) => [y, hauteur])(withBalcony({ ...on, hauteur: 2.5 }, { ...BARS, kind: 'none' })));
    // Moved off the floor by hand meanwhile: it is the user's own, left alone, the memory dropped.
    const moved = withBalcony({ ...on, y: 0.3 }, { ...BARS, kind: 'none' });
    assert.ok(!('y' in moved) && !('hauteur' in moved) && 'sillBefore' in moved && moved.sillBefore === undefined);
    // Made so low that nothing of it would be left above its former sill: left alone.
    const low = withBalcony({ ...on, hauteur: 1 }, { ...BARS, kind: 'none' });
    assert.ok(!('y' in low) && !('hauteur' in low));
    // One that never had a balcony, or was on the floor before it: nothing to go back to.
    assert.ok(!('y' in withBalcony(o, { ...BARS, kind: 'none' })) && !('sillBefore' in withBalcony(o, { ...BARS, kind: 'none' })));
    assert.ok(!('y' in withBalcony({ type: 'porte', y: 0, hauteur: 2.05, balcony: 'single' }, { ...BARS, kind: 'none' })));
  });
  test('in a building: on then off as the form writes it, then by « Apply »; read again in between, it still goes back up', () => {
    const { b, byLevel, set } = block(2);
    const o = byLevel[1].south[0], before = [o.y, o.hauteur];
    assert.ok(before[0] > 0);
    set(o, BARS);
    assert.deepEqual([o.y, o.sillBefore], [0, before[0]]);
    const { batiment } = normaliserBatiment(JSON.parse(JSON.stringify(b)), fr);
    const again = batiment.ouvertures.find(x => x.id === o.id);
    assert.ok(modifierOuverture(batiment, again.id, withBalcony(again, { ...BARS, kind: 'none' })).ok);
    assert.deepEqual([again.y, again.hauteur, again.sillBefore, 'sillBefore' in JSON.parse(JSON.stringify(again))], [...before, undefined, false]);
    // « Apply » with no balcony takes them all off the level: each goes back up.
    for (const x of byLevel[1].south) set(x, BARS);
    assert.ok(applyBalcony(b, { ...BARS, kind: 'none' }, byLevel[1].id) >= 4);
    assert.ok(byLevel[1].south.every(x => x.y === before[0] && x.hauteur === before[1] && !x.balcony));
    assert.equal(balconiesOf(b).length, 0);
  });
  test('the building read again keeps its balconies', () => {
    const { b, byLevel, set } = block(2);
    set(byLevel[1].south[0], { ...BARS, kind: 'single', railing: 'glass', depth: 1.2 });
    const { batiment } = normaliserBatiment(JSON.parse(JSON.stringify(b)), fr);
    assert.deepEqual(balconyOf(batiment.ouvertures.find(o => o.id === byLevel[1].south[0].id)), { kind: 'single', depth: 1.2, railing: 'glass', colour: RAILING_COLOURS.bars });
    assert.equal(balconiesOf(batiment).length, 1);
  });
});

describe('never on the ground floor, nor between two rooms', () => {
  test('refused on the ground floor, allowed above; an opening to lay asks its level', () => {
    const { b, byLevel } = block(2);
    assert.equal(balconyAllowed(b, byLevel[0].south[0]), false);
    assert.equal(balconyAllowed(b, byLevel[1].south[0]), true);
    assert.equal(balconyAllowed(b, { type: 'fenetre' }, b.niveaux.find(n => n.id === 'n0')), false);
    assert.equal(balconyAllowed(b, { type: 'fenetre' }, b.niveaux.find(n => n.id === byLevel[1].id)), true);
    assert.equal(balconyAllowed(b, { type: 'passage', murId: byLevel[1].wall.south.id, le: 0.5 }), false);
  });
  test('a ground-floor opening that says « balcony » has none drawn (a file from elsewhere)', () => {
    const { b, byLevel } = block(2);
    Object.assign(byLevel[0].south[0], balconyFields(BARS, 'fenetre'));
    assert.deepEqual(balconiesOf(b), []);
  });
  test('a door between two rooms upstairs: no balcony', () => {
    const { b, byLevel } = block(2);
    const up = byLevel[1].id;
    ajouterMur(b, up, { x: 6, z: 0 }, { x: 6, z: 7 }, 0.1);
    actualiserPieces(b, up, fr);
    const inner = b.murs.find(m => m.niveauId === up && near(m.a.x, 6) && near(m.b.x, 6));
    const door = ajouterOuverture(b, inner.id, 0.5, { type: 'porte', largeur: 0.9, hauteur: 2.05, y: 0 }).ouverture;
    assert.equal(balconyAllowed(b, door), false);
    Object.assign(door, balconyFields(BARS, 'porte'));
    assert.equal(balconiesOf(b).length, 0);
  });
});

describe('which balconies, from where to where', () => {
  test('single: the opening\'s width and 20 cm more on each side, 90 cm deep, on the outside of its wall', () => {
    const { b, byLevel, set } = block(2);
    const o = byLevel[1].south[1];
    set(o, { ...BARS, kind: 'single' });
    const [bal] = balconiesOf(b);
    assert.ok(near(bal.to - bal.from, o.largeur + 2 * BALCONY.margin));
    assert.ok(near((bal.from + bal.to) / 2, o.le * 12));
    assert.equal(bal.depth, 0.9);
    assert.ok(near(bal.n.x, 0) && near(bal.n.z, 1), 'the south facade looks to +z');
    assert.equal(bal.elevation, b.niveaux.find(n => n.id === byLevel[1].id).elevation);
    assert.deepEqual([bal.closedStart, bal.closedEnd], [true, true]);
  });
  test('⚠️ neighbours of the same wall, all « running »: ONE balcony from the first to the last', () => {
    const { b, byLevel, set } = block(2);
    const [w1, w2, w3] = byLevel[1].south;
    for (const o of [w1, w2, w3]) set(o, BARS);
    const list = balconiesOf(b);
    assert.equal(list.length, 1);
    const [from, to] = [Math.min(w1.le, w3.le), Math.max(w1.le, w3.le)].map(le => le * 12);
    assert.ok(near(list[0].from, from - w1.largeur / 2 - BALCONY.margin) && near(list[0].to, to + w3.largeur / 2 + BALCONY.margin), JSON.stringify(list[0]));
  });
  test('⚠️ unticking the one in the middle cuts it in two; a single between two runs too', () => {
    const { b, byLevel, set } = block(2);
    const s = byLevel[1].south.slice().sort((p, q) => p.le - q.le);
    for (const o of s) set(o, BARS);
    // Not every opening of the level is running (the other facades have none): four windows, one balcony.
    assert.equal(onWall(balconiesOf(b), byLevel[1].wall.south).length, 1);
    set(s[1], { ...BARS, kind: 'none' });
    const cut = onWall(balconiesOf(b), byLevel[1].wall.south).sort((p, q) => p.from - q.from);
    assert.equal(cut.length, 2, 'the first alone, the last two together');
    assert.ok(cut[0].to < s[1].le * 12 - s[1].largeur / 2 && cut[1].from > s[1].le * 12 + s[1].largeur / 2, 'neither reaches the window in between');
    set(s[1], { ...BARS, kind: 'single' });
    assert.equal(onWall(balconiesOf(b), byLevel[1].wall.south).length, 3, 'a single one between two runs is its own');
  });
  test('a run takes the depth and railing of its first opening; it never passes the wall\'s ends', () => {
    const { b, byLevel, set } = block(2);
    const s = byLevel[1].south.slice().sort((p, q) => p.le - q.le);
    set(s[0], { ...BARS, depth: 1.5, railing: 'glass' });
    set(s[1], BARS);
    const [bal] = balconiesOf(b);
    assert.deepEqual([bal.depth, bal.railing], [1.5, 'glass']);
    const narrow = block(2, { size: [3, 7] });
    narrow.b.ouvertures = narrow.b.ouvertures.filter(o => o.murId !== narrow.byLevel[1].wall.south.id);
    const o = ajouterOuverture(narrow.b, narrow.byLevel[1].wall.south.id, 0.3, { type: 'fenetre', largeur: 1.1, hauteur: 1.4, y: 0.9 }).ouverture;
    narrow.set(o, { ...BARS, kind: 'single' });
    const [edge] = onWall(balconiesOf(narrow.b), narrow.byLevel[1].wall.south);
    assert.ok(edge.from >= 0 && edge.to <= 3, JSON.stringify([edge.from, edge.to]));
  });
});

describe('⚠️ every opening of the level « running »: the balcony runs to the walls\' ends and round the corners', () => {
  const allRound = () => { const x = block(2); const l = x.byLevel[1]; for (const o of [...l.south, ...l.east, ...l.north, ...l.west]) x.set(o, BARS); return x; };
  test('one balcony per facade, the whole wall long', () => {
    const { b, byLevel } = allRound();
    const list = balconiesOf(b);
    assert.equal(list.length, 4);
    for (const bal of list) { const w = b.murs.find(m => m.id === bal.murId), L = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z); assert.ok(bal.from <= 1e-9 && bal.to >= L - 1e-9, `${bal.murId}: ${bal.from} to ${bal.to} of ${L}`); }
    assert.ok(byLevel[1]);
  });
  test('at each of the four corners ONE of the two goes round (its depth more), the other stops, open: no slab twice', () => {
    const { b } = allRound();
    const list = balconiesOf(b);
    let extended = 0, open = 0;
    for (const bal of list) {
      const w = b.murs.find(m => m.id === bal.murId), L = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
      for (const [past, closed] of [[-bal.from, bal.closedStart], [bal.to - L, bal.closedEnd]]) {
        if (near(past, bal.depth)) { extended++; assert.equal(closed, true, 'the one that goes round closes the corner'); }
        else { assert.ok(near(past, 0)); assert.equal(closed, false, 'the one that stops is open on the other'); open++; }
      }
    }
    assert.deepEqual([extended, open], [4, 4]);
    // The slabs: their areas add up to the ring round the building (12 × 7, 0.9 deep), each corner once.
    const area = list.reduce((s, bal) => s + (bal.to - bal.from) * bal.depth, 0);
    assert.ok(near(area, 2 * (12 + 7) * 0.9 + 4 * 0.9 * 0.9, 1e-6), `${area} m²`);
  });
  test('one opening of the level left out: back to runs between openings, no corner', () => {
    const { b, byLevel, set } = allRound();
    set(byLevel[1].west[0], { ...BARS, kind: 'none' });
    const list = balconiesOf(b);
    assert.equal(list.length, 3);
    for (const bal of list) { assert.ok(bal.from >= 0); assert.deepEqual([bal.closedStart, bal.closedEnd], [true, true]); }
  });
});

describe('« Apply »', () => {
  test('to the whole building: every facade opening above the ground floor; the ground floor is spared', () => {
    const { b, byLevel } = block(3);
    const n = applyBalcony(b, BARS, null);
    assert.equal(n, 18, 'nine openings on each of the two upper levels');
    assert.ok(byLevel[0].south.every(o => !o.balcony), 'the ground floor');
    assert.ok(byLevel[2].south.every(o => o.balcony === 'running' && o.y === 0), 'down to the floor');
    assert.equal(applyBalcony(b, BARS, null), 0, 'already so: nothing changes');
  });
  test('to one level; and taken off again, on the ground floor too (a file from elsewhere)', () => {
    const { b, byLevel } = block(3);
    assert.equal(applyBalcony(b, BARS, byLevel[1].id), 9);
    assert.ok(byLevel[2].south.every(o => !o.balcony));
    assert.equal(applyBalcony(b, { ...BARS, kind: 'none' }, byLevel[1].id), 9);
    assert.equal(balconiesOf(b).length, 0);
  });
});

describe('the boxes of a balcony', () => {
  const bal = (extra = {}) => ({ a: { x: 0, z: 7 }, u: { x: 1, z: 0 }, n: { x: 0, z: 1 }, from: 2, to: 4.2, depth: 0.9, railing: 'bars', colour: '#2b2b2e', elevation: 3, closedStart: true, closedEnd: true, ...extra });
  const parts = (boxes) => boxes.reduce((m, x) => { m[x.part] = (m[x.part] || 0) + 1; return m; }, {});
  test('the slab: 15 cm thick, its top at the level\'s floor, as long and deep as the balcony', () => {
    const slab = balconyBoxes(bal()).find(x => x.part === 'slab');
    assert.deepEqual(slab.h.map(v => Math.round(v * 2000) / 1000), [2.2, 0.15, 0.9]);
    assert.ok(near(slab.c[1] + slab.h[1], 3), 'its top is the floor');
    assert.ok(near(slab.c[0], 3.1) && near(slab.c[2], 7.45));
  });
  test('bars: a top and a bottom rail on the front and both ends, a bar every 11 cm at most, 1 m high', () => {
    const boxes = balconyBoxes(bal());
    const p = parts(boxes);
    assert.equal(p.rail, 6);
    assert.equal(p.bar, (Math.ceil(2.2 / 0.11) + 1) + 2 * (Math.ceil(0.86 / 0.11) + 1), 'the front and the two ends');
    const top = Math.max(...boxes.map(x => x.c[1] + x.h[1]));
    assert.ok(near(top, 3 + BALCONY.railing), `the railing's top at ${top}`);
    const front = boxes.filter(x => x.part === 'bar').map(x => x.c[0]).sort((a, c) => a - c);
    let widest = 0; for (let i = 1; i < front.length; i++) widest = Math.max(widest, front[i] - front[i - 1]);
    assert.ok(widest <= BALCONY.barGap + 1e-9, `${widest} m between two bars`);
  });
  test('an end that meets another balcony is open: no rail nor bar there', () => {
    const open = parts(balconyBoxes(bal({ closedEnd: false })));
    assert.equal(open.rail, 4);
    assert.equal(parts(balconyBoxes(bal({ closedStart: false, closedEnd: false }))).rail, 2);
  });
  test('a parapet: three solid pieces; glass: a pane under a top rail, three times', () => {
    assert.deepEqual(parts(balconyBoxes(bal({ railing: 'wall' }))), { slab: 1, parapet: 3 });
    assert.deepEqual(parts(balconyBoxes(bal({ railing: 'glass' }))), { slab: 1, rail: 3, glass: 3 });
  });
  test('boxesGeometry: 8 vertices and 12 triangles a box, wound outwards whichever side the wall looks out', () => {
    const outward = (b0) => {
      const g = boxesGeometry([b0]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
      geo.setIndex(new THREE.BufferAttribute(g.indices, 1));
      // The signed volume of a closed mesh wound outwards is positive.
      let v = 0; const P = (i) => new THREE.Vector3().fromBufferAttribute(geo.attributes.position, i);
      for (let i = 0; i < g.indices.length; i += 3) v += P(g.indices[i]).dot(P(g.indices[i + 1]).cross(P(g.indices[i + 2]))) / 6;
      return v;
    };
    const one = { c: [5, 2, 5], h: [1, 0.5, 0.25], u: { x: 1, z: 0 }, n: { x: 0, z: 1 } };
    assert.ok(near(outward(one), 1, 1e-5), `volume ${outward(one)}`);
    assert.ok(near(outward({ ...one, n: { x: 0, z: -1 } }), 1, 1e-5), 'the other side');
    assert.equal(boxesGeometry([one, one]).positions.length, 48);
  });
});

describe('drawn, and what it costs', () => {
  const tris = (g) => { let n = 0; g.traverse(m => { if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; }); return n; };
  test('⚠️ one mesh per matter for the whole building: all the bars of all the balconies together', () => {
    const { b } = block(4);
    applyBalcony(b, BARS, null);
    const g = construireBatiment3D(THREE, b, materiauxBatiment3D(THREE));
    const meshes = []; g.traverse(m => { if (m.isMesh && m.userData.balcons) meshes.push(m); });
    assert.equal(meshes.length, 2, 'the slabs, and every rail and bar');
    assert.ok(Math.max(...meshes.map(m => m.userData.balcons)) > 1000, 'over a thousand bars in one mesh');
  });
  test('a block of 4 levels with a running balcony round each upper one: measured', () => {
    const bare = block(4).b, dressed = block(4).b;
    applyBalcony(dressed, BARS, null);
    const mats = materiauxBatiment3D(THREE);
    const time = (b) => { const t0 = performance.now(); const g = construireBatiment3D(THREE, b, mats); return [performance.now() - t0, tris(g)]; };
    time(bare); time(dressed);
    const [t0, n0] = time(bare), [t1, n1] = time(dressed);
    // Real values: 3 balconies round a 12 × 7 m block (125 m of railing, some 1 150 bars): 15 570 triangles more
    // (19 510 against 3 940), 5 ms more to build (9.8 ms against 5.0). A box mesh per bar would be 1 150 meshes.
    assert.ok(n1 - n0 > 10000 && n1 - n0 < 20000, `${n1 - n0} triangles more (${n0} → ${n1})`);
    assert.ok(t1 < 250, `${t1.toFixed(1)} ms (bare: ${t0.toFixed(1)} ms)`);
  });
  test('a building cut at a level shows the balconies up to it only', () => {
    const { b, byLevel } = block(3);
    applyBalcony(b, BARS, null);
    const count = (opts) => { let n = 0; construireBatiment3D(THREE, b, materiauxBatiment3D(THREE), opts).traverse(m => { if (m.isMesh && m.userData.balcons) n += m.userData.balcons; }); return n; };
    assert.ok(count({ jusquA: byLevel[1].id }) < count({}));
    assert.equal(count({ jusquA: 'n0' }), 0);
  });
});

describe('the form', () => {
  const ui = source('src/batiment-editeur-ui.js');
  test('in the trim: « Balcony: None / Single / Running », then its depth, its railing and the railing\'s colour', () => {
    assert.ok(ui.includes("[['none', tr('None', 'Aucun')], ['single', tr('Single', 'Individuel')], ['running', tr('Running', 'Filant')]], balcon.kind, 'kind');"));
    assert.ok(ui.includes("{ bars: tr('Bars', 'Barreaux'), wall: tr('Solid wall', 'Muret plein'), glass: tr('Glass', 'Vitré') }[r]"));
    assert.ok(ui.includes("i.dataset.cle = 'balconyDepth';") && ui.includes("c.dataset.cle = 'railingColour';"));
  });
  test('refused on the ground floor: the choices greyed, the reason in their tooltip; « None » stays', () => {
    assert.ok(ui.includes("b.disabled = !actif || (!permis && val !== 'none');"));
    assert.ok(ui.includes("tr('No balcony on the ground floor', 'Pas de balcon au rez-de-chaussée')"));
  });
  test('choosing a balcony writes it with the opening brought down to the floor; « Apply » takes it with the trim, in one step', () => {
    assert.ok(ui.includes(': changer(withBalcony(v, { ...balcon, ...plus })));'));
    assert.ok(ui.includes('const faire = (b) => applyTrim(b, trim, niveauId) + (balcon ? applyBalcony(b, balcon, niveauId) : 0);'));
    const body = ui.slice(ui.indexOf('function appliquerLHabillage('), ui.indexOf('function sectionHabillage('));
    assert.equal(body.match(/modifier\(/g).length, 1);
  });
});
