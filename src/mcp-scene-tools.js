/**
 * @file mcp-scene-tools.js
 * THE TOOLS THAT CORRECT A SCENE'S GROUND AND OBJECTS, for the AI connected over MCP (docs/en/mcp.md): `set_ground` (the
 * material, tint and height of Zones and Paths), `edit_objects` (move, resize, turn, species, model, remove) and
 * `add_object` (a built-in object, a tree, a model, or copies of an object). The decisions are in scene-corrections.js
 * (the editor's own functions); this file finds the Scene, words the journal's label in both languages, goes through
 * `deps.change` (ONE undo step and ONE journaled change per call, ai-changes.js) and says what happened. Aggregated by
 * mcp-tools.js (`makeTools`).
 */

import { ToolError, toolText } from './mcp-protocol.js';
import { OBJECT_TYPE_LABELS, OBJECT_TYPE_LABELS_EN, GROUND_TYPE_DEFS } from './constants.js';
import { texturesIntegrees } from './textures-integrees.js';
import { textureDuTrace } from './textures-utilisateur.js';
import { MODEL_OBJ_TYPE } from './model-store.js';
import { num } from './mcp-building-tools.js';
import { newBuiltInObject } from './new-object.js';
import { colourName } from './colour-name.js';
import { BANK_PREFIX } from './model-bank.js';
import {
  SceneCorrectionError, SCENE_LIMITS, GROUND_FILTER_KINDS, HEIGHT_KINDS, kindOf, correctGround, correctObjects, addObjects,
  builtInObjectTypes, treeSpecies, bankModels, pathMaterials, areaOfPositions,
} from './scene-corrections.js';

const copyOf = (v) => JSON.parse(JSON.stringify(v));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const plain = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const asToolError = (e) => (e instanceof SceneCorrectionError ? new ToolError(e.message) : e);

// ── Words, in both languages ────────────────────────────────────────────────────────────────────

/** Feminine French nouns among the built-in objects (the label's participles agree). */
const FEMININE_OBJECTS = new Set(['voiture', 'table', 'chaise', 'etagere', 'armoire', 'fleur', 'piscine', 'fontaine', 'borne', 'poubelle', 'croix', 'tombe', 'pierre_tombale', 'antenne', 'eolienne']);
/** The Path kinds as nouns: [English, French, French is feminine]. */
const PATH_NOUN = {
  zone: ['zone', 'zone', true], route: ['road', 'route', true], chemin: ['path', 'chemin', false], trottoir: ['pavement', 'trottoir', false],
  muret: ['low wall', 'muret', false], cloture: ['fence', 'clôture', true], haie: ['hedge', 'haie', true], barriere: ['barrier', 'barrière', true],
  riviere: ['river', 'rivière', true], rails: ['railway', 'voie ferrée', true], escalier: ['steps', 'escalier', false],
};

const pluralEn = (w) => (/(ch|sh|s|x|z)$/.test(w) ? `${w}es` : `${w}s`);
const pluralFr = (w) => (/[sxz]$/.test(w) ? w : `${w}s`);
/** A noun with its number: `{ text: "17 trees", fem }` ("1 tree"). */
function counted(n, noun, lang){
  const word = lang === 'fr' ? (n === 1 ? noun.fr : pluralFr(noun.fr)) : (n === 1 ? noun.en : pluralEn(noun.en));
  return `${n} ${word}`;
}
/** A French past participle agreeing with a noun: ("ramené", fem, n). */
const agree = (part, fem, n) => `${part}${fem ? 'e' : ''}${n === 1 ? '' : 's'}`;

