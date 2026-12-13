/**
 * @file mcp-link.js
 * THE AI CONNECTION, the window's side (docs/en/mcp.md): the messages an AI's client sends to the local
 * endpoint (electron/mcp-server.js) arrive here, are answered by mcp-protocol.js with the tools of
 * mcp-tools.js, bound here to the application's gestures; and the AI tab of Settings.
 */

import { S, tr } from './state.js';
import { handleMessage, describeTool } from './mcp-protocol.js';
import { makeTools, INSTRUCTIONS, cameraOfView, groundYAt, aspectOf, boundsOfObjects, framingView, facadesToShow } from './mcp-tools.js';
import { readBuilding, surroundingsOf } from './building-reading.js';
import { estUnBatimentPlace } from './batiment-element.js';
import { makeAiChangeRunner } from './ai-changes.js';
import { listModels } from './model-store.js';
import { importerPourIA, importEnCours } from './real-place-ui.js';
import { connectionTexts, iaPrete } from './mcp-status.js';
import { streetPhotoView } from './street-photo-image.js';

const $ = (id) => document.getElementById(id);
/**
 * Waits `n` frames, each at most FRAME_WAIT_MS: a hidden window may give none (requestAnimationFrame paused), and the
 * preview then went on waiting until its client gave up.
 */
const FRAME_WAIT_MS = 120;
const frames = (n = 2) => new Promise(ok => {
  const step = (k) => {
    if (!k) return ok();
    let done = false;
    const next = () => { if (!done) { done = true; step(k - 1); } };
    requestAnimationFrame(next);
    setTimeout(next, FRAME_WAIT_MS);
  };
  step(n);
});

/** The widest image sent to an AI (pixels). */
const PREVIEW_MAX_W = 1280;

/** The images of a change by the AI (the review shows them side by side; never sent to the AI). */
const CHANGE_IMAGE = Object.freeze({ width: 360, height: 220 });

/**
 * The board's image, read from its canvas: it holds what is drawn whether or not the window shows (a screenshot of a
 * covered or minimised window came back empty or of what covered it). JPEG, at most PREVIEW_MAX_W wide; with `size`
 * ({ width, height }), exactly that size, cut out of the middle of the canvas. Null if the canvas cannot be read.
 */
export function boardImage(canvas, size = null){
  if (!canvas || !(canvas.width > 0) || !(canvas.height > 0)) return null;
  const k = Math.min(1, PREVIEW_MAX_W / canvas.width);
  let src = canvas;
  if (size) {
    src = document.createElement('canvas');
    src.width = size.width; src.height = size.height;
    const s = Math.min(canvas.width / size.width, canvas.height / size.height);
    const w = size.width * s, h = size.height * s;
    const ctx = src.getContext('2d'); ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h, 0, 0, size.width, size.height);
  } else if (k < 1) {
    src = document.createElement('canvas');
    src.width = Math.round(canvas.width * k); src.height = Math.round(canvas.height * k);
    const ctx = src.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(canvas, 0, 0, src.width, src.height);
  }
  try {
    const url = src.toDataURL('image/jpeg', size ? 0.8 : 0.85);
    return { data: url.slice(url.indexOf(',') + 1), mimeType: 'image/jpeg' };
  } catch (e) { return null; }
}

/**
 * Waits until nothing is being built or imported (the cards over the Scene, an import under way). ⚠️ NOT « the
 * « New scene » window is open » (#480d): it stays open on the review of an import, waiting for the user, and the
 * AI's previews waited for it in vain.
 */
async function untilBuilt(){
  for (let i = 0; i < 1200; i++) {
    const loading = $('sceneLoading');
    if ((!loading || loading.hidden) && !importEnCours()) return;
    await new Promise(ok => setTimeout(ok, 250));
  }
}

/** The Panel's camera fields a view asked sets, and puts back (scene3d.js). */
const CAMERA_FIELDS = ['camRotX', 'camRotY', 'camDist', 'camWx', 'camWy', 'camWz', 'camRotXTarget', 'camRotYTarget', 'camDistTarget',
  'camWxTarget', 'camWyTarget', 'camWzTarget', '_topDownActive', '_previewFovY'];

