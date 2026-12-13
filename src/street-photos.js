/**
 * @file street-photos.js
 * THE STREET PHOTOS an AI is shown (`place_photos`, docs/en/mcp.md): which photos of a real place's zone, in which order,
 * how many, and the view each is cut to. The photos are Panoramax's, as the import of a place reads them (the main
 * process's `streetPhotos`: place, bearing, field, picture address, licence, instance, date); a facade is the best seen
 * by `bestView` (facade-colour.js), the very decision that colours the facades at the import. PURE.
 *
 * Frames: metres from the Scene's centre, x east, z south; a photo's `yaw` is the compass bearing of its centre.
 */

import { projector } from './geo-local.js';
import { bestView, CAMERA_HEIGHT } from './facade-colour.js';
import { VIEW_FIELD } from './street-photo-view.js';

const DEG = Math.PI / 180;
const wrap180 = (a) => ((a + 180) % 360 + 360) % 360 - 180;
const compass = (a, b) => ((Math.atan2(b.x - a.x, -(b.z - a.z)) / DEG) % 360 + 360) % 360;
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

/** What a call may ask and give (metres, degrees, counts). */
export const PHOTOS = Object.freeze({
  /** The most pictures in one answer: four of them, at VIEW_SIZE, are about 0.3 MB of base64. */
  maxImages: 4,
  /** How many are given when the AI does not say: one for a facade (the best), three around a point. */
  defaultFacade: 1, defaultNear: 3,
  /** The radius of `near`: by default, at most. */
  defaultRadius: 40, maxRadius: 150,
  /** Two photos given in one answer stand at least this far apart: a car's photos follow each other every few metres. */
  apart: 12,
  /** A facade this short is not worth a photo (the import's own rule, facade-colour.js facadesOf). */
  minFacade: 3,
  /** How far above the eaves a facade's picture reaches (metres): the roof's start. */
  aboveEaves: 1,
  /** The camera's height above the street (metres): what `scene_preview`'s `from` is asked with. */
  eyeHeight: CAMERA_HEIGHT,
});

/** The photos in the Scene's frame: each with `x`, `z` (centre: the Scene's { lat, lon }). */
export function photosInScene(photos, centre){
  const { toLocal } = projector(centre);
  return photos.map(p => ({ ...p, ...toLocal({ lat: p.lat, lon: p.lon }) }));
}

/**
 * The credit of a street photo, as the Scene's credits write it: { en, fr }. The application keeps the licence and
 * the instance of a photo (never the contributor's account, which can be an e-mail address).
 */
export function photoCredit(photo){
  return { en: `Street photos: Panoramax (${photo.instance}, ${photo.license})`, fr: `Photos de rue : Panoramax (${photo.instance}, ${photo.license})` };
}

/** The day a photo was taken, `YYYY-MM-DD`, or null when it is not known. */
export function photoDay(photo){
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(photo.date || ''));
  return m ? m[1] : null;
}

/**
 * The facades of a building a photo may be asked for, from its reading (building-reading.js `readBuilding`), as
 * `bestView` takes them: { id, a, b, mid, normal, length }, `normal` the outward unit vector. `facadeId`: that one only
 * (any length, any look); else every facade that can be seen from the street: at least `PHOTOS.minFacade` long, and
 * neither a courtyard's nor a party wall. Returns { facades } or { unknown: [ids] } when `facadeId` is not one.
 */
export function facadesToPhotograph(reading, facadeId = null){
  const all = reading.facades || [];
  if (facadeId && !all.some(f => f.id === facadeId)) return { unknown: all.map(f => f.id) };
  const asked = facadeId ? all.filter(f => f.id === facadeId)
    : all.filter(f => f.length_m >= PHOTOS.minFacade && !['courtyard', 'party_wall'].includes(f.looks_at && f.looks_at.kind));
  const facades = asked.map(f => {
    const n = f.faces_degrees * DEG;
    return { id: f.id, a: { ...f.ends.left }, b: { ...f.ends.right }, mid: { ...f.centre }, normal: { x: Math.sin(n), z: -Math.cos(n) }, length: f.length_m };
  });
  return { facades };
}

/** The height of a building's eaves, metres above its ground (its tallest level's top; a basement's top is the ground). */
export const eavesOfReading = (reading) => Math.max(0, ...(reading.levels || []).map(l => l.elevation_m + l.height_m));

/**
 * The next photo that sees the building's facades best (`bestView`): not among `exclude` (ids: photos that failed), nor within
 * `PHOTOS.apart` of one in `chosen`. `others`: the outlines that may stand in between. Null when none does.
 */
