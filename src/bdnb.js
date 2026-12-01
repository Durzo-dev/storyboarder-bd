/**
 * @file bdnb.js
 * WHAT THE BDNB ADDS TO A BUILDING (#482g, France): the « Base de données nationale des bâtiments » of the CSTB
 * (open API, no key, Licence Ouverte 2.0) knows, for a « group of buildings » (the buildings of one plot that
 * touch), the YEAR IT WAS BUILT (the facades by era, #477b), how many LEVELS it has, and what its walls and roof
 * are made of (the land registry's words: « PIERRE », « BOIS - BRIQUES », « TUILES », « ARDOISES - ZINC
 * ALUMINIUM »…). PURE.
 *
 * MEASURED (1 Dec. 2026): the API answers 10 groups a page AT MOST (`limit` above 10 is ignored), 120 requests a
 * minute, about half a second a page (0.8 s for 8 at once); 383 groups in 300 m around Eguisheim's centre, 216
 * around the place de la Comédie. Its boxes and outlines are in Lambert-93 (EPSG:2154), hence the projection
 * here. The pages are asked by electron/bibliotheque/real-place.js (`bdnb`).
 *
 * A record is attached to the OSM building whose centre one of its outlines holds; a group often covers several
 * OSM buildings (a house and its barn): each takes the same record.
 */
import { projector } from './geo-local.js';
import { SOUTH_OF } from './building-survey.js';

/** The attribution the licence asks for. */
export const BDNB_ATTRIBUTION = '© CSTB, BDNB';

// ── Lambert-93 (RGF93, conic conformal, two standard parallels 44° and 49°, origin 46.5° N 3° E) ─────────────

const RAD = Math.PI / 180;
const A = 6378137, F = 1 / 298.257222101, E = Math.sqrt(2 * F - F * F);
const X0 = 700000, Y0 = 6600000, LON0 = 3 * RAD;
const mOf = (phi) => Math.cos(phi) / Math.sqrt(1 - E * E * Math.sin(phi) ** 2);
const tOf = (phi) => Math.tan(Math.PI / 4 - phi / 2) / ((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi))) ** (E / 2);
const N = (Math.log(mOf(44 * RAD)) - Math.log(mOf(49 * RAD))) / (Math.log(tOf(44 * RAD)) - Math.log(tOf(49 * RAD)));
const BIG_F = mOf(44 * RAD) / (N * tOf(44 * RAD) ** N);
const rhoOf = (phi) => A * BIG_F * tOf(phi) ** N;
const RHO0 = rhoOf(46.5 * RAD);

/** A place in degrees → its Lambert-93 metres { x, y } (east, north). */
export function lambert93({ lat, lon }){
  const rho = rhoOf(lat * RAD), theta = N * (lon * RAD - LON0);
  return { x: X0 + rho * Math.sin(theta), y: Y0 + RHO0 - rho * Math.cos(theta) };
}

/** Lambert-93 metres → the place in degrees { lat, lon } (to well under a millimetre). */
export function fromLambert93({ x, y }){
  const dx = x - X0, dy = RHO0 - (y - Y0);
  const rho = Math.hypot(dx, dy), theta = Math.atan2(dx, dy);
  const t = (rho / (A * BIG_F)) ** (1 / N);
  let phi = Math.PI / 2 - 2 * Math.atan(t);
  for (let i = 0; i < 8; i++) phi = Math.PI / 2 - 2 * Math.atan(t * ((1 - E * Math.sin(phi)) / (1 + E * Math.sin(phi))) ** (E / 2));
  return { lat: phi / RAD, lon: (theta / N + LON0) / RAD };
}

/** The Lambert-93 box (whole metres, outwards) that holds a zone in degrees { south, west, north, east }. */
export function bdnbBox({ south, west, north, east }){
  const corners = [[south, west], [south, east], [north, west], [north, east]].map(([lat, lon]) => lambert93({ lat, lon }));
  return { xmin: Math.floor(Math.min(...corners.map(c => c.x))), ymin: Math.floor(Math.min(...corners.map(c => c.y))),
    xmax: Math.ceil(Math.max(...corners.map(c => c.x))), ymax: Math.ceil(Math.max(...corners.map(c => c.y))) };
}

// ── The records ──────────────────────────────────────────────────────────────────────────────────────────────

