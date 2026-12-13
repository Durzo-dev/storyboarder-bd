/**
 * @file scene-corrections.js
 * CORRECTING A SCENE'S GROUND AND OBJECTS, for the AI connected over MCP (docs/en/mcp.md, set_ground, edit_objects and
 * add_object): the tint, the material and the height of Zones and Paths; the position, height, turn, species and model of
 * objects (trees, street furniture, models), their removal, and new objects. PURE: the Scene's objects in, the same
 * objects changed IN PLACE and a precise ACCOUNT out; no DOM, no application state.
 *
 * ONE DECISION, ONE SOURCE. The ground kinds are GROUND_TYPE_DEFS (the terrain window's list), a Path's materials are
 * what the store offers for its kind (texturesIntegrees, USAGE_DU_TRACE, valeurChoisie), a Zone's tint is
 * teinteDuSol3D's, the species are SPECIES', the built-in objects are the « Add » menu's (OBJECT_REAL_HEIGHT_M,
 * created by the application's own `newObject`), an object stands on the Ground through `placeOnGround`, a model is
 * the bank's (MODEL_BANK) or « My models ».
 *
 * NOTHING IS WRITTEN WHEN ANYTHING IS INVALID: the tools run a function on a COPY of what it may touch first (the
 * dry run), then on the live objects; every refusal is a SceneCorrectionError, a sentence the AI can act on, thrown
 * before the first write of its own run.
 *
 * THE FOOT STAYS. An object's foot is the bottom centre of its 2D box, on its world position (wxFloor, wzFloor):
 * resizing scales the box about that point, never about its centre (a tree brought from 8 to 4.5 m would hang in the air).
 */

import { estUnBatimentPlace } from './batiment-element.js';
import { GROUND_TYPE_DEFS, TRACÉ_DEFAULTS, OBJECT_REAL_HEIGHT_M, OBJECT_TYPE_LABELS, OBJECT_TYPE_LABELS_EN, WALL_TYPES, WALL_OPENING_MAGNET_TYPES, WALL_PX_PER_UNIT_3D, teinteDuSol3D } from './constants.js';
import { texturesIntegrees, valeurChoisie } from './textures-integrees.js';
import { USAGE_DU_TRACE, estTextureUtilisateur, textureDuTrace, usagesDeLaTexture } from './textures-utilisateur.js';
import { SPECIES, VARIANTS, speciesOfType } from './tree-species.js';
import { MODEL_BANK } from './model-bank-data.js';
import { BANK_PREFIX, bankLabel } from './model-bank.js';
import { createModelElement, MODEL_OBJ_TYPE } from './model-store.js';
import { placeOnGround } from './real-place-lay.js';
import { estUneLumiere3D } from './light-source-3d.js';
import { hauteurBase3D, bornesHauteur3D, repairElementBase3D } from './utils.js';
import { newId } from './state.js';

/** A request that cannot be done, in words the AI can act on. Nothing was written. */
export class SceneCorrectionError extends Error {}

const fail = (message) => { throw new SceneCorrectionError(message); };
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const copyOf = (v) => JSON.parse(JSON.stringify(v));
const plain = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What a call may ask (metres, degrees, counts). The Path height's bounds are the Path window's own (min 0.1, max 10). */
export const SCENE_LIMITS = Object.freeze({
  wallHeight: [0.1, 10], objectHeight: [0.05, 200], turn: [-720, 720],
  targets: 500, edits: 100, positions: 200,
  /** The side of the ground a Scene without a known place is taken to cover, metres. */
  fallbackSide: 2000,
});

/** The Path kinds that have a vertical volume: the Path window shows a height for these only. */
export const HEIGHT_KINDS = Object.freeze(['muret', 'cloture', 'haie', 'barriere']);
/** The Path kinds of the application (everything but the terrain Zone). */
export const PATH_KINDS = Object.freeze(Object.keys(TRACÉ_DEFAULTS).filter(k => k !== 'terrain'));

const EN_KIND = { route: 'road', chemin: 'path', trottoir: 'pavement', muret: 'low wall', cloture: 'fence', haie: 'hedge', barriere: 'barrier', riviere: 'river', rails: 'railway', escalier: 'steps' };
/** What a Path kind is called in a sentence to the AI: « cloture (fence) ». */
const kindWord = (k) => (EN_KIND[k] && EN_KIND[k] !== k ? `${k} (${EN_KIND[k]})` : k);

/** What an element of the Scene is, for the tools: 'building', 'panel', 'zone', 'path', 'object' or 'other'. */
export function kindOf(o){
  if (!o) return 'other';
  if (o.type === 'panel') return 'panel';
  if (estUnBatimentPlace(o)) return 'building';
  if (o.type === 'tracé') return o.tracéType === 'terrain' ? 'zone' : 'path';
  if (o.type === 'objet3d') return 'object';
  return 'other';
}
const isGroundPiece = (o) => { const k = kindOf(o); return k === 'zone' || k === 'path'; };

/** What an object IS, for a filter and a label: a model stands for its use (`usage`: a fountain), else its type. */
export const objectTypeOf = (o) => (o.objType === MODEL_OBJ_TYPE ? (o.usage || MODEL_OBJ_TYPE) : o.objType);