/** The noun of an object type, for a label: `{ en, fr, fem }` (a model is a model; a built-in object its type's name). */
function objectNoun(type){
  if (type === MODEL_OBJ_TYPE) return { en: 'model', fr: 'modèle', fem: false };
  const en = OBJECT_TYPE_LABELS_EN[type], fr = OBJECT_TYPE_LABELS[type];
  return { en: lower(en || type), fr: lower(fr || type), fem: FEMININE_OBJECTS.has(type) };
}
/** A Path kind (or "zone") as a label's noun: { en, fr, fem } (fem: the French noun is feminine). */
export const pathNoun = (kind) => { const [en, fr, fem] = PATH_NOUN[kind] || [kind, kind, false]; return { en, fr, fem }; };

// ── The journal's labels ────────────────────────────────────────────────────────────────────────

/** What a texture or ground kind is called, in the language: a bundled one by name, a texture of « My textures » by its name. */
export function materialName(kind, value, lang){
  if (kind === 'zone') {
    const d = GROUND_TYPE_DEFS.find(x => x.id === value);
    return d ? (lang === 'fr' ? d.label : d.labelEn || d.label) : value;
  }
  if (value === null || value === undefined) return lang === 'fr' ? 'texture d\'origine' : 'original texture';
  if (String(value).startsWith('int:')) {
    const t = texturesIntegrees().find(x => `int:${x.id}` === value);
    return t ? (lang === 'fr' ? t.nom : t.nomEn) : value;
  }
  const t = textureDuTrace(kind, value);
  return t && t.id === value ? t.nom : String(value).replace(/^tex:/, '');
}

/**
 * The label of a set_ground call, `{ en, fr }`, from the request, the targets (their kind and name, after the call) and its account.
 * « Light slabs on Place de la Libération », « Fences 3.4 m, black ».
 */
export function groundLabel(request, account, targets){
  const kinds = [...new Set(targets.map(o => (kindOf(o) === 'zone' ? 'zone' : o.tracéType)))];
  const names = [...new Set(targets.map(o => o.name || ''))];
  const common = names.length === 1 && names[0] ? names[0] : null;
  const out = {};
  for (const lang of ['en', 'fr']) {
    const n = targets.length;
    const first = pathNoun(kinds[0]);
    const nouns = kinds.length === 1 ? (n === 1 ? (lang === 'fr' ? first.fr : first.en) : (lang === 'fr' ? pluralFr(first.fr) : pluralEn(first.en))) : (lang === 'fr' ? 'éléments' : 'items');
    const where = common || (kinds.length === 1 ? counted(n, first, lang) : `${n} ${lang === 'fr' ? 'éléments' : 'items'}`);
    const colour = request.colour === undefined ? null
      : request.colour === 'natural' ? (lang === 'fr' ? 'couleur naturelle' : 'natural colour')
        : colourName(request.colour, lang, { fem: kinds.length === 1 && first.fem, n });
    const height = request.height_m === undefined ? null : lang === 'fr' ? `de ${num(request.height_m, 'fr')} m` : `${num(request.height_m, 'en')} m`;
    let material = null;
    if (request.material !== undefined) {
      const kind = kinds.includes('zone') ? 'zone' : kinds[0];
      const value = kind === 'zone' || account.material !== 'original' ? account.material : null;
      material = materialName(kind, value, lang);
    }
    let text;
    if (height) {
      text = lang === 'fr'
        ? `${upper(nouns)} ${height}${material ? `, ${lower(material)}` : ''}${colour ? `, ${colour}` : ''}`
        : `${upper(nouns)} ${height}${material ? `, ${lower(material)}` : ''}${colour ? `, ${colour}` : ''}`;
    } else if (material) {
      text = `${upper(material)}${colour ? `, ${colour}` : ''} ${lang === 'fr' ? 'sur' : 'on'} ${where}`;
    } else {
      text = lang === 'fr' ? `${upper(colour)} sur ${where}` : `${upper(colour)} on ${where}`;
      // « Teinte beige sur 28 routes »: the colour agrees with the tint, not with what is tinted.
      if (request.colour !== 'natural') text = lang === 'fr' ? `Teinte ${colourName(request.colour, 'fr', { fem: true, n: 1 })} sur ${where}` : `${upper(colour)} tint on ${where}`;
    }
    out[lang] = text;
  }
  return out;
}

