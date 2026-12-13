/**
 * @file mcp-tools.js
 * THE TOOLS an AI's client calls (docs/en/mcp.md): what each one is, as the AI reads it (name, description,
 * input schema), and what it does, through the application's own gestures injected by mcp-link.js
 * (`deps`), so that the decisions here stay testable without a window. The arguments are checked against the
 * schema before `run` (mcp-protocol.js); `run` checks the rest (an unknown Scene, a place not found) and
 * says it as a ToolError the AI can act on.
 */

import { ToolError, toolText } from './mcp-protocol.js';
import { DETAIL_LEVELS, ZONE_SIDE_MAX } from './osm-scene.js';
import { estUnBatimentPlace, encombrementDuBatiment } from './batiment-element.js';
import { makeReadTools } from './mcp-read-tools.js';
import { makeBuildingTools } from './mcp-building-tools.js';
import { makeSceneTools } from './mcp-scene-tools.js';
import { makeStoreTools } from './mcp-store-tools.js';
import { makeCreateTools } from './mcp-create-tools.js';
import { makePhotoTools } from './mcp-photo-tools.js';
import { makeGuideTools } from './mcp-guide.js';
import { readSceneThings, LIST_CAP } from './scene-reading.js';
import { buildingAt } from './building-reading.js';
import { hauteurDuRelief } from './terrain-relief.js';
import { WALL_PX_PER_UNIT_3D, PANEL_CAM_DEFAULT_DIST_3D, GROUND_Y_DEFAULT_3D } from './constants.js';

/** What the AI is told of the server when it connects. */
export const INSTRUCTIONS = [
  'Storyboarder is a comic storyboarding application. Its Scenes are 3D sets (buildings, roads, grounds, relief, objects) that its Panels film.',
  'Start with list_scenes or create_scene_from_place; read_scene tells what a Scene holds, read_building reads one building facade by facade; place_photos gives the street photos of a real place to compare with; scene_preview shows the Scene as an image, from above or from a standing point in the street; set_building and set_openings correct a building (levels, finishes, roof, windows, doors) and the user reviews every change afterwards.',
  'Before correcting a Scene, read correction_guide once: the order of the corrections, how to count levels and bays, what not to touch, when to stop.',
  'add_building, add_path and add_zone create what a Scene lacks (refused where it would stand on a building or outside the Scene).',
  'Distances are metres. In a Scene, x points east and z points south, from the centre of the Scene.',
].join(' ');

/** How long create_scene_from_place waits for its import before answering that it goes on (milliseconds). */
const IMPORT_WAIT_MS = 40000;
/** The smallest zone a real place is imported at (metres a side). */
const ZONE_SIDE_MIN = 50;
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

const sceneOf = (scenes, id) => {
  const s = scenes.find(x => x.id === id);
  if (!s) throw new ToolError(`No Scene has the id "${id}". Call list_scenes for the ids.`);
  return s;
};
const objectsOf = (scene) => (scene.pages && scene.pages[0] && scene.pages[0].objects) || [];
const panelOf = (scene) => objectsOf(scene).find(o => o.type === 'panel') || null;

/** One Scene in a list: its id, name, and what it holds. */
export function sceneListItem(scene){
  const objects = objectsOf(scene);
  const panel = panelOf(scene);
  const traces = objects.filter(o => o.type === 'tracé');
  return {
    id: scene.id,
    name: scene.name || '',
    buildings: objects.filter(o => estUnBatimentPlace(o)).length,
    paths: traces.filter(t => t.tracéType !== 'terrain').length,
    zones: traces.filter(t => t.tracéType === 'terrain').length,
    objects: objects.filter(o => o.type === 'objet3d' && !estUnBatimentPlace(o)).length,
    place: panel && panel.lieu ? { ...panel.lieu } : null,
  };
}

/** One building of a Scene: where it stands (metres from the centre), its size, levels and finishes. */
function buildingSummary(o){
  const b = o.batiment;
  const size = encombrementDuBatiment(b);
  const levels = (b.niveaux || []).filter(n => n.elevation > -1e-9).length;
  const top = (b.niveaux || []).reduce((p, q) => (!p || q.elevation > p.elevation ? q : p), null);
  return {
    id: o.id,
    name: o.name || b.nom || '',
    x: round(o.wxFloor || 0), z: round(o.wzFloor || 0),
    width_m: round(size.largeur), depth_m: round(size.profondeur), height_m: round(size.hauteur),
    levels,
    roof: (top && top.toit && top.toit.type) || null,
    facade_colour: (b.facade && b.facade.couleur) || null,
  };
}

