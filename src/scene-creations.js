/**
 * @file scene-creations.js
 * CREATING IN A SCENE, for the AI connected over MCP (docs/en/mcp.md, add_building, add_path and add_zone): a building on a
 * rectangle or an outline, a Path along points, a Zone inside an outline. PURE: the Scene's objects in, the new object pushed
 * onto them and a precise ACCOUNT out; no DOM, no application state.
 *
 * ONE DECISION, ONE SOURCE. A building is made as the import of a real place makes one: `buildingOf` (osm-scene.js: the
 * outline cleaned by `cleanFootprint`, walls on every level, the roof of its shape, a door on the wall nearest a road, windows
 * at the import's step, the region's facade in a realistic Scene), its windows against a neighbour closed by
 * `closePartyWindows`, then corrected to the exact levels, roof and finish asked by `correctBuilding` (building-corrections.js,
 * what set_building runs), and laid by `creerElementBatiment` and `placeOnGround` (real-place-lay.js) as the import lays one.
 * A Path is `pathObject` and a Zone `zoneObject` (real-place-import.js), its ground the import's mask (`maskOfPolygon`,
 * `mondeDuMasque`) and its exact outline (`outlineOfRing`); their material, tint and height are set_ground's (`correctGround`).
 *
 * NOTHING IS WRITTEN WHEN ANYTHING IS INVALID: the new object is made and checked whole before it is pushed; every refusal is
 * a SceneCorrectionError, a sentence the AI can act on.
 *
 * WHERE. Metres from the Scene's centre, x east, z south (read_scene's frame), inside the Scene's zone (`inZone`). A
 * building may stand against another (its outline within PARTY_REACH of the other's, as two buildings of an import do), never
 * on it. A rectangle's `rotation_deg` turns its width, which runs east at 0, clockwise seen from above (90: it runs south).
 */

import { SceneCorrectionError, PATH_KINDS, HEIGHT_KINDS, inZone, zoneText, zoneHalf, resolveZoneMaterial, correctGround } from './scene-corrections.js';
import { buildingOf, cleanFootprint, closePartyWindows, maskOfPolygon, insidePolygon, BUILDING_MIN_WIDTH, PARTY_REACH } from './osm-scene.js';
import { meanWidth } from './height-reading.js';
import { rulesFor } from './real-place-sources.js';
import { correctBuilding, CorrectionError, CORRECTION_LIMITS } from './building-corrections.js';
import { creerElementBatiment, estUnBatimentPlace, encombrementDuBatiment } from './batiment-element.js';
import { groundShapesOf } from './building-reading.js';
import { placeOnGround } from './real-place-lay.js';
import { pathObject, zoneObject } from './real-place-import.js';
import { mondeDuMasque } from './terrain-zone-pinceau.js';
import { outlineOfRing } from './zone-outline.js';
import { distanceALaLigne, LARGEUR_PAR_DEFAUT_M } from './terrain-plan.js';
import { LARGEUR_TRACE_M } from './constants.js';
import { RAIL_STYLES, RAIL_STYLE_DEFAULT } from './rails.js';
import { nomDuTrace } from './canvas-tools.js';
import { tracéUpdateScreenPts } from './scene3d.js';
import { newId as appNewId } from './state.js';

const fail = (message) => { throw new SceneCorrectionError(message); };
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** What a creation may ask (counts, metres). The smallest building is the import's (4 m², BUILDING_MIN_WIDTH wide on average). */
export const CREATION_LIMITS = Object.freeze({
  outlinePoints: [3, 200], pathPoints: [2, 500], zonePoints: [3, 500],
  side: [BUILDING_MIN_WIDTH, 300], buildingArea: 4, zoneArea: 1, pathLength: 1,
  /** Two points closer than this are one (metres). */
  samePoint: 0.05,
  /** The step of the search for an overlap (metres), and the most points it samples. */
  overlapStep: 0.2, overlapSamples: 250000,
});