const ownerLabel = (o) => `"${o.id}"${o.name ? ` « ${o.name} »` : ''}`;
/** The sentence that sends the AI to the tool that edits what it named. */
function wrongTool(o, tool){
  const k = kindOf(o);
  if (k === 'building') return `${ownerLabel(o)} is a building: ${tool === 'objects' ? 'edit_objects does not edit buildings; use set_building (levels, finish, roof) and set_openings (windows, doors)' : 'set_ground does not edit buildings; use set_building and set_openings'}.`;
  if (k === 'panel') return `${ownerLabel(o)} is the Scene's Panel (its frame and camera), not an object nor a Zone or Path.`;
  if (k === 'zone' || k === 'path') return `${ownerLabel(o)} is a ${k === 'zone' ? 'Zone' : `Path (${o.tracéType})`}, not an object: use set_ground.`;
  if (k === 'object') return `${ownerLabel(o)} is an object: use edit_objects.`;
  return `${ownerLabel(o)} is a ${o.type}: neither tool edits it.`;
}

const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim());

// ── Ground materials: the application's own ─────────────────────────────────────────────────────

/** The ground kinds a Zone may take (GROUND_TYPE_DEFS: the terrain window's own): `[{ id, name, fr }]`, the user's textures apart. */
export function zoneMaterials(){
  return GROUND_TYPE_DEFS.filter(d => !d.importee).map(d => ({ id: d.id, name: d.labelEn || d.label, fr: d.label }));
}
const zoneMaterialList = () => zoneMaterials().map(m => `${m.id} (${m.name})`).join(', ');

/**
 * What a Path kind may wear: `[{ value, id, name }]`, `value` what to write in `traceTexture` (null: the kind's own texture),
 * `id` the word to give (the material word, `int:…`), `name` its English name. Empty when the Path window offers no
 * texture for the kind (a pavement, a river, rails, steps, a road barrier).
 */
export function pathMaterials(kind){
  const usage = USAGE_DU_TRACE[kind];
  if (!usage) return [];
  return texturesIntegrees().filter(t => t.integree && !t.uni && t.usages.includes(usage) && valeurChoisie(t, usage) !== undefined)
    .map(t => ({ value: valeurChoisie(t, usage), id: t.id.slice(t.id.lastIndexOf(':') + 1), name: t.nomEn, own: valeurChoisie(t, usage) === null }));
}
const pathMaterialList = (kind) => pathMaterials(kind).map(m => `${m.own ? 'original' : m.id} (${m.name}${m.own ? ', its own texture' : ''})`).join(', ');

const usesText = (id) => { const u = usagesDeLaTexture(id); return u && u.length ? u.join(', ') : 'none'; };

/**
 * The `terrainType` to write for `value` on a Zone: a ground kind (`herbe`, a name such as "Cobbles", `int:sol:paves`)
 * or a texture of « My textures » (`tex:…`) whose usages include "sol". Anything else, and a texture that does not
 * serve the ground, is refused with the sentence that says why and what is valid.
 */
export function resolveZoneMaterial(value){
  if (typeof value !== 'string' || !value.trim()) fail(`material must be a ground kind or a tex:… texture. Ground kinds: ${zoneMaterialList()}.`);
  const v = value.trim();
  if (estTextureUtilisateur(v)) {
    const def = GROUND_TYPE_DEFS.find(d => d.id === v);
    if (def) return def.id;
    const uses = usagesDeLaTexture(v);
    if (uses) fail(`The texture "${v}" does not serve the ground (its usages: ${usesText(v)}; a Zone takes a texture whose usages include "sol", and one meant for walls or interiors gives a flat colour). Ground kinds: ${zoneMaterialList()}, or a tex:… texture serving "sol".`);
    fail(`No texture "${v}" is available on this computer (« My textures » does not hold it). Ground kinds: ${zoneMaterialList()}.`);
  }
  const word = v.replace(/^int:sol:/, '').replace(/^sol:/, '');
  const found = zoneMaterials().find(m => plain(m.id) === plain(word) || plain(m.name) === plain(word) || plain(m.fr) === plain(word));
  if (found) return found.id;
  fail(`Unknown ground "${v}" for a Zone. Valid: ${zoneMaterialList()}; or a tex:… texture of « My textures » whose usages include "sol".`);
}

/**
 * What to write in `traceTexture` for `value` on a Path of `kind`: null (the kind's own texture: "original"), a bundled
 * id (`int:sol:paves`) or a `tex:…` texture whose usages serve the kind. Refused with the reason and the valid choices otherwise.
 */
export function resolvePathMaterial(kind, value){
  const usage = USAGE_DU_TRACE[kind];
  if (!usage) fail(`A ${kindWord(kind)} takes no texture (the Path window offers one for: ${Object.keys(USAGE_DU_TRACE).join(', ')} only). Change its colour instead.`);
  if (typeof value !== 'string' || !value.trim()) fail(`material must be a texture word, a tex:… texture or "original". For a ${kindWord(kind)}: ${pathMaterialList(kind)}.`);
  const v = value.trim();
  if (plain(v) === 'original' || plain(v) === 'none') return null;
  if (estTextureUtilisateur(v)) {
    const t = textureDuTrace(kind, v);
    if (t && t.id === v) return v;
    const uses = usagesDeLaTexture(v);
    if (uses) fail(`The texture "${v}" does not serve a ${kindWord(kind)} (its usages: ${usesText(v)}; the application offers a texture only where its usages say, and it must include "${usage}"). For a ${kindWord(kind)}: ${pathMaterialList(kind)}, or a tex:… texture serving "${usage}".`);
    fail(`No texture "${v}" is available on this computer (« My textures » does not hold it). For a ${kindWord(kind)}: ${pathMaterialList(kind)}.`);
  }
  const word = v.replace(/^int:/, '').replace(/^sol:|^facade:|^trace:/, '');
  const found = pathMaterials(kind).find(m => plain(m.id) === plain(word) || plain(m.name) === plain(word));
  if (found) return found.value;
  fail(`Unknown material "${v}" for a ${kindWord(kind)}. Valid: ${pathMaterialList(kind)}; or a tex:… texture whose usages include "${usage}".`);
}

