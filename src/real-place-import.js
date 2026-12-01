/**
 * @file real-place-import.js
 * What the translator gives (osm-scene.js) and the altitudes (real-place-sources.js), turned into the
 * content of a Scene: Path and Zone objects, buildings and Elements to place, the relief and the credits.
 * PURE: ids come from `newId`; placing the buildings and Elements (2D frames, depth) is the screen's
 * (real-place-ui.js), which uses the application's own creation functions.
 */

import { TRACÉ_DEFAULTS } from './constants.js';
import { PROFONDEUR_RIVIERE, reliefDepuisAltitudes } from './terrain-relief.js';
import { LARGEUR_PAR_DEFAUT_M } from './terrain-plan.js';
import { railBedWidth } from './rails.js';
import { stepCountOf } from './stairs.js';
import { poidsLisible } from './store-texts.js';

/**
 * A Path object (road, dirt path, wall, river) from a translated path, as the terrain editor lays one.
 * `nameOf(kind)`: the application's default name of a Path (canvas-tools.js, nomDuTrace), when OSM has none.
 */
export function pathObject(p, { panelId, newId, nameOf = (k) => k }){
  const def = TRACÉ_DEFAULTS[p.kind] || {};
  const o = { id: newId(), type: 'tracé', tracéType: p.kind, name: p.name || nameOf(p.kind), panelId,
    color: def.color, width: def.width, world: { ...p.world, pts: p.world.pts.map(q => ({ x: q.x, z: q.z })) } };
  // The plan's stroke keeps its proportion to the 3D width, as the terrain editor's settings do.
  if (p.world.width && def.width && LARGEUR_PAR_DEFAUT_M[p.kind]) o.width = def.width * p.world.width / LARGEUR_PAR_DEFAUT_M[p.kind];
  if (def.wallHeight !== undefined) o.wallHeight = def.wallHeight;
  // A surveyed height (a BD TOPO hedge's, bdtopo-extras.js) before the kind's.
  if (p.wallHeight > 0 && def.wallHeight !== undefined) o.wallHeight = p.wallHeight;
  // A measured or chosen thickness (a hedge read on the LiDAR, a garden's, #495), metres.
  if (p.wallThickness > 0 && def.wallHeight !== undefined) o.wallThickness = p.wallThickness;
  if (p.kind === 'riviere') o.profondeur = PROFONDEUR_RIVIERE;
  if (p.marking === false) o.marquage = false;
  // A track's style (rails.js); its name says railway or tramway.
  if (p.kind === 'rails') {
    o.railStyle = p.railStyle;
    if (!p.name) o.name = nameOf(p.kind, p.railStyle);
    // Its bed's width (the style's), the plan's stroke in proportion.
    o.world.width = railBedWidth(p.railStyle);
    if (def.width) o.width = def.width * o.world.width / LARGEUR_PAR_DEFAUT_M.rails;
  }
  // A flight's number of steps, when its source gives it (stairs.js).
  if (p.kind === 'escalier' && stepCountOf(p.steps)) o.stepCount = stepCountOf(p.steps);
  if (typeof p.traceTexture === 'string') o.traceTexture = p.traceTexture;
  return o;
}

/** A Zone object (a painted mask) from a translated zone. */
export function zoneObject(z, { panelId, newId, nameOf = () => 'Terrain' }){
  const o = { id: newId(), type: 'tracé', tracéType: 'terrain', name: z.name || nameOf('terrain'), panelId, terrainType: z.terrainType, label: '',
    world: JSON.parse(JSON.stringify(z.world)) };
  // Its tint (the bare earth's soil, soils.js), as the terrain editor sets it.
  if (typeof z.terrainColor === 'string') o.terrainColor = z.terrainColor;
  // A basin's bed (osm-scene.js, BASIN_BED): the ground drawn under its water.
  if (typeof z.bed === 'string') o.bed = z.bed;
  // A vineyard's rows (#481b, vineyard.js).
  if (z.vines && Number.isFinite(z.vines.angle)) o.vines = { angle: z.vines.angle };
  // An orchard's rows and species (#481, orchard-3d.js).
  if (z.orchard && z.orchard.essence) o.orchard = { ...z.orchard };
  // A field's standing crop (#481c, crops-3d.js).
  if (z.crop && z.crop.kind) o.crop = { ...z.crop };
  return o;
}