/**
 * What a Scene holds, for read_scene. `options`: { near: { x, z, radius_m }, max } (scene-reading.js): only what lies
 * within the radius of the point, each list cut at `max` entries (`omitted` says how many were left out).
 */
export function sceneSummary(scene, { near = null, max = LIST_CAP } = {}){
  const objects = objectsOf(scene);
  const panel = panelOf(scene);
  const traces = objects.filter(o => o.type === 'tracé');
  const count = (list, key) => list.reduce((m, t) => { const k = t[key] || 'other'; m[k] = (m[k] || 0) + 1; return m; }, {});
  // The relief: heights above its base altitude (terrain-relief.js).
  const r = panel && panel.relief;
  const h = r && r.h && r.h.length ? Array.from(r.h) : null;
  let relief = null;
  if (h) {
    const base = Number(r.altitude) || 0;
    let lo = Infinity, hi = -Infinity;
    for (const v of h) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (lo <= hi) relief = { lowest_m: round(base + lo), highest_m: round(base + hi) };
  }
  // A building is within the radius when the circle around its foot (the box's half diagonal) reaches it.
  const reaches = (b) => !near || Math.hypot(b.x - near.x, b.z - near.z) - Math.hypot(b.width_m, b.depth_m) / 2 <= near.radius_m;
  const buildings = objects.filter(o => estUnBatimentPlace(o)).map(buildingSummary).filter(reaches);
  const things = readSceneThings(objects, { near, max });
  const omitted = { ...(things.omitted || {}), ...(buildings.length > max ? { building_list: buildings.length - max } : {}) };
  return {
    ...sceneListItem(scene),
    ground: (panel && panel.groundType) || null,
    relief,
    credits: (panel && panel.creditsDuLieu) || [],
    building_list: buildings.slice(0, max),
    zone_list: things.zone_list,
    path_list: things.path_list,
    object_list: things.object_list,
    ...(Object.keys(omitted).length ? { omitted } : {}),
    paths_by_kind: count(traces.filter(t => t.tracéType !== 'terrain'), 'tracéType'),
    zones_by_ground: count(traces.filter(t => t.tracéType === 'terrain'), 'terrainType'),
  };
}

/** The aspect (width / height) of a Scene's drawing. */
export const aspectOf = (scene) => (scene && scene.w > 0 && scene.h > 0 ? scene.w / scene.h : 4 / 3);

/** The world height of a Scene's ground at (x, z) metres: the Panel's ground plus its relief there. */
export function groundYAt(scene, x, z){
  const panel = panelOf(scene);
  return GROUND_Y_DEFAULT_3D + (panel ? hauteurDuRelief(panel.relief, x, z) || 0 : 0);
}

/**
 * The camera of a `from` view in a Scene: the eye's height is above the Scene's ground at that spot (its relief),
 * and a point inside a building (below its roof) is refused, with a way out. Throws a ToolError.
 */
function cameraOfStanding(scene, from){
  cameraOfFrom(from);   // checks the arguments
  const inside = buildingAt(objectsOf(scene), { x: from.x, z: from.z }, from.eye_height === undefined ? 1.6 : from.eye_height);
  if (inside) {
    throw new ToolError(`The point (${from.x}, ${from.z}) is inside the building ${inside.id} « ${inside.name} » (${inside.height_m} m high): a camera there sees its walls from within. `
      + `Stand outside, for example at (${inside.exit.x}, ${inside.exit.z}), or raise eye_height above ${inside.height_m} m.`);
  }
  return cameraOfFrom(from, groundYAt(scene, from.x, from.z), aspectOf(scene));
}

/** The bounds of a view asked for scene_preview (metres, degrees). */
export const VIEW_LIMITS = Object.freeze({ distance: [1, 2000], pitch: [2, 90], height: [-50, 500] });

/**
 * The Panel camera of a view (#487, asked by Durzo: « choisir certains angles de vue »): looking at
 * (look_at_x, look_at_height, look_at_z), metres from the Scene's centre (x east, z south), from `distance`
 * metres, facing `facing` (compass degrees the camera looks toward: 0 north, 90 east), tilted down `pitch`
 * degrees (90: from straight above). The camera's own fields (scene3d.js: an orbit point, a distance, rotX the
 * pitch, rotY the turn; rotY 0 looks north, the camera on the south). Throws on a value out of bounds.
 */
