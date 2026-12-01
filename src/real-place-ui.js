/**
 * @file real-place-ui.js
 * THE SCREEN of a new Scene: « Manual creation » (an empty Scene, as before) or « From an existing place »:
 * search a place (Nominatim), or click on the map (OpenStreetMap tiles), choose the zone's size, import, with
 * a progress bar and the list of steps. The network is the main process's (electron/bibliotheque/
 * real-place.js); the decisions are pure (osm-scene.js, real-place-sources.js, real-place-import.js); laying
 * the content in a new Scene is events.js's (`creerScene`, injected). Its static texts are in i18n.js.
 */

import { S, tr, newId } from './state.js';
import { translateOsm, ZONE_SIDE_MAX, DETAIL_LEVELS } from './osm-scene.js';
import { clearOfObstacles, obstaclesOf, fitCrowns, spaceTrees } from './placement-clearance.js';
import { layTerraces } from './terraces.js';
import { terraceLabel } from './object-group.js';
import { readVegetation, fillVegetation, BD_FORET_CREDIT } from './vegetation-zones.js';
import { readPlots, readBdTopoVines, addPlotGrounds, RPG_CREDIT } from './farm-plots.js';
import { readLandmarks } from './landmarks.js';
import { addExtras } from './bdtopo-extras.js';
import { readSoils, applySoils, SOIL_KINDS } from './soils.js';
import { chargerTexturesUtilisateur, idDe as idDeTexture } from './textures-utilisateur.js';
import { crownOf } from './ez-trees.js';
import { TREE_TYPES } from './constants.js';
import { planRelief, terrainPlan, reliefFromTerrain, TERRAIN_LIDAR } from './real-place-sources.js';
import { readBdTopo } from './building-survey.js';
import { bdnbBox, readBdnb } from './bdnb.js';
import { realisticNeeds, applyRealisticTextures } from './realistic-textures.js';
import { facadesOf, bestView, samplePoints, wallColour } from './facade-colour.js';
import { buildStepLabel } from './scene-loading.js';
import { wireSearchField } from './search-field.js';
import { sceneContentOf, IMPORT_STEPS, importProgress, downloadDetail } from './real-place-import.js';
import { projector } from './geo-local.js';
import { aerialPhotoPlan, AERIAL_CREDIT } from './aerial-photo.js';
import { classGrid, readAerialPhoto } from './aerial-reading.js';
import { monumentsOf, modelFound, searchFor } from './monuments.js';
import { heightPlan, heightGrid, treeHeightAt, LIDAR_CREDIT } from './height-reading.js';
import { readHedges, hedgeCells, wallCells } from './hedge-reading.js';
import { builtParcels, parcelFences } from './parcel-fences.js';
import { floraOf, applyFlora, FLORA_CREDIT, FLORA_RADIUS_KM } from './flora.js';
import { MODEL_USAGES, FACES, MAX_DOWNLOADS, queriesFor, candidatesFor, usagesOf, applyModels, reviewRows } from './realistic-models.js';
import { telechargerEnSilence, dejaPossede, rafraichirPossedes, sketchfabConnecte, signIn } from './store-ui.js';
import { preloadModels, getLoadedModel } from './model-cache.js';
import { applyBank, bankCredit, BANK_PREFIX } from './model-bank.js';
import { chercherUnModele, remplacerLeBatiment, chercherUnModeleDUsage, appliquerLaRevue } from './monuments-ui.js';
import { nomDuTrace } from './canvas-tools.js';
import { enregistrerFermeture } from './modal-stack.js';

const $ = (id) => document.getElementById(id);
const TILE = 256;
const ZOOM_MIN = 3, ZOOM_MAX = 18;
/** Where the map opens before any search: France (France first). */
const DEFAULT_VIEW = { lat: 46.6, lon: 2.4, z: 6 };

let _rappels = { creerScene: () => null, creerSceneManuelle: () => null, construireScene: async () => true };
/** The screen's state: the view, the chosen zone, the chosen place's name and country. */
let V = null;
/** The search field's clear button follows a value written by the screen (search-field.js). */
let _rafraichirRecherche = () => {};

/** The callbacks (injected: the screen does not import events.js). */
export function cablerLieuReel(rappels){
  _rappels = { ..._rappels, ...rappels };
  // ONE button for a new Scene (asked): it opens the choice, manual or from a real place.
  $('addSceneBtn').onclick = () => ouvrirNouvelleScene();
  $('realPlaceManual').onclick = () => { fermer(); _rappels.creerSceneManuelle(); };
  $('realPlaceExisting').onclick = () => montrerLeLieu();
  // The whole card answers, not only its title (the button keeps the keyboard).
  document.querySelectorAll('.real-place-choice-card').forEach(c => {
    c.addEventListener('click', (e) => { if (e.target === c || e.target.tagName === 'P' || e.target.closest('svg')) $(c.dataset.choix).click(); });
  });
  // The map data's progress (main process): the server asked and the bytes received, shown with the time.
  const api = window.storyboarderAPI;
  if (api && api.onRealPlaceOsmProgress) api.onRealPlaceOsmProgress((p) => {
    if (!V || !V.download) return;
    if (!V.download.p || p.server !== V.download.p.server) V.download.since = Date.now();
    V.download.p = p;
    montrerLeTelechargement();
  });
  $('realPlaceClose').onclick = annulerOuFermer;
  $('realPlaceCancel').onclick = annulerOuFermer;
  $('realPlaceSearchForm').onsubmit = (e) => { e.preventDefault(); chercher(); };
  $('realPlaceQuery').addEventListener('input', suggerer);
  _rafraichirRecherche = wireSearchField(document.querySelector('#realPlaceSearchForm .champ-recherche'), {
    onClear: () => { $('realPlaceResults').hidden = true; } });
  $('realPlaceImport').onclick = creerOuSeConnecter;
  $('realPlaceSize').onchange = () => { if (V) { V.halfSize = Number($('realPlaceSize').value) / 2; dessiner(); } };
  // The level of detail: kept for the session (the select keeps it), and what it brings said under the row.
  $('realPlaceDetailLevel').onchange = () => { direLeNiveau(); verifierLeCompte(); };
  cablerLaCarte($('realPlaceMap'));
  // Esc and a click outside close it, as its neighbours (modal-stack.js).
  enregistrerFermeture('realPlaceModal', annulerOuFermer);
  const realPlaceModal = document.getElementById('realPlaceModal');
  realPlaceModal.addEventListener('mousedown', (e) => { if (e.target === realPlaceModal) fermer(); });
}

/** The new Scene's window, at its first step: the choice. */
export function ouvrirNouvelleScene(){
  V = { view: { ...DEFAULT_VIEW }, zone: null, halfSize: Number($('realPlaceSize').value) / 2, name: null, country: null, busy: false };
  $('realPlaceChoice').hidden = false;
  $('realPlacePlace').hidden = true;
  $('realPlaceMonuments').hidden = true;
  $('realPlaceResults').hidden = true;
  $('realPlaceResults').replaceChildren();
  rendreLaConsigne();
  dire('');
  majBoutons();
  verifierLeCompte();
  $('realPlaceModal').classList.remove('hidden');
}

/** Realistic needs the Sketchfab account (#480c): asked once, the button says what it will do. */
async function verifierLeCompte(){
  const moi = V;
  if (!moi || $('realPlaceDetailLevel').value !== 'realistic') { majBoutons(); return; }
  const ok = await sketchfabConnecte();
  if (V !== moi) return;
  moi.sketchfab = ok;
  majBoutons();
}

/**
 * « Create the scene », or at Realistic without a Sketchfab account « Sign in to Sketchfab » (decided with
 * Durzo): the sign-in opens, and once it is done the creation starts.
 */
async function creerOuSeConnecter(){
  if (V && $('realPlaceDetailLevel').value === 'realistic' && V.sketchfab === false) {
    const moi = V;
    $('realPlaceImport').disabled = true;
    const ok = await signIn();
    if (V !== moi) return;
    moi.sketchfab = ok;
    majBoutons();
    if (!ok) { dire(tr('The Sketchfab sign-in did not finish.', 'La connexion à Sketchfab n\'a pas abouti.'), true); return; }
  }
  return importer();
}

