/**
 * @file new-object.js
 * A NEW BUILT-IN OBJECT of the « Add » menu, as the application makes it: its real size (OBJECT_REAL_HEIGHT_M) and aspect
 * (OBJECT_ASPECT_RATIOS), its fields (rotations, tint, magnet, home Panel), a name no object of the Panel bears yet.
 * Shared by « Add » (events.js), the import of a real place (real-place-lay.js, which places it in the world itself) and
 * the AI's `add_object` (mcp-scene-tools.js): one decision, one source.
 */

import {
  OBJECT_ASPECT_RATIOS, OBJECT_3D_W, OBJECT_3D_H, OBJECT_REAL_HEIGHT_M, PERSONA_REAL_HEIGHT_M, WALL_PX_PER_UNIT_3D, WALL_TYPES, FIXED_COLOR,
} from './constants.js';
import { OBJ_TYPE_LUMIERE, champsLumierePosee3D } from './light-source-3d.js';
import { groundMagnetEligible } from './scene3d.js';
import { libelleTypeObjet3D, clamp } from './utils.js';
import { uniqueDefaultName } from './draw.js';
import { newId, tr } from './state.js';

/**
 * A new built-in Object (`objType`) for `panel`, at its real size, centred in it: the fields every Object gets, not yet in
 * the Page (`page`: the Scene's width, height and objects). A Light's size is not OBJECT_REAL_HEIGHT_M's: it comes from
 * `champsLumierePosee3D`, which also gives its own fields.
 */
export function newBuiltInObject(panel, page, objType){
  // The default box respects the object's real aspect ratio when known, else the objects' landscape render format
  // (OBJECT_3D_W/H): without it the rendered image would be stretched in its box.
  const aspect = OBJECT_ASPECT_RATIOS[objType] || (OBJECT_3D_W / OBJECT_3D_H);
  const realH = objType === OBJ_TYPE_LUMIERE
    ? champsLumierePosee3D().realHeightFloor
    : (OBJECT_REAL_HEIGHT_M[objType] || (PERSONA_REAL_HEIGHT_M * 0.6));
  // Always real size: the 2D size derives from the real height, not from the Panel's.
  const h = clamp(realH * WALL_PX_PER_UNIT_3D, 2, page.h * 0.95);
  // A Wall's default width is its LENGTH (no typical value): it keeps the Panel-relative calibration.
  const w = WALL_TYPES.includes(objType) ? clamp(panel.w * 0.4, 30, 120) : clamp(h * aspect, 2, page.w * 0.95);
  const x = clamp(panel.x + panel.w / 2 - w / 2, 0, page.w - w);
  const y = clamp(panel.y + panel.h / 2 - h / 2, 0, page.h - h);
  // `homePanelId`: the Panel this addition targets, the safety net of findOwningPanel.
  const obj = {
    id: newId(), type: 'objet3d', objType, x, y, w, h, baseW: w, baseH: h, z: 0,
    name: uniqueDefaultName(panel, page, libelleTypeObjet3D(objType, tr) || tr('Object', 'Objet')),
    rotX: 0, rotY: 0, rotZ: 0, color: FIXED_COLOR, homePanelId: panel.id,
  };
  // `realHeightFloor`: the real size in metres, the 3D renderer's source of truth.
  if (!WALL_TYPES.includes(objType)) obj.realHeightFloor = realH;
  // A light source: the common shape above, plus what belongs to it alone (colour, intensity, range, sphere).
  if (objType === OBJ_TYPE_LUMIERE) Object.assign(obj, champsLumierePosee3D());
  // Magnetised to the ground by default, a Wall excepted (no notion of resting) and an Opening (it magnetises to its Wall).
  if (groundMagnetEligible(obj)) obj.magnetGround = true;
  // An open Door opens to the left at 76°, an open Window at 58° (editable in their windows).
  if (objType === 'porte_ouverte') { obj.doorState = 'gauche'; obj.doorAngle = 76; }
  if (objType === 'fenetre_ouverte') { obj.windowState = 'gauche'; obj.windowAngle = 58; }
  return obj;
}
