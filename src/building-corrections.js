/**
 * @file building-corrections.js
 * CORRECTING A BUILDING, for the AI connected over MCP (docs/en/mcp.md, set_building and set_openings): its levels, its
 * windows and doors on given facades, its facade finish and its roof, so that it matches street photos. PURE: a
 * building (the `batiment` of an element, batiment.js) in, the same building changed and a precise ACCOUNT out; no DOM,
 * no application state.
 *
 * ONE DECISION, ONE SOURCE. Every gesture is the building editor's own function (supprimerNiveau, dupliquerNiveau,
 * modifierNiveau, ajouterOuverture, fixerToit, withBalcony, trimFields); the facades, their ids (f<k>), their left
 * and right and their bays are the reading's (locateFacades, bayNumbering of building-reading.js), so the handle read_building
 * gives is the one a correction takes. The valid materials are the application's own (texturesIntegrees, the registry
 * of « My textures »): a texture is refused with the sentence that says why before anything is written.
 *
 * NOTHING IS WRITTEN WHEN ANYTHING IS INVALID. `correctBuilding` works on a copy and swaps it into the building at the
 * end; every refusal is a CorrectionError (a sentence the AI can act on). What is merely not possible for one
 * opening (it overlaps, it is too wide, too tall) is not a refusal of the request: it is counted in the account.
 *
 * LEVELS count from the ground floor: index 0, the next ones 1, 2…, a basement −1 (read_building's `index`). A facade
 * is an OUTER wall of the ground level (`f0`, `f1`…). On an upper level the facade's wall is the one standing over it
 * (same two ends); a level cut differently has none there and is skipped (the account says so).
 */

import { BORNES_BATIMENT, DEFAUTS_OUVERTURE } from './batiment.js';
import { niveauxTries, supprimerNiveau, dupliquerNiveau, modifierNiveau } from './batiment-niveaux.js';
import { ajouterOuverture, modifierOuverture, MARGE_OUVERTURE } from './batiment-ouvertures.js';
import { TYPES_TOIT, BORDURES_TOIT, BORNES_TOIT, fixerToit, toitDuNiveau } from './batiment-toits.js';
import { trimFields, TRIM_COLOURS } from './opening-trim.js';
import { BALCONY_KINDS, RAILINGS, BALCONY, RAILING_COLOURS, balconyAllowed, withBalcony } from './balconies.js';
import { texturesIntegrees } from './textures-integrees.js';
import { textureDeBatiment, textureDeBulle } from './textures-utilisateur.js';
import { locateFacades, bayNumbering } from './building-reading.js';

/** A request that cannot be done, in words the AI can act on. Nothing was written. */
export class CorrectionError extends Error {}

const EPS = 1e-9;
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const fail = (message) => { throw new CorrectionError(message); };
const copyOf = (v) => JSON.parse(JSON.stringify(v));

/** The limits of what a correction may ask (metres, degrees unless said); the levels' are the editor's own. */
export const CORRECTION_LIMITS = Object.freeze({
  levelHeight: BORNES_BATIMENT.hauteur, levelCount: [1, 20],
  window: { width: [0.3, 6], height: [0.3, 8], sill: [0, 8] },
  door: { width: [0.5, 4], height: [1.8, 6] },
  bays: [1, 80], spacing: [1, 20], slope: BORNES_TOIT.pente, overhang: BORNES_TOIT.debord, ridgeTurn: [0, 3],
});

const within = (v, [lo, hi], name, unit = '') => {
  if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${name} must be a number.`);
  if (v < lo - EPS || v > hi + EPS) fail(`${name} must be between ${lo} and ${hi}${unit}: it is ${v}.`);
};
const hex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim());
function colourOf(v, name){
  if (!hex(v)) fail(`${name} must be a colour written #rrggbb (six hexadecimal digits), for example "#e9dfc6": it is ${JSON.stringify(v)}.`);
  return v.trim().toLowerCase();
}

// ── Materials: the application's own ────────────────────────────────────────────────────────────

/** The usage a texture must have, per place: where the editor offers it. */
const USAGE = Object.freeze({ wall: 'mur-ext', roof: 'toit' });
const WHERE = Object.freeze({ 'mur-ext': 'exterior walls', toit: 'roofs' });
const plain = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * The bundled textures that serve `usage` (`mur-ext`, `toit`): `[{ id, short, name }]`, `id` the one to give (`int:facade:pierre`),
 * `short` the material word read_building reports (`pierre`), `name` its English name.
 */
