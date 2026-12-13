/**
 * @file building-reading.js
 * READING A BUILDING, for the AI connected over MCP (docs/en/mcp.md, read_building). Pure: the building and the
 * Scene's objects in, plain data out, nothing drawn.
 *
 * WHAT IT ANSWERS: how the building stands (its levels), and, wall by wall, what an AI needs to correct it
 * against a street photo: which way a facade faces, what it looks at, and what openings it has at each level.
 *
 * FACADES. A facade is a wall of the OUTER outline of the ground level: one with no room on one side (the app's
 * own rule, opening-trim.js `outsideOf`, which the 3D drawing and the balconies use too). A wall between two rooms
 * is a partition, not a facade. Courtyards count as outside (batiment-3d.js: their walls look out on the
 * courtyard). The id of a facade is `f<k>`, k the rank of the wall among the outer ground walls, in the order of
 * the building's walls. An opening of an upper level belongs to the facade whose line it stands on and whose
 * outward side it shares: a level set back, or with another outline, has openings on no facade.
 *
 * WHERE THINGS ARE. Metres, x east, z south, from the Scene's centre. A bearing is a compass degree (0 north, 90
 * east). Along a facade, positions are metres from its LEFT END as a person standing outside, facing it, sees it;
 * bays are the columns of openings (left to right, from 1).
 */

import { niveauxTries } from './batiment-niveaux.js';
import { formesDesPieces } from './batiment-pieces.js';
import { boiteDesMurs } from './batiment-plan.js';
import { outsideOf, trimOf } from './opening-trim.js';
import { balconyOf } from './balconies.js';
import { toitDuNiveau } from './batiment-toits.js';
import { revetementDeLaFace } from './batiment-revetements.js';
import { encombrementDuBatiment, estUnBatimentPlace } from './batiment-element.js';
import { distanceALaLigne, dansLePolygone, outlineOfZone } from './terrain-plan.js';
import { dansLeMasque } from './terrain-zone-pinceau.js';
import { nomDuTrace } from './canvas-tools.js';
import { PARTY_REACH } from './osm-scene.js';

const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const EPS = 1e-9;

/** The knobs of the reading (metres unless said). */
export const READING = Object.freeze({
  /** Share of a facade's length that must stand against other buildings for it to be a party wall. */
  partyShare: 0.6,
  /** A wall shorter than this has no room for a door (the import's own rule): marked `minor`. */
  minorLength: 1.5,
  /** How far in front of a facade something is looked for, and the step of the search. */
  lookRange: 60, lookStep: 0.5,
  /** Two openings whose centres are closer than this along a facade are in the same bay. */
  bayGap: 0.6,
  /** An opening is on a facade when its centre is this close to the facade's line. */
  onFacade: 0.35,
  /** How many exceptions to the typical window are listed for a facade level. */
  exceptionsMax: 8,
});

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
/** The bearing (compass degrees, 0 north, 90 east, in [0, 360[) of a direction in the Scene's frame (x east, z south). */
export const bearingOf = (v) => (((Math.atan2(v.x, -v.z) * 180 / Math.PI) % 360) + 360) % 360;
/** « NE »: the eight-point compass word of a bearing. */
export const compassWord = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

const unit = (v) => { const l = Math.hypot(v.x, v.z) || 1; return { x: v.x / l, z: v.z / l }; };
const dot = (a, b) => a.x * b.x + a.z * b.z;

/**
 * How a placed building's own frame maps to the Scene's: the drawing centres the building's walls' box on the
 * element's position (`wxFloor`, `wzFloor`) and turns it by `rotY` (radians, three.js: x' = x cos + z sin,
 * z' = −x sin + z cos). Returns { point(p), vector(v) }.
 */
export function frameOf(o){
  const box = boiteDesMurs(o.batiment);
  const c = box ? { x: (box.minX + box.maxX) / 2, z: (box.minZ + box.maxZ) / 2 } : { x: 0, z: 0 };
  const r = o.rotY || 0, cos = Math.cos(r), sin = Math.sin(r);
  const vector = (v) => ({ x: v.x * cos + v.z * sin, z: -v.x * sin + v.z * cos });
  return {
    vector,
    point: (p) => { const q = vector({ x: p.x - c.x, z: p.z - c.z }); return { x: (o.wxFloor || 0) + q.x, z: (o.wzFloor || 0) + q.z }; },
  };
}

