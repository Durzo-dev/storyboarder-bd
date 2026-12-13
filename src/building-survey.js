/**
 * @file building-survey.js
 * What a building SURVEY adds to OpenStreetMap. In France: the IGN BD TOPO, read from its WFS answer
 * (layer BDTOPO_V3:batiment), building by building:
 *   - the EAVES height (`hauteur`: from the lowest point of the ground to the lowest point of the roof,
 *     measured: 60 of 60 buildings in a sample of Eguisheim) and the roof's own height (highest minus lowest
 *     point of the roof), hence its pitch;
 *   - the use (residential, religious, commercial, annex…);
 *   - the materials of the walls and of the roof, from the land registry (about a third of the buildings):
 *     each digit of the code is a material (walls: 1 stone, 2 millstone, 3 concrete, 4 brick, 5 breeze
 *     block, 6 wood, 9 other; roof: 1 tiles, 2 slate, 3 zinc or aluminium, 4 concrete, 9 other); 0 or empty:
 *     unknown. Stone or brick with wood is a half-timbered house.
 * The survey is matched to the OSM buildings by footprint; a surveyed building OSM lacks is added. PURE.
 */
import { projector } from './geo-local.js';

/**
 * South of this latitude, a tiled roof is of barrel tiles (the Midi, the Rhône valley, the South-West); north
 * of it, of flat tiles. Rough: the real limit is a band, not a line (seen: Montpellier drawn with Alsace's
 * flat tiles).
 */
export const SOUTH_OF = 46;

/** The attribution the BD TOPO licence (Etalab 2.0) asks for. */
export const BDTOPO_ATTRIBUTION = '© IGN, BD TOPO®';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

function signedArea(pts){
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.z - q.x * p.z; }
  return a / 2;
}

/** The centre of mass of a polygon (falls back to the mean of its points when it has no area). */
function centroidOf(pts){
  const a = signedArea(pts);
  if (Math.abs(a) < 1e-9) return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, z: pts.reduce((s, p) => s + p.z, 0) / pts.length };
  let x = 0, z = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], k = p.x * q.z - q.x * p.z;
    x += (p.x + q.x) * k; z += (p.z + q.z) * k;
  }
  return { x: x / (6 * a), z: z / (6 * a) };
}

/** Is `p` inside the polygon `q` (even-odd)? */
function insidePolygon(p, q){
  let d = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    if ((q[i].z > p.z) !== (q[j].z > p.z) && p.x < (q[j].x - q[i].x) * (p.z - q[i].z) / (q[j].z - q[i].z) + q[i].x) d = !d;
  }
  return d;
}

/**
 * A POINT INSIDE a footprint: its centre of mass, or, when that falls outside it (a palace in a U round its
 * forecourt, an L, a ring: seen in Dijon, where the survey's palace was laid a second time over OSM's), the
 * middle of the widest stretch of the footprint on the east-west line through that centre.
 */
export function innerPoint(pts){
  const c = centroidOf(pts);
  if (insidePolygon(c, pts)) return c;
  const xs = [];
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.z > c.z) !== (b.z > c.z)) xs.push(a.x + (c.z - a.z) / (b.z - a.z) * (b.x - a.x));
  }
  xs.sort((p, q) => p - q);
  let best = null;
  for (let k = 0; k + 1 < xs.length; k += 2) if (!best || xs[k + 1] - xs[k] > best[1] - best[0]) best = [xs[k], xs[k + 1]];
  return best ? { x: (best[0] + best[1]) / 2, z: c.z } : c;
}

/** The digits of a material code ('16' → [1, 6]), unknown (0) left out. */
const digitsOf = (code) => [...String(code || '')].map(Number).filter(n => n >= 1 && n <= 9);

/**
 * The surveyed buildings of a BD TOPO WFS answer, in local metres around `centre` (x to the east, z to the
 * south): [{ id, footprint, holes, area, centre, eaves, roofRise, use, walls, roof, light }]. `footprint`: the
 * outer ring of the first polygon, without its closing point; `holes`: its inner rings (courtyards), likewise. A feature without a usable footprint is left
 * out.
 */
