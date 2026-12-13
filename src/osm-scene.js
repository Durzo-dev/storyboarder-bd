/**
 * @file osm-scene.js
 * #457b-2, THE OSM TRANSLATOR: an OpenStreetMap extract becomes what a Scene is made of. PURE: no network,
 * no DOM, no ids; tested on real extracts (tests/fixtures/osm-*.json).
 *
 * Input: an Overpass answer (`out geom`: each way carries its `geometry`, as `{lat, lon}` or `[lat, lon]`),
 * the centre of the zone and its half side (metres). Output, in METRES in the Scene's frame (x to the
 * east, z to the SOUTH, as the top view: north is up):
 *   - buildings: COMPLETE buildings (walls per level from the footprint, levels from `building:levels` or
 *     `height`, else a default per type; roof from `roof:shape`, else per type; windows generated per
 *     level and per facade; a door on the facade facing the nearest road), each with its centre;
 *   - paths: roads, dirt paths, low walls, fences, hedges, barriers, rivers (`kind`, `world.pts`, width);
 *   - zones: grass, earth, sand, asphalt, water… as a painted mask (`world` as a painted Zone has it);
 *   - elements: trees and street lamps (`objType`, position).
 * The importer (#457b-4) turns these into Page objects (ids, panel, 2D frames, relief); the ground under
 * buildings is already flattened by the rendering (reliefEffectif3D).
 *
 * The defaults (level height, levels and roof per building type) come from the country's table
 * (real-place-sources.js). OSM gives no windows: they are GENERATED, a facade "inspired by", not a survey.
 */

import { vineRowAngle } from './vineyard.js';
import { creerBatiment } from './batiment.js';
import { ajouterEtage } from './batiment-niveaux.js';
import { ajouterContour } from './batiment-trace.js';
import { actualiserPieces, formesDesPieces, dansLaFace, pointInterieur } from './batiment-pieces.js';
import { fixerToit, hauteurDuToitEn, BORNES_TOIT } from './batiment-toits.js';
import { ajouterOuverture } from './batiment-ouvertures.js';
import { mondeDuMasque } from './terrain-zone-pinceau.js';
import { roundRing } from './terrain-plan.js';
import { outlineOfRing } from './zone-outline.js';
import { projector } from './geo-local.js';
import { rulesFor } from './real-place-sources.js';
import { facadeStyleOf, balconyAt, PLAIN_WINDOW, PLAIN_SPACING, HALL_TYPES, HALL_SPACING, hallWindow, flatRoofedBlock } from './facade-style.js';
import { withBalcony, RAILING_COLOURS } from './balconies.js';
import { monumentOf } from './monuments.js';
import { TREE_TYPES } from './constants.js';
import { genusOfTags, taxonOfTags } from './model-bank.js';
import { stepCountOf, STAIRS_WIDTH_M } from './stairs.js';
import { roofFromHeights, ridgeSense, partsFromHeights, leansOn, meanWidth } from './height-reading.js';
/** A level's floor slab (batiment.js DEFAUTS_BATIMENT.dalle): a measured eaves height is levels and slabs. */
const LEVEL_SLAB = 0.2;
import { BDNB_ATTRIBUTION, matchBdnb, completedSurvey } from './bdnb.js';
import { BDTOPO_ATTRIBUTION, matchSurvey, buildingTypeOf, surveyedRoof, wallFinishOf, roofFinishOf, pitchWithin, MAX_GUESSED_RISE } from './building-survey.js';

/** The attribution OSM data requires near the work (export credits, #457b-4). */
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors, ODbL';

/** The largest zone (metres of side): the relief's largest side (COTE_MAX_DU_RELIEF − 1). */
export const ZONE_SIDE_MAX = 400;

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** A geometry point, whether Overpass `{lat, lon}` or the compact `[lat, lon]`. */
function geoPoint(p){
  if (Array.isArray(p)) return finite(p[0]) && finite(p[1]) ? { lat: p[0], lon: p[1] } : null;
  return p && finite(p.lat) && finite(p.lon) ? { lat: p.lat, lon: p.lon } : null;
}

const round = (v) => Math.round(v * 1000) / 1000;
const roundPoint = (p) => ({ x: round(p.x), z: round(p.z) });

/** OSM `roof:shape` → the building editor's roof types. Unknown: the default for the building type. */
const ROOF_SHAPES = { flat: 'plat', gabled: 'deux-pans', hipped: 'quatre-pans', 'half-hipped': 'quatre-pans',
  pyramidal: 'quatre-pans', skillion: 'un-pan', mansard: 'quatre-pans', gambrel: 'deux-pans', saltbox: 'deux-pans' };

const ROADS = { motorway: 10, trunk: 9, primary: 8, secondary: 7, tertiary: 6.5, unclassified: 5, residential: 5,
  living_street: 4.5, service: 3.5, road: 5, pedestrian: 5,
  motorway_link: 5, trunk_link: 5, primary_link: 5, secondary_link: 5, tertiary_link: 5 };
/**
 * The roads that wear a centre line when OSM gives no lane count: the main roads, two-way. A residential
 * street, a lane, a service road have none in France (seen: dashes down every village street).
 */
const MARKED_ROADS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'motorway_link', 'trunk_link',
  'primary_link', 'secondary_link', 'tertiary_link'];

/** Does this road wear a centre line? `lanes` first (2 or more: yes; 1: no), else its type, never one-way. */
export function markingOf(tags){
  const lanes = parseInt(tags.lanes, 10);
  if (lanes >= 2) return true;
  if (lanes === 1 || tags.oneway === 'yes' || tags.oneway === '-1') return false;
  return MARKED_ROADS.includes(tags.highway);
}

/**
 * A built-up zone (buildings over this share of its ground) stands on a paved Ground, not on grass (seen:
 * grass between the blocks of a city centre). Under it (a suburb, a village with gardens): grass, as before.
 */
const BUILT_UP = 0.25;
/** The paved Ground of a built-up zone, and the covering of a flat roof OSM and the survey say nothing of. */
const URBAN_GROUND = 'béton', FLAT_ROOF = '#8f8b84';

/** A pavement's width when OSM gives none (metres): a common French pavement. */
const SIDEWALK_WIDTH = 1.8;

/**
 * The sides of a road that have a pavement drawn WITH the road (`sidewalk`, `sidewalk:both|left|right`):
 * { left, right } (OSM's left and right, along the way's direction). `separate` or `no`: none (a pavement
 * mapped as its own way comes as a `footway=sidewalk`).
 */
export function sidewalkSides(tags){
  const yes = (v) => v === 'yes';
  const s = tags.sidewalk;
  let left = s === 'both' || s === 'left' || s === 'yes', right = s === 'both' || s === 'right' || s === 'yes';
  if (yes(tags['sidewalk:both'])) left = right = true;
  if (yes(tags['sidewalk:left'])) left = true;
  if (yes(tags['sidewalk:right'])) right = true;
  if (tags['sidewalk:left'] === 'no' || tags['sidewalk:left'] === 'separate') left = false;
  if (tags['sidewalk:right'] === 'no' || tags['sidewalk:right'] === 'separate') right = false;
  return { left, right };
}

/**
 * A polyline moved sideways by `d` metres (positive: to its left, along its direction; x to the east, z to the
 * south), each corner on the bisector of its two segments (the shift bounded at a sharp corner).
 */
export function offsetPolyline(pts, d){
  const n = pts.length, out = [];
  const normal = (a, b) => { const l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return { x: (b.z - a.z) / l, z: -(b.x - a.x) / l }; };
  for (let i = 0; i < n; i++) {
    const n0 = i > 0 ? normal(pts[i - 1], pts[i]) : null, n1 = i < n - 1 ? normal(pts[i], pts[i + 1]) : null;
    let nx, nz, k = 1;
    if (n0 && n1) {
      nx = n0.x + n1.x; nz = n0.z + n1.z;
      const l = Math.hypot(nx, nz);
      if (l < 1e-6) { nx = n1.x; nz = n1.z; } else { nx /= l; nz /= l; k = Math.min(2, 1 / Math.max(0.5, nx * n1.x + nz * n1.z)); }
    } else { const m = n0 || n1; nx = m.x; nz = m.z; }
    out.push({ x: pts[i].x + nx * d * k, z: pts[i].z + nz * d * k });
  }
  return out;
}

/**
 * THE LEVELS OF DETAIL of an import (asked: richer is heavier, so one chooses), in order:
 *   - 'simple': the volumes from OSM, default roofs, roads, paths, Zones, trees and lamps;
 *   - 'detailed': and the IGN survey in France (heights, roofs, materials), materials from OSM, pavements,
 *     road signs, shrubs and benches;
 *   - 'realistic': and the facades (facade-style.js): shutters, stone surrounds, shop windows, by region.
 */
export const DETAIL_LEVELS = Object.freeze(['simple', 'detailed', 'realistic']);

/** How far from a building's outline an OSM entrance still belongs to it (metres): on it, give or take. */
const ENTRANCE_REACH = 1.5;

const DIRT_PATHS = { footway: 1.5, path: 1.2, track: 3, cycleway: 2, bridleway: 2 };
const BARRIERS = { wall: 'muret', retaining_wall: 'muret', city_wall: 'muret', fence: 'cloture', hedge: 'haie',
  guard_rail: 'barriere', railing: 'barriere' };