/**
 * The label of an edit_objects call, `{ en, fr }`: one segment per (action, value, type), the counts of the edits summed
 * (« 17 trees brought to 4.5 m; 2 fountains removed »).
 */
export function editLabel(request, account){
  const typeOf = new Map(account.objects.map(e => [e.id, e.type]));
  const segments = new Map();
  const add = (key, type, n, make) => {
    const k = `${key}|${type}`;
    const s = segments.get(k) || { type, n: 0, make };
    s.n += n; segments.set(k, s);
  };
  request.edits.forEach((edit, i) => {
    const ids = account.edits[i].ids;
    const byType = new Map();
    for (const id of ids) { const t = typeOf.get(id); byType.set(t, (byType.get(t) || 0) + 1); }
    for (const [type, n] of byType) {
      if (edit.remove === true) add('remove', type, n, (c, lang, noun) => (lang === 'fr' ? `${c} ${agree('retiré', noun.fem, c.n)}` : `${c} removed`));
      if (edit.move_to !== undefined) add(`move:${edit.move_to.x},${edit.move_to.z}`, type, n, (c, lang, noun) => (lang === 'fr' ? `${c} ${agree('déplacé', noun.fem, c.n)} en (${num(edit.move_to.x, 'fr')} ; ${num(edit.move_to.z, 'fr')})` : `${c} moved to (${edit.move_to.x}, ${edit.move_to.z})`));
      if (edit.height_m !== undefined) add(`height:${edit.height_m}`, type, n, (c, lang, noun) => (lang === 'fr' ? `${c} ${agree('ramené', noun.fem, c.n)} à ${num(edit.height_m, 'fr')} m` : `${c} brought to ${num(edit.height_m, 'en')} m`));
      if (edit.rotation_deg !== undefined) add(`turn:${edit.rotation_deg}`, type, n, (c, lang, noun) => (lang === 'fr' ? `${c} ${agree('tourné', noun.fem, c.n)} à ${num(edit.rotation_deg, 'fr')}°` : `${c} turned to ${num(edit.rotation_deg, 'en')}°`));
      if (edit.species !== undefined) add(`species:${edit.species}`, type, n, (c, lang, noun) => {
        const sp = treeSpecies(null).find(s => plain(s.key) === plain(edit.species) || plain(s.name) === plain(edit.species) || plain(s.fr) === plain(edit.species));
        const name = sp ? (lang === 'fr' ? sp.fr : sp.name) : edit.species;
        return lang === 'fr' ? `${c} ${agree('passé', noun.fem, c.n)} en ${lower(name)}` : `${c} changed to ${lower(name)}`;
      });
      if (edit.model !== undefined) add(`model:${edit.model}`, type, n, (c, lang, noun) => {
        const m = bankModels().find(x => x.file === edit.model || x.file === `bank--${edit.model}`);
        const name = m ? (lang === 'fr' ? m.fr : m.name) : edit.model;
        return lang === 'fr' ? `${c} ${agree('remplacé', noun.fem, c.n)} par ${name}` : `${c} given the model ${name}`;
      });
    }
  });
  const list = [...segments.values()];
  const out = {};
  for (const lang of ['en', 'fr']) {
    const parts = list.map(s => { const noun = objectNoun(s.type); return s.make({ toString: () => counted(s.n, noun, lang), n: s.n }, lang, noun); });
    out[lang] = parts.length <= 4 ? upper(parts.join('; ')) : (lang === 'fr' ? `${account.objects.length} objets modifiés` : `${account.objects.length} objects edited`);
  }
  return out;
}