/** The second step, from an existing place: search, map, zone. */
function montrerLeLieu(){
  if (!V) return;
  $('realPlaceChoice').hidden = true;
  $('realPlacePlace').hidden = false;
  requestAnimationFrame(() => { taillerLaCarte(); dessiner(); $('realPlaceQuery').focus(); });
}

/**
 * The import's progress: the step under way in the instructions' place, next to the zone's size (asked), and
 * at the bottom the bar (with the detail line above it). `step` null: nothing done yet.
 */
function montrerLaProgression(step, sub = 0, detail = null){
  const labels = { map: tr('Map data (OpenStreetMap)', 'Données de la carte (OpenStreetMap)'), country: tr('Country of the place', 'Pays du lieu'),
    buildings: tr('Buildings, streets and grounds', 'Bâtiments, rues et sols'),
    facades: tr('Facade colours (street photos)', 'Couleurs des façades (photos de rue)'),
    aerial: tr('Reading the aerial photo (IGN)', 'Lecture de la vue aérienne (IGN)'),
    models: tr('3D models (Sketchfab)', 'Modèles 3D (Sketchfab)'), textures: tr('Textures (Poly Haven)', 'Textures (Poly Haven)'), relief: tr('Relief', 'Relief'), scene: tr('Creating the scene', 'Création de la scène'),
    construction: buildStepLabel('buildings', step === 'construction' ? detail : null), ground: buildStepLabel('ground') };
  const i = step ? IMPORT_STEPS.indexOf(step) : -1;
  $('realPlaceProgress').hidden = false;
  $('realPlaceBar').style.width = `${Math.round((step ? importProgress(step, sub) : 0) * 100)}%`;
  $('realPlaceStep').textContent = i < 0 ? '' : `${labels[step]} · ${tr('step', 'étape')} ${i + 1}/${IMPORT_STEPS.length}`;
  // The zone's options are set: the progress takes their place (asked).
  $('realPlaceOptions').hidden = $('realPlaceDetailInfo').hidden = true;
}

/** Back to the instructions, the progress put away (an import failed or cancelled, or the window opened). */
function rendreLaConsigne(){
  $('realPlaceProgress').hidden = true;
  $('realPlaceOptions').hidden = $('realPlaceDetailInfo').hidden = false;
  direLeNiveau();
  montrerLeDetail('');
}

/** The step's detail line: shown when there is one, faded out (its height given back) when there is none. */
function montrerLeDetail(texte){
  const d = $('realPlaceDetail');
  if (texte) d.textContent = texte;
  d.classList.toggle('vide', !texte);
}

/** What the chosen level of detail brings (osm-scene.js, DETAIL_LEVELS): what is made, not a duration (asked). */
function direLeNiveau(){
  const niveau = $('realPlaceDetailLevel').value;
  $('realPlaceDetailInfo').textContent = niveau === 'simple'
    ? tr('Simple: the buildings\' volumes, default roofs, roads, paths, grounds, relief, trees and lamps.',
      'Simple : volumes des bâtiments, toits par défaut, routes, chemins, sols, relief, arbres et lampadaires.')
    : niveau === 'realistic'
      ? tr('Realistic: all of Detailed, and the facades: shutters, stone surrounds and shop windows, in the region\'s colours; their colour read on street photos (Panoramax) where there are some; in France, the aerial photo read for the real grounds, the trees and the roofs; the trees of the place, benches, lamps… as 3D models from Sketchfab (account needed).',
        'Réaliste : tout le niveau Détaillé, et les façades : volets, encadrements de pierre et vitrines, aux couleurs de la région ; leur teinte lue sur les photos de rue (Panoramax) quand il y en a ; en France, la vue aérienne lue pour les vrais sols, les arbres et les toits ; les arbres du lieu, bancs, lampadaires… en modèles 3D de Sketchfab (compte requis).')
      : tr('Detailed: also the real heights, roofs and materials (IGN, in France), pavements, road signs, shrubs and benches; trees of their species and street furniture as 3D models.',
        'Détaillé : en plus, hauteurs, toits et matériaux réels (IGN, en France), trottoirs, panneaux, buissons et bancs ; arbres de leur essence et mobilier en modèles 3D.');
}

/** The detail line of the map data: the server, the seconds spent on it, the bytes received. */
function montrerLeTelechargement(){
  const d = V && V.download;
  montrerLeDetail(d ? downloadDetail(d.p, (Date.now() - d.since) / 1000, S.appLang === 'en' ? 'en' : 'fr') : '');
}

/**
 * « Cancel » (and the cross, and Esc): during an import, the import stops at its next step and the Scene
 * being made is removed (importer); otherwise the window closes.
 */
function annulerOuFermer(){
  // The monuments' step (#475): closing keeps the generated buildings, the models chosen are dropped.
  if (V && V.monuments) { V.monuments.finir(false); return; }
  if (V && V.busy) {
    // At once (asked: a cancel waited for the request under way, up to 90 s): the requests are stopped in the
    // main process, and the window closes now. The import, when its await returns, finds no window (V null)
    // and stops; a Scene being built is removed by construireScene (cancelled() reads V).
    V.cancelled = true;
    const api = window.storyboarderAPI;
    if (api && api.realPlaceAbort) api.realPlaceAbort();
    V.busy = false;
    fermer();
    return;
  }
  fermer();
}

function fermer(){
  if (V && V.busy) return;   // an import under way finishes first (it creates the Scene)
  $('realPlaceModal').classList.add('hidden');
  // Closed, it forgets the search (asked): the next opening starts from an empty field.
  $('realPlaceQuery').value = '';
  _rafraichirRecherche();
  $('realPlaceResults').hidden = true;
  $('realPlaceResults').replaceChildren();
  clearTimeout(_suggestion.minuteur); _suggestion.n++;
  V = null;
}

function dire(texte, genre = false){
  const m = $('realPlaceStatus');
  m.textContent = texte || '';
  m.classList.toggle('erreur', genre === true);
  m.classList.toggle('chargement', genre === 'chargement');
}

function majBoutons(){
  $('realPlaceImport').disabled = !V || !V.zone || V.busy;
  // After a failed import, the same button tries again (asked).
  const seConnecter = !!(V && V.sketchfab === false && $('realPlaceDetailLevel').value === 'realistic');
  $('realPlaceImport').textContent = V && V.echec ? tr('Try again', 'Réessayer')
    : seConnecter ? tr('Sign in to Sketchfab', 'Se connecter à Sketchfab') : tr('Create the scene', 'Créer la scène');
  // During the import, « Create the scene » has nothing left to do (asked): only « Cancel » stays, full width.
  const busy = !!(V && V.busy);
  $('realPlaceImport').hidden = busy;
  document.querySelector('.real-place-actions').classList.toggle('seul', busy);
}

const ERREURS = () => ({
  network: tr('No connection to the service. Check your Internet connection.', 'Pas de connexion au service. Vérifiez la connexion à Internet.'),
  timeout: tr('The service is taking too long to answer. Try again in a moment.', 'Le service met trop de temps à répondre. Réessayez dans un instant.'),
  quota: tr('The service asks to wait a little before asking again.', 'Le service demande de patienter un peu avant de redemander.'),
  response: tr('The service sent an unexpected answer. Try again later.', 'Le service a renvoyé une réponse inattendue. Réessayez plus tard.'),
  zone: tr('This zone is too large.', 'Cette zone est trop grande.'),
  busy: tr('The OpenStreetMap servers are busy and did not send the map data. Try again in a moment, or with a smaller zone.',
    'Les serveurs OpenStreetMap sont surchargés et n\'ont pas envoyé les données de la carte. Réessayez dans un instant, ou avec une zone plus petite.'),
});
const erreur = (code) => ERREURS()[code] || ERREURS().response;

// ── Search ──────────────────────────────────────────────────────────────────────────────────────

async function chercher(){
  const q = $('realPlaceQuery').value.trim();
  if (!q || !V || V.busy) return;
  clearTimeout(_suggestion.minuteur); _suggestion.n++;
  dire(tr('Searching…', 'Recherche…'), 'chargement');
  const r = await window.storyboarderAPI.realPlaceSearch(q, tr('en', 'fr'));
  if (!V) return;
  if (r.error) { dire(erreur(r.error), true); return; }
  dire(r.places.length ? '' : tr('No place found.', 'Aucun lieu trouvé.'));
  montrerLesLieux(r.places);
}