/** The lowest level that is not a basement: the ground floor. Null for a building with no level. */
export const groundLevelOf = (b) => niveauxTries(b).find(n => n.elevation > -EPS) || null;

/**
 * The outer walls of a level: [{ wall, length, outward }] (`outward`: the unit normal pointing out, the
 * building's frame), in the order of the building's walls. A wall between two rooms is left out. A level with no
 * closed room has none (nothing says which side is outside). Courtyards (`vide`) are outside.
 */
export function outerWallsOf(b, level){
  const vides = new Set((b.pieces || []).filter(p => p.niveauId === level.id && p.vide).map(p => p.id));
  const shapes = new Map([...formesDesPieces(b, level.id)].filter(([id]) => !vides.has(id)));
  if (!shapes.size) return [];
  const walls = [];
  for (const wall of (b.murs || []).filter(m => m.niveauId === level.id)) {
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z);
    if (!(length > EPS)) continue;
    const side = outsideOf(b, { murId: wall.id, le: 0.5 }, shapes);
    if (side === 0) continue;
    walls.push({ wall, length, outward: { x: side * -(wall.b.z - wall.a.z) / length, z: side * (wall.b.x - wall.a.x) / length } });
  }
  return walls;
}

/**
 * The ground footprint of a placed building in the Scene's frame: the shape of each room of its ground level,
 * courtyards included, as [[{ x, z }…]…] (the walls' axes). A point is inside the building when it is inside one.
 */
export function groundRingsOf(o){
  const ground = groundLevelOf(o.batiment);
  if (!ground) return [];
  const frame = frameOf(o);
  return [...formesDesPieces(o.batiment, ground.id).values()].map(f => f.points.map(frame.point));
}

/**
 * What a placed building covers of the ground, in the Scene's frame: each room of its ground level that is not a courtyard,
 * `{ ring, holes }` (a room around a courtyard has the courtyard as a hole). A point is covered when it is inside a ring and
 * in none of its holes.
 */
export function groundShapesOf(o){
  const ground = groundLevelOf(o.batiment);
  if (!ground) return [];
  const frame = frameOf(o);
  const vides = new Set((o.batiment.pieces || []).filter(p => p.niveauId === ground.id && p.vide).map(p => p.id));
  return [...formesDesPieces(o.batiment, ground.id)].filter(([id]) => !vides.has(id))
    .map(([, f]) => ({ ring: f.points.map(frame.point), holes: (f.trous || []).map(t => t.map(frame.point)) }));
}

const boxOf = (pts) => pts.reduce((r, p) => ({ x0: Math.min(r.x0, p.x), x1: Math.max(r.x1, p.x), z0: Math.min(r.z0, p.z), z1: Math.max(r.z1, p.z) }),
  { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity });
const near = (a, b, r) => a.x0 - r <= b.x1 && a.x1 + r >= b.x0 && a.z0 - r <= b.z1 && a.z1 + r >= b.z0;

/** A path's width on the ground (metres): the `world` one (the object's own `width` is the plan's stroke). */
const pathWidth = (o) => Math.max(0.3, Number(o.world && o.world.width) || 0.3);
/** Does this Path or Zone carry a name of its own (not the one the application gives a new one)? */
export const isNamed = (o) => !!o.name && o.name !== nomDuTrace(o.tracéType, o.railStyle);

/** Is the point inside the Zone? Its painted mask when it has one, else its outline. */
function inZone(o, p){
  const w = o.world;
  if (!w) return false;
  if (w.masque) return dansLeMasque(w.masque, p);
  const ring = outlineOfZone(w);
  return ring.length >= 3 && dansLePolygone(p, ring);
}

/**
 * WHAT STANDS AROUND: the Scene's other buildings (their ground outlines), Zones and Paths, each with the box
 * that holds it, ready for `lookAtFacade`. `objects`: the Scene's objects; `exceptId`: the building read.
 */