export function bundledTextures(usage){
  return texturesIntegrees().filter(t => !t.uni && t.usages.includes(usage))
    .map(t => ({ id: `int:${t.id}`, short: t.id.slice(t.id.lastIndexOf(':') + 1), name: t.nomEn }));
}

const listOf = (usage) => bundledTextures(usage).map(t => `${t.id} (${t.name})`).join(', ');

/**
 * The texture id to write for `value` where `usage` is `mur-ext` (a facade) or `toit` (a roof): `"none"` is the plain colour
 * (null); an id `int:…` (bundled) or `tex:…` (« My textures »); or the short material word read_building reports
 * (`pierre`, `ardoise`). Anything else, and a texture that does not serve the usage, is refused with the sentence that says why.
 */
export function textureFor(value, usage){
  const where = WHERE[usage];
  if (typeof value !== 'string' || !value.trim()) fail(`The material must be a texture id or "none"; for ${where}: ${listOf(usage)}, or a texture of « My textures » (tex:…) whose usages include "${usage}".`);
  const v = value.trim();
  if (v.toLowerCase() === 'none') return null;
  const bundled = bundledTextures(usage);
  if (v.startsWith('tex:')) {
    const t = textureDeBatiment(v);
    if (t && t.usages.includes(usage)) return v;
    if (t || textureDeBulle(v)) {
      const uses = t ? t.usages.join(', ') : 'none for a building';
      fail(`The texture "${v}" does not serve ${where} (its building uses: ${uses}; the application offers a texture only where its usages say, and one meant for the ground or for inside gives a flat colour on a wall or roof). `
        + `Pick one whose usages include "${usage}": ${bundled.map(x => x.id).join(', ')}, or download another that serves ${where}.`);
    }
    fail(`No texture "${v}" is available on this computer (« My textures » does not hold it). For ${where}: ${listOf(usage)}.`);
  }
  if (v.startsWith('int:')) {
    const found = bundled.find(t => t.id === v);
    if (found) return found.id;
    const other = texturesIntegrees().find(t => !t.uni && `int:${t.id}` === v);
    if (other) fail(`The bundled texture "${v}" does not serve ${where} (its usages: ${other.usages.join(', ')}). For ${where}: ${listOf(usage)}.`);
    fail(`No bundled texture "${v}". For ${where}: ${listOf(usage)}.`);
  }
  const word = bundled.find(t => plain(t.short) === plain(v));
  if (word) return word.id;
  fail(`Unknown material "${v}" for ${where}. Valid: ${listOf(usage)}; "none" for a plain colour; or a texture of « My textures » (tex:…) whose usages include "${usage}".`);
}

// ── Facades and levels ──────────────────────────────────────────────────────────────────────────

/** The levels of a building that stand above the ground (the ground floor included), lowest first. */
const aboveGround = (b) => niveauxTries(b).filter(n => n.elevation > -EPS);

/** The wall of `level` standing over the ground wall `g` (the same two ends, either way round), or undefined. */
function wallOver(b, level, g){
  const near = (p, q) => Math.hypot(p.x - q.x, p.z - q.z) < 0.05;
  return (b.murs || []).find(m => m.niveauId === level.id && ((near(m.a, g.a) && near(m.b, g.b)) || (near(m.a, g.b) && near(m.b, g.a))));
}

/** The facades a request names: ids `f0`…, or `dressed` (those that carry openings today), or `all` (but the short walls). */
function pickFacades(located, names){
  if (!Array.isArray(names) || !names.length) fail('facades: name the facades (ids like "f0", from read_building), or "dressed" (those that carry openings today), or "all".');
  if (!located.facades.length) fail('This building has no facade: no closed room on its ground level (read_building says so).');
  const ids = located.facades.map(f => f.id).join(', ');
  const tokens = names.filter(n => n === 'dressed' || n === 'all');
  if (tokens.length) {
    if (names.length > 1) fail(`facades: "${tokens[0]}" stands alone (it names a whole set of facades), not with other entries.`);
    const long = located.facades.filter(f => f.length >= 1.5);
    const dressed = (f) => located.items.get(f.id).length > 0;
    const picked = names[0] === 'all' ? long : long.filter(dressed);
    const short = located.facades.filter(f => f.length < 1.5 && (names[0] === 'all' || dressed(f)));
    if (!picked.length) fail('No facade carries an opening today (the import leaves party walls blind): name the facades to open by id, from read_building.');
    return { picked, skippedShort: short.length };
  }
  const picked = [];
  for (const n of names) {
    const f = located.facades.find(x => x.id === n);
    if (!f) fail(`No facade "${n}" on this building. Its facades are: ${ids} (ids come from read_building).`);
    if (!picked.includes(f)) picked.push(f);
  }
  return { picked, skippedShort: 0 };
}