/**
 * Suggestions while typing (asked): after a pause of SUGGESTION_MS, from three letters, the places the IGN and
 * Photon propose (main process, real-place.js) in the same list as a search. An answer that comes after newer
 * typing is dropped (`n`). Enter still searches (Nominatim).
 */
const SUGGESTION_MS = 350;
const _suggestion = { minuteur: null, n: 0 };
function suggerer(){
  clearTimeout(_suggestion.minuteur);
  const q = $('realPlaceQuery').value.trim();
  const n = ++_suggestion.n;
  if (q.length < 3 || !V || V.busy) { if (q.length < 3) $('realPlaceResults').hidden = true; return; }
  _suggestion.minuteur = setTimeout(() => {
    const api = window.storyboarderAPI;
    if (!api || !api.realPlaceSuggest) return;
    // Two services at once (main process, real-place.js): the IGN's (France, quick) shown as soon as it comes,
    // Photon's (the world) added after it. Both failed: said, gently (Enter still searches).
    const recus = { ign: null, photon: null };
    const montrer = () => {
      if (!V || n !== _suggestion.n) return;
      const places = [...(recus.ign && recus.ign.places) || [], ...(recus.photon && recus.photon.places) || []];
      const vus = new Set();
      const uniques = places.filter(p => { const k = `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`; if (vus.has(k)) return false; vus.add(k); return true; }).slice(0, 8);
      if (uniques.length) { dire(''); montrerLesLieux(uniques); return; }
      if (recus.ign && recus.photon && recus.ign.error && recus.photon.error) {
        dire(tr('Suggestions are unavailable for now: press Enter to search.', 'Suggestions indisponibles pour le moment : Entrée lance la recherche.'));
      }
    };
    for (const source of ['ign', 'photon']) {
      api.realPlaceSuggest(q, tr('en', 'fr'), source).then(r => { recus[source] = r || { error: 'response' }; montrer(); });
    }
  }, SUGGESTION_MS);
}

/** The list of places under the search field (a search's results, or suggestions). */
function montrerLesLieux(places){
  const liste = $('realPlaceResults');
  const r = { places };
  liste.replaceChildren(...r.places.map(p => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'real-place-result';
    b.textContent = p.name;
    // Chosen: the field takes its name and the place is found (asked: as if it had been searched).
    b.onclick = () => {
      clearTimeout(_suggestion.minuteur); _suggestion.n++;
      $('realPlaceQuery').value = p.name;
      _rafraichirRecherche();
      choisirLieu(p);
    };
    return b;
  }));
  liste.hidden = !r.places.length;
}

function choisirLieu(p){
  V.view = { lat: p.lat, lon: p.lon, z: 16 };
  V.zone = { lat: p.lat, lon: p.lon }; V.echec = false;
  V.name = p.name.split(',')[0].trim() || null;
  V.country = p.country;
  $('realPlaceResults').hidden = true;
  majBoutons();
  dessiner();
}

// ── The map (Web Mercator tiles) ────────────────────────────────────────────────────────────────

const monde = (lat, lon, z) => {
  const n = TILE * 2 ** z, s = Math.sin(lat * Math.PI / 180);
  return { x: (lon + 180) / 360 * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
};
const geo = (x, y, z) => {
  const n = TILE * 2 ** z;
  return { lon: x / n * 360 - 180, lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI };
};
/** Metres per pixel of the map at a latitude and zoom. */
const metresParPixel = (lat, z) => 40075016.686 * Math.cos(lat * Math.PI / 180) / (TILE * 2 ** z);

const tuiles = new Map();   // "z/x/y" → ImageBitmap | 'attente' | 'echec'

function taillerLaCarte(){
  const c = $('realPlaceMap'), r = c.getBoundingClientRect(), k = window.devicePixelRatio || 1;
  c.width = Math.max(1, Math.round(r.width * k)); c.height = Math.max(1, Math.round(r.height * k));
}

function dessiner(){
  if (!V) return;
  const c = $('realPlaceMap'), ctx = c.getContext('2d'), k = window.devicePixelRatio || 1;
  const W = c.width / k, H = c.height / k;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.fillStyle = '#d9d4cc';
  ctx.fillRect(0, 0, W, H);
  const { lat, lon, z } = V.view;
  const zi = Math.round(z), centre = monde(lat, lon, zi);
  const ox = centre.x - W / 2, oy = centre.y - H / 2, max = 2 ** zi;
  for (let ty = Math.floor(oy / TILE); ty <= Math.floor((oy + H) / TILE); ty++) {
    if (ty < 0 || ty >= max) continue;
    for (let tx = Math.floor(ox / TILE); tx <= Math.floor((ox + W) / TILE); tx++) {
      const x = ((tx % max) + max) % max, key = `${zi}/${x}/${ty}`;
      const t = tuiles.get(key);
      if (t && t !== 'attente' && t !== 'echec') ctx.drawImage(t, tx * TILE - ox, ty * TILE - oy, TILE, TILE);
      else if (!t) chargerTuile(zi, x, ty, key);
    }
  }
  if (V.zone) {
    const p = monde(V.zone.lat, V.zone.lon, zi), side = 2 * V.halfSize / metresParPixel(V.zone.lat, zi);
    ctx.strokeStyle = '#ff7a45'; ctx.lineWidth = 2;
    ctx.fillStyle = 'rgba(255,122,69,.15)';
    ctx.fillRect(p.x - ox - side / 2, p.y - oy - side / 2, side, side);
    ctx.strokeRect(p.x - ox - side / 2, p.y - oy - side / 2, side, side);
  }
}

async function chargerTuile(z, x, y, key){
  tuiles.set(key, 'attente');
  try {
    const r = await window.storyboarderAPI.realPlaceTile(z, x, y);
    if (!r || !r.data) { tuiles.set(key, 'echec'); return; }
    tuiles.set(key, await createImageBitmap(new Blob([r.data], { type: 'image/png' })));
    dessiner();
  } catch (e) { tuiles.set(key, 'echec'); }
}

function cablerLaCarte(c){
  let geste = null;
  c.addEventListener('pointerdown', (e) => {
    if (!V) return;
    c.setPointerCapture(e.pointerId);
    geste = { x: e.clientX, y: e.clientY, view: { ...V.view }, bouge: false };
  });
  c.addEventListener('pointermove', (e) => {
    if (!geste || !V) return;
    const dx = e.clientX - geste.x, dy = e.clientY - geste.y;
    if (!geste.bouge && Math.hypot(dx, dy) < 4) return;
    geste.bouge = true;
    const z = Math.round(geste.view.z), p = monde(geste.view.lat, geste.view.lon, z);
    const g = geo(p.x - dx, p.y - dy, z);
    V.view = { ...geste.view, lat: g.lat, lon: g.lon };
    dessiner();
  });
  c.addEventListener('pointerup', (e) => {
    if (!geste || !V) return;
    if (!geste.bouge && !V.busy) {
      // A click: the zone's centre, here. Its country is asked at import time.
      const r = c.getBoundingClientRect(), z = Math.round(V.view.z), p = monde(V.view.lat, V.view.lon, z);
      V.zone = geo(p.x + (e.clientX - r.left - r.width / 2), p.y + (e.clientY - r.top - r.height / 2), z); V.echec = false;
      V.country = null;
      majBoutons();
      dessiner();
    }
    geste = null;
  });
  c.addEventListener('wheel', (e) => {
    if (!V) return;
    e.preventDefault();
    const r = c.getBoundingClientRect(), z0 = Math.round(V.view.z);
    const z1 = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z0 + (e.deltaY < 0 ? 1 : -1)));
    if (z1 === z0) return;
    // The point under the cursor stays under it.
    const mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2;
    const p0 = monde(V.view.lat, V.view.lon, z0), sous = geo(p0.x + mx, p0.y + my, z0);
    const p1 = monde(sous.lat, sous.lon, z1), g = geo(p1.x - mx, p1.y - my, z1);
    V.view = { lat: g.lat, lon: g.lon, z: z1 };
    dessiner();
  }, { passive: false });
  window.addEventListener('resize', () => { if (V) { taillerLaCarte(); dessiner(); } });
}