/** The land registry's words → the digits building-survey.js reads (walls: 1 stone … 6 wood; roof: 1 tiles …). */
const WALL_WORDS = [[/PIERRE/, 1], [/MEULI[EÈ]RE/, 2], [/B[EÉ]TON/, 3], [/BRIQUE/, 4], [/AGGLOM[EÉ]R[EÉ]/, 5], [/BOIS/, 6]];
const ROOF_WORDS = [[/TUILE/, 1], [/ARDOISE/, 2], [/ZINC|ALUMINIUM/, 3], [/B[EÉ]TON/, 4]];
/** « BOIS - BRIQUES » → [6, 4] (the order of the words kept); « INDETERMINE », « AUTRES », nothing: []. */
function digitsOfWords(text, words){
  if (typeof text !== 'string') return [];
  const out = [];
  for (const part of text.toUpperCase().split(/\s+-\s+/)) {
    const found = words.find(([re]) => re.test(part));
    if (found && !out.includes(found[1])) out.push(found[1]);
  }
  return out;
}
export const wallDigits = (text) => digitsOfWords(text, WALL_WORDS);
export const roofDigits = (text) => digitsOfWords(text, ROOF_WORDS);

const whole = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);

function signedArea(pts){
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p.x * q.z - q.x * p.z; }
  return s / 2;
}
function inside(p, ring){
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.z > p.z) !== (b.z > p.z) && p.x < (b.x - a.x) * (p.z - a.z) / (b.z - a.z) + a.x) odd = !odd;
  }
  return odd;
}

/**
 * The records of the API's rows, in local metres around `centre` (x to the east, z to the south):
 * [{ id, outlines: [[{ x, z }]], year, levels, walls, roof, south }]. `outlines`: the outer ring of each polygon
 * of the group, without its closing point. `year` (1000 to 2100), `levels` (1 to 60): null when unknown;
 * `walls`, `roof`: digits, empty when unknown. A row that says nothing of all four, or without an outline, is
 * left out.
 */
export function readBdnb(rows, centre){
  const { toLocal } = projector(centre);
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const g = row && row.geom_groupe;
    const polygons = g && g.type === 'MultiPolygon' ? g.coordinates : g && g.type === 'Polygon' ? [g.coordinates] : [];
    const outlines = [];
    for (const polygon of Array.isArray(polygons) ? polygons : []) {
      const ring = Array.isArray(polygon) ? polygon[0] : null;
      if (!Array.isArray(ring) || ring.length < 4) continue;
      if (!ring.every(c => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]))) continue;
      const pts = ring.map(c => toLocal(fromLambert93({ x: c[0], y: c[1] })));
      const last = pts[pts.length - 1];
      if (Math.hypot(last.x - pts[0].x, last.z - pts[0].z) < 0.01) pts.pop();
      if (pts.length >= 3 && Math.abs(signedArea(pts)) >= 1) outlines.push(pts);
    }
    const record = { id: String(row.batiment_groupe_id || ''), outlines, year: whole(row.annee_construction, 1000, 2100),
      levels: whole(row.nb_niveau, 1, 60), walls: wallDigits(row.mat_mur_txt), roof: roofDigits(row.mat_toit_txt), south: centre.lat < SOUTH_OF };
    if (!outlines.length || (record.year === null && record.levels === null && !record.walls.length && !record.roof.length)) continue;
    out.push(record);
  }
  return out;
}

/**
 * The record of a footprint (local metres): the one an outline of which holds the footprint's centre of mass;
 * of several (outlines that overlap), the one whose outline is the smallest. null if none.
 */
export function matchBdnb(footprint, records){
  let cx = 0, cz = 0, a = 0;
  for (let i = 0; i < footprint.length; i++) {
    const p = footprint[i], q = footprint[(i + 1) % footprint.length], w = p.x * q.z - q.x * p.z;
    cx += (p.x + q.x) * w; cz += (p.z + q.z) * w; a += w;
  }
  if (Math.abs(a) < 1e-9) return null;
  const c = { x: cx / (3 * a), z: cz / (3 * a) };
  let best = null, bestArea = Infinity;
  for (const r of records || []) for (const outline of r.outlines) {
    if (!inside(c, outline)) continue;
    const area = Math.abs(signedArea(outline));
    if (area < bestArea) { bestArea = area; best = r; }
  }
  return best;
}

/**
 * A building's survey (building-survey.js, readBdTopo; or null) completed by its record: the survey's materials
 * kept where it has any, the record's taken where it is silent; the record's `year` and `levels` added. The
 * survey itself when there is no record.
 */
export function completedSurvey(survey, record){
  if (!record) return survey;
  const s = survey || {};
  return { ...s, walls: Array.isArray(s.walls) && s.walls.length ? s.walls : record.walls,
    roof: Array.isArray(s.roof) && s.roof.length ? s.roof : record.roof, south: s.south !== undefined ? s.south : record.south,
    ...(record.year !== null ? { year: record.year } : {}), ...(record.levels !== null ? { levels: record.levels } : {}) };
}
