/**
 * src/zone-outline.js: THE EXACT OUTLINE OF AN IMPORTED ZONE, drawn sharp. Pure.
 *
 * An imported ground used to be drawn from its mask alone: cells of 1 m, their corners smoothed, a staircase
 * turned into slopes. Its real outline (the polygon OpenStreetMap maps) is now kept beside the mask, as
 * `world.outline` ([[x, z]…], metres, not closed, cut to the zone imported), and drawn as it is.
 *
 * ⚠️ THE MASK STAYS: everything that asks « is this point in the Zone » (the aerial reading, the farm plots, the
 * relief raised by a Zone, the plan's click) still reads the mask. The outline is how the Zone is DRAWN.
 *
 * Drawn on a relief, a Zone must have points every metre (it is draped by its points): the outline is therefore
 * shared out over a grid of `step` metres, each cell cut along the relief's diagonal ((x0, z1)–(x1, z0), as the
 * painted Zones' cells): a cell wholly inside is its two triangles, a cell the outline crosses is the outline
 * clipped to each of the two triangles (so every piece lies in the plane of the ground under it).
 *
 * ⚠️ ZONES THAT OVERLAP ARE SHARED OUT TOGETHER (`trianglesOfOutlines`), as the painted Zones are: two sheets in
 * the same plane flicker (seen: speckles all along the edge of a car park mapped over a square). In each half
 * cell the LAST Zone shows whole, and an earlier one shows only what the later ones leave of it (its triangles
 * less theirs, exactly). No two Zones ever draw the same spot.
 *
 * Left to their mask (no outline): a ground with holes, a Zone changed after the import (painted on, carved by
 * a farm plot), and what is made from a mask alone (lawns read on the aerial photo).
 */

const EPS = 1e-9;
const round = (v) => Math.round(v * 100) / 100;

/** Twice the signed area of a ring of [x, z] points. */
function area2(ring){
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return a;
}

/** A ring cleaned: no point repeated, none on the line between its neighbours. Fewer than 3 left: []. */
function cleaned(ring){
  const pts = ring.filter((p, i) => { const q = ring[(i + ring.length - 1) % ring.length]; return Math.abs(p[0] - q[0]) > EPS || Math.abs(p[1] - q[1]) > EPS; });
  for (let changed = true; changed && pts.length >= 3;) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) <= EPS) { pts.splice(i, 1); changed = true; break; }
    }
  }
  return pts.length >= 3 ? pts : [];
}

/**
 * A ring clipped to a CONVEX window (Sutherland–Hodgman). `inside(p)`: is p on the window's side of an edge;
 * `cross(a, b)`: where the segment a–b meets that edge. One call per edge of the window.
 */
function clipBy(ring, inside, cross){
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], ia = inside(a), ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) out.push(cross(a, b));
  }
  return out;
}
const atX = (x) => (a, b) => [x, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])];
const atZ = (z) => (a, b) => [a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]), z];

/** A ring clipped to the rectangle [x0, x1] × [z0, z1]. */
function clipToRect(ring, x0, z0, x1, z1){
  let r = clipBy(ring, (p) => p[0] >= x0, atX(x0));
  if (r.length) r = clipBy(r, (p) => p[0] <= x1, atX(x1));
  if (r.length) r = clipBy(r, (p) => p[1] >= z0, atZ(z0));
  if (r.length) r = clipBy(r, (p) => p[1] <= z1, atZ(z1));
  return r;
}

/**
 * The OUTLINE kept for an imported ground: its ring (world points { x, z }, closed or not) cut to the square of
 * half side `h`, as [[x, z]…] rounded to the centimetre, not closed; null when less than a triangle is left.
 */
export function outlineOfRing(ring, h){
  if (!Array.isArray(ring) || ring.length < 3) return null;
  let pts = ring.map(p => [p.x, p.z]);
  const first = pts[0], last = pts[pts.length - 1];
  if (Math.abs(first[0] - last[0]) < EPS && Math.abs(first[1] - last[1]) < EPS) pts = pts.slice(0, -1);
  pts = cleaned(clipToRect(pts, -h, -h, h, h).map(p => [round(p[0]), round(p[1])]));
  return pts.length >= 3 && Math.abs(area2(pts)) > 1e-4 ? pts : null;
}

/** Is this `world` drawn by its exact outline? */
export const hasOutline = (w) => !!(w && Array.isArray(w.outline) && w.outline.length >= 3);