const WATERWAYS = { river: 8, canal: 6, stream: 2, ditch: 1, drain: 1 };
const ZONE_TYPES = {
  grass: 'herbe', meadow: 'herbe', village_green: 'herbe', recreation_ground: 'herbe', forest: 'herbe', wood: 'herbe',
  scrub: 'herbe', heath: 'herbe', grassland: 'herbe', cemetery: 'herbe',
  park: 'gazon', garden: 'gazon', pitch: 'gazon', golf_course: 'gazon',
  farmland: 'terre', orchard: 'terre', vineyard: 'terre', allotments: 'terre', construction: 'terre', brownfield: 'terre',
  sand: 'sable', beach: 'sable',
  water: 'eau', basin: 'eau', reservoir: 'eau',
  parking: 'bitume',
};
/** The mask step of an imported Zone (metres): a 400 m zone stays under 160 000 cells. */
const ZONE_STEP = 1;

// ── Geometry ────────────────────────────────────────────────────────────────────────────────────

function signedArea(pts){
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a.x * b.z - b.x * a.z; }
  return s / 2;
}

/** A closed footprint cleaned: no closing duplicate, no point closer than 30 cm, no near-straight corner. */
export function cleanFootprint(pts){
  const p = pts.slice();
  if (p.length > 1 && Math.hypot(p[0].x - p[p.length - 1].x, p[0].z - p[p.length - 1].z) < 1e-6) p.pop();
  let changed = true;
  while (changed && p.length > 3) {
    changed = false;
    for (let i = 0; i < p.length && p.length > 3; i++) {
      const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
      const ab = Math.hypot(b.x - a.x, b.z - a.z), bc = Math.hypot(c.x - b.x, c.z - b.z);
      // Twice the triangle's area over the base: b's distance to the line a–c.
      const ac = Math.hypot(c.x - a.x, c.z - a.z);
      const dist = ac > 1e-9 ? Math.abs((c.x - a.x) * (a.z - b.z) - (a.x - b.x) * (c.z - a.z)) / ac : 0;
      if (ab < 0.3 || bc < 0.3 || dist < 0.08) { p.splice(i, 1); changed = true; i--; }
    }
  }
  return p.length >= 3 ? p : null;
}

/**
 * The closed rings of a multipolygon's member ways (#484b: a Paris block mapped as a relation, its outer ring in
 * several ways, its courtyards as inner rings): ways joined end to end (either way round) until each ring
 * closes; what never closes is left out. Points { x, z }; each ring closed (its first point repeated). PURE.
 */
export function ringsOf(lines, tolerance = 0.05){
  const same = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) <= tolerance;
  const open = lines.filter(l => Array.isArray(l) && l.length >= 2).map(l => l.slice());
  const rings = [];
  while (open.length) {
    let ring = open.shift();
    let grown = true;
    while (!same(ring[0], ring[ring.length - 1]) && grown) {
      grown = false;
      for (let i = 0; i < open.length; i++) {
        const l = open[i], end = ring[ring.length - 1];
        if (same(l[0], end)) ring = ring.concat(l.slice(1));
        else if (same(l[l.length - 1], end)) ring = ring.concat(l.slice(0, -1).reverse());
        else continue;
        open.splice(i, 1); grown = true; break;
      }
    }
    if (ring.length >= 4 && same(ring[0], ring[ring.length - 1])) rings.push(ring);
  }
  return rings;
}

export function insidePolygon(p, q){
  let inside = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    if ((q[i].z > p.z) !== (q[j].z > p.z) && p.x < (q[j].x - q[i].x) * (p.z - q[i].z) / (q[j].z - q[i].z) + q[i].x) inside = !inside;
  }
  return inside;
}

/** The distance from p to a closed ring (its edges, last to first included). */
function distanceToRing(p, ring){
  return distanceToPolyline(p, ring.concat([ring[0]]));
}

function distanceToPolyline(p, pts){
  let d = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
    d = Math.min(d, Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz)));
  }
  return d;
}

/**
 * A PUBLIC-TRANSPORT SHELTER MAPPED AS A BUILDING (a tram stop's long canopy: `building` with `amenity=shelter`,
 * or a roof on posts over a stop) is NOT a house: built as one it had walls, windows and shutters, across the
 * platform (seen). It is a shelter object, or a row of them.
 */
export function isTransportShelter(tags){
  if (!tags || !tags.building) return false;
  if (tags.amenity === 'shelter') return tags.shelter_type === 'public_transport' || tags.wall === 'no';
  return tags.building === 'roof' && (tags.public_transport === 'platform' || tags.railway === 'platform' || tags.highway === 'platform');
}
/** A shelter object's length (m): the « abribus » of the catalogue. */
export const SHELTER_LENGTH = 4.2;
/**
 * THE SHELTERS THAT STAND FOR A SHELTER'S FOOTPRINT: `[{ x, z, rotY }]`, in a row along its longest side, one per
 * SHELTER_LENGTH (one at least), centred on it, their open side (+z) turned towards the nearest of `lines` (the
 * roads and the tracks, polylines) within 30 m. `sameModelAs`: the row's centre, from which the model of all of
 * them is drawn (model-bank.js, realistic-models.js: one canopy, one model). PURE.
 */
export function shelterRow(footprint, lines = []){
  const pts = footprint.length > 1 && Math.hypot(footprint[0].x - footprint[footprint.length - 1].x, footprint[0].z - footprint[footprint.length - 1].z) < 0.01 ? footprint.slice(0, -1) : footprint;
  if (pts.length < 3) return [];
  let d = { x: 1, z: 0 }, longest = 0;
  pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], l = Math.hypot(b.x - a.x, b.z - a.z); if (l > longest) { longest = l; d = { x: (b.x - a.x) / l, z: (b.z - a.z) / l }; } });
  const along = pts.map(q => q.x * d.x + q.z * d.z), across = pts.map(q => -q.x * d.z + q.z * d.x);
  const u0 = Math.min(...along), u1 = Math.max(...along), v = (Math.min(...across) + Math.max(...across)) / 2;
  const at = (u) => ({ x: u * d.x - v * d.z, z: u * d.z + v * d.x });
  const centre = at((u0 + u1) / 2);
  let n = { x: -d.z, z: d.x }, d0 = 30;
  for (const line of lines) {
    const q = nearestOnPolyline(centre, line);
    const dist = q ? Math.hypot(q.x - centre.x, q.z - centre.z) : Infinity;
    if (dist < d0 && dist > 0.01) { d0 = dist; if ((q.x - centre.x) * n.x + (q.z - centre.z) * n.z < 0) n = { x: -n.x, z: -n.z }; }
  }
  const count = Math.max(1, Math.round((u1 - u0) / SHELTER_LENGTH)), step = (u1 - u0) / count;
  const rotY = round(Math.atan2(n.x, n.z));
  return Array.from({ length: count }, (_, i) => ({ ...roundPoint(at(u0 + step * (i + 0.5))), rotY, sameModelAs: roundPoint(centre) }));
}

/** The point of a polyline nearest to `p`. */
export function nearestOnPolyline(p, pts){
  let best = null, d0 = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
    const q = { x: a.x + t * dx, z: a.z + t * dz }, d = Math.hypot(p.x - q.x, p.z - q.z);
    if (d < d0) { d0 = d; best = q; }
  }
  return best;
}

/** Does OSM say this place has seats outside? (`outdoor_seating` = yes, sidewalk, terrace, street… but not no.) */
export function hasOutdoorSeating(tags = {}){
  const v = tags.outdoor_seating;
  return typeof v === 'string' && v !== '' && v !== 'no' && v !== 'none';
}
/** The places whose `outdoor_seating` makes a terrace (terraces.js). */
const TERRACE_PLACES = ['cafe', 'bar', 'pub', 'restaurant', 'fast_food', 'ice_cream', 'biergarten'];

/**
 * STREET FURNITURE FROM OSM (a node's tags → a built-in object), at the « Detailed » level: fountains,
 * bollards, litter bins, bus shelters (a stop with a shelter), with the trees, lamps, signs, shrubs and
 * benches; wayside crosses and calvaries, wind turbines, relay masts (#482d). Null for anything else.
 */
export function furnitureOf(tags = {}){
  if (tags.natural === 'tree') return treeKindOf(tags);
  if (tags.man_made === 'planter') return 'bac_fleurs';
  if (tags.highway === 'street_lamp') return 'lampadaire';
  if (tags.traffic_sign || tags.highway === 'stop' || tags.highway === 'give_way') return 'panneau_signalisation';
  if (tags.natural === 'shrub') return 'buisson';
  if (tags.amenity === 'bench') return 'banc';
  if (tags.amenity === 'fountain') return 'fontaine';
  if (tags.barrier === 'bollard') return 'borne';
  if (tags.amenity === 'waste_basket') return 'poubelle';
  if ((tags.highway === 'bus_stop' && tags.shelter === 'yes') || (tags.amenity === 'shelter' && tags.shelter_type === 'public_transport')) return 'abribus';
  // The countryside's and the skyline's landmarks (#482d): a calvary is a wayside cross mapped as one, or a large cross.
  if (tags.historic === 'wayside_cross' || tags.man_made === 'cross' || tags.summit_cross === 'yes') {
    return /calvaire|calvary/i.test(`${tags.name || ''} ${tags.description || ''}`) || tags.wayside_cross === 'calvary' ? 'calvaire' : 'croix';
  }
  if (tags.power === 'generator' && tags['generator:source'] === 'wind') return 'eolienne';
  if ((tags.man_made === 'mast' || tags.man_made === 'tower') && /communication|telecom/.test(`${tags['tower:type'] || ''} ${tags['communication:mobile_phone'] ? 'communication' : ''}`)) return 'antenne';
  return null;
}