/**
 * The content of a Scene from a real place. `translated`: translateOsm's result; `altitudes`: planRelief's
 * assembly (or null: a flat Ground); `reliefCredit`: the altitude provider's attribution; `nameOf`: the
 * default name of a Path or Zone (nomDuTrace). Zones come first
 * (drawn under the Paths). Returns { traces, buildings, elements, relief, bornee, credits, counts }.
 */
export function sceneContentOf(translated, { panelId, newId, nameOf, altitudes = null, reliefCredit = null }){
  const zones = translated.zones.map(z => zoneObject(z, { panelId, newId, nameOf }));
  const paths = translated.paths.map(p => pathObject(p, { panelId, newId, nameOf }));
  const r = altitudes ? reliefDepuisAltitudes(altitudes) : null;
  const credits = [translated.attribution];
  if (translated.surveyAttribution) credits.push(translated.surveyAttribution);
  if (translated.recordAttribution) credits.push(translated.recordAttribution);
  if (r && reliefCredit) credits.push(reliefCredit);
  return {
    traces: [...zones, ...paths],
    buildings: translated.buildings,
    elements: translated.elements,
    relief: r ? r.relief : null,
    ground: translated.ground || null,
    bornee: !!(r && r.bornee),
    credits,
    counts: { buildings: translated.buildings.length, paths: paths.length, zones: zones.length, elements: translated.elements.length },
  };
}

/**
 * THE IMPORT'S STEPS, in order, with their share of the progress bar (what they usually take: the map data
 * and the relief are network, the rest is computing).
 */
export const IMPORT_STEPS = Object.freeze(['map', 'country', 'buildings', 'facades', 'aerial', 'models', 'textures', 'relief', 'scene', 'construction', 'ground']);
// The last two are the Scene's building (scene-loading.js), shown in the same window: one bar, start to end.
// 'facades': the colours read on street photos; 'aerial': the aerial photo read (aerial-reading.js). Both at the
// « Realistic » level only, passed at the others; so is 'models', the stores' models in the built-in objects'
// place (realistic-models.js, #480c), and 'textures', the stores' textures in the bundled ones' (realistic-textures.js).
const STEP_WEIGHTS = Object.freeze({ map: 0.2, country: 0.04, buildings: 0.1, facades: 0.08, aerial: 0.05, models: 0.06, textures: 0.04, relief: 0.16, scene: 0.04, construction: 0.18, ground: 0.05 });

/** The progress (0 to 1) at `step`, that step itself `sub` done (0 to 1). An unknown step: 0. */
export function importProgress(step, sub = 0){
  const i = IMPORT_STEPS.indexOf(step);
  if (i < 0) return 0;
  let done = 0;
  for (let k = 0; k < i; k++) done += STEP_WEIGHTS[IMPORT_STEPS[k]];
  return Math.min(1, done + STEP_WEIGHTS[step] * Math.max(0, Math.min(1, sub)));
}

/**
 * The line under the steps while the map data comes: the server asked (Overpass, with mirrors), the time
 * spent on it, what has arrived. `p`: { server, servers, bytes } from the main process; `lang`: 'en' or 'fr'.
 */
export function downloadDetail(p, seconds, lang = 'fr'){
  const en = lang === 'en';
  if (!p || !(p.server > 0)) return '';
  const parts = [en ? `Server ${p.server} of ${p.servers}` : `Serveur ${p.server} sur ${p.servers}`, `${Math.max(0, Math.floor(seconds))} s`];
  parts.push(p.bytes > 0 ? `${poidsLisible(p.bytes, lang)} ${en ? 'received' : 'reçus'}` : (en ? 'waiting for the answer' : 'en attente de la réponse'));
  return parts.join(' · ');
}