export function nextFacadeView(facades, photos, others, { exclude = new Set(), chosen = [] } = {}){
  return bestView({ facades }, photos.filter(p => usable(p, exclude, chosen)), others);
}

/**
 * The next photo around `point` ({ x, z }): the nearest within `radius`, not among `exclude`, nor within `PHOTOS.apart` of
 * one in `chosen`; the more recent first when two stand as far. Returns { photo, distance } or null.
 */
export function nextPhotoAround(photos, point, radius, { exclude = new Set(), chosen = [] } = {}){
  let best = null;
  for (const p of photos) {
    if (!usable(p, exclude, chosen)) continue;
    const distance = Math.hypot(p.x - point.x, p.z - point.z);
    if (distance > radius) continue;
    if (!best || distance < best.distance - 1e-6 || (Math.abs(distance - best.distance) <= 1e-6 && String(p.date) > String(best.photo.date))) best = { photo: p, distance };
  }
  return best;
}

function usable(photo, exclude, chosen){
  return !exclude.has(photo.id) && !chosen.some(c => Math.hypot(c.x - photo.x, c.z - photo.z) < PHOTOS.apart);
}

/** The photo nearest to `point` whatever the radius (to tell the AI where to look): { photo, distance } or null. */
export function nearestPhoto(photos, point){
  return nextPhotoAround(photos, point, Infinity);
}

/** The outlines of the buildings that may hide a facade from a photo: within 60 m of its middle (`around`: surroundingsOf). */
export function outlinesNear(around, point, reach = 60){
  return around.buildings.filter(b => point.x >= b.box.x0 - reach && point.x <= b.box.x1 + reach && point.z >= b.box.z0 - reach && point.z <= b.box.z1 + reach).flatMap(b => b.rings);
}

/**
 * The view of a photo on a facade: the camera ({ yaw, pitch, field }, whole degrees) that holds the facade from its
 * foot to a little above its eaves, centred on it; `complete`: false when the facade is wider or taller than the widest
 * field allows (the view then shows its middle). A flat photo is not asked for more than its own field.
 */
export function cameraOnFacade(photo, facade, eaves, aspect = 1.5){
  const top = eaves + PHOTOS.aboveEaves;
  const points = [[facade.a, 0], [facade.b, 0], [facade.a, top], [facade.b, top]];
  const toMid = compass(photo, facade.mid);
  const az = points.map(([p]) => wrap180(compass(photo, p) - toMid));
  const el = points.map(([p, y]) => Math.atan2(y - PHOTOS.eyeHeight, Math.hypot(p.x - photo.x, p.z - photo.z)) / DEG);
  const [lo, hi] = [Math.min(...az), Math.max(...az)], [low, high] = [Math.min(...el), Math.max(...el)];
  const across = (hi - lo) * 1.15 + 4, upright = (high - low) * 1.15 + 4;
  const needed = Math.max(across, 2 * Math.atan(Math.tan(upright / 2 * DEG) * aspect) / DEG);
  const widest = photo.fov < 360 ? Math.min(VIEW_FIELD.max, photo.fov) : VIEW_FIELD.max;
  const field = Math.max(VIEW_FIELD.min, Math.min(widest, needed));
  return {
    yaw: Math.round((((toMid + (lo + hi) / 2) % 360) + 360) % 360), pitch: Math.round(Math.max(-60, Math.min(60, (low + high) / 2))),
    field: Math.round(field), complete: needed <= widest + 0.5,
  };
}

/**
 * The view of a photo toward `point`: a 360° photo looks at the point (the direction asked, `facing`, when given; the
 * photo's own when the point is within 6 m), 80° wide; a flat photo looks where it did, with its own field (110° at most).
 */
export function cameraToward(photo, point, facing = null){
  if (photo.fov < 360) return { yaw: Math.round(photo.yaw), pitch: 0, field: Math.round(Math.min(VIEW_FIELD.max, photo.fov)) };
  const near = Math.hypot(point.x - photo.x, point.z - photo.z) < 6;
  const yaw = facing !== null && facing !== undefined ? facing : near ? photo.yaw : compass(photo, point);
  return { yaw: Math.round(((yaw % 360) + 360) % 360), pitch: 0, field: 80 };
}

/**
 * What `scene_preview` is asked to see the same view: its `from` argument. The camera's pitch is up, `from.pitch` is down.
 */
export function previewArguments(photo, camera){
  return { x: round(photo.x), z: round(photo.z), eye_height: PHOTOS.eyeHeight, facing: camera.yaw, pitch: -camera.pitch + 0, field: camera.field };
}