/** Genera (Latin, as OSM's `genus`, `species`, `taxon` give them) and the tree object they look like. */
const GENUS_TREES = [
  [/^pinus pinea\b/, 'pin_parasol'],
  [/^(cupressus|thuja|chamaecyparis|×?\s?cupressocyparis|calocedrus)\b/, 'cypres'],
  [/^olea\b/, 'olivier'],
  [/^(phoenix|washingtonia|trachycarpus|chamaerops|butia|syagrus|livistona|sabal|cocos|arecaceae)\b/, 'palmier'],
  [/^(pinus|abies|picea|cedrus|larix|pseudotsuga|taxus|sequoia|sequoiadendron|tsuga|juniperus|metasequoia|araucaria|cryptomeria)\b/, 'conifere'],
];
/**
 * A tree's object from its OSM tags: its genus or species (`genus`, `species`, `taxon`) when given, else its
 * leaves (`leaf_type`: needleleaved → a conifer, palm → a palm tree), else a broadleaved tree.
 */
export function treeKindOf(tags = {}){
  const name = String(tags.species || tags.genus || tags.taxon || '').trim().toLowerCase();
  for (const [re, kind] of GENUS_TREES) if (re.test(name)) return kind;
  if (tags.leaf_type === 'needleleaved') return 'conifere';
  if (tags.leaf_type === 'palm') return 'palmier';
  return 'arbre';
}

/** Whether OSM says a tree's form (its genus, species or leaves): else the place's flora draws it (#480b). */
export function treeKindKnown(tags = {}){
  return !!(tags.species || tags.genus || tags.taxon || ['needleleaved', 'broadleaved', 'palm'].includes(tags.leaf_type));
}

/** A tree's height from OSM (`height`, metres), or undefined: the object's default then. */
function treeHeight(tags){
  const v = parseFloat(tags.height);
  return v >= 2 && v <= 40 ? v : undefined;
}
/** The spacing of the trees of a row (`natural=tree_row`), metres. */
export const TREE_ROW_SPACING = 8;
/** The largest fountain mapped as an area that is drawn as a fountain object (m²): larger, its water is a Zone. */
const FOUNTAIN_AREA_MAX = 80;

/**
 * A polyline clipped to the square |x|, |z| ≤ h: the pieces that lie inside (Liang–Barsky per segment,
 * consecutive pieces joined). Each piece has at least two points.
 */
export function clipPolyline(pts, h){
  const pieces = [];
  let current = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    let t0 = 0, t1 = 1;
    const dx = b.x - a.x, dz = b.z - a.z;
    const clip = (p, q) => {
      if (p === 0) return q >= 0;
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
      return true;
    };
    if (!(clip(-dx, a.x + h) && clip(dx, h - a.x) && clip(-dz, a.z + h) && clip(dz, h - a.z))) { if (current) { pieces.push(current); current = null; } continue; }
    const u = { x: a.x + dx * t0, z: a.z + dz * t0 }, v = { x: a.x + dx * t1, z: a.z + dz * t1 };
    if (!current) current = [u];
    else if (Math.hypot(u.x - current[current.length - 1].x, u.z - current[current.length - 1].z) > 1e-6) { pieces.push(current); current = [u]; }
    current.push(v);
    if (t1 < 1) { pieces.push(current); current = null; }
  }
  if (current) pieces.push(current);
  return pieces.filter(p => p.length >= 2 && p.some((q, i) => i > 0 && Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z) > 0.05));
}

/** A polygon as a painted Zone mask (cells of ZONE_STEP), clipped to the square of half side h; null if empty. */
export function maskOfPolygon(poly, h, step = ZONE_STEP){
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of poly) { x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
  x0 = Math.max(-h, Math.floor(x0 / step) * step); z0 = Math.max(-h, Math.floor(z0 / step) * step);
  x1 = Math.min(h, Math.ceil(x1 / step) * step); z1 = Math.min(h, Math.ceil(z1 / step) * step);
  const nx = Math.round((x1 - x0) / step), nz = Math.round((z1 - z0) / step);
  if (nx <= 0 || nz <= 0) return null;
  let full = '', any = false;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const inside = insidePolygon({ x: x0 + (i + 0.5) * step, z: z0 + (j + 0.5) * step }, poly);
    full += inside ? '1' : '0';
    if (inside) any = true;
  }
  return any ? { pas: step, x0, z0, nx, nz, plein: full } : null;
}

// ── Buildings ───────────────────────────────────────────────────────────────────────────────────

/**
 * How many levels, and how high each: `building:levels`, else `height`, else the surveyed eaves height
 * (building-survey.js), else the type's default. Where OSM counts no levels, the BDNB's count (`survey.levels`,
 * bdnb.js) is taken, as far as the measured height allows it (LEVEL_MIN a level at least: the BDNB may count
 * an attic); the heights stay the LiDAR's, then the BD TOPO's.
 */
export const LEVEL_MIN = 2.2;
/** A level is this high at most (m); a hall (a church's nave: HALL_TYPES) is cut in levels as high as that. */
export const LEVEL_MAX = 10;
export function levelsOf(tags, rules = rulesFor('fr'), survey = null){
  const levels = parseInt(tags['building:levels'], 10);
  const height = parseFloat(tags.height);
  const type = tags.building;
  // The LiDAR's eaves height (height-reading.js), measured: OSM's count of levels kept, their height from it.
  const measured = survey && survey.lidar && survey.lidar.eaves > 2 ? survey.lidar.eaves : 0;
  const recorded = survey && survey.levels >= 1 ? survey.levels : 0;
  const fitted = (h) => Math.max(1, Math.min(recorded, Math.floor(h / LEVEL_MIN + 1e-9)));
  // A hall with no count of levels in OSM: ONE tall room, cut only where a level may not be higher (seen: a
  // cathedral of 35 m drawn as a block of thirteen floors of windows).
  const hall = HALL_TYPES.includes(type) && !(levels >= 1);
  const hallCount = (h) => Math.max(1, Math.ceil(h / LEVEL_MAX - 1e-9));
  if (measured) {
    const count = Math.min(40, hall ? hallCount(measured) : levels >= 1 ? levels : recorded ? fitted(measured) : Math.max(1, Math.round(measured / rules.levelHeight)));
    return { count, height: Math.min(10, Math.max(2, measured / count - LEVEL_SLAB)) };
  }
  if (!(levels >= 1) && !(height > 0) && survey && survey.eaves > 0) {
    const count = hall ? hallCount(survey.eaves) : recorded ? fitted(survey.eaves) : Math.max(1, Math.round(survey.eaves / rules.levelHeight));
    return { count, height: Math.min(10, Math.max(2, survey.eaves / count)) };
  }
  let n = levels >= 1 ? levels : (height > 0 ? Math.max(1, Math.round(height / rules.levelHeight)) : (recorded || rules.levels[type] || rules.levels.default));
  if (hall && height > 0) { const count = hallCount(height); return { count, height: Math.min(LEVEL_MAX, Math.max(2, height / count)) }; }
  n = Math.min(n, 40);
  let levelHeight = rules.levelHeight;
  if (height > 0 && levels >= 1) levelHeight = height / levels;
  return { count: n, height: Math.min(10, Math.max(2, levelHeight)) };
}

/**
 * The narrowest footprint laid as a building (its mean width, metres; height-reading.js, meanWidth). MEASURED on
 * Eguisheim: a stair turret mapped as a 5 m² outline 0.7 m wide stood 9.5 m high under a gabled roof, two blades
 * of tiles against the church's porch.
 */
export const BUILDING_MIN_WIDTH = 1.5;

/**
 * The `sens` (quarter turns, batiment-toits.js) that makes a one-slope roof RISE along `dir`: the four are
 * tried on the building itself and the roof's height read at the footprint's points drawn in a little; the one
 * whose heights grow the most along `dir` wins. Read on the roof rather than deduced from the outline: the
 * roof's own contour and winding decide what « from the longest side » means.
 */