export function readBdTopo(geojson, centre){
  const { toLocal } = projector(centre);
  const out = [];
  for (const f of (geojson && Array.isArray(geojson.features)) ? geojson.features : []) {
    const g = f && f.geometry, p = (f && f.properties) || {};
    const ring = g && g.type === 'MultiPolygon' ? g.coordinates?.[0]?.[0] : g && g.type === 'Polygon' ? g.coordinates?.[0] : null;
    if (!Array.isArray(ring) || ring.length < 4) continue;
    const pts = ring.map(c => (Array.isArray(c) && finite(c[0]) && finite(c[1]) ? toLocal({ lat: c[1], lon: c[0] }) : null));
    if (pts.some(q => !q)) continue;
    const last = pts[pts.length - 1];
    if (Math.hypot(last.x - pts[0].x, last.z - pts[0].z) < 0.01) pts.pop();
    const area = Math.abs(signedArea(pts));
    if (pts.length < 3 || area < 1) continue;
    const low = p.altitude_minimale_toit, high = p.altitude_maximale_toit;
    // Its courtyards (#484b): the polygon's inner rings, without their closing point.
    const inner = (g.type === 'MultiPolygon' ? g.coordinates?.[0] : g.coordinates || []).slice(1);
    const holes = inner.map(r => (Array.isArray(r) ? r.map(c => (Array.isArray(c) && finite(c[0]) && finite(c[1]) ? toLocal({ lat: c[1], lon: c[0] }) : null)) : []))
      .filter(r => r.length >= 4 && r.every(Boolean)).map(r => r.slice(0, -1));
    out.push({
      id: String(f.id || ''),
      footprint: pts,
      holes,
      area,
      centre: innerPoint(pts),
      eaves: finite(p.hauteur) && p.hauteur > 0 ? p.hauteur : null,
      roofRise: finite(low) && finite(high) && high >= low ? high - low : null,
      use: typeof p.usage_1 === 'string' ? p.usage_1 : null,
      walls: digitsOf(p.materiaux_des_murs),
      roof: digitsOf(p.materiaux_de_la_toiture),
      light: p.construction_legere === true,
      south: centre.lat < SOUTH_OF,
    });
  }
  return out;
}

/**
 * The surveyed building that is this OSM footprint (local metres, world frame): one whose outline holds the
 * footprint's inner point (innerPoint: its centre of mass when it is inside), of a comparable area (between 0.4 and 2.5 times), the closest in area. Taken
 * buildings (`taken`, a Set of ids) are skipped, and the match is added to it. null if none.
 */
export function matchSurvey(footprint, surveys, taken = new Set()){
  const c = innerPoint(footprint), area = Math.abs(signedArea(footprint));
  let best = null, bestGap = Infinity;
  for (const s of surveys) {
    if (taken.has(s.id)) continue;
    const ratio = s.area / area;
    if (ratio < 0.4 || ratio > 2.5) continue;
    if (!insidePolygon(c, s.footprint) && !insidePolygon(s.centre, footprint)) continue;
    const gap = Math.abs(Math.log(ratio));
    if (gap < bestGap) { bestGap = gap; best = s; }
  }
  if (best) taken.add(best.id);
  return best;
}

/** The OSM `building` value that stands for a surveyed building's use (the defaults per type follow it). */
export function buildingTypeOf(survey){
  const use = survey && survey.use;
  if (use === 'Religieux') return 'church';
  if (use === 'Commercial et services') return 'commercial';
  if (use === 'Résidentiel') return 'house';
  if (use === 'Industriel') return 'industrial';
  if (use === 'Agricole') return 'farm_auxiliary';
  if (use === 'Annexe' || (survey && survey.light)) return 'shed';
  return 'yes';
}

/**
 * The narrowest width of a footprint (its smallest extent across any of its edges' directions): a pitched
 * roof rises over half of it.
 */
