/**
 * @file sidebar.js
 * Right-hand side panel (Panel/Bubble/Page/Camera menu) + "Elements" list.
 * Extracted from app.js. Refactor step B.12.
 *
 * Exported functions: renderSideElementRow, renderSidePersonas, renderTracéSideRow,
 * renderSidePagePanels, updateSidePanel, refreshCameraSliders, renderSideCameraGizmo,
 * refreshSceneTopDownBtn, closeRightPanelMenu,
 * + helpers re-exported for app.js: isSceneTopDownView, setPanelNumber,
 * getLinkedElementName, homeOwningPanel, exitCameraMode, elementsInPanel,
 * getRoomConnectedComponents.
 */

import { mursDevantMasques, fixerMursDevantMasques } from './batiment-murs-devant.js';
import { commandesDuMenu3D } from './commandes-3d.js';
import { modeSelonLaCamera3D } from './rotation-objet-3d.js';
import { policeADessiner, variantesDeLaPolice, policesImportees, nomsDesUsagesDeLaPolice } from './polices-utilisateur.js';
import { S, currentPage, currentPageData, hasCurrentVolume, isLockedScenePanel, panelsInPage, ensurePanelNumbers, tr } from './state.js';
import { estUnBatimentPlace, niveauDeCoupe, fixerCoupe, masquesDe, fixerMasques, resumeDesMasques } from './batiment-element.js';
import { niveauxTries } from './batiment-niveaux.js';
import { lumiereDeCase3D, projeterSurDome3D, geometrieDome3D,
  AZIMUTS_CARDINAUX } from './lighting-3d.js';
import { isImportedModel } from './model-store.js';
import { modelState } from './model-cache.js';
import { casePorteUneImage3D, imageDeLaCase3D, zoomDeLImage3D, cadrageParDefaut3D } from './image-store.js';
import { estPlancheImportee, estCaseImportee, cadrageLu, cadragePlancheParDefaut } from './planche-importee.js';
import { editionDesCasesActive, mettreEnSurbrillance, caseEnSurbrillance } from './import-planche-ui.js';
import { TRAIT_PLEIN, TRAIT_NET, opaciteRemplissageBulle } from './bubble-style.js';
import { formeDeLaBulle } from './bubble-shape.js';
import { textureDeLaBulle, teinteParDefautDeLaTexture, CHAMPS_RENDUS_PAR_LA_TEXTURE, couleurDeFondDeLaBulle3D,
         couleurTexteParDefautDeLaTexture,
         couleurContourTexteParDefautDeLaTexture } from './bubble-texture.js';
import { queuePeutSInverser3D, queueInverseeDeLaBulle3D } from './bubble-tail.js';
import { bibliothequeLue3D, styleCorrespondant3D, peutEnregistrerLeStyle3D } from './bubble-library.js';
import { bulleEstFusionnable3D, groupeDeLaBulle3D } from './bubble-merge.js';
import {
  OBJECT_TYPE_LABELS,
  BUBBLE_PADDING_DEFAULT, GROUND_TYPE_DEFS, teinteDuSol3D,
  WALL_TYPES,
} from './constants.js';
import { carreDeTexture } from './textures-store-ui.js';
import { clamp, libelleTypeObjet3D } from './utils.js';
import { icone, ICONE_TYPE_OBJET, ICONE_TRACÉ, ICONE_EMOTION } from './icones.js';
import { pxParMm, trouverFormat } from './formats.js';
import { estUneLumiere3D } from './light-source-3d.js';
import { groupeReplie, memoriserGroupe } from './section-memory.js';
import { groupsOf } from './object-group.js';
import {
  findOwningPanel, centerSceneCameraOnElement, centerSceneCameraOnRoom,
  panelCamBasis3D, projectAxisDir3D, panelSceneCache3D,
  elementNonVisible3D, cameraEnMouvement3D,
} from './scene3d.js';
import { getPanelPoints, drawCurrentPage, queueEffectiveDeLaBulle } from './draw.js';
import { stackRankLabel, noDescriptionLabel } from './i18n.js';

// ── Callbacks injected by app.js (avoids circular imports sidebar→app) ─────────────────────
// snapshot() (undo system) and the modal openers (src/modals.js to come, Step B.13)
// stay defined in app.js for now: they're received here via injection.
let _snapshot = null;
let _openPersonaModal = null;
let _openObjectModal = null;
let _openRoomModal = null;
let _openBuildingModal = null;
// #454a : le clic droit sur un Bâtiment ou une Pièce, « Modifier » (cf. batiment-editeur-ui.js).
let _openBatimentMenu = null;
let _openGroupMenu = null;
// #462b : le clic droit sur un Élément Terrain (« Modifier », l'Éditeur de terrain) ; sans événement,
// il modifie directement (double-clic).
let _openTerrainMenu = null;
// FIX (pre-existing bug, regression from extraction B.12): restoreSectionCollapseStates() (persistence
// of the right-hand panel's sections' collapsed/expanded state) lived in app.js/events.js, which tried
// to hook it at the end of updateSidePanel() by REASSIGNING the imported `updateSidePanel` binding
// (`updateSidePanel = function(){...}`), an ES import is a READ-ONLY binding, this
// reassignment threw a TypeError on every page load (silent: occurs at the very bottom
// of the file, after everything else had already initialized correctly). Injected here as a callback,
// like the modal openers above, and called directly from updateSidePanel (cf. further down).
let _restoreSectionCollapseStates = null;

export function setSidebarCallbacks({ snapshot, openPersonaModal, openObjectModal, openRoomModal, openBuildingModal, restoreSectionCollapseStates, openBatimentMenu, openTerrainMenu, openGroupMenu }) {
  _openBatimentMenu = openBatimentMenu;
  _openGroupMenu = openGroupMenu || null;
  _openTerrainMenu = openTerrainMenu || null;
  _snapshot = snapshot;
  _openPersonaModal = openPersonaModal;
  _openObjectModal = openObjectModal;
  _openRoomModal = openRoomModal;
  _openBuildingModal = openBuildingModal;
  _restoreSectionCollapseStates = restoreSectionCollapseStates;
}

// ── DOM references (right-hand side panel) ──────────────────────────────────────────────────────
const sidePersonas = document.getElementById('sidePersonas');
const sidePagePanels = document.getElementById('sidePagePanels');
const panelMenuHeader = document.getElementById('panelMenuHeader');
const bubbleMenuHeader = document.getElementById('bubbleMenuHeader');
const helpMenuHeader = document.getElementById('helpMenuHeader');
const pageMenuHeader = document.getElementById('pageMenuHeader');
const sidePagePanelsSection = document.getElementById('sidePagePanelsSection');
const sidePageBgSection = document.getElementById('sidePageBgSection');
const sidePageCadrageSection = document.getElementById('sidePageCadrageSection');
const sidePageEditionSection = document.getElementById('sidePageEditionSection');
const sidePageZoomInput = document.getElementById('sidePageZoomInput');
const sidePageZoomValue = document.getElementById('sidePageZoomValue');
const sidePageResetBtn = document.getElementById('sidePageResetBtn');
const sideDimsSection = document.getElementById('sideDimsSection');
const sideStackSection = document.getElementById('sideStackSection');
const sideBubbleStackSection = document.getElementById('sideBubbleStackSection');
const sideBorderSection = document.getElementById('sideBorderSection');
const sideGroundSection = document.getElementById('sideGroundSection');
const sideLightSection = document.getElementById('sideLightSection');
const sideLightCustom = document.getElementById('sideLightCustom');
const sideLightShadowsCheckbox = document.getElementById('sideLightShadowsCheckbox');
const sideLightDomeCanvas = document.getElementById('sideLightDomeCanvas');
const sideLightResetBtn = document.getElementById('sideLightResetBtn');
const sideLightModeSelect = document.getElementById('sideLightModeSelect');
const sideLightColorInput = document.getElementById('sideLightColorInput');
const sideLightIntensityRange = document.getElementById('sideLightIntensityRange');
const sideLightIntensityValue = document.getElementById('sideLightIntensityValue');
const sidePersonasSection = document.getElementById('sidePersonasSection');
const sideBatimentSection = document.getElementById('sideBatimentSection');
const sideImageSection = document.getElementById('sideImageSection');
const sideImageZoomInput = document.getElementById('sideImageZoomInput');
const sideImageZoomValue = document.getElementById('sideImageZoomValue');
const sideImageResetBtn  = document.getElementById('sideImageResetBtn');
const sideCadrageSection = document.getElementById('sideCadrageSection');
const sideImageName = document.getElementById('sideImageName');
const sideBubbleAppearanceSection = document.getElementById('sideBubbleAppearanceSection');
const sideBubbleBorderSection   = document.getElementById('sideBubbleBorderSection');
const sideBubbleStyleSection    = document.getElementById('sideBubbleStyleSection');
const sideDescSection = document.getElementById('sideDescSection');
const sideHelpSection = document.getElementById('sideHelpSection');
const sideCameraSection = document.getElementById('sideCameraSection');
const sideDescTitle = document.getElementById('sideDescTitle');
const sideDescInput = document.getElementById('sideDescInput');
const sideBubbleLobesWrap = document.getElementById('sideBubbleLobesWrap');
const sideBubbleSeparerWrap = document.getElementById('sideBubbleSeparerWrap');

/**
 * Une zone de saisie par LOBE quand la Bulle est fusionnée, la zone unique sinon.
 *
 * ⚠️ LES ZONES SONT ENGENDRÉES, PAS DÉCLARÉES DANS index.html. Leur nombre suit le groupe, qu'aucun
 * HTML figé ne peut annoncer — et un groupe peut en compter trois, le modèle l'autorisant depuis
 * #426a. Poser deux zones « parce que c'est le cas courant » aurait fait une fiche muette sur la
 * troisième réplique.
 *
 * ⚠️ ET LA ZONE UNIQUE DISPARAÎT ALORS. La laisser visible donnerait DEUX commandes pour le texte
 * du lobe sélectionné — celle d'en haut et la sienne dans la liste —, qui se contrediraient au
 * premier caractère. C'est le défaut que ce chantier traque depuis #425m.
 */
// ⚠️ LES ZONES DÉJÀ À L'ÉCRAN, ET POURQUOI IL FAUT S'EN SOUVENIR. La fiche se refait à CHAQUE
// redessin — `drawCurrentPage` appelle `updateSidePanel` sans condition —, et taper dans une zone
// déclenche un redessin. Reconstruire la liste à chaque passage détruisait donc la zone SOUS LE
// CURSEUR dès la première lettre : le champ perdait le focus, et il devenait impossible d'écrire
// dans une Bulle fusionnée. Rapporté à l'usage.
//
// On retient ce qui est affiché — les identifiants des lobes, dans l'ordre — pour ne reconstruire
// que lorsque le GROUPE a changé. Tant qu'il est le même, les zones restent en place et on se
// contente de rafraîchir leur contenu.
let _lobesAffiches3D = [];
let _zonesAffichees3D = [];

/** Pour les tests : oublier ce que la fiche croit avoir affiché. */
export function _oublierZonesDeLobes3D(){ _lobesAffiches3D = []; _zonesAffichees3D = []; }

function majZonesDeTexteDesLobes3D(sel){
  const groupe = groupeDeLaBulle3D(sel);
  const page = currentPageData();
  const lobes = groupe && page
    ? page.objects.filter(o => o.type === 'bulle' && groupeDeLaBulle3D(o) === groupe) : [];
  sideBubbleSeparerWrap.style.display = lobes.length ? 'block' : 'none';
  if (lobes.length < 2) {
    sideBubbleLobesWrap.style.display = 'none';
    sideBubbleLobesWrap.textContent = '';
    _lobesAffiches3D = []; _zonesAffichees3D = [];
    sideDescInput.style.display = 'block';
    return;
  }
  sideDescInput.style.display = 'none';
  sideBubbleLobesWrap.style.display = 'block';

  const ids = lobes.map(l => l.id);
  if (ids.length === _lobesAffiches3D.length && ids.every((id, i) => id === _lobesAffiches3D[i])) {
    // ⚠️ ON NE RÉÉCRIT PAS LA ZONE QUI A LE FOCUS. Y reposer la même valeur replace le curseur à la
    // fin du texte : corriger une faute au milieu d'une réplique deviendrait impossible, et le
    // symptôme serait plus sournois que celui qu'on vient de corriger — on écrit, mais pas où l'on
    // veut. Les AUTRES zones sont rafraîchies, parce qu'une annulation peut avoir changé leur texte.
    const focus = typeof document !== 'undefined' ? document.activeElement : null;
    lobes.forEach((lobe, i) => {
      const zone = _zonesAffichees3D[i];
      if (zone && zone !== focus) zone.value = lobe.description || '';
    });
    return;
  }

  sideBubbleLobesWrap.textContent = '';
  _lobesAffiches3D = ids;
  _zonesAffichees3D = [];
  lobes.forEach((lobe, i) => {
    // ⚠️ UN ENCART PAR LOBE, ET C'EST CELUI DE TOUT LE PANNEAU. `.tome-format` est le bloc de
    // réglage du menu de droite : le reprendre donne à ces zones le même cadre, le même fond et le
    // même rythme que les sections au-dessus, sans une sixième déclinaison des mêmes valeurs. Son
    // `label` est déjà composé en capitales fines par la feuille, comme « TAILLE DU CONTOUR ».
    const encart = document.createElement('div');
    encart.className = 'tome-format side-lobe';
    const etiquette = document.createElement('label');
    etiquette.textContent = tr(`Text ${i + 1}`, `Texte ${i + 1}`);
    const zone = document.createElement('textarea');
    zone.className = 'side-desc-input';
    zone.value = lobe.description || '';
    // ⚠️ L'ÉCOUTEUR TIENT SON LOBE PAR FERMETURE, ET NON PAR INDICE. Un indice se périmerait dès
    // qu'on sépare le groupe ou qu'on supprime une Bulle : la frappe irait alors dans la mauvaise
    // réplique, sans que rien ne le signale.
    zone.addEventListener('input', () => {
      // ⚠️ UN INSTANTANÉ PAR SAISIE, PAS PAR TOUCHE. Le drapeau retombe au `change`, quand la zone
      // perd le focus : sans lui, taper une réplique de trente caractères remplirait la pile
      // d'annulation de trente états et « annuler » reculerait d'une lettre.
      if (!S.sideBubbleLobeSnapshotTaken) {
        if (_snapshot) _snapshot();
        S.sideBubbleLobeSnapshotTaken = true;
      }
      lobe.description = zone.value;
      drawCurrentPage();
    });
    zone.addEventListener('change', () => { S.sideBubbleLobeSnapshotTaken = false; });
    encart.appendChild(etiquette);
    encart.appendChild(zone);
    sideBubbleLobesWrap.appendChild(encart);
    _zonesAffichees3D.push(zone);
  });
}
const sideBubbleFontWrap = document.getElementById('sideBubbleFontWrap');
const sideBubbleFontSizeWrap = document.getElementById('sideBubbleFontSizeWrap');
const descEmptyHint = document.getElementById('descEmptyHint');
const sideDims = document.getElementById('sideDims');
const sideGroundGrid = document.getElementById('sideGroundGrid');
const panelMenuTitle = document.getElementById('panelMenuTitle');
const panelMenuNumber = document.getElementById('panelMenuNumber');
const pageMenuNumber = document.getElementById('pageMenuNumber');
const sidePageBgColorInput = document.getElementById('sidePageBgColorInput');
const sideBorderToggle = document.getElementById('sideBorderToggle');
const sideBorderColorInput = document.getElementById('sideBorderColorInput');
const sideBorderColorWrap = document.getElementById('sideBorderColorWrap');
const sideBorderWidthSelect = document.getElementById('sideBorderWidthSelect');
const sideBorderWidthWrap = document.getElementById('sideBorderWidthWrap');
const sideStackLevel = document.getElementById('sideStackLevel');
const sideBubbleStackLevel = document.getElementById('sideBubbleStackLevel');
const sideBubbleFontSelect = document.getElementById('sideBubbleFontSelect');
const sideBubbleFontSizeInput = document.getElementById('sideBubbleFontSizeInput');
const sideBubbleTextOutlineWidthInput = document.getElementById('sideBubbleTextOutlineWidthInput');
const sideBubbleTextOutlineWidthValue = document.getElementById('sideBubbleTextOutlineWidthValue');
const sideBubbleTextOutlineWidthWrap = document.getElementById('sideBubbleTextOutlineWidthWrap');
const sideBubbleFontSizeValue = document.getElementById('sideBubbleFontSizeValue');
const sideBubbleBorderToggle     = document.getElementById('sideBubbleBorderToggle');
const sideBubbleBorderWidthSelect= document.getElementById('sideBubbleBorderWidthSelect');
const sideBubbleBorderColorInput = document.getElementById('sideBubbleBorderColorInput');
const sideBubbleBorderWidthWrap  = document.getElementById('sideBubbleBorderWidthWrap');
const sideBubbleBorderColorWrap  = document.getElementById('sideBubbleBorderColorWrap');
const sideBubbleBorderDashWrap   = document.getElementById('sideBubbleBorderDashWrap');
const sideBubbleBorderDashSelect = document.getElementById('sideBubbleBorderDashSelect');
const sideBubbleBorderRegularityWrap   = document.getElementById('sideBubbleBorderRegularityWrap');
const sideBubbleBorderRegularitySelect = document.getElementById('sideBubbleBorderRegularitySelect');
const sideBubbleFillOpacityInput = document.getElementById('sideBubbleFillOpacityInput');
const sideBubbleFillOpacityValue = document.getElementById('sideBubbleFillOpacityValue');
const sideBubbleTailShapeSelect = document.getElementById('sideBubbleTailShapeSelect');
const sideBubbleShapeSelect = document.getElementById('sideBubbleShapeSelect');
const sideBubblePaddingInput = document.getElementById('sideBubblePaddingInput');
const sideBubblePaddingValue = document.getElementById('sideBubblePaddingValue');
/**
 * Montre ou cache d'un bloc les réglages qui ne pilotent QUE le trait.
 *
 * ⚠️ QUATRE BLOCS, UNE SEULE DÉCISION. Épaisseur, couleur, motif et régularité n'ont aucun sens
 * quand la bordure est masquée : les laisser visibles proposerait de régler un trait qui ne sera
 * pas dessiné. La liste vivait en double — une copie dans la bascule d'events.js, une autre dans le
 * rafraîchissement de la fiche — et #425c en ajoutait deux entrées à chacune. Deux copies d'une
 * même décision ne concordent que le jour où on les écrit.
 *
 * ⚠️ L'OPACITÉ DU FOND N'EST PAS DANS LA LISTE, et c'est le point. Elle porte sur le remplissage,
 * pas sur le trait : une Bulle sans bordure reste une Bulle dont le fond se règle.
 */