// ── Choosing Zones and Paths ────────────────────────────────────────────────────────────────────

/** The kinds a filter's `kind` takes: "zone" or a Path kind. */
export const GROUND_FILTER_KINDS = Object.freeze(['zone', ...PATH_KINDS]);

/**
 * The Zones and Paths a request names: `ids`, or `where` { name?, kind? } (name: the name read_scene gives, case and
 * accents ignored; kind: "zone" or a Path kind). Exactly one of the two. Returns them in the Scene's order.
 */
export function selectGround(objects, { ids, where } = {}){
  if (ids !== undefined && where !== undefined) fail('Name the Zones and Paths by `ids` or by `where`, not both.');
  if (ids === undefined && where === undefined) fail('Name what to change: `ids` (from read_scene: zone_list and path_list) or `where` { name?, kind? }.');
  let picked;
  if (ids !== undefined) {
    if (!Array.isArray(ids) || !ids.length) fail('ids: a list of Zone and Path ids (read_scene: zone_list, path_list).');
    if (ids.length > SCENE_LIMITS.targets) fail(`ids: at most ${SCENE_LIMITS.targets} at a time (${ids.length} given).`);
    picked = [];
    for (const id of ids) {
      const o = objects.find(x => x.id === id);
      if (!o) fail(`No Zone or Path has the id "${id}". Call read_scene: zone_list and path_list give the ids.`);
      if (!isGroundPiece(o)) fail(wrongTool(o, 'ground'));
      if (!picked.includes(o)) picked.push(o);
    }
    return picked;
  }
  if (!where || typeof where !== 'object' || (where.name === undefined && where.kind === undefined)) fail('where: give a `name` and/or a `kind` (a filter that names nothing would match everything).');
  if (where.kind !== undefined && !GROUND_FILTER_KINDS.includes(where.kind)) fail(`where.kind "${where.kind}" is unknown. Valid: ${GROUND_FILTER_KINDS.join(', ')}.`);
  if (where.name !== undefined && (typeof where.name !== 'string' || !where.name.trim())) fail('where.name: the name read_scene reports, a non-empty text.');
  picked = objects.filter(o => isGroundPiece(o)
    && (where.name === undefined || (o.name && plain(o.name) === plain(where.name)))
    && (where.kind === undefined || (where.kind === 'zone' ? kindOf(o) === 'zone' : o.tracéType === where.kind)));
  if (!picked.length) fail(`No Zone or Path matches ${JSON.stringify(where)}. read_scene lists the names (zone_list, path_list); a name is matched whole, ignoring case and accents.`);
  if (picked.length > SCENE_LIMITS.targets) fail(`${picked.length} Zones and Paths match ${JSON.stringify(where)}: at most ${SCENE_LIMITS.targets} at a time. Narrow the filter.`);
  return picked;
}

const idsText = (list, max = 8) => (list.length <= max ? list.join(', ') : `${list.slice(0, max).join(', ')} … (${list.length})`);

// ── set_ground ──────────────────────────────────────────────────────────────────────────────────

/** The natural colour of a Zone's material is the one the terrain window shows by default (its swatch); of a Path, the kind's default. */
const NATURAL = 'natural';

/**
 * Changes Zones and Paths. `request`: { ids | where, material?, colour?, height_m? }. Mutates the objects of `objects` in
 * place; returns the account { selected, zones, paths, changed_ids, material?, colour?, height_m?, notes[] }.
 * Everything is checked before the first write.
 */