/** The label of an add_object call, `{ en, fr }`: « 3 benches added », « 2 arbres (platane) ajoutés ». */
export function addLabel(request, account){
  const noun = objectNoun(account.what), n = account.added.length;
  const sp = request.species !== undefined ? treeSpecies(null).find(s => plain(s.key) === plain(request.species) || plain(s.name) === plain(request.species) || plain(s.fr) === plain(request.species)) : null;
  return {
    en: `${counted(n, noun, 'en')}${sp ? ` (${lower(sp.name)})` : ''} added${request.copy_of !== undefined ? (n === 1 ? ' (copy)' : ' (copies)') : ''}`,
    fr: `${counted(n, noun, 'fr')}${sp ? ` (${lower(sp.fr)})` : ''} ${agree('ajouté', noun.fem, n)}${request.copy_of !== undefined ? (n === 1 ? ' (copie)' : ' (copies)') : ''}`,
  };
}

// ── What the AI is told ─────────────────────────────────────────────────────────────────────────

const idList = (ids, max = 12) => (ids.length <= max ? ids.join(', ') : `${ids.slice(0, max).join(', ')} … (${ids.length})`);
const NEXT = 'Call scene_preview to look at the result; the user reviews your changes at the end.';

function describeGround(a){
  const bits = [];
  if (a.material !== undefined) bits.push(`material → ${a.material}`);
  if (a.colour !== undefined) bits.push(`colour → ${a.colour}`);
  if (a.height_m !== undefined) bits.push(`height → ${a.height_m} m`);
  const kinds = Object.entries(a.paths.by_kind).map(([k, n]) => `${k}: ${n}`).join(', ');
  const lines = [`${plural(a.zones.changed, 'Zone')} and ${plural(a.paths.changed, 'Path')}${kinds ? ` (${kinds})` : ''} changed: ${bits.join('; ')}.`,
    `Changed: ${idList(a.changed_ids)}.`];
  const same = a.zones.unchanged + a.paths.unchanged;
  if (same) lines.push(`${plural(same, 'selected thing')} already had it: left as they were.`);
  for (const n of a.notes) lines.push(n);
  return lines.join('\n');
}

const fmt = (v) => (v === null || v === undefined ? 'none' : v);
function describeEdits(a){
  const lines = [];
  const t = a.totals;
  const done = [t.moved && `${t.moved} moved`, t.resized && `${t.resized} resized (feet kept: each stands where it stood)`, t.turned && `${t.turned} turned`, t.species && `${t.species} given another species`, t.model && `${t.model} given another model`, t.removed && `${t.removed} removed`].filter(Boolean);
  lines.push(`${plural(a.objects.length, 'object')} edited: ${done.join(', ')}.`);
  a.edits.forEach(e => lines.push(`Edit ${e.index}: ${plural(e.matched, 'object')} (${idList(e.ids, 8)}): ${e.actions.join(', ')}.`));
  for (const o of a.objects.slice(0, 12)) {
    const bits = [];
    if (o.removed) bits.push(`removed (stood at ${o.x}, ${o.z})`);
    if (o.moved) bits.push(`moved (${o.moved.from.x}, ${o.moved.from.z}) → (${o.moved.to.x}, ${o.moved.to.z})`);
    if (o.height_m) bits.push(`height ${o.height_m.from} → ${o.height_m.to} m, foot at (${o.foot.x}, ${o.foot.z}) kept`);
    if (o.rotation_deg) bits.push(`turn ${o.rotation_deg.from}° → ${o.rotation_deg.to}°`);
    if (o.species) bits.push(`species ${fmt(o.species.from)} → ${o.species.to}`);
    if (o.model) bits.push(`model ${o.model.from} → ${o.model.to}`);
    lines.push(`  ${o.id} « ${o.name} » (${o.type}): ${bits.join('; ')}.`);
  }
  if (a.objects.length > 12) lines.push(`  … and ${a.objects.length - 12} more.`);
  return lines.join('\n');
}

