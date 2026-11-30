/**
 * src/terraces.js: CAFÉ TERRACES of an imported place. Pure.
 *
 * OpenStreetMap says where people sit outside in two ways:
 *   - `outdoor_seating=yes` on a café, bar or restaurant (a point in its building): its terrace is laid in front
 *     of the building's facade nearest to a street, centred on the door OSM maps there, else on the facade's
 *     middle; two rows of tables for two along TERRACE_WIDTH_M of facade at most;
 *   - `leisure=outdoor_seating` (an area): filled with tables.
 * A table never stands on a carriageway, in a building, across a wall, nor on an object already there; a narrow
 * pavement gives one row, or none. One parasol for two tables.
 *
 * Each terrace is ONE GROUP of objects (object-group.js): its elements carry `group: { key, name }`.
 */
import { insidePolygon, nearestOnPolyline } from './osm-scene.js';
import { standsClear } from './placement-clearance.js';

/** The facade a terrace spreads along, at most (m), and the tables of one row along it. */
export const TERRACE_WIDTH_M = 8;
/** The room one table and its two chairs take along the facade (m): the table's 0.9 m, a chair each side. */
export const TABLE_PITCH_M = 2;
/** From the facade to the first row's tables (m), and between two rows. */
const FACADE_GAP_M = 0.3, ROW_GAP_M = 0.3;
/** The built-in table: 1.6 m long (laid across the facade), 0.9 m wide. */
const TABLE_LENGTH_M = 1.6;
/** A chair's centre from its table's, along the facade (m). */
const CHAIR_OFFSET_M = 0.72;
/** The rows of a terrace in front of a facade, at most. */
export const TERRACE_ROWS = 2;
/** The tables of an area, at most (a whole square mapped as one seating area stays a terrace). */
export const AREA_TABLES_MAX = 40;
/** A facade shorter than this holds no terrace (m). */
const FACADE_MIN_M = 2.5;
/** How far a café's point may be from its building's outline when OSM puts it just outside (m). */
const POINT_REACH_M = 3;
/** A door within this of the facade is this facade's (m). */
const DOOR_REACH_M = 1.5;
/** Nothing of a terrace stands within this of an object already there (m). */
const OBJECT_GAP_M = 1;
/** What a table, a chair and a parasol's pole keep clear of a carriageway, a wall, a building (m). */
const CLEAR_M = { table: 0.8, chaise: 0.3, parasol: 0.1 };
/** A terrace's furniture: dark metal tables, wicker-brown chairs (the built-in objects, tinted). */
export const TERRACE_COLOURS = Object.freeze({ table: '#4b4b4f', chaise: '#9a7b4f' });
/** The cloths of the parasols, one per terrace (drawn from its id): cream, brick red, bottle green, navy. */
export const PARASOL_COLOURS = Object.freeze(['#e8dcc0', '#a83a32', '#2f5d46', '#2b3f63']);

const round = (v) => Math.round(v * 100) / 100;

/** The paths a terrace may not stand on: carriageways, rivers, walls, fences, hedges; not footpaths nor pavements. */
function barring(obstacles){
  return { rings: obstacles.rings || [], lines: (obstacles.lines || []).filter(l => l.kind !== 'chemin') };
}

/**
 * The facade of `ring` (a footprint, world metres, not closed) a terrace goes in front of: among its edges
 * long enough and looking outside (not a wall shared with a neighbour), the nearest to a street (`streets`:
 * polylines); without any street near, the nearest to the café's point `p`. Returns { a, b, n } (the edge and
 * its outward normal) or null.
 */
export function terraceFacade(ring, p, streets = [], otherRings = []){
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < FACADE_MIN_M) continue;
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    let nx = (b.z - a.z) / len, nz = -(b.x - a.x) / len;
    // Outward: away from the footprint (a point just off the edge that is not inside it).
    if (insidePolygon({ x: mid.x + nx * 0.2, z: mid.z + nz * 0.2 }, ring)) { nx = -nx; nz = -nz; }
    const out = { x: mid.x + nx, z: mid.z + nz };
    if (insidePolygon(out, ring) || otherRings.some(r => insidePolygon(out, r))) continue;
    let street = Infinity;
    for (const s of streets) { const q = nearestOnPolyline(mid, s); if (q) street = Math.min(street, Math.hypot(q.x - mid.x, q.z - mid.z)); }
    const q = nearestOnPolyline(p, [a, b]);
    const own = Math.hypot(q.x - p.x, q.z - p.z);
    // A street within 30 m ranks the facades; further (a large square), the café's own point does.
    const score = street <= 30 ? street : 1000 + own;
    if (!best || score < best.score) best = { a, b, n: { x: nx, z: nz }, score };
  }
  return best ? { a: best.a, b: best.b, n: best.n } : null;
}