export function correctGround(objects, request){
  const { material, colour, height_m } = request;
  if (material === undefined && colour === undefined && height_m === undefined) fail('Say what to change: material, colour and/or height_m.');
  const targets = selectGround(objects, request);
  const zones = targets.filter(o => kindOf(o) === 'zone'), paths = targets.filter(o => kindOf(o) === 'path');

  // Height: Paths with a vertical volume only.
  if (height_m !== undefined) {
    if (typeof height_m !== 'number' || !Number.isFinite(height_m)) fail('height_m must be a number of metres.');
    const [lo, hi] = SCENE_LIMITS.wallHeight;
    if (height_m < lo || height_m > hi) fail(`height_m must be between ${lo} and ${hi} m (the Path window's own bounds): it is ${height_m}.`);
    const no = targets.filter(o => kindOf(o) === 'zone' || !HEIGHT_KINDS.includes(o.tracéType));
    if (no.length) {
      const what = [...new Set(no.map(o => (kindOf(o) === 'zone' ? 'Zone' : kindWord(o.tracéType))))].join(', ');
      fail(`height_m applies to ${HEIGHT_KINDS.map(kindWord).join(', ')} only; ${no.length === 1 ? 'one thing named is' : `${no.length} things named are`} not one (${what}: ${idsText(no.map(o => o.id))}). Name only walls, fences, hedges or barriers, or leave height_m out.`);
    }
  }
  // Colour.
  let tint = null;
  if (colour !== undefined) {
    if (colour === NATURAL) tint = NATURAL;
    else if (hex(colour)) tint = colour.trim().toLowerCase();
    else fail(`colour must be written #rrggbb (six hexadecimal digits), for example "#26282b", or "natural" for the material's own colour: it is ${JSON.stringify(colour)}.`);
  }
  // Material: resolved once for the Zones, once per kind for the Paths.
  let zoneType = null; const pathValue = new Map();
  if (material !== undefined) {
    if (zones.length) zoneType = resolveZoneMaterial(material);
    for (const kind of new Set(paths.map(o => o.tracéType))) pathValue.set(kind, resolvePathMaterial(kind, material));
  }
  // A tint on water: the terrain window shows no colour for it.
  if (tint !== null) {
    const water = zones.filter(o => (zoneType || o.terrainType) === 'eau');
    if (water.length) fail(`Water takes no tint (it has its own rendering): ${idsText(water.map(o => o.id))}. Leave the colour out for them, or name only the other Zones.`);
  }

  // Everything is valid: write.
  const account = { selected: targets.length, zones: { changed: 0, unchanged: 0 }, paths: { changed: 0, unchanged: 0, by_kind: {} }, changed_ids: [], notes: [] };
  let tintCleared = 0, tintEqualsNatural = 0, tintKept = 0;
  for (const o of targets) {
    const before = JSON.stringify(o);
    if (kindOf(o) === 'zone') {
      const type = zoneType || o.terrainType || 'herbe';
      const typeChanged = zoneType !== null && zoneType !== o.terrainType;
      if (typeChanged) {
        o.terrainType = zoneType;
        // The terrain window's own rule: another texture starts from its natural colour.
        if (tint === null && o.terrainColor !== undefined) { delete o.terrainColor; tintCleared++; }
      }
      if (tint !== null) {
        const def = GROUND_TYPE_DEFS.find(d => d.id === type) || GROUND_TYPE_DEFS[0];
        const t = tint === NATURAL ? null : teinteDuSol3D(def, tint);
        if (t) o.terrainColor = t; else { delete o.terrainColor; if (tint !== NATURAL) tintEqualsNatural++; }
      }
    } else {
      if (pathValue.has(o.tracéType) && material !== undefined) {
        const v = pathValue.get(o.tracéType);
        if (v === null) delete o.traceTexture; else o.traceTexture = v;
        if (tint === null && o.color && o.color.toLowerCase() !== (TRACÉ_DEFAULTS[o.tracéType] || {}).color.toLowerCase()) tintKept++;
      }
      if (tint !== null) o.color = tint === NATURAL ? TRACÉ_DEFAULTS[o.tracéType].color : tint;
      if (height_m !== undefined) o.wallHeight = round(height_m, 3);
    }
    if (JSON.stringify(o) !== before) {
      account.changed_ids.push(o.id);
      if (kindOf(o) === 'zone') account.zones.changed++;
      else { account.paths.changed++; account.paths.by_kind[o.tracéType] = (account.paths.by_kind[o.tracéType] || 0) + 1; }
    } else if (kindOf(o) === 'zone') account.zones.unchanged++; else account.paths.unchanged++;
  }
  if (material !== undefined) account.material = zones.length ? zoneType : (pathValue.get(paths[0].tracéType) || 'original');
  if (tint !== null) account.colour = tint;
  if (height_m !== undefined) account.height_m = round(height_m, 3);
  if (tintCleared) account.notes.push(`${plural(tintCleared, 'Zone')} had a tint: cleared, as the terrain window does when the texture changes (a new texture starts from its natural colour). Give colour too to tint the new one.`);
  if (tintEqualsNatural) account.notes.push(`${plural(tintEqualsNatural, 'Zone')} asked for the material's own colour: no tint is stored.`);
  if (tintKept) account.notes.push(`${plural(tintKept, 'Path')} keep the colour they had, which tints the new texture (a Path's colour stays when its texture changes): give colour "natural" for the texture as it is, or another colour.`);
  return account;
}

// ── Objects ─────────────────────────────────────────────────────────────────────────────────────

/** The built-in objects the « Add » menu offers, `[{ type, name, fr, height_m }]`: no wall, no opening, no light, no model nor building. */
export function builtInObjectTypes(){
  return Object.keys(OBJECT_REAL_HEIGHT_M)
    .filter(t => OBJECT_TYPE_LABELS[t] && !WALL_TYPES.includes(t) && !WALL_OPENING_MAGNET_TYPES.includes(t) && t !== MODEL_OBJ_TYPE && t !== 'batiment' && t !== 'lumiere')
    .map(t => ({ type: t, name: OBJECT_TYPE_LABELS_EN[t] || OBJECT_TYPE_LABELS[t], fr: OBJECT_TYPE_LABELS[t], height_m: OBJECT_REAL_HEIGHT_M[t] }));
}
const typeList = () => builtInObjectTypes().map(t => `${t.type} (${t.name})`).join(', ');

/** The species of the application (`Platane`…) of an object type, or all of them: `[{ key, name, fr, type, height_m }]`. */
export function treeSpecies(objType = null){
  return Object.keys(SPECIES).filter(k => !objType || SPECIES[k].type === objType)
    .map(k => ({ key: k, name: SPECIES[k].label.en, fr: SPECIES[k].label.fr, type: SPECIES[k].type, height_m: SPECIES[k].height }));
}
const speciesList = (objType) => treeSpecies(objType).map(s => `${s.key} (${s.name})`).join(', ');

/** The species a word names (its key, or its English or French name), among those of `objType` if given, else all. */
export function resolveSpecies(value, objType = null){
  if (typeof value !== 'string' || !value.trim()) fail(`species must be a species key. ${objType ? `For a ${objType}: ${speciesList(objType)}` : `Species: ${speciesList(null)}`}.`);
  const all = treeSpecies(null);
  const found = all.find(s => plain(s.key) === plain(value) || plain(s.name) === plain(value) || plain(s.fr) === plain(value));
  if (!found) fail(`Unknown species "${value}". ${objType ? `For a ${objType}: ${speciesList(objType)}` : `Species: ${speciesList(null)}`}.`);
  if (objType && found.type !== objType) fail(`The species "${found.key}" is a ${found.type}, and this object is a ${objType}: a species is chosen among its type's (${speciesList(objType) || 'none: this type has no species'}). To get a ${found.type}, add one with add_object.`);
  return found;
}