/** An outline moved by (dx, dz). */
export function movedOutline(outline, dx, dz){
  return outline.map(p => [p[0] + dx, p[1] + dz]);
}

/** An outline turned by `angle` about `centre` ({ x, z }), in the sense a rectangular Zone turns (terrain-plan.js). */
export function turnedOutline(outline, angle, centre){
  const c = Math.cos(angle), s = Math.sin(angle);
  return outline.map(p => { const x = p[0] - centre.x, z = p[1] - centre.z; return [centre.x + x * c - z * s, centre.z + x * s + z * c]; });
}

/** Is the point (x, z) in the ring? */
function inRing(ring, x, z){
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** The triangles of a simple ring (ear clipping); a ring that defeats it (degenerate) gives the ears found so far. */
function earClip(ring){
  const pts = cleaned(ring);
  const out = [];
  if (pts.length < 3) return out;
  if (area2(pts) < 0) pts.reverse();
  const idx = pts.map((_, i) => i);
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = idx.length * idx.length + 8;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let k = 0; k < idx.length; k++) {
      const ia = idx[(k + idx.length - 1) % idx.length], ib = idx[k], ic = idx[(k + 1) % idx.length];
      const a = pts[ia], b = pts[ib], c = pts[ic];
      const turn = cross(a, b, c);
      if (turn < -EPS) continue;                       // a reflex corner is no ear
      if (turn > EPS) {
        // An ear holds no other point of the ring.
        let empty = true;
        for (const j of idx) {
          if (j === ia || j === ib || j === ic) continue;
          const p = pts[j];
          if (cross(a, b, p) >= -EPS && cross(b, c, p) >= -EPS && cross(c, a, p) >= -EPS
            && !((Math.abs(p[0] - a[0]) < EPS && Math.abs(p[1] - a[1]) < EPS) || (Math.abs(p[0] - b[0]) < EPS && Math.abs(p[1] - b[1]) < EPS) || (Math.abs(p[0] - c[0]) < EPS && Math.abs(p[1] - c[1]) < EPS))) { empty = false; break; }
        }
        if (!empty) continue;
        out.push([a, b, c]);
      }
      idx.splice(k, 1);                                // the ear cut off (or a flat corner dropped)
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3 && cross(pts[idx[0]], pts[idx[1]], pts[idx[2]]) > EPS) out.push([pts[idx[0]], pts[idx[1]], pts[idx[2]]]);
  return out;
}

/** The cells of the grid a ring's edges pass through: a Set of « i,j ». */
function crossedCells(ring, step){
  const cells = new Set();
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k], b = ring[(k + 1) % ring.length];
    // Where the edge meets the grid's lines, in order along it; the cell between two meetings is crossed.
    const ts = [0, 1];
    for (const d of [0, 1]) {
      const lo = Math.min(a[d], b[d]), hi = Math.max(a[d], b[d]);
      if (hi - lo < EPS) continue;
      for (let g = Math.ceil(lo / step - EPS); g * step <= hi + EPS; g++) ts.push((g * step - a[d]) / (b[d] - a[d]));
    }
    ts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < ts.length; i++) {
      const t0 = Math.max(0, Math.min(1, ts[i])), t1 = Math.max(0, Math.min(1, ts[i + 1]));
      const t = (t0 + t1) / 2, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      cells.add(`${Math.floor(x / step)},${Math.floor(z / step)}`);
      // An edge running ALONG a grid line touches the cells on both its sides.
      if (Math.abs(x / step - Math.round(x / step)) < 1e-7) cells.add(`${Math.round(x / step) - 1},${Math.floor(z / step)}`);
      if (Math.abs(z / step - Math.round(z / step)) < 1e-7) cells.add(`${Math.floor(x / step)},${Math.round(z / step) - 1}`);
    }
  }
  return cells;
}

/**
 * The two halves of the cell (i, j), on either side of the relief's diagonal (x0, z1)–(x1, z0): two triangles.
 */
function halvesOfCell(i, j, step){
  const x0 = i * step, z0 = j * step, x1 = x0 + step, z1 = z0 + step;
  return [[[x0, z0], [x1, z0], [x0, z1]], [[x1, z0], [x1, z1], [x0, z1]]];
}

