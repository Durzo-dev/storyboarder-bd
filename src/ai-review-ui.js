/**
 * @file ai-review-ui.js
 * THE REVIEW OF THE AI'S CHANGES, the user's side (docs/en/mcp.md, « A change by the AI »): a banner over the
 * Scene being edited when the AI changed it, and the window that lists its changes, shows each one's images
 * before and after, refuses or keeps them (marks only) and « Validate ». It reads and drives `aiReview`
 * (mcp-link.js); what it says and which row shows is decided in ai-review.js (PURE).
 *
 * Built once: the rows are keyed by the change's id, the group titles by the group's name; a refresh only
 * adds, removes, reorders and updates them. It refreshes whenever a journal changes (aiReview.onChange: a
 * change recorded, marked, validated, undone), when the Scene list is drawn again (a Scene opened or left:
 * events.js) and when the language changes.
 */

import { S, tr } from './state.js';
import { aiReview } from './mcp-link.js';
import { ToolError } from './mcp-protocol.js';
import { enregistrerFermeture } from './modal-stack.js';
import { reviewGroups, bannerShown, bannerText, countsText, allButton, subjectOf, markNote, imageSource, shownChange } from './ai-review.js';

const $ = (id) => document.getElementById(id);

const _rows = new Map();     // change id → { row, label, button }
const _titles = new Map();   // group key → title element
let _changes = [];
let _shown = null;           // the change whose images show
let _note = '';              // the sentence under the images (the last mark's)
let _busy = false;           // « Validate » under way
let _wired = false;

const isOpen = () => { const m = $('aiReviewModal'); return !!m && !m.classList.contains('hidden'); };
const sceneObjects = () => {
  const s = S.scenes.find(x => x.id === S.editingSceneId);
  return (s && s.pages && s.pages[0] && s.pages[0].objects) || [];
};

/** The banner over the Scene: shown, and its sentence. */
function refreshBanner(count){
  const banner = $('aiReviewBanner');
  if (!banner) return;
  banner.hidden = !bannerShown(S.editingSceneId, count);
  $('aiReviewBannerText').textContent = bannerText(count, tr);
}

/** The pair of images: the shown change's, a placeholder where it has none. */
function refreshImages(){
  const c = _changes.find(x => x.id === _shown) || null;
  for (const [side, key] of [['Before', 'before'], ['After', 'after']]) {
    const img = $(`aiReview${side}`), none = $(`aiReview${side}None`);
    const src = c ? imageSource(c.images && c.images[key]) : null;
    if (src) { if (img.getAttribute('src') !== src) img.src = src; img.hidden = false; none.hidden = true; }
    else { img.removeAttribute('src'); img.hidden = true; none.hidden = false; }
  }
  for (const [id, r] of _rows) r.row.classList.toggle('active', id === _shown);
}

/** Shows a row's images (hovered, or its button focused). */
function show(id){
  if (_shown === id) return;
  _shown = id;
  refreshImages();
}

function mark(id, refused){
  if (_busy) return;
  const change = _changes.find(c => c.id === id);
  const changed = aiReview.mark(id, refused);   // onChange refreshes the rows
  _note = markNote({ refused, changed: changed.length, subject: subjectOf(change, sceneObjects()) }, tr);
  $('aiReviewNote').textContent = _note;
  $('aiReviewError').textContent = '';
}

/** A row, made once per change. */
function rowOf(c){
  let r = _rows.get(c.id);
  if (r) return r;
  const row = document.createElement('div');
  row.className = 'ai-review-row';
  row.setAttribute('role', 'listitem');
  row.dataset.id = String(c.id);
  const label = document.createElement('span');
  label.className = 'ai-review-label';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nav-btn ai-review-mark';
  button.addEventListener('click', () => { const now = _changes.find(x => x.id === c.id); if (now) mark(c.id, !now.refused); });
  row.addEventListener('mouseenter', () => show(c.id));
  row.addEventListener('focusin', () => show(c.id));
  row.append(label, button);
  r = { row, label, button };
  _rows.set(c.id, r);
  return r;
}

function titleOf({ key, group }){
  let t = _titles.get(key);
  if (!t) {
    t = document.createElement('div');
    t.className = 'ai-review-group';
    t.textContent = group;
    _titles.set(key, t);
  }
  return t;
}

