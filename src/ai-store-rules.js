/**
 * @file ai-store-rules.js
 * WHAT AN AI MAY TAKE FROM THE STORES, AND WHAT BECOMES OF IT (docs/en/mcp.md, « The stores »). PURE: no DOM, no
 * application state; the searches, the downloads and the deletions are the application's own gestures, bound in
 * mcp-stores-link.js.
 *
 * It decides:
 *   - THE CAPS per Scene (a texture or a model each takes time and disk): how many downloads, counted from the
 *     journal of the Scene's changes (one already in « My textures » or « My models » costs none);
 *   - WHETHER A TEXTURE SERVES a place, and the sentence that says why not (the store's own `usages`);
 *   - WHICH SKETCHFAB RESULTS MAY BE OFFERED: the rules of the Realistic import (realistic-models.js, `fitsRules`)
 *     and a name that says what the AI asked for;
 *   - THE CREDIT LINE a Scene carries for a download (the line the Realistic import writes);
 *   - AT « VALIDATE », WHICH DOWNLOADS STAY: a download an object state uses, or that something outside the
 *     review still uses (another Scene, a Volume, an object the journal does not hold), is never deleted.
 */

import { MAX_DOWNLOADS, fitsRules } from './realistic-models.js';

/** The most downloads for one Scene, by kind (the models' is the Realistic import's). */
export const STORE_CAPS = Object.freeze({ texture: 6, model: MAX_DOWNLOADS });

/** The stores a texture comes from, and the one models come from, with their names. */
export const TEXTURE_SOURCES = Object.freeze(['polyhaven', 'ambientcg']);
export const SOURCE_NAMES = Object.freeze({ polyhaven: 'Poly Haven', ambientcg: 'ambientCG', sketchfab: 'Sketchfab' });

/**
 * The places an AI can lay a store texture, by the usage that serves them (the store's own vocabulary), with what
 * to say of the place and the tool that lays it.
 */
export const TEXTURE_PLACES = Object.freeze({
  sol: { where: 'the ground (a Zone)', tool: 'set_ground (material: the tex:… id, on a Zone)' },
  route: { where: 'a road', tool: 'set_ground (material: the tex:… id, on a road Path)' },
  chemin: { where: 'a path', tool: 'set_ground (material: the tex:… id, on a path Path)' },
  muret: { where: 'a low wall', tool: 'set_ground (material: the tex:… id, on a low wall Path)' },
  cloture: { where: 'a fence', tool: 'set_ground (material: the tex:… id, on a fence Path)' },
  haie: { where: 'a hedge', tool: 'set_ground (material: the tex:… id, on a hedge Path)' },
  'mur-ext': { where: 'an exterior wall', tool: 'set_building (facade material: the tex:… id)' },
  toit: { where: 'a roof', tool: 'set_building (roof covering: the tex:… id)' },
});
export const TEXTURE_USES = Object.freeze(Object.keys(TEXTURE_PLACES));

/** The usages that need the texture's relief image (its grain): the ground and the Paths. Walls and roofs do not. */
const NEEDS_GRAIN = new Set(['sol', 'route', 'chemin', 'muret', 'cloture', 'haie']);

const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// ── The caps ────────────────────────────────────────────────────────────────────────────────────

/**
 * The downloads this Scene already owes the AI (`downloads`: the journal's `{ kind, id }`) of a kind, against the
 * cap. `{ count, cap, reached, ids }`.
 */
export function capState(kind, downloads){
  const ids = (downloads || []).filter(d => d.kind === kind).map(d => d.id);
  const cap = STORE_CAPS[kind];
  return { count: ids.length, cap, reached: ids.length >= cap, ids };
}

/** What the AI is told when the cap is reached: what it holds, and what to do instead. */
export function capSentence(kind, state){
  const noun = kind === 'texture' ? 'textures' : 'models';
  const reuse = kind === 'texture' ? 'Lay one of them again (set_ground, set_building: their ids are above)' : 'Use one of them again (add_object, edit_objects: their files are above)';
  return `This Scene already has ${state.cap} ${noun} downloaded for it: ${state.ids.join(', ')}. That is the most for one Scene (each download takes time and disk). ${reuse}, or one already in the user's own library (a result marked owned costs no download). `
    + `A texture or a model no change keeps is deleted when the user validates the review.`;
}

// ── Textures ────────────────────────────────────────────────────────────────────────────────────

/** Does a texture whose usages are `usages` serve `wanted`? An unknown `wanted` serves nothing; none wanted serves anything. */
export const textureServes = (usages, wanted) => !wanted || (Array.isArray(usages) && usages.includes(wanted));

/** The sentence that refuses a texture for a place: its usages, why it matters, and how to find one that serves. */
export function textureRefusal(name, usages, wanted){
  const place = TEXTURE_PLACES[wanted] ? TEXTURE_PLACES[wanted].where : wanted;
  const list = Array.isArray(usages) && usages.length ? usages.join(', ') : 'none';
  const why = NEEDS_GRAIN.has(wanted)
    ? 'one meant for walls or interiors gives a flat colour on the ground and on a Path'
    : 'a texture meant for the ground or for interiors gives a flat colour on a wall or a roof';
  return `The texture "${name}" does not serve ${place} (its usages: ${list}; the application offers a texture only where its usages say, and ${why}). `
    + `Search again with use: "${wanted}": the results say their usages.`;
}

/** A texture without a relief image (its grain) serves walls and roofs only. */
export const textureNeedsGrain = (wanted) => NEEDS_GRAIN.has(wanted);