// ── Import ──────────────────────────────────────────────────────────────────────────────────────

/** Imports the chosen zone. Resolves to { scene } once built, or { error } (a sentence, for an AI's tool). */
async function importer({ pourIA = false } = {}){
  if (!V || !V.zone || V.busy) return { error: 'No zone is chosen, or an import is already under way.' };
  const annule = { error: 'The import was cancelled by the user.' };
  const api = window.storyboarderAPI;
  V.busy = true; V.cancelled = false; V.echec = false;
  majBoutons();
  dire('');
  // THIS import's window: cancelled, it is closed at once (annulerOuFermer) and V becomes null, or another
  // window's state if the window is opened again meanwhile. Every step checks that it is still its own.
  const moi = V;
  const arrete = () => V !== moi || moi.cancelled;
  const centre = { ...V.zone }, halfSize = Math.min(V.halfSize, ZONE_SIDE_MAX / 2);
  const niveau = DETAIL_LEVELS.includes($('realPlaceDetailLevel').value) ? $('realPlaceDetailLevel').value : 'detailed';
  // Each step shows on the list before its work: an await lets the window draw it.
  const etape = async (step, sub = 0) => { montrerLaProgression(step, sub); await new Promise(ok => setTimeout(ok, 0)); };
  try {
    await etape('map');
    const { toGeo } = projector(centre);
    const nw = toGeo({ x: -halfSize, z: -halfSize }), se = toGeo({ x: halfSize, z: halfSize });
    // The longest step, with no known total: the line under the steps says which server, for how long,
    // and what has arrived, every second.
    V.download = { p: null, since: Date.now() };
    const tick = setInterval(montrerLeTelechargement, 1000);
    let extrait;
    const bbox = { south: se.lat, west: nw.lon, north: nw.lat, east: se.lon };
    try { extrait = await api.realPlaceOsm(bbox); }
    finally { clearInterval(tick); if (V === moi) { V.download = null; montrerLeTelechargement(); } }
    if (arrete()) return annule;
    if (extrait.error) { V.echec = true; dire(erreur(extrait.error), true); return { error: `The map data could not be downloaded (${extrait.error}).` }; }
    await etape('country');
    let country = V.country;
    if (!country) { const c = await api.realPlaceCountry(centre.lat, centre.lon); country = (c && c.country) || null; }
    if (arrete()) return annule;
    await etape('buildings');
    // France: the IGN's surveyed buildings (heights, roofs, materials), matched to OSM's. Without them (no
    // answer, another country) OSM alone, as before.
    let survey = null, records = null;
    if (country === 'fr' && niveau !== 'simple' && api.realPlaceBdTopo) {
      // The BDNB's records with it (bdnb.js: year built, levels, materials). Never blocking: without an answer,
      // as before.
      const asked = api.realPlaceBdnb ? api.realPlaceBdnb(bdnbBox(bbox)).catch(() => null) : null;
      const s = await api.realPlaceBdTopo(bbox);
      const r = await asked;
      if (arrete()) return annule;
      if (s && s.json) survey = readBdTopo(s.json, centre);
      if (r && Array.isArray(r.rows)) records = readBdnb(r.rows, centre);
    }
    // The plants of the place (flora.js, GBIF), asked now, read once the trees are known (any country).
    const flore = niveau !== 'simple' ? lireLaFlore(centre) : null;
    // France: the LiDAR's heights (height-reading.js): the real eaves and roofs, the trees' heights.
    const hauteurs = country === 'fr' && niveau !== 'simple' ? await lireLesHauteurs({ toGeo, halfSize, country }) : null;
    if (arrete()) return annule;
    const translated = translateOsm(extrait.json, { centre, halfSize, country: country || 'world', translate: tr, survey, records, detail: niveau, heights: hauteurs });
    console.info(`[real-place] ${translated.buildings.length} buildings, ${translated.entrances} OSM entrances`);
    // Realistic: the facades' colours read on street photos (#474c). Never blocking: without photos, as before.
    const photoCredits = [];
    // France, Detailed and Realistic: the woods, orchards, heaths and hedges the IGN surveys, filled with built-in
    // trees and shrubs (vegetation-zones.js, #482a/b). Never blocking: without an answer, as before.
    if (country === 'fr' && niveau !== 'simple' && api.realPlaceVegetation) {
      const v = await api.realPlaceVegetation(bbox);
      if (arrete()) return annule;
      if (v && (v.forests || v.zones || v.plots)) {
        // The farm plots (#481, the RPG): each a Zone of its crop's ground; vineyards, orchards, olive and nut groves
        // with their rows (drawn as copies at render time).
        // The BD TOPO's vineyards after them: where the RPG has none (vines not declared).
        const plots = readPlots(v.plots, centre);
        const rpgGrounds = addPlotGrounds(translated, plots, halfSize);
        const grounds = rpgGrounds + addPlotGrounds(translated, readBdTopoVines(v.zones, centre), halfSize);
        if (rpgGrounds) {
          photoCredits.push(tr(RPG_CREDIT.en, RPG_CREDIT.fr));
          console.info(`[real-place] farm plots: ${grounds} grounds`);
        }
        const existing = translated.elements.filter(e => TREE_TYPES.includes(e.objType) || e.objType === 'buisson');
        const added = fillVegetation(readVegetation(v, centre), { halfSize, existing });
        translated.elements.push(...added);
        console.info(`[real-place] vegetation: ${added.length} trees and shrubs filled`);
        if (added.some(e => e.source === 'bdforet')) photoCredits.push(tr(BD_FORET_CREDIT.en, BD_FORET_CREDIT.fr));
      }
    }
    // France, Detailed and Realistic: the hedges, sports grounds, cemeteries (their graves) and waters the BD TOPO
    // surveys and OSM has not (bdtopo-extras.js, #482f).
    let parcelles = null;
    if (country === 'fr' && niveau !== 'simple' && api.realPlaceExtras) {
      const x = await api.realPlaceExtras(bbox);
      if (arrete()) return annule;
      if (x && !x.error) {
        parcelles = x.parcels || null;
        const n = addExtras(translated, x, centre, halfSize);
        console.info(`[real-place] extras: ${n.hedges} hedges, ${n.sports} sports grounds, ${n.cemeteries} cemeteries (${n.graves} graves), ${n.waters} waters`);
      }
    }
    // France, Detailed and Realistic: the hedges no one mapped (gardens), read on the LiDAR's heights, where its
    // classes allow (hedge-reading.js, #493); out of the buildings, the roads (and their parked cars), the known
    // barriers. Never blocking: without the class map, the heights alone.
    const classes = hauteurs ? await classesDuLidar(hauteurs, { toGeo, halfSize, country }) : null;
    if (arrete()) return annule;
    if (hauteurs) {
      const cells = classes && classes.hedges;
      const { rings, lines } = obstaclesOf(translated);
      const hedges = readHedges(hauteurs, { rings, lines: lines.map(l => (l.kind === 'route' ? { ...l, half: l.half + 1 } : l)), cells });
      for (const hd of hedges) {
        translated.paths.push({ kind: 'haie', world: { pts: hd.pts, width: Math.min(3, Math.max(0.8, hd.width)) }, wallHeight: hd.rise,
          wallThickness: Math.min(1.5, Math.max(0.6, hd.width)), source: 'lidar' });
      }
      console.info(`[real-place] hedges read on the LiDAR: ${hedges.length}${cells ? '' : ' (no class map)'}`);
    }
    // France, Detailed and Realistic: the walls, fences and hedges of the gardens, along the cadastre's parcels, by
    // rules, the walls the LiDAR confirms at their height (parcel-fences.js, #495).
    if (parcelles) {
      const fences = parcelFences(builtParcels(parcelles, translated, { toLocal: projector(centre).toLocal }), translated,
        { halfSize, heights: hauteurs, walls: classes && classes.walls });
      translated.paths.push(...fences);
      console.info(`[real-place] garden limits: ${fences.length} (${fences.filter(f => f.source === 'lidar').length} walls the LiDAR confirms)`);
    }
    // France, Detailed and Realistic: the crosses, calvaries, wind turbines, masts and bell towers the IGN surveys
    // (landmarks.js, #482d), those OSM has not already.
    if (country === 'fr' && niveau !== 'simple' && api.realPlaceLandmarks) {
      const l = await api.realPlaceLandmarks(bbox);
      if (arrete()) return annule;
      if (l && l.json) {
        const added = readLandmarks(l.json, centre, { halfSize, existing: translated.elements });
        translated.elements.push(...added);
        console.info(`[real-place] landmarks: ${added.length} added`);
      }
    }
    if (niveau === 'realistic') {
      await etape('facades');
      photoCredits.push(...(await couleursDesFacades(translated, bbox, centre, (sub) => montrerLaProgression('facades', sub), arrete) || []));
      if (arrete()) return annule;
      // The aerial photo, read (France): real grounds, missing trees, lawns, roofs. Never shown nor kept.
      await etape('aerial');
      const lu = await lireLaVueAerienne(translated, { toGeo, halfSize, country, south: centre.lat < 46 });
      if (arrete()) return annule;
      if (lu) photoCredits.push(tr(AERIAL_CREDIT.en, AERIAL_CREDIT.fr));
    }
    // France, Detailed and Realistic: the bare earth's colour from the soil map (soils.js, #482e); at the
    // « Realistic » level, its texture from Poly Haven, once into « My textures ». Never blocking.
    if (country === 'fr' && niveau !== 'simple' && api.realPlaceSoils && translated.zones.some(z => z.terrainType === 'terre')) {
      const r = await api.realPlaceSoils(bbox);
      if (arrete()) return annule;
      const kinds = r && r.json ? applySoils(translated.zones, readSoils(r.json, centre)) : [];
      console.info(`[real-place] soils: ${kinds.join(', ') || 'none'}`);
      if (niveau === 'realistic' && kinds.length) {
        let laid = 0;
        for (const kind of kinds) {
          const id = await textureDeLaTerre(kind);
          if (arrete()) return annule;
          if (!id) continue;
          for (const z of translated.zones) if (z.soil === kind) { z.terrainType = id; delete z.terrainColor; laid++; }
        }
        if (laid) photoCredits.push(tr('Bare earth: Poly Haven textures (CC0)', 'Terre nue : textures Poly Haven (CC0)'));
      }
    }
    // The trees and shrubs OSM says nothing of (and those read on the aerial photo) take the place's forms.
    const flora = flore ? await flore : null;
    if (arrete()) return annule;
    if (flora) {
      console.info(`[real-place] flora: ${applyFlora(translated.elements, flora)} trees and shrubs drawn`, flora.trees);
      photoCredits.push(tr(FLORA_CREDIT.en, FLORA_CREDIT.fr));
    }
    // The trees' heights (OSM's, and those read on the aerial photo), measured; the LiDAR's credit.
    if (hauteurs) {
      for (const e of translated.elements) {
        if (!TREE_TYPES.includes(e.objType)) continue;
        const h = treeHeightAt(hauteurs, e.x, e.z);
        if (h) e.height = h;
      }
      photoCredits.push(tr(LIDAR_CREDIT.en, LIDAR_CREDIT.fr));
    }
    // Clear of the buildings, roads and walls (placement-clearance.js): moved a little, or left out.
    const obstacles = obstaclesOf(translated);
    const libre = clearOfObstacles(translated.elements, obstacles);
    console.info(`[real-place] clearance: ${libre.moved} objects moved, ${libre.removed} left out`);
    // Detailed and Realistic: the café terraces OSM tells of (terraces.js), each a group of objects, laid where
    // they stand clear of the carriageways, the buildings and the objects already there.
    if (niveau !== 'simple') {
      const t = layTerraces(translated, { obstacles, nameOf: (cafe) => terraceLabel(cafe, S.appLang === 'en' ? 'en' : 'fr') });
      console.info(`[real-place] terraces: ${t.terraces} of ${(translated.terraces || []).length}, ${t.tables} tables`);
    }
    // Detailed and Realistic (#480f): the bank's models in the built-in objects' place, a tree of its genus.
    if (niveau !== 'simple') {
      const bank = applyBank(translated.elements, { flora, rural: translated.builtShare < 0.15, lang: S.appLang === 'en' ? 'en' : 'fr' });
      // Loaded before the Scene is laid (seen: without, the models stood as boxes until the Project reopened).
      if (bank.used.length) { try { await preloadModels(bank.used.map(m => BANK_PREFIX + m.file)); } catch (e) { /* boxes stand in */ } }
      if (arrete()) return annule;
      console.info(`[real-place] model bank: ${bank.n} elements, ${bank.used.length} models; EZ-Tree: ${bank.species} trees`);
      // Our generated trees' crowns out of the buildings: turned, moved, or another variant (placement-clearance.js).
      const couronnes = fitCrowns(translated.elements, obstacles, (essence, variante) => crownOf(essence, variante));
      console.info(`[real-place] crowns: ${couronnes.turned} turned, ${couronnes.moved} moved, ${couronnes.regrown} regrown, ${couronnes.crossing} still crossing`);
      photoCredits.push(...bank.used.map(m => bankCredit(m, S.appLang === 'en' ? 'en' : 'fr')));
    }
    // No two trunks against each other, whatever put them there (sources, moves): placement-clearance.js.
    console.info(`[real-place] trees apart: ${spaceTrees(translated.elements)} left out`);
    // Realistic (#480c): the stores' models for what the bank has not.
    if (niveau === 'realistic') {
      await etape('models');
      const credits = await choisirLesModeles(translated, flora, (sub, texte) => { montrerLaProgression('models', sub); montrerLeDetail(texte || ''); }, arrete);
      if (arrete()) return annule;
      montrerLeDetail('');
      photoCredits.push(...credits);
      // The stores' textures in the bundled ones' place: facades, grounds, Paths (realistic-textures.js).
      await etape('textures');
      const needs = realisticNeeds(translated, { south: centre.lat < 46 });
      const ids = {};
      for (let k = 0; k < needs.length; k++) {
        montrerLaProgression('textures', k / needs.length);
        montrerLeDetail(needs[k].polyhaven);
        const id = await textureDuStore(needs[k].polyhaven, needs[k].usages);
        if (arrete()) return annule;
        if (id) ids[needs[k].slot] = id;
      }
      montrerLeDetail('');
      const laid = applyRealisticTextures(translated, ids);
      console.info(`[real-place] store textures: ${Object.keys(ids).length} of ${needs.length} (${needs.map(n => n.polyhaven).join(', ') || 'none'}), ${laid} surfaces`);
      if (laid) photoCredits.push(tr('Facades, grounds and paths: Poly Haven textures (CC0)', 'Façades, sols et tracés : textures Poly Haven (CC0)'));
    }
    await etape('relief');
    const relief = await reliefDuLieu(centre, halfSize, country, (sub) => montrerLaProgression('relief', sub), arrete);
    if (arrete()) return annule;
    await etape('scene');
    const contenu = sceneContentOf(translated, { panelId: null, newId, nameOf: nomDuTrace,
      altitudes: relief && relief.altitudes, reliefCredit: relief && relief.credit });
    contenu.credits.push(...photoCredits);
    // The Paths' canvas is the new Scene's: creerScene attaches them to it.
    const scene = _rappels.creerScene(contenu, { nom: V.name || tr('Real place', 'Lieu réel'), demiCote: halfSize,
      lieu: { lat: centre.lat, lon: centre.lon, size_m: halfSize * 2, detail: niveau, country: country || null, ...(flora ? { flora } : {}) } });
    // Then built behind this window, which shows it to the end (scene-loading.js): one bar, start to end.
    // Cancelled: the Scene is removed (construireScene).
    const fini = await _rappels.construireScene(scene, {
      onProgress: (step, sub, detail) => montrerLaProgression(step === 'buildings' ? 'construction' : 'ground', sub, detail),
      cancelled: arrete,
    });
    if (V !== moi) return fini ? { scene } : annule;
    V.busy = false;
    // The last step, when the place holds known monuments (#475): models chosen, laid on « Finish ».
    // ⚠️ AN IMPORT ASKED BY AN AI DOES NOT WAIT FOR IT (#480d, decided with Durzo: the window stays open on it for
    // the user, it blocks no one else). It waited for a click nobody gave: the AI's call never ended, and its
    // previews waited for the window to close, in vain.
    // Only the monuments the store has a model of (#480d, decided with Durzo): asked beforehand; none, no step.
    const trouves = fini ? await monumentsTrouves(scene) : [];
    if (V !== moi) return { scene };
    // And the models the stores gave its objects (#480d, decided by Durzo: reviewed, replaced or removed).
    const modeles = fini ? reviewRows(scene.pages[0].objects, BANK_PREFIX) : [];
    if (fini && (trouves.length || modeles.length)) {
      const revue = etapeMonuments(scene, trouves, modeles).then(() => { if (V === moi) fermer(); });
      if (!pourIA) await revue;
      return { scene };
    }
    fermer();
    return fini ? { scene } : annule;
  } catch (e) {
    console.error('[real-place]', e);
    if (V !== moi) return annule;
    V.echec = true;
    dire(erreur('response'), true);
    return { error: `The import failed inside Storyboarder: ${e && e.message ? e.message : e}` };
  } finally {
    // Still open (failed): the instructions come back; the error stays said. Not over the review an AI's import
    // left open (#480d): it is the window's step now.
    if (V === moi) { V.busy = false; if (!V.monuments) { rendreLaConsigne(); majBoutons(); } }
  }
}