function leanToSense(b, levelId, footprint, dir){
  const c = footprint.reduce((m, p) => ({ x: m.x + p.x / footprint.length, z: m.z + p.z / footprint.length }), { x: 0, z: 0 });
  const points = footprint.map(p => ({ x: c.x + (p.x - c.x) * 0.8, z: c.z + (p.z - c.z) * 0.8 }));
  let best = 0, bestGrowth = -Infinity;
  for (let sens = 0; sens < 4; sens++) {
    fixerToit(b, levelId, { sens });
    const read = points.map(p => ({ u: (p.x - c.x) * dir.x + (p.z - c.z) * dir.z, v: -(p.x - c.x) * dir.z + (p.z - c.z) * dir.x, y: hauteurDuToitEn(b, levelId, p) })).filter(r => r.y != null);
    if (read.length < 3) continue;
    // The plane through the heights read (least squares): its slope along `dir`, whatever it does across.
    const m = (f) => read.reduce((s, r) => s + f(r), 0) / read.length;
    const mu = m(r => r.u), mv = m(r => r.v), my = m(r => r.y);
    let uu = 0, uv = 0, vv = 0, uy = 0, vy = 0;
    for (const r of read) { const du = r.u - mu, dv = r.v - mv, dy = r.y - my; uu += du * du; uv += du * dv; vv += dv * dv; uy += du * dy; vy += dv * dy; }
    const det = uu * vv - uv * uv;
    if (Math.abs(det) < 1e-9) continue;
    const growth = (uy * vv - vy * uv) / det;
    if (growth > bestGrowth) { bestGrowth = growth; best = sens; }
  }
  return best;
}

/**
 * The roof type: `roof:shape`, else flat when the survey measures a flat roof (`surveyed`, surveyedRoof),
 * else flat for commercial and public types, else gabled (France). `built` ({ year, levels }, when the year is
 * known): a block of flats of after 1945 is flat unless OSM gives its roof a shape (facade-style.js,
 * flatRoofedBlock), whatever the LiDAR reads on it.
 */
export function roofOf(tags, rules = rulesFor('fr'), surveyed = null, built = null){
  if (built && flatRoofedBlock({ type: tags.building, year: built.year, levels: built.levels })) return ROOF_SHAPES[tags['roof:shape']] || 'plat';
  // The LiDAR measures the roof itself (height-reading.js): it comes before any tag.
  if (surveyed && surveyed.lidar) return surveyed.flat ? 'plat' : surveyed.hip ? 'quatre-pans' : 'deux-pans';
  const shape = ROOF_SHAPES[tags['roof:shape']];
  if (shape) return shape;
  if (surveyed) return surveyed.flat ? 'plat' : 'deux-pans';
  return rules.flatRoofs.includes(tags.building) ? 'plat' : 'deux-pans';
}

/**
 * Windows on every wall of 2 m or more, at a regular step (one per 2.6 m); on the ground floor, a door in
 * the middle of the wall (1.5 m or more) that faces the nearest road (`doorWallId`). An opening the editor refuses (too
 * wide, overlapping) is skipped: a facade "inspired by".
 */
/** A door by the kind of its OSM entrance (`entrance=*`): a garage's is wide, the others a house door. */
function doorOf(kind){
  if (kind === 'garage') return { type: 'porte', largeur: 2.4, hauteur: 2.2, y: 0, battants: 2, vitre: false };
  return { type: 'porte', largeur: kind === 'main' ? 1 : 0.9, hauteur: 2.1, y: 0 };
}

/**
 * The doors of a building: one per OSM entrance on its outline (`entrances`, local metres, with `kind`), on
 * the ground-floor wall it stands on, where it stands (asked: the doors where they really are); without any,
 * one door in the middle of the ground-floor wall nearest a road (`fallbackWallId`). [{ wallId, le, kind }].
 */
function doorsOf(b, entrances, fallbackWallId){
  const ground = b.niveaux.reduce((p, q) => (q.elevation < p.elevation ? q : p)).id;
  const walls = b.murs.filter(m => m.niveauId === ground && Math.hypot(m.b.x - m.a.x, m.b.z - m.a.z) >= 1.2);
  const doors = [];
  for (const e of entrances) {
    let best = null;
    for (const w of walls) {
      const dx = w.b.x - w.a.x, dz = w.b.z - w.a.z, l2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((e.x - w.a.x) * dx + (e.z - w.a.z) * dz) / l2));
      const d = Math.hypot(e.x - (w.a.x + t * dx), e.z - (w.a.z + t * dz));
      if (d <= ENTRANCE_REACH && (!best || d < best.d)) best = { wallId: w.id, le: t, d, length: Math.sqrt(l2) };
    }
    if (!best) continue;
    // Two entrances on the same spot of a wall (a node mapped twice, a double door): one door.
    if (doors.some(o => o.wallId === best.wallId && Math.abs(o.le - best.le) * best.length < 1.2)) continue;
    doors.push({ wallId: best.wallId, le: best.le, kind: e.kind });
  }
  if (!doors.length && fallbackWallId) doors.push({ wallId: fallbackWallId, le: 0.5, kind: 'main' });
  return doors;
}

/** How far a wall may turn from the one holding the door and still be the street's side: the cosine of 15°. */
const STREET_TURN = Math.cos(15 * Math.PI / 180);
/** The wall left above a generated window (m): its lintel. */
export const WINDOW_HEAD = 0.3;

function generateOpenings(b, doors, style = null){
  const levels = b.niveaux.slice().sort((p, q) => p.elevation - q.elevation);
  const ground = levels[0] && levels[0].id;
  // The facade's details (realistic level, facade-style.js): a surround on every opening, shutters on the windows.
  const details = (type) => {
    if (!style) return {};
    const d = {};
    if (style.surround) d.encadrement = style.surround;
    if (style.shutters && type === 'fenetre') { d.volets = true; d.couleurVolets = style.shutterColour; }
    return d;
  };
  // The era's window and spacing (facade-style.js, #477b); its balconies on the STREET side only (on EVERY side where
  // the era's rule says `everySide`: a recent block, whose door is often on a short side): the walls
  // that run the way of a ground-floor wall holding a door, within STREET_TURN (a facade is often several
  // walls in a row; the back of the building runs the other way round the outline).
  const windowOf = (style && style.window) || PLAIN_WINDOW, spacing = (style && style.spacing) || PLAIN_SPACING;
  const wayOf = (w) => { const l = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) || 1; return { x: (w.b.x - w.a.x) / l, z: (w.b.z - w.a.z) / l }; };
  const fronts = b.murs.filter(w => w.niveauId === ground && doors.some(d => d.wallId === w.id)).map(wayOf);
  const onStreet = (w) => { const v = wayOf(w); return fronts.some(f => f.x * v.x + f.z * v.z >= STREET_TURN); };
  for (const wall of b.murs.slice()) {
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z);
    const onWall = wall.niveauId === ground ? doors.filter(d => d.wallId === wall.id) : [];
    const level = levels.findIndex(n => n.id === wall.niveauId);
    // A tall window under a low ceiling (a French window of 2.5 m in a level of 2.4): cut to leave WINDOW_HEAD.
    const room = (levels[level] ? levels[level].hauteur : Infinity) - WINDOW_HEAD - windowOf.y;
    const fitted = windowOf.hauteur > room ? { ...windowOf, hauteur: Math.max(0.6, Math.round(room * 100) / 100) } : windowOf;
    const balcony = style && style.balcony && (style.balcony.everySide || onStreet(wall)) ? style.balcony : null;
    // A door the editor refuses where it stands (too near a corner): moved towards the middle until it fits.
    for (const d of onWall) {
      const door = { ...doorOf(d.kind), ...details('porte') };
      for (let k = 0, le = d.le; k < 6; k++, le += (0.5 - le) * 0.35) {
        if (ajouterOuverture(b, wall.id, le, door).ouverture) { d.le = le; break; }
      }
    }
    if (length < 2) continue;
    // A shop's street side, on the ground floor: shop windows instead of windows.
    const shopFront = onWall.length > 0 && style && style.shopWindows;
    const n = Math.max(1, Math.floor((length - 0.8) / spacing));
    for (let i = 0; i < n; i++) {
      const le = (i + 0.5) / n;
      if (onWall.some(d => Math.abs(le - d.le) * length < 1.2 + (d.kind === 'garage' ? 0.8 : 0))) continue;
      if (shopFront) ajouterOuverture(b, wall.id, le, { type: 'baie', largeur: 1.8, hauteur: 2.2, y: 0, coulissant: false, battants: 1 });
      else {
        const window = { type: 'fenetre', ...fitted, ...details('fenetre') };
        // No balcony there: the era's window guard, on the same side and never on the ground floor.
        const on = balconyAt(balcony, level, levels.length, i) || (style && style.guard && level >= 1 && onStreet(wall) ? style.guard : null);
        ajouterOuverture(b, wall.id, le, on ? { ...window, ...withBalcony(window, { ...on, colour: RAILING_COLOURS[on.railing] }) } : window);
      }
    }
  }
}

/** How far in front of a wall a neighbour is looked for (m): past the wall's own half thickness and a gap between two outlines. */
export const PARTY_REACH = 0.6;

/**
 * NO WINDOW IN A PARTY WALL (seen: a window that showed the inside of the house next door). Each building is
 * given its openings alone; once they are all laid (`entries`: { building, x, z, footprint } in the place's
 * metres), a window or a shop window whose wall stands against another building, as high as its sill at least,
 * is taken off, its balcony with it. Doors stay (an OSM entrance is where it is). Returns how many were taken off.
 */