function narrowWidth(footprint){
  let best = Infinity;
  for (let i = 0; i < footprint.length; i++) {
    const a = footprint[i], b = footprint[(i + 1) % footprint.length], l = Math.hypot(b.x - a.x, b.z - a.z);
    if (l < 0.5) continue;
    const nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l;
    let lo = Infinity, hi = -Infinity;
    for (const p of footprint) { const d = p.x * nx + p.z * nz; lo = Math.min(lo, d); hi = Math.max(hi, d); }
    best = Math.min(best, hi - lo);
  }
  return Number.isFinite(best) ? best : 0;
}

/** The distance from p to a closed ring's edges. */
function distanceToRingOf(p, ring){
  let d = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
    d = Math.min(d, Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz)));
  }
  return d;
}

/**
 * How far a pitched roof climbs (m, flat): the farthest a point of the footprint is from its edges, courtyards
 * (`holes`) included: a roof rises from every edge, so to the middle of its widest part, half a wing's depth
 * round a courtyard. Sampled every metre (finer on a small footprint).
 */
export function roofHalfSpan(footprint, holes = []){
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of footprint) { x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
  const step = Math.max(0.25, Math.min(1, Math.min(x1 - x0, z1 - z0) / 20));
  let best = 0;
  for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) {
    const p = { x, z };
    if (!insidePolygon(p, footprint) || holes.some(h => insidePolygon(p, h))) continue;
    best = Math.max(best, Math.min(distanceToRingOf(p, footprint), ...holes.map(h => distanceToRingOf(p, h))));
  }
  return best;
}

/**
 * A pitched roof climbs from its edges to the middle of its widest part (roofHalfSpan): on a wide footprint, a
 * usual pitch makes it a slope as high as the building (#484, seen on the quai de la Tournelle: a block of
 * 48 × 55 m, its courtyard lost, its roof at 35° rising 17 m, a striped plane taken for a wall). The pitch
 * (degrees) lowered so the roof rises no more than `rise` metres, 5° at the least; unchanged when it already does.
 */
export function pitchWithin(pitch, rise, footprint, holes = []){
  const half = roofHalfSpan(footprint, holes);
  if (!(half > 0.5) || !(rise > 0)) return pitch;
  const most = Math.atan(rise / half) * 180 / Math.PI;
  return most >= pitch ? pitch : Math.max(5, Math.round(most));
}

/** How high a roof nothing measured may rise (m): a tall house's roof; a wider footprint gets a lower pitch. */
export const MAX_GUESSED_RISE = 6;

/**
 * The roof from the survey: flat when it rises less than 0.5 m; else its pitch (degrees, 10 to 60) from its
 * height over half the footprint's narrow width. null when the survey says nothing of the roof.
 */
export function surveyedRoof(survey, footprint, holes = []){
  // The LiDAR's reading (height-reading.js) first: measured, not deduced.
  const l = survey && survey.lidar;
  // Its pitch as measured, but no higher than the roof it measured (top over eaves): the median slope of a
  // mansard or of a few steep parts, spread over a whole block, would raise the roof far above it.
  if (l) return l.flat ? { flat: true, lidar: true } : { flat: false, pitch: finite(l.top) && finite(l.eaves) ? pitchWithin(l.pitch, l.top - l.eaves, footprint, holes) : l.pitch, hip: !!l.hip, ridge: l.ridge || null, lidar: true };
  if (!survey || !finite(survey.roofRise)) return null;
  if (survey.roofRise < 0.5) return { flat: true };
  const half = narrowWidth(footprint) / 2;
  if (!(half > 0.5)) return null;
  const pitch = Math.atan(survey.roofRise / half) * 180 / Math.PI;
  return { flat: false, pitch: Math.round(Math.min(60, Math.max(10, pitch))) };
}

// ── Finishes: what the walls and the roof are made of ────────────────────────────────────────────

