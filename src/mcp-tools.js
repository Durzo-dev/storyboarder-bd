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

/** What the AI is told of the server when it connects. */
export const INSTRUCTIONS = [
  'Storyboarder is a comic storyboarding application. Its Scenes are 3D sets (buildings, roads, grounds, relief, objects) that its Panels film.',
  'Start with list_scenes or create_scene_from_place; read_scene tells what a Scene holds; scene_preview shows it as an image.',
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

/** What a Scene holds, for read_scene. */
export function sceneSummary(scene){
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
  return {
    ...sceneListItem(scene),
    ground: (panel && panel.groundType) || null,
    relief,
    credits: (panel && panel.creditsDuLieu) || [],
    building_list: objects.filter(o => estUnBatimentPlace(o)).map(buildingSummary),
    paths_by_kind: count(traces.filter(t => t.tracéType !== 'terrain'), 'tracéType'),
    zones_by_ground: count(traces.filter(t => t.tracéType === 'terrain'), 'terrainType'),
  };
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
export function cameraOfView(view){
  const num = (k, d) => (view[k] === undefined ? d : Number(view[k]));
  const v = { x: num('look_at_x', 0), z: num('look_at_z', 0), y: num('look_at_height', 0), distance: num('distance', 60),
    facing: num('facing', 0), pitch: num('pitch', 35) };
  for (const [k, val] of Object.entries(v)) if (!Number.isFinite(val)) throw new ToolError(`view.${k} must be a number.`);
  const within = (val, [lo, hi], name) => { if (val < lo || val > hi) throw new ToolError(`view.${name} must be between ${lo} and ${hi}.`); };
  within(v.distance, VIEW_LIMITS.distance, 'distance');
  within(v.pitch, VIEW_LIMITS.pitch, 'pitch');
  within(v.y, VIEW_LIMITS.height, 'look_at_height');
  const rad = Math.PI / 180;
  return { camRotX: Math.min(89.9, v.pitch) * rad, camRotY: -((((v.facing % 360) + 360) % 360) * rad), camDist: v.distance,
    camWx: v.x, camWy: v.y, camWz: v.z };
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

/** How a change's images look at what it touched: a building from three-quarters, the rest from above. */
export const FRAMING = Object.freeze({ facing: 45, pitch: 30, margin: 1.1, closest: 8 });

/**
 * The view (for cameraOfView) that shows `bounds` (boundsOfObjects) whole in an image of `imageAspect`
 * (width / height) cut out of the middle of the Scene's drawing, whose camera has the vertical field `fovY`
 * (degrees) and the aspect `pageAspect`. One building: from three-quarters (FRAMING.facing, .pitch), all of
 * it inside; anything else (ground, paths, several objects): from straight above, north up, over their
 * bounds. Null bounds: null (the Scene's own camera).
 */
export function framingView(bounds, { fovY, pageAspect, imageAspect }){
  if (!bounds) return null;
  const tv = Math.tan((fovY * Math.PI / 180) / 2), th = tv * pageAspect;
  // The image keeps the middle of the drawing: its sides, or its top and bottom, are cut.
  const [tanH, tanV] = pageAspect > imageAspect ? [tv * imageAspect, tv] : [th, th / imageAspect];
  const cx = (bounds.minX + bounds.maxX) / 2, cz = (bounds.minZ + bounds.maxZ) / 2;
  const halfX = (bounds.maxX - bounds.minX) / 2, halfZ = (bounds.maxZ - bounds.minZ) / 2;
  const [lo, hi] = VIEW_LIMITS.distance;
  const within = (d) => round(Math.min(hi, Math.max(lo, FRAMING.closest, d)), 2);
  if (bounds.building) {
    // The cylinder around the building (the circle around its foot, from ground to top), seen tilted: the
    // distance from which every point of its two rims falls inside the image (a point nearer the camera than
    // the middle needs more distance than its offset alone says).
    const r = Math.max(halfX, halfZ), half = bounds.maxY / 2, p = FRAMING.pitch * Math.PI / 180;
    let fit = 0;
    for (let a = 0; a < 360; a += 5) for (const y of [-half, half]) {
      const side = r * Math.cos(a * Math.PI / 180), along = r * Math.sin(a * Math.PI / 180);   // along: toward the camera
      const near = along * Math.cos(p) + y * Math.sin(p), up = y * Math.cos(p) - along * Math.sin(p);
      fit = Math.max(fit, Math.abs(side) / tanH + near, Math.abs(up) / tanV + near);
    }
    const d = fit * FRAMING.margin;
    return { look_at_x: round(cx, 2), look_at_z: round(cz, 2), look_at_height: round(bounds.maxY / 2, 2),
      distance: within(d), facing: FRAMING.facing, pitch: FRAMING.pitch };
  }
  // From above: the ground's bounds fit, the camera lifted by what stands on them.
  const d = Math.max(halfX / tanH, halfZ / tanV) * FRAMING.margin + bounds.maxY;
  return { look_at_x: round(cx, 2), look_at_z: round(cz, 2), look_at_height: 0, distance: within(d), facing: 0, pitch: 90 };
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
 *   - noteDownload(scene, { kind, id }): a texture or a model downloaded for this Scene.
 */
export function makeTools(deps){
  return [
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
      description: 'What a Scene holds: its place, ground, relief, credits, the paths and zones by kind, and every building (id, position x/z in metres from the centre, x east and z south, size, levels, roof, facade colour).',
      inputSchema: {
        type: 'object',
        properties: { scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' } },
        required: ['scene_id'], additionalProperties: false,
      },
      run: async ({ scene_id }) => {
        const summary = sceneSummary(sceneOf(deps.scenes(), scene_id));
        return toolText(`Scene « ${summary.name} »: ${summary.buildings} buildings, ${summary.paths} paths, ${summary.zones} zones. Details in the structured content.`, summary);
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
      description: 'An image of a Scene as its camera sees it (from above, after an import), or from a view you choose (`view`): '
        + 'the point looked at, the distance, the direction faced and the tilt. Opens the Scene in Storyboarder; a view chosen '
        + 'is for this image only, the Scene\'s camera is put back.',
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
              look_at_height: { type: 'number', description: 'Its height above the ground, metres (0 by default).' },
              distance: { type: 'number', description: 'From how far, metres (1 to 2000; 60 by default).' },
              facing: { type: 'number', description: 'The direction the camera looks toward, compass degrees: 0 north, 90 east, 180 south, 270 west (0 by default).' },
              pitch: { type: 'number', description: 'How far it looks down, degrees: 90 from straight above, 10 nearly level (2 to 90; 35 by default).' },
            },
          },
        },
        required: ['scene_id'], additionalProperties: false,
      },
      run: async ({ scene_id, view }) => {
        const scene = sceneOf(deps.scenes(), scene_id);
        const camera = view ? cameraOfView(view) : null;
        const img = await deps.preview(scene, camera);
        if (!img || !img.data) throw new ToolError('The Scene could not be drawn (was it closed while drawn?). Try again.');
        const said = camera ? `Scene « ${scene.name} », from the view asked.` : `Scene « ${scene.name} », as its camera sees it.`;
        return { content: [{ type: 'image', data: img.data, mimeType: img.mimeType || 'image/jpeg' }, { type: 'text', text: said }] };
      },
    },
  ];
}