export function closePartyWindows(entries){
  const boxes = entries.map(e => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const p of e.footprint) { x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
    return { x0, z0, x1, z1, top: Math.max(...e.building.niveaux.map(n => n.elevation + n.hauteur)) };
  });
  let closed = 0;
  entries.forEach((e, i) => {
    const b = e.building;
    const near = entries.map((o, j) => j).filter(j => j !== i && boxes[j].x0 <= boxes[i].x1 + 1 && boxes[j].x1 >= boxes[i].x0 - 1 && boxes[j].z0 <= boxes[i].z1 + 1 && boxes[j].z1 >= boxes[i].z0 - 1);
    if (!near.length) return;
    b.ouvertures = (b.ouvertures || []).filter(o => {
      if (o.type !== 'fenetre' && o.type !== 'baie') return true;
      const w = b.murs.find(m => m.id === o.murId);
      const level = w && b.niveaux.find(n => n.id === w.niveauId);
      if (!level) return true;
      const l = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z) || 1;
      const mid = { x: e.x + w.a.x + (w.b.x - w.a.x) * o.le, z: e.z + w.a.z + (w.b.z - w.a.z) * o.le };
      const n = { x: -(w.b.z - w.a.z) / l * PARTY_REACH, z: (w.b.x - w.a.x) / l * PARTY_REACH };
      const sill = level.elevation + o.y;
      // Both sides of the wall: its own inside is in no other building.
      const against = [{ x: mid.x + n.x, z: mid.z + n.z }, { x: mid.x - n.x, z: mid.z - n.z }]
        .some(p => near.some(j => boxes[j].top > sill && insidePolygon(p, entries[j].footprint)));
      if (against) closed++;
      return !against;
    });
  });
  return closed;
}

/** A courtyard smaller than this (m²) is a light well: left out. */
const COURTYARD_MIN = 6;
/** How far a courtyard keeps from the building's outline (m): closer, its walls would cross the outer ones. */
const COURTYARD_MARGIN = 0.5;

/**
 * THE COURTYARDS of a building on one level (#484b, the quai de la Tournelle: a block's courtyard lost, its roof
 * then spread over the whole block): each hole (local metres) drawn as walls, its room made a void (`vide`, as
 * the editor's courtyards, batiment-cours.js), the roof going round it. A hole too close to the outline, or
 * whose walls the editor refuses, is left out (the level as it was).
 */
function courtyardsOf(b, levelId, holes, footprint, t){
  for (const hole of holes) {
    if (!hole.every(p => insidePolygon(p, footprint) && distanceToRing(p, footprint) >= COURTYARD_MARGIN)) continue;
    const before = JSON.stringify({ murs: b.murs, pieces: b.pieces });
    const r = ajouterContour(b, levelId, hole, 0.2);
    if (r.erreur) { Object.assign(b, JSON.parse(before)); continue; }
    actualiserPieces(b, levelId, t);
    const inside = pointInterieur(hole);
    const [id] = [...formesDesPieces(b, levelId)].find(([, f]) => dansLaFace(inside, f)) || [];
    const room = id && (b.pieces || []).find(p => p.id === id);
    if (room) room.vide = true;
  }
}

/**
 * A complete building from a cleaned footprint (local metres, centred), its tags and the world position of
 * its centre; `roads` (world polylines) to put the door on the side of the street; `survey` (or null): the
 * surveyed building it is (building-survey.js), for its heights, roof and materials where OSM says nothing.
 * Returns the building, or null if the editor refuses its walls (a footprint that crosses itself).
 */
export function buildingOf(footprint, tags, centre, roads = [], rules = rulesFor('fr'), translate = null, survey = null, finishes = true, place = null, entrances = [], holes = []){
  const t = translate || ((en, fr) => fr);
  const name = tags.name || (tags['addr:housenumber'] && tags['addr:street'] ? `${tags['addr:housenumber']} ${tags['addr:street']}` : t('Building', 'Bâtiment'));
  const b = creerBatiment(name, t);
  const { count, height } = levelsOf(tags, rules, survey);
  b.niveaux[0].hauteur = height;
  for (let k = 1; k < count; k++) ajouterEtage(b, t);
  for (const level of b.niveaux) {
    const r = ajouterContour(b, level.id, footprint, 0.2);
    if (r.erreur) return null;
    actualiserPieces(b, level.id, t);
    courtyardsOf(b, level.id, holes, footprint, t);
  }
  const top = b.niveaux.reduce((p, q) => (q.elevation > p.elevation ? q : p));
  const surveyed = surveyedRoof(survey, footprint, holes);
  // Nothing measured: the country's pitch, lowered on a wide footprint (pitchWithin, MAX_GUESSED_RISE).
  const roof = { type: roofOf(tags, rules, surveyed, survey ? { year: survey.year, levels: count } : null), pente: surveyed && !surveyed.flat ? surveyed.pitch : pitchWithin(rules.roofPitch, MAX_GUESSED_RISE, footprint, holes) };
  // The LiDAR's ridge: along the longest side, or across it.
  if (surveyed && surveyed.ridge && roof.type === 'deux-pans') roof.sens = ridgeSense(footprint, surveyed.ridge);
  // A narrow part against a higher one (height-reading.js, leansOn): one slope, rising to the wall it leans on
  // and ending under that wall's eaves.
  const leanTo = survey && survey.leanTo && roof.type !== 'plat' ? survey.leanTo : null;
  if (leanTo) {
    roof.type = 'un-pan';
    roof.pente = Math.round(Math.max(BORNES_TOIT.pente[0], Math.min(roof.pente, Math.atan2(leanTo.rise, leanTo.width) * 180 / Math.PI)));
  }
  // A flat roof with no known covering: the grey of a gravel or bitumen roof, not the walls' colour.
  const roofFinish = (finishes && roofFinishOf(tags, survey)) || (roof.type === 'plat' ? { texture: null, couleur: FLAT_ROOF } : null);
  if (roofFinish) roof.revetement = roofFinish;
  fixerToit(b, top.id, roof);
  if (leanTo) fixerToit(b, top.id, { sens: leanToSense(b, top.id, footprint, leanTo) });
  const facade = finishes ? wallFinishOf(tags, survey) : null;
  if (facade) b.facade = facade;
  // The doors: at the OSM entrances on its outline; without any, on the ground-floor wall whose middle is the
  // nearest to a road.
  let doorWallId = null, best = Infinity;
  // Only a wall wide enough for a door (1.5 m: 0.9 m and its jambs).
  for (const wall of b.murs.filter(m => m.niveauId === b.niveaux[0].id && Math.hypot(m.b.x - m.a.x, m.b.z - m.a.z) >= 1.5)) {
    const mid = { x: centre.x + (wall.a.x + wall.b.x) / 2, z: centre.z + (wall.a.z + wall.b.z) / 2 };
    for (const road of roads) { const d = distanceToPolyline(mid, road); if (d < best) { best = d; doorWallId = wall.id; } }
  }
  // Realistic (`place`: { lat, lon, seed, shop }): the facade of the building's type, height and region.
  const style = place ? facadeStyleOf({ type: tags.building, levels: count, lat: place.lat, lon: place.lon, seed: place.seed, shop: place.shop, year: survey && survey.year }) : null;
  // A hall: tall windows far apart, whatever its levels.
  if (style && HALL_TYPES.includes(tags.building)) { style.window = hallWindow(height); style.spacing = HALL_SPACING; }
  const local = entrances.map(e => ({ x: e.x - centre.x, z: e.z - centre.z, kind: e.kind }));
  generateOpenings(b, doorsOf(b, local, doorWallId), style);
  return b;
}

/** The ground area of a building's level (its outer walls' outline), square metres. */
function areaOfLevel(b, levelId){
  const walls = b.murs.filter(m => m.niveauId === levelId);
  let a = 0;
  for (const m of walls) a += m.a.x * m.b.z - m.b.x * m.a.z;
  return Math.abs(a / 2);
}

// ── The extract ─────────────────────────────────────────────────────────────────────────────────

/** A lane's width (metres), for a road whose `lanes` OSM gives and no `width`. */
const LANE_WIDTH = 3.25;
/** The widest road read from its lanes (metres): beyond, a count is more likely a mistake than a road. */
const LANES_WIDTH_MAX = 40;

/**
 * A road's width without a `width` tag: its type's, or wider when its `lanes` say so (seen: the Étoile's ring,
 * 12 lanes, drawn 8 m wide as any primary road). Never narrower than its type's.
 */
export function roadWidthOf(tags){
  const lanes = parseInt(tags.lanes, 10);
  const byType = ROADS[tags.highway] || 0;
  return lanes > 0 ? Math.max(byType, Math.min(LANES_WIDTH_MAX, lanes * LANE_WIDTH)) : byType;
}

/**
 * A track from OpenStreetMap (its style, rails.js): `railway=rail` is a railway on ballast; `tram` and
 * `light_rail` are embedded in the street, or on grass when OSM says so (`surface=grass`, `grass_paver`, or
 * `landcover=grass`). Null for anything else, and for a tunnel (not seen from the street).
 */
export function railStyleOfTags(tags = {}){
  if (tags.tunnel && tags.tunnel !== 'no') return null;
  if (tags.railway === 'rail') return 'ballast';
  if (tags.railway === 'tram' || tags.railway === 'light_rail') {
    return ['grass', 'grass_paver'].includes(tags.surface) || tags.landcover === 'grass' ? 'gazon' : 'noye';
  }
  return null;
}

