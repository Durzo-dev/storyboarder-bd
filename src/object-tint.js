/**
 * src/object-tint.js: THE TINT OF A BUILT-IN OBJECT. Pure.
 *
 * A built-in object (a car, a table, a parasol) paints its main material with the Element's `color`; the
 * others keep fixed colours (a tree stays green, a stone cross grey), and a wall, a door or a window is
 * dressed by its building. This module says which is which, what tint an object shows, and what its
 * window writes back.
 */
import { FIXED_COLOR } from './constants.js';

/**
 * The built-in objects whose rig uses the colour it is given. A test reads src/rig3d.js and keeps this
 * list equal to what the rigs do, less the walls and their openings: a new tinted object joins it, or the
 * test fails.
 */
export const TINTED_OBJECT_TYPES = Object.freeze([
  'voiture', 'velo', 'table', 'chaise', 'etagere', 'armoire', 'canape', 'bureau', 'lit',
  'escalier', 'baie_vitree',
  'oiseau', 'lezard', 'loup', 'griffon', 'singe',
  'piscine', 'barbecue', 'panneau_signalisation', 'banc', 'poubelle', 'abribus', 'parasol',
  'banc_eglise',
]);

export function isTintedObjectType(objType){
  return TINTED_OBJECT_TYPES.includes(objType);
}

/** The tint an object shows: its own colour, else the one every object starts with. */
export function tintOf(obj){
  const c = obj && obj.color;
  return (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) ? c.toLowerCase() : FIXED_COLOR.toLowerCase();
}

/**
 * What saving the window writes in `color`: the chosen tint, or `undefined` (write nothing) when the type
 * takes no tint or the tint is the one already shown. An object never given a colour keeps none.
 */
export function tintToSave(obj, objType, chosen){
  if (!isTintedObjectType(objType)) return undefined;
  if (typeof chosen !== 'string' || !/^#[0-9a-f]{6}$/i.test(chosen)) return undefined;
  return chosen.toLowerCase() === tintOf(obj) ? undefined : chosen.toLowerCase();
}