let _rappels = { openScene: () => {}, redessiner: () => {}, version: '', ouvrirConfiguration: () => {}, fermerConfiguration: () => {}, ongletConfiguration: () => 'general',
  snapshot: () => {}, dropSnapshot: () => {}, undoDepth: () => 0, render: () => {}, busy: () => null };

const pageOfScene = (id) => { const s = S.scenes.find(x => x.id === id); return (s && s.pages && s.pages[0]) || null; };

/** Opens the Scene if it is not the one shown, and waits until it is built. */
async function openBuilt(id){
  await untilBuilt();
  if (S.editingSceneId !== id) _rappels.openScene(id);
  await untilBuilt();
}

/**
 * An image of a Scene, opened and built: from `camera` (cameraOfView) if given, set on its Panel for this image
 * only and put back after; `size` as boardImage's.
 */
async function sceneImage(scene, camera = null, size = null){
  await openBuilt(scene.id);
  const api = window.storyboarderAPI;
  const panel = camera && scene.pages && scene.pages[0] && scene.pages[0].objects.find(o => o.type === 'panel');
  const saved = panel ? Object.fromEntries(CAMERA_FIELDS.map(k => [k, panel[k]])) : null;
  if (panel) {
    // The orbit's fields have a target they glide to (scene3d.js): both set; a field of view asked has none.
    for (const [k, v] of Object.entries(camera)) { panel[k] = v; if (k.startsWith('cam')) panel[k + 'Target'] = v; }
    panel._topDownActive = false;
    _rappels.redessiner();
  }
  try {
    await frames(3);
    // The canvas first (drawn even in a hidden window); a screenshot only if it cannot be read (not for a
    // change's small images: none then).
    const own = boardImage($('board'), size);
    if (own || size) return own;
    const r = $('board').getBoundingClientRect();
    return await api.mcpCapture({ x: r.left, y: r.top, width: r.width, height: r.height });
  } finally {
    if (panel) {
      // A field the Panel did not have leaves it (it is not a Panel's own, and must not be saved with it).
      for (const k of CAMERA_FIELDS) { if (saved[k] === undefined) delete panel[k]; else panel[k] = saved[k]; }
      _rappels.redessiner();
    }
  }
}

/** The view a change's images are taken from: framed on the objects and the area, with the Scene's own optics. */
function changeView(states, area, sceneId){
  // The Scene's canvas size is the Scene's own (a Volume's), not its page's (state.js currentPage).
  const page = S.scenes.find(x => x.id === sceneId);
  const b = boundsOfObjects(states);
  const bounds = !area ? b : !b ? { ...area, maxY: 0, building: false }
    : { minX: Math.min(b.minX, area.minX), maxX: Math.max(b.maxX, area.maxX), minZ: Math.min(b.minZ, area.minZ),
      maxZ: Math.max(b.maxZ, area.maxZ), maxY: b.maxY, building: false };
  if (!bounds || !page || !(page.w > 0) || !(page.h > 0)) return null;
  // A building too large to be seen whole: one of its facades, read with what surrounds it.
  let facades = null, obstacles = [];
  if (bounds.building) {
    const objects = (page.pages && page.pages[0] && page.pages[0].objects) || [];
    const o = states.find(Boolean);
    try { facades = facadesToShow(readBuilding(o, surroundingsOf(objects, o.id, estUnBatimentPlace))); } catch (e) { facades = null; }
    // What may hide a facade from the camera: the trees, and the other buildings.
    obstacles = objects.filter(x => x.id !== o.id && (x.objType === 'arbre' || estUnBatimentPlace(x))).map(x => ({ x: x.wxFloor, z: x.wzFloor }));
  }
  return framingView(bounds, { pageAspect: page.w / page.h, imageAspect: CHANGE_IMAGE.width / CHANGE_IMAGE.height }, facades, obstacles);
}

/**
 * The downloads an AI made for a Scene (textures, models), for its changes' review: which object state uses
 * one, which must stay whatever the review says (owned before the AI, or used elsewhere in the Project), and
 * how to remove those nothing uses any more at « Validate » (ai-changes.js, plan). Until the stores' tools
 * fill them in, nothing is deleted.
 */
