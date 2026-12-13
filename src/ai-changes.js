/**
 * @file ai-changes.js
 * THE JOURNAL OF AN AI'S CHANGES TO ONE SCENE (docs/en/mcp.md, « A change by the AI »). PURE: no DOM, no
 * application state, no three.js.
 *
 * Every call of a writing tool is applied at once (the AI sees its result) and noted here as one change: the
 * Scene objects it touched, each one's state before and after, its label, the downloads it put to use, and two
 * images. The user reviews the changes at the end: refusing one is a MARK, nothing moves in the Scene before
 * « Validate », which then gives back, for each object, the state to restore, and the downloads to delete.
 *
 * Two rules hold the journal:
 *   - THE CASCADE, PER OBJECT, BOTH WAYS. A change was made on top of the earlier changes of the objects it
 *     touched: refusing it refuses every LATER change sharing an object with it (transitively), keeping it
 *     again keeps every EARLIER change sharing an object with it (transitively). So a kept change never stands
 *     on a refused one, and restoring an object is always going back to one state the AI left it in.
 *   - TRUE TO UNDO. Each change remembers the depth of the undo stack its call pushed (`depth`, counted from
 *     the start of the session, never reused). After Ctrl+Z, `reconcile(depth)` drops every change deeper than
 *     the stack now is: the journal never lists a change that is no longer in the Scene. A validation that
 *     pushed an undo step is kept aside (`archive`): undoing it brings its changes, and their marks, back.
 */

import { ToolError } from './mcp-protocol.js';

/** What an AI may download for a Scene. */
export const DOWNLOAD_KINDS = Object.freeze(['texture', 'model']);

const copy = (v) => (v === null || v === undefined ? null : JSON.parse(JSON.stringify(v)));
const downloadKey = (d) => `${d.kind}:${d.id}`;
const isText = (s) => typeof s === 'string' && s.trim().length > 0;

function checkDownload(d){
  if (!d || !DOWNLOAD_KINDS.includes(d.kind) || !isText(d.id)) throw new Error(`A download is { kind: ${DOWNLOAD_KINDS.join('|')}, id }: ${JSON.stringify(d)}`);
}

/** Refuses a change that could not be reviewed or restored, before anything is written. */
function checkChange(c, lastDepth){
  if (!c || !c.label || !isText(c.label.en) || !isText(c.label.fr)) throw new Error('A change needs a label in English and in French.');
  if (!isText(c.group)) throw new Error('A change needs the group it shows under (the object\'s name).');
  const ids = c.objects && typeof c.objects === 'object' ? Object.keys(c.objects) : [];
  if (!ids.length) throw new Error('A change touches at least one object.');
  for (const id of ids) {
    const s = c.objects[id];
    if (!s || !('before' in s) || !('after' in s)) throw new Error(`Object ${id}: give its state before and after (null: absent).`);
    if (s.before === null && s.after === null) throw new Error(`Object ${id}: absent before and after.`);
  }
  (c.downloads || []).forEach(checkDownload);
  if (!Number.isInteger(c.depth) || c.depth <= lastDepth) throw new Error(`A change's undo depth must be an integer deeper than the last one (${lastDepth}): ${c.depth}.`);
}

/**
 * A new, empty journal for one Scene. Its methods:
 *   - record({ label: { en, fr }, group, objects: { [id]: { before, after } }, downloads: [{ kind, id }],
 *     images: { before, after }, depth }): notes a change, KEPT; states are deep-copied (`null` before: the
 *     change created the object; `null` after: it removed it); images are opaque. Throws on invalid data.
 *   - noteDownload({ kind, id }): a download made for this Scene by a call that changed nothing in it.
 *   - changes(): the changes in call order: { id, label, group, objectIds, downloads, images, refused }.
 *   - mark(id, refused): refuses or keeps a change, with the cascade; returns the ids whose mark changed.
 *   - markAll(refused): every change; returns the ids whose mark changed.
 *   - plan(options), counts(options), validate(options): below.
 *   - reconcile(depth): after an undo; returns true if the journal changed.
 */
