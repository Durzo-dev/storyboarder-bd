/**
 * src/object-group.js: A GROUP OF OBJECTS handled as one (a café terrace: its tables, chairs and parasols). Pure.
 *
 * Two saved fields on each member: `groupId` (the group it belongs to) and `groupLabel` (the group's name, the
 * same on every member). Nothing else is saved: a group has no object of its own, it is the set of the objects
 * that carry its id. It is NOT a Room (`pieceId`): no walls, no floor, no building computed from it.
 *
 * The group's id starts with its kind (`terrace:…`), which only chooses the words of its menu.
 *
 * The decisions are here (who belongs, where each member goes when the group is moved or turned); the list of
 * Elements (sidebar.js) and the gestures (events.js) call them.
 */

/** The kinds of group, and the id each one's groups start with. */
export const GROUP_KINDS = Object.freeze(['terrace', 'set']);

/** A new group's id of `kind`, from a unique `seed` (an object's id). Throws on an unknown kind. */
export function groupIdOf(kind, seed){
  if (!GROUP_KINDS.includes(kind)) throw new Error(`object-group: unknown kind "${kind}"`);
  return `${kind}:${seed}`;
}

/** The members of a group among `objects`. */
export function groupMembers(objects, groupId){
  return groupId ? (objects || []).filter(o => o && o.groupId === groupId) : [];
}

/** The groups among `objects`, in the order of their first member: [{ id, label, members }]. */
export function groupsOf(objects){
  const groups = new Map();
  for (const o of objects || []) {
    if (!o || !o.groupId) continue;
    if (!groups.has(o.groupId)) groups.set(o.groupId, { id: o.groupId, label: o.groupLabel || '', members: [] });
    groups.get(o.groupId).members.push(o);
  }
  return [...groups.values()];
}

/** Where each member stands and faces before a gesture: [{ id, x, z, rotY }] (world metres, radians). */
export function groupOrigins(members){
  return members.filter(o => Number.isFinite(o.wxFloor) && Number.isFinite(o.wzFloor))
    .map(o => ({ id: o.id, x: o.wxFloor, z: o.wzFloor, rotY: Number(o.rotY) || 0 }));
}

/** The middle of a group (the mean of its members' places), or null for an empty one. */
export function groupCentre(origins){
  if (!origins.length) return null;
  let x = 0, z = 0;
  for (const o of origins) { x += o.x / origins.length; z += o.z / origins.length; }
  return { x, z };
}

/** The members' places once the group is moved by (dx, dz): always from the origins (no drift). */
export function movedGroup(origins, dx, dz){
  return origins.map(o => ({ id: o.id, x: o.x + dx, z: o.z + dz, rotY: o.rotY }));
}

/**
 * The members' places once the group is turned by `angle` (radians) about its middle: each one goes round the
 * middle and turns on itself by the same angle, so the terrace keeps its shape. The sign is `rotY`'s: an object
 * whose `rotY` is θ looks along (sin θ, cos θ) in (x, z).
 */
export function turnedGroup(origins, angle){
  const c = groupCentre(origins);
  if (!c) return [];
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return origins.map(o => {
    const x = o.x - c.x, z = o.z - c.z;
    return { id: o.id, x: c.x + x * cos + z * sin, z: c.z - x * sin + z * cos, rotY: o.rotY + angle };
  });
}

/** Takes a group apart, in place: its members stay where they are, plain objects again. Returns how many. */
export function dissolveGroup(objects, groupId){
  const members = groupMembers(objects, groupId);
  for (const o of members) { delete o.groupId; delete o.groupLabel; }
  return members.length;
}

/** The name of a terrace's group: « Terrace, <café> », or « Terrace » when OSM names no café. */
export function terraceLabel(cafe, lang = 'fr'){
  const word = lang === 'en' ? 'Terrace' : 'Terrasse';
  return cafe ? `${word}, ${cafe}` : word;
}