/** The levels a request names (indexes, ground 0, a basement −1); all above ground when none: [{ level, index }]. */
function pickLevels(located, names){
  const all = located.levels.map(n => ({ level: n, index: located.indexOf.get(n.id) }));
  if (names === undefined || names === null) return all.filter(x => x.level.elevation > -EPS);
  if (!Array.isArray(names) || !names.length) fail('levels: a list of level indexes (0 is the ground floor), or leave it out for every level above ground.');
  const picked = [];
  for (const i of names) {
    const found = all.find(x => x.index === i);
    if (!found) fail(`This building has no level ${i}. Its levels: ${all.map(x => x.index).sort((p, q) => p - q).join(', ')} (0 is the ground floor).`);
    if (!picked.includes(found)) picked.push(found);
  }
  return picked.sort((p, q) => p.index - q.index);
}

// ── Levels ──────────────────────────────────────────────────────────────────────────────────────

/**
 * THE LEVELS: their number and heights, ground floor first. `spec`: `{ heights_m: [..] }` (the number of levels is its length)
 * or `{ count }` (heights left to the rule below), and `keep_total_height`: heights scaled so that the walls rise as high as before
 * (the slabs between levels counted). By default the numbers given are what you get (`heights_m`), and a bare `count` keeps the
 * total. Only the levels above ground change; basements stay. Removing a level takes its walls, openings, rooms and stairs; adding one
 * duplicates the top level, with its openings. The roof stays on the top level. `translate(en, fr)` names the levels as the editor does.
 * Returns the account.
 */
export function setLevels(b, spec, translate){
  const hasHeights = Array.isArray(spec.heights_m), hasCount = spec.count !== undefined;
  if (hasHeights === hasCount) fail('levels: give heights_m (one height per level, ground floor first) or count, not both and not neither.');
  const [minH, maxH] = CORRECTION_LIMITS.levelHeight;
  if (hasHeights) {
    within(spec.heights_m.length, CORRECTION_LIMITS.levelCount, 'The number of levels');
    spec.heights_m.forEach((h, k) => {
      if (typeof h !== 'number' || !Number.isFinite(h) || h < minH || h > maxH) fail(`levels.heights_m[${k}]: a level's height must be between ${minH} and ${maxH} m (the application's limits): it is ${h}.`);
    });
  } else within(spec.count, CORRECTION_LIMITS.levelCount, 'levels.count');
  const n = hasHeights ? spec.heights_m.length : spec.count;
  const keep = spec.keep_total_height === undefined ? !hasHeights : !!spec.keep_total_height;

  const start = aboveGround(b);
  if (!start.length) fail('This building has no level above ground to change.');
  const top0 = start[start.length - 1];
  const total0 = top0.elevation + top0.hauteur;   // where the walls end (the roof stands on it)
  const roof = top0.toit ? copyOf(top0.toit) : null;
  const was = { count: start.length, heights_m: start.map(l => l.hauteur) };
  let removed = 0, added = 0, openingsRemoved = 0, openingsAdded = 0;
  const count = () => (b.ouvertures || []).length;
  while (aboveGround(b).length > n) { const t = aboveGround(b).pop(), n0 = count(); supprimerNiveau(b, t.id, translate); openingsRemoved += n0 - count(); removed++; }
  while (aboveGround(b).length < n) {
    const t = aboveGround(b).pop(), n0 = count();
    delete t.toit;
    if (!dupliquerNiveau(b, t.id, translate)) fail('A level could not be added.');
    openingsAdded += count() - n0; added++;
  }
  const lv = aboveGround(b);
  // The roof stays on the top level (the old top's, or none: a flat one).
  const top = lv[lv.length - 1];
  if (roof) top.toit = roof; else delete top.toit;

  let heights;
  if (hasHeights) heights = spec.heights_m.slice();
  else heights = lv.map(l => l.hauteur);
  if (keep) {
    const slabs = lv.slice(1).reduce((t, l) => t + l.dalle, 0);
    const share = hasHeights ? heights : heights.map(() => 1);
    const k = (total0 - slabs) / share.reduce((t, h) => t + h, 0);
    heights = share.map(h => round(h * k, 3));
    heights.forEach((h, i) => {
      if (h < minH - EPS || h > maxH + EPS) fail(`Keeping the total height (${round(total0, 2)} m up to the top of the walls) would make level ${i} ${round(h, 2)} m high, outside the ${minH} to ${maxH} m the application allows: change the number of levels or the heights.`);
    });
  }
  lv.forEach((l, i) => { if (Math.abs(l.hauteur - heights[i]) > EPS) modifierNiveau(b, l.id, { hauteur: heights[i] }); });

  const indexOf = new Map(aboveGround(b).map((l, i) => [l.id, i]));
  const after = aboveGround(b);
  return {
    before: was,
    after: { count: after.length, levels: after.map(l => ({ index: indexOf.get(l.id), name: l.nom, elevation_m: round(l.elevation), height_m: round(l.hauteur, 3) })) },
    total_height_kept: keep, levels_removed: removed, levels_added: added,
    openings_removed: openingsRemoved, openings_added: openingsAdded, roof_moved_to_top: !!roof,
  };
}