export function surroundingsOf(objects, exceptId, isBuilding){
  const buildings = [], zones = [], paths = [];
  for (const o of objects) {
    if (o.id === exceptId) continue;
    if (isBuilding(o)) {
      const rings = groundRingsOf(o);
      if (rings.length) buildings.push({ id: o.id, name: o.name || o.batiment.nom || '', height: encombrementDuBatiment(o.batiment).hauteur, rings, box: boxOf(rings.flat()) });
    } else if (o.type === 'tracé' && o.world && o.tracéType === 'terrain') {
      const w = o.world, pts = w.corners || (w.cx !== undefined ? [{ x: w.cx - w.w / 2, z: w.cz - w.h / 2 }, { x: w.cx + w.w / 2, z: w.cz + w.h / 2 }] : []);
      if (pts.length) zones.push({ o, box: boxOf(pts), named: isNamed(o) });
    } else if (o.type === 'tracé' && o.world && Array.isArray(o.world.pts) && o.world.pts.length >= 2) {
      paths.push({ o, box: boxOf(o.world.pts), width: pathWidth(o), named: isNamed(o) });
    }
  }
  return { buildings, zones, paths };
}

/** What a feature is called to the AI: « the square… » is for the AI to say, here its kind and ground. */
const featureOf = (kind, o) => (kind === 'zone'
  ? { kind: 'zone', ground: o.terrainType || null }
  : { kind: 'path', path_kind: o.tracéType });

/**
 * WHAT A FACADE LOOKS AT. `facade`: { a, b, thickness } (its ends in the Scene's frame) and `outward` (unit
 * vector); `around`: surroundingsOf. In order:
 *   - `courtyard`: the facade stands inside the building's own outline (`own`: its rings);
 *   - `party_wall`: another building stands against it, for READING.partyShare of its length or more;
 *   - otherwise, from five points of the wall, rays straight out (READING.lookRange, in READING.lookStep steps):
 *     the nearest NAMED Path or Zone met (a Path over a Zone where both cover the point) is what it looks at,
 *     with the other named ones met (`also`) and what lies right in front, named or not (`adjacent`); when no
 *     named thing is met and a building closes the view, it is `building`; else `open_ground`.
 * Returns { kind, name?, id?, distance_m?, ground?, path_kind?, against?, also?, adjacent? }.
 */
