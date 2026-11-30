/**
 * src/rails.js: A RAILWAY OR TRAMWAY TRACK, a Path of its own kind (`tracéType: 'rails'`). Pure.
 *
 * One track per Path, at the standard gauge (1.435 m), in one of three styles (`railStyle`, saved):
 *   - 'ballast': a 3 m bed of ballast, a sleeper every 60 cm, the rails standing on them (a railway);
 *   - 'noye':    the rails flush in a paved strip (a tramway in a street);
 *   - 'gazon':   the rails in a strip of grass (a tramway on a lawn).
 * The decisions are here (which style, where each sleeper and rail goes, the sleepers as one geometry's numbers);
 * src/scene3d.js builds the meshes and lays them on the relief.
 *
 * Out of this: overhead lines, platforms and stations, points, level-crossing gates, narrow gauge.
 */
import { offsetPolyline } from './osm-scene.js';

/** The distance between the inner faces of the two rails (m): the standard gauge, fixed. */
export const RAIL_GAUGE_M = 1.435;
/** A rail's head (its width seen from above) and its height above its sleepers (m). */
export const RAIL_HEAD_M = 0.07, RAIL_HEIGHT_M = 0.15;
/** A sleeper: one every SPACING along the track, LENGTH across it, WIDTH along it, HEIGHT high (m). */
export const SLEEPER = Object.freeze({ spacing: 0.6, length: 2.4, width: 0.25, height: 0.12 });

/**
 * The styles: the bed's width and height (m), whether it has sleepers, how high the rails stand above the bed
 * (m), and the bed's flat colour.
 */
const STYLES = Object.freeze({
  ballast: Object.freeze({ width: 3, bed: 0.25, sleepers: true, rail: RAIL_HEIGHT_M, colour: '#8a847b' }),
  noye:    Object.freeze({ width: 2.6, bed: 0, sleepers: false, rail: 0.025, colour: '#77736c' }),
  gazon:   Object.freeze({ width: 2.6, bed: 0, sleepers: false, rail: 0.06, colour: '#6f9648' }),
});
/** The styles' ids, in the order of the window's list. */
export const RAIL_STYLES = Object.freeze(Object.keys(STYLES));
/** The style of a track that says none. */
export const RAIL_STYLE_DEFAULT = 'ballast';
/** The steel of the rails. */
export const RAIL_COLOUR = '#70757a';
/** The sleepers (weathered wood or concrete). */
export const SLEEPER_COLOUR = '#5b5148';

/** A style by its id. Throws on an unknown id. */
export function railStyle(id){
  if (!Object.prototype.hasOwnProperty.call(STYLES, id)) throw new Error(`rails: unknown style "${id}"`);
  return STYLES[id];
}

/** The style id of a track Path: its own when it is one, else the default (a file from elsewhere). */
export function railStyleOf(o){
  return o && RAIL_STYLES.includes(o.railStyle) ? o.railStyle : RAIL_STYLE_DEFAULT;
}

/** The width of a track's bed (m): the Path's 3D width (what stands clear of it, its stroke on the plan). */
export const railBedWidth = (styleId) => railStyle(styleId).width;

/** The two rails' centre lines, from the track's centre line: [left, right] polylines. */
export function railLines(pts){
  const d = (RAIL_GAUGE_M + RAIL_HEAD_M) / 2;
  return [offsetPolyline(pts, d), offsetPolyline(pts, -d)];
}

/**
 * Where the sleepers go along a centre line: a whole number of them, SPACING apart at most, the same half gap
 * at both ends. Each { x, z, tx, tz } (its middle, the track's direction there).
 */
export function sleeperLayout(pts, spacing = SLEEPER.spacing){
  const segs = [];
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-9) continue;
    segs.push({ a, b, len, from: total });
    total += len;
  }
  if (!segs.length) return [];
  const n = Math.max(1, Math.ceil(total / spacing - 1e-9));
  const step = total / n, out = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const d = (i + 0.5) * step;
    while (k + 1 < segs.length && d > segs[k].from + segs[k].len) k++;
    const s = segs[k], t = (d - s.from) / s.len;
    out.push({ x: s.a.x + (s.b.x - s.a.x) * t, z: s.a.z + (s.b.z - s.a.z) * t, tx: (s.b.x - s.a.x) / s.len, tz: (s.b.z - s.a.z) / s.len });
  }
  return out;
}

/**
 * Every sleeper of a track as ONE geometry's numbers (a box each: 8 vertices, 12 triangles), from `y0` up:
 * { positions: Float32Array, indices: Uint32Array, count }. One mesh for a whole track: a kilometre is 1 667
 * sleepers.
 */
export function sleepersGeometry(layout, y0 = 0, size = SLEEPER){
  const positions = new Float32Array(layout.length * 24), indices = new Uint32Array(layout.length * 36);
  const hl = size.length / 2, hw = size.width / 2;
  // The box's faces, by its corners (bottom 0-3, top 4-7), wound outwards.
  const FACES = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  layout.forEach((s, i) => {
    // Across the track: the tangent turned a quarter.
    const nx = -s.tz, nz = s.tx;
    const corners = [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]];
    for (let c = 0; c < 8; c++) {
      const [u, v] = corners[c % 4];
      positions[i * 24 + c * 3] = s.x + nx * u + s.tx * v;
      positions[i * 24 + c * 3 + 1] = y0 + (c < 4 ? 0 : size.height);
      positions[i * 24 + c * 3 + 2] = s.z + nz * u + s.tz * v;
    }
    for (let f = 0; f < 36; f++) indices[i * 36 + f] = i * 8 + FACES[f];
  });
  return { positions, indices, count: layout.length };
}