// ── Facade finish and roof ──────────────────────────────────────────────────────────────────────

/**
 * THE FACADE FINISH of the whole building: `{ material?, colour? }`: a texture (see textureFor; "none": the plain colour) and/or the tint. A wall with
 * a finish of its own on its outside face loses it (the building's finish is the facade's): the account counts them.
 */
export function setFacadeFinish(b, spec){
  if (spec.material === undefined && spec.colour === undefined) fail('facade: give a material and/or a colour.');
  const texture = spec.material === undefined ? undefined : textureFor(spec.material, USAGE.wall);
  const couleur = spec.colour === undefined ? undefined : colourOf(spec.colour, 'facade.colour');
  const facade = { ...(b.facade || {}) };
  if (texture !== undefined) facade.texture = texture;
  if (couleur !== undefined) facade.couleur = couleur;
  if (texture === null && couleur === undefined) facade.couleur = null;
  b.facade = { texture: facade.texture || null, couleur: facade.couleur || null };
  let cleared = 0;
  for (const m of b.murs || []) if (m.revetement && m.revetement.exterieur) { m.revetement = { ...m.revetement, exterieur: null }; cleared++; }
  return { texture: b.facade.texture, colour: b.facade.couleur, walls_with_own_finish_cleared: cleared };
}

/**
 * THE ROOF of the top level: `{ shape, slope_deg, overhang_m, edge, ridge_turn, covering, colour }`, each optional (what is not given stays).
 * Values out of the editor's bounds are refused, never clamped. `covering` is a roof texture (textureFor; "none": plain colour).
 */