export function lookAtFacade(facade, outward, own, around){
  const { a, b } = facade, length = Math.hypot(b.x - a.x, b.z - a.z);
  const half = facade.thickness / 2;
  const at = (t, d) => ({ x: a.x + (b.x - a.x) * t + outward.x * d, z: a.z + (b.z - a.z) * t + outward.z * d });
  const reach = Math.max(length / 2 + READING.lookRange, 1);
  const mid = at(0.5, 0), span = { x0: mid.x - reach, x1: mid.x + reach, z0: mid.z - reach, z1: mid.z + reach };
  const buildings = around.buildings.filter(x => near(x.box, span, 0));
  const inRings = (rings, p) => rings.some(r => dansLePolygone(p, r));

  // Along the wall, every half metre: the point just in front of it.
  const samples = Math.max(3, Math.min(60, Math.round(length / 0.5)));
  const fronts = Array.from({ length: samples }, (_, i) => (i + 0.5) / samples);
  const inOwn = fronts.filter(t => inRings(own, at(t, half + 0.3))).length / samples;
  if (inOwn >= 0.5) return { kind: 'courtyard' };

  const against = new Map();
  let shared = 0;
  for (const t of fronts) {
    const p = at(t, PARTY_REACH);
    const hit = buildings.find(x => inRings(x.rings, p));
    if (hit) { shared++; against.set(hit.id, (against.get(hit.id) || 0) + 1); }
  }
  if (shared / samples >= READING.partyShare) {
    const list = [...against.entries()].sort((p, q) => q[1] - p[1])
      .map(([id]) => { const x = buildings.find(y => y.id === id); return { id, name: x.name, height_m: round(x.height) }; });
    return { kind: 'party_wall', against: list };
  }

  const zones = around.zones.filter(x => near(x.box, span, 0)), paths = around.paths.filter(x => near(x.box, span, x.width));
  const hitAt = (p, namedOnly) => {
    // A Path is drawn over a Zone: it answers first.
    for (const x of paths) if ((x.named || !namedOnly) && near(x.box, { x0: p.x, x1: p.x, z0: p.z, z1: p.z }, x.width / 2) && distanceALaLigne(p, x.o.world.pts) <= x.width / 2) return { o: x.o, kind: 'path' };
    for (let i = zones.length - 1; i >= 0; i--) {
      const x = zones[i];
      if ((x.named || !namedOnly) && near(x.box, { x0: p.x, x1: p.x, z0: p.z, z1: p.z }, 0) && inZone(x.o, p)) return { o: x.o, kind: 'zone' };
    }
    return null;
  };
  // The middle ray first: what lies right in front (`adjacent`) is read on it.
  const rays = [0.5, 0.3, 0.7, 0.1, 0.9];
  const named = new Map();   // object id → { o, kind, distance }, the nearest met
  let adjacent = null, closed = null;
  for (const t of rays) {
    let blocked = false;
    for (let d = 0, k = 0; d <= READING.lookRange && !blocked; k++, d = k * READING.lookStep) {
      const p = at(t, half + 0.1 + d);
      const wall = buildings.find(x => inRings(x.rings, p));
      if (wall) { blocked = true; if (!closed || d < closed.distance) closed = { id: wall.id, name: wall.name, distance: d }; break; }
      const any = hitAt(p, false);
      if (any && !adjacent && d <= 3) adjacent = { ...featureOf(any.kind, any.o), name: isNamed(any.o) ? any.o.name : null };
      const hit = hitAt(p, true);
      if (hit && (!named.has(hit.o.id) || d < named.get(hit.o.id).distance)) named.set(hit.o.id, { ...hit, distance: d });
    }
  }
  const met = [...named.values()].sort((p, q) => p.distance - q.distance);
  const adj = adjacent ? { adjacent } : {};
  if (met.length) {
    const first = met[0];
    const also = met.slice(1).filter((m, i, all) => m.o.name !== first.o.name && all.findIndex(q => q.o.name === m.o.name) === i).slice(0, 3).map(m => ({ name: m.o.name, ...featureOf(m.kind, m.o), distance_m: round(m.distance) }));
    return { ...featureOf(first.kind, first.o), name: first.o.name, id: first.o.id, distance_m: round(first.distance), ...(also.length ? { also } : {}), ...adj };
  }
  if (closed) return { kind: 'building', id: closed.id, name: closed.name, distance_m: round(closed.distance), ...adj };
  return { kind: 'open_ground', ...adj };
}

// ── Openings ───────────────────────────────────────────────────────────────────────────────────

/** A shutter or a surround colour is the same to the eye within this: compared in lower case. */
const lower = (s) => (typeof s === 'string' ? s.toLowerCase() : s);

/** What an opening looks like, from its fields, as the AI reads it (sizes in metres). */
export function openingLook(o){
  const trim = trimOf(o), balcony = balconyOf(o);
  const look = { width_m: round(o.largeur, 2), height_m: round(o.hauteur, 2), sill_m: round(o.y, 2) };
  if (o.battants > 1) look.leaves = o.battants;
  if (trim.shutters !== 'none') { look.shutters = trim.shutters; look.shutter_colour = lower(trim.shutterColour); }
  if (trim.surround) look.surround = lower(trim.surroundColour);
  if (balcony.kind !== 'none') { look.balcony = balcony.kind; look.railing = balcony.railing; }
  return look;
}
const signature = (look) => JSON.stringify(look);

/** The most common look among `looks`, ties to the first: the typical window. */
function typicalLook(looks){
  const counts = new Map();
  for (const l of looks) { const k = signature(l); counts.set(k, { look: l, n: (counts.get(k) ? counts.get(k).n : 0) + 1 }); }
  let best = null;
  for (const c of counts.values()) if (!best || c.n > best.n) best = c;
  return best;
}

/**
 * The bays of a list of positions (metres from the left end): the columns, numbered from 1 from the left. A
 * position joins the column before it when within READING.bayGap of that column's last position. Returns
 * { count, of(position) → bay number }.
 */
export function bayNumbering(positions){
  const columns = [];
  for (const p of [...positions].sort((x, y) => x - y)) {
    const last = columns[columns.length - 1];
    if (last && p - last.to <= READING.bayGap) last.to = p; else columns.push({ from: p, to: p });
  }
  return { count: columns.length, of: (p) => columns.findIndex(c => p >= c.from - EPS && p <= c.to + EPS) + 1 };
}


