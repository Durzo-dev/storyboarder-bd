/**
 * src/balconies.js: BALCONIES. A balcony belongs to an opening (there is none without one): it is set in the
 * opening's trim (opening-trim.js). Pure.
 *
 * Saved on the opening: `balcony` ('single' or 'running'; absent: none), `balconyDepth` (m), `railing`
 * ('bars', 'wall' or 'glass') and `railingColour`.
 *
 *   - 'single': its own balcony, the opening's width and BALCONY.margin more on each side;
 *   - 'running': NEIGHBOURING openings of the same wall and level that are all 'running' share ONE balcony, from
 *     the first to the last (and the margin beyond); an opening between them that is not 'running' cuts it in two.
 *     When EVERY opening of the level's facades is 'running', the balcony runs to the walls' ends and round the
 *     corners.
 *
 * Never on the ground floor, nor on a wall between two rooms. The opening behind a balcony goes down to the
 * floor (a French window): `withBalcony` gives the fields that make it so, and keeps the sill it had in
 * `sillBefore` (m): the balcony taken off, the opening goes back up to it (asked).
 *
 * The decisions are here (which balconies a building has, from where to where, the boxes of their slabs and
 * railings); batiment-3d.js makes the meshes.
 */
import { outsideOf } from './opening-trim.js';
import { formesDesPieces } from './batiment-pieces.js';
import { modifierOuverture } from './batiment-ouvertures.js';

/** The kinds of balcony an opening may ask for, and the railings. */
export const BALCONY_KINDS = Object.freeze(['single', 'running']);
export const RAILINGS = Object.freeze(['bars', 'wall', 'glass']);
/**
 * A balcony's sizes (m): its default depth and the depths allowed, its slab's thickness, its railing's height,
 * what it passes the opening by on each side, a bar every `barGap`, a bar's side, a rail's side, a parapet's
 * thickness.
 */
export const BALCONY = Object.freeze({ depth: 0.9, depthMin: 0.4, depthMax: 3, slab: 0.15, railing: 1, margin: 0.2,
  barGap: 0.11, bar: 0.02, rail: 0.04, parapet: 0.1 });
/** The colours of a railing that names none: dark iron; a parapet, a pale render. */
export const RAILING_COLOURS = Object.freeze({ bars: '#2b2b2e', wall: '#e6dccb', glass: '#2b2b2e' });
/** The least height (m) an opening must keep when it goes back up to its former sill. */
const OPENING_LEFT = 0.2;
/** The openings that may have a balcony. */
const WITH_BALCONY = ['fenetre', 'porte', 'baie'];
export const takesBalcony = (type) => WITH_BALCONY.includes(type);

/** The balcony an opening asks for: { kind: 'none' | 'single' | 'running', depth, railing, colour }. */
export function balconyOf(o){
  const kind = o && takesBalcony(o.type) && BALCONY_KINDS.includes(o.balcony) ? o.balcony : 'none';
  const railing = o && RAILINGS.includes(o.railing) ? o.railing : 'bars';
  const d = o && Number(o.balconyDepth);
  return {
    kind,
    depth: Number.isFinite(d) && d > 0 ? Math.min(BALCONY.depthMax, Math.max(BALCONY.depthMin, d)) : BALCONY.depth,
    railing,
    colour: (o && typeof o.railingColour === 'string' && o.railingColour) || RAILING_COLOURS[railing],
  };
}

/** The fields that write a balcony on an opening of `type`. Throws on an unknown kind or railing. */
export function balconyFields(balcony, type){
  if (balcony.kind !== 'none' && !BALCONY_KINDS.includes(balcony.kind)) throw new Error(`balconies: unknown kind "${balcony.kind}"`);
  if (!RAILINGS.includes(balcony.railing)) throw new Error(`balconies: unknown railing "${balcony.railing}"`);
  if (!takesBalcony(type)) return {};
  return { balcony: balcony.kind === 'none' ? false : balcony.kind, balconyDepth: balcony.depth, railing: balcony.railing, railingColour: balcony.colour };
}

/** The level of an opening's wall, or null. */
function levelOf(batiment, o){
  const mur = (batiment.murs || []).find(m => m.id === o.murId);
  return mur ? (batiment.niveaux || []).find(n => n.id === mur.niveauId) || null : null;
}

/**
 * May this opening have a balcony? Not on the ground floor nor below (a level whose floor is not above the
 * ground), not between two rooms, not a passage. `level`: the level it is (or will be) on, when it has no wall yet.
 */
export function balconyAllowed(batiment, o, level = null){
  if (!takesBalcony(o.type)) return false;
  const n = level || levelOf(batiment, o);
  if (!n || !(n.elevation > 1e-6)) return false;
  return !o.murId || outsideOf(batiment, o) !== 0;
}