/** The models the bank ships: `[{ file, name, fr, type }]`, `file` as an object cites it (`bank--banc-1.glb`). */
export function bankModels(){
  return MODEL_BANK.map(m => ({ file: BANK_PREFIX + m.file, name: bankLabel(m, 'en'), fr: bankLabel(m, 'fr'), type: m.objType, ratio: m.ratio, entry: m }));
}
const modelList = (type, owned) => {
  const bank = bankModels().filter(m => !type || m.type === type).map(m => `${m.file} (${m.name})`);
  const mine = (owned || []).map(f => `${f}`);
  return `${bank.length ? `bundled: ${bank.join(', ')}` : 'no bundled model for it'}${mine.length ? `; yours (« My models »): ${mine.join(', ')}` : '; none of yours (« My models » is empty)'}`;
};

/** The model a word names: a bundled one (`bank--banc-1.glb`, `banc-1.glb`, or its name) or one of `owned`: `{ file, bank? }`. */
export function resolveModel(value, owned = [], type = null){
  if (typeof value !== 'string' || !value.trim()) fail(`model must be a model file. Models: ${modelList(type, owned)}.`);
  const v = value.trim();
  const mine = owned.find(f => f === v);
  if (mine) return { file: mine, bank: null };
  const bank = bankModels().find(m => m.file === v || m.file === BANK_PREFIX + v || plain(m.name) === plain(v) || plain(m.fr) === plain(v));
  if (bank) return { file: bank.file, bank };
  fail(`No model "${v}": it is neither bundled nor in « My models ». Models: ${modelList(type, owned)}.`);
}

// ── Geometry: the foot stays ────────────────────────────────────────────────────────────────────

/** Half the side of the ground a Scene covers, metres: its place's (`panel.lieu.size_m`), else a generous default. */
export function zoneHalf(panel){
  const side = panel && panel.lieu && Number(panel.lieu.size_m) > 0 ? Number(panel.lieu.size_m) : SCENE_LIMITS.fallbackSide;
  return side / 2;
}
/** Is (x, z) on the Scene's ground (zoneHalf)? */
export const inZone = (panel, x, z) => Math.abs(x) <= zoneHalf(panel) + 1e-9 && Math.abs(z) <= zoneHalf(panel) + 1e-9;
/** The Scene's zone in words, for a refusal. */
export const zoneText = (panel) => (panel && panel.lieu && Number(panel.lieu.size_m) > 0 ? `the Scene's zone, ${Number(panel.lieu.size_m)} m a side: x and z from ${-zoneHalf(panel)} to ${zoneHalf(panel)}` : `x and z within ±${zoneHalf(panel)} m of the centre`);

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
function checkAt(panel, x, z, name){
  if (!finite(x) || !finite(z)) fail(`${name}: x and z must be numbers (metres from the Scene's centre, x east, z south).`);
  if (!inZone(panel, x, z)) fail(`${name} (${x}, ${z}) is outside ${zoneText(panel)}. Place it inside.`);
}
function checkHeight(m, name){
  const [lo, hi] = SCENE_LIMITS.objectHeight;
  if (!finite(m) || m < lo || m > hi) fail(`${name} must be between ${lo} and ${hi} m: it is ${JSON.stringify(m)}.`);
}
function checkTurn(deg, name){
  const [lo, hi] = SCENE_LIMITS.turn;
  if (!finite(deg) || deg < lo || deg > hi) fail(`${name} must be a number of degrees between ${lo} and ${hi}: it is ${JSON.stringify(deg)}.`);
}

/** The object's height, metres. */
const heightOf = (o) => (o.realHeightFloor > 0 ? o.realHeightFloor : o.h / WALL_PX_PER_UNIT_3D);

/**
 * Brings the object to `m` metres, its foot where it stands: the 2D box scales about its bottom centre (proportions
 * kept), `realHeightFloor` (the renderer's) follows, the world position is untouched. The size slider's base is left
 * alone while the height stays within the editor's 10 to 400 % of it; beyond, the base becomes the new size.
 */
export function resizeKeepingFoot(o, m){
  const h0 = o.h, w0 = o.w, k = m / heightOf(o);
  if (!o.baseW || !o.baseH) { o.baseW = o.w; o.baseH = o.h; }
  repairElementBase3D(o);
  const bounds = bornesHauteur3D(hauteurBase3D(o));
  o.w = w0 * k; o.h = h0 * k;
  o.x += (w0 - o.w) / 2;
  o.y += h0 - o.h;
  o.realHeightFloor = round(m, 4);
  if (!bounds || m < bounds.min - 1e-9 || m > bounds.max + 1e-9) { o.baseW = o.w; o.baseH = o.h; }
  return k;
}

/** Puts the object at (x, z) metres: on the Ground when it is magnetised (the import's `placeOnGround`), else sideways only. */
function moveTo(o, panel, x, z){
  const magnet = o.magnetGround !== false && o.type === 'objet3d' && !estUneLumiere3D(o);
  if (magnet) { placeOnGround(o, panel, x, z); return; }
  const y = o.y;
  placeOnGround(o, panel, x, z);
  o.y = y;
}

const turnOf = (deg) => { const r = ((deg % 360) + 360) % 360; return r * Math.PI / 180; };

// ── Choosing objects ────────────────────────────────────────────────────────────────────────────

const distanceToBox = (b, x, z) => Math.hypot(Math.max(b.min_x - x, 0, x - b.max_x), Math.max(b.min_z - z, 0, z - b.max_z));