/** A store's error code, as a sentence the AI can follow. */
export function storeError(code){
  return {
    reseau: 'There is no network connection: try again in a moment.',
    quota: 'The store is limiting requests: wait a minute, then try again.',
    tropLourd: 'It is too heavy to download: choose another.',
    corrompu: 'A file arrived damaged: try the call again.',
    simulation: 'The application runs against recorded store answers (a simulation): nothing is downloaded.',
    ecriture: 'It could not be written to the user\'s library: tell the user.',
    pont: 'The application cannot reach the store from here.',
    source: 'Unknown store.',
    licence: 'Its licence is not free enough to use.',
  }[code] || 'The store did not answer as expected: try another result, or again in a moment.';
}

/**
 * The textures of « My textures » a search asks for, as results (owned first, the store's order): the text in the
 * name or the materials, the usage among the usages. `entries`: the library's entries (`texturesMes`).
 */
export function ownedTextureMatches(entries, { text = '', usage = null } = {}){
  const words = plain(text).split(/\s+/).filter(Boolean);
  return (entries || []).filter(e => e && e.dossier && e.grain
    && (!usage || (e.usages || []).includes(usage))
    && words.every(w => plain([e.nom, ...(e.matieres || [])].join(' ')).includes(w)));
}

// ── Models ──────────────────────────────────────────────────────────────────────────────────────

/** The words of a query that a model's name must hold (3 letters and more, a plural's « s » dropped). */
export function queryWords(query){
  return plain(query).split(/[^a-z0-9]+/).filter(w => w.length >= 3).map(w => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));
}

/** Does a model's name say what was asked for: every word of the query is in it. */
export function nameSays(name, query){
  const words = queryWords(query);
  const n = plain(name);
  return words.length ? words.every(w => n.includes(w)) : n.includes(plain(query));
}

/** The Sketchfab results an AI may be offered: the Realistic import's rules, and a name that says the query; each once. */
export function offeredModels(results, query){
  const seen = new Set();
  return (Array.isArray(results) ? results : []).filter(r => {
    if (!r || seen.has(r.id) || !fitsRules(r) || !nameSays(r.nom, query)) return false;
    seen.add(r.id);
    return true;
  });
}

/** Why a result was not offered (for a use_model call on one that fails the rules): one sentence. */
export function notOffered(r){
  if (!r) return 'Unknown model.';
  if (!fitsRules(r)) return `The model "${r.nom}" does not meet the rules (a free licence, not animated, 300 to 30,000 faces, 8 MB at most, no pack or scene): choose one search_models offered.`;
  return null;
}

// ── Credits ─────────────────────────────────────────────────────────────────────────────────────

/** The licence's name for a store texture's code. */
const LICENCE_NAMES = { cc0: 'CC0', by: 'CC BY' };

/**
 * The credit line a Scene carries for a download, in the application's wording (`tr(en, fr)`): the line the
 * Realistic import writes for a model. `info`: { name, author, licence (a label or a code), source }.
 */
export function creditLine(info, tr = (en) => en){
  const author = info.author || tr('unknown author', 'auteur inconnu');
  const licence = LICENCE_NAMES[info.licence] || info.licence || tr('licence unknown', 'licence inconnue');
  const source = SOURCE_NAMES[info.source] || info.source || '';
  return tr(`"${info.name}" by ${author}, ${licence}${source ? `, ${source}` : ''}`, `« ${info.name} » par ${author}, ${licence}${source ? `, ${source}` : ''}`);
}

/** A Scene's credit lines with one more (once), or null when it already holds it. */
export const withCredit = (lines, line) => (Array.isArray(lines) && lines.includes(line) ? null : [...(Array.isArray(lines) ? lines : []), line]);

// ── What « Validate » deletes ───────────────────────────────────────────────────────────────────

const objectsOf = (volume) => ((volume && volume.pages) || []).flatMap(p => (p && p.objects) || []);

/** Is a string one of the ids a download is cited by: a texture of « My textures » (`tex:<folder>`) or a model file? */
const isDownloadId = (s) => s.startsWith('tex:') || /\.glb$/i.test(s);

/** Every download id a value cites, anywhere in it (a facade, a Path, a model object…), added to `into`. */
function collectCited(value, into){
  if (typeof value === 'string') { if (isDownloadId(value)) into.add(value); return; }
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) { for (const v of value) collectCited(v, into); return; }
  for (const k in value) collectCited(value[k], into);
}

/**
 * EVERY DOWNLOAD THAT SOMETHING OUTSIDE THE REVIEW STILL USES, in one pass over the Project: the ids (`tex:…`, model
 * files) cited by any object of any Scene or Volume, except the objects the journal holds in the Scene being reviewed
 * (`journaled`: their ids: their states are the journal's to judge). One of these stays whatever the review says.
 */
export function citedElsewhere({ scenes = [], tomes = [] }, sceneId, journaled){
  const mine = new Set(journaled || []);
  const cited = new Set();
  for (const s of scenes || []) for (const o of objectsOf(s)) if (!(s.id === sceneId && mine.has(o.id))) collectCited(o, cited);
  for (const v of tomes || []) for (const o of objectsOf(v)) collectCited(o, cited);
  return cited;
}

/** Does an object (or a state of one) cite this download? A texture is `tex:<folder>`, a model its file: whole values. */
export function holds(o, d){
  const cited = new Set();
  collectCited(o, cited);
  return cited.has(d.id);
}