/**
 * La bibliothèque de styles de Bulle, telle que la fiche la connaît.
 *
 * ⚠️ ELLE VIT ICI, ET NON DANS `S`. `S` est l'état du PROJET — ce qu'on enregistre dans le fichier
 * et ce que Ctrl+Z défait. Une bibliothèque de styles est un réglage de l'APPLICATION, partagé
 * entre tous les Projets et rangé dans `settings.json` : la mettre dans `S` l'aurait fait voyager
 * avec le Projet et annuler avec un Ctrl+Z, deux comportements que personne n'attend d'elle.
 */
let _bibliothequeStyles = [];

/** Remplace la bibliothèque connue de la fiche. Appelée au démarrage et après chaque ajout. */
export function definirBibliothequeStyles3D(brut){
  _bibliothequeStyles = bibliothequeLue3D(brut);
  return _bibliothequeStyles;
}

/** La bibliothèque courante. Lecture seule : le tableau rendu ne doit pas être modifié en place. */
export function bibliothequeStyles3D(){
  return _bibliothequeStyles;
}

/**
 * Met la section « Style » en accord avec la Bulle sélectionnée.
 *
 * ⚠️ TROIS DÉCISIONS, TOUTES INTERROGÉES ET AUCUNE REFAITE ICI. Le menu n'existe que si la
 * bibliothèque n'est pas vide ; le bouton s'éteint quand la Bulle porte déjà un style enregistré ;
 * l'entrée sélectionnée est celle qu'elle porte. Les trois viennent de `src/bubble-library.js` —
 * écrire « si un style correspond, je grise » serait une seconde copie de la règle qui choisit
 * l'entrée du menu, et ce chantier a vu quatre fois deux copies se contredire.
 */
export function majSectionStyleBulle3D(sel){
  const biblio = bibliothequeStyles3D();
  const liste = document.getElementById('sideBubbleStyleListWrap');
  const menu = document.getElementById('sideBubbleStyleSelect');
  const bouton = document.getElementById('sideBubbleStyleSaveBtn');
  if (!liste || !menu || !bouton) return;
  // ⚠️ UNE LISTE VIDE NE S'AFFICHE PAS. Un menu déroulant sans contenu est un contrôle visible et
  // inopérant — le défaut que ce dépôt nomme —, et il donnerait à croire que des styles existent.
  liste.style.display = biblio.length ? '' : 'none';
  const courant = styleCorrespondant3D(sel, biblio);
  if (biblio.length) {
    // ⚠️ LE MENU EST RECONSTRUIT À CHAQUE FOIS, ET C'EST SANS DANGER ICI. Un `<select>` n'a pas de
    // curseur à préserver, à la différence des zones de texte des lobes, qu'une reconstruction
    // arrachait sous les doigts (#426i). La première entrée est un NON-CHOIX, sans quoi une Bulle
    // qui ne porte aucun style afficherait le nom d'un style qu'elle n'a pas.
    menu.innerHTML = '';
    const vide = document.createElement('option');
    vide.value = '';
    vide.textContent = tr('No style', 'Aucun style');
    menu.appendChild(vide);
    biblio.forEach((entree, i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = entree.nom;
      menu.appendChild(opt);
    });
    menu.value = courant ? String(biblio.indexOf(courant)) : '';
  }
  /*
   * ⚠️ UN JEU DE BOUTONS OU L'AUTRE, JAMAIS UN BOUTON ÉTEINT. La première livraison grisait
   * « Enregistrer » quand la Bulle portait déjà un style : un contrôle visible et inopérant, le
   * défaut que ce dépôt nomme et refuse, et qui n'apprenait rien à qui le regardait. On montre
   * désormais ce qu'il y a à FAIRE — enregistrer un style qui n'existe pas, ou agir sur celui qu'on
   * porte. La décision n'a pas changé, seulement ce qu'on en fait.
   */
  const nouveau = peutEnregistrerLeStyle3D(sel, biblio);
  bouton.style.display = nouveau ? '' : 'none';
  for (const id of ['sideBubbleStyleRenameBtn', 'sideBubbleStyleDeleteBtn']) {
    const b = document.getElementById(id);
    if (b) b.style.display = nouveau ? 'none' : '';
  }
}

/**
 * Montre ou cache la case « Inverser la pointe », selon que la pointe choisie a un envers.
 *
 * ⚠️ EXPORTÉE POUR QUE LE GESTE PUISSE L'APPELER SANS REDESSINER TOUTE LA FICHE. Changer de pointe
 * doit faire apparaître ou disparaître la case immédiatement ; passer par `updateSidePanel`
 * reconstruirait les zones de texte sous le curseur, défaut déjà rencontré en #426e.
 */
export function majAffichageMiroirQueue3D(queue){
  const bloc = document.getElementById('sideBubbleTailMirrorWrap');
  if (bloc) bloc.style.display = queuePeutSInverser3D(queue) ? '' : 'none';
}

export function majAffichageReglagesTraitBulle3D(bordureVisible){
  const v = bordureVisible ? 'block' : 'none';
  for (const bloc of [sideBubbleBorderWidthWrap, sideBubbleBorderColorWrap,
                      sideBubbleBorderDashWrap, sideBubbleBorderRegularityWrap]) {
    if (bloc) bloc.style.display = v;
  }
}


const rightPanel = document.getElementById('rightPanel');
const camRotYInput = document.getElementById('camRotYInput');
const camRotXInput = document.getElementById('camRotXInput');
const camOrbitTargetSelect = document.getElementById('camOrbitTargetSelect');
const sideCameraRepere = document.getElementById('sideCameraRepere');
const sideCommandesSection = document.getElementById('sideCommandesSection');
const sceneTopDownBtn = document.getElementById('sceneTopDownBtn');


export function isSceneTopDownView(panel){
  if (!panel || !isLockedScenePanel(panel)) return false;
  const rotX = panel.camRotXTarget !== undefined ? panel.camRotXTarget : (panel.camRotX || 0);
  return Math.abs(rotX - Math.PI / 2) < 0.05;
}

export function setPanelNumber(page, panelObj, newNumber){
  const panels = panelsInPage(page);
  const total = panels.length;
  newNumber = clamp(Math.round(newNumber) || 1, 1, total);
  const others = panels.filter(p => p !== panelObj).sort((a, b) => (a.caseNumber || 0) - (b.caseNumber || 0));
  others.splice(newNumber - 1, 0, panelObj);
  others.forEach((p, i) => { p.caseNumber = i + 1; });
}

export function getLinkedElementName(o, page){
  if (!o || o.type !== 'objet3d' || !o.magnetWallId) return null;
  const wall = page.objects.find(w => w.id === o.magnetWallId);
  if (!wall) return null;
  // Tracé wall (low wall, fence, hedge, barrier)
  if (wall.type === 'tracé') {
    const tracéLabel = { muret: tr('Low wall', 'Muret'), cloture: tr('Fence', 'Clôture'),
    haie: tr('Hedge', 'Haie végétale'), barriere: tr('Road barrier', 'Barrière de route') };
    return wall.name || tracéLabel[wall.tracéType] || 'Tracé';
  }
  const wallName = wall.name || OBJECT_TYPE_LABELS[wall.objType] || 'Mur';
  // For a corner Wall, its two perpendicular sides are two distinct magnetism anchors
  // (cf. objectWallFaceSelect): specifying which one avoids having to open the Wall's modal to
  // figure it out, especially when several WallOpenings are magnetized to the same corner Wall on different sides.
  if (wall.objType === 'mur_coin') {
    const panLabel = (o.wallFace === 'B') ? 'Face 2' : 'Face 1';
    return wallName + ' — ' + panLabel;
  }
  return wallName;
}

export function edgeLengths(o){
  const pts = o.pts || getPanelPoints(o);
  const labels = S.appLang === 'en' ? ['Top', 'Right', 'Bottom', 'Left'] : ['Haut', 'Droite', 'Bas', 'Gauche'];
  return pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    return { label: labels[i] || tr(`Side ${i + 1}`, `${tr('Side', 'Côté')} ${i + 1}`), len: Math.hypot(q.x - p.x, q.y - p.y) };
  });
}

export function homeOwningPanel(el, page){
  if (el && el.homePanelId) {
    const home = page.objects.find(o => o.type === 'panel' && o.id === el.homePanelId);
    if (home) return home;
  }
  return findOwningPanel(el, page);
}

export function exitCameraMode(panel){
  panel.cameraMode = false;
  panel.camOrbitTargetId = null;
}

export function elementsInPanel(panel, page){
  // Uses the same criterion as findOwningPanel (the panel with which the Element overlaps the
  // most), instead of only testing whether the Element's center is inside the panel: an Element
  // that extends far beyond a panel while remaining visible inside it would otherwise keep its center
  // outside and wrongly disappear from this list.
  return page.objects.filter(o => (o.type === 'perso' || o.type === 'objet3d') &&
    o.objType !== 'dalle' &&
    findOwningPanel(o, page) === panel);
}

// #441 : l'état replié des groupes Pièce et Bâtiment de la liste des Éléments survit à la fermeture
// de l'application (cf. src/section-memory.js). Il remplace l'objet `sideGroupCollapsed`, oublié à
// chaque lancement.
function basculerGroupe(cle){
  const replie = !groupeReplie(globalThis.localStorage, cle);
  memoriserGroupe(globalThis.localStorage, cle, replie);
  return replie;
}

/**
 * #462b : une SOUS-CATÉGORIE repliable de la liste des Éléments (Terrain, Non visible) : un titre avec
 * son nombre et ▾ / ▸, puis le bloc. L'état replié est retenu (section-memory, comme les Pièces).
 */
function sousCategorie(cle, titreTexte, lignes, classes){
  const replie = groupeReplie(globalThis.localStorage, cle);
  const titre = document.createElement('div');
  titre.className = classes.titre + ' side-sous-categorie-titre';
  titre.textContent = titreTexte;
  const bascule = document.createElement('span');
  bascule.className = 'side-sous-categorie-bascule';
  bascule.textContent = replie ? '▸' : '▾';
  titre.appendChild(bascule);
  const bloc = document.createElement('div');
  bloc.className = classes.bloc + (replie ? ' collapsed' : '');
  lignes.forEach(l => bloc.appendChild(l));
  titre.addEventListener('mousedown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const r = basculerGroupe(cle);
    bloc.classList.toggle('collapsed', r);
    bascule.textContent = r ? '▸' : '▾';
  });
  sidePersonas.appendChild(titre);
  sidePersonas.appendChild(bloc);
}

// Un seul avertissement par session pour une projection impossible (cf. renderSidePersonas).
let horsChampAlerteDonnee = false;

export function renderSideElementRow(p, panel, page){
  const row = document.createElement('div');
  row.className = 'perso-row' + (p.id === S.selectedId ? ' active' : '');
  // #460l : une icône au trait de la famille commune. Un Personnage montre le visage de son émotion.
  const nomIcone = p.type === 'perso' ? (ICONE_EMOTION[p.emotion] || ICONE_EMOTION.neutre) : (ICONE_TYPE_OBJET[p.objType] || 'modele');
  const nameSpan = document.createElement('span');
  nameSpan.className = 'perso-name';
  const nameMainSpan = document.createElement('span');
  nameMainSpan.className = 'perso-name-main';
  // ⚠️ « OBJET » EST LE REPLI DE TOUS LES OBJETS, ET IL RESTE. Une lumière fait exception parce
  // qu'elle vit dans un bloc à elle : trois lignes « Objet » sous un séparateur ne diraient plus
  // rien du tout, alors que dans la liste principale le voisinage et l'icône suffisent. Étendre le
  // vrai libellé à TOUS les types serait un autre chantier, et un changement que personne n'a
  // demandé.
  nameMainSpan.textContent = p.name || (p.type === 'perso' ? 'Personnage'
    : (estUneLumiere3D(p) ? libelleTypeObjet3D(p.objType, tr) : 'Objet'));
  nameSpan.appendChild(nameMainSpan);
  // Modèle importé : dire son état sur la ligne. Un modèle qui n'arrive pas doit se voir ICI, à
  // côté de son nom, la boîte de remplacement dans la Case dit qu'il manque quelque chose, elle ne
  // dit pas quoi. L'Élément reste sélectionnable et déplaçable dans tous les cas.
  if (isImportedModel(p)) {
    const état = modelState(p.modelFile);
    if (état !== 'prêt') {
      const note = document.createElement('span');
      note.className = 'perso-name-sub' + (état === 'introuvable' ? ' perso-name-sub-warn' : '');
      note.textContent = état === 'introuvable'
        ? tr(' ⚠ file not found', ' ⚠ fichier introuvable')
        : tr(' loading…', ' chargement…');
      nameSpan.appendChild(note);
    }
  }
  // Makes visible the link to another Element (today: a WallOpening magnetized to a present Wall),
  // until now only perceptible through behavior (the WallOpening follows the Wall), cf.
  // getLinkedElementName.
  const linkedName = getLinkedElementName(p, page);
  if (linkedName) {
    const linkSpan = document.createElement('span');
    linkSpan.className = 'perso-link';
    linkSpan.textContent = tr('Linked to: ', 'Lié à : ') + linkedName;
    nameSpan.appendChild(linkSpan);
  }
  const iconeSpan = document.createElement('span');
  iconeSpan.className = 'perso-icone';
  iconeSpan.innerHTML = icone(nomIcone);
  row.appendChild(iconeSpan); row.appendChild(nameSpan);
  // A click selects the Element (on the Panel and in the list); a double-click directly
  // opens its edit modal (persona or object depending on the type). "mousedown" is used
  // rather than "click": a global handler window.addEventListener('mouseup', ...)
  // calls drawCurrentPage() on EVERY mouseup on the page (including ones that have nothing
  // to do with a drag on the canvas), which rebuilds this list (and therefore removes the row
  // being clicked) between the mousedown and the mouseup. Once the DOM node is detached, Chromium
  // no longer emits the corresponding "click" event, so onclick never fired. By
  // reacting to mousedown, our code runs before this rebuild. The native dblclick
  // isn't reliable here either (same reason): the double-click is detected ourselves via
  // the timestamp of the last click on the same Element (module-level state, so valid even if
  // the DOM row changes between the two clicks).
  row.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const now = Date.now();
    const isDoubleClick = S.sideElementLastClickId === p.id && (now - S.sideElementLastClickTime) < 450;
    if (isDoubleClick) {
      S.sideElementLastClickId = null; S.sideElementLastClickTime = 0;
      // Selecting an Element exits its Panel's Camera mode (cf. panel.cameraMode): this mode
      // only concerns navigating the Panel's own scene, not editing one of
      // its Elements. Also exits any WHOLE Room selection (cf. S.selectedRoomId): a
      // specific Wall has just been targeted, independent of the others.
      exitCameraMode(panel);
      S.selectedId = p.id; S.selectedRoomId = null;
      // If it's a Wall, remember it as the target for the next WallOpenings (window, door…).
      if (p.type === 'objet3d' && WALL_TYPES.includes(p.objType)) S.lastWallId = p.id;
      centerSceneCameraOnElement(panel, p);
      drawCurrentPage();
      // ⚠️ UNE LUMIÈRE OUVRE SA FICHE ICI AUSSI (#421d). La garde de #420b tenait tant que la modale
      // parlait d'un type, d'une taille et d'une matière ; #421c lui a donné ses propres champs.
      //
      // ⚠️ ET CETTE GARDE N'A JAMAIS COUVERT QUE DEUX CHEMINS SUR TROIS. La touche Entrée sur
      // l'Élément sélectionné (cf. events.js) ouvre `openObjectModal` pour tout `objet3d`, et une
      // Lumière EN EST UN : la fiche s'ouvrait donc déjà par là, sans que personne ne le sache.
      // Lever la garde ne crée pas un chemin, elle en aligne deux sur un troisième qui existait.
      if (p.type === 'perso') _openPersonaModal(p);
      else _openObjectModal(p);
    } else if (S.selectedId === p.id) {
      // A single click (outside the double-click window) on the already-selected Element deselects it
      // and selects its Panel instead, so the right-hand menu stays visible (the Panel's).
      // To fully close the menu, click outside of a Panel.
      const owningPanel = homeOwningPanel(p, currentPage());
      S.selectedId = owningPanel ? owningPanel.id : null;
      S.selectedRoomId = null;
      S.sideElementLastClickId = null; S.sideElementLastClickTime = 0;
      drawCurrentPage();
    } else {
      // Same: a single click on a different Element also exits its Panel's Camera mode and
      // any current WHOLE Room selection.
      exitCameraMode(panel);
      S.selectedId = p.id; S.selectedRoomId = null;
      // If it's a Wall, remember it as the target for the next WallOpenings (window, door…).
      if (p.type === 'objet3d' && WALL_TYPES.includes(p.objType)) S.lastWallId = p.id;
      centerSceneCameraOnElement(panel, p);
      S.sideElementLastClickId = p.id; S.sideElementLastClickTime = now;
      drawCurrentPage();
    }
  });
  // (#81) "Bring forward/Send backward" no longer makes sense for a 3D Element (depth, which now
  // takes its place, is set via the scroll wheel or the "Depth" field of its modal): right-click
  // here therefore no longer offers this menu (itemContextMenu remains used by Bubbles, which stay
  // in 2D, cf. right-click on the canvas). Only the browser's native menu is suppressed.
  row.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    // #454a-4 : un bâtiment placé propose « Modifier » (l'Éditeur de bâtiment, sur sa copie).
    if (p.type === 'objet3d' && p.objType === 'batiment' && p.batiment && _openBatimentMenu) _openBatimentMenu(e, { element: p });
  });
  return row;
}