/** The `kind` and width of a way that is a path (road, dirt path, wall, river, track), or null. */
export function pathKindOf(tags){
  if (tags.tunnel && tags.tunnel !== 'no') return null;   // under the ground: not drawn
  const width = parseFloat(tags.width);
  if (tags.highway && tags.area !== 'yes') {
    if (ROADS[tags.highway]) return { kind: 'route', width: width > 0 ? width : roadWidthOf(tags), marking: markingOf(tags) };
    if (tags.highway === 'footway' && tags.footway === 'sidewalk') return { kind: 'trottoir', width: width > 0 ? width : SIDEWALK_WIDTH };
    // A flight of steps (stairs.js): its own kind, with its number of steps when OSM gives it.
    if (tags.highway === 'steps') {
      const steps = stepCountOf(tags.step_count);
      return { kind: 'escalier', width: width > 0 ? width : STAIRS_WIDTH_M, ...(steps ? { steps } : {}) };
    }
    if (DIRT_PATHS[tags.highway]) return { kind: 'chemin', width: width > 0 ? width : DIRT_PATHS[tags.highway] };
  }
  // A railway or tramway track (rails.js): one OSM way, one Path; its style from its tags.
  if (railStyleOfTags(tags)) return { kind: 'rails', railStyle: railStyleOfTags(tags) };
  if (BARRIERS[tags.barrier]) return { kind: BARRIERS[tags.barrier] };
  if (WATERWAYS[tags.waterway]) return { kind: 'riviere', width: width > 0 ? width : WATERWAYS[tags.waterway] };
  return null;
}

/** The ground of an OSM `surface` value, or undefined when it has none of ours. */
const SURFACES = {
  asphalt: 'bitume', chipseal: 'bitume',
  paved: 'béton', concrete: 'béton', 'concrete:plates': 'béton', paving_stones: 'paves', sett: 'paves',
  cobblestone: 'paves', unhewn_cobblestone: 'paves', stone: 'béton', marble: 'béton', granite: 'béton',
  gravel: 'gravier', fine_gravel: 'gravier', pebblestone: 'gravier', compacted: 'gravier',
  grass: 'herbe', sand: 'sable', dirt: 'terre', ground: 'terre', earth: 'terre', mud: 'terre',
};

/** The OSM `surface` values of cobbles and setts (a Path in cobbles, #480c-2). */
const COBBLES = ['paving_stones', 'sett', 'cobblestone', 'unhewn_cobblestone'];
/** The OSM `surface` values of a gravel path. */
const GRAVELS = ['gravel', 'fine_gravel', 'pebblestone', 'compacted'];
/** The OSM materials of a wall that is not of stone: it keeps the low wall's bricks. */
const NOT_STONE = ['brick', 'concrete', 'reinforced_concrete', 'wood', 'metal', 'plastic'];

/**
 * The bundled texture a Path wears instead of its kind's (Detailed and Realistic, #480c-2): `int:<id>` of
 * textures-integrees.js, or null for its own. A street or a path in cobbles, a gravel path, a wall of stone
 * (what a low wall of OSM is, unless its material says brick, concrete…).
 */
export function pathTextureOf(kind, tags = {}){
  if ((kind === 'route' || kind === 'chemin') && COBBLES.includes(tags.surface)) return 'int:sol:paves';
  if (kind === 'chemin' && GRAVELS.includes(tags.surface)) return 'int:sol:gravier';
  if (kind === 'muret') {
    const m = tags['wall:material'] || tags.material || (tags.wall === 'brick' ? 'brick' : null);
    return NOT_STONE.includes(m) ? null : 'int:facade:pierre';
  }
  return null;
}

/** The ground of a closed way that is a Zone, or null. */
/** The ground under the water of a fountain's basin (a Ground's id, constants.js). */
export const BASIN_BED = 'pierre';

/**
 * A ground that is NOT ON THE SURFACE: an underground car park (`parking=underground`), anything below the
 * street (`layer` or `level` under 0, `location=underground`) or in a tunnel. Laid as a Zone it covered the
 * square above it (seen: the Place de la Comédie under the asphalt of its car park).
 */
export function isUnderground(tags = {}){
  if (tags.parking === 'underground' || tags.location === 'underground') return true;
  if (tags.tunnel && tags.tunnel !== 'no') return true;
  return [tags.layer, tags.level].some(v => v !== undefined && Number(String(v).split(';')[0]) < 0);
}

export function zoneTypeOf(tags){
  if (isUnderground(tags)) return null;
  if (tags.amenity === 'parking') return SURFACES[tags.surface] || 'bitume';
  // A pedestrian square is paved, not asphalted, unless its `surface` says otherwise. Mapped as a multipolygon it is
  // an area without `area=yes` (seen: the Place Charles-de-Gaulle around the Arc de Triomphe, left as grass).
  if (tags.highway === 'pedestrian' && (tags.area === 'yes' || tags.type === 'multipolygon')) return SURFACES[tags.surface] || 'béton';
  // A carriageway drawn as an area (`area:highway`, seen: the Étoile's ring): a road's ground, a footway's paved.
  const aire = tags['area:highway'];
  if (aire) return SURFACES[tags.surface] || (ROADS[aire] ? 'bitume' : 'béton');
  return ZONE_TYPES[tags.landuse] || ZONE_TYPES[tags.leisure] || ZONE_TYPES[tags.natural] || null;
}

/**
 * Translates an Overpass extract. `centre`: {lat, lon}; `halfSize`: half the side of the zone (metres, at
 * most ZONE_SIDE_MAX / 2); `country` (ISO code, `fr` by default: France first) picks the default values
 * (real-place-sources.js), unless `rules` are given; `survey` (building-survey.js, readBdTopo) completes the
 * buildings, and `records` (bdnb.js, readBdnb: the year built, the levels, the materials the survey lacks; its
 * credit in `recordAttribution`); `detail` (DETAIL_LEVELS) what is made. Returns { buildings, paths, zones, elements, skipped, attribution, surveyAttribution?, builtShare,
 * ground? } (`ground`: the paved Ground of a built-up zone).
 */