/** The Path kinds that take a width (the terrain window shows one for these; a track's is its style's). */
export const WIDTH_KINDS = Object.freeze(Object.keys(LARGEUR_PAR_DEFAUT_M).filter(k => k !== 'rails'));

/** The import's roof shapes, by the editor's id: what `roof:shape` buildingOf reads for each. */
const OSM_ROOF = Object.freeze({ plat: 'flat', 'un-pan': 'skillion', 'deux-pans': 'gabled', 'quatre-pans': 'hipped' });

// ── Geometry ────────────────────────────────────────────────────────────────────────────────────

function areaOf(ring){
  let s = 0;
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; s += a.x * b.z - b.x * a.z; }
  return Math.abs(s) / 2;
}

/** Do the segments ab and cd meet (crossing, touching or overlapping)? */
function segmentsMeet(a, b, c, d){
  const cross = (p, q, r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const on = (p, q, r) => Math.min(p.x, q.x) - 1e-9 <= r.x && r.x <= Math.max(p.x, q.x) + 1e-9 && Math.min(p.z, q.z) - 1e-9 <= r.z && r.z <= Math.max(p.z, q.z) + 1e-9;
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) return true;
  return (Math.abs(d1) <= 1e-9 && on(c, d, a)) || (Math.abs(d2) <= 1e-9 && on(c, d, b)) || (Math.abs(d3) <= 1e-9 && on(a, b, c)) || (Math.abs(d4) <= 1e-9 && on(a, b, d));
}

/** The first two edges of a closed ring that meet without being neighbours: [i, j] (edge i runs from point i to point i + 1), or null. */
export function selfCrossing(ring){
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsMeet(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n])) return [i, j];
    }
  }
  return null;
}

const pointText = (p) => `(${round(p.x)}, ${round(p.z)})`;

/** Checks a list of points: { x, z } numbers, as many as `count` allows, inside the zone, no two in a row the same. Returns them, a closing repeat dropped when `closed`. */
function checkPoints(points, name, panel, [lo, hi], closed){
  if (!Array.isArray(points)) fail(`${name}: a list of points { x, z } (metres from the Scene's centre, x east, z south).`);
  let pts = points.map((p, i) => {
    if (!p || typeof p !== 'object' || !finite(p.x) || !finite(p.z)) fail(`${name}[${i}]: a point { x, z }, two numbers of metres.`);
    return { x: p.x, z: p.z };
  });
  if (closed && pts.length > 1 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < CREATION_LIMITS.samePoint) pts = pts.slice(0, -1);
  if (pts.length < lo || pts.length > hi) fail(`${name}: from ${lo} to ${hi} points (${pts.length} given${closed ? ', a closing repeat of the first not counted' : ''}).`);
  pts.forEach((p, i) => { if (!inZone(panel, p.x, p.z)) fail(`${name}[${i}] ${pointText(p)} is outside ${zoneText(panel)}. Keep every point inside.`); });
  const last = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < last; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (Math.hypot(b.x - a.x, b.z - a.z) < CREATION_LIMITS.samePoint) fail(`${name}[${i}] and ${name}[${(i + 1) % pts.length}] are the same point ${pointText(a)}: give each point once.`);
  }
  return pts;
}

/** A closed outline that does not cross itself, or a refusal that says where. */
function checkRing(ring, name){
  const hit = selfCrossing(ring);
  if (hit) {
    const [i, j] = hit, n = ring.length;
    fail(`${name} crosses itself: its side from point ${i} to ${(i + 1) % n} meets its side from point ${j} to ${(j + 1) % n}. Give the points in order around the shape (clockwise or not), without a figure of eight.`);
  }
}

// ── Where a building may stand ──────────────────────────────────────────────────────────────────

const boxOf = (pts) => pts.reduce((r, p) => ({ x0: Math.min(r.x0, p.x), x1: Math.max(r.x1, p.x), z0: Math.min(r.z0, p.z), z1: Math.max(r.z1, p.z) }),
  { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity });

/** The Scene's buildings whose ground (rooms, courtyards left out) reaches into `ring` deeper than PARTY_REACH: [{ id, name, depth_m }]. */
export function overlappingBuildings(objects, ring){
  const box = boxOf(ring);
  const closed = ring.concat([ring[0]]);
  const found = [];
  for (const o of objects) {
    if (!estUnBatimentPlace(o)) continue;
    let deepest = 0;
    for (const { ring: other, holes } of groundShapesOf(o).filter(s => s.ring.length >= 3)) {
      const ob = boxOf(other);
      const x0 = Math.max(box.x0, ob.x0), x1 = Math.min(box.x1, ob.x1), z0 = Math.max(box.z0, ob.z0), z1 = Math.min(box.z1, ob.z1);
      if (x0 >= x1 || z0 >= z1) continue;
      const step = Math.max(CREATION_LIMITS.overlapStep, Math.sqrt((x1 - x0) * (z1 - z0) / CREATION_LIMITS.overlapSamples));
      for (let x = x0 + step / 2; x < x1; x += step) {
        for (let z = z0 + step / 2; z < z1; z += step) {
          const p = { x, z };
          if (!insidePolygon(p, other) || !insidePolygon(p, ring) || holes.some(h => insidePolygon(p, h))) continue;
          deepest = Math.max(deepest, distanceALaLigne(p, closed));
        }
      }
    }
    if (deepest > PARTY_REACH) found.push({ id: o.id, name: o.name || (o.batiment && o.batiment.nom) || '', depth_m: round(deepest, 1) });
  }
  return found;
}

/** The outline a building request gives, in the Scene's frame: `outline`, or the rectangle `centre`, `width_m`, `depth_m`, `rotation_deg`. */
export function footprintOf(request, panel){
  const { outline, centre, width_m, depth_m, rotation_deg } = request;
  const rect = [centre, width_m, depth_m, rotation_deg].some(v => v !== undefined);
  if ((outline !== undefined) === rect) fail('Give the building\'s ground as `outline` (its corners in order) OR as a rectangle (`centre`, `width_m`, `depth_m`, and `rotation_deg` if it is turned), one of the two.');
  if (outline !== undefined) return checkPoints(outline, 'outline', panel, CREATION_LIMITS.outlinePoints, true);
  if (!centre || !finite(centre.x) || !finite(centre.z)) fail('centre: the middle of the rectangle { x, z }, metres from the Scene\'s centre.');
  const [lo, hi] = CREATION_LIMITS.side;
  for (const [k, v] of [['width_m', width_m], ['depth_m', depth_m]]) if (!finite(v) || v < lo || v > hi) fail(`${k} must be between ${lo} and ${hi} m: it is ${JSON.stringify(v)}.`);
  const turn = rotation_deg === undefined ? 0 : rotation_deg;
  if (!finite(turn) || Math.abs(turn) > 720) fail(`rotation_deg must be a number of degrees between -720 and 720: it is ${JSON.stringify(rotation_deg)}.`);
  const t = turn * Math.PI / 180, u = { x: Math.cos(t), z: Math.sin(t) }, v = { x: -Math.sin(t), z: Math.cos(t) };
  const corner = (i, k) => ({ x: round(centre.x + u.x * width_m / 2 * i + v.x * depth_m / 2 * k, 3), z: round(centre.z + u.z * width_m / 2 * i + v.z * depth_m / 2 * k, 3) });
  const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
  const out = corners.find(p => !inZone(panel, p.x, p.z));
  if (out) fail(`A corner of the rectangle, ${pointText(out)}, is outside ${zoneText(panel)}. Move its centre or make it smaller.`);
  return corners;
}

/** The view an object is drawn against (the Scene's size: its page has none of its own, real-place-lay.js). */
const viewOf = (ctx, objects) => ({ w: ctx.scene.w, h: ctx.scene.h, scale: ctx.scene.scale, format: ctx.scene.format, style3d: ctx.scene.style3d, objects });

const asCreationError = (e) => (e instanceof CorrectionError ? new SceneCorrectionError(e.message) : e);

// ── add_building ────────────────────────────────────────────────────────────────────────────────