export function setRoof(b, spec){
  const keys = ['shape', 'slope_deg', 'overhang_m', 'edge', 'ridge_turn', 'covering', 'colour'];
  if (!keys.some(k => spec[k] !== undefined)) fail(`roof: give at least one of ${keys.join(', ')}.`);
  const top = aboveGround(b).pop();
  if (!top) fail('This building has no level above ground to carry a roof.');
  const changes = {};
  if (spec.shape !== undefined) {
    if (!TYPES_TOIT.includes(spec.shape)) fail(`roof.shape must be one of ${TYPES_TOIT.join(', ')} (flat, shed, gable, hipped): it is ${JSON.stringify(spec.shape)}.`);
    changes.type = spec.shape;
  }
  if (spec.slope_deg !== undefined) { within(spec.slope_deg, CORRECTION_LIMITS.slope, 'roof.slope_deg', '°'); changes.pente = spec.slope_deg; }
  if (spec.overhang_m !== undefined) { within(spec.overhang_m, CORRECTION_LIMITS.overhang, 'roof.overhang_m', ' m'); changes.debord = spec.overhang_m; }
  if (spec.edge !== undefined) {
    if (!BORDURES_TOIT.includes(spec.edge)) fail(`roof.edge must be one of ${BORDURES_TOIT.join(', ')} (none, parapet, railing): it is ${JSON.stringify(spec.edge)}.`);
    changes.bordure = spec.edge;
  }
  if (spec.ridge_turn !== undefined) {
    if (!Number.isInteger(spec.ridge_turn)) fail('roof.ridge_turn must be an integer from 0 to 3 (quarter turns of the ridge).');
    within(spec.ridge_turn, CORRECTION_LIMITS.ridgeTurn, 'roof.ridge_turn'); changes.sens = spec.ridge_turn;
  }
  if (spec.covering !== undefined || spec.colour !== undefined) {
    const was = toitDuNiveau(top).revetement || { texture: null, couleur: null };
    changes.revetement = {
      texture: spec.covering === undefined ? was.texture || null : textureFor(spec.covering, USAGE.roof),
      couleur: spec.colour === undefined ? (spec.covering !== undefined && !was.couleur ? null : was.couleur || null) : colourOf(spec.colour, 'roof.colour'),
    };
    if (!changes.revetement.texture && !changes.revetement.couleur) changes.revetement = null;
  }
  fixerToit(b, top.id, changes);
  const t = toitDuNiveau(top);
  return { level: aboveGround(b).length - 1, shape: t.type, slope_deg: t.type === 'plat' ? null : round(t.pente, 0), overhang_m: round(t.debord),
    edge: t.bordure, covering: t.revetement ? t.revetement.texture : null, colour: t.revetement ? t.revetement.couleur : null };
}

// ── Openings ────────────────────────────────────────────────────────────────────────────────────

const WINDOW_TYPES = Object.freeze({ window: 'fenetre', bay: 'baie' });
const REASON = Object.freeze({ chevauche: 'overlap', large: 'too_wide', haute: 'too_tall', mur: 'no_wall' });

/** Checks and completes the window request: the opening's fields (editor's names) and how many to lay. */
function windowPlan(spec){
  const w = spec || {};
  const type = w.type === undefined ? 'window' : w.type;
  if (!WINDOW_TYPES[type]) fail(`windows.type must be "window" or "bay" (a tall glazed opening, down to the floor): it is ${JSON.stringify(w.type)}.`);
  const kind = WINDOW_TYPES[type], defaults = DEFAUTS_OUVERTURE[kind];
  if ((w.bays === undefined) === (w.spacing_m === undefined)) fail('windows: give bays (how many on each facade and level) or spacing_m (metres between the axes of two windows), one of them.');
  if (w.bays !== undefined) { if (!Number.isInteger(w.bays)) fail('windows.bays must be an integer.'); within(w.bays, CORRECTION_LIMITS.bays, 'windows.bays'); }
  if (w.spacing_m !== undefined) within(w.spacing_m, CORRECTION_LIMITS.spacing, 'windows.spacing_m', ' m');
  const width = w.width_m === undefined ? defaults.largeur : w.width_m, height = w.height_m === undefined ? defaults.hauteur : w.height_m, sill = w.sill_m === undefined ? defaults.y : w.sill_m;
  within(width, CORRECTION_LIMITS.window.width, 'windows.width_m', ' m'); within(height, CORRECTION_LIMITS.window.height, 'windows.height_m', ' m'); within(sill, CORRECTION_LIMITS.window.sill, 'windows.sill_m', ' m');
  const trim = { surround: false, surroundColour: TRIM_COLOURS.surround, shutters: 'none', shutterColour: TRIM_COLOURS.shutters };
  const wantsTrim = (w.shutters !== undefined && w.shutters !== 'none') || (w.surround !== undefined && w.surround !== 'none');
  if (kind === 'baie' && wantsTrim) fail('A bay (type "bay") takes no shutters and no surround: use type "window" for those.');
  if (w.shutters !== undefined && w.shutters !== 'none') { trim.shutters = w.shutters_closed ? 'closed' : 'open'; trim.shutterColour = colourOf(w.shutters, 'windows.shutters'); }
  else if (w.shutters_closed) fail('windows.shutters_closed needs windows.shutters (a colour).');
  if (w.surround !== undefined && w.surround !== 'none') { trim.surround = true; trim.surroundColour = colourOf(w.surround, 'windows.surround'); }
  const balcony = w.balcony === undefined ? 'none' : w.balcony;
  if (balcony !== 'none' && !BALCONY_KINDS.includes(balcony)) fail(`windows.balcony must be "none", "single" or "running": it is ${JSON.stringify(w.balcony)}.`);
  const railing = w.railing === undefined ? 'bars' : w.railing;
  if (!RAILINGS.includes(railing)) fail(`windows.railing must be one of ${RAILINGS.join(', ')}: it is ${JSON.stringify(w.railing)}.`);
  if (balcony === 'none' && (w.railing !== undefined || w.railing_colour !== undefined)) fail('windows.railing and railing_colour need windows.balcony ("single" or "running").');
  const railingColour = w.railing_colour === undefined ? RAILING_COLOURS[railing] : colourOf(w.railing_colour, 'windows.railing_colour');
  const skip = new Set(w.skip_bays || []);
  for (const s of skip) if (!Number.isInteger(s) || s < 1) fail('windows.skip_bays: bay numbers from 1, counted from the left of the facade as seen from outside.');
  return { kind, type, width, height, sill, trim, balcony: { kind: balcony, depth: BALCONY.depth, railing, colour: railingColour }, skip, bays: w.bays, spacing: w.spacing_m };
}

