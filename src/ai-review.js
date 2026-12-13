/**
 * @file ai-review.js
 * WHAT THE REVIEW OF THE AI'S CHANGES SAYS AND SHOWS (ai-review-ui.js draws it; docs/en/mcp.md, « A change by
 * the AI »). PURE: no DOM, no application state. Texts come through `tr(en, fr)`.
 */

/**
 * The key a change is grouped by: its `group` (the object's name), and for a change of ONE object that object
 * too, so that two buildings with the same name (« Building », unnamed) stay two groups.
 */
function groupKey(change){
  const ids = change.objectIds || [];
  return ids.length === 1 ? `${change.group}\u0000${ids[0]}` : String(change.group);
}

/**
 * The window's list: the changes grouped (groupKey) in call order. A group appears where its first change
 * appears; later changes of the same group join it. Returns [{ key, group, changes }].
 */
export function reviewGroups(changes){
  const groups = [];
  const byKey = new Map();
  for (const c of changes || []) {
    const key = groupKey(c);
    let g = byKey.get(key);
    if (!g) { g = { key, group: c.group, changes: [] }; byKey.set(key, g); groups.push(g); }
    g.changes.push(c);
  }
  return groups;
}

/** Is the banner shown? In the Scene editor, when the Scene being edited has at least one change. */
export function bannerShown(editingSceneId, count){
  return !!editingSceneId && count > 0;
}

/** The banner's sentence: « Your AI changed this Scene: 3 changes to review ». */
export function bannerText(count, tr){
  return count === 1
    ? tr('Your AI changed this Scene: 1 change to review', 'Votre IA a modifié cette Scène : 1 changement à revoir')
    : tr(`Your AI changed this Scene: ${count} changes to review`, `Votre IA a modifié cette Scène : ${count} changements à revoir`);
}

/** French agrees in the singular for 0 and 1. */
const frPlural = (n, one, many) => (n <= 1 ? one : many);

/**
 * The footer's line, from `counts` ({ kept, refused, downloads }): « 4 gardés, 2 refusés · 1 téléchargement du
 * store à supprimer · rien n'est défait avant « Valider » ». The downloads part only when there are some, the
 * last part only when something is refused.
 */
export function countsText({ kept = 0, refused = 0, downloads = 0 } = {}, tr){
  const parts = [tr(`${kept} kept, ${refused} refused`,
    `${kept} ${frPlural(kept, 'gardé', 'gardés')}, ${refused} ${frPlural(refused, 'refusé', 'refusés')}`)];
  if (downloads > 0) {
    parts.push(tr(`${downloads} store ${downloads === 1 ? 'download' : 'downloads'} to delete`,
      `${downloads} ${frPlural(downloads, 'téléchargement', 'téléchargements')} du store à supprimer`));
  }
  if (refused > 0) parts.push(tr('nothing is undone before « Validate »', 'rien n\'est défait avant « Valider »'));
  return parts.join(' · ');
}

/** The footer's second button: « Keep all » once every change is refused, else « Refuse all ». */
export function allButton(changes){
  const list = changes || [];
  return list.length > 0 && list.every(c => c.refused) ? 'keep' : 'refuse';
}

/** What the changed objects are, for the cascade's sentence: 'building' (one building), 'object' or 'objects'. */
export function subjectOf(change, objects){
  const ids = (change && change.objectIds) || [];
  if (ids.length !== 1) return 'objects';
  const o = (objects || []).find(x => x.id === ids[0]);
  return o && (o.objType === 'batiment' || o.batiment) ? 'building' : 'object';
}

/**
 * The sentence under the images after a row's button: `refused`, the mark just given; `changed`, how many
 * marks it changed (more than one: the cascade went on); `subject`, subjectOf's answer.
 */
export function markNote({ refused, changed, subject }, tr){
  if (changed > 1) {
    const [en, fr] = subject === 'building' ? ['the same building', 'du même bâtiment']
      : subject === 'object' ? ['the same object', 'du même objet'] : ['the same objects', 'des mêmes objets'];
    return refused
      ? tr(`The later changes to ${en} started from this one: they are refused with it.`,
        `Les changements suivants ${fr} partaient de celui-ci : ils sont refusés avec lui.`)
      : tr(`This change started from the earlier ones to ${en}: they are kept with it.`,
        `Ce changement partait des précédents ${fr} : ils sont gardés avec lui.`);
  }
  if (changed < 1) return '';
  return refused
    ? tr('Refused. Click « Keep » to take it back.', 'Refusé. Un clic sur « Garder » le reprend.')
    : tr('Kept again.', 'Gardé de nouveau.');
}

/** A change's image as an image source, or null (no image: a placeholder shows). */
export function imageSource(image){
  return image && image.data && image.mimeType ? `data:${image.mimeType};base64,${image.data}` : null;
}

/** Which row's images show: the one asked if it is still listed, else the first, else none. */
export function shownChange(changes, wanted){
  const list = changes || [];
  if (wanted != null && list.some(c => c.id === wanted)) return wanted;
  return list.length ? list[0].id : null;
}