const BUILDING_KEYS = ['outline', 'centre', 'width_m', 'depth_m', 'rotation_deg', 'levels', 'roof', 'facade', 'openings', 'name'];
/** `openings`: laid as the import lays them, or none (to dress with set_openings). */
export const OPENINGS_CHOICES = Object.freeze(['import', 'none']);

/**
 * Adds a building. `request`: { outline | centre, width_m, depth_m, rotation_deg?, levels?: { heights_m | count }, roof?, facade?, openings?, name? }
 * (roof and facade as set_building takes them). `ctx`: { panel, scene, translate(en, fr), newId? }. Pushes the building's element onto
 * `objects`; returns the account { id, name, x, z, width_m, depth_m, height_m, levels, roof, facade, openings, party_windows_closed }.
 */
export function createBuilding(objects, ctx, request){
  const unknown = Object.keys(request).filter(k => request[k] !== undefined && !BUILDING_KEYS.includes(k));
  if (unknown.length) fail(`${unknown.join(', ')}: not known. A building has ${BUILDING_KEYS.join(', ')}.`);
  const { panel } = ctx, translate = ctx.translate || ((en) => en);
  const raw = footprintOf(request, panel);
  checkRing(raw, request.outline !== undefined ? 'The outline' : 'The rectangle');
  if (areaOf(raw) < CREATION_LIMITS.buildingArea) fail(`The ground is ${round(areaOf(raw), 1)} m²: a building needs ${CREATION_LIMITS.buildingArea} m² at least.`);
  if (meanWidth(raw) < BUILDING_MIN_WIDTH) fail(`The ground is ${round(meanWidth(raw), 2)} m wide on average: a building needs ${BUILDING_MIN_WIDTH} m at least (its walls would leave no room).`);
  const ring = cleanFootprint(raw);
  if (!ring) fail('The outline is too small once its points closer than 30 cm and its straight corners are merged: give a larger one.');
  const over = overlappingBuildings(objects, ring);
  if (over.length) {
    fail(`It stands on ${over.length === 1 ? 'the building' : 'the buildings'} ${over.map(b => `${b.id}${b.name ? ` « ${b.name} »` : ''} (${b.depth_m} m into it)`).join(', ')}. `
      + `Move it or make it smaller: a building may stand against another (its wall within ${PARTY_REACH} m of the other's) but not on it. read_scene (building_list, with near) and read_building give where they stand.`);
  }
  if (request.openings !== undefined && !OPENINGS_CHOICES.includes(request.openings)) fail(`openings must be "import" (windows and a door laid as the import lays them, to correct with set_openings) or "none" (blind walls): it is ${JSON.stringify(request.openings)}.`);
  if (request.name !== undefined && (typeof request.name !== 'string' || !request.name.trim())) fail('name: a non-empty text.');

  // The levels: as the import reads them, then the heights asked exactly (set_building's own setLevels).
  const rules = rulesFor((panel && panel.lieu && panel.lieu.country) || 'fr');
  const tags = { building: 'yes', ...(request.name !== undefined ? { name: request.name.trim() } : {}) };
  const lv = request.levels;
  let heights = null;
  if (lv !== undefined) {
    if (!lv || typeof lv !== 'object') fail('levels: { heights_m } (each level\'s height, ground floor first) or { count }.');
    if ((lv.heights_m === undefined) === (lv.count === undefined)) fail('levels: give heights_m (one height per level, ground floor first) or count, not both and not neither.');
    const [cLo, cHi] = CORRECTION_LIMITS.levelCount, [hLo, hHi] = CORRECTION_LIMITS.levelHeight;
    if (lv.count !== undefined && (!Number.isInteger(lv.count) || lv.count < cLo || lv.count > cHi)) fail(`levels.count must be a whole number from ${cLo} to ${cHi}: it is ${JSON.stringify(lv.count)}.`);
    if (lv.heights_m !== undefined) {
      if (!Array.isArray(lv.heights_m) || lv.heights_m.length < cLo || lv.heights_m.length > cHi) fail(`levels.heights_m: from ${cLo} to ${cHi} heights, ground floor first.`);
      lv.heights_m.forEach((h, k) => { if (!finite(h) || h < hLo || h > hHi) fail(`levels.heights_m[${k}]: a level's height must be between ${hLo} and ${hHi} m (the application's limits): it is ${JSON.stringify(h)}.`); });
      heights = lv.heights_m.slice();
      // Laid at the lowest height first: the import fits its windows under each ceiling, and no window is then too tall.
      tags['building:levels'] = String(heights.length);
      tags.height = String(Math.min(...heights) * heights.length);
    } else tags['building:levels'] = String(lv.count);
  }
  const roof = request.roof || {};
  if (request.roof !== undefined && (!request.roof || typeof request.roof !== 'object')) fail('roof: { shape, slope_deg, overhang_m, edge, ridge_turn, covering, colour }, as set_building takes it.');
  if (roof.shape !== undefined && !OSM_ROOF[roof.shape]) fail(`roof.shape must be one of ${Object.keys(OSM_ROOF).join(', ')} (flat, shed, gable, hipped): it is ${JSON.stringify(roof.shape)}.`);
  if (roof.shape !== undefined) tags['roof:shape'] = OSM_ROOF[roof.shape];

  // Made as the import makes it: around its middle, the door on the side of the nearest road, the region's facade.
  const box = boxOf(ring), centre = { x: round((box.x0 + box.x1) / 2, 3), z: round((box.z0 + box.z1) / 2, 3) };
  const local = ring.map(p => ({ x: round(p.x - centre.x, 3), z: round(p.z - centre.z, 3) }));
  const roads = objects.filter(o => o.type === 'tracé' && (o.tracéType === 'route' || o.tracéType === 'chemin') && o.world && Array.isArray(o.world.pts) && o.world.pts.length >= 2).map(o => o.world.pts);
  const lieu = panel && panel.lieu;
  const detail = (lieu && lieu.detail) || 'detailed';
  const place = detail === 'realistic' ? { lat: lieu.lat, lon: lieu.lon, seed: Math.abs(Math.round(centre.x * 131 + centre.z * 197)), shop: false } : null;
  const b = buildingOf(local, tags, centre, roads, rules, translate, null, detail !== 'simple', place, [], []);
  if (!b) fail('The application could not draw walls along this outline (two of its sides cross or overlap). Give a simpler outline.');
  let partyClosed = 0;
  if (request.openings === 'none') b.ouvertures = [];
  else {
    // No window against a neighbour (the import's rule): the neighbours are read, never written.
    const reach = (r) => { const q = boxOf(r); return q.x0 <= box.x1 + 1 && q.x1 >= box.x0 - 1 && q.z0 <= box.z1 + 1 && q.z1 >= box.z0 - 1; };
    const near = objects.filter(estUnBatimentPlace).flatMap(o => groundShapesOf(o).map(s => s.ring).filter(r => r.length >= 3 && reach(r))
      .map(r => ({ building: { niveaux: o.batiment.niveaux, murs: [], ouvertures: [] }, x: 0, z: 0, footprint: r })));
    partyClosed = closePartyWindows([{ building: b, x: centre.x, z: centre.z, footprint: ring }, ...near]);
  }
  const correction = {
    ...(heights ? { levels: { heights_m: heights } } : {}),
    ...(request.facade !== undefined ? { facade: request.facade } : {}),
    ...(Object.keys(roof).some(k => k !== 'shape' && roof[k] !== undefined) ? { roof } : {}),
  };
  try { if (Object.keys(correction).length) correctBuilding(b, correction, { translate }); } catch (e) { throw asCreationError(e); }

  const o = creerElementBatiment({ panel, page: viewOf(ctx, objects), batiment: b });
  if (ctx.newId) o.id = ctx.newId();
  placeOnGround(o, panel, centre.x, centre.z);
  objects.push(o);
  return buildingAccount(o, { partyClosed });
}