/**
 * AN IMPORT ASKED BY AN AI (mcp-tools.js, create_scene_from_place): the « New scene » window opens on the
 * place, as if the user had chosen it, and imports it; the user sees the progress and may cancel. The place by
 * name (`query`: the first place found) or by `lat` and `lon`. Resolves to { scene } or { error }.
 */
export async function importerPourIA({ query = null, lat, lon, sideM = 200, detail = 'detailed', name = null }){
  if (V && V.busy) return { error: 'An import is already under way in Storyboarder: wait for it to end, then try again.' };
  // The last import's review waits for the user (its window open): a new import would drop it.
  if (V && V.monuments) return { error: 'The « New scene » window waits for the user to review the last import: ask them to finish it, then try again.' };
  const api = window.storyboarderAPI;
  let place;
  if (query) {
    const r = await api.realPlaceSearch(query, tr('en', 'fr'));
    if (r.error) return { error: `The place search failed (${r.error}).` };
    if (!r.places.length) return { error: `No place found for « ${query} ». Try another wording, or give lat and lon.` };
    place = r.places[0];
  } else {
    place = { lat, lon, name: name || tr('Real place', 'Lieu réel'), country: null };
  }
  ouvrirNouvelleScene();
  montrerLeLieu();
  choisirLieu(place);
  V.halfSize = Math.min(sideM, ZONE_SIDE_MAX) / 2;
  const taille = $('realPlaceSize');
  if ([...taille.options].some(o => Number(o.value) === sideM)) taille.value = String(sideM);
  if (DETAIL_LEVELS.includes(detail)) { $('realPlaceDetailLevel').value = detail; direLeNiveau(); }
  dessiner();
  return importer({ pourIA: true });
}