export function cameraOfView(view, groundY = GROUND_Y_DEFAULT_3D, aspect = 4 / 3){
  const num = (k, d) => (view[k] === undefined ? d : Number(view[k]));
  const v = { x: num('look_at_x', 0), z: num('look_at_z', 0), y: num('look_at_height', 0), distance: num('distance', 60),
    facing: num('facing', 0), pitch: num('pitch', 35) };
  for (const [k, val] of Object.entries(v)) if (!Number.isFinite(val)) throw new ToolError(`view.${k} must be a number.`);
  const within = (val, [lo, hi], name) => { if (val < lo || val > hi) throw new ToolError(`view.${name} must be between ${lo} and ${hi}.`); };
  within(v.distance, VIEW_LIMITS.distance, 'distance');
  within(v.pitch, VIEW_LIMITS.pitch, 'pitch');
  within(v.y, VIEW_LIMITS.height, 'look_at_height');
  const rad = Math.PI / 180;
  const camera = { camRotX: Math.min(89.9, v.pitch) * rad, camRotY: -((((v.facing % 360) + 360) % 360) * rad), camDist: v.distance,
    camWx: v.x, camWy: groundY + v.y, camWz: v.z };
  // A field asked (horizontal): the camera's vertical one for this image; none: the Scene's own.
  if (view.field !== undefined) {
    const field = Number(view.field);
    if (!Number.isFinite(field)) throw new ToolError('view.field must be a number.');
    within(field, FROM_LIMITS.field, 'field');
    camera._previewFovY = verticalField(field, aspect);
  }
  return camera;
}

/** The camera's vertical field (degrees, scene3d.js) for a horizontal one asked, through the image's aspect. */
const verticalField = (horizontal, aspect) => Math.round(2 * Math.atan(Math.tan(horizontal * Math.PI / 360) / aspect) * 180 / Math.PI * 100) / 100;

/** The bounds of a `from` view asked for scene_preview (metres, degrees). */
export const FROM_LIMITS = Object.freeze({ eyeHeight: [0.3, 500], pitch: [-80, 80], coordinate: [-5000, 5000], field: [15, 110] });
/** The horizontal field of a `from` view when none is asked (degrees): a phone's photo. */
export const FROM_FIELD = 65;
/** How far ahead of the eye the Panel camera's orbit point is put (metres): the camera is at the eye, this far behind it. */
const FROM_AHEAD = 10;

/**
 * The vertical and horizontal field of view (degrees) of a Scene's camera. It is not a setting: scene3d.js
 * (framePanelCamera3D) derives it from the Scene's height, so that the Scene's frame shows page.h / 40 metres at 30 m
 * (and from the width by the same aspect). A default Scene (480 × 360) sees 17° by 23°: a telephoto lens.
 */
export function cameraFieldOf(page){
  const vertical = 2 * Math.atan((page.h / WALL_PX_PER_UNIT_3D) / 2 / PANEL_CAM_DEFAULT_DIST_3D);
  const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * page.w / page.h);
  return { vertical_deg: vertical * 180 / Math.PI, horizontal_deg: horizontal * 180 / Math.PI };
}

/**
 * The Panel camera of a view from a standing point (the framing of a street photo): the EYE at (x, z), `eye_height`
 * metres above the ground whose world height is `groundY`, looking toward `facing` (compass degrees: 0 north, 90 east),
 * tilted down `pitch` degrees (negative: up). The Panel's camera orbits a point at its distance (scene3d.js): the
 * camera is at orbit + backward · distance, so the orbit point is put FROM_AHEAD metres ahead of the eye along the
 * line of sight, and the camera is exactly at the eye. Throws on a value out of bounds.
 */