/** What was made, for the answer and the label. */
function buildingAccount(o, { partyClosed }){
  const b = o.batiment, size = encombrementDuBatiment(b);
  const levels = (b.niveaux || []).filter(n => n.elevation > -1e-9).sort((p, q) => p.elevation - q.elevation);
  const top = levels[levels.length - 1], t = top && top.toit;
  const kinds = (b.ouvertures || []).reduce((m, op) => ({ ...m, [op.type]: (m[op.type] || 0) + 1 }), {});
  return {
    id: o.id, name: o.name, x: round(o.wxFloor), z: round(o.wzFloor),
    width_m: round(size.largeur, 1), depth_m: round(size.profondeur, 1), height_m: round(size.hauteur, 1),
    levels: levels.map(n => round(n.hauteur, 2)),
    roof: t ? { shape: t.type, slope_deg: t.type === 'plat' ? null : round(t.pente, 0), covering: t.revetement ? t.revetement.texture || null : null, colour: t.revetement ? t.revetement.couleur || null : null } : null,
    facade: b.facade ? { material: b.facade.texture || null, colour: b.facade.couleur || null } : null,
    openings: { windows: (kinds.fenetre || 0) + (kinds.baie || 0), doors: kinds.porte || 0 },
    party_windows_closed: partyClosed,
  };
}