/**
 * Is an import being made (for the AI's previews, mcp-link.js)? Not once it waits for the user's review: the
 * Scene is made, it may be drawn.
 */
export const importEnCours = () => !!(V && V.busy);

/**
 * THE LIDAR'S HEIGHTS (height-reading.js reads them; here the network): the MNH of the zone as floats, or null
 * (outside France, no answer: the heights come from the survey and OSM, as before). Never kept.
 */
/**
 * THE MODELS OF A REALISTIC IMPORT (realistic-models.js decides; here the store): for each use the place holds
 * (the most present first), its searches on Sketchfab, the first fit results downloaded quietly into « My
 * models » (or taken there, already downloaded), MAX_DOWNLOADS at most; then given to the elements. Never
 * blocking: without an account, an answer or a fit result, the built-in objects stay. Returns the credits.
 */
async function choisirLesModeles(translated, flora, progression, arrete){
  const api = window.storyboarderAPI;
  if (!api || !api.storeChercher || !(await sketchfabConnecte())) { console.warn('[real-place] models: no Sketchfab account'); return []; }
  await rafraichirPossedes();
  const usages = usagesOf(translated.elements);
  const models = {}, credits = [];
  let downloads = 0;
  for (const [k, { usage }] of usages.entries()) {
    const want = MODEL_USAGES[usage].variants, chosen = [];
    const queries = queriesFor(usage, flora);
    for (const [qi, q] of queries.entries()) {
      if (chosen.length >= want) break;
      progression(k / usages.length, tr(`Searching: ${q}`, `Recherche : ${q}`));
      let page;
      try { page = await api.storeChercher('sketchfab', { texte: q, facesMax: FACES.max }); } catch (e) { page = null; }
      if (arrete()) return [];
      // A broadleaved tree: one variant per genus of the place, the rest from « tree ».
      const cap = usage === 'arbre' && qi < queries.length - 1 ? chosen.length + 1 : want;
      for (const r of candidatesFor(usage, page && page.resultats)) {
        if (chosen.length >= Math.min(want, cap)) break;
        if (chosen.some(c => c.id === r.id)) continue;
        const owned = !!dejaPossede(r);
        if (!owned && downloads >= MAX_DOWNLOADS) break;
        progression((k + 0.5) / usages.length, tr(`Downloading: ${r.nom}`, `Téléchargement : ${r.nom}`));
        const d = await telechargerEnSilence(r);
        if (arrete()) return [];
        if (!d.ok) continue;
        if (!d.deja) downloads++;
        chosen.push({ id: r.id, fichier: d.fichier, nom: r.nom });
        credits.push(tr(`"${r.nom}" by ${r.auteur.nom}, ${r.licence.libelle}, Sketchfab`, `« ${r.nom} » par ${r.auteur.nom}, ${r.licence.libelle}, Sketchfab`));
      }
    }
    if (chosen.length) models[usage] = chosen;
  }
  const files = Object.values(models).flat().map(m => m.fichier);
  if (files.length) {
    try { await preloadModels(files); } catch (e) { /* the box stands in until the file is read */ }
    for (const list of Object.values(models)) for (const m of list) { const l = getLoadedModel(m.fichier); if (l && l.ratioLargeur > 0) m.ratio = l.ratioLargeur; }
  }
  const n = applyModels(translated.elements, models);
  console.info(`[real-place] models: ${n} elements, ${files.length} models (${downloads} downloaded)`, Object.fromEntries(Object.entries(models).map(([u, l]) => [u, l.map(m => m.nom)])));
  return [...new Set(credits)];
}

/** The flora of the place (flora.js), or null (no answer: the trees stay as OSM says, broadleaved by default). */
async function lireLaFlore(centre){
  const api = window.storyboarderAPI;
  if (!api || !api.realPlaceFlora) return null;
  try {
    const r = await api.realPlaceFlora(centre.lat, centre.lon, FLORA_RADIUS_KM);
    const f = r && r.json ? floraOf(r.json) : null;
    if (!f) console.warn('[real-place] flora: none', r && r.error);
    return f;
  } catch (e) { console.warn('[real-place] flora:', e.message); return null; }
}

/**
 * THE LIDAR'S CLASSES (hedge-reading.js decides; here the network and the pixels): the class map over the heights'
 * grid, decoded in memory and dropped: the cells where a hedge may stand and where a wall may be read
 * (`{ hedges, walls }`: hedgeCells, wallCells), or null.
 */