const AI_DOWNLOADS = {
  /** (state, { kind, id }) => boolean. Null: no download is ever deleted. */
  uses: null,
  /** ({ kind, id }, journaledObjectIds) => boolean. */
  keep: () => true,
  /** async ([{ kind, id }]) => void. */
  remove: async () => {},
};

let _runner = null;
const _listeners = new Set();

/**
 * After an undo (events.js): the journals of the AI's changes made true to the undo stack again (a change no
 * longer in its Scene leaves the review; a validation undone brings its changes back).
 */
export function reconcileAiChanges(){ if (_runner) _runner.reconcile(); }

/**
 * The review of the AI's changes, for the Scene being edited unless another id is given: its changes in call
 * order, the counts, refusing and keeping (marks only, with the cascade), « Validate », and a listener called
 * whenever a journal changes (returns how to remove it). See ai-changes.js.
 */
export const aiReview = {
  changes: (sceneId = S.editingSceneId) => (_runner ? _runner.changes(sceneId) : []),
  counts: (sceneId = S.editingSceneId) => (_runner ? _runner.counts(sceneId) : { kept: 0, refused: 0, downloads: 0 }),
  mark: (changeId, refused, sceneId = S.editingSceneId) => (_runner ? _runner.mark(sceneId, changeId, refused) : []),
  markAll: (refused, sceneId = S.editingSceneId) => (_runner ? _runner.markAll(sceneId, refused) : []),
  validate: (sceneId = S.editingSceneId) => (_runner ? _runner.validate(sceneId) : Promise.resolve({ restored: 0, deleted: [] })),
  onChange: (fn) => { _listeners.add(fn); return () => _listeners.delete(fn); },
};

/**
 * Wires the connection once (events.js): `openScene(id)`, the application's; `redessiner()`, the page drawn
 * again; `version`, its version;
 * `ouvrirConfiguration(onglet)`, `fermerConfiguration()`, `ongletConfiguration()`: Settings, for demanderIA;
 * for the AI's changes (ai-changes.js): `snapshot()`, `dropSnapshot()` (the step just pushed, popped),
 * `undoDepth()`, `render()` (page and 3D set drawn again), `busy()` (a sentence when an editor holds the Scene).
 * The tools are made here; their list is given to the main process, which keeps it for the bridge.
 */
export function cablerConnexionIA(rappels){
  _rappels = { ..._rappels, ...rappels };
  const api = window.storyboarderAPI;
  if (!api || !api.onMcpRequest) return;
  _runner = makeAiChangeRunner({
    sceneObjects: (id) => { const p = pageOfScene(id); return p ? p.objects : null; },
    sceneName: (id) => { const s = S.scenes.find(x => x.id === id); return s ? s.name || '' : ''; },
    busy: () => _rappels.busy(),
    open: (id) => openBuilt(id),
    view: (states, area, id) => changeView(states, area, id),
    image: async (id, view) => {
      const scene = S.scenes.find(x => x.id === id);
      return scene ? sceneImage(scene, view ? cameraOfView(view, groundYAt(scene, view.look_at_x, view.look_at_z), aspectOf(scene)) : null, CHANGE_IMAGE) : null;
    },
    snapshot: () => _rappels.snapshot(), dropSnapshot: () => _rappels.dropSnapshot(),
    undoDepth: () => _rappels.undoDepth(), undoStack: () => S.undoStack,
    render: () => _rappels.render(),
    downloads: AI_DOWNLOADS,
    changed: () => { for (const fn of _listeners) fn(); },
  });
  const tools = makeTools({
    scenes: () => S.scenes,
    importPlace: (args) => importerPourIA(args),
    preview: (scene, camera = null) => sceneImage(scene, camera),
    change: (scene, meta, apply) => _runner.change(scene, meta, apply),
    noteDownload: (scene, download) => _runner.noteDownload(scene.id, download),
    translate: tr,
    ownedModels: () => listModels(),
    streetPhotos: (bbox) => window.storyboarderAPI.realPlaceStreetPhotos(bbox),
    photoView: (photo, camera) => streetPhotoView(window.storyboarderAPI, photo, camera),
  });
  const serverInfo = { name: 'storyboarder', title: 'Storyboarder', version: _rappels.version || '' };
  api.onMcpRequest(async (n, message) => {
    let response;
    try { response = await handleMessage(message, { tools, serverInfo, instructions: INSTRUCTIONS }); } catch (e) {
      response = { jsonrpc: '2.0', id: message && message.id !== undefined ? message.id : null, error: { code: -32603, message: String(e && e.message || e) } };
    }
    api.mcpRespond(n, response);
  });
  api.mcpTools(tools.map(describeTool));
  cablerReglage();
}