// ── add_path ────────────────────────────────────────────────────────────────────────────────────

const PATH_KEYS = ['kind', 'points', 'width_m', 'height_m', 'material', 'colour', 'rail_style', 'name'];
const lengthOf = (pts) => pts.reduce((t, p, i) => (i ? t + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0), 0);

/**
 * Adds a Path. `request`: { kind, points, width_m?, height_m?, material?, colour?, rail_style?, name? } (material, colour and
 * height as set_ground takes them). `ctx`: { panel, scene, newId? }. Pushes the Path; returns the account.
 */
export function createPath(objects, ctx, request){
  const unknown = Object.keys(request).filter(k => request[k] !== undefined && !PATH_KEYS.includes(k));
  if (unknown.length) fail(`${unknown.join(', ')}: not known. A Path has ${PATH_KEYS.join(', ')}.`);
  const { kind, width_m, rail_style, name } = request;
  if (!PATH_KINDS.includes(kind)) fail(`kind ${JSON.stringify(kind)} is not a Path kind. Valid: ${PATH_KINDS.join(', ')}.`);
  const pts = checkPoints(request.points, 'points', ctx.panel, CREATION_LIMITS.pathPoints, false);
  const length = lengthOf(pts);
  if (length < CREATION_LIMITS.pathLength) fail(`The Path is ${round(length)} m long: give points at least ${CREATION_LIMITS.pathLength} m apart in all.`);
  if (width_m !== undefined) {
    if (!WIDTH_KINDS.includes(kind)) fail(`width_m is for ${WIDTH_KINDS.join(', ')} only (a ${kind} has ${HEIGHT_KINDS.includes(kind) ? 'a height' : 'its own width'}, as in the terrain window).`);
    if (!finite(width_m) || width_m < LARGEUR_TRACE_M.min || width_m > LARGEUR_TRACE_M.max) fail(`width_m must be between ${LARGEUR_TRACE_M.min} and ${LARGEUR_TRACE_M.max} m: it is ${JSON.stringify(width_m)}.`);
  }
  if (rail_style !== undefined && kind !== 'rails') fail('rail_style is for kind "rails" only.');
  if (rail_style !== undefined && !RAIL_STYLES.includes(rail_style)) fail(`rail_style must be one of ${RAIL_STYLES.join(', ')} (a railway on ballast, a tramway flush in the street, a tramway on grass): it is ${JSON.stringify(rail_style)}.`);
  if (name !== undefined && (typeof name !== 'string' || !name.trim())) fail('name: a non-empty text.');

  const world = { pts: pts.map(p => ({ x: round(p.x, 3), z: round(p.z, 3) })) };
  if (WIDTH_KINDS.includes(kind)) world.width = width_m !== undefined ? width_m : LARGEUR_PAR_DEFAUT_M[kind];
  const p = { kind, world, ...(name !== undefined ? { name: name.trim() } : {}), ...(kind === 'rails' ? { railStyle: rail_style || RAIL_STYLE_DEFAULT } : {}) };
  const o = pathObject(p, { panelId: ctx.panel.id, newId: ctx.newId || appNewId, nameOf: nomDuTrace });
  const ground = groundOf(o, request);
  tracéUpdateScreenPts(o, ctx.panel, viewOf(ctx, objects));
  objects.push(o);
  return { id: o.id, kind, name: o.name, length_m: round(length, 1), points: pts.length, ...(world.width !== undefined ? { width_m: world.width } : {}),
    ...(o.wallHeight !== undefined ? { height_m: o.wallHeight } : {}), material: o.traceTexture || 'original', colour: o.color, ...ground };
}