function describeAdded(a){
  const lines = [`${plural(a.added.length, 'object')} added (${a.what}${a.source ? `, copies of ${a.source}` : ''}).`];
  for (const o of a.added.slice(0, 12)) lines.push(`  ${o.id} « ${o.name} » at (${o.x}, ${o.z}), ${o.height_m} m${o.rotation_deg !== undefined ? `, turned ${o.rotation_deg}°` : ''}.`);
  if (a.added.length > 12) lines.push(`  … and ${a.added.length - 12} more.`);
  return lines.join('\n');
}

// ── The tools ───────────────────────────────────────────────────────────────────────────────────

const COLOUR = 'a colour written #rrggbb';
const PATH_KINDS_WITH_TEXTURE = GROUND_FILTER_KINDS.slice(1).filter(k => pathMaterials(k).length);
const POSITION = { type: 'object', additionalProperties: false, required: ['x', 'z'], properties: { x: { type: 'number', description: 'Metres east of the Scene\'s centre.' }, z: { type: 'number', description: 'Metres south of the Scene\'s centre.' } } };

/** The tools that correct the ground and the objects. `deps`: scenes(), change(scene, meta, apply), ownedModels() (optional, async: the files of « My models »), newObject (optional: the « Add » menu's factory, new-object.js, by default). */
export function makeSceneTools(deps, { sceneOf, objectsOf }){
  const panelOf = (scene) => objectsOf(scene).find(o => o.type === 'panel') || null;
  // « My models »: the application's list also holds the bundled bank's files, which are not the user's.
  const owned = async () => { try { return deps.ownedModels ? ((await deps.ownedModels()) || []).filter(f => !String(f).startsWith(BANK_PREFIX)) : []; } catch { return []; } };
  // The « Add » menu's own factory (new-object.js); a test may give another.
  const newObject = deps.newObject || newBuiltInObject;

  /** The Scene's objects, with a copy of what a call may touch (the dry run's), the rest shared (never written). */
  const dryObjects = (scene, touches) => objectsOf(scene).map(o => (touches(o) ? copyOf(o) : o));

  return [
    {
      name: 'set_ground',
      title: 'Correct the ground: Zones and Paths',
      description: 'Changes the material, the tint and the height of Zones (ground areas: grass, paving, water…) and Paths (roads, paths, pavements, low walls, fences, hedges, barriers…) so that the Scene matches street photos. One call, one change in the user\'s review. '
        + 'CHOOSE THEM by `ids` (read_scene: zone_list and path_list give each id, name, kind) OR by `where` { name, kind }: a name as read_scene reports it (case and accents ignored) and/or a kind ("zone" or a Path kind: ' + GROUND_FILTER_KINDS.slice(1).join(', ') + '). '
        + 'A filter naming nothing is refused, and one matching nothing too. A square is ONE surface: give the Zone and the roads that cross it the same material and tint (where: { name: "Place de la Libération" } takes them all in one call). '
        + 'MATERIAL: for a Zone, a ground kind of the application (' + builtInGroundList() + ') or a tex:… texture of « My textures » whose usages include "sol"; '
        + 'for a Path, a texture the Path window offers for its kind (' + builtInPathList() + '; an unknown word is refused with the list for that kind), "original" for the kind\'s own texture, or a tex:… texture whose usages include the kind. '
        + 'A texture that does not serve the place is REFUSED with its usages: check them first. A Zone given another material loses its tint (give colour too). '
        + 'COLOUR: the tint, #rrggbb, read on a lit surface; "natural" for the material\'s own colour. A grey texture takes a tint well, a multicolour one (brick) does not. Water takes no tint. '
        + 'HEIGHT_M (0.1 to 10): low walls, fences, hedges and barriers only. Anything invalid is refused before anything is written; the answer says how many Zones and Paths changed.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['scene_id'],
        properties: {
          scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' },
          ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: SCENE_LIMITS.targets, description: 'Ids of the Zones and Paths (read_scene: zone_list, path_list). Or `where`.' },
          where: {
            type: 'object', additionalProperties: false, description: 'A filter: every Zone and Path whose name and kind match (give at least one). Or `ids`.',
            properties: {
              name: { type: 'string', description: 'A name as read_scene reports it (whole, case and accents ignored).' },
              kind: { type: 'string', enum: GROUND_FILTER_KINDS, description: '"zone" or a Path kind.' },
            },
          },
          material: { type: 'string', description: 'A ground kind (Zone), a path texture word, "original", or a tex:… texture serving the place.' },
          colour: { type: 'string', description: `The tint, ${COLOUR}, or "natural" for the material's own colour.` },
          height_m: { type: 'number', minimum: SCENE_LIMITS.wallHeight[0], maximum: SCENE_LIMITS.wallHeight[1], description: `Height in metres of low walls, fences, hedges, barriers (${HEIGHT_KINDS.join(', ')}) only.` },
        },
      },
      run: async ({ scene_id, ids, where, material, colour, height_m }) => {
        const scene = sceneOf(deps.scenes(), scene_id);
        const request = { ...(ids ? { ids } : {}), ...(where ? { where } : {}), ...(material !== undefined ? { material } : {}), ...(colour !== undefined ? { colour } : {}), ...(height_m !== undefined ? { height_m } : {}) };
        let dry;
        const copy = dryObjects(scene, o => kindOf(o) === 'zone' || kindOf(o) === 'path');
        try { dry = correctGround(copy, request); } catch (e) { throw asToolError(e); }
        const head = `Scene ${scene.id}`;
        if (!dry.changed_ids.length) return toolText(`${head}: nothing changed (the ${plural(dry.selected, 'Zone or Path', 'Zones and Paths')} named already ${dry.selected === 1 ? 'has' : 'have'} what was asked).\n${describeGround(dry)}`, { changed: false, account: dry });
        const targets = dry.changed_ids.map(id => copy.find(o => o.id === id));
        const names = [...new Set(targets.map(o => o.name || ''))];
        const group = names.length === 1 && names[0] ? names[0] : scene.name || 'Ground';
        return deps.change(scene, { label: groundLabel(request, dry, targets), group, ids: dry.changed_ids }, (objects) => {
          let done;
          try { done = correctGround(objects, request); } catch (e) { throw asToolError(e); }
          return toolText(`${head} changed.\n${describeGround(done)}\n${NEXT}`, { changed: true, account: done });
        });
      },
    },
    {
      name: 'edit_objects',
      title: 'Edit objects: move, resize, turn, species, model, remove',
      description: 'Edits the Scene\'s objects (trees, street furniture, models: read_scene lists them in object_list with their id, type, x, z, height_m, species, model). Buildings are NOT objects here (use set_building and set_openings), nor Zones and Paths (set_ground). One call, one change in the user\'s review. '
        + '`edits` is a list; each edit names its objects by `ids` OR by `where` { type, species, model, name, near: {x, z, radius_m}, box: {min_x, max_x, min_z, max_z} } (all given criteria must hold; at least one; a filter matching nothing is refused) and does ONE OR MORE of: '
        + '`move_to` { x, z } (metres from the Scene\'s centre, x east, z south; ONE object per edit; inside the Scene\'s zone); '
        + '`height_m` (0.05 to 200: the object is brought to this height, in proportion, and its FOOT STAYS where it stands: a tree from 8 to 4.5 m keeps its position on the ground); '
        + '`rotation_deg` (its turn about the vertical, degrees, as read_scene reports `rotation_deg`); '
        + '`species` (a tree\'s species among those of its type, e.g. Platane, Tilleul; refused with the list otherwise); '
        + '`model` (a model object takes another model: a bundled one (bank--banc-1.glb) or one of « My models »); '
        + '`remove: true` (alone). Edits run in order on the Scene as the earlier ones leave it. Anything invalid refuses the WHOLE call before anything is written. '
        + 'Judge a tree by its height against the storeys, and correct its height before its species.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['scene_id', 'edits'],
        properties: {
          scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' },
          edits: {
            type: 'array', minItems: 1, maxItems: SCENE_LIMITS.edits,
            items: {
              type: 'object', additionalProperties: false,
              properties: {
                ids: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'Object ids (read_scene: object_list). Or `where`.' },
                where: {
                  type: 'object', additionalProperties: false, description: 'A filter on the objects (give at least one criterion). Or `ids`.',
                  properties: {
                    type: { type: 'string', description: 'The object\'s type as read_scene reports it (arbre, banc, fontaine, lampadaire…; a model: its use).' },
                    species: { type: 'string', description: 'A tree species (Platane…).' },
                    model: { type: 'string', description: 'A model file (bank--fontaine-1.glb).' },
                    name: { type: 'string', description: 'The object\'s name (whole, case and accents ignored).' },
                    near: { type: 'object', additionalProperties: false, required: ['x', 'z', 'radius_m'], properties: { x: { type: 'number' }, z: { type: 'number' }, radius_m: { type: 'number', minimum: 0 } }, description: 'Within radius_m metres of the point (x, z).' },
                    box: { type: 'object', additionalProperties: false, required: ['min_x', 'max_x', 'min_z', 'max_z'], properties: { min_x: { type: 'number' }, max_x: { type: 'number' }, min_z: { type: 'number' }, max_z: { type: 'number' } }, description: 'Inside this box (metres).' },
                  },
                },
                move_to: { ...POSITION, description: 'Move the (one) object to (x, z).' },
                height_m: { type: 'number', minimum: SCENE_LIMITS.objectHeight[0], maximum: SCENE_LIMITS.objectHeight[1], description: 'Bring it to this height, metres; its foot stays.' },
                rotation_deg: { type: 'number', description: 'Its turn about the vertical, degrees.' },
                species: { type: 'string', description: 'A species of its type (trees).' },
                model: { type: 'string', description: 'Another model, for a model object.' },
                remove: { type: 'boolean', description: 'Remove the objects (alone in its edit).' },
              },
            },
          },
        },
      },
      run: async ({ scene_id, edits }) => {
        const scene = sceneOf(deps.scenes(), scene_id), panel = panelOf(scene);
        const request = { edits };
        const ctx = { panel, owned: await owned() };
        const copy = dryObjects(scene, o => kindOf(o) === 'object');
        let dry;
        try { dry = correctObjects(copy, ctx, request); } catch (e) { throw asToolError(e); }
        if (!dry.objects.length) throw new ToolError('Nothing to do.');
        const ids = dry.objects.map(o => o.id);
        const group = ids.length === 1 ? (dry.objects[0].name || scene.name || 'Object') : scene.name || 'Objects';
        return deps.change(scene, { label: editLabel(request, dry), group, ids }, (objects) => {
          let done;
          try { done = correctObjects(objects, { panel: objects.find(o => o.type === 'panel') || panel, owned: ctx.owned }, request); } catch (e) { throw asToolError(e); }
          return toolText(`Scene ${scene.id}: ${describeEdits(done)}\n${NEXT}`, { changed: true, account: done });
        });
      },
    },
    {
      name: 'add_object',
      title: 'Add objects: a built-in object, a tree, a model, or copies',
      description: 'Adds one or several objects to the Scene, at positions inside its zone. Say WHAT with exactly one of: '
        + '`type` (a built-in object: ' + builtInObjectTypes().map(t => t.type).join(', ') + '), '
        + '`species` (a tree of one of the application\'s species: ' + treeSpecies(null).map(s => s.key).join(', ') + '), '
        + '`model` (a model file: a bundled one such as ' + bankModels().slice(0, 3).map(m => m.file).join(', ') + '…, or one of « My models »), '
        + '`copy_of` (the id of an existing object, from read_scene: object_list; its height, turn, species or model are kept). '
        + '`at` lists the positions { x, z, height_m?, rotation_deg? } (metres from the Scene\'s centre, x east, z south; refused outside the zone); `height_m` and `rotation_deg` at the top are the default for all of them (a species or a type has its usual height otherwise). '
        + 'A built-in `type` is the application\'s generic shape (tinted blue by default); for a realistic look prefer `model` with a bundled model (benches, street lamps, bins, bollards, fountains, bus shelters, trees) or `species` for a tree. '
        + 'Each object stands on the ground at its position, with its foot there. One call, one change in the user\'s review; the images of the review are framed on the new objects. '
        + 'Buildings, Zones and Paths are not added by this tool. Anything invalid refuses the whole call before anything is written.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['scene_id', 'at'],
        properties: {
          scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' },
          type: { type: 'string', description: 'A built-in object type (banc, lampadaire, arbre, fontaine…).' },
          species: { type: 'string', description: 'A tree species (Platane, Tilleul, Cypres…).' },
          model: { type: 'string', description: 'A model file: bundled (bank--banc-1.glb) or one of « My models ».' },
          copy_of: { type: 'string', description: 'The id of an existing object to copy.' },
          at: {
            type: 'array', minItems: 1, maxItems: SCENE_LIMITS.positions, description: 'Where to put each object.',
            items: { type: 'object', additionalProperties: false, required: ['x', 'z'], properties: { x: { type: 'number' }, z: { type: 'number' }, height_m: { type: 'number', minimum: SCENE_LIMITS.objectHeight[0], maximum: SCENE_LIMITS.objectHeight[1] }, rotation_deg: { type: 'number' } } },
          },
          height_m: { type: 'number', minimum: SCENE_LIMITS.objectHeight[0], maximum: SCENE_LIMITS.objectHeight[1], description: 'The height of every new object (metres), unless its position gives one.' },
          rotation_deg: { type: 'number', description: 'The turn of every new object about the vertical, degrees.' },
          name: { type: 'string', description: 'A name for the new objects (made unique); by default the type\'s.' },
        },
      },
      run: async ({ scene_id, type, species, model, copy_of, at, height_m, rotation_deg, name }) => {
        const scene = sceneOf(deps.scenes(), scene_id), panel = panelOf(scene);
        const request = { ...(type !== undefined ? { type } : {}), ...(species !== undefined ? { species } : {}), ...(model !== undefined ? { model } : {}), ...(copy_of !== undefined ? { copy_of } : {}),
          at, ...(height_m !== undefined ? { height_m } : {}), ...(rotation_deg !== undefined ? { rotation_deg } : {}), ...(name !== undefined ? { name } : {}) };
        if (!panel) throw new ToolError('This Scene has no Panel to stand objects on. Call read_scene.');
        const ctx = { panel, scene, newObject, owned: await owned() };
        // The dry run adds to a COPY of the objects it names (a created object is made by the application's factory, in a throwaway list).
        const copy = dryObjects(scene, o => kindOf(o) === 'object');
        let dry;
        try { dry = addObjects(copy, ctx, request); } catch (e) { throw asToolError(e); }
        const group = dry.added.length === 1 ? dry.added[0].name : scene.name || 'Objects';
        return deps.change(scene, { label: addLabel(request, dry), group, ids: [], area: areaOfPositions(at) }, (objects) => {
          let done;
          try { done = addObjects(objects, { ...ctx, panel: objects.find(o => o.type === 'panel') || panel }, request); } catch (e) { throw asToolError(e); }
          return toolText(`Scene ${scene.id}: ${describeAdded(done)}\n${NEXT}`, { changed: true, account: done });
        });
      },
    },
  ];
}

/** What each Path kind may wear, for a tool description: « route: original, paves; chemin: … ». */
function builtInPathList(){
  return PATH_KINDS_WITH_TEXTURE.map(k => `${k}: ${pathMaterials(k).map(m => (m.own ? 'original' : m.id)).join(', ')}`).join('; ');
}

/** The ground kinds a Zone takes, for a tool description. */
function builtInGroundList(){
  return GROUND_TYPE_DEFS.filter(d => !d.importee).map(d => d.id).join(', ');
}