export function getRoomConnectedComponents(panel, page){
  const allRoomIds = [...new Set(
    page.objects.filter(o => o.pieceId && o.homePanelId === panel.id && o.objType === 'mur')
                .map(o => o.pieceId)
  )];
  if (allRoomIds.length === 0) return [];
  const CONN_EPS = 0.1;
  // Precomputes each Room's endpoints (recomputeBuildWallBox2D's formula).
  const roomEndpoints = {};
  allRoomIds.forEach(pid => {
    const walls = page.objects.filter(o => o.pieceId === pid && o.objType === 'mur' && o.wxFloor !== undefined);
    const eps = [];
    walls.forEach(w => {
      const half = (w.realLenFloor || 0) / 2;
      if (half < 0.01) return;
      const ca = Math.cos(w.rotY || 0), sa = Math.sin(w.rotY || 0);
      eps.push({ x: w.wxFloor - half * ca, z: w.wzFloor + half * sa });
      eps.push({ x: w.wxFloor + half * ca, z: w.wzFloor - half * sa });
    });
    roomEndpoints[pid] = eps;
  });
  // Union-Find.
  const parent = {};
  allRoomIds.forEach(pid => { parent[pid] = pid; });
  function find(x){ if (parent[x] !== x) parent[x] = find(parent[x]); return parent[x]; }
  function union(a, b){ parent[find(a)] = find(b); }
  for (let i = 0; i < allRoomIds.length; i++){
    for (let j = i + 1; j < allRoomIds.length; j++){
      const eA = roomEndpoints[allRoomIds[i]], eB = roomEndpoints[allRoomIds[j]];
      if (!eA || !eA.length || !eB || !eB.length) continue;
      let found = false;
      for (const a of eA){
        if (found) break;
        for (const b of eB){
          if (Math.hypot(a.x - b.x, a.z - b.z) < CONN_EPS){ union(allRoomIds[i], allRoomIds[j]); found = true; break; }
        }
      }
    }
  }
  // Group by root.
  const comps = {};
  allRoomIds.forEach(pid => { const r = find(pid); (comps[r] = comps[r] || []).push(pid); });
  return Object.values(comps);
}

/**
 * ⚠️ `horsChampFn` EST INJECTABLE, et ce n'est pas une commodité de test gratuite. Décider qu'un
 * Élément est hors champ demande de le PROJETER, donc la caméra de la Case, donc WebGL,
 * injoignable sous Node (cf. docs/en/testing-method.md). Sans ce paramètre, toute la construction de
 * cette liste devenait invérifiable, y compris ce qui n'a rien à voir avec la 3D : l'ordre des
 * groupes, le compte dans le titre, la présence des séparateurs. Le défaut par défaut reste le
 * vrai calcul ; seuls les tests passent autre chose.
 */
// #449 : « Non visible » remplace « Hors champ » : hors du cadre OU caché derrière autre chose
// (elementNonVisible3D, rendu d'identifiants). Le paramètre garde son nom, il reste injectable.
// LA LISTE NE BOUGE PAS PENDANT QUE LA CAMÉRA BOUGE (signalé : pendant une rotation, les lignes
// passaient d'un bloc à l'autre et clignotaient, la liste étant refaite et reclassée à chaque image).
// Tant que la caméra de CETTE Case bouge, la liste déjà affichée pour elle est laissée telle quelle ;
// la dernière image du mouvement la refait (cf. cameraEnMouvement3D, startCamSmoothing).
let _listeAfficheePour = null;   // l'identifiant de la Case dont la liste est à l'écran