const STONE = 'int:facade:pierre', RENDER = 'int:facade:enduit', BRICKS = 'int:trace:muret', WOOD = 'int:trace:cloture';
/** The tint of a brick facade with no colour of its own: the low wall's bricks, reddened. */
export const BRICK_TINT = '#a65a42';
const FLAT_TILES = 'int:toit:tuiles-plates', BARREL_TILES = 'int:toit:tuiles-canal', SLATE = 'int:toit:ardoise';
const METAL = '#8d9399', CONCRETE = '#9a948c';
const COLOURS = { white: '#f2efe8', beige: '#d8c9a8', cream: '#eee3c6', yellow: '#e2c46a', ochre: '#c99a4b', orange: '#d98c4a',
  red: '#a8483a', brown: '#7a5640', grey: '#9a9a96', gray: '#9a9a96', pink: '#d9a5a0', blue: '#7f97b3', green: '#8fa680', black: '#3a3a3a' };
const colourOf = (v) => {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return '#' + [...s.slice(1)].map(c => c + c).join('');
  return COLOURS[s] || null;
};
const finish = (texture, couleur) => (texture || couleur ? { texture: texture || null, couleur: couleur || null } : null);

/**
 * The facade's finish ({ texture, couleur } of batiment-revetements.js), or null for the default render.
 * OSM first (`building:material`, `building:colour`), then the survey (the BD TOPO's materials, or the BDNB's
 * where it is silent, bdnb.js): stone shows its dressed stone, brick its bricks, wood its boards; every other wall (nothing known, a colour alone, concrete, breeze block) its render,
 * tinted by that colour (or the one read later on a street photo). Only a half-timbered house (wood with
 * another material) keeps the plain render: its facade is #468d's.
 */
export function wallFinishOf(tags = {}, survey = null){
  const colour = colourOf(tags['building:colour']);
  const m = tags['building:material'];
  if (m === 'stone' || m === 'sandstone' || m === 'limestone') return finish(STONE, colour);
  if (m === 'wood') return finish(WOOD, colour);
  if (m === 'brick') return finish(BRICKS, colour || BRICK_TINT);
  const d = (survey && Array.isArray(survey.walls)) ? survey.walls : [];   // a LiDAR-only reading has none
  if (!m && !colour && d.length && d.every(n => n === 1 || n === 2)) return finish(STONE, null);
  if (!m && !colour && d.length && d.every(n => n === 6)) return finish(WOOD, null);
  if (!m && !colour && d.length && d.every(n => n === 4)) return finish(BRICKS, BRICK_TINT);
  if (!m && d.includes(6) && d.length > 1) return null;
  return finish(RENDER, colour);
}

/**
 * A roof's finish read on the aerial photo (aerial-reading.js): 'tiles' (barrel tiles in the south, flat
 * ones elsewhere, as roofFinishOf) or 'grey' (zinc or metal: the grey of a pitched roof from above).
 */
export function roofFinishRead(kind, south = false){
  if (kind === 'tiles') return finish(south ? BARREL_TILES : FLAT_TILES, null);
  if (kind === 'grey') return finish(null, METAL);
  return null;
}

/**
 * The roof's finish: OSM first (`roof:material`, `roof:colour`), then the survey's first known material.
 * Tiles: barrel tiles in the south (`survey.south`, SOUTH_OF), flat tiles elsewhere.
 */
export function roofFinishOf(tags = {}, survey = null){
  const colour = colourOf(tags['roof:colour']);
  const m = tags['roof:material'];
  const tiles = survey && survey.south ? BARREL_TILES : FLAT_TILES;
  if (m === 'roof_tiles' || m === 'tile' || m === 'tiles') return finish(tiles, colour);
  if (m === 'slate') return finish(SLATE, colour);
  if (m === 'metal' || m === 'zinc' || m === 'copper' || m === 'tin') return finish(null, colour || METAL);
  if (m === 'concrete') return finish(null, colour || CONCRETE);
  if (colour) return finish(null, colour);
  const first = survey && Array.isArray(survey.roof) && survey.roof.length ? survey.roof[0] : 0;
  if (first === 1) return finish(tiles, null);
  if (first === 2) return finish(SLATE, null);
  if (first === 3) return finish(null, METAL);
  if (first === 4) return finish(null, CONCRETE);
  return null;
}