/** The material, tint and height asked, set by set_ground's own `correctGround` on the new object alone (it refuses what set_ground refuses). */
function groundOf(o, { material, colour, height_m }){
  if (material === undefined && colour === undefined && height_m === undefined) return {};
  const a = correctGround([o], { ids: [o.id], ...(material !== undefined ? { material } : {}), ...(colour !== undefined ? { colour } : {}), ...(height_m !== undefined ? { height_m } : {}) });
  return a.notes.length ? { notes: a.notes } : {};
}

// ── add_zone ────────────────────────────────────────────────────────────────────────────────────

const ZONE_KEYS = ['outline', 'material', 'colour', 'name'];

/**
 * Adds a Zone. `request`: { outline, material, colour?, name? } (material and colour as set_ground takes them for a Zone).
 * `ctx`: { panel, scene, newId? }. Laid after the Scene's last Zone (under the Paths, over the other Zones); returns the account.
 */
export function createZone(objects, ctx, request){
  const unknown = Object.keys(request).filter(k => request[k] !== undefined && !ZONE_KEYS.includes(k));
  if (unknown.length) fail(`${unknown.join(', ')}: not known. A Zone has ${ZONE_KEYS.join(', ')}.`);
  const ring = checkPoints(request.outline, 'outline', ctx.panel, CREATION_LIMITS.zonePoints, true);
  checkRing(ring, 'The outline');
  if (request.material === undefined) fail('material: the Zone\'s ground (a ground kind, or a tex:… texture serving "sol").');
  const terrainType = resolveZoneMaterial(request.material);
  if (request.name !== undefined && (typeof request.name !== 'string' || !request.name.trim())) fail('name: a non-empty text.');
  const h = zoneHalf(ctx.panel);
  const mask = maskOfPolygon(ring, h);
  const cells = mask ? [...mask.plein].filter(c => c === '1').length * mask.pas * mask.pas : 0;
  if (cells < CREATION_LIMITS.zoneArea) fail(`The outline covers ${round(areaOf(ring), 2)} m², less than one cell of a Zone's ground (${CREATION_LIMITS.zoneArea} m²): give a larger one.`);
  const world = mondeDuMasque(mask);
  const outline = outlineOfRing(ring, h);
  if (outline) world.outline = outline;
  const o = zoneObject({ terrainType, world, ...(request.name !== undefined ? { name: request.name.trim() } : {}) }, { panelId: ctx.panel.id, newId: ctx.newId || appNewId, nameOf: nomDuTrace });
  const ground = groundOf(o, { colour: request.colour });
  tracéUpdateScreenPts(o, ctx.panel, viewOf(ctx, objects));
  objects.splice(zoneSlot(objects), 0, o);
  return { id: o.id, name: o.name, material: terrainType, colour: o.terrainColor || null, area_m2: round(cells, 0), points: ring.length, ...ground };
}

/** Where a new Zone goes in the objects: right after the last Zone, else before the first Path, else at the end. */
function zoneSlot(objects){
  let last = -1;
  objects.forEach((x, i) => { if (x.type === 'tracé' && x.tracéType === 'terrain') last = i; });
  if (last >= 0) return last + 1;
  const firstPath = objects.findIndex(x => x.type === 'tracé');
  return firstPath >= 0 ? firstPath : objects.length;
}