export function renderSidePersonas(panel, page, horsChampFn = elementNonVisible3D, enMouvement = cameraEnMouvement3D){
  if (panel && _listeAfficheePour === panel.id && enMouvement(panel)) return;
  _listeAfficheePour = panel ? panel.id : null;
  sidePersonas.innerHTML = '';
  const list = elementsInPanel(panel, page);
  // Tracés (Roads, Paths, Zones) attached to this panel.
  const panelTracés = page.objects.filter(o => o.type === 'tracé' && o.panelId === panel.id);
  if (list.length === 0 && panelTracés.length === 0) {
    const hint = document.createElement('div');
    hint.className = 'empty-hint';
    hint.textContent = tr('No Element in this panel.', 'Aucun Élément dans cette case.');
    sidePersonas.appendChild(hint);
    return;
  }

  const renderedRoomIds = new Set();

  /**
   * Le filet qui SÉPARE deux blocs de cette liste. À appeler EN TÊTE de chaque bloc non vide.
   *
   * ⚠️ IL DÉCIDE LUI-MÊME S'IL A LIEU D'ÊTRE, et c'est ce qui a changé. Chacun des quatre blocs
   * portait sa propre condition « y a-t-il quelque chose avant moi ? », réécrite à sa façon et
   * mise à jour à la main : quatre copies d'une seule question, qui ne s'accordaient que tant que
   * personne n'ajoutait de bloc. En ajouter un cinquième (les Lumières) a suffi à les faire
   * diverger, et ma première version doublait le filet dans un cas.
   *
   * La question se pose donc une fois, au seul endroit qui connaît vraiment la réponse : le
   * conteneur. Rien avant lui, pas de filet.
   *
   * ⚠️ ET IL NE SE GARDE PAS DES DOUBLONS, PARCE QU'IL NE PEUT PAS EN PRODUIRE. J'avais ajouté
   * « et pas deux filets de suite » ; une mutation a montré que retirer cette clause ne faisait
   * rien échouer, pour la meilleure des raisons : chaque appel est à l'intérieur d'un `if (bloc
   * non vide)`, donc un filet est toujours suivi de lignes. Une garde qu'aucun chemin n'atteint
   * n'est pas une sécurité, c'est un décor qui laisse croire qu'on surveille quelque chose. La
   * propriété, elle, reste tenue par un test sur la liste assemblée.
   */
  const separer = () => {
    const enfants = sidePersonas.children || [];
    if (enfants.length === 0) return;
    const sep = document.createElement('div');
    sep.className = 'side-liste-sep';
    sidePersonas.appendChild(sep);
  };

  // ═══════════════════════════════════════════════════════════════════════════════════════════
  // LES LUMIÈRES, TOUT EN HAUT ET DANS LEUR PROPRE BLOC (#420e)
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  //
  // ⚠️ QUATRIÈME EXCLUSION VOULUE. Une source posée n'est pas un Élément qu'on compose : elle n'a
  // ni taille ni matière, elle éclaire ce que les autres montrent. Mêlée à eux, elle allongeait la
  // liste sans jamais répondre à la question qu'on lui pose (« qu'y a-t-il dans cette Case ? »).
  //
  // ⚠️ ET ELLE NE VA JAMAIS DANS « HORS CHAMP », par voie de conséquence : cette sous-section range
  // ce qui ne se rapporte à aucun pixel de l'image, or une lumière hors cadre éclaire toujours la
  // Case. La reléguer là dirait le contraire de ce qui se passe, et la ferait changer de bloc au
  // gré de la caméra. Son propre bloc joue déjà le rôle « on la retrouve ici ».
  //
  // ⚠️ EN TÊTE, ET C'EST DEMANDÉ. Un premier essai la posait après les Tracés, par symétrie avec
  // eux ; à l'usage, une source est ce qu'on cherche EN PREMIER quand on ouvre la liste, et la
  // faire descendre au gré du nombre d'Éléments la rendait introuvable. Une position fixe se
  // retient, une position relative se cherche.
  //
  // ⚠️ LES MÊMES LIGNES QUE LES ÉLÉMENTS, ET C'EST DÉLIBÉRÉ. `renderTracéSideRow` a déjà recopié
  // une fois la mécanique du clic — mousedown plutôt que click, double-clic détecté à la
  // milliseconde, second clic qui désélectionne. Une TROISIÈME copie serait la faute la plus chère
  // de ce dépôt. Seul le RANGEMENT change ; le comportement d'une ligne reste celui de
  // `renderSideElementRow`, qui sait déjà qu'une lumière n'ouvre pas de fiche.
  const lumieres = list.filter(estUneLumiere3D);
  if (lumieres.length > 0) {
    // En tête : `separer()` ne trouve rien avant lui et ne pose donc aucun filet ici.
    separer();
    lumieres.forEach(l => sidePersonas.appendChild(renderSideElementRow(l, panel, page)));
  }


  // ── Helper: builds a Room's expandable header + its members block.
  // A Wall belonging to a Room is grouped under a "🧱 <pieceLabel>" header:
  // single click = select the whole Room, double-click = open the Room modal,
  // click on ▾/▸ = collapse/expand the Walls.
  function renderRoomGroup(p, container, inBuilding = false) {
    const members = list.filter(o => o.pieceId === p.pieceId);
    const isCollapsed = groupeReplie(globalThis.localStorage, p.pieceId);

    // Room header
    const header = document.createElement('div');
    header.className = 'piece-group-header' + (S.selectedRoomId === p.pieceId ? ' active' : '');

    header.insertAdjacentHTML('beforeend', icone('piece'));
    const labelNode = document.createTextNode(p.pieceLabel || 'Pièce');
    header.appendChild(labelNode);

    const toggle = document.createElement('span');
    toggle.className = 'piece-toggle';
    toggle.textContent = isCollapsed ? '▸' : '▾';
    header.appendChild(toggle);

    // Members block (Walls)
    const groupWrap = document.createElement('div');
    groupWrap.className = 'piece-group-members' + (isCollapsed ? ' collapsed' : '');
    members.forEach(m => groupWrap.appendChild(renderSideElementRow(m, panel, page)));

    // Click on the ▾/▸ toggle: collapse/expand, without selecting
    toggle.addEventListener('mousedown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const replie = basculerGroupe(p.pieceId);
      groupWrap.classList.toggle('collapsed', replie);
      toggle.textContent = replie ? '▸' : '▾';
    });

    // Click / double-click on the rest of the header: selection or modal opening
    header.addEventListener('mousedown', (e) => {
      if (e.target === toggle) return;
      e.preventDefault(); e.stopPropagation();
      const now = Date.now();
      const isDoubleClick = S.sideHeaderLastClickId === p.pieceId && (now - S.sideHeaderLastClickTime) < 450;
      S.sideHeaderLastClickId = p.pieceId;
      S.sideHeaderLastClickTime = now;
      if (isDoubleClick) {
        S.sideHeaderLastClickId = null; S.sideHeaderLastClickTime = 0;
        _openRoomModal(p.pieceId, panel, page, inBuilding);
        return;
      }
      exitCameraMode(panel);
      S.sideElementLastClickId = null; S.sideElementLastClickTime = 0;
      if (S.selectedRoomId === p.pieceId) {
        S.selectedId = panel.id; S.selectedRoomId = null;
      } else {
        S.selectedId = panel.id; S.selectedRoomId = p.pieceId; S.selectedBuildingKey = null;
        centerSceneCameraOnRoom(panel, p.pieceId, page);
      }
      drawCurrentPage();
    });
    // #454a : « Modifier » ouvre l'éditeur sur le BÂTIMENT entier dont la Pièce fait partie (une
    // Pièce isolée est un bâtiment d'une pièce). Une copie : la Scène n'est pas touchée.
    header.addEventListener('contextmenu', (e) => {
      e.preventDefault(); e.stopPropagation();
      const comp = components.find(c => c.includes(p.pieceId)) || [p.pieceId];
      const nom = comp.length >= 2 ? (panel.batimentNames[comp.slice().sort().join(',')] || 'Bâtiment') : (p.pieceLabel || 'Pièce');
      if (_openBatimentMenu) _openBatimentMenu(e, { objets: page.objects, pieceIds: comp, nom });
    });

    container.appendChild(header);
    container.appendChild(groupWrap);
  }

  // Groups Rooms by connected components (shared walls).
  const components = getRoomConnectedComponents(panel, page);
  if (!panel.batimentNames) panel.batimentNames = {};

  components.forEach(component => {
    if (component.length >= 2) {
      // ── Building: several spatially connected Rooms.
      const buildingKey      = component.slice().sort().join(',');
      const buildingCollapsed = groupeReplie(globalThis.localStorage, buildingKey);
      const buildingName = panel.batimentNames[buildingKey] || 'Bâtiment';

      const buildingHeader = document.createElement('div');
      buildingHeader.className = 'batiment-group-header' + (S.selectedBuildingKey === buildingKey ? ' active' : '');
      buildingHeader.insertAdjacentHTML('beforeend', icone('batiment'));
      buildingHeader.appendChild(document.createTextNode(buildingName));
      const buildingToggle = document.createElement('span');
      buildingToggle.className = 'batiment-toggle';
      buildingToggle.textContent = buildingCollapsed ? '▸' : '▾';
      buildingHeader.appendChild(buildingToggle);

      const buildingMembers = document.createElement('div');
      buildingMembers.className = 'batiment-group-members' + (buildingCollapsed ? ' collapsed' : '');

      buildingToggle.addEventListener('mousedown', (e) => {
        e.preventDefault(); e.stopPropagation();
        const replie = basculerGroupe(buildingKey);
        buildingMembers.classList.toggle('collapsed', replie);
        buildingToggle.textContent = replie ? '▸' : '▾';
      });

      // Single click → select the Building; double-click → Building modal
      // Note: buildingLastClickTime MUST be a module-level variable (S.sideHeaderLastBuildingKey/Time)
      // because drawCurrentPage() recreates the DOM on every click, a variable local to the closure
      // would be reset to 0 on the second click, making the double-click undetectable.
      buildingHeader.addEventListener('mousedown', (e) => {
        if (e.target === buildingToggle) return;
        e.preventDefault(); e.stopPropagation();
        const now = Date.now();
        const isDoubleClick = S.sideHeaderLastBuildingKey === buildingKey && (now - S.sideHeaderLastBuildingClickTime) < 450;
        S.sideHeaderLastBuildingKey       = buildingKey;
        S.sideHeaderLastBuildingClickTime = now;
        if (isDoubleClick) {
          S.sideHeaderLastBuildingKey = null; S.sideHeaderLastBuildingClickTime = 0;
          _openBuildingModal(buildingKey, component, panel, page);
          return;
        }
        // Single click: select/deselect the Building
        exitCameraMode(panel);
        S.sideElementLastClickId = null; S.sideElementLastClickTime = 0;
        S.sideHeaderLastClickId  = null; S.sideHeaderLastClickTime  = 0;
        if (S.selectedBuildingKey === buildingKey) {
          S.selectedBuildingKey = null;
        } else {
          S.selectedId = panel.id; S.selectedRoomId = null; S.selectedBuildingKey = buildingKey;
        }
        drawCurrentPage();
      });
      buildingHeader.addEventListener('contextmenu', (e) => {
        e.preventDefault(); e.stopPropagation();
        if (_openBatimentMenu) _openBatimentMenu(e, { objets: page.objects, pieceIds: component, nom: buildingName });
      });

      sidePersonas.appendChild(buildingHeader);
      sidePersonas.appendChild(buildingMembers);

      component.forEach(pid => {
        if (renderedRoomIds.has(pid)) return;
        renderedRoomIds.add(pid);
        const rep = list.find(o => o.pieceId === pid);
        if (rep) renderRoomGroup(rep, buildingMembers, true);
      });

    } else {
      // ── Isolated Room (not connected to others).
      const pid = component[0];
      if (renderedRoomIds.has(pid)) return;
      renderedRoomIds.add(pid);
      const rep = list.find(o => o.pieceId === pid);
      if (rep) renderRoomGroup(rep, sidePersonas);
    }
  });

  // Rooms present in the list but absent from the components (no wall with homePanelId).
  list.forEach(p => {
    if (p.pieceId && !renderedRoomIds.has(p.pieceId)){
      renderedRoomIds.add(p.pieceId);
      renderRoomGroup(p, sidePersonas);
    }
  });

  // ── The groups of objects (object-group.js: a café terrace), each under its header, as a Room is.
  // A click on the header selects the WHOLE group (moved, turned, deleted as one); the arrow folds it, and the
  // fold is remembered; a click on a row selects that one object; a right click on the header opens its menu.
  // Not a Room: no window, no building computed from it.
  groupsOf(list.filter(o => !o.pieceId && !estUneLumiere3D(o))).forEach(g => {
    const isCollapsed = groupeReplie(globalThis.localStorage, g.id);
    const header = document.createElement('div');
    header.className = 'piece-group-header' + (S.selectedGroupId === g.id ? ' active' : '');
    header.dataset.groupId = g.id;
    const groupIcon = document.createElement('span');
    groupIcon.className = 'perso-icone';
    groupIcon.innerHTML = icone('groupe');
    header.appendChild(groupIcon);
    header.appendChild(document.createTextNode(g.label || tr('Set of elements', "Ensemble d'éléments")));
    const toggle = document.createElement('span');
    toggle.className = 'piece-toggle';
    toggle.textContent = isCollapsed ? '▸' : '▾';
    header.appendChild(toggle);
    const groupWrap = document.createElement('div');
    groupWrap.className = 'piece-group-members' + (isCollapsed ? ' collapsed' : '');
    g.members.forEach(m => groupWrap.appendChild(renderSideElementRow(m, panel, page)));
    toggle.addEventListener('mousedown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const replie = basculerGroupe(g.id);
      groupWrap.classList.toggle('collapsed', replie);
      toggle.textContent = replie ? '▸' : '▾';
    });
    header.addEventListener('mousedown', (e) => {
      if (e.target === toggle || e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      exitCameraMode(panel);
      S.sideElementLastClickId = null; S.sideElementLastClickTime = 0;
      const was = S.selectedGroupId === g.id;
      // The Panel first: choosing it drops any other selection, the group's included (state.js).
      S.selectedId = panel.id; S.selectedRoomId = null; S.selectedBuildingKey = null;
      if (!was) S.selectedGroupId = g.id;
      drawCurrentPage();
    });
    header.addEventListener('contextmenu', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (_openGroupMenu) _openGroupMenu(e, { groupId: g.id, panel });
    });
    separer();
    sidePersonas.appendChild(header);
    sidePersonas.appendChild(groupWrap);
  });

  // Free Elements (personas, objects without pieceId).
  //
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  // CEUX QU'ON NE VOIT PAS SONT RANGÉS À PART, EN BAS
  // ═══════════════════════════════════════════════════════════════════════════════════════════
  //
  // Demandé à l'usage : une Case chargée finit par mêler, dans la même liste, ce qu'on est en
  // train de composer et ce qui a glissé hors du cadre. Les seconds ne se distinguent par rien,
  // alors qu'ils ne se rapportent à aucun pixel de l'image.
  //
  // ⚠️ RANGÉS, PAS CACHÉS. Ils restent listés, sélectionnables et nommés, c'est souvent par cette
  // liste qu'on va les rechercher. Une sous-section dépliée mais atténuée dit « ils sont là, ils
  // ne comptent pas pour l'image » ; la replier ferait disparaître l'information qu'ils existent,
  // qui est précisément ce qu'on veut signaler.
  //
  // ⚠️ LES ÉLÉMENTS LIBRES SEULEMENT. Ni les Pièces/Bâtiments, reléguer un GROUPE entier parce
  // que ses murs sortent du cadre dirait autre chose que ce qu'on veut dire, ni les Tracés, qui
  // ont déjà leur propre bloc. Décidé avec l'utilisateur ; à rouvrir à l'usage, pas avant.
  const freeElements = list.filter(p => !p.pieceId && !p.groupId && !estUneLumiere3D(p));
  // UNE SEULE passe : deux `filter` appelleraient la décision deux fois par Élément, donc
  // projetteraient chacun deux fois. Deux calculs de la même chose, c'est déjà un de trop.
  //
  // ⚠️ ET LA DÉCISION NE PEUT PAS INTERROMPRE LA LISTE. Elle traverse la projection, donc la caméra,
  // donc du code qui a ses propres cas particuliers (Parois aimantées, Murs d'outil, Tracés…). Une
  // exception ici arrêterait `renderSidePersonas` en plein milieu : les Éléments déjà ajoutés
  // resteraient, les suivants ne viendraient jamais, et la section se retrouverait vide sans que
  // rien ne l'explique, signalé à l'usage sur la première version.
  //
  // LE GARDE EST ICI, PAS DANS LE PRÉDICAT. Le mettre dans `elementHorsChamp3D` ne protégerait que
  // le prédicat par défaut : cette liste doit tenir quel qu'il soit. C'est aussi ce qui le rend
  // vérifiable, puisque les tests injectent le leur.
  //
  // EN CAS D'ÉCHEC, L'ÉLÉMENT EST DÉCLARÉ VISIBLE, le doute profite à la liste principale : montrer
  // un Élément de trop se voit et se comprend, en cacher un ne se voit pas du tout. ⚠️ ET ON LE DIT,
  // UNE FOIS : un `catch` muet transformerait un défaut en comportement, et la fonctionnalité se
  // désactiverait toute seule sans que personne ne l'apprenne. Une seule fois, parce que cette
  // liste se reconstruit à chaque rendu.
  const dansLeCadre = [], horsChamp = [];
  freeElements.forEach(p => {
    let hors = false;
    try {
      hors = horsChampFn(p, panel, page);
    } catch (e) {
      if (!horsChampAlerteDonnee) {
        horsChampAlerteDonnee = true;
        console.warn('[hors champ] décision impossible pour un Élément, il reste dans la liste '
          + 'principale. Type :', p && p.type, p && p.objType, 'cause :', e);
      }
    }
    (hors ? horsChamp : dansLeCadre).push(p);
  });
  if (dansLeCadre.length > 0) {
    separer();
    dansLeCadre.forEach(p => sidePersonas.appendChild(renderSideElementRow(p, panel, page)));
  }

  // Tracés (Roads, Dirt paths, Terrain Zones) associated with this panel.
  // #462b (décidé) : ils se font et se modifient dans l'Éditeur de terrain ; ici, une sous-catégorie
  // « Terrain » repliable, dans une Scène comme dans une Case.
  if (panelTracés.length > 0) {
    separer();
    sousCategorie('sous-categorie:terrain', tr(`Terrain (${panelTracés.length})`, `Terrain (${panelTracés.length})`),
      panelTracés.map(t => renderTracéSideRow(t, panel, page)), { titre: 'side-terrain-titre', bloc: 'side-terrain' });
  }

  // ⚠️ TOUT EN BAS, APRÈS LES TRACÉS, demandé après un premier essai où ce bloc s'intercalait
  // entre les Éléments libres et les Tracés. Ce qui ne se voit pas doit venir après TOUT ce qui se
  // voit, sans quoi la sous-section coupe la liste en deux au lieu de la conclure.
  if (horsChamp.length > 0) {
    separer();
    // Le NOMBRE est dans le titre : sans lui, il faudrait compter les lignes pour savoir combien
    // d'Éléments ont quitté le cadre, c'est la première question qu'on se pose en le lisant.
    // #462b (demandé) : repliable, comme « Terrain ». Déplié par défaut : on voit qu'ils existent.
    sousCategorie('sous-categorie:non-visible', tr(`Not visible (${horsChamp.length})`, `Non visible (${horsChamp.length})`),
      horsChamp.map(p => renderSideElementRow(p, panel, page)), { titre: 'side-hors-champ-titre', bloc: 'side-hors-champ' });
  }
}

export function renderTracéSideRow(t, panel, page){
  const row = document.createElement('div');
  row.className = 'perso-row' + (t.id === S.selectedId ? ' active' : '');
  const iconeSpan = document.createElement('span');
  iconeSpan.className = 'perso-icone';
  iconeSpan.innerHTML = icone(ICONE_TRACÉ[t.tracéType] || 'tracer');
  const nameSpan = document.createElement('span');
  nameSpan.className = 'perso-name';
  const nameMainSpan = document.createElement('span');
  nameMainSpan.className = 'perso-name-main';
  nameMainSpan.textContent = t.name || (t.tracéType === 'terrain' ? 'Terrain' : 'Tracé');
  nameSpan.appendChild(nameMainSpan);
  row.appendChild(iconeSpan);
  row.appendChild(nameSpan);
  row.addEventListener('mousedown', (e) => {
    e.preventDefault(); e.stopPropagation();
    const now = Date.now();
    const isDblClick = S.sideElementLastClickId === t.id && (now - S.sideElementLastClickTime) < 450;
    if (isDblClick) {
      // #462b : un Élément Terrain se modifie dans l'Éditeur de terrain (double-clic = « Modifier »).
      S.sideElementLastClickId = null; S.sideElementLastClickTime = 0;
      S.selectedId = t.id; S.selectedRoomId = null;
      drawCurrentPage();
      if (_openTerrainMenu) _openTerrainMenu(null, { element: t, panel });
    } else if (S.selectedId === t.id) {
      S.selectedId = panel.id; S.selectedRoomId = null;
      S.sideElementLastClickId = null; S.sideElementLastClickTime = 0;
      drawCurrentPage();
    } else {
      S.selectedId = t.id; S.selectedRoomId = null;
      S.sideElementLastClickId = t.id; S.sideElementLastClickTime = now;
      drawCurrentPage();
    }
  });
  // #462b (demandé) : le clic droit n'offre que « Modifier », qui ouvre l'Éditeur de terrain sur lui.
  row.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); if (_openTerrainMenu) _openTerrainMenu(e, { element: t, panel }); });
  return row;
}

/**
 * Une ligne de la liste des Cases d'une Planche IMPORTÉE : le numéro (un clic sélectionne la Case),
 * et sa description, qui se tape ICI (demandé : « décrire chaque Case dans le menu de la Planche »).
 * C'est le même champ que celui du menu de la Case : les deux ne peuvent pas se contredire.
 */
function ligneDeCaseImportee(p, page){
  const row = document.createElement('div');
  row.className = 'planche-case-row case-importee' + (caseEnSurbrillance() === p.id ? ' active' : '');
  // Un clic sur la ligne met la Case en SURBRILLANCE sur la Planche, sans quitter ce menu (demandé).
  // Un second clic sur la Case déjà désignée la DÉSÉLECTIONNE (demandé) ; entrer dans son champ, non.
  const designer = (basculer) => {
    const deja = caseEnSurbrillance() === p.id;
    if (deja && !basculer) return;
    mettreEnSurbrillance(deja ? null : p.id);
    sidePagePanels.querySelectorAll('.planche-case-row').forEach(r => r.classList.toggle('active', !deja && r === row));
    drawCurrentPage();
  };
  // La LIGNE ENTIÈRE se glisse pour réordonner (demandé), sauf depuis le champ, où glisser
  // sélectionne du texte : elle n'est « draggable » que si le geste commence hors du champ.
  row.addEventListener('mousedown', (e) => {
    const dansLeChamp = e.target === saisie;
    row.draggable = !dansLeChamp;
    if (!dansLeChamp) designer(true);
  });
  const num = document.createElement('span');
  num.className = 'planche-case-num';
  num.textContent = String(p.caseNumber || '?');
  const saisie = document.createElement('textarea');
  saisie.className = 'side-desc-input planche-case-saisie';
  saisie.dataset.caseId = p.id;
  saisie.value = p.description || '';
  saisie.placeholder = tr('Describe what happens in this panel...', 'Décrivez ce qui se passe dans cette case...');
  let pris = false;
  saisie.addEventListener('focus', () => { pris = false; designer(false); });
  saisie.addEventListener('input', () => {
    if (!pris) { _snapshot(); pris = true; }
    p.description = saisie.value;
    S.projectDirty = true;
  });
  // RÉORDONNER en glissant (demandé) : même mécanique que la liste d'une Planche ordinaire.
  row.addEventListener('dragstart', (e) => { S.draggedPageThumbnail = p.id; e.dataTransfer.effectAllowed = 'move'; });
  row.addEventListener('dragend', () => { S.draggedPageThumbnail = null; row.draggable = false; });
  row.addEventListener('dragover', (e) => {
    if (!S.draggedPageThumbnail) return;
    e.preventDefault();
    const rect = row.getBoundingClientRect();
    const avant = (e.clientY - rect.top) < rect.height / 2;
    row.classList.toggle('drag-over-top', avant);
    row.classList.toggle('drag-over-bottom', !avant);
  });
  row.addEventListener('dragleave', () => row.classList.remove('drag-over-top', 'drag-over-bottom'));
  row.addEventListener('drop', (e) => {
    e.preventDefault(); e.stopPropagation();
    const rect = row.getBoundingClientRect();
    const avant = (e.clientY - rect.top) < rect.height / 2;
    row.classList.remove('drag-over-top', 'drag-over-bottom');
    const id = S.draggedPageThumbnail;
    S.draggedPageThumbnail = null;
    if (!id || id === p.id) return;
    const triees = panelsInPage(page).slice().sort((a, b) => (a.caseNumber || 0) - (b.caseNumber || 0));
    const glissee = triees.find(o => o.id === id);
    if (!glissee) return;
    const de = triees.indexOf(glissee);
    let vers = triees.indexOf(p) + (avant ? 0 : 1);
    if (de < vers) vers -= 1;
    if (vers === de) return;
    _snapshot();
    setPanelNumber(page, glissee, vers + 1);
    S.projectDirty = true;
    drawCurrentPage();
  });
  row.append(num, saisie);
  return row;
}