/**
 * The fields that give an opening a balcony (or take it off). With a balcony, the opening goes DOWN TO THE
 * FLOOR, its top kept where it was (`y: 0`, a taller opening).
 */
export function withBalcony(o, balcony){
  const fields = balconyFields(balcony, o.type);
  const mm = (v) => Math.round(v * 1000) / 1000;
  if (fields.balcony && o.y > 0) { fields.sillBefore = o.y; fields.y = 0; fields.hauteur = mm(o.y + o.hauteur); }
  else if (fields.balcony === false && o.sillBefore > 0) {
    // The balcony taken off: the opening goes back UP to the sill it had, its top kept where it is now. Not when
    // it was moved off the floor meanwhile (it is the user's own), nor when nothing of it would be left.
    const height = mm(o.y + o.hauteur - o.sillBefore);
    if (!(o.y > 0) && height >= OPENING_LEFT) { fields.y = o.sillBefore; fields.hauteur = height; }
    fields.sillBefore = undefined;
  }
  return fields;
}

/**
 * THE BALCONIES OF A BUILDING: [{ niveauId, murId, from, to, depth, railing, colour, side, elevation, a, u, n,
 * closedStart, closedEnd }]. `from`, `to`: metres along the wall from its end `a` (they may pass its ends: a
 * corner); `u`: the wall's direction; `n`: its outward normal; `closedStart`, `closedEnd`: whether its railing
 * closes that end (not where it meets another balcony round a corner).
 */
export function balconiesOf(batiment){
  const out = [];
  for (const niveau of batiment.niveaux || []) {
    if (!(niveau.elevation > 1e-6)) continue;
    const shapes = formesDesPieces(batiment, niveau.id);
    const walls = [];
    let every = true, any = false;
    for (const mur of (batiment.murs || []).filter(m => m.niveauId === niveau.id)) {
      const L = Math.hypot(mur.b.x - mur.a.x, mur.b.z - mur.a.z);
      if (!(L > 1e-6)) continue;
      const u = { x: (mur.b.x - mur.a.x) / L, z: (mur.b.z - mur.a.z) / L };
      const openings = (batiment.ouvertures || []).filter(o => o.murId === mur.id).sort((p, q) => p.le - q.le)
        .map(o => ({ o, side: outsideOf(batiment, o, shapes), b: balconyOf(o) }));
      const facade = openings.filter(x => x.side !== 0 && takesBalcony(x.o.type));
      if (facade.length) { any = true; if (!facade.every(x => x.b.kind === 'running')) every = false; }
      walls.push({ mur, L, u, openings, facade });
    }
    const allRound = any && every;
    const level = [];
    for (const w of walls) {
      if (!w.facade.length) continue;
      const side = w.facade[0].side;
      const base = { niveauId: niveau.id, murId: w.mur.id, side, elevation: niveau.elevation, a: { x: w.mur.a.x, z: w.mur.a.z }, u: w.u,
        n: { x: -w.u.z * side, z: w.u.x * side }, closedStart: true, closedEnd: true };
      const span = (x) => [x.o.le * w.L - x.o.largeur / 2 - BALCONY.margin, x.o.le * w.L + x.o.largeur / 2 + BALCONY.margin];
      if (allRound) {
        const first = w.facade[0].b;
        level.push({ ...base, from: 0, to: w.L, depth: first.depth, railing: first.railing, colour: first.colour, whole: true, length: w.L });
        continue;
      }
      // Runs of neighbouring 'running' openings; any other opening of the wall between two of them cuts the run.
      let run = null;
      const close = () => { if (run) { level.push({ ...base, from: Math.max(0, run.from), to: Math.min(w.L, run.to), depth: run.b.depth, railing: run.b.railing, colour: run.b.colour }); run = null; } };
      for (const x of w.openings) {
        const mine = x.side !== 0 && takesBalcony(x.o.type);
        if (mine && x.b.kind === 'running') { const [f, t] = span(x); if (run) run.to = t; else run = { from: f, to: t, b: x.b }; continue; }
        close();
        if (mine && x.b.kind === 'single') { const [f, t] = span(x); level.push({ ...base, from: Math.max(0, f), to: Math.min(w.L, t), depth: x.b.depth, railing: x.b.railing, colour: x.b.colour }); }
      }
      close();
    }
    if (allRound) joinCorners(level);
    for (const b of level) { delete b.whole; delete b.length; out.push(b); }
  }
  return out;
}

/**
 * THE OPENINGS THAT SHARE ONE RUNNING BALCONY with the opening `id`: itself and its neighbours of the same wall,
 * all « running », with no other opening of the wall between them (the rule of balconiesOf); or every facade
 * opening of the level when they are all « running » (the balcony then goes all round). An opening with a
 * balcony of its own, or none: itself alone. Unknown id: none.
 */