export function createAiChanges(){
  let list = [];            // { id, label, group, objects, downloads, images, depth, refused }
  let downloads = [];       // every download made for this Scene in the session, unique
  let archive = null;       // the journal emptied by the last validation that pushed an undo step
  let seq = 0;

  const addDownload = (d) => { if (!downloads.some(x => downloadKey(x) === downloadKey(d))) downloads.push({ kind: d.kind, id: d.id }); };
  const byId = (id) => {
    const c = list.find(x => x.id === id);
    if (!c) throw new Error(`No change ${id} in the journal.`);
    return c;
  };
  const touches = (c, ids) => Object.keys(c.objects).some(id => ids.has(id));
  const view = (c) => ({ id: c.id, label: { ...c.label }, group: c.group, objectIds: Object.keys(c.objects),
    downloads: c.downloads.map(d => ({ ...d })), images: c.images, refused: c.refused });

  /**
   * What validating would do now. `options`:
   *   - current(id): the object's state in the Scene now (null: absent); by default the state the journal
   *     last left it in. Used to tell which downloads the objects not restored still use.
   *   - uses(state, download): does this object state use the download? Without it, no download is deleted.
   *   - keep(download, objectIds): must the download stay whatever the journal says (owned before the AI, or
   *     used by something in the Project that the journal does not hold, `objectIds` being the objects it
   *     holds)? Without it, nothing is kept for that reason.
   * Returns { restore: [{ id, state }], deletions: [{ kind, id }] }: for each object a refused change touched,
   * the state BEFORE its EARLIEST refused change (null: remove it; an object a refused change removed comes
   * back); the downloads no object will use once restored, and that `keep` lets go.
   */
  function plan({ current = null, uses = null, keep = () => false } = {}){
    const restore = new Map();
    const latest = new Map();
    for (const c of list) {
      for (const [id, s] of Object.entries(c.objects)) {
        latest.set(id, s.after);
        if (c.refused && !restore.has(id)) restore.set(id, s.before);
      }
    }
    const objectIds = [...latest.keys()];
    const final = (id) => (restore.has(id) ? restore.get(id) : current ? current(id) : latest.get(id));
    const deletions = !uses ? [] : downloads.filter(d => !keep(d, objectIds)
      && !objectIds.some(id => { const s = final(id); return s != null && uses(s, d); }));
    return { restore: [...restore].map(([id, state]) => ({ id, state: copy(state) })), deletions: deletions.map(d => ({ ...d })) };
  }

  return {
    record(change){
      const last = list.length ? list[list.length - 1].depth : -Infinity;
      checkChange(change, last);
      const c = {
        id: ++seq,
        label: { en: change.label.en, fr: change.label.fr },
        group: change.group,
        objects: Object.fromEntries(Object.entries(change.objects).map(([id, s]) => [id, { before: copy(s.before), after: copy(s.after) }])),
        downloads: (change.downloads || []).map(d => ({ kind: d.kind, id: d.id })),
        images: { before: (change.images && change.images.before) || null, after: (change.images && change.images.after) || null },
        depth: change.depth,
        refused: false,
      };
      c.downloads.forEach(addDownload);
      list.push(c);
      return view(c);
    },
    noteDownload(d){ checkDownload(d); addDownload(d); },
    changes: () => list.map(view),
    downloads: () => downloads.map(d => ({ ...d })),
    mark(id, refused){
      const start = list.indexOf(byId(id));
      const changed = [];
      const set = (c) => { if (c.refused !== !!refused) { c.refused = !!refused; changed.push(c.id); } };
      // Refused: this one and the later ones built on it. Kept: this one and the earlier ones it was built on.
      const ids = new Set(Object.keys(list[start].objects));
      set(list[start]);
      const step = refused ? 1 : -1;
      for (let i = start + step; i >= 0 && i < list.length; i += step) {
        const c = list[i];
        if (!touches(c, ids)) continue;
        Object.keys(c.objects).forEach(o => ids.add(o));
        set(c);
      }
      return changed;
    },
    markAll(refused){
      const changed = [];
      for (const c of list) if (c.refused !== !!refused) { c.refused = !!refused; changed.push(c.id); }
      return changed;
    },
    plan,
    /** { kept, refused, downloads }: the review's count, `downloads` those validating would delete (`plan`'s options). */
    counts(options = {}){
      const refused = list.filter(c => c.refused).length;
      return { kept: list.length - refused, refused, downloads: plan(options).deletions.length };
    },
    /**
     * Validates: returns `plan(options)` for the caller to carry out, then empties the journal. `options.depth`:
     * the undo depth of the step the validation pushed (none when it restores nothing): undoing that step
     * brings the journal back (`reconcile`).
     */
    validate(options = {}){
      const p = plan(options);
      const depth = options.depth;
      archive = Number.isInteger(depth) ? { depth, list, downloads } : null;
      list = []; downloads = [];
      return p;
    },
    reconcile(depth){
      let changed = false;
      if (archive && depth < archive.depth) {
        list = archive.list;
        const later = downloads;
        downloads = archive.downloads;
        later.forEach(addDownload);
        archive = null;
        changed = true;
      }
      const kept = list.filter(c => c.depth <= depth);
      if (kept.length !== list.length) { list = kept; changed = true; }
      return changed;
    },
  };
}