export function renderSidePagePanels(page){
  // ⚠️ LA LISTE D'UNE PLANCHE IMPORTÉE N'EST REFAITE QUE SI SES CASES ONT CHANGÉ (ajout, retrait,
  // ordre). Elle était reconstruite à chaque dessin, donc à chaque clic : cliquer dans une description
  // faisait disparaître le champ sous le curseur avant qu'il ne prenne le focus. Sinon, on ne met à
  // jour que la surbrillance et les textes des champs qu'on n'est pas en train de taper.
  if (estPlancheImportee(page)) {
    const cases = panelsInPage(page).slice().sort((a, b) => (a.caseNumber || 0) - (b.caseNumber || 0));
    const signature = cases.map(o => `${o.id}:${o.caseNumber}`).join('|');
    if (sidePagePanels.dataset.signature === signature) {
      const choisie = caseEnSurbrillance();
      sidePagePanels.querySelectorAll('.planche-case-row').forEach(r => {
        const t = r.querySelector('.planche-case-saisie');
        r.classList.toggle('active', !!t && t.dataset.caseId === choisie);
        const o = t && cases.find(c => c.id === t.dataset.caseId);
        if (o && t !== document.activeElement && t.value !== (o.description || '')) t.value = o.description || '';
      });
      return;
    }
    sidePagePanels.dataset.signature = signature;
  } else {
    delete sidePagePanels.dataset.signature;
  }
  sidePagePanels.innerHTML = '';
  const panels = panelsInPage(page).slice().sort((a, b) => (a.caseNumber || 0) - (b.caseNumber || 0));
  if (panels.length === 0) {
    const hint = document.createElement('div');
    hint.className = 'empty-hint';
    hint.textContent = tr('No panel on this page.', 'Aucune Case dans cette planche.');
    sidePagePanels.appendChild(hint);
    return;
  }
  if (estPlancheImportee(page)) {
    panels.forEach(p => sidePagePanels.appendChild(ligneDeCaseImportee(p, page)));
    return;
  }
  panels.forEach(p => {
    const row = document.createElement('div');
    row.className = 'planche-case-row' + (S.selectedId === p.id ? ' active' : '');
    const num = document.createElement('span');
    num.className = 'planche-case-num';
    num.textContent = String(p.caseNumber || '?');
    const desc = document.createElement('span');
    desc.className = 'planche-case-desc';
    desc.textContent = p.description || noDescriptionLabel();
    row.appendChild(num);
    row.appendChild(desc);
    // Clicking the row (without dragging) selects this Panel on the canvas, like for Element
    // rows, handy for finding it, in addition to the requested listing/reordering.
    row.addEventListener('click', () => {
      S.selectedId = p.id;
      S.selectedRoomId = null;
      drawCurrentPage();
    });
    row.draggable = true;
    row.addEventListener('dragstart', (e) => {
      S.draggedPageThumbnail = p.id;
      e.dataTransfer.effectAllowed = 'move';
    });
    row.addEventListener('dragover', (e) => {
      if (!S.draggedPageThumbnail) return;
      e.preventDefault();
      const rect = row.getBoundingClientRect();
      const before = (e.clientY - rect.top) < rect.height / 2;
      row.classList.toggle('drag-over-top', before);
      row.classList.toggle('drag-over-bottom', !before);
    });
    row.addEventListener('dragleave', () => row.classList.remove('drag-over-top', 'drag-over-bottom'));
    row.addEventListener('dragend', () => { S.draggedPageThumbnail = null; });
    row.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation();
      const rect = row.getBoundingClientRect();
      const before = (e.clientY - rect.top) < rect.height / 2;
      row.classList.remove('drag-over-top', 'drag-over-bottom');
      const draggedId = S.draggedPageThumbnail;
      S.draggedPageThumbnail = null;
      if (!draggedId || draggedId === p.id) return;
      const sorted = panelsInPage(page).slice().sort((a, b) => (a.caseNumber || 0) - (b.caseNumber || 0));
      const draggedObj = sorted.find(o => o.id === draggedId);
      if (!draggedObj) return;
      const fromIdx = sorted.indexOf(draggedObj);
      const toIdx = sorted.indexOf(p);
      let insertIdx = toIdx + (before ? 0 : 1);
      if (fromIdx < insertIdx) insertIdx -= 1; // compensates for the removal of the dragged Panel from the list
      if (insertIdx === fromIdx) return; // dropped adjacent to its own position: no change
      _snapshot();
      setPanelNumber(page, draggedObj, insertIdx + 1);
      drawCurrentPage();
    });
    sidePagePanels.appendChild(row);
  });
}

// Renamed to an internal function (updateSidePanel becomes a wrapper just below): cf. the FIX
// above on _restoreSectionCollapseStates, which must run after EVERY call to
// updateSidePanel() regardless of its exit point (several `return`s below).
/**
 * #459a : la section « Affichage du bâtiment », quand l'Élément choisi est un bâtiment placé : jusqu'à
 * quel niveau SA Case le montre (« Tout le bâtiment », puis ses niveaux du plus haut au plus bas).
 * Cachée pour tout le reste.
 */
// Le bâtiment que la section montrait au dessin PRÉCÉDENT, et celui de ce dessin.
let _batimentPrecedent = null, _batimentDeLaSection = null;
function majSectionAffichageBatiment(el){
  if (!sideBatimentSection) return;
  if (!estUnBatimentPlace(el)) { sideBatimentSection.style.display = 'none'; return; }
  document.getElementById('sideBatimentTitle').textContent = tr('Building display', 'Affichage du bâtiment');
  document.getElementById('sideBatimentCoupeLabel').textContent = tr('Show up to', 'Montrer jusqu\'à');
  const choix = document.getElementById('sideBatimentCoupe');
  // ⚠️ LA LISTE N'EST REFAITE QUE SI ELLE A CHANGÉ (signalé : elle se refermait aussitôt ouverte).
  // Le menu de droite est rempli à CHAQUE dessin (drawCurrentPage → updateSidePanel) : remplacer ses
  // options referme une liste déroulante ouverte. Ouverte (elle a le focus), on n'y touche pas.
  const niveaux = niveauxTries(el.batiment).reverse();
  const options = [['', tr('The whole building', 'Tout le bâtiment')], ...niveaux.map(n => [n.id, n.nom])];
  const cle = JSON.stringify(options);
  if (document.activeElement !== choix) {
    if (choix.dataset.cle !== cle) {
      choix.replaceChildren(...options.map(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; }));
      choix.dataset.cle = cle;
    }
    const valeur = niveauDeCoupe(el) || '';
    if (choix.value !== valeur) choix.value = valeur;
  }
  choix.onchange = () => {
    _snapshot();
    fixerCoupe(el, choix.value || null);
    choix.blur();
    drawCurrentPage();
  };
  // #459b : masquer les murs de devant (selon la caméra de la Case), pour cadrer dans le bâtiment.
  const devant = document.getElementById('sideBatimentDevant');
  if (devant.checked !== mursDevantMasques(el)) devant.checked = mursDevantMasques(el);
  devant.onchange = () => {
    _snapshot();
    fixerMursDevantMasques(el, devant.checked);
    devant.blur();
    drawCurrentPage();
  };
  // #464 : ce qui est masqué, le choisir dans l'éditeur, tout réafficher.
  const masques = masquesDe(el);
  const resume = resumeDesMasques(masques, tr);
  const ligne = document.getElementById('sideBatimentMasques');
  ligne.textContent = resume ? tr(`Hidden: ${resume}.`, `Masqués : ${resume}.`) : tr('Nothing is hidden.', 'Rien n\'est masqué.');
  const masquer = document.getElementById('sideBatimentMasquerBtn');
  masquer.textContent = tr('Choose what is hidden', 'Choisir ce qui est masqué');
  const id = el.id;
  masquer.onclick = async () => {
    const { ouvrirEditeurDeBatiment } = await import('./batiment-editeur-ui.js');
    // Au retour, le bâtiment est RESÉLECTIONNÉ (demandé) : les clics dans l'éditeur tombent hors du
    // canevas et le désélectionnaient (deselection.js) ; on revient à la Case / Scène sur lui.
    const resselectionner = (cible) => { S.selectedId = cible.id; S.selectedRoomId = null; };
    ouvrirEditeurDeBatiment({ batiment: el.batiment, masquage: {
      masques: masquesDe(el),
      annuler: () => {
        const cible = currentPage().objects.find(o => o.id === id);
        if (cible && estUnBatimentPlace(cible)) { resselectionner(cible); drawCurrentPage(); }
      },
      // Retrouvé par son id au retour : un Ctrl+Z a pu remplacer l'objet.
      valider: (m) => {
        const cible = currentPage().objects.find(o => o.id === id);
        if (!cible || !estUnBatimentPlace(cible)) return;
        _snapshot();
        fixerMasques(cible, m);
        resselectionner(cible);
        drawCurrentPage();
      },
    } });
  };
  const reafficher = document.getElementById('sideBatimentReafficherBtn');
  reafficher.textContent = tr('Show everything again', 'Tout réafficher');
  reafficher.style.display = resume ? '' : 'none';
  reafficher.onclick = () => { _snapshot(); fixerMasques(el, null); drawCurrentPage(); };
  const nouveau = _batimentPrecedent !== el.id;
  sideBatimentSection.style.display = 'block';
  _batimentDeLaSection = el.id;
  // Elle apparaît SOUS la liste des Éléments, souvent hors de vue (signalé) : le menu remonte jusqu'à
  // elle, une fois, quand on choisit le bâtiment, pas à chaque dessin.
  if (nouveau && sideBatimentSection.scrollIntoView) {
    requestAnimationFrame(() => sideBatimentSection.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }
}