// ── The AI tab of Settings ───────────────────────────────────────────────────────────────────────

/** The clients, in the tab's order: their card's ids. */
const CLIENTS = [
  ['claude', 'mcpInstallClaude', 'mcpClaudeEtat'],
  ['lmstudio', 'mcpInstallLmStudio', 'mcpLmStudioEtat'],
  ['antigravity', 'mcpInstallAntigravity', 'mcpAntigravityEtat'],
  ['gemini', 'mcpInstallGemini', 'mcpGeminiEtat'],
];
/** A message under a card, said after a click (it holds until the client is connected). */
const _messages = {};
let _etat = null;

/** Is the AI tab the one shown? (« Disconnect » lives in the modal's buttons, shown on this tab only.) */
const ongletIaAffiche = () => {
  const page = document.querySelector('#settingsModal .config-page[data-onglet="ia"]');
  return !!page && !page.hidden;
};

/** The tab from the connection's state (mcp-status.js decides the words). */
function montrerEtat(etat){
  if (!etat) return;
  _etat = etat;
  const t = connectionTexts(etat, tr);
  $('mcpStatus').textContent = t.general;
  for (const [k, , id] of CLIENTS) {
    const el = $(id);
    const message = _messages[k] && t[k].level !== 'connected' ? _messages[k] : null;
    el.textContent = message || t[k].text;
    el.dataset.niveau = t[k].level;
  }
  $('mcpDisconnect').hidden = !(etat.enabled && ongletIaAffiche());
}

/** While the AI tab is shown, its state is read again every few seconds (a client connects meanwhile). */
const REFRESH_MS = 3000;
function suivreEtat(){
  const api = window.storyboarderAPI;
  setInterval(() => {
    const modale = $('settingsModal');
    if (modale && !modale.classList.contains('hidden') && ongletIaAffiche()) api.mcpStatus().then(montrerEtat);
  }, REFRESH_MS);
}

/** An official logo that is not there: the card's generic illustration instead. */
function logosDeSecours(){
  document.querySelectorAll('#settingsModal .ia-client .ia-logo').forEach(img => {
    const secours = () => { img.hidden = true; const ill = img.parentElement.querySelector('.ia-illustration'); if (ill) ill.hidden = false; };
    img.addEventListener('error', secours);
    if (img.complete && !img.naturalWidth) secours();
  });
}