/** One table, its two chairs: the elements, or null when any of them does not stand clear. */
function tableSet(c, t, n, clear, taken){
  const table = { objType: 'table', x: round(c.x), z: round(c.z), rotY: round(Math.atan2(-n.z, n.x)) };
  const chairs = [1, -1].map(s => ({ objType: 'chaise', x: round(c.x + t.x * s * CHAIR_OFFSET_M), z: round(c.z + t.z * s * CHAIR_OFFSET_M),
    // A chair faces its table (its seat looks along +z).
    rotY: round(Math.atan2(-s * t.x, -s * t.z)) }));
  const all = [table, ...chairs];
  if (!all.every(e => clear(e, CLEAR_M[e.objType]))) return null;
  if (all.some(e => taken.some(o => Math.hypot(o.x - e.x, o.z - e.z) < OBJECT_GAP_M))) return null;
  return all;
}

/**
 * The terrace in front of a facade. `facade`: { a, b, n }; `centre`: the point of the facade it is centred on
 * (a door) or null (the middle); `obstacles`: obstaclesOf's; `taken`: the objects already there ({x, z}).
 * Returns { elements, tables } (tables, chairs, parasols; no group yet).
 */
export function facadeTerrace(facade, { centre = null, obstacles = { rings: [], lines: [] }, taken = [] } = {}){
  const { a, b, n } = facade;
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const t = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
  const width = Math.min(TERRACE_WIDTH_M, len - 0.5);
  const perRow = Math.floor(width / TABLE_PITCH_M);
  if (perRow < 1) return { elements: [], tables: 0 };
  // Centred on the door, kept within the facade.
  const along = centre ? (centre.x - a.x) * t.x + (centre.z - a.z) * t.z : len / 2;
  const span = perRow * TABLE_PITCH_M;
  const start = Math.max(0.25, Math.min(len - 0.25 - span, along - span / 2));
  const bar = barring(obstacles);
  const clear = (p, r) => standsClear(p, r, bar);
  const elements = [], columns = [];
  let tables = 0;
  for (let k = 0; k < perRow; k++) {
    const s = start + (k + 0.5) * TABLE_PITCH_M;
    const column = [];
    for (let row = 0; row < TERRACE_ROWS; row++) {
      const d = FACADE_GAP_M + TABLE_LENGTH_M / 2 + row * (TABLE_LENGTH_M + ROW_GAP_M);
      const set = tableSet({ x: a.x + t.x * s + n.x * d, z: a.z + t.z * s + n.z * d }, t, n, clear, taken);
      // A row behind a missing one would stand alone in the street: the column stops there.
      if (!set) break;
      column.push(set);
      elements.push(...set);
      tables++;
    }
    columns.push({ s, sets: column });
  }
  // One parasol for two tables: over a column of two (between its tables); for single tables, between two neighbours.
  const pole = (p) => ({ objType: 'parasol', x: round(p.x), z: round(p.z) });
  let single = null;
  for (const col of columns) {
    if (col.sets.length === 2) {
      const d = FACADE_GAP_M + TABLE_LENGTH_M + ROW_GAP_M / 2;
      elements.push(pole({ x: a.x + t.x * col.s + n.x * d, z: a.z + t.z * col.s + n.z * d }));
      single = null;
    } else if (col.sets.length === 1) {
      if (single !== null && Math.abs(col.s - single - TABLE_PITCH_M) < 1e-6) {
        const d = FACADE_GAP_M + TABLE_LENGTH_M / 2, s = (col.s + single) / 2;
        elements.push(pole({ x: a.x + t.x * s + n.x * d, z: a.z + t.z * s + n.z * d }));
        single = null;
      } else single = col.s;
    } else single = null;
  }
  return { elements, tables };
}

/**
 * The tables of a seating area (`ring`: world metres, not closed), in rows along its longest side.
 * Returns { elements, tables }.
 */