function updateSidePanelImpl(){
  const page = currentPage();
  // Cachée d'emblée, remontrée plus bas si l'Élément choisi est un bâtiment placé (sans oublier
  // lequel elle montrait : la remonter vers elle ne se fait qu'au CHANGEMENT de bâtiment).
  // Pas pendant que sa liste est ouverte : la cacher, même un instant, la refermerait.
  if (sideBatimentSection && document.activeElement !== document.getElementById('sideBatimentCoupe')) sideBatimentSection.style.display = 'none';
  _batimentPrecedent = _batimentDeLaSection; _batimentDeLaSection = null;
  // Le cadrage d'une Planche importée n'appartient qu'au menu Planche, qui la remontre plus bas.
  sidePageCadrageSection.style.display = 'none';
  sidePageEditionSection.style.display = 'none';
  const selRaw = page.objects.find(o => o.id === S.selectedId);
  // #463f : les Commandes, cachées d'emblée, remplies plus bas pour une Case, son mode Caméra ou une Scène.
  sideCommandesSection.style.display = 'none';
  // The right-hand panel (Dimensions / Elements / Description) must stay displayed as long as we're
  // "inside" a panel, even when the selected object is an Element (persona/object) of
  // that panel rather than the panel itself: otherwise, selecting an Element in the
  // "Elements" list would immediately make that list disappear (nothing left to double-click), and the
  // next click would fall through to the canvas, giving the impression of selecting the Panel.
  const sel = (selRaw && (selRaw.type === 'panel' || selRaw.type === 'bulle')) ? selRaw
    : (selRaw && (selRaw.type === 'perso' || selRaw.type === 'objet3d')) ? homeOwningPanel(selRaw, page)
    : (selRaw && selRaw.type === 'tracé') ? page.objects.find(p => p.id === selRaw.panelId && p.type === 'panel') || null
    : null;
  if (sel) S.helpPanelDismissed = false;
  if (sel && sel.type === 'panel' && sel.cameraMode) {
    // In Camera mode, the Panel's usual right-hand menu (Dimensions/Elements/Description) is
    // replaced by the Camera menu (sensitivities + rotation sliders), cf. user request:
    // "on the right it should no longer be the Panel's menu but a new menu, the Camera's".
    S.sideDescTarget = null;
    S.sideCameraTarget = sel;
    panelMenuHeader.style.display = 'none';
    bubbleMenuHeader.style.display = 'none';
    helpMenuHeader.style.display = 'none';
    pageMenuHeader.style.display = 'none';
    sidePagePanelsSection.style.display = 'none';
    sidePageBgSection.style.display = 'none';
    sideDimsSection.style.display = 'none';
    sideStackSection.style.display = 'none';
    sideBubbleStackSection.style.display = 'none';
    sideBorderSection.style.display = 'none';
    sideGroundSection.style.display = 'none';
    sideLightSection.style.display = 'none';
    sideImageSection.style.display = 'none';
    sideCadrageSection.style.display = 'none';
    sidePersonasSection.style.display = 'none';
    sideBubbleAppearanceSection.style.display = 'none';
    sideBubbleBorderSection.style.display = 'none';
    sideBubbleStyleSection.style.display = 'none';
    sideDescSection.style.display = 'none';
    sideHelpSection.style.display = 'none';
    sideCameraSection.style.display = 'block';
    // En mode Caméra d'une Case, l'en-tête « Caméra » et sa croix (pour en sortir) sont là.
    sideCameraSection.querySelector('.menu-header').style.display = '';
    { const fermer = document.getElementById('sideCameraCloseBtn'); if (fermer) fermer.style.display = ''; }
    refreshCameraSliders(sel);
    renderSideCameraGizmo(sel);
    refreshSceneTopDownBtn(sel);
    remplirCommandes3D('camera', sel, selRaw);
    return;
  }
  S.sideCameraTarget = null;
  // ⚠️ PAS DE « none » PUIS « block » POUR UNE SCÈNE (signalé, deux fois : la liste du centre de
  // rotation se refermait aussitôt ouverte). Ce menu est refait à chaque dessin ; masquer un instant
  // l'ancêtre d'une liste déroulante ouverte la referme, même s'il est réaffiché aussitôt. Le défaut
  // de « Montrer jusqu'à » (#459a), réglé de la même façon : on ne masque que ce qui doit disparaître.
  const _sceneCamera = sel && sel.type === 'panel' && isLockedScenePanel(sel);
  if (!_sceneCamera && document.activeElement !== camOrbitTargetSelect) sideCameraSection.style.display = 'none';
  if (sel && sel.type === 'panel') {
    // A Scene's locked canvas (cf. isLockedScenePanel) is not a Panel: its header
    // therefore shows "Scène" rather than "Case", and its "Dimensions" section (edges in mm) doesn't
    // make sense for it (it has no separate Page format to speak of), per user request.
    const isSceneCanvas = isLockedScenePanel(sel);
    // For a Scene's canvas, the menu title is that Scene's NAME (not just a generic "Scène")
    // — per user request, more informative when several Scenes exist.
    if (isSceneCanvas) {
      const editingScene = S.scenes.find(s => s.id === S.editingSceneId);
      panelMenuTitle.textContent = (editingScene && editingScene.name) || (S.appLang === 'en' ? 'Scene' : 'Scène');
    } else {
      panelMenuTitle.textContent = S.appLang === 'en' ? 'Panel' : 'Case';
    }
    // The Panel's number within its Page (cf. caseNumber), shown right next to the "Case" title
    // rather than in a dedicated section, per user request.
    if (!isSceneCanvas) {
      ensurePanelNumbers(page);
      panelMenuNumber.textContent = ' ' + (sel.caseNumber || 1);
    } else {
      panelMenuNumber.textContent = '';
    }
    panelMenuHeader.style.display = 'grid';
    bubbleMenuHeader.style.display = 'none';
    helpMenuHeader.style.display = 'none';
    pageMenuHeader.style.display = 'none';
    sidePagePanelsSection.style.display = 'none';
    sidePageBgSection.style.display = 'none';
    if (S.sideDescTarget !== sel) {
      S.sideDescTarget = sel;
      sideDescInput.value = sel.description || '';
      S.sideDescSnapshotTaken = false;
    }
    sideDescTitle.textContent = 'Description';
    sideDescInput.placeholder = isSceneCanvas
      ? tr('Describe what this scene represents…', 'Décrivez ce que représente cette scène…')
      : tr('Describe what happens in this panel...', 'Décrivez ce qui se passe dans cette case...');
    sideBubbleFontWrap.style.display = 'none';
    sideBubbleFontSizeWrap.style.display = 'none';
    descEmptyHint.style.display = 'none';
    sideDescInput.style.display = 'block';
    sideDescSection.style.display = 'block';
    sideHelpSection.style.display = 'none';
    if (isSceneCanvas) {
      sideDimsSection.style.display = 'none';
      sideStackSection.style.display = 'none';
      sideBubbleStackSection.style.display = 'none';
    } else {
      const ratio = pxParMm(trouverFormat(S.formats, page.format));
      sideDims.innerHTML = edgeLengths(sel)
        .map(e => `<span class="dim-chip">${e.label} <b>${Math.round(e.len / ratio)}</b> mm</span>`)
        .join('');
      sideDims.style.display = 'flex';
      sideDimsSection.style.display = 'block';
      // The Panel's stacking level relative to the OTHER Panels of this Page (stacking
      // order = order in page.objects, same order as Bring forward/Send backward and as the
      // rendering anchor in drawContent), dedicated section between Dimensions and Elements, per
      // user request, to visually understand which Panel is "in front" when several
      // overlap.
      const panelsInOrder = page.objects.filter(o => o.type === 'panel' && !isLockedScenePanel(o));
      const rank = panelsInOrder.indexOf(sel) + 1;
      const total = panelsInOrder.length;
      sideBubbleStackSection.style.display = 'none';
      if (total > 1) {
        const pos = stackRankLabel(rank, total);
        sideStackLevel.textContent = `${rank} / ${total} (${pos})`;
        sideStackSection.style.display = 'block';
      } else {
        sideStackSection.style.display = 'none';
      }
    }
    // ⚠️ LA CASE D'UNE PLANCHE IMPORTÉE : Dimensions et Description, rien d'autre (demandé). Ni
    // niveau (les Cases d'une même image ne se recouvrent pas), ni bordure, ni sol, ni lumière, ni
    // Éléments : elle n'a ni 3D ni rien de modifiable.
    if (estCaseImportee(sel)) {
      [sideStackSection, sideBubbleStackSection, sideBorderSection, sideImageSection, sideCadrageSection,
        sideGroundSection, sideLightSection, sidePersonasSection, sideBubbleAppearanceSection,
        sideBubbleBorderSection, sideBubbleStyleSection].forEach(x => { x.style.display = 'none'; });
      return;
    }
    // "Border" section (cf. o.borderVisible/o.borderColor), per user request, right after
    // Dimensions/Stacking level, before the Elements list. Doesn't make sense for a Scene's
    // canvas (which never has a drawn border): section hidden in that case, per user
    // request.
    if (isSceneCanvas) {
      sideBorderSection.style.display = 'none';
    } else {
      sideBorderToggle.checked = sel.borderVisible !== false;
      sideBorderColorInput.value = sel.borderColor || '#23242a';
      sideBorderWidthSelect.value = sel.borderWidth || 2.25;
      sideBorderColorWrap.style.display = sideBorderToggle.checked ? 'block' : 'none';
      sideBorderWidthWrap.style.display = sideBorderToggle.checked ? 'block' : 'none';
      sideBorderSection.style.display = 'block';
    }
    // ⚠️ UNE CASE À IMAGE REMPLACE Sol ET Éléments PAR Image, elle ne les complète pas (#403c).
    // Ces deux sections règlent un décor 3D que cette Case n'a pas : les laisser proposerait des
    // réglages sans effet, ce qui est pire que de ne rien proposer.
    if (casePorteUneImage3D(sel)) {
      sideImageName.textContent = imageDeLaCase3D(sel);
      // Le curseur et le bouton lisent la Case, jamais leur propre état : rouvrir la fiche d'une
      // autre Case doit montrer SON cadrage, pas celui de la précédente.
      const zoom = zoomDeLImage3D(sel);
      sideImageZoomInput.value = String(zoom);
      sideImageZoomValue.textContent = S.appLang === 'en'
        ? zoom.toFixed(1) : zoom.toFixed(1).replace('.', ',');
      // « Recentrer » n'a de sens que s'il a quelque chose à défaire (cf. cadrageParDefaut3D).
      sideImageResetBtn.style.display = cadrageParDefaut3D(sel) ? 'none' : 'block';
      sideImageSection.style.display = 'block';
      // Cadrage suit Image, toujours : sans image, il n'y a rien à cadrer, et une section de
      // réglages sans objet est pire que pas de section du tout.
      sideCadrageSection.style.display = 'block';
      sideGroundSection.style.display = 'none';
      sideLightSection.style.display = 'none';
      sidePersonasSection.style.display = 'none';
      sideBubbleAppearanceSection.style.display = 'none';
      sideBubbleBorderSection.style.display = 'none';
      sideBubbleStyleSection.style.display = 'none';
    sideBubbleStyleSection.style.display = 'none';
      return;
    }
    sideImageSection.style.display = 'none';
    sideCadrageSection.style.display = 'none';
    // Ground section : floor plan texture type for this Panel/Scene
    {
      // #446d (demandé) : un grand carré avec la texture du Sol, plutôt que la liste des matières ;
      // un clic ouvre le store de textures, filtré sur le Sol, où une carte l'applique.
      const defSol = GROUND_TYPE_DEFS.find(d => d.id === (sel.groundType || 'herbe')) || GROUND_TYPE_DEFS[0];
      // ⚠️ LE MÊME CARRÉ TANT QUE C'EST LA MÊME CASE ET LA MÊME TEXTURE (signalé : il devenait sombre
      // pendant le glissé de la couleur). Le menu est refait à CHAQUE dessin (drawCurrentPage) : un carré
      // neuf repartait d'une image vide, le temps de charger la sienne. Seule sa teinte change.
      // L'OBJET Case lui-même, pas son identifiant : une annulation refait la Case (même id, autre
      // objet), et le rappel d'un carré gardé modifierait l'ancienne.
      const ancien = sideGroundGrid.firstElementChild;
      let carreSol;
      if (ancien && ancien._case === sel && ancien._texture === (sel.groundType || 'herbe') && ancien.teinter) {
        carreSol = ancien;
        carreSol.teinter(teinteDuSol3D(defSol, sel.groundColor));
      } else {
        carreSol = carreDeTexture({
          valeur: sel.groundType || 'herbe', usage: 'sol', titre: tr('Choose the Ground', 'Choisir le Sol'),
          teinte: teinteDuSol3D(defSol, sel.groundColor),
          appliquer: (id) => {
            _snapshot();
            sel.groundType = id;
            // Une autre texture repart de sa couleur naturelle : le vert choisi pour une herbe
            // n'a rien à faire sur du sable.
            delete sel.groundColor;
            panelSceneCache3D.delete(sel.id);
            updateSidePanel();
            drawCurrentPage();
          },
        });
        sideGroundGrid.replaceChildren(carreSol);
        carreSol._case = sel;
        carreSol._texture = sel.groundType || 'herbe';
      }
      // La couleur du Sol, sous la texture : la naturelle de la matière tant qu'on n'en a pas choisi.
      // L'Eau a son propre rendu, sans couleur à choisir. Elle s'applique EN DIRECT (demandé) : à la
      // Case et au carré, une fois par image au plus pendant le glissé ; une seule étape d'annulation
      // par geste (le premier mouvement la prend).
      {
        const champ = document.getElementById('sideGroundColorField');
        const saisie = document.getElementById('sideGroundColor');
        champ.style.display = defSol.eau ? 'none' : '';
        if (document.activeElement !== saisie) saisie.value = teinteDuSol3D(defSol, sel.groundColor) || defSol.swatch;
        // « Origine » dans le sélecteur de couleur (selecteur-couleur.js) : la couleur naturelle.
        saisie.couleurOrigine = () => defSol.swatch;
        let gesteEnCours = false, image = 0;
        const poser = (valeur) => {
          const t = teinteDuSol3D(defSol, valeur);
          if (t) sel.groundColor = t; else delete sel.groundColor;
          carreSol.teinter(t);
          panelSceneCache3D.delete(sel.id);
          drawCurrentPage();
        };
        saisie.oninput = () => {
          if (!gesteEnCours) { _snapshot(); gesteEnCours = true; }
          cancelAnimationFrame(image);
          image = requestAnimationFrame(() => poser(saisie.value));
        };
        saisie.onchange = () => {
          if (!gesteEnCours) _snapshot();
          gesteEnCours = false;
          cancelAnimationFrame(image);
          poser(saisie.value);
        };
      }
      sideGroundSection.style.display = 'block';
      sideLightSection.style.display = 'block';
      rafraichirSectionLumiere();
    }
    renderSidePersonas(sel, page);
    sidePersonas.style.display = 'flex';
    sidePersonasSection.style.display = 'block';
    majSectionAffichageBatiment(selRaw);
    sideBubbleAppearanceSection.style.display = 'none';
    sideBubbleBorderSection.style.display = 'none';
    sideBubbleStyleSection.style.display = 'none';
    // Une Scène n'a plus de mode Caméra (demandé) : ses réglages de caméra (repère, rotations,
    // sensibilités, vue de dessus) sont TOUJOURS là, sous son menu. Sans bouton « Quitter le mode ».
    if (isSceneCanvas) {
      S.sideCameraTarget = sel;
      if (sideCameraSection.style.display !== 'block') sideCameraSection.style.display = 'block';
      // Dans une Scène, pas de titre « Caméra » (demandé) : le nom de la Scène est juste au-dessus.
      sideCameraSection.querySelector('.menu-header').style.display = 'none';
      refreshCameraSliders(sel);
      renderSideCameraGizmo(sel);
      refreshSceneTopDownBtn(sel);
    }
    remplirCommandes3D(isSceneCanvas ? 'scene' : 'case', sel, selRaw);
  } else if (sel && sel.type === 'bulle') {
    // A speech Bubble has neither border dimensions nor contained Elements: only its text
    // (description) is edited here, like for a Panel, plus the option to show/hide its
    // tail (shown by default) and the choice of its shape (Oval by default, or Rectangle).
    panelMenuHeader.style.display = 'none';
    bubbleMenuHeader.style.display = 'grid';
    helpMenuHeader.style.display = 'none';
    pageMenuHeader.style.display = 'none';
    sidePagePanelsSection.style.display = 'none';
    sidePageBgSection.style.display = 'none';
    if (S.sideDescTarget !== sel) {
      S.sideDescTarget = sel;
      sideDescInput.value = sel.description || '';
      S.sideDescSnapshotTaken = false;
    }
    sideDescTitle.textContent = 'Texte';
    sideDescInput.placeholder = tr('Write the bubble content', 'Écrivez le contenu de la bulle');
    sideBubbleFontWrap.style.display = 'block';
    // Une police retirée ou renommée (#423) s'affiche sous le nom de celle qui est dessinée ; les
    // polices importées sont dans le groupe « Mes polices », refait à chaque affichage.
    remplirMesPolicesDuSelecteur();
    sideBubbleFontSelect.value = policeADessiner(sel.bulleFont);
    synchroniserStyleDuTexteDeBulle(sel);
    // Les USAGES de chaque police en infobulle (#423), ceux que l'utilisateur a posés dans « Mes
    // polices », dans la langue affichée.
    [...sideBubbleFontSelect.options].forEach(opt => {
      opt.title = nomsDesUsagesDeLaPolice(opt.value, S.appLang === 'en' ? 'en' : 'fr').join(', ');
    });
    document.getElementById('sideBubbleTextColorWrap').style.display = 'block';
    document.getElementById('sideBubbleTextOutlineColorWrap').style.display = 'block';
    sideBubbleFontSizeWrap.style.display = 'block';
    const fontSizePct = Math.round((sel.bulleFontScale != null ? sel.bulleFontScale : 1) * 100);
    sideBubbleFontSizeInput.value = fontSizePct;
    sideBubbleFontSizeValue.textContent = fontSizePct;
    sideBubbleTextOutlineWidthWrap.style.display = 'block';
    const contourPct = Math.round(
      (sel.bulleTextOutlineScale != null ? sel.bulleTextOutlineScale : 1) * 100);
    sideBubbleTextOutlineWidthInput.value = contourPct;
    sideBubbleTextOutlineWidthValue.textContent = contourPct;
    descEmptyHint.style.display = 'none';
    sideDescInput.style.display = 'block';
    // ⚠️ APRÈS L'AFFICHAGE DE LA ZONE UNIQUE, ET NON AVANT. Posée plus haut, cette ligne était
    // défaite deux lignes plus bas : la zone unique revenait, et une Bulle fusionnée offrait DEUX
    // commandes pour le même texte. Le test l'a vu ; à l'œil, il aurait fallu taper dans l'une
    // pour voir l'autre ne pas suivre.
    majZonesDeTexteDesLobes3D(sel);
    sideDescSection.style.display = 'block';
    sideHelpSection.style.display = 'none';
    sideDimsSection.style.display = 'none';
    sideBorderSection.style.display = 'none';
    sideGroundSection.style.display = 'none';
    sideLightSection.style.display = 'none';
    // QUATRIÈME BRANCHE, trouvée par le test et non par moi : sélectionner une Bulle après une Case
    // à image laissait cette image annoncée en haut du panneau, au-dessus des réglages de la Bulle.
    // Le rapport utilisateur ne portait que sur le clic hors Planche ; l'invariant en couvre trois.
    sideImageSection.style.display = 'none';
    sideCadrageSection.style.display = 'none';
    // The Bubble's stacking level relative to the OTHER Bubbles of this Page, same logic
    // as for a Panel (cf. the "panel" branch above), per user request.
    {
      const bubblesInOrder = page.objects.filter(o => o.type === 'bulle');
      const rank = bubblesInOrder.indexOf(sel) + 1;
      const total = bubblesInOrder.length;
      sideStackSection.style.display = 'none';
      if (total > 1) {
        const pos = stackRankLabel(rank, total);
        sideBubbleStackLevel.textContent = `${rank} / ${total} (${pos})`;
        sideBubbleStackSection.style.display = 'block';
      } else {
        sideBubbleStackSection.style.display = 'none';
      }
    }
    sidePersonasSection.style.display = 'none';
    sideBubbleAppearanceSection.style.display = 'block';
    sideBubbleBorderSection.style.display = 'block';
    sideBubbleStyleSection.style.display = 'block';
    majSectionStyleBulle3D(sel);
    sideBubbleBorderToggle.checked = sel.bulleBorderVisible !== false;
    sideBubbleBorderWidthSelect.value = sel.bulleBorderWidth || 2.25;
    sideBubbleBorderColorInput.value  = sel.bulleBorderColor  || '#23242a';
    sideBubbleBorderDashSelect.value = sel.bulleBorderDash || TRAIT_PLEIN;
    sideBubbleBorderRegularitySelect.value = sel.bulleBorderRegularity || TRAIT_NET;
    // Ratio persisté, pourcentage affiché : la conversion se fait ici et dans l'écouteur, nulle
    // part ailleurs. Et `opaciteRemplissageBulle` est interrogée plutôt que le champ brut, pour que
    // la fiche montre EXACTEMENT ce que le dessin applique — y compris quand la valeur est absente.
    const opacitePct = Math.round(opaciteRemplissageBulle(sel) * 100);
    sideBubbleFillOpacityInput.value = opacitePct;
    sideBubbleFillOpacityValue.textContent = opacitePct;
    majAffichageReglagesTraitBulle3D(sideBubbleBorderToggle.checked);
    // ⚠️ LES DEUX LIGNES SUIVANTES INTERROGENT LE DESSIN, ELLES NE REFONT PAS SON RAISONNEMENT.
    // Elles le refaisaient, et les deux copies avaient fini par diverger : la case « queue » lisait
    // `tailVisible !== false` alors que le dessin consulte désormais la forme, et le menu déroulant
    // repliait TOUT ce qui n'était pas « rect » sur « ovale » — vestige d'avant #425e, qui affichait
    // « ovale » pour une Bulle en étoile. Une fiche qui ment sur ce qui est dessiné est pire qu'une
    // fiche vide : on croit lire l'état, on lit une opinion périmée.
    // Même règle que pour la forme : la fiche INTERROGE le dessin plutôt que de relire un champ
    // brut. `queueEffectiveDeLaBulle` arbitre le choix explicite, l'ancien `tailVisible` et le
    // défaut de la forme — la fiche montre donc « Aucune » sur un écu neuf, comme le dessin.
    sideBubbleTailShapeSelect.value = queueEffectiveDeLaBulle(sel);
    // ⚠️ MÊME RÈGLE QUE PARTOUT DANS CETTE FONCTION : on interroge la décision, on ne la refait pas.
    // `queuePeutSInverser3D` dit quelles pointes ont un envers, `queueInverseeDeLaBulle3D` dit où en
    // est celle-ci. Écrire ici « si cheveu » recopierait la première et divergerait le jour où une
    // autre queue deviendra inversible.
    majAffichageMiroirQueue3D(queueEffectiveDeLaBulle(sel));
    document.getElementById('sideBubbleTailMirrorToggle').checked = queueInverseeDeLaBulle3D(sel);
    // Le CARRÉ DE TEXTURE (demandé) : le même tant que c'est la même Bulle et la même texture (le
    // menu est refait à chaque dessin) ; seule sa teinte suit la couleur du fond.
    {
      const zone = document.getElementById('sideBubbleTextureGrid');
      const texture = textureDeLaBulle(sel);
      const ancien = zone.children[0];
      if (ancien && ancien._bulle === sel && ancien._texture === texture && ancien.teinter) ancien.teinter(couleurDeFondDeLaBulle3D(sel));
      else {
        const carre = carreDeTexture({
          valeur: texture, usage: 'bulle', titre: tr('Choose the Bubble texture', 'Choisir la texture de la Bulle'),
          teinte: couleurDeFondDeLaBulle3D(sel),
          appliquer: (v) => appliquerTextureDeBulle(sel, v),
        });
        carre._bulle = sel;
        carre._texture = texture;
        zone.replaceChildren(carre);
      }
    }
    // ⚠️ ON RELIT PAR L'ACCESSEUR, PAS PAR LE CHAMP. Une Bulle enregistrée avant #426b n'a pas de
    // champ du tout : `sel.bulleFusionnable` vaudrait `undefined`, que la case afficherait comme
    // décochée — juste par accident. `bulleEstFusionnable3D` le dit, lui, et continuera de le dire
    // si le défaut change un jour.
    document.getElementById('sideBubbleFusionnableToggle').checked = bulleEstFusionnable3D(sel);
    sideBubbleShapeSelect.value = formeDeLaBulle(sel);
    const paddingPct = Math.round((sel.bullePadding != null ? sel.bullePadding : BUBBLE_PADDING_DEFAULT) * 100);
    sideBubblePaddingInput.value = paddingPct;
    sideBubblePaddingValue.textContent = paddingPct;
    // ⚠️ LE SÉLECTEUR MONTRE LA TEINTE SUGGÉRÉE TANT QU'AUCUNE N'A ÉTÉ CHOISIE. Afficher un blanc
    // par défaut sous un parchemin ocre ferait mentir la pastille : l'utilisateur lirait « blanc »
    // en regardant du beige, et le moindre passage sur le champ écrirait ce blanc pour de bon.
    document.getElementById('sideBubbleBgColorInput').value =
      sel.bulleColor || teinteParDefautDeLaTexture(sel) || '#ffffff';
    document.getElementById('sideBubbleTextColorInput').value =
      sel.bulleTextColor || couleurTexteParDefautDeLaTexture(sel) || '#23242a';
    // ⚠️ MÊME EXIGENCE QUE POUR LE FOND : la pastille montre ce qu'on VOIT. Un contour absent
    // s'affiche sur le noir d'encre, qui est ce qu'on obtiendrait en l'activant — pas sur une
    // couleur arbitraire qui ferait croire à un réglage qui n'existe pas.
    document.getElementById('sideBubbleTextOutlineColorInput').value =
      sel.bulleTextOutlineColor || couleurContourTexteParDefautDeLaTexture(sel) || '#1b1b1f';
  } else {
    S.sideDescTarget = null;
    descEmptyHint.style.display = 'block';
    sideDescInput.style.display = 'none';
    sideBubbleFontWrap.style.display = 'none';
    document.getElementById('sideBubbleTextColorWrap').style.display = 'none';
    document.getElementById('sideBubbleTextOutlineColorWrap').style.display = 'none';
    sideBubbleTextOutlineWidthWrap.style.display = 'none';
    sideBubbleFontSizeWrap.style.display = 'none';
    sideDimsSection.style.display = 'none';
    sideStackSection.style.display = 'none';
    sideBubbleStackSection.style.display = 'none';
    sideBorderSection.style.display = 'none';
    sideGroundSection.style.display = 'none';
    sideLightSection.style.display = 'none';
    // ⚠️ SIGNALÉ À L'USAGE : la section Image restait en haut du panneau droit après un clic hors de
    // la Planche, au-dessus du Manuel. Elle n'était masquée que sur le chemin « Case SANS image »,
    // pas sur ceux où plus rien n'est sélectionné. Elle appartient à la même famille que Sol et
    // Éléments : ce qui les cache doit la cacher, et un test le déduit désormais du source.
    sideImageSection.style.display = 'none';
    sideCadrageSection.style.display = 'none';
    sidePersonasSection.style.display = 'none';
    sideBubbleAppearanceSection.style.display = 'none';
    sideBubbleBorderSection.style.display = 'none';
    sideBubbleStyleSection.style.display = 'none';
    sideDescSection.style.display = 'none';
    panelMenuHeader.style.display = 'none';
    bubbleMenuHeader.style.display = 'none';
    // Nothing selected on the canvas (Panel/Bubble): if a Page has been explicitly
    // selected (cf. S.pageSelected, renderTree) and we're not in the Scene editor, the
    // "Page" menu is shown (list of its Panels, reorderable) rather than the Manual, per user
    // request. Deselecting the current Panel/Bubble (click in empty space) therefore falls back here rather
    // than to the Manual, since the user is still "inside" the Page.
    if (S.pageSelected && !S.editingSceneId) {
      helpMenuHeader.style.display = 'none';
      sideHelpSection.style.display = 'none';
      pageMenuHeader.style.display = 'grid';
      // Number of the displayed Page (its position within its Volume), shown next to the "Planche" title,
      // same style as the Panel's number in its own menu, per user request.
      pageMenuNumber.textContent = ' ' + (S.currentPageIndex + 1);
      ensurePanelNumbers(page);
      renderSidePagePanels(page);
      sidePagePanelsSection.style.display = 'block';
      // "Background" section (cf. pd.bgColor), per user request. pd rather than `page`
      // (synthetic, cf. currentPage()) since it's the actually persisted object that needs modifying.
      sidePageBgColorInput.value = page.bgColor || '#ffffff';
      sidePageBgSection.style.display = 'block';
      // Planche importée : son cadrage, en tête (cf. planche-importee.js).
      if (estPlancheImportee(page)) {
        const z = cadrageLu(page.importee).zoom;
        sidePageZoomInput.value = String(z);
        sidePageZoomValue.textContent = S.appLang === 'en' ? z.toFixed(1) : z.toFixed(1).replace('.', ',');
        sidePageResetBtn.style.display = cadragePlancheParDefaut(page.importee) ? 'none' : 'block';
        sidePageCadrageSection.style.display = 'block';
        // La correction des Cases, sur la Planche : on y entre (ou en sort) d'ici.
        const enEdition = editionDesCasesActive();
        document.getElementById('sidePageEditionBtn').textContent = enEdition
          ? tr('Done', 'Terminer') : tr('Edit the panels', 'Modifier les cases');
        // PENDANT LA CORRECTION, la section devient « Commandes » (demandé, raccord avec les autres
        // menus : en tête, une action par ligne, « Geste : effet. »).
        document.getElementById('sidePageEditionTitle').textContent = enEdition
          ? tr('Controls', 'Commandes') : tr('Detected panels', 'Cases détectées');
        const aideEdition = document.getElementById('sidePageEditionHint');
        aideEdition.className = enEdition ? 'commandes-aide' : 'side-aide';
        aideEdition.textContent = enEdition
          ? [tr('Drag a panel: move it.', 'Tirer une Case : la déplacer.'),
            tr('Drag a corner or a side: resize it.', 'Tirer un coin ou un bord : la redimensionner.'),
            tr('Right-click: add a panel.', 'Clic droit : ajouter une Case.'),
            tr('Del: remove the selected panel.', 'Suppr : retirer la Case sélectionnée.'),
            tr('Esc or click outside the page: finish.', 'Échap ou clic hors de la Planche : terminer.')].join('\n')
          : '';
        sidePageEditionSection.style.display = 'block';
      }
      rightPanel.classList.remove('collapsed');
      return;
    }
    pageMenuHeader.style.display = 'none';
    sidePagePanelsSection.style.display = 'none';
    sidePageBgSection.style.display = 'none';
    if (S.helpPanelDismissed) {
      // The user explicitly closed the user Manual (cf. helpMenuCloseBtn): the right-hand
      // panel stays entirely empty as long as nothing is selected, rather than immediately
      // making the Manual reappear, per user request ("the right-hand menu must
      // disappear"). Also, the panel must no longer reserve its width (280px) once empty: it's
      // collapsed entirely to free up space for the canvas, per user request
      // ("this must completely remove the space to the right of the application").
      helpMenuHeader.style.display = 'none';
      sideHelpSection.style.display = 'none';
      rightPanel.classList.add('collapsed');
      return;
    } else {
      // No Element selected: no Text/Description to show, the user Manual is shown instead
      // (same content as the menu of the application title's "?" button).
      helpMenuHeader.style.display = 'grid';
      sideHelpSection.style.display = 'block';
    }
  }
  rightPanel.classList.remove('collapsed');
}