/**
 * WHERE EVERY OPENING STANDS ON THE FACADES, in the building's own frame (no position needed): the levels, the ground
 * level, the facades `{ id, wall, length, outward, rightward }` (`rightward`: the wall runs from the viewer's left to
 * the viewer's right, seen from outside), and for each facade the openings on it `{ op, level, from_left_m }`, every
 * position measured from its left end. An opening of an upper level belongs to the facade whose line it stands on and
 * whose outward side it shares. `elsewhere`, `inPartitions`: openings on no facade, in partitions. The reading and the
 * writing tools (building-corrections.js) both go through it: one decision for « which facade is f3 », « which bay ».
 */
export function locateFacades(b){
  const levels = niveauxTries(b);
  const ground = groundLevelOf(b);
  const indexOf = levelIndexes(levels);
  const out = { levels, ground, indexOf, facades: [], items: new Map(), elsewhere: 0, inPartitions: 0, partitions: 0 };
  if (!ground) return out;
  const outer = outerWallsOf(b, ground);
  out.partitions = (b.murs || []).filter(m => m.niveauId === ground.id).length - outer.length;
  out.facades = outer.map(({ wall, length, outward }, k) => {
    const dir = unit({ x: wall.b.x - wall.a.x, z: wall.b.z - wall.a.z });
    // Seen from outside, facing the wall, the viewer's right is (n.z, −n.x): the wall runs left to right when its direction goes that way.
    // (A turn of the whole building changes none of it: both vectors turn together.)
    return { id: `f${k}`, wall, length, outward, rightward: dot(dir, { x: outward.z, z: -outward.x }) > 0 };
  });
  out.items = new Map(out.facades.map(f => [f.id, []]));
  const outerOf = new Map(levels.map(n => [n.id, n.id === ground.id ? outer : (n.elevation > -EPS ? outerWallsOf(b, n) : [])]));
  for (const op of b.ouvertures || []) {
    const wall = (b.murs || []).find(m => m.id === op.murId);
    const level = wall && levels.find(n => n.id === wall.niveauId);
    if (!level) continue;
    if (level.elevation < -EPS) { out.elsewhere++; continue; }
    const on = outerOf.get(level.id).find(x => x.wall.id === wall.id);
    if (!on) { out.inPartitions++; continue; }
    const p = { x: wall.a.x + (wall.b.x - wall.a.x) * op.le, z: wall.a.z + (wall.b.z - wall.a.z) * op.le };
    let best = null;
    for (const e of out.facades) {
      if (dot(e.outward, on.outward) < 0.9) continue;
      const w = e.wall, u = { x: (w.b.x - w.a.x) / e.length, z: (w.b.z - w.a.z) / e.length };
      const rel = { x: p.x - w.a.x, z: p.z - w.a.z };
      const t = dot(rel, u), off = Math.abs(dot(rel, { x: -u.z, z: u.x }));
      if (off > READING.onFacade || t < -READING.onFacade || t > e.length + READING.onFacade) continue;
      if (!best || off < best.off) best = { e, t, off };
    }
    if (!best) { out.elsewhere++; continue; }
    const along = best.e.rightward ? best.t : best.e.length - best.t;
    out.items.get(best.e.id).push({ op, level, from_left_m: round(Math.min(best.e.length, Math.max(0, along)), 2) });
  }
  return out;
}

/**
 * The reading of one placed building. `o`: the Scene's element (objType batiment); `around`: surroundingsOf.
 * Returns { name, position, size, levels, facade_finish, roof, facades, partitions, notes } (see docs/en/mcp.md).
 */