/** The list: rows and titles kept, only their order and state refreshed. */
function refreshList(){
  const list = $('aiReviewList');
  const ids = new Set(_changes.map(c => c.id));
  for (const [id, r] of _rows) if (!ids.has(id)) { r.row.remove(); _rows.delete(id); }
  const groups = reviewGroups(_changes);
  const keys = new Set(groups.map(g => g.key));
  for (const [key, t] of _titles) if (!keys.has(key)) { t.remove(); _titles.delete(key); }
  const order = [];
  for (const g of groups) {
    order.push(titleOf(g));
    for (const c of g.changes) {
      const r = rowOf(c);
      r.label.textContent = tr(c.label.en, c.label.fr);
      r.row.classList.toggle('refused', !!c.refused);
      r.button.textContent = c.refused ? tr('Keep', 'Garder') : tr('Refuse', 'Refuser');
      r.button.disabled = _busy;
      order.push(r.row);
    }
  }
  const same = order.length === list.children.length && order.every((el, i) => list.children[i] === el);
  if (!same) list.replaceChildren(...order);
}

/** The footer: the counts, « Refuse all » or « Keep all », « Validate ». */
function refreshFooter(){
  $('aiReviewCounts').textContent = countsText(aiReview.counts(), tr);
  $('aiReviewAll').textContent = allButton(_changes) === 'keep' ? tr('Keep all', 'Tout garder') : tr('Refuse all', 'Tout refuser');
  $('aiReviewAll').disabled = _busy;
  $('aiReviewValidate').disabled = _busy;
}

/** Everything, from the journal of the Scene being edited. */
export function refreshAiReview(){
  if (!$('aiReviewBanner')) return;
  _changes = S.editingSceneId ? aiReview.changes() : [];
  refreshBanner(_changes.length);
  if (!isOpen()) return;
  if (!_changes.length && !_busy) { closeAiReview(); return; }
  refreshList();
  _shown = shownChange(_changes, _shown);
  refreshImages();
  refreshFooter();
  $('aiReviewNote').textContent = _note;
}

/** Opens the window on the first row. */
function openAiReview(){
  _changes = S.editingSceneId ? aiReview.changes() : [];
  if (!_changes.length) return;
  _shown = null; _note = '';
  $('aiReviewError').textContent = '';
  $('aiReviewModal').classList.remove('hidden');
  refreshAiReview();
  const first = _rows.get(_shown);
  if (first) first.button.focus();
}

/** Closes the window: the marks stay. */
function closeAiReview(){
  const m = $('aiReviewModal');
  if (m) m.classList.add('hidden');
  _note = '';
  $('aiReviewNote').textContent = '';
}

async function validate(){
  if (_busy) return;
  _busy = true;
  $('aiReviewError').textContent = '';
  refreshAiReview();
  try {
    await aiReview.validate();
    _busy = false;
    closeAiReview();
  } catch (e) {
    _busy = false;
    // The journal's refusal is a sentence for an AI: the user reads one of the window's own.
    $('aiReviewError').textContent = e instanceof ToolError
      ? tr('An editor holds this Scene: close it, then « Validate » again.', 'Un éditeur tient cette Scène : fermez-le, puis « Valider » de nouveau.')
      : String((e && e.message) || e);
  }
  refreshAiReview();
}

/** Wires the banner and the window once (events.js). */
export function wireAiReview(){
  if (_wired || !$('aiReviewBanner')) return;
  _wired = true;
  $('aiReviewOpen').addEventListener('click', openAiReview);
  // The banner acts on the Scene being edited: a click on it does not leave the Scene (no deselection, events.js).
  $('aiReviewBanner').addEventListener('mousedown', (e) => e.stopPropagation());
  $('aiReviewAll').addEventListener('click', () => {
    if (_busy) return;
    aiReview.markAll(allButton(_changes) === 'refuse');
    _note = '';
    $('aiReviewNote').textContent = '';
  });
  $('aiReviewValidate').addEventListener('click', validate);
  // Esc, the corner cross and a click outside close it, as every window; the marks stay.
  enregistrerFermeture('aiReviewModal', closeAiReview);
  const reviewModal = document.getElementById('aiReviewModal');
  reviewModal.addEventListener('mousedown', (e) => { if (e.target === reviewModal) closeAiReview(); });
  aiReview.onChange(refreshAiReview);
  refreshAiReview();
}