export function cameraOfFrom(from, groundY = GROUND_Y_DEFAULT_3D, aspect = 4 / 3){
  const num = (k, d) => (from[k] === undefined ? d : Number(from[k]));
  const v = { x: num('x', NaN), z: num('z', NaN), eye_height: num('eye_height', 1.6), facing: num('facing', NaN), pitch: num('pitch', 0), field: num('field', FROM_FIELD) };
  for (const [k, val] of Object.entries(v)) if (!Number.isFinite(val)) throw new ToolError(`from.${k} must be a number${k === 'x' || k === 'z' || k === 'facing' ? ' (it is required)' : ''}.`);
  const within = (val, [lo, hi], name) => { if (val < lo || val > hi) throw new ToolError(`from.${name} must be between ${lo} and ${hi}.`); };
  within(v.x, FROM_LIMITS.coordinate, 'x'); within(v.z, FROM_LIMITS.coordinate, 'z');
  within(v.eye_height, FROM_LIMITS.eyeHeight, 'eye_height'); within(v.pitch, FROM_LIMITS.pitch, 'pitch'); within(v.field, FROM_LIMITS.field, 'field');
  const rad = Math.PI / 180, f = (((v.facing % 360) + 360) % 360) * rad, p = v.pitch * rad;
  // The line of sight: north is −z, east +x; pitch down lowers y.
  const ahead = { x: Math.sin(f) * Math.cos(p), y: -Math.sin(p), z: -Math.cos(f) * Math.cos(p) };
  return { camRotX: p, camRotY: -f, camDist: FROM_AHEAD, _previewFovY: verticalField(v.field, aspect),
    camWx: v.x + ahead.x * FROM_AHEAD, camWy: groundY + v.eye_height + ahead.y * FROM_AHEAD, camWz: v.z + ahead.z * FROM_AHEAD };
}

/**
 * Where some Scene objects stand, metres from the Scene's centre (x east, z south): { minX, maxX, minZ, maxZ,
 * maxY, building } (`building`: they are one building), or null when none has a place on the ground (the
 * Panel). A building or an object counts by the circle around its foot that holds it whatever its turn.
 */
export function boundsOfObjects(states){
  const b = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, maxY: 0 };
  const add = (x, z, r = 0, y = 0) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    b.minX = Math.min(b.minX, x - r); b.maxX = Math.max(b.maxX, x + r);
    b.minZ = Math.min(b.minZ, z - r); b.maxZ = Math.max(b.maxZ, z + r);
    b.maxY = Math.max(b.maxY, y);
  };
  const placed = (states || []).filter(Boolean);
  for (const o of placed) {
    if (estUnBatimentPlace(o)) {
      const s = encombrementDuBatiment(o.batiment);
      add(o.wxFloor, o.wzFloor, Math.hypot(s.largeur, s.profondeur) / 2, s.hauteur);
    } else if (o.type === 'tracé' && o.world) {
      const w = o.world, up = Number(o.wallHeight) || 0;
      if (Array.isArray(w.pts)) w.pts.forEach(p => add(p.x, p.z, (Number(w.width) || 0) / 2, up));
      else if (Array.isArray(w.corners)) w.corners.forEach(p => add(p.x, p.z, 0, up));
      else add(w.cx, w.cz, Math.hypot(w.w || 0, w.h || 0) / 2, up);
    } else if (o.type === 'objet3d' || o.type === 'perso') {
      const h = Number(o.realHeightFloor) || 1;
      add(o.wxFloor, o.wzFloor, Math.max(0.5, h / 2), h);
    }
  }
  if (!(b.minX <= b.maxX)) return null;
  return { ...b, building: placed.length === 1 && estUnBatimentPlace(placed[0]) };
}

/**
 * How a change's images look at what it touched (degrees, metres): `field`, their horizontal field of view;
 * a building from three-quarters (`facing`, `pitch`), whole when the circle around its foot is within
 * `wholeRadius`, else one of its facades, `partHalf` to each side of its middle, seen `partSkew` off its axis
 * and `partPitch` down; what stands (higher than `standing`: trees, objects, fences) tilted `standingPitch` down
 * so that a height shows; the ground from straight above. `margin` around, never closer than `closest`.
 */
export const FRAMING = Object.freeze({ field: 50, facing: 45, pitch: 30, wholeRadius: 22, partHalf: 16, partSkew: 25, partPitch: 35,
  standing: 0.5, standingPitch: 40, margin: 1.1, closest: 8 });

/**
 * From how far a camera looking toward `facing` (compass degrees), `pitch` degrees down, holds every one of
 * `points` ([x east, y up, z south], metres from the point looked at) in an image whose half-fields have the
 * tangents tanH and tanV. A point nearer the camera than the point looked at needs more distance than its
 * offset in the image alone says.
 */