function cablerReglage(){
  const api = window.storyboarderAPI;
  if (!$('mcpStatus')) return;
  logosDeSecours();
  api.mcpStatus().then(montrerEtat);
  suivreEtat();
  // Settings opened again (on the AI tab, kept from last time): its state at once.
  new MutationObserver(() => { if (!$('settingsModal').classList.contains('hidden')) api.mcpStatus().then(montrerEtat); })
    .observe($('settingsModal'), { attributes: true, attributeFilter: ['class'] });
  // « Disconnect » shows on the AI tab only: the tabs' clicks are watched (events.js switches them).
  document.querySelectorAll('#configOnglets .onglet').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.onglet === 'ia') api.mcpStatus().then(montrerEtat);
    else $('mcpDisconnect').hidden = true;
  }));
  $('mcpDisconnect').onclick = async () => {
    for (const k of Object.keys(_messages)) delete _messages[k];
    montrerEtat(await api.mcpSetEnabled(false));
  };
  // Every install connects Storyboarder (main.js). A client not on this computer: its download page.
  const absent = (k) => _etat && _etat[k] && _etat[k].installed === false;
  const installer = {
    claude: async () => {
      const r = await api.mcpInstallClaude();
      _messages.claude = r && r.ok
        ? tr('Click « Install » in Claude Desktop, then restart it.', 'Cliquez sur « Installer » dans Claude Desktop, puis relancez-le.')
        : tr('Claude Desktop is not installed: its download page is open. Then click this card again.', 'Claude Desktop n\'est pas installé : sa page de téléchargement est ouverte. Recliquez ensuite sur cette carte.');
      montrerEtat(r && r.state);
    },
    lmstudio: async () => {
      if (absent('lmstudio')) { api.mcpOpenDownload('lmstudio'); return; }
      const r = await api.mcpInstallLmStudio();
      _messages.lmstudio = r && r.ok ? tr('Confirm in LM Studio.', 'Confirmez dans LM Studio.') : tr('LM Studio could not be opened.', 'LM Studio n\'a pas pu s\'ouvrir.');
      montrerEtat(r && r.state);
    },
    antigravity: () => ajouter('antigravity'),
    gemini: () => ajouter('gemini'),
  };
  // Google Antigravity and Gemini CLI: Storyboarder added to the client's file; a file it cannot rewrite: the
  // configuration copied, to paste in it.
  async function ajouter(kind){
    if (absent(kind)) { api.mcpOpenDownload(kind); return; }
    const r = await (kind === 'antigravity' ? api.mcpInstallAntigravity() : api.mcpInstallGemini());
    if (r && r.ok) _messages[kind] = tr('Added. Restart it if it was open.', 'Ajouté. Relancez-le s\'il était ouvert.');
    else {
      let copie = false;
      try { await navigator.clipboard.writeText(r.config); copie = true; } catch { /* the message says so */ }
      _messages[kind] = copie
        ? tr(`Its settings could not be changed (comments in the file?). The configuration is copied: paste it in ${r.file}.`,
          `Ses réglages n'ont pas pu être modifiés (commentaires dans le fichier ?). La configuration est copiée : collez-la dans ${r.file}.`)
        : tr('Its settings could not be changed.', 'Ses réglages n\'ont pas pu être modifiés.');
    }
    montrerEtat(r && r.state);
  }
  // The whole card answers, not only its title (the button keeps the keyboard), as a new Scene's choice.
  for (const [kind, id] of CLIENTS) $(id).onclick = (e) => { e.stopPropagation(); installer[kind](); };
  document.querySelectorAll('#settingsModal .ia-client').forEach(c => {
    c.addEventListener('click', () => installer[c.dataset.client]());
  });
}

// ── An action that needs an AI ───────────────────────────────────────────────────────────────────

/** How often demanderIA looks whether an AI has been set up meanwhile (milliseconds). */
const ATTENTE_MS = 1500;

/**
 * BEFORE AN ACTION THAT NEEDS AN AI (asked: every such action goes through here). An AI ready (mcp-status.js
 * iaPrete): resolves to true at once. Otherwise Settings opens on its AI tab, saying why (`raison`, a sentence:
 * « To read the facades, connect an AI. »), over whatever was open (the modal stack keeps it); once an AI is
 * set up, Settings closes, back on the tab it had, and resolves to true: the caller goes on where it was.
 * Settings closed without an AI: false.
 */
export async function demanderIA(raison = ''){
  const api = window.storyboarderAPI;
  if (!api || !api.mcpStatus) return false;
  if (iaPrete(await api.mcpStatus())) return true;
  const ongletAvant = _rappels.ongletConfiguration();
  const bandeau = $('mcpRaison');
  bandeau.textContent = raison || tr('This action needs an AI: click one to connect it.', 'Cette action demande une IA : cliquez sur l\'une d\'elles pour la brancher.');
  bandeau.hidden = false;
  _rappels.ouvrirConfiguration('ia');
  try {
    for (;;) {
      await new Promise(ok => setTimeout(ok, ATTENTE_MS));
      if ($('settingsModal').classList.contains('hidden')) return false;   // closed by the user
      const etat = await api.mcpStatus();
      if (iaPrete(etat)) {
        _rappels.fermerConfiguration();
        _rappels.ouvrirConfiguration(ongletAvant, { sansOuvrir: true });
        return true;
      }
    }
  } finally {
    bandeau.hidden = true;
  }
}