/**
 * Afficher / masquer le Manuel dans le panneau droit.
 *
 * POURQUOI CES DEUX FONCTIONS EXISTENT PLUTÔT QUE DEUX PAIRES D'AFFECTATIONS. Le bouton « ? » est
 * un BASCULEUR : il lit l'état affiché et l'inverse. Or l'Éditeur de modèle recouvre le panneau
 * droit, l'utilisateur qui cliquait « ? » depuis l'éditeur agissait sur un état qu'il ne voyait
 * pas, et refermait le Manuel qu'il croyait ouvrir. La sortie de l'éditeur doit donc pouvoir dire
 * « AFFICHE le Manuel », sans basculer.
 *
 * Nommer l'action au lieu de recopier les deux affectations chez l'appelant : c'est la même paire
 * de drapeaux qu'`updateSidePanel` relit juste en dessous, et deux endroits qui les posent
 * séparément finiraient par ne plus s'accorder sur ce que « affiché » veut dire.
 */
export function afficherManuelLateral(){
  // ⚠️ TROIS NIVEAUX DE PRIORITÉ, PAS DEUX. `updateSidePanel` choisit dans cet ordre : la fiche de
  // l'Élément sélectionné, puis le menu de la Planche (S.pageSelected), puis le Manuel. Je n'avais
  // levé que le premier, si bien que cliquer « ? » avec le menu Planche ouvert ne faisait RIEN de
  // visible, le Manuel était bien « autorisé », mais la Planche passait devant.
  //
  // Afficher le Manuel, c'est donc libérer TOUS les niveaux au-dessus de lui.
  S.selectedId = null;
  S.pageSelected = false;
  S.helpPanelDismissed = false;
}

export function masquerManuelLateral(){
  S.helpPanelDismissed = true;
}

/**
 * Le Manuel est-il À L'ÉCRAN ?
 *
 * ⚠️ ON LIT LE DOM, PAS LES DRAPEAUX. C'est délibéré, et c'est la leçon du défaut ci-dessus : une
 * condition qui recopie l'arbitrage d'`updateSidePanel` en oublie une branche tôt ou tard, et le
 * bouton « ? » se met alors à basculer un état que personne ne voit. La visibilité réelle de la
 * section, elle, ne peut pas diverger de ce qui est affiché.
 *
 * `#sideHelpSection` part de `display:none` dans index.html et `updateSidePanel` n'y écrit ensuite
 * que 'block' ou 'none' : la chaîne vide, ambiguë, ne se produit pas.
 */
export function manuelEstAffiche(){
  return sideHelpSection.style.display !== 'none';
}

export function updateSidePanel(){
  // No Project yet (start): nothing to show, its arrival fills the panel (cf. hasCurrentVolume, state.js).
  if (!hasCurrentVolume()) return;
  updateSidePanelImpl();
  if (_restoreSectionCollapseStates) _restoreSectionCollapseStates();
}

/**
 * #463f : remplit les Commandes (commandes-3d.js) et les place : en tête du menu (sous l'en-tête de
 * la Case ou de la Scène), ou, en mode Caméra, sous l'en-tête « Caméra ». Le geste de rotation dit
 * est celui que prendrait un clic droit maintenu maintenant (selon la plongée de la caméra).
 */
function remplirCommandes3D(ecran, panel, selRaw){
  const element = selRaw && (selRaw.type === 'perso' || selRaw.type === 'objet3d') ? (selRaw.type === 'perso' ? 'perso' : 'objet') : null;
  const b = panelCamBasis3D(panel);
  const plateau = modeSelonLaCamera3D(Math.asin(Math.max(-1, Math.min(1, b.backward.y)))) === 'droit';
  const texte = commandesDuMenu3D({ ecran, element, plateau, axe: S.camAxeActif }, tr).join('\n');
  // La section a une HAUTEUR FIXE (style.css) : choisir un Élément ne fait plus sauter le menu.
  const aide = document.getElementById('sideCommandesAide');
  if (aide.textContent !== texte) aide.textContent = texte;
  // Sa place : sous l'en-tête « Caméra » en mode Caméra, sinon juste avant le bloc Caméra (en tête).
  const camera = document.getElementById('sideCameraSection');
  const entete = camera.querySelector('.menu-header');
  if (ecran === 'camera') { if (entete.nextElementSibling !== sideCommandesSection) entete.after(sideCommandesSection); }
  else if (camera.previousElementSibling !== sideCommandesSection) camera.before(sideCommandesSection);
  sideCommandesSection.style.display = 'block';
}

export function refreshCameraSliders(panel){
  const rotYDeg = Math.round((panel.camRotY || 0) * 180 / Math.PI);
  const rotXDeg = Math.round((panel.camRotX || 0) * 180 / Math.PI);
  // Les champs d'angle (demandé, à la place des curseurs) : pas réécrits pendant qu'on y tape.
  if (document.activeElement !== camRotYInput) camRotYInput.value = rotYDeg;
  if (document.activeElement !== camRotXInput) camRotXInput.value = rotXDeg;
  document.getElementById('camRotYLabel').classList.toggle('actif', S.camAxeActif === 'y');
  document.getElementById('camRotXLabel').classList.toggle('actif', S.camAxeActif === 'x');
  // Populates the "Rotation center" selector with this panel's Elements (perso + objet3d).
  // Walls belonging to the same Room are grouped into a single "Room: [label]" entry.
  const page = currentPageData();
  const elems = page.objects.filter(o => o.homePanelId === panel.id && (o.type === 'perso' || o.type === 'objet3d'));
  // Extract the distinct Rooms (identified by pieceId) and the elements outside any Room
  const seenRooms = new Set();
  const options = [{ value: '', label: tr('None (free camera)', 'Aucun (caméra libre)') }];   // #461 : écrit en dur
  for (const o of elems) {
    if (o.pieceId) {
      if (!seenRooms.has(o.pieceId)) {
        seenRooms.add(o.pieceId);
        options.push({ value: 'piece:' + o.pieceId, label: tr('Room: ', 'Pièce : ') + (o.pieceLabel || o.pieceId) });
      }
    } else {
      // #460l : pas d'icône dans une liste déroulante ; un Élément sans nom y prend celui de son type.
      const type = o.type === 'perso' ? tr('Character', 'Personnage') : (libelleTypeObjet3D(o.objType, tr) || o.id);
      options.push({ value: 'el:' + o.id, label: o.name || type });
    }
  }
  // ⚠️ LA LISTE N'EST REFAITE QUE SI ELLE A CHANGÉ, ET JAMAIS PENDANT QU'ELLE EST OUVERTE (signalé :
  // elle se refermait aussitôt ouverte). Cette fonction est appelée à CHAQUE image pendant que la
  // caméra glisse vers sa cible ; vider le <select> le referme. Le même défaut que le menu « Montrer
  // jusqu'à » du bâtiment (#459a), et le même remède : une signature, et le focus respecté.
  const signature = JSON.stringify(options);
  if (document.activeElement === camOrbitTargetSelect) return;
  if (camOrbitTargetSelect._signature !== signature) {
    camOrbitTargetSelect._signature = signature;
    camOrbitTargetSelect.innerHTML = '';
    for (const opt of options) {
      const el = document.createElement('option');
      el.value = opt.value; el.textContent = opt.label;
      camOrbitTargetSelect.appendChild(el);
    }
  }
  if (camOrbitTargetSelect.value !== (panel.camOrbitTargetId || '')) camOrbitTargetSelect.value = panel.camOrbitTargetId || '';
  // If the stored value no longer exists (element deleted), fall back to "None"
  if (camOrbitTargetSelect.value !== (panel.camOrbitTargetId || '')) {
    panel.camOrbitTargetId = null;
    camOrbitTargetSelect.value = '';
  }
}

/**
 * LE REPÈRE DE LA CAMÉRA, au style de celui de l'éditeur de bâtiment (demandé) : les axes X, Y, Z du
 * MONDE vus par la caméra de la Case (ils tournent avec elle), du plus loin au plus proche. Y et X se
 * cliquent : l'axe actif (`S.camAxeActif`) est épais, et le glisser sur le repère ne tourne plus que
 * sur lui (Y : horizontale, X : verticale) ; Z, le roulis, n'existe pas pour la caméra.
 */