export function readBuilding(o, around){
  const b = o.batiment;
  const frame = frameOf(o);
  const located = locateFacades(b);
  const { levels, ground, indexOf } = located;
  const size = encombrementDuBatiment(b);
  const out = {
    name: o.name || b.nom || '',
    position: { x: round(o.wxFloor || 0), z: round(o.wzFloor || 0), rotation_deg: round((o.rotY || 0) * 180 / Math.PI, 1) },
    size: { width_m: round(size.largeur), depth_m: round(size.profondeur), height_m: round(size.hauteur) },
    levels: levels.map(n => ({ index: indexOf.get(n.id), name: n.nom, elevation_m: round(n.elevation, 2), height_m: round(n.hauteur, 2) })),
    facade_finish: finishOf(b.facade),
    roof: roofOf(levels, indexOf),
    facades: [], notes: [],
  };
  if (!ground) { out.notes.push('The building has no level.'); return out; }

  // The outer ground walls are the facades.
  out.partitions = located.partitions;
  if (!located.facades.length) out.notes.push('No closed room on the ground level: the outer walls cannot be told from partitions, so no facade is listed.');
  const own = groundRingsOf(o);
  const entries = located.facades.map(({ id, wall, length, outward, rightward }) => {
    const outWorld = frame.vector(outward);
    const a = frame.point(wall.a), c = frame.point(wall.b);
    const [left, right] = rightward ? [a, c] : [c, a];
    const pt = (p) => ({ x: round(p.x), z: round(p.z) });
    const bearing = bearingOf(outWorld);
    const facade = {
      id, wall_id: wall.id, length_m: round(length),
      faces: compassWord(bearing), faces_degrees: round(bearing, 0),
      centre: pt({ x: (a.x + c.x) / 2, z: (a.z + c.z) / 2 }), ends: { left: pt(left), right: pt(right) },
      ...(length < READING.minorLength ? { minor: true } : {}),
      looks_at: lookAtFacade({ a, b: c, thickness: wall.epaisseur }, outWorld, own, around),
    };
    if (wall.revetement && wall.revetement.exterieur) facade.finish = finishOf(revetementDeLaFace(b, ground.id, wall, null));
    return facade;
  });
  if (located.inPartitions) out.notes.push(`${located.inPartitions} opening(s) are in partitions (inside doors), not on a facade.`);
  if (located.elsewhere) out.notes.push(`${located.elsewhere} opening(s) are on no facade (a basement, or a level whose walls do not stand where the ground floor's do).`);

  out.facades = entries.map((facade) => {
    const here = located.items.get(facade.id);
    const bays = bayNumbering(here.map(i => i.from_left_m));
    return { ...facade, openings: here.length, bays: bays.count, ...(here.length ? { levels: readLevels(here, levels, indexOf, bays) } : {}) };
  });
  return out;
}

/** The level indexes: 0 the ground floor, 1 the next above…, −1 the first basement below. A Map id → index. */
function levelIndexes(levels){
  const above = levels.filter(n => n.elevation > -EPS), below = levels.filter(n => n.elevation <= -EPS).reverse();
  return new Map([...above.map((n, i) => [n.id, i]), ...below.map((n, i) => [n.id, -1 - i])]);
}

/** `{ material, texture, colour }` of a covering `{ texture, couleur }`, or null when it says nothing. */
function finishOf(f){
  if (!f || (!f.texture && !f.couleur)) return null;
  return { material: f.texture ? f.texture.slice(f.texture.lastIndexOf(':') + 1) : null, texture: f.texture || null, colour: lower(f.couleur) || null };
}

/** The roof of the top level, and the own roofs of lower levels that are not flat (a lean-to against the top part). */
function roofOf(levels, indexOf){
  const read = (n) => {
    const t = toitDuNiveau(n), cover = finishOf(t.revetement), flat = t.type === 'plat';
    return { level: indexOf.get(n.id), shape: t.type, slope_deg: flat ? null : round(t.pente, 0), overhang_m: round(t.debord, 2), edge: t.bordure,
      ridge_turn: flat ? null : t.sens, covering: cover ? cover.material : null, covering_texture: cover ? cover.texture : null, colour: cover ? cover.colour : null };
  };
  const above = levels.filter(n => n.elevation > -EPS);
  if (!above.length) return null;
  const lowerRoofs = above.slice(0, -1).filter(n => n.toit && toitDuNiveau(n).type !== 'plat').map(read);
  return { ...read(above[above.length - 1]), ...(lowerRoofs.length ? { lower_roofs: lowerRoofs } : {}) };
}

/**
 * The openings of a facade, level by level (ground first; a level with none is not listed). `items`: [{ op, level,
 * from_left_m }]. Compact: for each level the count of windows, the typical window (the most common look) and the
 * exceptions to it, the doors in full.
 */