/** The outline's piece in a triangle of the grid (convex), as triangles: the ring clipped to it. */
function pieceInTriangle(ring, t){
  let r = ring;
  // Counter-clockwise or not, the inside of the triangle is on the side of its third point.
  for (let e = 0; e < 3 && r.length; e++) {
    const p = t[e], q = t[(e + 1) % 3], o = t[(e + 2) % 3];
    const side = (m) => (q[0] - p[0]) * (m[1] - p[1]) - (q[1] - p[1]) * (m[0] - p[0]);
    const sign = side(o) >= 0 ? 1 : -1;
    r = clipBy(r, (m) => sign * side(m) >= -EPS, (m, n) => { const fm = side(m), fn = side(n), k = fm / (fm - fn); return [m[0] + (n[0] - m[0]) * k, m[1] + (n[1] - m[1]) * k]; });
  }
  return r.length >= 3 ? earClip(r) : [];
}

/**
 * A CONVEX polygon less a triangle: the convex pieces of `poly` that lie outside `t` (one per edge of the
 * triangle at most). What is cut off beyond an edge is a piece; what is left goes on to the next edge.
 */
function convexLess(poly, t){
  const out = [];
  let rest = area2(poly) < 0 ? poly.slice().reverse() : poly;
  const tri = area2(t) < 0 ? [t[0], t[2], t[1]] : t;
  for (let e = 0; e < 3 && rest.length >= 3; e++) {
    const p = tri[e], q = tri[(e + 1) % 3];
    const side = (m) => (q[0] - p[0]) * (m[1] - p[1]) - (q[1] - p[1]) * (m[0] - p[0]);   // > 0: inside the triangle
    const cross = (m, n) => { const fm = side(m), fn = side(n), k = fm / (fm - fn); return [m[0] + (n[0] - m[0]) * k, m[1] + (n[1] - m[1]) * k]; };
    const outside = cleaned(clipBy(rest, (m) => side(m) <= EPS, cross));
    if (outside.length >= 3 && Math.abs(area2(outside)) > 1e-10) out.push(outside);
    rest = cleaned(clipBy(rest, (m) => side(m) >= -EPS, cross));
  }
  return out;
}

/** Triangles less the triangles already laid over them (`covered`): what of them still shows, as triangles. */
function uncovered(tris, covered){
  let polys = tris;
  for (const c of covered) {
    polys = polys.flatMap(p => convexLess(p, c));
    if (!polys.length) break;
  }
  // Each piece is convex: a fan from its first point.
  const out = [];
  for (const p of polys) for (let k = 1; k + 1 < p.length; k++) out.push([p[0], p[k], p[k + 1]]);
  return out;
}

/** The side of a cell (m): the grid the imported Zones' masks are on. */
export const OUTLINE_STEP = 1;

/**
 * THE TRIANGLES OF SEVERAL ZONES' OUTLINES TAKEN TOGETHER, none over another. `outlines`: each Zone's outline
 * (null for a Zone without one: it takes no part), in the Zones' order (a later Zone lies over an earlier one).
 * Returns, for each, its triangles [[ [x, z], [x, z], [x, z] ]…]: in every half cell the last Zone shows whole
 * (its exact piece), and each earlier one shows what the later ones leave of it.
 */
export function trianglesOfOutlines(outlines, step = OUTLINE_STEP){
  const out = (outlines || []).map(() => []);
  // For each cell: the Zones that hold it whole, and those whose outline crosses it.
  const cells = new Map();
  const cell = (key) => { if (!cells.has(key)) cells.set(key, []); return cells.get(key); };
  (outlines || []).forEach((ring, k) => {
    if (!Array.isArray(ring) || ring.length < 3) return;
    const crossed = crossedCells(ring, step);
    for (const key of crossed) cell(key).push({ k, whole: false });
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of ring) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    for (let j = Math.floor(z0 / step); j * step < z1; j++) {
      for (let i = Math.floor(x0 / step); i * step < x1; i++) {
        const key = `${i},${j}`;
        if (!crossed.has(key) && inRing(ring, (i + 0.5) * step, (j + 0.5) * step)) cell(key).push({ k, whole: true });
      }
    }
  });
  for (const [key, zones] of cells) {
    const [i, j] = key.split(',').map(Number);
    zones.sort((a, b) => b.k - a.k);   // the last Zone first: it shows whole
    for (const half of halvesOfCell(i, j, step)) {
      const covered = [];
      for (const z of zones) {
        const own = z.whole ? [half] : pieceInTriangle(outlines[z.k], half);
        if (own.length) out[z.k].push(...(covered.length ? uncovered(own, covered) : own));
        if (z.whole) break;            // nothing under it shows
        covered.push(...own);
      }
    }
  }
  return out;
}
