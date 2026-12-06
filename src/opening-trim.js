/**
 * src/opening-trim.js: THE TRIM OF AN OPENING, what dresses it on the facade: a surround (windows and doors),
 * shutters (windows: none, open, closed), each with its colour. Pure.
 *
 * Saved on the opening, in fields that existed before the editor could set them (an imported facade wrote them):
 * `encadrement` (true, or the surround's colour), `volets` (true: the window has shutters), `couleurVolets`; and
 * `voletsFermes` (true: they are closed, over the glass). Absent: nothing.
 *
 * The decisions are here (what a trim is, which openings take one, what « Apply » changes); the editor's form
 * (batiment-editeur-ui.js) and the drawing (batiment-3d.js) call them.
 */
import { formesDesPieces } from './batiment-pieces.js';
import { pieceDevantLaFace } from './batiment-revetements.js';

/** The shutters' states, in the order of the form. */
export const SHUTTER_STATES = Object.freeze(['none', 'open', 'closed']);
/** The colours of a trim that names none: a pale stone, a grey blue. */
export const TRIM_COLOURS = Object.freeze({ surround: '#e6dccb', shutters: '#5d7a8c' });
/** The openings that may have a surround, and those that may have shutters. */
const WITH_SURROUND = ['fenetre', 'porte'], WITH_SHUTTERS = ['fenetre'];

export const takesSurround = (type) => WITH_SURROUND.includes(type);
export const takesShutters = (type) => WITH_SHUTTERS.includes(type);

/**
 * The trim of an opening, read from its fields: { surround, surroundColour, shutters, shutterColour }
 * (`shutters`: one of SHUTTER_STATES). What its type cannot have is absent from it (a door's shutters).
 */
export function trimOf(o){
  const type = o && o.type;
  const surround = takesSurround(type) && !!o.encadrement;
  const shutters = takesShutters(type) && o.volets ? (o.voletsFermes ? 'closed' : 'open') : 'none';
  return {
    surround,
    surroundColour: typeof (o && o.encadrement) === 'string' ? o.encadrement : TRIM_COLOURS.surround,
    shutters,
    shutterColour: (o && typeof o.couleurVolets === 'string' && o.couleurVolets) || TRIM_COLOURS.shutters,
  };
}

/**
 * The fields that write `trim` on an opening of `type` (to merge into it): every one of them, so that a trim
 * taken off is taken off (`encadrement: false`, `volets: false`). Throws on an unknown state of the shutters.
 */
export function trimFields(trim, type){
  if (!SHUTTER_STATES.includes(trim.shutters)) throw new Error(`opening-trim: unknown shutters "${trim.shutters}"`);
  const fields = {};
  if (takesSurround(type)) fields.encadrement = trim.surround ? (trim.surroundColour || TRIM_COLOURS.surround) : false;
  if (takesShutters(type)) {
    fields.volets = trim.shutters !== 'none';
    fields.voletsFermes = trim.shutters === 'closed';
    fields.couleurVolets = trim.shutterColour || TRIM_COLOURS.shutters;
  }
  return fields;
}

/**
 * Which side of its wall an opening looks out from: +1 or -1 along the wall's local z (the normal (-u.z, u.x) of
 * its direction u), the side with no room in front of it; 0 for an opening between two rooms (an inside door).
 * A wall with no room on either side looks out on +1. `shapes`: the level's rooms (formesDesPieces), given by
 * who already has them.
 */
export function outsideOf(batiment, o, shapes = null){
  const mur = (batiment.murs || []).find(m => m.id === o.murId);
  if (!mur) return 0;
  const formes = shapes || formesDesPieces(batiment, mur.niveauId);
  const L = Math.hypot(mur.b.x - mur.a.x, mur.b.z - mur.a.z) || 1, u = { x: (mur.b.x - mur.a.x) / L, z: (mur.b.z - mur.a.z) / L };
  const middle = { x: mur.a.x + u.x * o.le * L, z: mur.a.z + u.z * o.le * L };
  const reach = mur.epaisseur / 2 + 0.05;
  const plus = pieceDevantLaFace(formes, middle, { x: -u.z, z: u.x }, reach), minus = pieceDevantLaFace(formes, middle, { x: u.z, z: -u.x }, reach);
  if (plus && minus) return 0;
  return plus ? -1 : 1;
}

/**
 * « APPLY »: the trim given to every opening of the facade, in place: those of the level `niveauId`, or of the
 * whole building (null). An opening takes what its type can have (a door: the surround; a window: both); an
 * opening between two rooms is left as it is, and so is a passage or a bay. Returns how many were changed.
 */
export function applyTrim(batiment, trim, niveauId = null){
  const levelOf = new Map((batiment.murs || []).map(m => [m.id, m.niveauId]));
  const shapes = new Map();
  let n = 0;
  for (const o of batiment.ouvertures || []) {
    const level = levelOf.get(o.murId);
    if (level === undefined || (niveauId !== null && level !== niveauId)) continue;
    if (!takesSurround(o.type) && !takesShutters(o.type)) continue;
    if (!shapes.has(level)) shapes.set(level, formesDesPieces(batiment, level));
    if (outsideOf(batiment, o, shapes.get(level)) === 0) continue;
    const fields = trimFields(trim, o.type);
    if (Object.keys(fields).every(k => o[k] === fields[k] || (!o[k] && !fields[k]))) continue;
    Object.assign(o, fields);
    n++;
  }
  return n;
}

/** A surround's width (m), and the least width of an open shutter's leaf: narrower, it is not drawn. */
export const SURROUND_WIDTH = 0.12;
export const SHUTTER_LEAF_MIN = 0.1;
/** What a leaf leaves free at its end (m): 1 cm from its window, 1 cm more, so that two leaves that meet show a joint. */
const LEAF_CLEARANCE = 0.02;
const openShutters = (o) => !!(o && o.type === 'fenetre' && o.volets && !o.voletsFermes);

/**
 * THE WIDTHS OF A WINDOW'S OPEN SHUTTERS, leaf by leaf: `{ before, after }` (m; towards the wall's end `a`, towards
 * `b`). Half the window each, when there is room: a leaf stops at the wall's end and at the next opening of the
 * wall (its surround with it), and two windows that both have open shutters share what is between them. They
 * overlapped between windows closer than a window's width (seen); a leaf under SHUTTER_LEAF_MIN is none (0).
 */
export function shutterLeaves(batiment, o){
  const mur = (batiment.murs || []).find(m => m.id === o.murId);
  if (!mur || !openShutters(o)) return { before: 0, after: 0 };
  const L = Math.hypot(mur.b.x - mur.a.x, mur.b.z - mur.a.z);
  const edges = (x) => { const c = x.le * L, half = x.largeur / 2 + (x.encadrement ? SURROUND_WIDTH : 0); return [c - half, c + half]; };
  const [from, to] = edges(o);
  let before = from, after = L - to;
  for (const x of batiment.ouvertures || []) {
    if (x === o || x.murId !== o.murId) continue;
    const [f, t] = edges(x), shared = openShutters(x) ? 2 : 1;
    if (t <= from + 1e-9) before = Math.min(before, (from - t) / shared);
    else if (f >= to - 1e-9) after = Math.min(after, (f - to) / shared);
  }
  const leaf = (room) => { const w = Math.min(o.largeur / 2, room - LEAF_CLEARANCE); return w >= SHUTTER_LEAF_MIN ? Math.round(w * 1000) / 1000 : 0; };
  return { before: leaf(before), after: leaf(after) };
}