export function areaTerrace(ring, { obstacles = { rings: [], lines: [] }, taken = [] } = {}){
  let longest = null;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (!longest || len > longest.len) longest = { a, b, len };
  }
  if (!longest || longest.len < 1.5) return { elements: [], tables: 0 };
  const t = { x: (longest.b.x - longest.a.x) / longest.len, z: (longest.b.z - longest.a.z) / longest.len };
  const n = { x: t.z, z: -t.x };
  // The area's extent in its own axes.
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const p of ring) {
    const u = p.x * t.x + p.z * t.z, v = p.x * n.x + p.z * n.z;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const bar = barring(obstacles);
  const clear = (p, r) => standsClear(p, r, bar);
  const rowPitch = TABLE_LENGTH_M + ROW_GAP_M;
  const nu = Math.floor((u1 - u0) / TABLE_PITCH_M), nv = Math.floor((v1 - v0) / rowPitch);
  const elements = [];
  let tables = 0;
  const at = (u, v) => ({ x: t.x * u + n.x * v, z: t.z * u + n.z * v });
  for (let j = 0; j < nv && tables < AREA_TABLES_MAX; j++) {
    const v = v0 + ((v1 - v0) - nv * rowPitch) / 2 + (j + 0.5) * rowPitch;
    let previous = null;
    for (let i = 0; i < nu && tables < AREA_TABLES_MAX; i++) {
      const u = u0 + ((u1 - u0) - nu * TABLE_PITCH_M) / 2 + (i + 0.5) * TABLE_PITCH_M;
      const c = at(u, v);
      // The whole set inside the area: its centre and both chairs.
      const inside = [0, 1, -1].every(s => insidePolygon({ x: c.x + t.x * s * CHAIR_OFFSET_M, z: c.z + t.z * s * CHAIR_OFFSET_M }, ring));
      const set = inside ? tableSet(c, t, n, clear, taken) : null;
      if (!set) { previous = null; continue; }
      elements.push(...set);
      tables++;
      if (previous !== null) { const p = at((u + previous) / 2, v); elements.push({ objType: 'parasol', x: round(p.x), z: round(p.z) }); previous = null; }
      else previous = u;
    }
  }
  return { elements, tables };
}

/**
 * Lays the terraces of a translated place (translateOsm's `terraces`: [{ kind: 'point', x, z, name, osmId } |
 * { kind: 'area', ring, name, osmId }]) and adds their elements to `translated.elements`, each terrace a group.
 * `nameOf(cafeName)`: the group's name (« Terrace, <name> »). Returns { terraces, tables }.
 */
export function layTerraces(translated, { obstacles, nameOf = (n) => n || 'Terrace' } = {}){
  const found = translated.terraces || [];
  const built = (translated.buildings || []).filter(b => Array.isArray(b.footprint) && b.footprint.length >= 3);
  const streets = (translated.paths || []).filter(p => (p.kind === 'route' || p.kind === 'chemin' || p.kind === 'trottoir') && p.world && Array.isArray(p.world.pts)).map(p => p.world.pts);
  const doors = translated.doors || [];
  let terraces = 0, tables = 0;
  for (const tr of found) {
    const taken = translated.elements;
    let laid = null;
    if (tr.kind === 'area') laid = areaTerrace(tr.ring, { obstacles, taken });
    else {
      // Its building: the one holding the point, else the nearest outline within reach.
      let home = built.find(b => insidePolygon(tr, b.footprint));
      if (!home) {
        let d0 = POINT_REACH_M;
        for (const b of built) {
          const q = nearestOnPolyline(tr, b.footprint.concat([b.footprint[0]]));
          const d = q ? Math.hypot(q.x - tr.x, q.z - tr.z) : Infinity;
          if (d < d0) { d0 = d; home = b; }
        }
      }
      if (!home) continue;
      const facade = terraceFacade(home.footprint, tr, streets, built.filter(b => b !== home).map(b => b.footprint));
      if (!facade) continue;
      // The door OSM maps on this facade, the nearest to the café's point.
      let door = null, d0 = Infinity;
      for (const e of doors) {
        const q = nearestOnPolyline(e, [facade.a, facade.b]);
        if (Math.hypot(q.x - e.x, q.z - e.z) > DOOR_REACH_M) continue;
        const d = Math.hypot(e.x - tr.x, e.z - tr.z);
        if (d < d0) { d0 = d; door = q; }
      }
      laid = facadeTerrace(facade, { centre: door, obstacles, taken });
    }
    if (!laid || !laid.tables) continue;
    const group = { key: `terrace-${tr.osmId}`, name: nameOf(tr.name || '') };
    const colour = PARASOL_COLOURS[Math.abs(Number(tr.osmId) || 0) % PARASOL_COLOURS.length];
    for (const e of laid.elements) {
      e.group = group;
      e.color = e.objType === 'parasol' ? colour : TERRACE_COLOURS[e.objType];
    }
    translated.elements.push(...laid.elements);
    terraces++; tables += laid.tables;
  }
  return { terraces, tables };
}