/** The objects an edit names: `ids` or `where` { type?, species?, model?, name?, near?, box? } (exactly one of the two). */
export function selectObjects(objects, edit, index){
  const at = `edits[${index}]`;
  const { ids, where } = edit;
  if (ids !== undefined && where !== undefined) fail(`${at}: name the objects by \`ids\` or by \`where\`, not both.`);
  if (ids === undefined && where === undefined) fail(`${at}: name the objects: \`ids\` (read_scene: object_list) or \`where\` { type?, species?, model?, name?, near?, box? }.`);
  if (ids !== undefined) {
    if (!Array.isArray(ids) || !ids.length) fail(`${at}.ids: a list of object ids (read_scene: object_list).`);
    const picked = [];
    for (const id of ids) {
      const o = objects.find(x => x.id === id);
      if (!o) fail(`${at}: no object has the id "${id}". Call read_scene: object_list gives the ids.`);
      if (kindOf(o) !== 'object') fail(`${at}: ${wrongTool(o, 'objects')}`);
      if (!picked.includes(o)) picked.push(o);
    }
    return picked;
  }
  const keys = where && typeof where === 'object' ? ['type', 'species', 'model', 'name', 'near', 'box'].filter(k => where[k] !== undefined) : [];
  if (!keys.length) fail(`${at}.where: give at least one of type, species, model, name, near, box (a filter that names nothing would match everything).`);
  const unknown = Object.keys(where).filter(k => !['type', 'species', 'model', 'name', 'near', 'box'].includes(k));
  if (unknown.length) fail(`${at}.where: ${unknown.join(', ')} ${unknown.length === 1 ? 'is' : 'are'} not a filter. Valid: type, species, model, name, near, box.`);
  if (where.near !== undefined && !(where.near && finite(where.near.x) && finite(where.near.z) && finite(where.near.radius_m) && where.near.radius_m >= 0)) fail(`${at}.where.near: { x, z, radius_m } in metres.`);
  if (where.box !== undefined && !(where.box && ['min_x', 'max_x', 'min_z', 'max_z'].every(k => finite(where.box[k])) && where.box.min_x <= where.box.max_x && where.box.min_z <= where.box.max_z)) fail(`${at}.where.box: { min_x, max_x, min_z, max_z } in metres, min not above max.`);
  const species = where.species === undefined ? null : resolveSpecies(where.species).key;
  const picked = objects.filter(o => kindOf(o) === 'object'
    && (where.type === undefined || objectTypeOf(o) === where.type || o.objType === where.type)
    && (species === null || o.essence === species)
    && (where.model === undefined || (o.modelFile && (o.modelFile === where.model || o.modelFile === BANK_PREFIX + where.model)))
    && (where.name === undefined || (o.name && plain(o.name) === plain(where.name)))
    && (where.near === undefined || Math.hypot((o.wxFloor || 0) - where.near.x, (o.wzFloor || 0) - where.near.z) <= where.near.radius_m + 1e-9)
    && (where.box === undefined || distanceToBox(where.box, o.wxFloor || 0, o.wzFloor || 0) === 0));
  if (!picked.length) fail(`${at}: no object matches ${JSON.stringify(where)}. read_scene lists the objects (type, species, model, name, x, z).`);
  return picked;
}

// ── edit_objects ────────────────────────────────────────────────────────────────────────────────

const ACTIONS = ['move_to', 'height_m', 'rotation_deg', 'species', 'model', 'remove'];

/**
 * Edits objects. `request`: { edits: [{ ids | where, move_to?, height_m?, rotation_deg?, species?, model?, remove? }] }.
 * `ctx`: { panel, owned (model files of « My models ») }. Mutates `objects` in place (a removed object is spliced out);
 * returns the account { edits[], totals, objects[] }. Everything is checked against the Scene as the earlier edits leave it.
 */
