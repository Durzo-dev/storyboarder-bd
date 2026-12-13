/**
 * @file scene-reading.js
 * WHAT A SCENE'S GROUNDS, PATHS AND OBJECTS ARE, for the AI connected over MCP (docs/en/mcp.md, read_scene). Pure:
 * the Scene's objects in, compact entries out (id, kind, name, where, material, tint, height), so that an AI can
 * point at one of them by its id. Buildings are read in mcp-tools.js (`building_list`) and, wall by wall, in
 * building-reading.js.
 *
 * Positions are metres from the Scene's centre, x east, z south. A Zone or a Path is given by the box that holds it
 * (`bounds`), a Path also by its ends and length; an object by its foot.
 */

import { estUnBatimentPlace } from './batiment-element.js';
import { outlineOfZone } from './terrain-plan.js';

const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

/** How many entries of each list are given unless more are asked for. */
export const LIST_CAP = 400;

/** The box of a Zone (its corners, or its outline when round) or a Path (its points, the width added), as read_scene gives it. */
function boundsOf(o){
  const w = o.world, pad = Array.isArray(w.pts) ? (Number(w.width) || 0) / 2 : 0;
  const pts = Array.isArray(w.pts) ? w.pts : outlineOfZone(w);
  if (!pts.length) return null;
  const xs = pts.map(p => p.x), zs = pts.map(p => p.z);
  return { min_x: round(Math.min(...xs) - pad), max_x: round(Math.max(...xs) + pad), min_z: round(Math.min(...zs) - pad), max_z: round(Math.max(...zs) + pad) };
}

/** The ground a Zone covers, square metres: its painted cells, else its outline's area. */
function areaOfZone(w){
  if (w.masque && typeof w.masque.plein === 'string') {
    let n = 0;
    for (let i = 0; i < w.masque.plein.length; i++) if (w.masque.plein.charCodeAt(i) === 49) n++;
    return n * w.masque.pas * w.masque.pas;
  }
  const ring = outlineOfZone(w);
  let a = 0;
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; a += p.x * q.z - q.x * p.z; });
  return Math.abs(a) / 2;
}

/** One Zone: id, name, ground, tint, area, bounds. */
export function zoneEntry(o){
  const e = { id: o.id, name: o.name || '', ground: o.terrainType || null, tint: o.terrainColor || null, bounds: boundsOf(o) };
  if (o.world) e.area_m2 = round(areaOfZone(o.world), 0);
  return e;
}

/** One Path (a road, a pavement, a wall, a fence, a hedge…): id, kind, name, texture, colour, width, height, ends, length, bounds. */
export function pathEntry(o){
  const pts = (o.world && o.world.pts) || [];
  let length = 0;
  pts.forEach((p, i) => { if (i) length += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z); });
  const e = { id: o.id, kind: o.tracéType, name: o.name || '', texture: o.traceTexture || null, colour: o.color || null,
    width_m: o.world && o.world.width ? round(o.world.width, 2) : null };
  if (o.wallHeight > 0) e.height_m = round(o.wallHeight, 2);
  if (pts.length) Object.assign(e, { from: { x: round(pts[0].x), z: round(pts[0].z) }, to: { x: round(pts[pts.length - 1].x), z: round(pts[pts.length - 1].z) }, length_m: round(length) });
  e.bounds = boundsOf(o);
  return e;
}

/** One object (a tree, a model, a street furniture…): id, type, name, foot, height, species, model, colour, group. */
export function objectEntry(o){
  const e = { id: o.id, type: o.objType || o.type, name: o.name || '', x: round(o.wxFloor || 0), z: round(o.wzFloor || 0) };
  if (o.realHeightFloor > 0) e.height_m = round(o.realHeightFloor);
  if (o.rotY) e.rotation_deg = round(o.rotY * 180 / Math.PI, 0);
  if (o.essence) e.species = o.essence;
  if (o.modelFile) e.model = o.modelFile;
  if (o.color) e.colour = o.color;
  if (o.groupLabel) e.group = o.groupLabel;
  return e;
}

/** Distance from a point to a box { min_x, max_x, min_z, max_z } (0 inside). */
const distanceToBox = (b, x, z) => Math.hypot(Math.max(b.min_x - x, 0, x - b.max_x), Math.max(b.min_z - z, 0, z - b.max_z));

/**
 * The Zones, Paths and objects of a Scene, each list capped (`max`) and, with `near` ({ x, z, radius_m }), only
 * what lies within the radius. Returns { zone_list, path_list, object_list, omitted } (`omitted`: per list, how
 * many were left out, present only when some were).
 */
export function readSceneThings(objects, { near = null, max = LIST_CAP } = {}){
  const traces = objects.filter(o => o.type === 'tracé' && o.world);
  const lists = {
    zone_list: traces.filter(o => o.tracéType === 'terrain').map(zoneEntry),
    path_list: traces.filter(o => o.tracéType !== 'terrain').map(pathEntry),
    object_list: objects.filter(o => o.type === 'objet3d' && !estUnBatimentPlace(o)).map(objectEntry),
  };
  const inRange = (e) => !near || distanceToBox(e.bounds || { min_x: e.x, max_x: e.x, min_z: e.z, max_z: e.z }, near.x, near.z) <= near.radius_m;
  const omitted = {};
  for (const [k, list] of Object.entries(lists)) {
    const kept = list.filter(inRange);
    if (kept.length > max) omitted[k] = kept.length - max;
    lists[k] = kept.slice(0, max);
  }
  return { ...lists, ...(Object.keys(omitted).length ? { omitted } : {}) };
}