function readLevels(items, levels, indexOf, bays){
  const out = [];
  for (const level of levels.filter(n => n.elevation > -EPS)) {
    const here = items.filter(i => i.level.id === level.id).sort((p, q) => p.from_left_m - q.from_left_m);
    const index = indexOf.get(level.id);
    if (!here.length) continue;
    const rec = (i) => ({ id: i.op.id, type: i.op.type, bay: bays.of(i.from_left_m), from_left_m: i.from_left_m, ...openingLook(i.op) });
    const windows = here.filter(i => i.op.type === 'fenetre');
    const typical = typicalLook(windows.map(i => openingLook(i.op)));
    const exceptions = [
      ...windows.filter(i => signature(openingLook(i.op)) !== signature(typical.look)),
      ...here.filter(i => i.op.type !== 'fenetre' && i.op.type !== 'porte'),
    ].sort((p, q) => p.from_left_m - q.from_left_m).map(rec);
    out.push({
      level: index, windows: windows.length,
      bays: [...new Set(here.map(i => bays.of(i.from_left_m)))],
      ...(typical ? { window: { ...typical.look, count: typical.n } } : {}),
      doors: here.filter(i => i.op.type === 'porte').map(rec),
      ...(exceptions.length ? { exceptions: exceptions.slice(0, READING.exceptionsMax) } : {}),
      ...(exceptions.length > READING.exceptionsMax ? { exceptions_more: exceptions.length - READING.exceptionsMax } : {}),
    });
  }
  return out;
}

// ── In words ───────────────────────────────────────────────────────────────────────────────────

const metres = (v) => `${v}`.replace(/\.0$/, '');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What a facade looks at, in a phrase (`looks_at` of lookAtFacade). */
export function lookAtPhrase(l){
  const ground = (x) => (x.ground ? `, ${x.ground}` : '');
  const how = (d) => (d === 0 ? 'right in front' : `${metres(d)} m in front`);
  switch (l.kind) {
    case 'courtyard': return 'a courtyard of the building';
    case 'party_wall': return `a party wall, against ${l.against.map(x => `${x.id} (${metres(x.height_m)} m high)`).join(', ')}`;
    case 'zone': return `« ${l.name} » (zone${ground(l)}), ${how(l.distance_m)}`;
    case 'path': return `« ${l.name} » (${l.path_kind}), ${how(l.distance_m)}`;
    case 'building': return `the building ${l.id}, ${metres(l.distance_m)} m away`;
    default: return `open ground${l.adjacent ? ` (${l.adjacent.kind === 'zone' ? l.adjacent.ground || 'ground' : l.adjacent.path_kind} first)` : ''}`;
  }
}

/** A window's look in a phrase: « 1.1 × 1.2 m, sill 0.5, shutters open (#5d7a8c) ». */
function lookPhrase(w){
  const parts = [`${metres(w.width_m)} × ${metres(w.height_m)} m`, `sill ${metres(w.sill_m)}`];
  if (w.shutters) parts.push(`shutters ${w.shutters} (${w.shutter_colour})`);
  if (w.surround) parts.push(`surround ${w.surround}`);
  if (w.balcony) parts.push(`${w.balcony} balcony, ${w.railing} railing`);
  return parts.join(', ');
}