export function correctObjects(objects, ctx, request){
  const { edits } = request;
  if (!Array.isArray(edits) || !edits.length) fail('edits: a list of edits, each naming objects (ids or where) and what to do with them.');
  if (edits.length > SCENE_LIMITS.edits) fail(`edits: at most ${SCENE_LIMITS.edits} edits in one call (${edits.length} given).`);
  const account = { edits: [], totals: { moved: 0, resized: 0, turned: 0, species: 0, model: 0, removed: 0 }, objects: [] };
  const touched = new Set();
  const note = (o, patch) => {
    let e = account.objects.find(x => x.id === o.id);
    if (!e) { e = { id: o.id, name: o.name || '', type: objectTypeOf(o) }; account.objects.push(e); }
    Object.assign(e, patch);
  };
  edits.forEach((edit, i) => {
    const at = `edits[${i}]`;
    if (!edit || typeof edit !== 'object') fail(`${at}: an edit is an object { ids | where, … }.`);
    const unknown = Object.keys(edit).filter(k => !['ids', 'where', ...ACTIONS].includes(k));
    if (unknown.length) fail(`${at}: ${unknown.join(', ')} ${unknown.length === 1 ? 'is' : 'are'} not known. An edit has ids | where, and move_to, height_m, rotation_deg, species, model or remove.`);
    const acts = ACTIONS.filter(k => edit[k] !== undefined && edit[k] !== false);
    if (!acts.length) fail(`${at}: say what to do: ${ACTIONS.join(', ')}.`);
    if (acts.includes('remove') && acts.length > 1) fail(`${at}: remove stands alone (an object removed cannot also be changed).`);
    if (edit.remove !== undefined && edit.remove !== true && edit.remove !== false) fail(`${at}.remove: true or false.`);
    const picked = selectObjects(objects, edit, i);
    for (const o of picked) if (touched.has(`gone:${o.id}`)) fail(`${at}: "${o.id}" was removed by an earlier edit of this call.`);
    if (picked.length + touched.size > SCENE_LIMITS.targets) fail(`${at}: too many objects in one call (at most ${SCENE_LIMITS.targets}).`);
    if (edit.move_to !== undefined) {
      if (picked.length !== 1) fail(`${at}: move_to moves ONE object (it names ${picked.length}): put each in its own edit, or add copies with add_object.`);
      checkAt(ctx.panel, edit.move_to && edit.move_to.x, edit.move_to && edit.move_to.z, `${at}.move_to`);
    }
    if (edit.height_m !== undefined) {
      checkHeight(edit.height_m, `${at}.height_m`);
      const lights = picked.filter(estUneLumiere3D);
      if (lights.length) fail(`${at}: a light has no height to set (its size is its radius): ${idsText(lights.map(o => o.id))}.`);
      const bad = picked.filter(o => !(heightOf(o) > 0) || !(o.h > 0));
      if (bad.length) fail(`${at}: ${idsText(bad.map(o => o.id))} has no usable size to scale.`);
    }
    if (edit.rotation_deg !== undefined) checkTurn(edit.rotation_deg, `${at}.rotation_deg`);
    let species = null, model = null;
    if (edit.species !== undefined) {
      const types = new Set(picked.map(o => o.objType));
      if (types.size !== 1) fail(`${at}: species is set on objects of ONE type (these are ${[...types].join(', ')}): split the edit by type.`);
      const type = [...types][0];
      if (type === MODEL_OBJ_TYPE || !speciesOfType(type).length) fail(`${at}: a ${type === MODEL_OBJ_TYPE ? 'model' : type} has no species (${idsText(picked.map(o => o.id))}). Species exist for: ${[...new Set(treeSpecies(null).map(s => s.type))].join(', ')}.`);
      species = resolveSpecies(edit.species, type);
    }
    if (edit.model !== undefined) {
      const notModels = picked.filter(o => o.objType !== MODEL_OBJ_TYPE);
      if (notModels.length) fail(`${at}: model changes the model of a MODEL object; ${idsText(notModels.map(o => o.id))} ${notModels.length === 1 ? 'is' : 'are'} built-in (${[...new Set(notModels.map(o => o.objType))].join(', ')}). Remove ${notModels.length === 1 ? 'it' : 'them'} and add a model with add_object.`);
      const uses = new Set(picked.map(o => o.usage || null));
      model = resolveModel(edit.model, ctx.owned || [], uses.size === 1 ? [...uses][0] : null);
    }

    const result = { index: i, matched: picked.length, ids: picked.map(o => o.id), actions: acts };
    for (const o of picked) {
      if (edit.remove === true) {
        objects.splice(objects.indexOf(o), 1);
        touched.add(`gone:${o.id}`); touched.add(o.id);
        account.totals.removed++;
        note(o, { removed: true, x: round(o.wxFloor || 0, 1), z: round(o.wzFloor || 0, 1) });
        continue;
      }
      touched.add(o.id);
      const wx = o.wxFloor, wz = o.wzFloor;
      if (edit.move_to !== undefined) {
        const from = { x: round(o.wxFloor || 0), z: round(o.wzFloor || 0) };
        moveTo(o, ctx.panel, edit.move_to.x, edit.move_to.z);
        account.totals.moved++;
        note(o, { moved: { from, to: { x: edit.move_to.x, z: edit.move_to.z } } });
      }
      if (edit.height_m !== undefined) {
        const was = heightOf(o);
        resizeKeepingFoot(o, edit.height_m);
        account.totals.resized++;
        note(o, { height_m: { from: round(was), to: round(edit.height_m) }, foot: { x: round(o.wxFloor || 0), z: round(o.wzFloor || 0) } });
        if (edit.move_to === undefined && (o.wxFloor !== wx || o.wzFloor !== wz)) fail(`${at}: internal error, the foot of "${o.id}" moved.`);
      }
      if (edit.rotation_deg !== undefined) {
        const was = o.rotY ? round(o.rotY * 180 / Math.PI, 0) : 0;
        o.rotY = turnOf(edit.rotation_deg);
        account.totals.turned++;
        note(o, { rotation_deg: { from: was, to: round(o.rotY * 180 / Math.PI, 0) } });
      }
      if (species) {
        const was = o.essence || null;
        o.essence = species.key;
        if (!(o.variante >= 1)) o.variante = 1;
        account.totals.species++;
        note(o, { species: { from: was, to: species.key } });
      }
      if (model) {
        const was = o.modelFile;
        const oldBank = bankModels().find(m => m.file === was);
        o.modelFile = model.file;
        if (model.bank) o.usage = o.usage || model.bank.type;
        // The name follows when it was the previous bundled model's own.
        if (oldBank && model.bank && (o.name === oldBank.name || o.name === oldBank.fr)) o.name = model.bank.name;
        // The 2D box follows the new model's silhouette (the bank knows its width over its height): about the foot.
        if (model.bank && model.bank.ratio > 0 && o.h > 0) {
          const w0 = o.w;
          o.w = o.h * model.bank.ratio; o.baseW = o.baseH * model.bank.ratio;
          o.x += (w0 - o.w) / 2;
        }
        account.totals.model++;
        note(o, { model: { from: was, to: model.file } });
      }
    }
    account.edits.push(result);
  });
  return account;
}

// ── add_object ──────────────────────────────────────────────────────────────────────────────────

const hash = (i, salt) => { let h = Math.imul(i + 1, 2246822519) ^ salt; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 12)) >>> 0); };