export function runOf(batiment, id){
  const o = (batiment.ouvertures || []).find(x => x.id === id);
  if (!o) return [];
  if (balconyOf(o).kind !== 'running') return [o];
  const shapes = formesDesPieces(batiment, (levelOf(batiment, o) || {}).id);
  const wall = (batiment.ouvertures || []).filter(x => x.murId === o.murId).sort((p, q) => p.le - q.le);
  const facade = (x) => takesBalcony(x.type) && outsideOf(batiment, x, shapes) !== 0;
  const running = (x) => facade(x) && balconyOf(x).kind === 'running';
  // All the facade openings of the level running: the balcony goes all round (balconiesOf), it is one.
  const level = levelOf(batiment, o);
  const walls = new Set((batiment.murs || []).filter(m => level && m.niveauId === level.id).map(m => m.id));
  const around = (batiment.ouvertures || []).filter(x => walls.has(x.murId) && facade(x));
  if (around.length && around.every(running)) return around;
  const at = wall.indexOf(o);
  let from = at, to = at;
  while (from > 0 && running(wall[from - 1])) from--;
  while (to + 1 < wall.length && running(wall[to + 1])) to++;
  return wall.slice(from, to + 1);
}

/**
 * A RUNNING BALCONY IS ONE BALCONY: its depth, its railing and its colour are set on ALL the openings that share
 * it (runOf), whichever of them is retouched. They were written on the opening retouched alone, and the balcony
 * is drawn with its FIRST opening's: set from another one, nothing changed (seen). `changes`: any of
 * { depth, railing, colour }. Returns the number of openings written.
 */
export function setRunBalcony(batiment, id, changes){
  let n = 0;
  for (const o of runOf(batiment, id)) {
    const r = modifierOuverture(batiment, o.id, balconyFields({ ...balconyOf(o), ...changes }, o.type));
    if (!r.erreur) n++;
  }
  return n;
}

/**
 * Balconies that run the whole length of walls meeting at a corner are joined there, in place: at an OUTER
 * corner one of the two (the first) goes on past the wall's end by its depth, round the corner, and its railing
 * closes that end; the other stops at the wall's end, open. At an INNER corner one stops short by the other's
 * depth. No two slabs ever share a spot.
 */
function joinCorners(level){
  const end = (b, which) => (which === 'start' ? b.a : { x: b.a.x + b.u.x * b.length, z: b.a.z + b.u.z * b.length });
  const same = (p, q) => Math.hypot(p.x - q.x, p.z - q.z) < 0.05;
  for (let i = 0; i < level.length; i++) {
    for (let j = i + 1; j < level.length; j++) {
      const x = level[i], y = level[j];
      for (const ex of ['start', 'end']) for (const ey of ['start', 'end']) {
        if (!same(end(x, ex), end(y, ey))) continue;
        // The direction of y away from the corner, seen from x's outside: behind x's facade (an outer corner) or
        // in front of it (an inner one).
        const away = ey === 'start' ? 1 : -1;
        const inFront = (y.u.x * away) * x.n.x + (y.u.z * away) * x.n.z > 0.2;
        const behind = (y.u.x * away) * x.n.x + (y.u.z * away) * x.n.z < -0.2;
        if (behind) {
          // x goes round the corner; y stops at it, open.
          if (ex === 'start') x.from -= y.depth; else x.to += y.depth;
          if (ey === 'start') y.closedStart = false; else y.closedEnd = false;
        } else if (inFront) {
          // y stops short of x's balcony, open towards it.
          if (ey === 'start') { y.from += x.depth; y.closedStart = false; } else { y.to -= x.depth; y.closedEnd = false; }
          if (ex === 'start') x.closedStart = false; else x.closedEnd = false;
        }
      }
    }
  }
}

/**
 * THE BOXES OF A BALCONY, in the building's frame: [{ part: 'slab' | 'bar' | 'rail' | 'parapet' | 'glass', c: [x,
 * y, z] (its centre), h: [along the wall, up, across] (its half sizes), u, n }]. The slab's top is the level's
 * floor; the railing stands on it along its front and its closed ends.
 */