async function classesDuLidar(grille, { toGeo, halfSize, country }){
  const api = window.storyboarderAPI;
  const plan = heightPlan({ toGeo, halfSize, country });
  if (!plan || !api || !api.realPlaceLidarClasses || typeof createImageBitmap !== 'function') return null;
  const r = await api.realPlaceLidarClasses(plan.bbox, plan.width, plan.height);
  if (!r || !r.data) { console.warn('[real-place] lidar classes: none', r && r.error); return null; }
  try {
    const bmp = await createImageBitmap(new Blob([r.data], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width; canvas.height = bmp.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    const map = ctx.getImageData(0, 0, bmp.width, bmp.height);
    bmp.close();
    return { hedges: hedgeCells(map, grille), walls: wallCells(map, grille) };
  } catch (e) { console.warn('[real-place] lidar classes', e); return null; }
}

async function lireLesHauteurs({ toGeo, halfSize, country }){
  const api = window.storyboarderAPI;
  const plan = heightPlan({ toGeo, halfSize, country });
  if (!plan || !api || !api.realPlaceHeightGrid) return null;
  const r = await api.realPlaceHeightGrid(plan.bbox, plan.width, plan.height);
  if (!r || !r.data) { console.warn('[real-place] heights: none', r && r.error); return null; }
  // A copy into an aligned buffer: the bytes may start anywhere in theirs.
  const octets = new Uint8Array(r.data.length);
  octets.set(r.data);
  return heightGrid(new Float32Array(octets.buffer), plan.width, halfSize);
}

/**
 * THE AERIAL PHOTO, READ (aerial-reading.js decides; here the network and the pixels): the IGN's orthophoto of
 * the zone, decoded in memory, read metre by metre, then dropped (never shown nor kept, decided). Changes
 * `translated` in place; true when something was read from it (its credit is then due), false otherwise.
 */
/**
 * The texture of a kind of bare earth (#482e, « Realistic »): its Poly Haven texture (SOIL_KINDS), as
 * `textureDuStore` gives it for the Ground; null without one.
 */
function textureDeLaTerre(kind){
  const id = SOIL_KINDS[kind] && SOIL_KINDS[kind].polyhaven;
  return id ? textureDuStore(id, ['sol']) : Promise.resolve(null);
}

/**
 * A Poly Haven texture (« Realistic », #482e and #480c-2), in « My textures » already or downloaded there now (1k),
 * then known to the Ground, the Paths and the buildings (textures-utilisateur.js). Its id (`tex:…`), or null (no
 * network, or a texture that does not serve every one of `usages`: the bundled one then).
 */
async function textureDuStore(id, usages){
  const api = window.storyboarderAPI;
  if (!id || !api || !api.texturesMes || !api.texturesOptions || !api.texturesTelecharger) return null;
  try {
    const owned = async () => ((await api.texturesMes()) || []).find(t => t.cle === `polyhaven:${id}`);
    let t = await owned();
    if (!t) {
      const o = await api.texturesOptions('polyhaven', id);
      const options = (o && Array.isArray(o.options)) ? o.options : [];
      const res = options.find(x => /^1k$/i.test(x.resolution)) || options[0];
      if (!res) return null;
      const d = await api.texturesTelecharger('polyhaven', id, res.resolution);
      if (!d || d.erreur) return null;
      t = await owned();
    }
    if (!t || !t.grain || !Array.isArray(t.usages) || !usages.every(u => t.usages.includes(u))) return null;
    await chargerTexturesUtilisateur(api);
    return idDeTexture(t);
  } catch (e) {
    console.warn('[real-place] store texture:', id, e && e.message);
    return null;
  }
}

async function lireLaVueAerienne(translated, { toGeo, halfSize, country, south }){
  const api = window.storyboarderAPI;
  const plan = aerialPhotoPlan({ toGeo, halfSize, country });
  if (!plan || !api || !api.realPlaceAerialPhoto || typeof createImageBitmap !== 'function') return false;
  const r = await api.realPlaceAerialPhoto(plan.bbox, plan.width, plan.height);
  if (!r || !r.data) return false;
  let photo;
  try {
    const bmp = await createImageBitmap(new Blob([r.data], { type: 'image/jpeg' }));
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width; canvas.height = bmp.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    photo = ctx.getImageData(0, 0, bmp.width, bmp.height);
    bmp.close();
  } catch (e) { console.warn('[real-place] aerial photo', e); return false; }
  const lu = readAerialPhoto(classGrid(photo, halfSize), translated, { south });
  console.info(`[real-place] aerial photo read: ${lu.grounds} grounds corrected, ${lu.trees} trees added, ${lu.lawn} m² of lawn, ${lu.roofs} roofs`);
  return lu.grounds + lu.trees + lu.lawn + lu.roofs > 0;
}

/**
 * THE MONUMENTS THE STORE HAS A MODEL OF (#480d): one search each (as « Find a 3D model » would make it, in
 * parallel), kept when one of its first results is the monument (monuments.js, modelFound). Without network or an
 * answer, none: nothing could be downloaded anyway.
 */
async function monumentsTrouves(scene){
  const api = window.storyboarderAPI;
  const liste = monumentsOf(scene.pages[0].objects);
  if (!liste.length || !api || !api.storeChercher) return [];
  montrerLeDetail(tr('Looking for models of the monuments…', 'Recherche de modèles des monuments…'));
  const vus = await Promise.all(liste.map(async (o) => {
    try {
      const page = await api.storeChercher('sketchfab', { texte: searchFor(o.monument), tri: 'pertinence' });
      return page && !page.erreur && modelFound(o.monument, page.resultats);
    } catch (e) { return false; }
  }));
  montrerLeDetail('');
  const trouves = liste.filter((o, i) => vus[i]);
  console.info(`[real-place] monuments: ${trouves.length} of ${liste.length} with a model in the store`);
  return trouves;
}

/**
 * THE MONUMENTS' STEP (#475, asked: the last of « New scene », in its window). One row per monument, its
 * name on the left, « Find a 3D model » on the right (the store; the model chosen and downloaded comes back
 * here, the button then « Replace with a building », which drops it). « Finish » lays the models chosen
 * (monuments-ui.js); closing (the cross, Esc) keeps the generated buildings. Resolves once done.
 */
function etapeMonuments(scene, liste, modeles = []){
  const choisis = new Map();   // building → model file
  const choixModeles = new Map();   // model file → { retirer: true } | { fichier }
  $('realPlacePlace').hidden = true;
  $('realPlaceChoice').hidden = true;
  $('realPlaceMonuments').hidden = false;
  const dessinerLigne = (o, ligne) => {
    const fichier = choisis.get(o);
    const nom = document.createElement('span');
    nom.className = 'monument-nom'; nom.textContent = o.monument.name;
    const texte = document.createElement('span');
    texte.className = 'monument-texte';
    texte.append(nom);
    if (fichier) {
      const modele = document.createElement('span');
      modele.className = 'monument-modele'; modele.textContent = fichier;
      texte.append(modele);
    }
    const bouton = document.createElement('button');
    bouton.type = 'button'; bouton.className = 'nav-btn';
    bouton.textContent = fichier ? tr('Replace with a building', 'Remplacer par un bâtiment') : tr('Find a 3D model', 'Chercher un modèle 3D');
    bouton.onclick = () => {
      if (choisis.has(o)) { choisis.delete(o); dessinerLigne(o, ligne); return; }
      chercherUnModele(o.monument, (f) => { choisis.set(o, f); dessinerLigne(o, ligne); });
    };
    ligne.replaceChildren(texte, bouton);
  };
  // A model the stores gave (#480d): « Replace » (the store, on its use's search; what you have shows first) and
  // « Remove » (its objects back to the built-in one); a choice made is said, and undone by « Keep ».
  const dessinerModele = (row, ligne) => {
    const c = choixModeles.get(row.fichier);
    const nom = document.createElement('span');
    nom.className = 'monument-nom'; nom.textContent = row.nom;
    const detail = document.createElement('span');
    detail.className = 'monument-modele';
    detail.textContent = c && c.retirer ? tr('Removed: the built-in object instead', 'Retiré : l\'objet intégré à la place')
      : c ? tr(`Replaced by ${c.fichier}`, `Remplacé par ${c.fichier}`)
        : tr(`${row.count} object(s)`, `${row.count} objet(s)`);
    const texte = document.createElement('span');
    texte.className = 'monument-texte';
    texte.append(nom, detail);
    const bouton = (libelle, faire) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'nav-btn'; b.textContent = libelle; b.onclick = faire;
      return b;
    };
    const boutons = c
      ? [bouton(tr('Keep', 'Garder'), () => { choixModeles.delete(row.fichier); dessinerModele(row, ligne); })]
      : [bouton(tr('Replace', 'Remplacer'), () => chercherUnModeleDUsage(row.usage, (f) => { choixModeles.set(row.fichier, { fichier: f }); dessinerModele(row, ligne); })),
        bouton(tr('Remove', 'Retirer'), () => { choixModeles.set(row.fichier, { retirer: true }); dessinerModele(row, ligne); })];
    ligne.replaceChildren(texte, ...boutons);
  };
  const titre = (texteEn, texteFr) => {
    const h = document.createElement('h4');
    h.className = 'real-place-revue-titre'; h.textContent = tr(texteEn, texteFr);
    return h;
  };
  const ligneDe = (dessiner) => (x) => {
    const ligne = document.createElement('div');
    ligne.className = 'monument-ligne';
    dessiner(x, ligne);
    return ligne;
  };
  $('realPlaceMonumentsIntro').hidden = !liste.length;
  $('realPlaceMonumentsList').replaceChildren(
    ...(liste.length && modeles.length ? [titre('Monuments', 'Monuments')] : []),
    ...liste.map(ligneDe(dessinerLigne)),
    ...(modeles.length ? [titre('3D models found in the stores', 'Modèles 3D trouvés dans les stores'),
      Object.assign(document.createElement('p'), { className: 'real-place-monuments-intro',
        textContent: tr('Chosen for you: replace one, or remove it to keep the built-in object.',
          'Choisis pour vous : remplacez-en un, ou retirez-le pour garder l\'objet intégré.') })] : []),
    ...modeles.map(ligneDe(dessinerModele)));
  return new Promise((resolve) => {
    const finir = async (poser) => {
      if (!V || !V.monuments) return;
      V.monuments = null;
      $('realPlaceMonumentsDone').onclick = null;
      if (poser) for (const [o, f] of choisis) await remplacerLeBatiment(scene, o, f);
      if (poser) await appliquerLaRevue(scene, modeles, choixModeles);
      $('realPlaceMonuments').hidden = true;
      resolve();
    };
    V.monuments = { finir };
    $('realPlaceMonumentsDone').onclick = () => finir(true);
  });
}

/** The most street photos read for one import: each is ~300-500 KB, and a 360° one serves many buildings. */
const PHOTOS_MAX = 60;

/**
 * THE FACADES' COLOURS FROM STREET PHOTOS (#474c; facade-colour.js decides, here the network and the pixels).
 * The zone's Panoramax photos; for each building the photo that best sees one of its facades; each photo
 * fetched once (the most useful first, PHOTOS_MAX at most), its pixels read at the facade's points; the
 * colour set on the building's facade (its texture kept, tinted). Returns the credit lines of the photos used.
 */
async function couleursDesFacades(translated, bbox, centre, avance, arrete){
  const api = window.storyboarderAPI;
  if (!api || !api.realPlaceStreetPhotos || typeof createImageBitmap !== 'function') return [];
  const r = await api.realPlaceStreetPhotos(bbox);
  if (arrete() || !r || !r.photos || !r.photos.length) return [];
  const { toLocal } = projector(centre);
  const photos = r.photos.map(p => ({ ...p, ...toLocal({ lat: p.lat, lon: p.lon }) }));
  const data = translated.buildings.map(e => facadesOf(e));
  // Each building's view; the outlines within 60 m may stand in between.
  const vues = new Map();
  data.forEach((d, i) => {
    if (!d.facades.length) return;
    const c = d.outline[0];
    const autres = data.filter((o, k) => k !== i && o.outline.some(q => Math.hypot(q.x - c.x, q.z - c.z) < 60)).map(o => o.outline);
    const v = bestView(d, photos, autres);
    if (!v) return;
    if (!vues.has(v.photo.id)) vues.set(v.photo.id, { photo: v.photo, items: [] });
    vues.get(v.photo.id).items.push({ entry: translated.buildings[i], view: v, eaves: d.eaves });
  });
  const parPhoto = [...vues.values()].sort((a, b) => b.items.length - a.items.length).slice(0, PHOTOS_MAX);
  const credits = new Set();
  let colores = 0;
  for (let k = 0; k < parPhoto.length; k++) {
    if (arrete()) return [];
    avance(k / parPhoto.length);
    const { photo, items } = parPhoto[k];
    const img = await api.realPlaceStreetPhoto(photo.url);
    if (arrete()) return [];
    if (!img || !img.data) continue;
    let pixels;
    try {
      const bmp = await createImageBitmap(new Blob([img.data], { type: 'image/jpeg' }));
      const canvas = document.createElement('canvas');
      canvas.width = bmp.width; canvas.height = bmp.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bmp, 0, 0);
      pixels = { ctx, width: bmp.width, height: bmp.height };
      bmp.close();
    } catch (e) { console.warn('[real-place] photo', e); continue; }
    for (const it of items) {
      const pts = samplePoints(it.view, it.eaves, { width: pixels.width, height: pixels.height });
      // Each point: the mean of a 5 × 5 pixel square (a single pixel is noise: a joint, a leaf).
      const lus = pts.map(({ u, v }) => {
        const x = Math.max(0, Math.min(pixels.width - 5, Math.round(u * pixels.width) - 2));
        const y = Math.max(0, Math.min(pixels.height - 5, Math.round(v * pixels.height) - 2));
        const d = pixels.ctx.getImageData(x, y, 5, 5).data;
        let r0 = 0, g0 = 0, b0 = 0;
        for (let i = 0; i < d.length; i += 4) { r0 += d[i]; g0 += d[i + 1]; b0 += d[i + 2]; }
        return [r0 / 25, g0 / 25, b0 / 25];
      });
      const c = wallColour(lus);
      if (!c) continue;
      const b = it.entry.building;
      b.facade = { texture: (b.facade && b.facade.texture) || null, couleur: c.colour };
      colores++;
      credits.add(tr(`Street photos: Panoramax (${photo.instance}, ${photo.license})`, `Photos de rue : Panoramax (${photo.instance}, ${photo.license})`));
    }
  }
  avance(1);
  console.info(`[real-place] facades coloured from street photos: ${colores} of ${translated.buildings.length} buildings, ${parPhoto.length} photos read`);
  return [...credits];
}