export function translateOsm(data, { centre, halfSize = ZONE_SIDE_MAX / 2, country = 'fr', rules = rulesFor(country), translate = null, survey = null, records = null, detail = 'detailed', heights = null } = {}){
  const detailed = detail !== 'simple', realistic = detail === 'realistic';
  const shops = [], entrances = [];
  const h = Math.min(Math.max(1, halfSize), ZONE_SIDE_MAX / 2);
  const { toLocal } = projector(centre);
  // The water Zones laid, with their ring: a fountain standing in one gives it a bed of stone (BASIN_BED).
  const basins = [];
  const out = { buildings: [], paths: [], zones: [], elements: [], terraces: [], doors: [], skipped: { outside: 0, invalid: 0, tunnels: 0, relations: 0 }, attribution: OSM_ATTRIBUTION };
  const ways = [], relationWays = [];
  for (const e of (data && data.elements) || []) {
    const tags = e.tags || {};
    if (e.type === 'relation') {
      // A building mapped as a multipolygon (#484b): each outer ring a building, its inner rings its courtyards.
      // A ground mapped so (#482e, seen: Eguisheim's vineyards, one relation): each outer ring a Zone, its inner
      // rings left out of it.
      if ((tags.building || zoneTypeOf(tags)) && tags.type === 'multipolygon' && Array.isArray(e.members)) {
        const lines = (role) => e.members.filter(m => m && m.type === 'way' && (m.role || 'outer') === role && Array.isArray(m.geometry))
          .map(m => m.geometry.map(geoPoint)).filter(g => g.every(Boolean)).map(g => g.map(toLocal));
        const inners = ringsOf(lines('inner'));
        ringsOf(lines('outer')).forEach((ring, k) => {
          relationWays.push({ id: e.id, part: k, tags, pts: ring, holes: inners.filter(r => insidePolygon(r[0], ring)) });
        });
        continue;
      }
      out.skipped.relations++; continue;
    }
    if (e.type === 'node') {
      const g = geoPoint(e), p = g && toLocal(g);
      if (!p || Math.abs(p.x) > h || Math.abs(p.z) > h) continue;
      const objType = furnitureOf(tags);
      // An entrance (`entrance=*`, a node on a building's outline): its door goes where it is.
      if (tags.entrance && tags.entrance !== 'no') entrances.push({ x: p.x, z: p.z, kind: tags.entrance });
      // A café with seats outside (terraces.js lays its terrace once the buildings and roads are known).
      if (detailed && TERRACE_PLACES.includes(tags.amenity) && hasOutdoorSeating(tags)) {
        out.terraces.push({ kind: 'point', x: round(p.x), z: round(p.z), name: tags.name || '', osmId: e.id });
      }
      // Realistic: a shop or a café is a point inside its building (shop windows on its ground floor).
      if (realistic && (tags.shop || ['restaurant', 'cafe', 'bar', 'pharmacy', 'bank', 'fast_food'].includes(tags.amenity))) shops.push(p);
      // Simple: the trees and lamps only.
      if (!detailed && !TREE_TYPES.includes(objType) && objType !== 'lampadaire') continue;
      if (objType) {
        const el = { objType, x: round(p.x), z: round(p.z), osmId: e.id };
        if (TREE_TYPES.includes(objType) && treeHeight(tags)) el.height = treeHeight(tags);
        // Its form said by OSM: the place's flora leaves it (flora.js applyFlora).
        if (TREE_TYPES.includes(objType) && treeKindKnown(tags)) el.kindKnown = true;
        // Its genus (a bank model of it: model-bank.js, #480f).
        if (TREE_TYPES.includes(objType) && genusOfTags(tags)) el.genus = genusOfTags(tags);
        // Its species (two species of ours may share a genus: holm oak and oak).
        if (TREE_TYPES.includes(objType) && taxonOfTags(tags)) el.taxon = taxonOfTags(tags);
        out.elements.push(el);
      }
      continue;
    }
    if (e.type !== 'way' || !Array.isArray(e.geometry)) continue;
    const pts = e.geometry.map(geoPoint);
    if (pts.some(p => !p)) { out.skipped.invalid++; continue; }
    ways.push({ id: e.id, tags, pts: pts.map(toLocal) });
  }
  ways.push(...relationWays);
  const roads = [], tracks = [];
  for (const w of ways) {
    if (w.tags.building) continue;
    const found = pathKindOf(w.tags);
    // Simple: a mapped pavement is a plain path.
    const kind = found && !detailed && found.kind === 'trottoir' ? { kind: 'chemin', width: found.width } : found;
    if (!kind) { if (w.tags.tunnel && w.tags.tunnel !== 'no') out.skipped.tunnels++; continue; }
    for (const piece of clipPolyline(w.pts, h)) {
      const world = { pts: piece.map(roundPoint) };
      if (kind.width) world.width = kind.width;
      const path = { kind: kind.kind, world, osmId: w.id };
      if (w.tags.name) path.name = w.tags.name;
      if (kind.marking === false) path.marking = false;
      if (kind.railStyle) path.railStyle = kind.railStyle;
      if (kind.steps) path.steps = kind.steps;
      const texture = detailed && pathTextureOf(kind.kind, w.tags);
      if (texture) path.traceTexture = texture;
      out.paths.push(path);
      if (kind.kind === 'route' || kind.kind === 'chemin') roads.push(piece);
      if (kind.railStyle) tracks.push(piece);
      // The pavements drawn with the road: a Path each, beside it (just past its edge).
      if (kind.kind === 'route' && detailed) {
        const sides = sidewalkSides(w.tags);
        const sw = parseFloat(w.tags['sidewalk:width'] || w.tags['sidewalk:both:width']) > 0 ? parseFloat(w.tags['sidewalk:width'] || w.tags['sidewalk:both:width']) : SIDEWALK_WIDTH;
        for (const [side, sign] of [['left', 1], ['right', -1]]) {
          if (!sides[side]) continue;
          out.paths.push({ kind: 'trottoir', world: { pts: offsetPolyline(piece, sign * (kind.width / 2 + sw / 2)).map(roundPoint), width: sw }, osmId: w.id });
        }
      }
    }
  }
  // Detailed: the rows of trees (a tree every TREE_ROW_SPACING m along the line) and the small fountains
  // mapped as areas (a fountain object at their middle).
  if (detailed) {
    for (const w of ways) {
      if (w.tags.natural === 'tree_row') {
        for (const piece of clipPolyline(w.pts, h)) {
          // `next`: the distance along the line of the next tree; `walked`: the distance at the segment's start.
          let next = 0, walked = 0;
          for (let i = 0; i + 1 < piece.length; i++) {
            const a = piece[i], b = piece[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z);
            for (; len > 0 && next <= walked + len; next += TREE_ROW_SPACING) {
              const t = (next - walked) / len;
              const el = { objType: treeKindOf(w.tags), x: round(a.x + (b.x - a.x) * t), z: round(a.z + (b.z - a.z) * t), osmId: w.id };
              if (treeKindKnown(w.tags)) el.kindKnown = true;
              if (genusOfTags(w.tags)) el.genus = genusOfTags(w.tags);
              if (taxonOfTags(w.tags)) el.taxon = taxonOfTags(w.tags);
              if (treeHeight(w.tags)) el.height = treeHeight(w.tags);
              out.elements.push(el);
            }
            walked += len;
          }
        }
      }
      // A seating area mapped as a surface: its tables fill it (terraces.js).
      if (w.tags.leisure === 'outdoor_seating' && w.pts.length >= 4) {
        const ring = w.pts.slice(0, -1);
        const c = ring.reduce((m, p) => ({ x: m.x + p.x / ring.length, z: m.z + p.z / ring.length }), { x: 0, z: 0 });
        if (Math.abs(c.x) <= h && Math.abs(c.z) <= h) out.terraces.push({ kind: 'area', ring: ring.map(roundPoint), name: w.tags.name || '', osmId: w.id });
      }
      if (w.tags.amenity === 'fountain' && w.pts.length >= 4 && Math.abs(signedArea(w.pts)) <= FOUNTAIN_AREA_MAX) {
        const c = w.pts.slice(0, -1).reduce((m, p, _, all) => ({ x: m.x + p.x / all.length, z: m.z + p.z / all.length }), { x: 0, z: 0 });
        if (Math.abs(c.x) <= h && Math.abs(c.z) <= h) out.elements.push({ objType: 'fontaine', x: round(c.x), z: round(c.z), osmId: w.id });
      }
    }
    // A bus shelter faces its street: its open side (+z) turned towards the nearest road.
    for (const el of out.elements) {
      if (el.objType !== 'abribus' || !roads.length) continue;
      let q = null, d0 = Infinity;
      for (const r of roads) { const n2 = nearestOnPolyline(el, r); const d = n2 ? Math.hypot(n2.x - el.x, n2.z - el.z) : Infinity; if (d < d0) { d0 = d; q = n2; } }
      if (q && d0 > 0.01 && d0 < 30) el.rotY = round(Math.atan2(q.x - el.x, q.z - el.z));
    }
  }
  // The survey (building-survey.js, readBdTopo): each OSM building takes the surveyed building it is.
  const surveys = detailed && Array.isArray(survey) ? survey : [];
  // The BDNB's records (bdnb.js): each building takes the one that holds its centre.
  const known = detailed && Array.isArray(records) ? records : [];
  let recordsUsed = 0;
  const taken = new Set(), osmFootprints = [];
  for (const w of ways) {
    const closed = w.pts.length >= 4 && Math.hypot(w.pts[0].x - w.pts[w.pts.length - 1].x, w.pts[0].z - w.pts[w.pts.length - 1].z) < 0.01;
    if (w.tags.building && closed) {
      const whole = cleanFootprint(w.pts);
      if (!whole || Math.abs(signedArea(whole)) < 4) { out.skipped.invalid++; continue; }
      osmFootprints.push(whole);
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const p of whole) { x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
      if (Math.abs((x0 + x1) / 2) > h || Math.abs((z0 + z1) / 2) > h) { out.skipped.outside++; continue; }
      // A stop's shelter mapped as a building (isTransportShelter): shelter objects, never a house. Its
      // footprint stays in `osmFootprints`: the survey's building of the same place is not added either.
      if (isTransportShelter(w.tags)) {
        if (detailed) for (const s of shelterRow(whole, [...roads, ...tracks])) out.elements.push({ objType: 'abribus', ...s, osmId: w.id });
        continue;
      }
      const surveyed = surveys.length ? matchSurvey(whole, surveys, taken) : null;
      const record = known.length ? matchBdnb(whole, known) : null;
      if (record) recordsUsed++;
      const facts = completedSurvey(surveyed, record);
      // A known monument (monuments.js): a model may take its place, the user's choice after the import.
      const monument = detailed ? monumentOf(w.tags) : null;
      // Its parts of different heights (height-reading.js, #477d-2): a low wing against a high body, each its own
      // building. A monument is cut as any other (a church's nave, choir and tower): each part keeps the
      // monument's mark, with the same OSM id, so that they are one monument for the review and for a model
      // (monuments.js, monumentParts).
      // Its courtyards (#484b: a multipolygon's inner rings), cleaned; a building with any stays whole.
      const holes = (w.holes || []).map(cleanFootprint).filter(r => r && Math.abs(signedArea(r)) >= COURTYARD_MIN);
      const parts = (detailed && heights && !holes.length && partsFromHeights(heights, whole)) || [whole];
      const largest = parts.reduce((a, b) => (Math.abs(signedArea(b)) > Math.abs(signedArea(a)) ? b : a));
      let laid = 0;
      // The parts as they are laid, with their eaves: a narrow one against a higher one leans on it (leansOn).
      const cleaned = parts.map(part => (part === whole ? whole : cleanFootprint(part)));
      const measured = parts.length > 1 ? cleaned.map(fp => { const r = fp && roofFromHeights(heights, fp); return fp && r ? { fp, eaves: r.eaves } : null; }).filter(Boolean) : [];
      for (const part of parts) {
        const fp = cleaned[parts.indexOf(part)];
        // No building in a sliver (BUILDING_MIN_WIDTH): its two walls would leave no room, and its roof a blade.
        if (!fp || Math.abs(signedArea(fp)) < 4 || meanWidth(fp) < BUILDING_MIN_WIDTH) continue;
        let px0 = Infinity, pz0 = Infinity, px1 = -Infinity, pz1 = -Infinity;
        for (const p of fp) { px0 = Math.min(px0, p.x); pz0 = Math.min(pz0, p.z); px1 = Math.max(px1, p.x); pz1 = Math.max(pz1, p.z); }
        const centreOf = { x: (px0 + px1) / 2, z: (pz0 + pz1) / 2 };
        const local = fp.map(p => roundPoint({ x: p.x - centreOf.x, z: p.z - centreOf.z }));
        // The LiDAR's reading (height-reading.js): the real eaves and roof, with the survey's other facts.
        const lidar = detailed && heights ? roofFromHeights(heights, fp, part === whole ? holes : []) : null;
        // The name on the largest part only (one label for one building).
        const tags = part === largest || !w.tags.name ? w.tags : { ...w.tags, name: undefined };
        const own = measured.find(m => m.fp === fp);
        const leanTo = own && lidar && !lidar.flat ? leansOn(fp, own.eaves, measured) : null;
        const building = buildingOf(local, tags, centreOf, roads, rules, translate, lidar ? { ...(facts || {}), lidar, ...(leanTo ? { leanTo } : {}) } : facts, detailed,
          realistic ? { lat: centre.lat, lon: centre.lon, seed: w.id + laid, shop: shops.some(p => insidePolygon(p, fp)) || (surveyed && surveyed.use === 'Commercial et services') } : null,
          entrances.filter(e => distanceToRing(e, fp) <= ENTRANCE_REACH),
          (part === whole ? holes : []).map(r => r.map(p => roundPoint({ x: p.x - centreOf.x, z: p.z - centreOf.z }))));
        if (!building) continue;
        const entry = { building, x: round(centreOf.x), z: round(centreOf.z), osmId: w.id, footprint: fp.map(roundPoint) };
        if (parts.length > 1) entry.part = laid;
        if (surveyed) entry.surveyId = surveyed.id;
        // Its roof's material given by a source (OSM, the survey): the aerial photo leaves it (aerial-reading.js).
        if (roofFinishOf(w.tags, facts)) entry.roofKnown = true;
        if (record && record.year !== null) entry.year = record.year;
        if (monument) entry.monument = { ...monument, osmId: w.id };
        out.buildings.push(entry);
        laid++;
      }
      if (!laid) out.skipped.invalid++;
      continue;
    }
    const zoneGround = closed && zoneTypeOf(w.tags);
    // Simple: no cobbles, the plain paving of before.
    const ground = zoneGround === 'paves' && !detailed ? 'béton' : zoneGround;
    if (ground) {
      // A ground mapped as a circle, or nearly (a round lawn, a basin, a roundabout's island): a ROUND Zone, exact,
      // with no grid (terrain-plan.js, roundRing), when the whole of it lies in the zone imported. Not a vineyard
      // nor an orchard (their rows are laid on a mask), nor a ground with holes.
      const disc = detailed && !(w.holes && w.holes.length) && !['vineyard', 'orchard'].includes(w.tags.landuse) ? roundRing(w.pts.slice(0, -1)) : null;
      if (disc && Math.abs(disc.cx) + disc.w / 2 <= h && Math.abs(disc.cz) + disc.h / 2 <= h) {
        const zone = { terrainType: ground, osmId: w.id,
          world: { ...disc, cx: round(disc.cx), cz: round(disc.cz), w: round(disc.w), h: round(disc.h), corners: disc.corners.map(roundPoint) } };
        if (w.tags.name) zone.name = w.tags.name;
        out.zones.push(zone);
        continue;
      }
      const mask = maskOfPolygon(w.pts, h);
      if (!mask) { out.skipped.outside++; continue; }
      // A multipolygon's inner rings: their cells cleared (a farmyard in its fields, a clearing in its wood).
      if (w.holes && w.holes.length) {
        const cells = [...mask.plein];
        for (let j = 0; j < mask.nz; j++) for (let i = 0; i < mask.nx; i++) {
          const p = { x: mask.x0 + (i + 0.5) * mask.pas, z: mask.z0 + (j + 0.5) * mask.pas };
          if (cells[j * mask.nx + i] === '1' && w.holes.some(r => insidePolygon(p, r))) cells[j * mask.nx + i] = '0';
        }
        mask.plein = cells.join('');
        if (!mask.plein.includes('1')) { out.skipped.outside++; continue; }
      }
      const zone = { terrainType: ground, world: mondeDuMasque(mask), osmId: w.id };
      if (ground === 'eau') basins.push({ zone, ring: w.pts });
      // Its exact outline, kept beside the mask and drawn sharp (zone-outline.js); a ground with holes keeps its mask alone.
      const outline = !(w.holes && w.holes.length) ? outlineOfRing(w.pts, h) : null;
      if (outline) zone.world.outline = outline;
      if (w.tags.name) zone.name = w.tags.name;
      // A vineyard (#481b), Detailed and Realistic: its stocks in rows along its longest side (vineyard.js).
      if (detailed && w.tags.landuse === 'vineyard') zone.vines = { angle: vineRowAngle(w.pts) };
      // An orchard: its trees in rows (orchard-3d.js), olive trees when OSM says so, else apple trees.
      if (detailed && w.tags.landuse === 'orchard') {
        const olives = /olive/.test(w.tags.trees || '');
        zone.orchard = olives ? { angle: vineRowAngle(w.pts), essence: 'Olivier', gap: 7, step: 6, height: 5 }
          : { angle: vineRowAngle(w.pts), essence: 'Pommier', gap: 5, step: 3.5, height: 4 };
      }
      out.zones.push(zone);
    }
  }
  // A surveyed building OSM lacks (none of its buildings holds its centre): added from the survey alone.
  for (const s of surveys) {
    if (taken.has(s.id) || osmFootprints.some(fp => insidePolygon(s.centre, fp))) continue;
    const fp = cleanFootprint(s.footprint.concat([s.footprint[0]]));
    if (!fp || Math.abs(signedArea(fp)) < 4 || meanWidth(fp) < BUILDING_MIN_WIDTH) continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const p of fp) { x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
    const centreOf = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    if (Math.abs(centreOf.x) > h || Math.abs(centreOf.z) > h) continue;
    const local = fp.map(p => roundPoint({ x: p.x - centreOf.x, z: p.z - centreOf.z }));
    const holes = (s.holes || []).map(r => cleanFootprint(r.concat([r[0]]))).filter(r => r && Math.abs(signedArea(r)) >= COURTYARD_MIN);
    const lidar = heights ? roofFromHeights(heights, fp, holes) : null;
    const record = known.length ? matchBdnb(fp, known) : null;
    if (record) recordsUsed++;
    const facts = completedSurvey(s, record);
    const building = buildingOf(local, { building: buildingTypeOf(s) }, centreOf, roads, rules, translate, lidar ? { ...facts, lidar } : facts, detailed,
      realistic ? { lat: centre.lat, lon: centre.lon, seed: s.id, shop: s.use === 'Commercial et services' } : null,
      entrances.filter(e => distanceToRing(e, fp) <= ENTRANCE_REACH),
      holes.map(r => r.map(p => roundPoint({ x: p.x - centreOf.x, z: p.z - centreOf.z }))));
    if (!building) continue;
    taken.add(s.id);
    out.buildings.push({ building, x: round(centreOf.x), z: round(centreOf.z), surveyId: s.id, footprint: fp.map(roundPoint), ...(roofFinishOf({}, facts) ? { roofKnown: true } : {}),
      ...(record && record.year !== null ? { year: record.year } : {}) });
  }
  out.partyWindows = closePartyWindows(out.buildings);
  if (taken.size) out.surveyAttribution = BDTOPO_ATTRIBUTION;
  if (recordsUsed) out.recordAttribution = BDNB_ATTRIBUTION;
  // How many entrances OSM maps here (#474a: their coverage is measured on real imports, in the log).
  out.entrances = entrances.length;
  // Where they are: a terrace is centred on its café's door (terraces.js).
  out.doors = entrances.map(e => ({ x: round(e.x), z: round(e.z) }));
  // The Ground: paved when the zone is built up (BUILT_UP), else left to the Scene's default (grass).
  let built = 0;
  for (const b of out.buildings) {
    const level = b.building.niveaux.reduce((p, q) => (q.elevation < p.elevation ? q : p));
    built += areaOfLevel(b.building, level.id);
  }
  // A FOUNTAIN'S BASIN HAS A BED OF STONE (asked): what stands out of its water (the rock of its sculpture, in the
  // relief measured) was the bare Ground of the square, a grey islet (seen: the Trois Grâces, Montpellier). Every
  // water Zone a fountain stands in gets it (a basin is often several rings, one in the other).
  const fountains = out.elements.filter(e => e.objType === 'fontaine');
  for (const b of basins) if (fountains.some(f => insidePolygon(f, b.ring))) b.zone.bed = BASIN_BED;
  out.builtShare = Math.round(built / (4 * h * h) * 1000) / 1000;
  if (out.builtShare >= BUILT_UP) out.ground = URBAN_GROUND;
  return out;
}