export function balconyBoxes(b){
  const boxes = [];
  const at = (s, d) => ({ x: b.a.x + b.u.x * s + b.n.x * d, z: b.a.z + b.u.z * s + b.n.z * d });
  const box = (part, s, y, d, along, up, across) => { const p = at(s, d); boxes.push({ part, c: [p.x, y, p.z], h: [along / 2, up / 2, across / 2], u: b.u, n: b.n }); };
  const len = b.to - b.from, mid = (b.from + b.to) / 2, top = b.elevation;
  if (!(len > 0.05)) return boxes;
  box('slab', mid, top - BALCONY.slab / 2, b.depth / 2, len, BALCONY.slab, b.depth);
  // The railing's lines: the front, and each closed end (from the wall to the front).
  const R = BALCONY.railing, t = b.railing === 'wall' ? BALCONY.parapet : BALCONY.rail;
  const lines = [{ s0: b.from, s1: b.to, d0: b.depth - t / 2, d1: b.depth - t / 2 }];
  if (b.closedStart) lines.push({ s0: b.from + t / 2, s1: b.from + t / 2, d0: 0, d1: b.depth - t });
  if (b.closedEnd) lines.push({ s0: b.to - t / 2, s1: b.to - t / 2, d0: 0, d1: b.depth - t });
  for (const l of lines) {
    const alongWall = l.s1 !== l.s0, length = alongWall ? l.s1 - l.s0 : l.d1 - l.d0;
    if (!(length > 0.02)) continue;
    const sm = (l.s0 + l.s1) / 2, dm = (l.d0 + l.d1) / 2;
    // A piece of railing `along` its own line: its sizes along the wall and across it.
    const piece = (part, y, up, thick, pos = null) => {
      const s = pos === null ? sm : (alongWall ? pos : sm), d = pos === null ? dm : (alongWall ? dm : pos);
      const run = pos === null ? length : thick;
      box(part, s, y, d, alongWall ? run : thick, up, alongWall ? thick : run);
    };
    if (b.railing === 'wall') { piece('parapet', top + R / 2, R, BALCONY.parapet); continue; }
    piece('rail', top + R - BALCONY.rail / 2, BALCONY.rail, BALCONY.rail);
    if (b.railing === 'glass') { piece('glass', top + (R - BALCONY.rail) / 2 + 0.02, R - BALCONY.rail - 0.04, 0.012); continue; }
    piece('rail', top + 0.08, BALCONY.rail, BALCONY.rail);
    // The bars: a whole number of gaps, BALCONY.barGap at most.
    const gaps = Math.max(1, Math.ceil(length / BALCONY.barGap));
    const start = alongWall ? l.s0 : l.d0;
    for (let k = 0; k <= gaps; k++) piece('bar', top + R / 2, R - BALCONY.rail, BALCONY.bar, start + length * k / gaps);
  }
  return boxes;
}

/**
 * Boxes as ONE geometry's numbers (8 vertices and 12 triangles each): { positions, indices, count }. A building's
 * bars are hundreds of boxes: one mesh for all those of one colour.
 */
export function boxesGeometry(boxes){
  const positions = new Float32Array(boxes.length * 24), indices = new Uint32Array(boxes.length * 36);
  const FACES = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  boxes.forEach((b, i) => {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let c = 0; c < 8; c++) {
      const [su, sn] = corners[c % 4];
      positions[i * 24 + c * 3] = b.c[0] + b.u.x * su * b.h[0] + b.n.x * sn * b.h[2];
      positions[i * 24 + c * 3 + 1] = b.c[1] + (c < 4 ? -b.h[1] : b.h[1]);
      positions[i * 24 + c * 3 + 2] = b.c[2] + b.u.z * su * b.h[0] + b.n.z * sn * b.h[2];
    }
    // Wound outwards whichever way (u, n) turns: a wall's outward normal is on either side of its direction.
    const flip = b.u.x * b.n.z - b.u.z * b.n.x > 0;
    for (let f = 0; f < 36; f += 3) {
      indices[i * 36 + f] = i * 8 + FACES[f];
      indices[i * 36 + f + 1] = i * 8 + FACES[flip ? f + 2 : f + 1];
      indices[i * 36 + f + 2] = i * 8 + FACES[flip ? f + 1 : f + 2];
    }
  });
  return { positions, indices, count: boxes.length };
}

/**
 * « APPLY »: the balcony given to every opening of the facades that may have one, in place: those of the level
 * `niveauId`, or of the whole building (null). The ground floor is spared, and so is an opening that could not
 * go down to the floor. Returns how many were changed.
 */
export function applyBalcony(batiment, balcony, niveauId = null){
  let n = 0;
  for (const o of (batiment.ouvertures || []).slice()) {
    const mur = (batiment.murs || []).find(m => m.id === o.murId);
    if (!mur || (niveauId !== null && mur.niveauId !== niveauId) || !takesBalcony(o.type)) continue;
    if (balcony.kind !== 'none' && !balconyAllowed(batiment, o)) continue;
    const fields = withBalcony(o, balcony);
    if (Object.keys(fields).every(k => o[k] === fields[k] || (!o[k] && !fields[k]))) continue;
    if (modifierOuverture(batiment, o.id, fields).ok) n++;
  }
  return n;
}