export function fitDistance(points, facing, pitch, tanH, tanV){
  const f = facing * Math.PI / 180, p = pitch * Math.PI / 180;
  const right = [Math.cos(f), 0, Math.sin(f)];
  const up = [Math.sin(f) * Math.sin(p), Math.cos(p), -Math.cos(f) * Math.sin(p)];
  const back = [-Math.sin(f) * Math.cos(p), Math.sin(p), Math.cos(f) * Math.cos(p)];
  const dot = (q, v) => q[0] * v[0] + q[1] * v[1] + q[2] * v[2];
  let fit = 0;
  for (const q of points) {
    const near = dot(q, back);
    fit = Math.max(fit, Math.abs(dot(q, right)) / tanH + near, Math.abs(dot(q, up)) / tanV + near);
  }
  return fit;
}

/**
 * The facades of a building (building-reading.js, readBuilding) a change's image may show when the building is
 * too large to be seen whole, the best first: those that look at something open (a square, a street, open
 * ground) by length, then the others by length.
 */
export function facadesToShow(reading){
  const facades = ((reading && reading.facades) || []).filter(f => f.centre && Number.isFinite(f.faces_degrees));
  const open = (f) => !!f.looks_at && !['party_wall', 'courtyard', 'building'].includes(f.looks_at.kind);
  return facades.slice().sort((p, q) => (open(q) - open(p)) || (q.length_m - p.length_m));
}