const wallLength = (m) => Math.hypot(m.b.x - m.a.x, m.b.z - m.a.z);
/** Does the wall `m` (standing over the facade `g`'s ground wall) run from the viewer's left to the viewer's right, seen from outside? */
const runsRight = (m, g) => (Math.hypot(m.a.x - g.wall.a.x, m.a.z - g.wall.a.z) < 0.05 ? g.rightward : !g.rightward);

/** Lays one wall's windows (the plan's), replacing its windows and bays, keeping its doors. Returns what happened. */
function layWindows(b, m, g, plan, level){
  const L = wallLength(m);
  const before = (b.ouvertures || []).length;
  b.ouvertures = (b.ouvertures || []).filter(o => !(o.murId === m.id && (o.type === 'fenetre' || o.type === 'baie')));
  const replaced = before - b.ouvertures.length;
  const count = plan.bays !== undefined ? plan.bays : Math.max(0, Math.floor((L - 0.6) / plan.spacing));
  const out = { replaced, laid: 0, refused: {}, clamped: 0, skipped_bays: 0, balconies: 0, balconies_refused: 0, axis_spacing_m: count ? round(L / count) : null, bays: count };
  // m runs from the viewer's left to right (seen from outside) when g does and they run the same way, or neither.
  const mRight = runsRight(m, g);
  for (let i = 0; i < count; i++) {
    const number = mRight ? i + 1 : count - i;
    if (plan.skip.has(number)) { out.skipped_bays++; continue; }
    const r = { type: plan.kind, largeur: plan.width, hauteur: plan.height, y: plan.sill, ...trimFields(plan.trim, plan.kind) };
    const res = ajouterOuverture(b, m.id, (i + 0.5) / count, r);
    if (!res.ouverture) { const k = REASON[res.erreur] || res.erreur; out.refused[k] = (out.refused[k] || 0) + 1; continue; }
    out.laid++;
    if (res.ouverture.hauteur < plan.height - 1e-6) out.clamped++;
    if (plan.balcony.kind !== 'none') {
      if (balconyAllowed(b, res.ouverture, level) && modifierOuverture(b, res.ouverture.id, withBalcony(res.ouverture, plan.balcony)).ok) out.balconies++;
      else out.balconies_refused++;
    }
  }
  return out;
}

/** Checks and completes the door request. */
function doorPlan(spec){
  const d = spec;
  const defaults = DEFAUTS_OUVERTURE.porte;
  if ((d.bay === undefined) === (d.from_left_m === undefined)) fail('door: say where with bay (its number from 1, counted from the left of the facade seen from outside, as read_building numbers them) or from_left_m (metres from the left end), one of them.');
  if (d.bay !== undefined) { if (!Number.isInteger(d.bay) || d.bay < 1) fail('door.bay must be an integer from 1.'); }
  if (d.from_left_m !== undefined) within(d.from_left_m, [0, 1000], 'door.from_left_m', ' m');
  const width = d.width_m === undefined ? defaults.largeur : d.width_m, height = d.height_m === undefined ? defaults.hauteur : d.height_m;
  within(width, CORRECTION_LIMITS.door.width, 'door.width_m', ' m'); within(height, CORRECTION_LIMITS.door.height, 'door.height_m', ' m');
  const leaves = d.leaves === undefined ? 1 : d.leaves;
  if (leaves !== 1 && leaves !== 2) fail('door.leaves must be 1 or 2.');
  const trim = { surround: false, surroundColour: TRIM_COLOURS.surround, shutters: 'none', shutterColour: TRIM_COLOURS.shutters };
  if (d.surround !== undefined && d.surround !== 'none') { trim.surround = true; trim.surroundColour = colourOf(d.surround, 'door.surround'); }
  if (d.level !== undefined && !Number.isInteger(d.level)) fail('door.level must be an integer (0 is the ground floor).');
  return { bay: d.bay, fromLeft: d.from_left_m, width, height, glazed: !!d.glazed, leaves, trim, level: d.level === undefined ? 0 : d.level, replaceOthers: !!d.replace_other_doors };
}