/**
 * THE WRAPPER OF EVERY WRITING TOOL: applies one AI call to a Scene as one undo step and journals it. Its
 * order is the decision; the application's gestures come in `env` (mcp-link.js binds them, tests fake them):
 *   - sceneObjects(sceneId): the live array of the Scene's objects (null: no such Scene);
 *   - sceneName(sceneId); busy(): a sentence when the user is in an editor that holds the Scene, else null;
 *   - open(sceneId): opens the Scene and waits until it is built;
 *   - view(states, area, sceneId): the view (cameraOfView's) that frames these object states and this area, or null;
 *   - image(sceneId, view): resolves to a small image of the Scene from that view (opaque), or null;
 *   - snapshot(), dropSnapshot(): pushes one undo step / pops the one just pushed without applying it;
 *   - undoDepth(): the undo stack's depth, counted from the session's start (a step shifted out still counts);
 *   - undoStack(): the undo stack itself, whose identity tells the Project was replaced (opened, new);
 *   - render(): draws the Scene again, 2D page and 3D set;
 *   - downloads: { uses(state, download), keep(download, objectIds, sceneId), remove(downloads, sceneId) } (plan, above);
 *   - changed(): called when a journal changed (a change recorded, marked, validated, undone).
 */
export function makeAiChangeRunner(env){
  const journals = new Map();
  let stack = null;
  let queue = Promise.resolve();
  const downloads = () => env.downloads || {};
  const journal = (sceneId) => {
    if (!journals.has(sceneId)) journals.set(sceneId, createAiChanges());
    return journals.get(sceneId);
  };
  /** The journals made true to the undo stack: emptied if the Project was replaced, trimmed after an undo. */
  function reconcile(){
    let changed = false;
    if (stack !== env.undoStack()) {
      if (stack !== null) {
        if ([...journals.values()].some(j => j.changes().length)) changed = true;
        journals.clear();
      }
      stack = env.undoStack();
    }
    const depth = env.undoDepth();
    for (const j of journals.values()) if (j.reconcile(depth)) changed = true;
    if (changed) env.changed();
    return changed;
  }
  const options = (sceneId) => {
    const objs = env.sceneObjects(sceneId) || [];
    const d = downloads();
    // `keep` is told whose journal it is: the same download may be used by another Scene's objects.
    return { current: (id) => objs.find(o => o.id === id) || null, uses: d.uses || null, keep: d.keep ? (dl, ids) => d.keep(dl, ids, sceneId) : () => false };
  };
  const nameOf = (o) => (o && (o.name || (o.batiment && o.batiment.nom))) || '';

  /**
   * One writing call. `meta`: { label: { en, fr }, group (optional: the name of the one object touched, else
   * the Scene's), ids (optional: the objects the call is about to change, to frame the images on), area
   * (optional: { minX, maxX, minZ, maxZ } metres, where the call will create something), created (optional: the
   * states of the objects the call will create, as a dry run made them, to frame the images on) }. `apply(objects)`
   * mutates the Scene's live objects array IN PLACE (push, splice, edit an object), synchronously if it can,
   * and returns the tool's result, returned here. A ToolError (or any error) it throws leaves nothing changed:
   * the objects are put back, the undo step dropped, no change journaled. The objects it touched are found by
   * comparing each one before and after (the Panel apart: not journaled). Calls run one after the other.
   */
  function change(scene, meta, apply){
    if (!scene || !scene.id) throw new Error('change: no Scene.');
    if (!meta || !meta.label || !isText(meta.label.en) || !isText(meta.label.fr)) throw new Error('change: a label in English and in French.');
    if (typeof apply !== 'function') throw new Error('change: apply must be a function.');
    const run = queue.then(() => applyOne(scene.id, meta, apply));
    queue = run.catch(() => {});
    return run;
  }

  async function applyOne(sceneId, meta, apply){
    const why = env.busy();
    if (why) throw new ToolError(why);
    await env.open(sceneId);
    reconcile();
    // What the call creates is not in the Scene yet: its states (`created`) frame the images with what it changes.
    const focusOf = () => [...(env.sceneObjects(sceneId) || []).filter(o => (meta.ids || []).includes(o.id)), ...(meta.created || [])];
    const view = env.view(focusOf(), meta.area || null, sceneId);
    const imageBefore = await env.image(sceneId, view);
    const objects = env.sceneObjects(sceneId);
    if (!objects) throw new ToolError('The Scene was removed meanwhile. Call list_scenes.');
    const before = objects.map(o => [o.id, JSON.stringify(o)]);
    env.snapshot();
    const depth = env.undoDepth();
    let result;
    try {
      result = await apply(objects);
    } catch (e) {
      // Nothing stays: each object as it was (the ones untouched keep their identity), the step dropped.
      const now = new Map(objects.map(o => [o.id, o]));
      objects.splice(0, objects.length, ...before.map(([id, s]) => (now.has(id) && JSON.stringify(now.get(id)) === s ? now.get(id) : JSON.parse(s))));
      env.dropSnapshot();
      env.render();
      throw e;
    }
    const was = new Map(before);
    const touched = {};
    for (const o of objects) {
      if (o.type === 'panel') continue;
      const s = JSON.stringify(o), b = was.get(o.id);
      if (b !== s) touched[o.id] = { before: b === undefined ? null : JSON.parse(b), after: JSON.parse(s) };
    }
    const kept = new Set(objects.map(o => o.id));
    for (const [id, s] of before) if (!kept.has(id)) { const b = JSON.parse(s); if (b.type !== 'panel') touched[id] = { before: b, after: null }; }
    const ids = Object.keys(touched);
    if (!ids.length) { env.dropSnapshot(); return result; }
    env.render();
    const imageAfter = await env.image(sceneId, view);
    const j = journal(sceneId);
    // The downloads this change put to use: used after it, not before.
    const uses = downloads().uses;
    const usedBy = (state, d) => !!state && !!uses && uses(state, d);
    const put = j.downloads().filter(d => ids.some(id => usedBy(touched[id].after, d) && !usedBy(touched[id].before, d)));
    const one = ids.length === 1 ? touched[ids[0]].after || touched[ids[0]].before : null;
    j.record({ label: meta.label, group: meta.group || nameOf(one) || env.sceneName(sceneId) || sceneId, objects: touched,
      downloads: put, images: { before: imageBefore, after: imageAfter }, depth });
    env.changed();
    return result;
  }

  return {
    change,
    /** A download made for this Scene (a texture, a model) by a call that changed nothing in it yet. */
    noteDownload(sceneId, d){ reconcile(); journal(sceneId).noteDownload(d); env.changed(); },
    /** The downloads made for this Scene in the current review (the stores' caps count them). */
    downloadsOf(sceneId){ reconcile(); return journals.has(sceneId) ? journal(sceneId).downloads() : []; },
    reconcile,
    changes(sceneId){ reconcile(); return journals.has(sceneId) ? journal(sceneId).changes() : []; },
    counts(sceneId){ reconcile(); return journals.has(sceneId) ? journal(sceneId).counts(options(sceneId)) : { kept: 0, refused: 0, downloads: 0 }; },
    mark(sceneId, id, refused){ reconcile(); const r = journal(sceneId).mark(id, refused); env.changed(); return r; },
    markAll(sceneId, refused){ reconcile(); const r = journal(sceneId).markAll(refused); env.changed(); return r; },
    /**
     * « Validate »: the refused changes undone at once (one undo step, the objects as the journal says, edits
     * by hand since then included), the downloads nothing uses any more removed, the journal emptied.
     * Returns { restored, deleted }.
     */
    async validate(sceneId){
      const why = env.busy();
      if (why) throw new ToolError(why);
      reconcile();
      const j = journal(sceneId);
      const opts = options(sceneId);
      const p = j.plan(opts);
      let depth = null;
      const objects = env.sceneObjects(sceneId);
      if (p.restore.length && objects) {
        env.snapshot();
        depth = env.undoDepth();
        for (const { id, state } of p.restore) {
          const i = objects.findIndex(o => o.id === id);
          if (state === null) { if (i >= 0) objects.splice(i, 1); } else if (i >= 0) objects[i] = state; else objects.push(state);
        }
        env.render();
      }
      j.validate({ depth });
      if (p.deletions.length && downloads().remove) await downloads().remove(p.deletions, sceneId);
      env.changed();
      return { restored: p.restore.length, deleted: p.deletions };
    },
  };
}