/** The reading of a building (readBuilding) as text for the AI: the same facts as the structured data, compact. */
export function describeBuilding(id, r){
  const lines = [];
  lines.push(`Building ${id} « ${r.name} » at x=${metres(r.position.x)}, z=${metres(r.position.z)}: ${metres(r.size.width_m)} × ${metres(r.size.depth_m)} m, ${metres(r.size.height_m)} m high.`);
  lines.push(`Levels, ground first: ${r.levels.map(l => `${l.index} ${l.name} (${metres(l.height_m)} m, from ${metres(l.elevation_m)})`).join('; ')}.`);
  if (r.facade_finish) lines.push(`Facade: ${[r.facade_finish.material, r.facade_finish.colour].filter(Boolean).join(' ')}.`);
  if (r.roof) {
    const f = r.roof;
    lines.push(`Roof: ${f.shape}${f.slope_deg ? ` ${f.slope_deg}°` : ''}, overhang ${metres(f.overhang_m)} m, edge ${f.edge}${f.covering ? `, ${f.covering}` : ''}${f.colour ? ` ${f.colour}` : ''}.`);
  }
  const main = r.facades.filter(f => !f.minor), minor = r.facades.filter(f => f.minor);
  lines.push(`${r.facades.length} facades (outer walls of the ground floor; ${r.partitions} partition walls are not facades). Positions are metres from a facade's left end, seen from outside; a bay is a column of openings, numbered from 1 on the left.`);
  for (const f of main) {
    const head = `- ${f.id} (wall ${f.wall_id}), ${metres(f.length_m)} m, faces ${f.faces} (${f.faces_degrees}°), looks at ${lookAtPhrase(f.looks_at)}.`;
    if (!f.openings) { lines.push(`${head} No opening.`); continue; }
    lines.push(`${head} ${plural(f.openings, 'opening')} in ${plural(f.bays, 'bay')}:`);
    for (const l of f.levels) {
      const bits = [];
      if (l.window) bits.push(`${plural(l.windows, 'window')} (${lookPhrase(l.window)})`);
      for (const d of l.doors) bits.push(`door at bay ${d.bay}, ${metres(d.from_left_m)} m (${metres(d.width_m)} × ${metres(d.height_m)} m)`);
      for (const x of l.exceptions || []) bits.push(`${x.type} ${x.id} at bay ${x.bay} (${lookPhrase(x)})`);
      if (l.exceptions_more) bits.push(`${l.exceptions_more} more exceptions in the structured content`);
      lines.push(`    level ${l.level}: ${bits.join('; ')}.`);
    }
  }
  if (minor.length) lines.push(`Short walls (under ${READING.minorLength} m): ${minor.map(f => `${f.id} ${f.faces} ${metres(f.length_m)} m${f.openings ? ` (${f.openings} openings)` : ''}`).join(', ')}.`);
  lines.push(...r.notes);
  return lines.join('\n');
}

// ── Standing among the buildings ──────────────────────────────────────────────────────────────

/** How close to a building's footprint a point counts as inside it (metres): the walls' own thickness. */
const WALL_MARGIN = 0.25;
/** How far outside a footprint the suggested way out lies (metres). */
const EXIT_OFFSET = 2;

/**
 * The building a point stands in, or null: inside the footprint of its ground level, or within the walls' thickness
 * of it, and not above it (`eyeY`: how high above the ground the point is, metres; a point higher than the building is
 * over it, not in it). `objects`: the Scene's. Returns { id, name, height_m, exit: { x, z } }, `exit` a point
 * EXIT_OFFSET metres out of the nearest wall, to stand at instead.
 */
export function buildingAt(objects, p, eyeY = 0){
  for (const o of objects) {
    if (!estUnBatimentPlace(o)) continue;
    const size = encombrementDuBatiment(o.batiment);
    if (Math.hypot(p.x - (o.wxFloor || 0), p.z - (o.wzFloor || 0)) > Math.hypot(size.largeur, size.profondeur) / 2 + WALL_MARGIN + 1) continue;
    if (eyeY > size.hauteur) continue;
    let best = null;
    for (const ring of groundRingsOf(o)) {
      const inside = dansLePolygone(p, ring);
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const d = distanceALaLigne(p, [a, b]);
        if (!best || d < best.d) best = { d, a, b, inside };
      }
    }
    if (!best || !(best.inside || best.d <= WALL_MARGIN)) continue;
    // The way out: from the point across the nearest wall, perpendicular to it.
    const len = Math.hypot(best.b.x - best.a.x, best.b.z - best.a.z) || 1, u = { x: (best.b.x - best.a.x) / len, z: (best.b.z - best.a.z) / len };
    const t = Math.max(0, Math.min(len, (p.x - best.a.x) * u.x + (p.z - best.a.z) * u.z));
    const foot = { x: best.a.x + u.x * t, z: best.a.z + u.z * t }, n = { x: -u.z, z: u.x };
    const side = ((p.x - foot.x) * n.x + (p.z - foot.z) * n.z) * (best.inside ? -1 : 1) >= 0 ? 1 : -1;
    return { id: o.id, name: o.name || o.batiment.nom || '', height_m: round(size.hauteur),
      exit: { x: round(foot.x + n.x * side * EXIT_OFFSET), z: round(foot.z + n.z * side * EXIT_OFFSET) } };
  }
  return null;
}