/** Is the point p inside the triangle a, b, c (on the ground: { x, z })? */
function inTriangle(p, a, b, c){
  const side = (u, v) => (p.x - v.x) * (u.z - v.z) - (u.x - v.x) * (p.z - v.z);
  const d1 = side(a, b), d2 = side(b, c), d3 = side(c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}

/**
 * The view (for cameraOfView, with its `field`) that shows `bounds` (boundsOfObjects) in an image of
 * `imageAspect` (width / height) cut out of the middle of the Scene's drawing, of aspect `pageAspect`. One
 * building: from three-quarters, all of it inside; too large for that (FRAMING.wholeRadius) and `facades`
 * given (facadesToShow: [{ centre: { x, z }, faces_degrees, length_m }], the best first): a stretch of one of
 * them, from its open side, the first with the fewest `obstacles` ([{ x, z }]: trees, other buildings) standing
 * between the camera and the wall. What stands: tilted, north up. The ground: from straight above, north up.
 * Null bounds: null (the Scene's own camera).
 */
export function framingView(bounds, { pageAspect, imageAspect }, facades = null, obstacles = []){
  if (!bounds) return null;
  const th = Math.tan((FRAMING.field * Math.PI / 180) / 2), tv = th / pageAspect;
  // The image keeps the middle of the drawing: its sides, or its top and bottom, are cut.
  const [tanH, tanV] = pageAspect > imageAspect ? [tv * imageAspect, tv] : [th, th / imageAspect];
  const cx = (bounds.minX + bounds.maxX) / 2, cz = (bounds.minZ + bounds.maxZ) / 2;
  const halfX = (bounds.maxX - bounds.minX) / 2, halfZ = (bounds.maxZ - bounds.minZ) / 2, half = bounds.maxY / 2;
  const [lo, hi] = VIEW_LIMITS.distance;
  const view = (x, z, y, points, facing, pitch) => ({ look_at_x: round(x, 2), look_at_z: round(z, 2), look_at_height: round(y, 2),
    distance: round(Math.min(hi, Math.max(lo, FRAMING.closest, fitDistance(points, facing, pitch, tanH, tanV) * FRAMING.margin)), 2),
    facing: round(((facing % 360) + 360) % 360, 2), pitch, field: FRAMING.field });
  if (bounds.building) {
    const r = Math.max(halfX, halfZ);
    if (facades && facades.length && r > FRAMING.wholeRadius) {
      // A stretch of a facade, ground to top: the camera on its open side, a little off its axis for the relief.
      let best = null;
      for (const facade of facades) {
        const n = facade.faces_degrees * Math.PI / 180, w = Math.min(facade.length_m / 2, FRAMING.partHalf);
        const along = [Math.cos(n), 0, Math.sin(n)];
        const points = [-1, 1].flatMap(k => [-half, half].map(y => [along[0] * w * k, y, along[2] * w * k]));
        const v = view(facade.centre.x, facade.centre.z, half, points, facade.faces_degrees + 180 + FRAMING.partSkew, FRAMING.partPitch);
        // What stands between the camera (its foot on the ground) and the stretch of wall hides it.
        const f = v.facing * Math.PI / 180, reach = v.distance * Math.cos(v.pitch * Math.PI / 180);
        const foot = { x: v.look_at_x - Math.sin(f) * reach, z: v.look_at_z + Math.cos(f) * reach };
        const ends = [-1, 1].map(k => ({ x: facade.centre.x + along[0] * w * k, z: facade.centre.z + along[2] * w * k }));
        const hidden = obstacles.filter(o => inTriangle(o, foot, ends[0], ends[1])).length;
        if (!best || hidden < best.hidden) best = { v, hidden };
        if (!hidden) break;
      }
      return best.v;
    }
    // The cylinder around the building: the circle around its foot, from ground to top.
    const points = [];
    for (let a = 0; a < 360; a += 5) for (const y of [-half, half]) points.push([r * Math.cos(a * Math.PI / 180), y, r * Math.sin(a * Math.PI / 180)]);
    return view(cx, cz, half, points, FRAMING.facing, FRAMING.pitch);
  }
  const stands = bounds.maxY > FRAMING.standing;
  const ys = stands ? [-half, half] : [0];
  const points = [-1, 1].flatMap(i => [-1, 1].flatMap(k => ys.map(y => [halfX * i, y, halfZ * k])));
  return view(cx, cz, stands ? half : 0, points, 0, stands ? FRAMING.standingPitch : 90);
}

/**
 * The tools, bound to the application's gestures. `deps`:
 *   - scenes(): the Project's Scenes;
 *   - importPlace({ query, lat, lon, sideM, detail }): imports a real place as a new Scene, shown to the user
 *     as the « New scene » window would; resolves to { scene } or { error } (a sentence);
 *   - preview(scene, camera): opens the Scene, waits for it to be built and drawn, resolves to { data, mimeType }
 *     (an image of the Scene's view, base64); `camera` (cameraOfView), when given, the view for this image only;
 *   - change(scene, meta, apply): EVERY TOOL THAT WRITES goes through it (ai-changes.js, makeAiChangeRunner):
 *     one undo step and one journaled change per call; `apply(objects)` mutates the Scene's objects array in
 *     place and returns the tool's result, a ToolError it throws leaves nothing changed;
 *   - noteDownload(scene, { kind, id }): a texture or a model downloaded for this Scene;
 *   - downloadsOf(scene), stores: { textures, models }: what the stores' tools count and fetch with (mcp-store-tools.js);
 *   - translate(en, fr): the application's own wording (the names of the levels it makes).
 */
export function makeTools(deps){
  const tools = [
    {
      name: 'list_scenes',
      title: 'List the Scenes',
      description: 'The Scenes of the Project open in Storyboarder: id, name, how many buildings, paths, zones and objects each holds, and the real place it was made from (if any).',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: async () => {
        const list = deps.scenes().map(sceneListItem);
        const lines = list.map(s => `- ${s.id} « ${s.name} »: ${s.buildings} buildings, ${s.paths} paths, ${s.zones} zones, ${s.objects} objects`);
        return toolText(list.length ? `${list.length} Scene(s):\n${lines.join('\n')}` : 'The Project has no Scene yet.', { scenes: list });
      },
    },
    {
      name: 'read_scene',
      title: 'Read a Scene',
      description: 'What a Scene holds: its place, ground, relief, credits, and every building (id, position x/z in metres from the centre, x east and z south, size, levels, roof, facade colour; read_building goes into one), '
        + 'zone (id, name, ground, tint, area, bounds), path (road, pavement, wall, fence, hedge…: id, kind, name, texture, colour, width, height, ends, length, bounds) and object '
        + '(tree, model, street furniture: id, type, name, foot, height, species, model). Each list is cut at max_items entries (400 by default): say where to look (near) to get the rest.',
      inputSchema: {
        type: 'object',
        properties: {
          scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' },
          near: {
            type: 'object', additionalProperties: false, required: ['x', 'z', 'radius_m'],
            description: 'Only what lies within radius_m metres of the point (x east, z south, metres from the centre).',
            properties: { x: { type: 'number' }, z: { type: 'number' }, radius_m: { type: 'number', minimum: 1, maximum: 5000 } },
          },
          max_items: { type: 'integer', minimum: 1, maximum: 2000, description: `The most entries in each list (${LIST_CAP} by default).` },
        },
        required: ['scene_id'], additionalProperties: false,
      },
      run: async ({ scene_id, near, max_items }) => {
        const summary = sceneSummary(sceneOf(deps.scenes(), scene_id), { near: near || null, max: max_items || LIST_CAP });
        const left = summary.omitted ? ` Not all given: ${Object.entries(summary.omitted).map(([k, n]) => `${n} more in ${k}`).join(', ')}; call again with near (a point and a radius) or a larger max_items.` : '';
        return toolText(`Scene « ${summary.name} »: ${summary.buildings} buildings, ${summary.paths} paths, ${summary.zones} zones, ${summary.objects} objects${near ? ` (listed: within ${near.radius_m} m of ${near.x}, ${near.z})` : ''}. Details in the structured content.${left}`, summary);
      },
    },
    {
      name: 'create_scene_from_place',
      title: 'Create a Scene from a real place',
      description: 'Imports a real place as a new Scene: buildings (OpenStreetMap, and in France the IGN\'s survey for heights and roofs), roads, pavements, grounds, trees, relief. Give the place by name (an address, a square, a town) or by its coordinates. It takes from 20 seconds to a few minutes; the user sees its progress and may cancel it.',
      inputSchema: {
        type: 'object',
        properties: {
          place: { type: 'string', minLength: 2, maxLength: 200, description: 'The place\'s name or address, e.g. « Place de la Comédie, Montpellier ». Not needed with lat and lon.' },
          lat: { type: 'number', minimum: -90, maximum: 90, description: 'The centre\'s latitude (WGS 84).' },
          lon: { type: 'number', minimum: -180, maximum: 180, description: 'The centre\'s longitude (WGS 84).' },
          size_m: { type: 'integer', minimum: ZONE_SIDE_MIN, maximum: ZONE_SIDE_MAX, description: `The side of the square zone, metres (${ZONE_SIDE_MIN} to ${ZONE_SIDE_MAX}; 200 by default). Larger is slower.` },
          detail: { type: 'string', enum: [...DETAIL_LEVELS], description: 'simple: volumes; detailed (default): windows, doors, finishes; realistic: also facades styled by region and coloured from street photos.' },
        },
        additionalProperties: false,
      },
      run: async ({ place, lat, lon, size_m = 200, detail = 'detailed' }) => {
        const coords = lat !== undefined || lon !== undefined;
        if (coords && (lat === undefined || lon === undefined)) throw new ToolError('Give both lat and lon, or a place by name.');
        if (!coords && !place) throw new ToolError('Give a place by name, or its lat and lon.');
        const importing = deps.importPlace({ query: coords ? null : place, lat, lon, sideM: size_m, detail, name: place || null });
        // ⚠️ AN IMPORT OUTLASTS A CLIENT'S PATIENCE (seen: Claude's call timed out while the Scene was being
        // built, the Scene made all the same). After IMPORT_WAIT_MS the tool answers that it goes on.
        const r = await Promise.race([importing, new Promise(ok => setTimeout(() => ok({ pending: true }), deps.importWaitMs ?? IMPORT_WAIT_MS))]);
        if (r && r.pending) {
          return toolText(`The import goes on in Storyboarder (a large place takes a few minutes; the user sees its progress). Call list_scenes in a minute: the new Scene appears there${place ? ` (« ${place} »)` : ''}, with its place.`, { pending: true });
        }
        if (!r || r.error) throw new ToolError(r && r.error ? r.error : 'The import failed.');
        const item = sceneListItem(r.scene);
        return toolText(`Scene « ${item.name} » created (id ${item.id}): ${item.buildings} buildings, ${item.paths} paths, ${item.zones} zones. Call scene_preview to see it.`, item);
      },
    },
    {
      name: 'scene_preview',
      title: 'See a Scene',
      description: 'An image of a Scene as its camera sees it (from above, after an import), or from a view you choose: `view` (the point looked at, '
        + 'the distance, the direction faced and the tilt) or `from` (standing at x, z with the eye at a height, looking toward a compass direction, '
        + 'as a photo taken in the street, with a photo\'s wide field; refused inside a building). Opens the Scene in Storyboarder; a view chosen '
        + 'is for this image only, the Scene\'s camera is put back. With `view` the field is the Scene camera\'s, narrow (about 17° by 23° for a default Scene: '
        + 'a telephoto lens, good from far and from above) unless `field` is given; with `from` it is a photo\'s (`field`, 65° by default).',
      inputSchema: {
        type: 'object',
        properties: {
          scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' },
          view: {
            type: 'object', additionalProperties: false,
            description: 'A view to see the Scene from (all optional). Metres from the Scene\'s centre, x east, z south.',
            properties: {
              look_at_x: { type: 'number', description: 'The point looked at, metres east of the centre (0 by default).' },
              look_at_z: { type: 'number', description: 'The point looked at, metres south of the centre (0 by default).' },
              look_at_height: { type: 'number', description: 'Its height above the ground at that point, metres (0 by default).' },
              distance: { type: 'number', description: 'From how far, metres (1 to 2000; 60 by default).' },
              facing: { type: 'number', description: 'The direction the camera looks toward, compass degrees: 0 north, 90 east, 180 south, 270 west (0 by default).' },
              pitch: { type: 'number', description: 'How far it looks down, degrees: 90 from straight above, 10 nearly level (2 to 90; 35 by default).' },
              field: { type: 'number', description: `The horizontal field of view, degrees (${FROM_LIMITS.field[0]} to ${FROM_LIMITS.field[1]}); without it, the Scene camera's own narrow field.` },
            },
          },
          from: {
            type: 'object', additionalProperties: false, required: ['x', 'z', 'facing'],
            description: 'Instead of view: standing here, looking toward a direction, as a photo taken in the street. Metres from the Scene\'s centre, x east, z south.',
            properties: {
              x: { type: 'number', description: 'Where the eye is, metres east of the centre.' },
              z: { type: 'number', description: 'Where the eye is, metres south of the centre.' },
              eye_height: { type: 'number', description: `The eye's height above the ground at that spot, metres (${FROM_LIMITS.eyeHeight[0]} to ${FROM_LIMITS.eyeHeight[1]}; 1.6 by default).` },
              facing: { type: 'number', description: 'The direction looked toward, compass degrees: 0 north, 90 east, 180 south, 270 west.' },
              pitch: { type: 'number', description: `How far it looks down, degrees; negative looks up (${FROM_LIMITS.pitch[0]} to ${FROM_LIMITS.pitch[1]}; 0, level, by default).` },
              field: { type: 'number', description: `The horizontal field of view, degrees (${FROM_LIMITS.field[0]} to ${FROM_LIMITS.field[1]}; ${FROM_FIELD} by default, a phone's photo; 25: a long lens).` },
            },
          },
        },
        required: ['scene_id'], additionalProperties: false,
      },
      run: async ({ scene_id, view, from }) => {
        const scene = sceneOf(deps.scenes(), scene_id);
        if (view && from) throw new ToolError('Give view or from, not both.');
        const camera = view ? cameraOfView(view, groundYAt(scene, Number(view.look_at_x) || 0, Number(view.look_at_z) || 0), aspectOf(scene)) : from ? cameraOfStanding(scene, from) : null;
        const img = await deps.preview(scene, camera);
        if (!img || !img.data) throw new ToolError('The Scene could not be drawn (was it closed while drawn?). Try again.');
        const said = from ? `Scene « ${scene.name} », from (${from.x}, ${from.z}) toward ${from.facing}°, eye ${from.eye_height === undefined ? 1.6 : from.eye_height} m above the ground; field of view ${from.field === undefined ? FROM_FIELD : from.field}° horizontal.`
          : camera ? `Scene « ${scene.name} », from the view asked${view.field === undefined ? `, with the Scene's own field of view (${Math.round(cameraFieldOf(scene).horizontal_deg)}° horizontal)` : ''}.` : `Scene « ${scene.name} », as its camera sees it.`;
        return { content: [{ type: 'image', data: img.data, mimeType: img.mimeType || 'image/jpeg' }, { type: 'text', text: said }] };
      },
    },
  ];
  // The reading tools go right after read_scene; the tools that correct a building after scene_preview, then those that correct the ground and the objects.
  tools.splice(tools.findIndex(t => t.name === 'read_scene') + 1, 0, ...makeReadTools(deps, { sceneOf, objectsOf }), ...makePhotoTools(deps, { sceneOf, objectsOf }));
  tools.push(...makeBuildingTools(deps, { sceneOf, objectsOf }));
  tools.push(...makeSceneTools(deps, { sceneOf, objectsOf }));
  tools.push(...makeCreateTools(deps, { sceneOf, objectsOf }));
  tools.push(...makeStoreTools(deps, { sceneOf, objectsOf }));
  // The guide goes right after list_scenes (read first); it names the tools the application has at the time it is read.
  tools.splice(1, 0, ...makeGuideTools(() => tools.map(t => t.name)));
  return tools;
}