/**
 * THE DOOR of one facade. Its place: a bay number (as read_building numbers them BEFORE this call: `located`) or metres from the facade's left end.
 * What stands where it goes (windows, bays, other doors) gives way; the other doors of the building are kept unless `replace_other_doors`.
 * Throws when the door cannot be laid (the wall is too short, the level has no wall there, the bay does not exist).
 */
function layDoor(b, located, facade, plan){
  const level = located.levels.find(n => located.indexOf.get(n.id) === plan.level);
  if (!level) fail(`door.level: this building has no level ${plan.level}.`);
  const m = wallOver(b, level, facade.wall);
  if (!m) fail(`The level ${plan.level} has no wall over ${facade.id}: the door cannot go there.`);
  const L = wallLength(m);
  const items = located.items.get(facade.id);
  let fromLeft = plan.fromLeft;
  if (plan.bay !== undefined) {
    const bays = bayNumbering(items.map(i => i.from_left_m));
    if (plan.bay > bays.count) fail(`${facade.id} has ${bays.count} bay${bays.count === 1 ? '' : 's'}${bays.count ? '' : ' (no opening)'}: bay ${plan.bay} does not exist. Give from_left_m (metres from its left end, ${round(facade.length)} m long) instead.`);
    const here = items.filter(i => bays.of(i.from_left_m) === plan.bay);
    const low = here.filter(i => i.level.id === located.ground.id);
    const pick = low.length ? low : here;
    fromLeft = round(pick.reduce((t, i) => t + i.from_left_m, 0) / pick.length);
  }
  if (fromLeft > facade.length + EPS) fail(`door.from_left_m ${fromLeft} is beyond the end of ${facade.id} (${round(facade.length)} m long).`);
  const mRight = runsRight(m, facade);
  const along = mRight ? fromLeft : L - fromLeft;
  // Where the door really stands (a wall's end needs masonry), and what stands there.
  const lo = MARGE_OUVERTURE + plan.width / 2, hi = L - MARGE_OUVERTURE - plan.width / 2;
  if (hi < lo) fail(`${facade.id} is ${round(L)} m long: a door ${plan.width} m wide does not fit.`);
  const c = Math.min(hi, Math.max(lo, along));
  const gone = [];
  b.ouvertures = (b.ouvertures || []).filter(o => {
    if (o.murId !== m.id) return true;
    const oc = o.le * L, hit = c - plan.width / 2 - MARGE_OUVERTURE < oc + o.largeur / 2 && c + plan.width / 2 + MARGE_OUVERTURE > oc - o.largeur / 2;
    if (hit) gone.push(o.type);
    return !hit;
  });
  let othersRemoved = 0;
  if (plan.replaceOthers) {
    const doors = new Set(located.facades.flatMap(f => located.items.get(f.id)).filter(i => i.op.type === 'porte').map(i => i.op.id));
    const n0 = b.ouvertures.length;
    b.ouvertures = b.ouvertures.filter(o => !(doors.has(o.id) && o.type === 'porte'));
    othersRemoved = n0 - b.ouvertures.length;
  }
  const r = { type: 'porte', largeur: plan.width, hauteur: plan.height, y: 0, vitre: plan.glazed, battants: plan.leaves, ...trimFields(plan.trim, 'porte') };
  const res = ajouterOuverture(b, m.id, c / L, r);
  if (!res.ouverture) fail(`The door could not be laid on ${facade.id}: ${REASON[res.erreur] || res.erreur}.`);
  const kept = located.facades.flatMap(f => located.items.get(f.id)).filter(i => i.op.type === 'porte' && b.ouvertures.some(o => o.id === i.op.id)).length;
  return { facade: facade.id, level: plan.level, from_left_m: round(mRight ? c : L - c), width_m: plan.width, height_m: plan.height, glazed: plan.glazed, leaves: plan.leaves,
    removed_in_the_way: gone.reduce((o, t) => ({ ...o, [t]: (o[t] || 0) + 1 }), {}), other_doors_removed: othersRemoved, other_doors_kept: kept };
}