/**
 * The relief: the country's best provider, then the next ones; null if none answers (the Scene is then
 * flat, and the Scene still comes). Its requests one by one, at the provider's rate, so `avance(sub)` can
 * follow them.
 */
async function reliefDuLieu(centre, halfSize, country, avance = () => {}, arrete = () => false){
  // France: the LiDAR HD's terrain at 1 m, one request (#482c); not covered or no answer, the point service.
  const terrain = terrainPlan({ centre, halfSize, country });
  const api = window.storyboarderAPI;
  if (terrain && api && api.realPlaceTerrainGrid) {
    const r = await api.realPlaceTerrainGrid(terrain.bbox, terrain.side, terrain.side);
    if (arrete()) return null;
    if (r && r.data) {
      const octets = new Uint8Array(r.data.length);
      octets.set(r.data);
      const altitudes = reliefFromTerrain(new Float32Array(octets.buffer), terrain);
      if (altitudes) {
        avance(1);
        console.info(`[real-place] relief: ${TERRAIN_LIDAR.id}, ${Math.round(altitudes.missing * 100)} % without data`);
        return { altitudes, credit: TERRAIN_LIDAR.attribution };
      }
    }
    console.warn('[real-place] terrain: none, the point service instead', r && r.error);
  }
  for (let i = 0; ; i++) {
    const plan = planRelief({ centre, halfSize, country, providerIndex: i });
    if (!plan || arrete()) return null;
    const answers = [];
    for (let k = 0; k < plan.requests.length; k++) {
      if (k) await new Promise(ok => setTimeout(ok, 1000 / plan.provider.perSecond));
      if (arrete()) return null;
      const r = await window.storyboarderAPI.realPlaceAltitudes([plan.requests[k]], plan.provider.perSecond);
      if (!r || !r.answers) break;
      answers.push(r.answers[0]);
      avance((k + 1) / plan.requests.length);
    }
    const altitudes = answers.length === plan.requests.length ? plan.assemble(answers) : null;
    if (altitudes) {
      // ⚠️ NOT Math.min(...a): a 400 m zone holds hundreds of thousands of altitudes, more arguments than the
      // stack takes (seen: « Maximum call stack size exceeded », the import stopped at its 7th step).
      let lo = Infinity, hi = -Infinity;
      for (const v of altitudes.altitudes) { if (v < lo) lo = v; if (v > hi) hi = v; }
      console.info(`[real-place] relief: ${plan.provider.id}, ${lo} to ${hi} m, ${Math.round(altitudes.missing * 100)} % without data`);
      return { altitudes, credit: plan.provider.attribution };
    }
  }
}