/** A name no object of the Scene bears yet: "Bench", "Bench 2"… */
function uniqueName(objects, base){
  const names = new Set(objects.map(o => o.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/**
 * Adds objects. `request`: { type | species | model | copy_of, at: [{ x, z, height_m?, rotation_deg? }], height_m?, rotation_deg?, name? }.
 * `ctx`: { panel, scene: { w, h }, newObject(panel, page, objType), owned, lang }. Pushes onto `objects`; returns { added: [{ id, x, z, height_m }], what, source? }.
 */
export function addObjects(objects, ctx, request){
  const { type, species, model, copy_of, at, height_m, rotation_deg, name } = request;
  const given = [['type', type], ['species', species], ['model', model], ['copy_of', copy_of]].filter(([, v]) => v !== undefined);
  if (given.length !== 1) fail(`Say WHAT to add with exactly one of type (a built-in object), species (a tree), model (a model file) or copy_of (an object's id)${given.length ? `: ${given.map(g => g[0]).join(', ')} were given` : ''}.`);
  if (!Array.isArray(at) || !at.length) fail('at: a list of positions { x, z, height_m?, rotation_deg? } (metres from the Scene\'s centre, x east, z south).');
  if (at.length > SCENE_LIMITS.positions) fail(`at: at most ${SCENE_LIMITS.positions} positions in one call (${at.length} given).`);
  at.forEach((p, i) => { if (!p || typeof p !== 'object') fail(`at[${i}]: { x, z, … }.`); checkAt(ctx.panel, p.x, p.z, `at[${i}]`); });
  if (height_m !== undefined) checkHeight(height_m, 'height_m');
  if (rotation_deg !== undefined) checkTurn(rotation_deg, 'rotation_deg');
  at.forEach((p, i) => { if (p.height_m !== undefined) checkHeight(p.height_m, `at[${i}].height_m`); if (p.rotation_deg !== undefined) checkTurn(p.rotation_deg, `at[${i}].rotation_deg`); });
  if (name !== undefined && (typeof name !== 'string' || !name.trim())) fail('name: a non-empty text.');

  const view = { w: ctx.scene.w, h: ctx.scene.h, objects };
  let make, defaultHeight, what, sourceId = null;
  if (type !== undefined) {
    const t = builtInObjectTypes().find(x => x.type === type);
    if (!t) fail(`Unknown object type "${type}". Built-in objects: ${typeList()}.`);
    make = () => ctx.newObject(ctx.panel, view, t.type);
    defaultHeight = t.height_m; what = t.type;
  } else if (species !== undefined) {
    const sp = resolveSpecies(species);
    make = (i) => { const o = ctx.newObject(ctx.panel, view, sp.type); o.essence = sp.key; o.variante = 1 + (hash(i, 0x7f4a) % VARIANTS); return o; };
    defaultHeight = sp.height_m; what = sp.type;
  } else if (model !== undefined) {
    const m = resolveModel(model, ctx.owned || []);
    const use = m.bank ? m.bank.type : null;
    defaultHeight = (use && OBJECT_REAL_HEIGHT_M[use]) || OBJECT_REAL_HEIGHT_M[MODEL_OBJ_TYPE];
    make = () => {
      const o = createModelElement({ panel: ctx.panel, page: view, modelFile: m.file, name: m.bank ? m.bank.name : m.file.replace(/\.glb$/i, ''), realHeightM: defaultHeight, ratioLargeur: m.bank ? m.bank.ratio : undefined });
      if (use) o.usage = use;
      return o;
    };
    what = use || MODEL_OBJ_TYPE;
  } else {
    const src = objects.find(o => o.id === copy_of);
    if (!src) fail(`copy_of: no object has the id "${copy_of}". Call read_scene: object_list gives the ids.`);
    if (kindOf(src) !== 'object') fail(`copy_of: ${wrongTool(src, 'objects')}`);
    sourceId = src.id;
    make = () => ({ ...copyOf(src), id: newId() });
    defaultHeight = null; what = objectTypeOf(src);
  }

  const account = { added: [], what, ...(sourceId ? { source: sourceId } : {}) };
  at.forEach((p, i) => {
    const o = make(i);
    if (!o) fail('The application could not create that object.');
    if (name !== undefined) o.name = name.trim();
    o.name = uniqueName(objects, o.name || what);
    // A copy leaves its source's group: it is not one of its terrace.
    if (sourceId) { delete o.groupId; delete o.groupLabel; }
    placeOnGround(o, ctx.panel, p.x, p.z);
    // The height: the position's, else the call's, else a species' usual one; otherwise the object's own.
    const wanted = p.height_m !== undefined ? p.height_m : height_m !== undefined ? height_m : (species !== undefined ? defaultHeight : null);
    if (wanted !== null && wanted !== undefined && Math.abs(wanted - heightOf(o)) > 1e-9) resizeKeepingFoot(o, wanted);
    const turn = p.rotation_deg !== undefined ? p.rotation_deg : rotation_deg;
    if (turn !== undefined) o.rotY = turnOf(turn);
    objects.push(o);
    account.added.push({ id: o.id, name: o.name, x: p.x, z: p.z, height_m: round(heightOf(o)), ...(turn !== undefined ? { rotation_deg: round(turn, 0) } : {}) });
  });
  return account;
}

/** Where the new objects of an `at` list stand: `{ minX, maxX, minZ, maxZ }`, a margin around, for the journal's images. */
export function areaOfPositions(at, margin = 4){
  const xs = at.map(p => p.x), zs = at.map(p => p.z);
  return { minX: Math.min(...xs) - margin, maxX: Math.max(...xs) + margin, minZ: Math.min(...zs) - margin, maxZ: Math.max(...zs) + margin };
}