/**
 * THE OPENINGS: `{ facades: [..], levels?: [..], windows?, door?, blind? }` (see set_openings). `blind` removes every opening of the
 * facades on the levels; else `windows` are laid (replacing the windows and bays of each wall, keeping its doors) and then the
 * `door`, which makes room for itself. A facade's wall on a level is the one over its ground wall. Returns the account.
 */
export function setOpenings(b, request){
  const { facades: names, levels: levelNames, windows, door, blind } = request;
  if (!windows && !door && !blind) fail('Say what to do: windows (lay windows), door, or blind: true (remove every opening of the facades).');
  if (blind && (windows || door)) fail('blind: true removes every opening: it cannot go with windows or door in one call. Make the call for the blind facades alone.');
  const located = locateFacades(b);
  if (!located.ground) fail('This building has no level.');
  const { picked, skippedShort } = pickFacades(located, names);
  if (door && picked.length !== 1) fail('door: name exactly one facade (its id, like "f2"): a door is laid on one facade.');
  const levels = pickLevels(located, levelNames);
  const winPlan = windows ? windowPlan(windows) : null;
  const doorP = door ? doorPlan(door) : null;
  if (winPlan && winPlan.balcony.kind !== 'none' && !levels.some(x => x.index >= 1)) fail('A balcony goes on an upper level (not the ground floor): name levels from 1 up.');
  const account = { facades: [], skipped_short_facades: skippedShort, totals: { laid: 0, refused: 0, replaced: 0, removed: 0 } };
  for (const f of picked) {
    const entry = { id: f.id, levels: [] };
    for (const { level, index } of levels) {
      const m = wallOver(b, level, f.wall);
      if (!m) { entry.levels.push({ level: index, no_wall: true }); continue; }
      if (blind) {
        const n0 = b.ouvertures.length;
        const byType = {};
        b.ouvertures = b.ouvertures.filter(o => { if (o.murId !== m.id) return true; byType[o.type] = (byType[o.type] || 0) + 1; return false; });
        entry.levels.push({ level: index, removed: n0 - b.ouvertures.length, removed_by_type: byType });
        account.totals.removed += n0 - b.ouvertures.length;
      } else if (winPlan) {
        const r = layWindows(b, m, f, winPlan, level);
        entry.levels.push({ level: index, ...r });
        account.totals.laid += r.laid; account.totals.replaced += r.replaced;
        account.totals.refused += Object.values(r.refused).reduce((t, v) => t + v, 0);
      }
    }
    account.facades.push(entry);
  }
  if (doorP) account.door = layDoor(b, located, picked[0], doorP);
  return account;
}

// ── The whole correction ────────────────────────────────────────────────────────────────────────

/** Puts `copy`'s fields into `live`, in place (the building keeps its identity). */
function swapInPlace(live, copy){
  for (const k of Object.keys(live)) if (!(k in copy)) delete live[k];
  Object.assign(live, copy);
}

/**
 * Corrects the building `live` (a `batiment`): `request` = { levels?, openings?, facade?, roof? } in that order (volumes, openings, finishes, roofs,
 * the order that loses no work). Works on a copy; `live` is changed, in place, only when every part is valid. Returns
 * { changed, account: { levels?, openings?, facade?, roof? } }. Throws a CorrectionError, `live` untouched.
 */
export function correctBuilding(live, request, { translate = (en) => en } = {}){
  const b = copyOf(live);
  const account = {};
  if (request.levels) account.levels = setLevels(b, request.levels, translate);
  if (request.openings) account.openings = setOpenings(b, request.openings);
  if (request.facade) account.facade = setFacadeFinish(b, request.facade);
  if (request.roof) account.roof = setRoof(b, request.roof);
  const changed = JSON.stringify(b) !== JSON.stringify(live);
  if (changed) swapInPlace(live, b);
  return { changed, account };
}