export function renderSideCameraGizmo(panel){
  if (!sideCameraRepere) return;
  const basis = panelCamBasis3D(panel);
  const o = { x: 70, y: 62 };
  const axe = (v, coul, nom, cliquable) => {
    const p = projectAxisDir3D(v, basis);
    const q = { x: o.x + p.sx * 48, y: o.y + p.sy * 48, depth: p.depth };
    const actif = cliquable && S.camAxeActif === nom.toLowerCase();
    const attenue = cliquable && S.camAxeActif && !actif;
    return { depth: p.depth, svg: `<g${cliquable ? ` data-axe="${nom.toLowerCase()}"` : ''} opacity="${attenue ? 0.4 : 1}">`
      + (cliquable ? `<line x1="${o.x}" y1="${o.y}" x2="${q.x.toFixed(1)}" y2="${q.y.toFixed(1)}" stroke="transparent" stroke-width="14" stroke-linecap="round"/>` : '')
      + `<line x1="${o.x}" y1="${o.y}" x2="${q.x.toFixed(1)}" y2="${q.y.toFixed(1)}" stroke="${coul}" stroke-width="${actif ? 3.5 : 2.5}" stroke-linecap="round"/>`
      + `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${actif ? 5 : 3.5}" fill="${coul}"/>`
      + `<text x="${(q.x + (q.x - o.x) * 0.2).toFixed(1)}" y="${(q.y + (q.y - o.y) * 0.2 + 4).toFixed(1)}" fill="${coul}" font-size="12" font-weight="700" text-anchor="middle">${nom}</text></g>` };
  };
  const axes = [axe({ x: 1, y: 0, z: 0 }, '#e5534b', 'X', true), axe({ x: 0, y: 1, z: 0 }, '#57ab5a', 'Y', true), axe({ x: 0, y: 0, z: 1 }, '#539bf5', 'Z', false)]
    .sort((a, b) => a.depth - b.depth);
  sideCameraRepere.innerHTML = `<svg viewBox="0 0 140 124">${axes.map(a => a.svg).join('')}<circle cx="${o.x}" cy="${o.y}" r="3" fill="currentColor"/></svg>`;
}

export function refreshSceneTopDownBtn(panel){
  if (!sceneTopDownBtn) return;
  if (!isLockedScenePanel(panel)) {
    sceneTopDownBtn.style.display = 'none';
    return;
  }
  // The visual state (pressed/not, label) is now based on the Camera's REAL angle (cf.
  // isSceneTopDownView), not on panel._topDownActive alone: the latter was only updated by
  // clicking this button, so it stayed "active" even after manually rotating the Camera out of
  // the top-down view (dragging in Camera Mode, sliders, 3D gizmo...), the button then appeared
  // permanently pressed while the Camera was no longer in top-down view at all, which misled the
  // user about drag-and-drop behavior (meant to change axis ONLY in a real top-down
  // view), per user report.
  const isTD = isSceneTopDownView(panel);
  sceneTopDownBtn.style.display = 'block';
  sceneTopDownBtn.classList.toggle('active', isTD);
  sceneTopDownBtn.textContent = isTD ? tr('Top-down view (click to go back)', 'Vue de dessus (cliquer pour revenir)') : tr('Top-down view', 'Vue de dessus');
}

export function closeRightPanelMenu(){
  S.selectedId = null;
  drawCurrentPage();
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * LA SECTION LUMIÈRE : UN SEUL ENDROIT QUI L'AFFICHE (#414d)
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ IL VIT ICI ET NON DANS events.js, ET CE N'EST PAS UN CHOIX DE RANGEMENT. C'est le panneau
 * latéral qui sait QUAND la sélection change ; events.js importe déjà sidebar.js, et l'inverse
 * ferait un cycle d'imports (cf. docs/en/architecture.md).
 *
 * ⚠️ UN SEUL ENDROIT REMPLIT LA SECTION. Sans cette règle, chaque écouteur finirait par recopier
 * l'affichage à sa façon, et les quatre états divergeraient les uns des autres — le genre de défaut
 * qui ne se voit qu'en enchaînant les gestes dans un ordre inhabituel.
 *
 * L'affichage progressif est ici, pas dans le CSS : en Jour ou en Nuit, le dôme, la couleur et
 * l'intensité disparaissent, parce qu'ils montreraient des valeurs qu'on ne peut pas changer, ce
 * qui se lit comme une panne.
 */
export function rafraichirSectionLumiere(){
  const cible = S.sideDescTarget;
  if (!cible || cible.type !== 'panel') return;
  const l = lumiereDeCase3D(cible);
  sideLightCustom.style.display = l.mode === 'perso' ? 'block' : 'none';
  // ⚠️ HORS DE L'AFFICHAGE PROGRESSIF : les ombres sont un axe indépendant du mode (#422e). Une
  // Case en Jour doit pouvoir en avoir sans passer en Personnalisé.
  sideLightShadowsCheckbox.checked = l.ombresPortees;
  sideLightModeSelect.value = l.mode;
  sideLightColorInput.value = l.couleur;
  const pourcent = Math.round(l.intensite * 100);
  sideLightIntensityRange.value = String(pourcent);
  // L'unité se traduit, comme celle du curseur de mémoire de la Configuration.
  sideLightIntensityValue.textContent = `${pourcent} %`;
  // Il ne paraît que s'il a quelque chose à défaire : une Case sans champ EST déjà à l'état de base.
  sideLightResetBtn.style.display = cible.lumiere ? 'block' : 'none';
  dessinerDomeLumiere3D(l);
}

/**
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * LE DÔME (#414e) : DU DESSIN, ET RIEN QUE DU DESSIN
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 *
 * Toute la géométrie vient de `projeterSurDome3D` (lighting-3d.js), pure et testée. Ici on ne fait
 * que tracer, et c'est délibéré : ce qui se calcule doit être testable sous Node, ce qui se dessine
 * ne le sera jamais.
 *
 * ⚠️ LA SILHOUETTE EST UN DEMI-CERCLE POSÉ SUR UNE ELLIPSE, ET CES DEUX FORMES SONT DÉDUITES DE LA
 * PROJECTION, pas choisies. L'horizon, à élévation nulle, se projette en une ellipse de demi-axes 1
 * et sin(inclinaison) : c'est la base plate. Le reste de l'hémisphère tient dans le cercle unité :
 * c'est la coupole. Changer l'inclinaison de vue redessine donc les deux du même coup, sans qu'on
 * ait rien à réajuster à la main.
 *
 * ⚠️ LES COULEURS SE LISENT SUR `document.body`, PAS SUR `documentElement`. Les jetons de thème sont
 * redéfinis par `body.theme-light` et `body.theme-contraste` (cf. #409c) : les lire sur la racine
 * rendrait toujours la variante sombre, et le dôme resterait sombre en thème Clair.
 */
function jetonDeTheme3D(nom, repli){
  try {
    const v = getComputedStyle(document.body).getPropertyValue(nom).trim();
    return v || repli;
  } catch { return repli; }
}

export function dessinerDomeLumiere3D(lumiere){
  if (!sideLightDomeCanvas || !sideLightDomeCanvas.getContext) return;
  const ctx = sideLightDomeCanvas.getContext('2d');
  if (!ctx) return;
  const w = sideLightDomeCanvas.width, h = sideLightDomeCanvas.height;
  ctx.clearRect(0, 0, w, h);

  // La géométrie vient de `geometrieDome3D`, PARTAGÉE avec le test de clic : deux copies de la même
  // formule finiraient par diverger, et le point tomberait à côté du curseur.
  const { cx, cy, R, sinP } = geometrieDome3D(w, h);

  const p = projeterSurDome3D(lumiere.azimut, lumiere.elevation, S.lightDomeRotation || 0);
  const sx = cx + p.u * R, sy = cy - p.v * R;

  // ⚠️ CES DEUX JETONS ONT CHANGÉ AVEC LE FOND (#414l), ET C'EST LA MESURE QUI LES A CHOISIS. Le
  // dôme ne se dessine plus sur le papier 3D clair mais sur celui de sa section, `--paper`. Contre
  // ce fond, `--line-strong` tombait à 2,09 en thème Sombre, sous le seuil de 3 que WCAG 1.4.11
  // demande au contour d'un composant qu'on manipule ; `--ink-soft` tient 6,10 / 3,82 / 13,55 /
  // 11,37 dans les quatre palettes.
  //
  // Le remplissage passe de `--paper-dark` à `--creux` pour la même raison : sur son ancien fond
  // clair il valait 1,14 en thème Clair et 1,02 en contraste clair, c'est à dire un dôme sans
  // corps. Il reste DÉLIBÉRÉMENT discret, entre 1,07 et 1,19 selon le thème : c'est le CONTOUR qui
  // porte la forme, le remplissage ne sert qu'à voiler un soleil passé derrière la coupole.
  const trait = jetonDeTheme3D('--ink-soft', '#9A9AA2');
  const fond = jetonDeTheme3D('--creux', '#0E0F12');

  const dessinerSoleil = (alpha) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(sx, sy, 6, 0, Math.PI * 2);
    ctx.fillStyle = lumiere.couleur; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = trait; ctx.stroke();
    ctx.restore();
  };

  // Un soleil DERRIÈRE se dessine avant la coupole, qui le voile ensuite : il reste visible, et sa
  // position reste lisible. Le faire disparaître donnerait l'impression d'un réglage perdu.
  if (!p.devant) dessinerSoleil(0.85);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, Math.PI, Math.PI * 2);
  ctx.ellipse(cx, cy, R, R * sinP, 0, 0, Math.PI);
  ctx.closePath();
  ctx.globalAlpha = 0.55; ctx.fillStyle = fond; ctx.fill();
  ctx.globalAlpha = 1; ctx.lineWidth = 1.5; ctx.strokeStyle = trait; ctx.stroke();
  ctx.restore();

  // L'arrière de la base en pointillé : c'est ce qui donne le volume.
  ctx.save();
  ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.strokeStyle = trait; ctx.globalAlpha = 0.7;
  ctx.beginPath(); ctx.ellipse(cx, cy, R, R * sinP, 0, Math.PI, Math.PI * 2); ctx.stroke();
  ctx.restore();

  // ⚠️ LES REPÈRES DE LA BASE, ET C'EST UN RETOUR D'USAGE QUI LES A AMENÉS. Un dôme nu est
  // parfaitement symétrique : le tourner ne déplaçait VISIBLEMENT que le soleil, et quand celui-ci
  // est haut, presque rien ne bougeait. Le geste paraissait sans effet. Ces huit repères, posés à
  // des azimuts fixes du MONDE, glissent le long de la base quand la vue tourne : c'est eux qui
  // rendent la rotation lisible, pas le soleil.
  //
  // Celui de l'azimut zéro est plus long : sans un repère distinct des autres, huit traits
  // identiques disent qu'on tourne, mais pas de combien ni dans quel sens.
  // Les repères INTERMÉDIAIRES, aux azimuts à 45° des cardinaux : ils densifient la graduation sans
  // ajouter de texte à lire.
  ctx.save();
  ctx.lineWidth = 1.5; ctx.strokeStyle = trait;
  for (const a of [45, 135, 225, 315]) {
    const q = projeterSurDome3D(a, 0, S.lightDomeRotation || 0);
    const bx = cx + q.u * R, by = cy - q.v * R;
    ctx.globalAlpha = q.devant ? 0.8 : 0.25;
    // Le repère pointe vers l'EXTÉRIEUR : la direction du centre vers le point, en pixels d'écran,
    // ramenée à une longueur de 1. En repartant des coordonnées normalisées on obtiendrait une
    // direction juste dans le repère du dôme mais fausse à l'écran, l'ellipse étant aplatie.
    const dx = bx - cx, dy = by - cy;
    const n = Math.hypot(dx, dy) || 1;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + (dx / n) * 4, by + (dy / n) * 4);
    ctx.stroke();
  }
  ctx.restore();

  // ⚠️ LES POINTS CARDINAUX, ET LEUR LETTRE SE TRADUIT. « O » en français, « W » en anglais : une
  // lettre écrite en dur laisserait un O au milieu d'une interface anglaise, et personne ne le
  // signalerait avant longtemps. Les azimuts, eux, sont dérivés de la caméra par défaut d'une Case
  // (cf. AZIMUTS_CARDINAUX) : ce qui s'éloigne est au nord, ce qui vient vers nous est au sud.
  //
  // ⚠️ LES LETTRES PORTENT L'ENCRE PRINCIPALE, PAS `--ink-soft`, ET C'EST UN CHOIX DE RÔLE (#414k).
  // Demandées « plus foncées », elles ont changé de JETON et non de valeur : `--ink-soft` est la
  // couleur des légendes, `--ink` celle du texte qu'on lit. Prendre littéralement « plus foncé »
  // aurait dégradé le thème Sombre, où assombrir c'est se rapprocher du fond. Mesuré sur le papier
  // du panneau : 5,69 → 13,59 en Sombre, 3,34 → 10,55 en Clair.
  //
  // Le NORD a sa propre couleur, par jeton de thème : un seul rouge ne tient pas sur les deux
  // papiers (cf. le commentaire de `--nord-boussole` dans style.css).
  const LETTRES = { N: tr('N', 'N'), E: tr('E', 'E'), S: tr('S', 'S'), O: tr('W', 'O') };
  const encre = jetonDeTheme3D('--ink', '#EDEDEF');
  const encreNord = jetonDeTheme3D('--nord-boussole', '#E85B45');
  ctx.save();
  ctx.font = '600 10px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  AZIMUTS_CARDINAUX.forEach(({ cle, azimut }) => {
    const q = projeterSurDome3D(azimut, 0, S.lightDomeRotation || 0);
    const bx = cx + q.u * R, by = cy - q.v * R;
    const dx = bx - cx, dy = by - cy;
    const n = Math.hypot(dx, dy) || 1;
    // Un point cardinal derrière le dôme reste lisible, juste estompé : le faire disparaître ferait
    // croire qu'il n'y en a que deux ou trois.
    ctx.globalAlpha = q.devant ? 1 : 0.4;
    ctx.fillStyle = cle === 'N' ? encreNord : encre;
    ctx.fillText(LETTRES[cle], bx + (dx / n) * 8, by + (dy / n) * 8);
  });
  ctx.restore();

  if (p.devant) dessinerSoleil(1);
}

/**
 * Les interrupteurs G et I d'une Bulle (#423) : enfoncés selon ses champs, toujours actifs, et
 * marqués « simulé » quand la police n'a pas la variante et que le navigateur la fabrique.
 * L'infobulle dit lequel des deux cas s'applique.
 */
export function synchroniserStyleDuTexteDeBulle(sel){
  const v = variantesDeLaPolice(sel && sel.bulleFont);
  const reglages = [
    ['sideBubbleBoldBtn', 'gras', 'bulleGras', tr('Bold', 'Gras'),
      tr('Simulated bold: this font has no real bold', "Gras simulé : cette police n'a pas de vrai gras")],
    ['sideBubbleItalicBtn', 'italique', 'bulleItalique', tr('Italic', 'Italique'),
      tr('Simulated italic: this font has no real italic', "Italique simulé : cette police n'a pas de vrai italique")],
  ];
  for (const [id, cle, champ, nom, simule] of reglages) {
    const b = document.getElementById(id);
    if (!b) continue;
    const etat = v[cle];
    b.setAttribute('aria-pressed', String(!!(sel && sel[champ])));
    b.classList.toggle('simule', etat === 'simule');
    b.title = etat === 'simule' ? simule : nom;
  }
}

/**
 * Le groupe « Mes polices » de la liste des polices d'une Bulle (#423) : les polices importées,
 * chacune affichée dans sa propre police, sous les intégrées. Masqué quand il n'y en a pas.
 */
export function remplirMesPolicesDuSelecteur(){
  const groupe = document.getElementById('sideBubbleFontMesPolices');
  if (!groupe) return;
  const importees = policesImportees();
  groupe.label = tr('My fonts', 'Mes polices');
  groupe.hidden = !importees.length;
  groupe.replaceChildren(...importees.map(f => {
    const opt = document.createElement('option');
    opt.value = f.nom;
    opt.textContent = f.nom;
    opt.style.fontFamily = `"${f.nom}", sans-serif`;
    return opt;
  }));
}

/**
 * Pose la texture `valeur` sur une Bulle (le carré de sa fiche, demandé : choisie dans le store).
 * Validée par le registre (une clé inconnue lève ICI, au choix, plutôt qu'au dessin).
 * ⚠️ CHANGER DE MATIÈRE REND LA MAIN À LA MATIÈRE : les couleurs choisies sont effacées, donc les
 * défauts de la nouvelle texture reprennent (on choisit une lave pour la VOIR). Le `snapshot` la rend
 * annulable.
 */
export function appliquerTextureDeBulle(bulle, valeur){
  if (!bulle || bulle.type !== 'bulle') return;
  if (_snapshot) _snapshot();
  bulle.bulleTexture = textureDeLaBulle({ bulleTexture: valeur });
  for (const champ of CHAMPS_RENDUS_PAR_LA_TEXTURE) delete bulle[champ];
  updateSidePanel();
  drawCurrentPage();
}

