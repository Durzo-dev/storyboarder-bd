/**
 * @file i18n.js
 * Localization strings (data) + i18n application functions for Storyboarder (EN / FR).
 *
 * Data     : I18N_TEXT, I18N_TRAILING, I18N_LEADING, I18N_MODALS, I18N_PREV_LABEL
 * Functions: applyI18n, applyI18nModalSectionTitles, applyI18nHelpManual,
 *            refreshDynamicI18nTexts, stackRankLabel, noDescriptionLabel
 *
 * Callbacks injected via setI18nCallbacks() to break circular dependencies:
 *   _updateSidePanel, _renderTree
 */
import { S, hasCurrentVolume } from './state.js';
import { HELP_MANUAL_EN, HELP_MANUAL_FR } from './help-content.js';
import { updateLastSavedIndicator } from './io.js';
// Les deux langues du libellé de taille d'une Lumière vivent avec la Lumière, source unique
// partagée avec `openObjectModal` (#421c).
import { LIBELLE_TAILLE_LUMIERE } from './light-source-3d.js';

// ── Callbacks injected by app.js ─────────────────────────────────────────────
let _updateSidePanel = null;
let _renderTree = null;

export function setI18nCallbacks(onUpdateSidePanel, onRenderTree) {
  _updateSidePanel = onUpdateSidePanel;
  _renderTree = onRenderTree;
}

// ---------- INTERNATIONALIZATION (i18n) ----------
// CSS-selector-based approach rather than data-i18n attributes inserted into the HTML (too
// risky on a file this size), on user request ("Translate everything, including the User
// manual"). Each entry targets an already stably identifiable element (an id, or a position
// relative to an existing id) and carries the English text ("en") and French text ("fr",
// which reproduces the app's original text). applyI18n(lang) is called on load and on every
// language change; it also updates the dynamic text still on screen (cf.
// refreshDynamicI18nTexts).

// Plain text: replaces the targeted element's .textContent.
export const I18N_TEXT = [
  // Header
  ['#undoBtn', null, null, 'title', 'Undo (Ctrl+Z)', "Annuler (Ctrl+Z)"],
  ['#headerSaveBtn', null, null, 'title', 'Save project (Ctrl+S)', "Sauvegarder le projet (Ctrl+S)"],
  ['#settingsBtn', null, null, 'title', 'Settings (Ctrl+,)', 'Configuration (Ctrl+,)'],
  ['#lecteurFermerBtn', null, null, 'title', 'Close the reader (Esc)', 'Fermer le lecteur (Échap)'],
  // #454a : l'Éditeur de bâtiment (src/batiment-editeur-ui.js).
  ['#openBatimentEditorBtn', null, null, 'title', 'Building editor (H)', 'Éditeur de bâtiment (H)'],
  ['#batimentEditeurFermerX', null, null, 'title', 'Close the editor (Esc)', "Fermer l'éditeur (Échap)"],
  // #462a : l'Éditeur de terrain.
  ['#openTerrainEditorBtn', null, null, 'title', 'Terrain editor', 'Éditeur de terrain'],
  ['#terrainEditeurFermerX', null, null, 'title', 'Close the editor (Esc)', "Fermer l'éditeur (Échap)"],
  ['#terrainEditeurTitre', 'Terrain editor', 'Éditeur de terrain'],
  ['#terrainSectionAide', 'Controls', 'Commandes'],
  ['#terrainSectionScene', 'Scene', 'Scène'],
  ['#terrainApercuTitre', '3D preview', 'Aperçu 3D'],
  ['#terrainApercuPlein', null, null, 'title', 'Full-screen preview', 'Aperçu en plein écran'],
  ['#terrainRecadrerBtn', 'Reframe', 'Recadrer'],
  ['#terrainQuitterBtn', 'Quit', 'Quitter'],
  ['#terrainValiderBtn', 'Validate', 'Valider'],
  ['#terrainOutilSelection', null, null, 'title', 'Selection (V)', 'Sélection (V)'],
  ['#terrainOutilZone', null, null, 'title', 'Terrain zone (Z)', 'Zone de terrain (Z)'],
  ['#terrainOutilTrace', null, null, 'title', 'Paths (T)', 'Tracés (T)'],
  ['#terrainOutilRelief', null, null, 'title', 'Relief (R)', 'Relief (R)'],
  ['#terrainSectionRelief', 'Relief', 'Relief'],
  ['#terrainReliefTailleLabel', 'Size', 'Taille'],
  ['#terrainReliefForceLabel', 'Strength', 'Force'],
  ['#terrainReliefRetirerBtn', 'Remove all the relief', 'Retirer tout le relief'],
  ['#terrainSectionTrace', 'Path to draw', 'Tracé à poser'],
  ['#terrainSectionChoisi', 'Selection', 'Sélection'],
  ['#terrainSectionZone', 'Zone to draw', 'Zone à poser'],
  ['#terrainZoneTailleLabel', 'Brush size', 'Taille du pinceau'],
  ['#terrainSupprimerBtn', 'Delete', 'Supprimer'],
  ['#batimentEditeurTitre', 'Building editor', 'Éditeur de bâtiment'],
  ['#batimentSectionNom', 'Building', 'Bâtiment'],
  ['#batimentSectionNiveaux', 'Levels', 'Niveaux'],
  ['#batimentOutilMur', null, null, 'title', 'Draw walls (M)', 'Tracer des murs (M)'],
  ['#batimentOutilSelection', null, null, 'title', 'Selection (V)', 'Sélection (V)'],
  ['#batimentSelectionTitre', 'Selection', 'Sélection'],
  ['#batimentSectionPieces', 'Rooms', 'Pièces'],
  ['#batimentSectionAide', 'Controls', 'Commandes'],
  ['#batimentOutilOuverture', null, null, 'title', 'Doors and windows (O)', 'Portes et fenêtres (O)'],
  ['#batimentOutilEscalier', null, null, 'title', 'Stairs (S)', 'Escaliers (S)'],
  ['#batimentSectionEscalier', 'Staircase to place', 'Escalier à poser'],
  ['#batimentEscalierTourner', 'Turn by 90° (R)', 'Tourner de 90° (R)'],
  ['#batimentEscalierSupprimer', 'Delete the staircase', "Supprimer l'escalier"],
  ['#batimentSectionOuverture', 'Opening to place', 'Ouverture à poser'],
  ['#batimentOuvertureSupprimer', 'Delete the opening', "Supprimer l'ouverture"],
  ['#batimentAjouterElement', 'Add an element', 'Ajouter un élément'],
  ['#batimentPieceSupprimer', 'Delete the room', 'Supprimer la pièce'],
  ['#batimentCourSupprimer', 'Delete the courtyard', 'Supprimer la cour'],
  ['#tracéThicknessLabel', 'Thickness (cm)', 'Épaisseur (cm)'],
  ['#camRotYLabel > span', 'Horizontal', 'Horizontale'],
  ['#sideCommandesTitle', 'Controls', 'Commandes'],
  ['#personaPreview3D', null, null, 'title', 'Wheel: zoom', 'Molette : zoomer'],
  ['#objectPreview3D', null, null, 'title', 'Wheel: zoom', 'Molette : zoomer'],
  ['#camRotXLabel > span', 'Vertical', 'Verticale'],
  ['#messagesMasquesLabel', 'Confirmation messages', 'Messages de confirmation'],
  ['#reafficherMessagesBtn', 'Show hidden messages again', 'Réafficher les messages masqués'],
  ['#realPlaceMonumentsIntro', 'These buildings are known monuments: a 3D model can take their place, laid on their footprint and at their height.', 'Ces bâtiments sont des monuments connus : un modèle 3D peut prendre leur place, posé sur leur emprise et à leur hauteur.'],
  ['#realPlaceMonumentsDone', 'Finish', 'Terminer'],
  ['#objectMonumentLabel', 'Monument', 'Monument'],
  ['#objectMonumentChange', 'Change the model', 'Changer de modèle'],
  ['#objectMonumentRestore', 'Restore the building', 'Rétablir le bâtiment'],
  ['#mcpIntro', 'Connect your own AI to Storyboarder: it can read your scenes, create some from a real place and look at them.', 'Branchez votre propre IA sur Storyboarder : elle pourra lire vos scènes, en créer depuis un lieu réel et les regarder.'],
  ['#mcpDisconnect', 'Disconnect', 'Déconnecter'],
  ['#mcpInstallLmStudio', 'LM Studio', 'LM Studio'],
  ['#mcpLmStudioText', 'Free AI models, on your computer.', 'Des IA gratuites, sur votre ordinateur.'],
  ['#mcpInstallClaude', 'Claude Desktop', 'Claude Desktop'],
  ['#mcpClaudeText', 'The Claude desktop application.', 'L\'application de bureau de Claude.'],
  ['#mcpInstallAntigravity', 'Antigravity', 'Antigravity'],
  ['#mcpAntigravityText', 'Google\'s agent (application, terminal, editor).', 'L\'agent de Google (application, terminal, éditeur).'],
  ['#mcpInstallGemini', 'Gemini CLI', 'Gemini CLI'],
  ['#mcpGeminiText', 'Gemini in a terminal (API key or company account).', 'Gemini dans un terminal (clé d\'API ou compte d\'entreprise).'],
  ['#personaRedresserBtn', 'Set upright', 'Remettre droit'],
  ['#objectRedresserBtn', 'Set upright', 'Remettre droit'],
  ['#roomRedresserBtn', 'Set upright', 'Remettre droit'],
  ['#batimentSectionRevetements', 'Furnishing', 'Aménagement'],
  ['#batimentApercuTitre', '3D preview', 'Aperçu 3D'],
  ['#batimentApercuReduire', null, null, 'title', 'Minimise the preview', "Réduire l'aperçu"],
  ['#batimentApercuCoupe', null, null, 'title', 'Cut at the current level', 'Couper au niveau courant'],
  ['#batimentApercuSuivi', null, null, 'title', 'Automatic framing', 'Cadrage automatique'],
  ['#batimentApercuDevant', null, null, 'title', 'Hide front walls', 'Masquer les murs de devant'],
  ['#batimentApercuPlein', null, null, 'title', 'Full-screen preview', 'Aperçu en plein écran'],
  ['#batimentApercuIcone', null, null, 'title', 'Show the 3D preview', "Afficher l'aperçu 3D"],
  ['#batimentEnregistrerBtn', 'Save to the library', 'Enregistrer dans la bibliothèque'],
  ['#batimentPlacerBtn', 'Place in the scene', 'Placer dans la scène'],
  ['#batimentRecadrerBtn', 'Reframe', 'Recadrer'],
  ['#batimentQuitterBtn', 'Quit', 'Quitter'],
  ['#lecteurBordGauche', null, null, 'title', 'Previous or next page, depending on the reading direction', 'Page précédente ou suivante, selon le sens de lecture'],
  ['#lecteurBordDroite', null, null, 'title', 'Next or previous page, depending on the reading direction', 'Page suivante ou précédente, selon le sens de lecture'],
  // Le libellé du bouton de mise à jour, aussi posé par src/update-button.js (mêmes mots, cf.
  // update-texts.js) : masqué, il garde sa place dans le bandeau, à la largeur de ce libellé.
  ['#majBtn', 'Update', 'Mise à jour'],
  ['#openPoseEditorBtn', null, null, 'title', 'Model editor (E)', 'Éditeur de modèle (E)'],
  ['#helpSearchClear', null, null, 'title', 'Clear the search', 'Effacer la recherche'],
  ['#policesVueGrille', null, null, 'title', 'Thumbnail grid', 'Grille de vignettes'],
  ['#policesVueListe', null, null, 'title', 'List', 'Liste'],
  ['#policesEnLigneTexte', null, null, 'placeholder', 'Search for a font', 'Rechercher une police'],
  ['#policesEnLigneCompletes', null, null, 'title', 'Only fonts with a real bold and a real italic', 'Seulement les polices qui ont un vrai gras et un vrai italique'],
  ['#policesFermer', null, null, 'title', 'Close (Esc)', 'Fermer (Échap)'],
  ['#helpSearchInput', null, null, 'placeholder', 'Search the manual', 'Rechercher dans le manuel'],
  ['#terrainSceneRecherche', null, null, 'placeholder', 'Search a scene…', 'Chercher une scène…'],
  ['#terrainContenuRecherche', null, null, 'placeholder', 'Search…', 'Chercher…'],
  ['#policesPhrase', null, null, 'placeholder', 'Sample sentence', "Phrase d'exemple"],
  // #453 : la modale « Formats du projet » (src/formats-ui.js).
  ['#formatsTitre', 'Project formats', 'Formats du projet'],
  ['#formatsAide', 'Shared by every volume of the project. A format can be renamed but its dimensions are fixed, and it cannot be deleted while a volume uses it.', "Partagés par tous les tomes du projet. Un format se renomme mais ses dimensions sont figées, et il ne se supprime pas tant qu'un tome l'utilise."],
  ['#formatsNouveauTitre', 'New format', 'Nouveau format'],
  ['#formatsFermer', 'Close', 'Fermer'],
  ['#formatsCreer', 'Create the format', 'Créer le format'],
  ['#formatsNom', null, null, 'placeholder', 'Format name', 'Nom du format'],
  ['#formatsLargeur', null, null, 'placeholder', 'Width', 'Largeur'],
  ['#formatsHauteur', null, null, 'placeholder', 'Height', 'Hauteur'],
  ['#personaEditorStoreBtn', null, null, 'title', 'Choose the model to pose among your models', 'Choisir le modèle à poser parmi vos modèles'],
  // Fix 63 : ce bouton porte une ICÔNE : son libellé traduit va sur `title`, pas sur le texte.
  // Écrire dans textContent remplaçait l'icône par la phrase, qui débordait du bouton de 30px.
  //
  // ⚠️ Il vit ici et non dans I18N_MODALS avec les autres boutons de la modale Personnage : cette
  // table-là ne déstructure que trois éléments et ignore la forme à attribut. L'y laisser rendait
  // l'entrée silencieusement inopérante, l'icône était bien préservée, mais l'infobulle restait
  // figée en français. Constaté par un test, pas à l'œil.
  ['#personaEditorOpenBtn', null, null, 'title', 'Model editor', 'Éditeur de modèle'],
  // MÊME FORME, MÊME TABLE, et c'est tout l'enjeu : cette entrée vivait dans I18N_TRAILING, qui ne
  // déstructure que trois éléments ET n'a aucune garde contre `en === null`. `setTrailingText`
  // écrivait donc ' ' + null : le crayon de la fiche d'un Modèle importé affichait « null » à côté
  // de son icône. Signalé à l'usage. Le commentaire ci-dessus redoutait déjà le symétrique.
  ['#objectEditorOpenBtn', null, null, 'title', 'Model editor', 'Éditeur de modèle'],
  ['#helpBtn', null, null, 'title', 'User manual (F1)', "Manuel d'utilisation (F1)"],
  // Sidebar
  ['#addVolumeBtn', 'New volume', 'Nouveau tome'],
  ['#addSceneBtn', 'New scene', 'Nouvelle scène'],
  // A new Scene, manual or from a real place (src/real-place-ui.js)
  ['#realPlaceTitle', 'New scene', 'Nouvelle scène'],
  ['#realPlaceManual', 'Manual creation', 'Création manuelle'],
  ['#realPlaceManualText', 'An empty scene, to compose yourself.', 'Une scène vide, à composer soi-même.'],
  ['#realPlaceExisting', 'From an existing place', 'Depuis un lieu existant'],
  ['#realPlaceExistingText', 'The buildings, streets and relief of a real place.', 'Les bâtiments, les rues et le relief d\'un lieu réel.'],
  ['#realPlaceQuery', null, null, 'placeholder', 'A town, a street, an address…', 'Une ville, une rue, une adresse…'],
  ['#realPlaceClearBtn', null, null, 'title', 'Clear', 'Effacer'],
  ['#realPlaceClearBtn', null, null, 'aria-label', 'Clear', 'Effacer'],
  ['#realPlaceSizeLabel', 'Zone size', 'Taille de la zone'],
  ['#realPlaceDetailLevelLabel', 'Detail', 'Détail'],
  ['#realPlaceDetailLevel option[value="simple"]', 'Simple', 'Simple'],
  ['#realPlaceDetailLevel option[value="detailed"]', 'Detailed', 'Détaillé'],
  ['#realPlaceDetailLevel option[value="realistic"]', 'Realistic', 'Réaliste'],
  ['#realPlaceHint', 'Click on the map to place the zone.', 'Cliquez sur la carte pour placer la zone.'],
  ['#realPlaceCancel', 'Cancel', 'Annuler'],
  ['#realPlaceImport', 'Create the scene', 'Créer la scène'],
  ['#realPlaceMapCredit', '© OpenStreetMap contributors', '© les contributeurs d\'OpenStreetMap'],
  ['#realPlaceClose', null, null, 'title', 'Close (Esc)', 'Fermer (Échap)'],
  // Planche menu
  ['#pageMenuHeader .menu-close-btn', null, null, 'title', 'Close', 'Fermer'],
  ['#sidePageBgSection > h2', 'Background', 'Arrière-plan'],
  ['label[for="sidePageBgColorInput"]', 'Page color', 'Couleur de la Planche'],
  ['#sidePagePanelsSection > h2', 'Panels', 'Cases'],
  // Planche importée : le cadrage de l'ensemble (cf. planche-importee.js).
  ['#sidePageCadrageTitle', 'Framing', 'Cadrage'],
  ['#sidePageEditionTitle', 'Detected panels', 'Cases détectées'],
  ['#sidePageEditionBtn', 'Edit the panels', 'Modifier les cases'],
  ['#sidePageCadrageHint', 'Hold the right button on the page to move the image.', 'Maintenez le clic droit sur la Planche pour déplacer l\'image.'],
  ['#sidePageResetBtn', 'Recentre', 'Recentrer'],
  // Case menu
  ['#panelMenuHeader .menu-close-btn', null, null, 'title', 'Close', 'Fermer'],
  ['#sideDimsTitle', 'Dimensions', 'Dimensions'],
  ['#sideStackSection > h2', 'Stacking order', "Niveau d'avancement"],
  ['#sideBorderSection > h2', 'Border', 'Bordure'],
  ['label[for="sideBorderWidthSelect"]', 'Border thickness', "Épaisseur de la bordure"],
  ['#sideBorderWidthSelect option[value="1"]', 'Thin (1px)', 'Fine (1px)'],
  ['#sideBorderWidthSelect option[value="2.25"]', 'Medium (2.25px)', 'Moyenne (2.25px)'],
  ['#sideBorderWidthSelect option[value="3.5"]', 'Thick (3.5px)', 'Épaisse (3.5px)'],
  ['label[for="sideBorderColorInput"]', 'Border color', 'Couleur de la bordure'],
  ['#sidePersonasTitle', 'Elements', 'Éléments'],
  ['#sideImageTitle', 'Image', 'Image'],
  // ⚠️ CE LIBELLÉ PORTE L'EXPLICATION QUE LE MENU CONTEXTUEL NE DONNE PAS. Là-bas, « Ajouter »,
  // « Charger une scène » et « Importer un modèle » sont RETIRÉS quand la Case porte une image :
  // rien n'y dit pourquoi. C'est ici que l'exclusivité se lit (cf. docs/en/panel-images.md).
  ['#sideImageMoveBtn', 'Move the image', 'Déplacer l\'image'],
  ['#sideImageResetBtn', 'Recentre', 'Recentrer'],
  ['#sideCadrageTitle', 'Framing', 'Cadrage'],
  ['#sideImageChangeBtn', 'Change the image', 'Changer l\'image'],
  ['#sideImageDetachBtn', 'Remove the image', 'Retirer l\'image'],
  // Bulle menu
  ['#bubbleMenuHeader .menu-close-btn', null, null, 'title', 'Close', 'Fermer'],
  ['#sideBubbleAppearanceTitle', 'Bubble appearance', 'Apparence de la bulle'],
  ['label[for="sideBubbleShapeSelect"]', 'Bubble shape', 'Forme de la bulle'],
  ['#sideBubbleShapeSelect option[value="ovale"]', 'Oval', 'Ovale'],
  ['#sideBubbleShapeSelect option[value="facette"]', 'Straight-sided oval', 'Ovale à côtés droits'],
  ['#sideBubbleShapeSelect option[value="rect"]', 'Rounded rectangle', 'Rectangle arrondi'],
  // ⚠️ LE RÉCITATIF. Clé `rectnet`, et non `rect` qui désigne l'arrondi — voir le registre des
  // formes. Les deux libellés sont qualifiés pour qu'aucun ne contredise sa clé.
  ['#sideBubbleShapeSelect option[value="rectnet"]', 'Sharp rectangle', 'Rectangle net'],
  // #425e — les formes du registre. Les libellés traduisent ce qu'on VOIT ; la valeur persistée,
  // elle, ne change pas de langue.
  ['#sideBubbleShapeSelect option[value="octogone"]', 'Octagon', 'Octogone'],
  ['#sideBubbleShapeSelect option[value="etoile"]', 'Star', 'Étoile'],
  // #425f — les deux formes qui naissent SANS queue. Le libellé ne le dit pas, et c'est voulu : la
  // case « Afficher la pointe » se décoche toute seule à la création, ce qui se voit à l'écran.
  ['#sideBubbleShapeSelect option[value="ecu"]', 'Shield', 'Écu'],
  // #425g — les deux contours GÉNÉRÉS. La tache est volontairement offerte alors que sa texture
  // n'existe pas encore : sa silhouette est juste, son remplissage ne l'est pas.
  ['#sideBubbleShapeSelect option[value="tache"]', 'Blot', 'Tache'],
  // #425h — l'axe QUEUE. Indépendant de la forme : les quatre tracés sont offerts quelle que soit
  // la silhouette choisie, et un test croise les neuf formes avec les quatre queues.
  ['label[for="sideBubbleTailShapeSelect"]', 'Bubble tail', 'Pointe de la bulle'],
  ['#sideBubbleTailShapeSelect option[value="triangle"]', 'Triangle', 'Triangle'],
  ['#sideBubbleTailShapeSelect option[value="eclair"]', 'Lightning', 'Éclair'],
  ['#sideBubbleTailShapeSelect option[value="cheveu"]', 'Curved', 'Courbe'],
  ['#sideBubbleTailShapeSelect option[value="ronds"]', 'Circles', 'Ronds'],
  // « Aucune » est une valeur de l'axe, pas une absence de réglage — elle a remplacé la case à
  // cocher « Afficher la pointe », qui disait la même chose une seconde fois.
  ['#sideBubbleTailShapeSelect option[value="aucune"]', 'None', 'Aucune'],
  // #425m — l'axe TEXTURE. Indépendant de la forme : une couronne d'épines peut être marbrée, et
  // la tache d'encre rester en aplat.
  ['#sideBubbleTextureLabel', 'Fill texture', 'Texture du fond'],
  // #425p — l'axe PARTICULE, semé AUTOUR du bord. Distinct du motif de trait : un motif est une
  // propriété d'une ligne, une particule une nuée en deux dimensions.
  ['#sideBubbleStackSection > h2', 'Stacking order', "Niveau d'avancement"],
  // #425j — la bibliothèque de styles de Bulle.
  ['#sideBubbleStyleSection > h2', 'Style', 'Style'],
  ['label[for="sideBubbleStyleSelect"]', 'Saved styles', 'Styles enregistrés'],
  ['#sideBubbleStyleSaveBtn', 'Save', 'Enregistrer'],
  ['#bubbleStyleTitle', 'Save the style', 'Enregistrer le style'],
  ['#bubbleStyleCancel', 'Cancel', 'Annuler'],
  ['#bubbleStyleConfirm', 'Save', 'Enregistrer'],
  ['#sideBubbleStyleRenameBtn', 'Rename', 'Renommer'],
  ['#sideBubbleStyleDeleteBtn', 'Delete', 'Supprimer'],
  ['#bubbleStyleRenameTitle', 'Rename the style', 'Renommer le style'],
  ['#bubbleStyleRenameCancel', 'Cancel', 'Annuler'],
  ['#bubbleStyleRenameConfirm', 'Rename', 'Renommer'],
  // #425c — motif et régularité du trait. Les libellés traduisent ce qu'on VOIT, pas la valeur
  // persistée : `pointille` reste `pointille` dans le fichier quelle que soit la langue affichée.
  ['label[for="sideBubbleBorderDashSelect"]', 'Stroke pattern', 'Motif du trait'],
  ['#sideBubbleBorderDashSelect option[value="plein"]', 'Solid', 'Plein'],
  ['#sideBubbleBorderDashSelect option[value="pointille"]', 'Dotted', 'Pointillé'],
  ['#sideBubbleBorderDashSelect option[value="tirets"]', 'Dashed', 'Tirets'],
  ['#sideBubbleBorderDashSelect option[value="epine"]', 'Thorns', 'Épines'],
  ['label[for="sideBubbleBorderRegularitySelect"]', 'Stroke regularity', 'Régularité du trait'],
  ['#sideBubbleBorderRegularitySelect option[value="net"]', 'Clean', 'Net'],
  ['#sideBubbleBorderRegularitySelect option[value="tremble"]', 'Wobbly', 'Tremblé'],
  // Caméra menu
  ['#sideCameraCloseBtn', null, null, 'title', 'Exit Camera mode (C)', 'Quitter le mode Caméra (C)'],
  ['#sideCameraGizmoSection > h2', '3D gizmo', 'Repère 3D'],
  ['#sceneTopDownBtn', 'Top-down view', 'Vue de dessus'],
  ['#sideCameraRepere', null, null, 'title', 'Drag to orient the camera; click Y or X to turn around it only', 'Glisser pour orienter la caméra ; cliquer Y ou X pour ne tourner que sur lui'],
  // ⚠️ ICI, ET PAS AILLEURS. Une entrée à ATTRIBUT n'est lue que par I18N_TEXT ; les autres tables
  // déstructurent `[sel, en, fr]` et l'ignoreraient en silence. C'est exactement le défaut #371, et
  // c'est son test qui m'a repris quand j'avais rangé celle-ci à côté des libellés de la section.
  ['#sideLightDomeCanvas', null, null, 'title',
    'Click and drag: move the sun. Right-drag: rotate the view',
    'Cliquer-glisser : déplacer le soleil. Clic droit glissé : tourner la vue'],
  // Description / Bulle text
  ['#sideDescTitle', 'Description', 'Description'],
  ['label[for="sideBubbleFontSelect"]', 'Font', "Police d'écriture"],
  // #426e — le bouton qui défait une fusion. « Séparer », et non « Annuler » : Ctrl+Z annule le
  // dernier geste, celui-ci défait une fusion quel que soit l'âge de celle-ci.
  ['#sideBubbleSeparerBtn', 'Split the bubbles', 'Séparer les bulles'],
  // ⚠️ « COULEUR DU TEXTE » N'ÉTAIT PAS TRADUITE, et ce manque est antérieur à #432 — trouvé en
  // cherchant où poser sa voisine. Le champ restait en français en mode anglais, sans que rien ne
  // le signale : cette table n'est vérifiée par aucun inventaire de l'interface.
  ['label[for="sideBubbleTextColorInput"]', 'Text colour', 'Couleur du texte'],
  // #432 — le CERNE des lettres, distinct de leur couleur. Sur une matière chargée — glace
  // craquelée, coulée de lave — un lettrage sans cerne se perd par endroits, et aucune couleur
  // unique ne le sauve : c'est le contraste LOCAL qui manque, pas le contraste moyen.
  ['label[for="sideBubbleTextOutlineColorInput"]', 'Outline colour', 'Couleur de contour'],
  ['#descEmptyHint', 'Select a panel to view or edit its description.', 'Sélectionnez une case pour voir ou modifier sa description.'],
  ['#sideDescInput', null, null, 'placeholder', 'Describe what happens in this panel...', "Décrivez ce qui se passe dans cette case..."],
  // LES HUIT AUTRES ESPACES RÉSERVÉS, rapatriés ici depuis I18N_TRAILING (#371). Ils y étaient
  // MORTS : cette table ne déstructure que trois éléments, donc l'attribut n'était jamais posé et
  // ces champs restaient en français en mode anglais. Rien ne le signalait, `setTrailingText`
  // ajoutant un nœud de texte à un <input>, qui n'affiche pas ses enfants. Trouvé par le test
  // écrit pour le crayon, pas à l'œil.
  ['#personaEditorPoseName', null, null, 'placeholder', 'Pose name', "Nom de la pose"],
  ['#personaNameInput', null, null, 'placeholder', 'E.g. character name', "Ex. nom du personnage"],
  ['#objectNameInput', null, null, 'placeholder', 'E.g. object name', "Ex. nom de l'objet"],
  ['#roomNameInput', null, null, 'placeholder', 'E.g. Living room', "Ex. Salon"],
  ['#buildingNameInput', null, null, 'placeholder', 'E.g. House', "Ex. Maison"],
  ['#tracéNameInput', null, null, 'placeholder', 'E.g. Main road', "Ex. Route principale"],
  ['#terrainNameInput', null, null, 'placeholder', 'E.g. Meadow', "Ex. Prairie"],
  ['#terrainLabelInput', null, null, 'placeholder', 'Optional', "Optionnel"],
  // Help menu
  ['#helpMenuHeader .menu-close-btn', null, null, 'title', 'Close', 'Fermer'],
  // ⚠️ CES DEUX-LÀ N'ÉTAIENT TRADUITS NULLE PART (#413). Leur `title` restait en français sous une
  // interface anglaise, et l'oubli passait inaperçu tant qu'il valait « Fermer » : le mot est court
  // et se devine. En y ajoutant la mention du raccourci, il devenait une phrase entière dans la
  // mauvaise langue.
  // #440 : TOUTES les croix de coin, celles d'index.html comme celles que modal-chrome.js ajoute.
  ['.modal-close-btn', null, null, 'title', 'Close (Esc)', 'Fermer (Échap)'],
  // Titres simples sans contenu imbriqué dynamique
  ['#bubbleMenuHeader .menu-title', 'Speech bubble', 'Bulle'],
  ['#sideCameraSection > .menu-header .menu-title', 'Camera', 'Caméra'],
];

// Texte composé d'une icône + libellé (ex. boutons de menu contextuel "<span class='ctx-icon'>➕</span>
// Ajouter") : on ne touche qu'au texte qui suit l'icône, jamais à l'icône elle-même.
export const I18N_TRAILING = [
  // La fermeture des deux libellés à pourcentage — cf. I18N_LEADING. Identique dans les deux
  // langues, mais il faut la poser : sans elle, le nœud de texte final garderait « %) » collé au
  // chiffre par le rendu initial, ce qui marche par accident et casserait au premier remaniement.
  ['label[for="sideBubbleFontSizeInput"]', '%)', '%)'],
  ['label[for="sideBubbleTextOutlineWidthInput"]', '%)', '%)'],
  // ── Menus contextuels : le libellé SUIT une icône (<span class="ctx-icon">). C'est pourquoi ces
  //    entrées vivent ici et non dans I18N_TEXT : `textContent` effacerait l'icône avec le texte.
  //    Ajoutées après constat que 49 boutons sur 123 restaient en français en mode anglais.
  ['#ctxCreerBatiment', 'Create a building', 'Créer un bâtiment'],
  ['#ctxModifierTerrain', 'Edit the terrain', 'Modifier le terrain'],
  ['#ctxModifierTerrainElement', 'Edit', 'Modifier'],
  ['#sideBatimentMasquerBtn', 'Choose what is hidden', 'Choisir ce qui est masqué'],
  ['#sideBatimentReafficherBtn', 'Show everything again', 'Tout réafficher'],
  ['#sideBatimentTitle', 'Building display', 'Affichage du bâtiment'],
  ['#sideBatimentCoupeLabel', 'Show up to', 'Montrer jusqu\'à'],
  ['#ctxModifierBatiment', 'Edit', 'Modifier'],
  ['#ctxGroupTurnLeft', 'Turn left (15°)', 'Tourner à gauche (15°)'],
  ['#ctxGroupTurnRight', 'Turn right (15°)', 'Tourner à droite (15°)'],
  ['#ctxGroupDissolve', 'Ungroup', 'Dissocier'],
  ['#ctxGroupDelete', 'Delete the terrace', 'Supprimer la terrasse'],
  ['#ctxImportModel', 'Import a model', 'Importer un modèle'],
  ['#ctxInsertImage', 'Insert an image', 'Insérer une image'],
  ['#ctxMoveImage', 'Move the image', 'Déplacer l\'image'],
  ['#ctxMesure', 'Measure', 'Mesure'],
  ['#ctxSkeletonMap', 'Skeleton mapping…', 'Correspondance du squelette…'],
  ['#ctxBiblioEditerBatiment', 'Open in the editor', "Ouvrir dans l'éditeur"],
  ['#ctxRenommerPiece', 'Rename…', 'Renommer…'],
  ['#ctxSupprimerPiece', 'Delete', 'Supprimer'],
  ['#ctxBiblioRenommerBatiment', 'Rename…', 'Renommer…'],
  ['#ctxBiblioSupprimerBatiment', 'Delete from disk', 'Supprimer du disque'],
  ['#ctxRenameModel', 'Rename…', 'Renommer…'],
  ['#ctxDeleteModel', 'Delete from disk', 'Supprimer du disque'],
  ['#ctxRenameFont', 'Rename the font…', 'Renommer la police…'],
  ['#ctxRenameTexture', 'Rename…', 'Renommer…'],
  ['#ctxDeleteTexture', 'Delete from disk', 'Supprimer du disque'],
  ['#ctxDeleteFont', 'Delete the font', 'Supprimer la police'],
  ['#ctxRenameImage', 'Rename the file…', 'Renommer le fichier…'],
  ['#ctxDeleteImage', 'Delete from disk', 'Supprimer du disque'],
  ['#ctxAddOiseau', 'Bird', 'Oiseau'],
  ['#ctxAddLezard', 'Lizard', 'Lézard'],
  ['#ctxAddLoup', 'Wolf', 'Loup'],
  ['#ctxAddGriffon', 'Griffin', 'Griffon'],
  ['#ctxAddSinge', 'Monkey', 'Singe'],
  ['#ctxAddPiscine', 'Swimming pool', 'Piscine'],
  ['#ctxAddBarbecue', 'Barbecue', 'Barbecue'],
  ['#ctxAddLampadaire', 'Street lamp', 'Lampadaire'],
  ['#ctxAddPanneauSignalisation', 'Road sign', 'Panneau de signalisation'],
  ['#ctxAddBanc', 'Bench', 'Banc'],
  ['#ctxAddFontaine', 'Fountain', 'Fontaine'],
  ['#ctxAddBorne', 'Bollard', 'Borne'],
  ['#ctxAddPoubelle', 'Litter bin', 'Poubelle'],
  ['#ctxAddAbribus', 'Bus shelter', 'Abribus'],
  ['#ctxAddParasol', 'Parasol', 'Parasol'],
  ['#ctxAddCroix', 'Wayside cross', 'Croix'],
  ['#ctxAddCalvaire', 'Calvary', 'Calvaire'],
  ['#ctxAddEolienne', 'Wind turbine', 'Éolienne'],
  ['#ctxAddAntenne', 'Relay mast', 'Antenne-relais'],
  ['#ctxAddClocher', 'Bell tower', 'Clocher'],
  ['#sceneLoadingTitle', 'Opening the scene', 'Ouverture de la scène'],
  ['#sceneLoadingCancel', 'Cancel', 'Annuler'],
  ['#ctxAddTombe', 'Grave', 'Tombe'],
  ['#ctxAddPierreTombale', 'Headstone', 'Pierre tombale'],
  ['#ctxAddCaveau', 'Vault', 'Caveau'],
  ['#ctxAddBancEglise', 'Pew', 'Banc'],
  ['#ctxAddAutel', 'Altar', 'Autel'],
  ['#ctxTracerRoute', 'Road', 'Route'],
  ['#ctxTracerChemin', 'Dirt path', 'Chemin de terre'],
  ['#ctxTracerVoieFerree', 'Railway', 'Voie ferrée'],
  ['#ctxTracerTramway', 'Tramway', 'Tramway'],
  ['#tracéRailStyleLabel', 'Style', 'Style'],
  ['#tracéRailStyleInput option[value="ballast"]', 'Track on ballast', 'Voie sur ballast'],
  ['#tracéRailStyleInput option[value="noye"]', 'Embedded in the street', 'Noyé dans la chaussée'],
  ['#tracéRailStyleInput option[value="gazon"]', 'On grass', 'Sur gazon'],
  ['#ctxTracerMuret', 'Low wall', 'Muret'],
  ['#ctxTracerCloture', 'Fence', 'Clôture'],
  ['#ctxTracerHaie', 'Hedge', 'Haie végétale'],
  ['#ctxTracerBarriere', 'Road barrier', 'Barrière de route'],
  ['#ctxZoneTerrain', 'Terrain zone', 'Zone de terrain'],
  ['#ctxZoneRonde', 'Round zone', 'Zone ronde'],
  // Déclencheurs de sous-menu : « <span><icône> Texte</span> <flèche> ». On vise le span INTÉRIEUR,
  // celui qui porte l'icône et le texte, sans quoi la flèche ▶ disparaîtrait avec la traduction.
  ['#ctxTracerTrigger > span:first-child', 'Draw', 'Tracer'],
  ['#ctxZoneTrigger > span:first-child', 'Zone', 'Zone'],
  ['#ctxAnimauxTrigger > span:first-child', 'Animals', 'Animaux'],
  ['#ctxJardinTrigger > span:first-child', 'Garden', 'Jardin'],
  ['#ctxVilleTrigger > span:first-child', 'Town', 'Ville'],
  ['#ctxCimetiereTrigger > span:first-child', 'Cemetery', 'Cimetière'],
  ['#ctxEgliseTrigger > span:first-child', 'Church', 'Église'],
  ['#ctxTracerCheminTrigger > span:first-child', 'Path', 'Chemin'],
  ['#ctxTracerMurTrigger > span:first-child', 'Wall', 'Mur'],
  ['#ctxAddTrigger > span:first-child', 'Add', 'Ajouter'],
  ['#ctxLoadSceneTrigger > span:first-child', 'Load a scene', 'Charger une scène'],
  ['#ctxToggleCamera', 'Camera', 'Caméra'],
  ['#ctxLienMaps', 'Generate the Google Maps link', 'Générer le lien Google Maps'],
  ['#ctxBringForward', 'Bring forward', 'Avancer'],
  ['#ctxSendBackward', 'Send backward', 'Reculer'],
  ['#ctxClearPanel', 'Clear panel', 'Vider la case'],
  ['#ctxItemDelete', 'Delete bubble', 'Supprimer la bulle'],
  ['#ctxAddPersona', 'Add a character', 'Ajouter un personnage'],
  ['#ctxAddLumiere', 'Add a light', 'Ajouter une lumière'],
  ['#ctxVehiclesTrigger > span:first-child', 'Vehicles', 'Véhicules'],
  ['#ctxFurnitureTrigger > span:first-child', 'Furniture', 'Mobiliers'],
  ['#ctxPlantesTrigger > span:first-child', 'Plants', 'Plantes'],
  ['#ctxItemBringForward', 'Bring forward', 'Avancer'],
  ['#ctxItemSendBackward', 'Send backward', 'Reculer'],
  ['#ctxCreatePanel', 'Create a panel', 'Créer une case'],
  ['#ctxCreateBubble', 'Create a speech bubble', 'Créer une bulle de dialogue'],
  ['#ctxImportPageCanvas', 'Import a page', 'Importer une planche'],
  ['#ctxAddVoiture', 'Add a car', 'Ajouter une voiture'],
  ['#ctxAddVelo', 'Add a bike', 'Ajouter un vélo'],
  ['#ctxAddTable', 'Add a table', 'Ajouter une table'],
  ['#ctxAddChaise', 'Add a chair', 'Ajouter une chaise'],
  ['#ctxAddEtagere', 'Add a shelf', 'Ajouter une étagère'],
  ['#ctxAddArmoire', 'Add a wardrobe', 'Ajouter une armoire'],
  ['#ctxAddCanape', 'Add a sofa', 'Ajouter un canapé'],
  ['#ctxAddBureau', 'Add a desk', 'Ajouter un bureau'],
  ['#ctxAddLit', 'Add a bed', 'Ajouter un lit'],
  ['#ctxAddBuisson', 'Add a bush', 'Ajouter un buisson'],
  ['#ctxAddArbre', 'Add a tree', 'Ajouter un arbre'],
  ['#ctxAddArbuste', 'Add a shrub', 'Ajouter un arbuste'],
  ['#ctxAddFleur', 'Add a flower', 'Ajouter une fleur'],
  ['#ctxAddPotFleur', 'Add a flower pot', 'Ajouter un pot de fleur'],
  ['#ctxAddBacFleurs', 'Add a planter', 'Ajouter un bac à fleurs'],
  ['#ctxAddConifere', 'Add a conifer', 'Ajouter un conifère'],
  ['#ctxAddPinParasol', 'Add a stone pine', 'Ajouter un pin parasol'],
  ['#ctxAddCypres', 'Add a cypress', 'Ajouter un cyprès'],
  ['#ctxAddOlivier', 'Add an olive tree', 'Ajouter un olivier'],
  ['#ctxAddPalmier', 'Add a palm tree', 'Ajouter un palmier'],
  ['#ctxRenameVolume', 'Rename this volume', 'Renommer ce tome'],
  ['#ctxExportVolume', 'Export all pages', 'Exporter toutes les planches'],
  ['#ctxDeleteVolume', 'Delete this volume', 'Supprimer ce tome'],
  ['#ctxDuplicatePage', 'Duplicate this page', 'Dupliquer cette planche'],
  ['#ctxRemoveFromChapter', 'Remove from the chapter', 'Retirer du chapitre'],
  ['#ctxRenameChapter', 'Rename this chapter', 'Renommer ce chapitre'],
  ['#ctxReadChapter', 'Read this chapter', 'Lire ce chapitre'],
  ['#ctxReadVolume', 'Read this volume', 'Lire ce tome'],
  ['#ctxExportChapter', 'Export the chapter\'s pages', 'Exporter les planches du chapitre'],
  ['#ctxDeleteChapter', 'Delete this chapter', 'Supprimer ce chapitre'],
  ['#ctxExportPageTrigger > span:first-child', 'Export this page', 'Exporter cette planche'],
  ['#ctxDeletePage', 'Delete this page', 'Supprimer cette planche'],
  ['#ctxExportPagePNG', 'Image (PNG)', 'Image (PNG)'],
  ['#ctxExportPagePDF', 'Document (PDF)', 'Document (PDF)'],
  ['#ctxRenameScene', 'Rename this scene', 'Renommer cette scène'],
  ['#ctxDeleteScene', 'Delete this scene', 'Supprimer cette scène'],
  // ── Boutons restés en français en mode anglais, relevés d'un coup : 49 sur 123. Ceux-ci n'ont
  //    pas d'icône interne, leur `textContent` entier est le libellé.
  //    ⚠️ `personaEditorApplyBtn` EST REVENU ICI (#401b3). Il en était exclu parce que son libellé
  //    nommait la cible — « au Personnage », « au Modèle » — et que persona-editor.js le posait
  //    donc lui-même ; une entrée ici l'aurait écrasé à chaque changement de langue. Le libellé est
  //    désormais unique pour les trois figures, et il n'a plus de raison d'être une exception.
  ['#personaEditorApplyBtn', 'Apply changes', 'Appliquer les modifications'],
  ['#personaEditorPoseSaveBtn', 'Save', 'Enregistrer'],
  ['#personaEditorPoseRenameBtn', 'Rename', 'Renommer'],
  ['#personaEditorPoseDeleteBtn', 'Delete', 'Supprimer'],
  ['#personaEditorResetBtn', 'Reset pose', 'Réinitialiser la pose'],
  ['#personaEditorStoreBtn', 'My models', 'Mes modèles'],
  // Gras et italique d'une Bulle (#423) : « B » en anglais (Bold), « G » en français ; leurs
  // infobulles dépendent de la police et sont écrites par le code (synchroniserStyleDuTexteDeBulle).
  ['#sideBubbleBoldBtn', 'B', 'G'],
  ['#sideBubbleItalicBtn', 'I', 'I'],
  ['#sideMesureEffacer', '✖ Finish', '✖ Terminer'],
  ['#skeletonMapCancel', 'Cancel', 'Annuler'],
  ['#skeletonMapReset', 'Reset', 'Réinitialiser'],
  ['#skeletonMapSave', 'Save', 'Enregistrer'],
  ['#modelUsagesClose', 'Close', 'Fermer'],
  ['#restoreBuiltinPosesBtn', '↺ Restore the built-in poses', '↺ Restaurer les poses de base'],
  ['#personaEditorMapBtn', 'Mapping table', 'Tableau de correspondance'],
  ['#buildingModalCancel', 'Cancel', 'Annuler'],
  ['#buildingModalSave', 'Save', 'Enregistrer'],
  ['#tracéModalCancel', 'Cancel', 'Annuler'],
  ['#tracéModalSave', 'Save', 'Enregistrer'],
  ['#terrainModalCancel', 'Cancel', 'Annuler'],
  ['#terrainModalSave', 'Save', 'Enregistrer'],
  // ── Champs et listes restés en français en mode anglais, relevés avec les 49 boutons ─────────
  //    Les <option> sont visées par leur `value`, qui est PERSISTÉE (cf. docs/en/persisted-data.md) :
  //    viser le rang aurait cassé au premier réordonnancement, viser le texte aurait été circulaire.
  ['#personaGenreSelect option[value="homme"]', 'Male', 'Homme'],
  ['#personaGenreSelect option[value="femme"]', 'Female', 'Femme'],
  ['#objectWallFaceSelect option[value="A"]', 'Face 1', 'Face 1'],
  ['#objectWallFaceSelect option[value="B"]', 'Face 2 (perpendicular)', 'Face 2 (perpendiculaire)'],
  ['#objectWallSideSelect option[value="avant"]', 'Front face', 'Face avant'],
  ['#objectWallSideSelect option[value="arriere"]', 'Back face', 'Face arrière'],
  ['#objectDoorStateSelect option[value="gauche"]', 'Open to the left', 'Ouverte vers la gauche'],
  ['#objectDoorStateSelect option[value="droite"]', 'Open to the right', 'Ouverte vers la droite'],
  ['#objectDoorStateSelect option[value="fermee"]', 'Closed', 'Fermée'],
  ['#objectWindowStateSelect option[value="gauche"]', 'Open to the left', 'Ouverte vers la gauche'],
  ['#objectWindowStateSelect option[value="droite"]', 'Open to the right', 'Ouverte vers la droite'],
  ['#objectWindowStateSelect option[value="fermee"]', 'Closed', 'Fermée'],
  // ⚠️ SEULE « TRÈS ÉPAISSE » ÉTAIT DÉCLARÉE, ET LES TROIS AUTRES RESTAIENT EN FRANÇAIS DANS
  // L'INTERFACE ANGLAISE — au milieu de leurs voisines traduites, dans le même menu. Manque
  // antérieur, trouvé par la garde « un menu partiellement traduit n'existe pas », écrite après
  // qu'une mutation eut montré qu'on pouvait ajouter une option à une liste traduite sans la
  // traduire. Une garde trouve ce qu'un relecteur ne voit pas : personne ne déroule un menu dans
  // l'autre langue pour vérifier qu'aucune ligne n'a été oubliée.
  ['#sideBubbleBorderWidthSelect option[value="1"]', 'Thin (1px)', 'Fine (1px)'],
  ['#sideBubbleBorderWidthSelect option[value="2.25"]', 'Medium (2.25px)', 'Moyenne (2.25px)'],
  ['#sideBubbleBorderWidthSelect option[value="3.5"]', 'Thick (3.5px)', 'Épaisse (3.5px)'],
  ['#sideBubbleBorderWidthSelect option[value="6"]', 'Very thick (6px)', 'Très épaisse (6px)'],
  // Types d'Objet de la fiche. Les libellés ANGLAIS reprennent mot pour mot ceux du menu contextuel
  // (#ctxAdd…) : c'est le même objet, désigné deux fois dans l'interface, et deux traductions
  // différentes se seraient contredites sous les yeux de l'utilisateur.
  ['#objectTypeSelect option[value="voiture"]', "Car", "Voiture"],
  ['#objectTypeSelect option[value="velo"]', "Bicycle", "Vélo"],
  ['#objectTypeSelect option[value="table"]', "Table", "Table"],
  ['#objectTypeSelect option[value="chaise"]', "Chair", "Chaise"],
  ['#objectTypeSelect option[value="etagere"]', "Shelf", "Étagère"],
  ['#objectTypeSelect option[value="armoire"]', "Wardrobe", "Armoire"],
  ['#objectTypeSelect option[value="canape"]', "Sofa", "Canapé"],
  ['#objectTypeSelect option[value="bureau"]', "Desk", "Bureau"],
  ['#objectTypeSelect option[value="lit"]', "Bed", "Lit"],
  ['#objectTypeSelect option[value="fenetre_ouverte"]', "Window", "Fenêtre"],
  ['#objectTypeSelect option[value="porte_ouverte"]', "Door", "Porte"],
  ['#objectTypeSelect option[value="escalier"]', "Stairs", "Escalier"],
  ['#objectTypeSelect option[value="baie_vitree"]', "Patio door", "Baie vitrée"],
  ['#objectTypeSelect option[value="mur"]', "Plain wall", "Mur simple"],
  ['#objectTypeSelect option[value="mur_coin"]', "Corner wall", "Mur en coin"],
  ['#objectTypeSelect option[value="buisson"]', "Bush", "Buisson"],
  ['#objectTypeSelect option[value="arbre"]', "Tree", "Arbre"],
  ['#objectTypeSelect option[value="arbuste"]', "Shrub", "Arbuste"],
  ['#objectTypeSelect option[value="bac_fleurs"]', "Planter", "Bac à fleurs"],
  ['#objectTypeSelect option[value="conifere"]', "Conifer", "Conifère"],
  ['#objectTypeSelect option[value="pin_parasol"]', "Stone pine", "Pin parasol"],
  ['#objectTypeSelect option[value="cypres"]', "Cypress", "Cyprès"],
  ['#objectTypeSelect option[value="olivier"]', "Olive tree", "Olivier"],
  ['#objectTypeSelect option[value="palmier"]', "Palm tree", "Palmier"],
  ['#objectTypeSelect option[value="fleur"]', "Flower", "Fleur"],
  ['#objectTypeSelect option[value="pot_fleur"]', "Flower pot", "Pot de fleur"],
  ['#objectTypeSelect option[value="oiseau"]', "Bird", "Oiseau"],
  ['#objectTypeSelect option[value="lezard"]', "Lizard", "Lézard"],
  ['#objectTypeSelect option[value="loup"]', "Wolf", "Loup"],
  ['#objectTypeSelect option[value="griffon"]', "Griffin", "Griffon"],
  ['#objectTypeSelect option[value="singe"]', "Monkey", "Singe"],
  ['#objectTypeSelect option[value="piscine"]', "Swimming pool", "Piscine"],
  ['#objectTypeSelect option[value="barbecue"]', "Barbecue", "Barbecue"],
  ['#objectTypeSelect option[value="lampadaire"]', "Street lamp", "Lampadaire"],
  ['#objectTypeSelect option[value="banc"]', "Bench", "Banc"],
  ['#objectTypeSelect option[value="fontaine"]', "Fountain", "Fontaine"],
  ['#objectTypeSelect option[value="borne"]', "Bollard", "Borne"],
  ['#objectTypeSelect option[value="poubelle"]', "Litter bin", "Poubelle"],
  ['#objectTypeSelect option[value="abribus"]', "Bus shelter", "Abribus"],
  ['#objectTypeSelect option[value="parasol"]', "Parasol", "Parasol"],
  ['#objectTypeSelect option[value="croix"]', "Wayside cross", "Croix"],
  ['#objectTypeSelect option[value="calvaire"]', "Calvary", "Calvaire"],
  ['#objectTypeSelect option[value="eolienne"]', "Wind turbine", "Éolienne"],
  ['#objectTypeSelect option[value="antenne"]', "Relay mast", "Antenne-relais"],
  ['#objectTypeSelect option[value="clocher"]', "Bell tower", "Clocher"],
  ['#objectTypeSelect option[value="panneau_signalisation"]', "Road sign", "Panneau de signalisation"],
  ['#objectTypeSelect option[value="tombe"]', "Grave", "Tombe"],
  ['#objectTypeSelect option[value="pierre_tombale"]', "Headstone", "Pierre tombale"],
  ['#objectTypeSelect option[value="caveau"]', "Vault", "Caveau"],
  ['#objectTypeSelect option[value="banc_eglise"]', "Pew", "Banc d'église"],
  ['#objectTypeSelect option[value="autel"]', "Altar", "Autel"],
  // Checkbox labels (text = last node after the <input>, inside the <label> wrapper).
  ['#sideBorderToggleWrap', 'Show border', 'Afficher la bordure'],
  // ⚠️ DEUX LIBELLÉS QUI N'ÉTAIENT TRADUITS NULLE PART, et qui sont antérieurs à ce chantier : les
  // cases « Peut traverser le Sol » d'un Personnage et d'un Élément restaient en français dans
  // l'interface anglaise. Trouvés par la garde écrite juste après être tombé dans le piège voisin —
  // c'est exactement le même manque que #426b avait relevé sur la case de la Bulle, à ceci près que
  // celui-là avait été vu à l'œil et celui-ci par un test. La différence est qu'il ne pourra plus
  // revenir.
  // ⚠️ EN MINUSCULES, ET LE HTML A ÉTÉ CORRIGÉ AVEC : la règle #403n veut une seule majuscule par
  // libellé, la première. Le « Sol » capitalisé de ces deux libellés violait la règle depuis
  // toujours, hors de portée de la garde qui ne lit que les boutons et les options.
  ['#personaTraverseGroundField', 'Can pass through the ground', 'Peut traverser le sol'],
  ['#objectTraverseGroundField', 'Can pass through the ground', 'Peut traverser le sol'],
  ['#tracéMarquageField', 'Road markings', 'Marquage au sol'],
  // ⚠️ LA CASE DE LA BULLE N'ÉTAIT PAS TRADUITE, seule celle de la Case l'était — deux libellés
  // identiques, un seul déclaré. Manque antérieur à #426b, trouvé en cherchant où ranger la
  // voisine : un `textContent` effacerait l'<input>, donc ces entrées vivent ICI et nulle part
  // ailleurs, et j'avais d'abord posé la mienne dans I18N_TEXT.
  ['#sideBulleBorderToggleWrap', 'Show border', 'Afficher la bordure'],
  // ⚠️ ET LA MIENNE AVEC ELLES, APRÈS ÊTRE TOMBÉE DANS LE PIÈGE QUE LE COMMENTAIRE CI-DESSUS DÉCRIT.
  // Je l'avais rangée dans I18N_TEXT, à côté des options du menu des pointes : le `textContent` a
  // effacé l'<input>, et la fiche n'affichait plus qu'un libellé sans case. Un avertissement écrit
  // deux lignes plus haut ne protège de rien s'il n'est pas TENU — c'est ce que fait désormais le
  // test « aucun libellé enveloppant une case à cocher ne vit dans I18N_TEXT ».
  ['#sideBubbleTailMirrorWrap', 'Flip the tail', 'Inverser la pointe'],
  // #426b — la case qui AUTORISE la fusion, et qu'il faut cocher des DEUX côtés.
  ['#sideBubbleFusionnableWrap', 'Mergeable bubble', 'Bulle fusionnable'],
  ['#confirmActionMasquerLigne', 'Don\'t show this message again', 'Ne plus afficher ce message'],
  // La section Lumière (#414d, simplifiée en #414h : la case à cocher a disparu, « Jour » étant
  // exactement l'éclairage que le style pose déjà).
  ['#sideLightTitle', 'Light', 'Lumière'],
  ['#sideLightModeLabel', 'Mode', 'Mode'],
  ['#sideLightShadowsWrap', 'Cast shadows', 'Ombres portées'],
  ['#sideBatimentDevantWrap', 'Hide front walls', 'Masquer les murs de devant'],
  ['#sideLightModeSelect option[value="jour"]', 'Day', 'Jour'],
  ['#sideLightModeSelect option[value="nuit"]', 'Night', 'Nuit'],
  ['#sideLightModeSelect option[value="perso"]', 'Custom', 'Personnalisé'],
  ['#sideLightColorLabel', 'Colour', 'Couleur'],
  ['#sideLightIntensityLabel', 'Intensity', 'Intensité'],
  ['#sideLightResetBtn', '↺ Reset', '↺ Réinitialiser'],
  ['#sideLightModeSelect', null],
  ['#sideLightColorInput', null],
  ['#sideLightIntensityRange', null],
  ['#sideLightIntensityValue', null],   // écrit par le code, unité comprise
  // #461 : trouvés en basculant le système de design en anglais.
  ['#sideGroundSection > h2', 'Ground', 'Sol'],
  ['#sideGroundColorLabel', 'Colour', 'Couleur'],
  ['#terrainTextureLabel', 'Texture', 'Texture'],
  ['#terrainColorLabel', 'Colour', 'Couleur'],
  ['#tracéWidthLabel', 'Width (m)', 'Largeur (m)'],
  ['#sideBubbleBorderSection > h2', 'Border', 'Bordure'],
  ['label[for="sideBubbleBgColorInput"]', 'Fill color', 'Couleur du fond'],
  ['label[for="sideBubbleBorderWidthSelect"]', 'Border thickness', 'Épaisseur de la bordure'],
  ['label[for="sideBubbleBorderColorInput"]', 'Border color', 'Couleur de la bordure'],
  ['label[for="camOrbitTargetSelect"]', 'Orbit center', 'Centre de rotation'],
  ['#sideMesureSection > h2', 'Measure', 'Mesure'],
  ['#sideMesureEffacer', '✖ Finish', '✖ Terminer'],
  ['#sideMesureStatus', 'Click a 1st point on the ground.', 'Cliquez un 1er point sur le sol.'],
  ['#objectRoomWallPosNotice', 'Position managed by the Room — change it in the Room\'s modal.', 'Position gérée par la Pièce — à modifier via la modale de la Pièce.'],
  ['#objectRoomWallOrientNotice', 'Orientation managed by the Room — change it in the Room\'s modal.', 'Orientation gérée par la Pièce — à modifier via la modale de la Pièce.'],
  ['#objectWallOpeningMagnetOrientNotice', 'Orientation governed by the host Wall — no manual rotation.', 'Orientation gouvernée par le Mur hôte — aucune rotation manuelle possible.'],
  ['#personaPosHint', 'Or click and drag the character in the Panel (X/Y), mouse wheel (Z — actual size unchanged).', 'Ou cliquer-glisser sur le personnage dans la Case (X/Y), molette de la souris (Z — taille réelle inchangée).'],
  ['#objectPosHint', 'Or click and drag the object in the Panel (X/Y), mouse wheel (Z — actual size unchanged).', 'Ou cliquer-glisser sur l\'objet dans la Case (X/Y), molette de la souris (Z — taille réelle inchangée).'],
  ['#objectWallFaceSelect option[value="A"]', 'Face 1', 'Face 1'],
  ['#objectWallFaceSelect option[value="B"]', 'Face 2 (perpendicular)', 'Face 2 (perpendiculaire)'],
  ['#objectWallSideSelect option[value="avant"]', 'Front face', 'Face avant'],
  ['#objectWallSideSelect option[value="arriere"]', 'Back face', 'Face arrière'],
  ['#objectTraversantLabel', 'Pass-through', 'Traversant'],
  ['#objectTraversantHint', 'Yes — this Element cuts a real hole in the Wall it is snapped to: you can see through the Wall there. (Fixed property, cannot be changed.)', 'Oui — cet Élément perce un vrai trou dans le Mur auquel il est aimanté : on peut voir à travers le Mur à cet endroit. (Propriété fixe, non modifiable.)'],
];

// "Leading" text of a dropdown button ("Volumes <span class='caret'>▾</span>"): only the
// first text node is replaced, the icon (caret) follows.
export const I18N_LEADING = [
  ['#treeTrigger', 'Volumes', 'Tomes'],
  ['#sceneTrigger', 'Scenes', 'Scènes'],
  ['#imageTrigger', 'Images', 'Images'],
  ['#pageMenuHeader .menu-title', 'Page', 'Planche'],
  // ⚠️ DEUX LIBELLÉS À POURCENTAGE, ET ILS NE POUVAIENT PAS PASSER PAR I18N_TEXT. Ils encadrent un
  // `<span>` que le code réécrit à chaque mouvement du curseur : `textContent` l'effacerait avec le
  // reste, et le chiffre disparaîtrait à la première bascule de langue.
  //
  // ⚠️ « TAILLE DU TEXTE » N'ÉTAIT DONC TRADUITE NULLE PART, et ce manque est antérieur à #432 —
  // trouvé en cherchant où déclarer sa voisine. Le champ restait en français en mode anglais, sans
  // que rien ne le signale : cette table n'est vérifiée par aucun inventaire de l'interface.
  ['label[for="sideBubbleFontSizeInput"]', 'Text size (', 'Taille du texte ('],
  ['label[for="sideBubbleTextOutlineWidthInput"]', 'Outline size (', 'Taille du contour ('],
];

// Generic modals + Settings + User manual.
// ⚠️ Cette table ne gère PAS la forme à attribut (cf. applyI18n : elle ne déstructure que
// [sel, en, fr]). Une entrée `[sel, null, null, 'title', …]` y serait silencieusement ignorée.
// Pour traduire un attribut, utiliser I18N_TEXT.
export const I18N_MODALS = [
  ['#projectModalRename', 'Rename project', "Renommer le projet"],
  ['#projectModalNew', 'New project', "Nouveau projet"],
  ['#projectModalLoad', 'Load an existing project', "Charger un projet existant"],
  ['#projectModalSave', 'Save project', "Enregistrer le projet"],
  ['#projectModalClose', "Close the application", "Fermer l'application"],
  ['#projectModalDelete', 'Delete project', 'Supprimer le projet'],
  ['#deleteProjectModal h3', 'Delete project', 'Supprimer le projet'],
  ['#deleteProjectCancel', 'Cancel', 'Annuler'],
  ['#deleteProjectConfirm', 'Delete', 'Supprimer'],
  ['#renameProjectModal h3', 'Rename project', 'Renommer le projet'],
  ['#terrainSceneModalTitre', 'Edit the terrain of which scene?', 'Modifier le terrain de quelle scène ?'],
  ['#terrainSceneAnnuler', 'Cancel', 'Annuler'],
  ['#renameProjectCancel', 'Cancel', 'Annuler'],
  ['#renameProjectConfirm', 'Rename', 'Renommer'],
  ['#renameEntityCancel', 'Cancel', 'Annuler'],
  ['#renameEntityConfirm', 'Rename', 'Renommer'],
  ['#confirmActionCancel', 'Cancel', 'Annuler'],
  ['#confirmActionOk', 'Confirm', 'Confirmer'],
  ['#settingsModal h3', 'Settings', 'Configuration'],
  ['#autosaveIntervalSelect option[value="30000"]', 'Every 30 seconds', 'Toutes les 30 secondes'],
  ['#autosaveIntervalSelect option[value="60000"]', 'Every minute', 'Toutes les minutes'],
  ['#autosaveIntervalSelect option[value="120000"]', 'Every 2 minutes', 'Toutes les 2 minutes'],
  ['#autosaveIntervalSelect option[value="300000"]', 'Every 5 minutes', 'Toutes les 5 minutes'],
  ['#autosaveIntervalSelect option[value="600000"]', 'Every 10 minutes', 'Toutes les 10 minutes'],
  ['#autosaveIntervalSelect option[value="0"]', 'Disabled', 'Désactivée'],
  ['#themeSelect', null], // label below targets the preceding label, not this select itself
  ['#projectsDirBrowse', 'Choose...', 'Choisir...'],
  ['#projectsDirReset', '↺ Default folder', '↺ Dossier par défaut'],
  ['#themeSelect option[value="dark"]', 'Dark', 'Sombre'],
  ['#themeSelect option[value="light"]', 'Light', 'Clair'],
  // Contraste renforcé (#409c). Le libellé porte son propre id, `contrastCheckboxLabel`, plutôt
  // que de passer par l'aide de fin de fichier : celle-ci vise le texte qui SUIT une case à cocher
  // dans un <label> partagé, et elle réécrirait ici le nœud entier, case comprise.
  ['#contrastCheckbox', null],
  ['#uiScaleSelect', null], // le libellé qui précède est pris en charge par I18N_PREV_LABEL
  ['#uiScaleSelect option[value="compacte"]', 'Compact', 'Compacte'],
  ['#uiScaleSelect option[value="normale"]', 'Normal', 'Normale'],
  ['#uiScaleSelect option[value="grande"]', 'Large', 'Grande'],
  ['#uiScaleSelect option[value="tres-grande"]', 'Extra large', 'Très grande'],
  ['#contrastCheckboxLabel', 'Increased contrast', 'Contraste renforcé'],
  // Le curseur de mémoire (#411l). Son libellé porte un id PROPRE plutôt que de passer par
  // I18N_PREV_LABEL : le curseur est enveloppé dans une rangée avec son afficheur de valeur, donc
  // le libellé n'est pas son `previousElementSibling`, il est celui de la rangée.
  ['#cacheMoLabel', 'Pages kept in memory', 'Planches en mémoire'],
  ['#cacheMoRange', null],   // sa valeur est écrite par le code, unité comprise
  ['#cacheMoValue', null],
  // Les vitesses des gestes 3D : même forme que le curseur de mémoire, valeurs écrites par le code.
  // Les onglets de la Configuration.
  // Le Manuel : la croix de la recherche, le message sans résultat, et les titres des groupes (les
  // mêmes que GROUPES_MANUEL, src/manuel-recherche.js ; un test tient l'accord).
  ['#helpSearchEmpty', 'No section matches.', 'Aucune section ne correspond.'],
  ['#helpCat_application', 'Application', 'Application'],
  ['#helpCat_mise_en_page', 'Layout', 'Mise en page'],
  ['#helpCat_dialogues', 'Dialogue', 'Dialogues'],
  ['#helpCat_mise_en_scene', '3D staging', 'Mise en scène 3D'],
  ['#helpCat_elements', 'Elements', 'Éléments'],
  ['#helpCat_modeles_3d', '3D models', 'Modèles 3D'],
  // La fenêtre des Polices (#423). Le bouton est une icône (#460k) : rien à traduire, son
  // infobulle est posée par src/polices-ui.js (rafraichirTextesPolices).
  ['#policesTitre', 'My fonts', 'Mes polices'],
  ['#policesRetour', 'Back', 'Retour'],
  ['#policesUsagesBtn', 'All uses', 'Tous les usages'],
  ['#policesOngletLocal', 'My fonts', 'Mes polices'],
  ['#policesOngletEnLigne', 'Online', 'En ligne'],
  ['#policesAjouterEnLigne', 'Add to my fonts', 'Ajouter à mes polices'],
  ['#policesEnLigneCompletesLibelle', 'Complete only', 'Complètes seulement'],
  ['#policesEnLigneTri option[value="nom"]', 'Name', 'Nom'],
  ['#policesEnLigneTri option[value="recent"]', 'Recent', 'Récentes'],
  ['#configOngletGeneral', 'General', 'Général'],
  ['#configOngletProjets', 'Projects', 'Projets'],
  ['#configOnglet3d', '3D', '3D'],
  ['#configOngletIa', 'AI', 'IA'],
  ['#gestesRotationLabel', '3D rotation speed', 'Vitesse de rotation 3D'],
  ['#gestesRotationRange', null],
  ['#gestesRotationValue', null],
  ['#gestesDeplacementLabel', '3D panning speed', 'Vitesse de déplacement 3D'],
  ['#gestesDeplacementRange', null],
  ['#gestesDeplacementValue', null],
  ['#gestesObjetLabel', 'Object rotation speed', 'Vitesse de rotation des objets'],
  ['#gestesObjetRange', null],
  ['#gestesObjetValue', null],
  ['#gestesResetBtn', '↺ Default speeds', '↺ Vitesses par défaut'],
  ['#exportShowPanelBadgesCheckbox', null], // handled via trailing helper below
  ['#exportShowPanelDescriptionsCheckbox', null],
  ['#settingsModalClose', 'Close', 'Fermer'],
  ['#helpModalClose', 'Close', 'Fermer'],
  ['#quitConfirmModal h3', 'Quit the application', "Quitter l'application"],
  ['#quitConfirmSave', 'Save and quit', 'Enregistrer et quitter'],
  ['#quitConfirmDiscard', 'Quit without saving', 'Quitter sans enregistrer'],
  ['#quitConfirmCancel', 'Cancel', 'Annuler'],
  ['#descModalCancel', 'Cancel', 'Annuler'],
  ['#personaEditorCloseBtn', 'Quit', 'Quitter'],
  // Fix 68 : les deux en-têtes de section de l'éditeur. Ils n'étaient traduits nulle part :
  // en anglais, le panneau affichait « Réglages des articulations » en toutes lettres.
  ['#personaEditorPoseHeading', 'Pose', 'Pose'],
  ['#personaEditorJointsHeading', 'Joint settings', 'Réglages des articulations'],
  ['#descModalSave', 'Save', 'Enregistrer'],
  ['#objectModalCancel', 'Cancel', 'Annuler'],
  ['#objectModalSave', 'Save', 'Enregistrer'],
  // ⚠️ L'INDICE SOUS LA PORTÉE SE TRADUIT, ET IL LE FAUT : il ne décore pas, il corrige une lecture
  // fausse. Un « 0 » dans un champ numérique se lit « éteinte » ; ici il veut dire « sans limite »,
  // l'exact contraire (cf. #420f, mesuré). Le laisser en français seulement rendrait la fiche
  // trompeuse dans l'autre langue, pas seulement incomplète.
  ['#objectLightRangeHint', '0 = unlimited. Beyond the range, the light no longer carries at all.',
   '0 = sans limite. Au-delà de la portée, la lumière ne porte plus du tout.'],
  // ⚠️ CET INDICE DIT POURQUOI LA CASE PEUT NE RIEN FAIRE (#422d). Deux interrupteurs
  // hiérarchiques : la Case décide qu'il Y A des ombres, la source décide si ELLE y participe.
  // Sans ce mot, cocher sans rien voir se lirait comme une panne.
  ['#objectLightShadowHint',
   'No effect while cast shadows are off in the Panel\u2019s Light section.',
   'Sans effet tant que les ombres portées sont éteintes dans la section Lumière de la Case.'],
  ['#roomModalCancel', 'Cancel', 'Annuler'],
  ['#roomModalSave', 'Save', 'Enregistrer'],
];

// Various ".modal-field-label"/labels identified by the id of the field that follows them
// (these labels have no id of their own, but the associated field always does), avoids
// having to modify the HTML to give each one an id.
export const I18N_PREV_LABEL = [
  ['themeSelect', 'Interface theme', "Thème de l'interface"],
  ['uiScaleSelect', 'Interface size', "Taille de l'interface"],
  ['languageSelect', 'Interface language', "Langue de l'interface"],
  ['autosaveIntervalSelect', 'Autosave interval', 'Délai de sauvegarde automatique'],
  ['projectsDirDisplay', 'Projects folder', 'Dossier des Projets'],
  ['personaNameInput', 'Name', 'Nom'],
  ['personaGenreSelect', 'Gender', 'Genre'],
  ['personaEmotionSelect', 'Emotion', 'Émotion'],
  ['personaPositionSelect', 'Position', 'Position'],
  ['personaHandLSelect', 'Left hand', 'Main gauche'],
  ['personaHandRSelect', 'Right hand', 'Main droite'],
  ['personaSizeInput', 'Actual size', 'Taille réelle'],
  ['personaRotYInput', 'Turn', 'Rotation'],
  ['personaRotXInput', 'Tilt', 'Inclinaison'],
  ['personaRotZInput', 'Lean', 'Bascule'],
  ['objectNameInput', 'Name', 'Nom'],
  // Les trois réglages de la section « Luminosité » d'une Lumière (#421b).
  ['objectLightColorInput', 'Colour', 'Couleur'],
  ['objectTintInput', 'Colour', 'Couleur'],
  ['objectLightIntensityRange', 'Intensity', 'Intensité'],
  // ⚠️ L'UNITÉ FAIT PARTIE DU LIBELLÉ, comme pour « Hauteur (m) » et « Diamètre de la sphère (m) ».
  // Sans elle, « 8,1 » ne dit pas s'il s'agit de mètres, de centimètres ou d'unités de scène — et
  // une portée se saisit justement en regardant une distance dans la Case. Signalé à l'usage.
  ['objectLightRangeInput', 'Range (m)', 'Portée (m)'],
  ['objectTypeSelect', 'Type', 'Type'],
  ['objectMagnetWallSelect', 'Linked wall', 'Mur lié'],
  ['objectWallFaceSelect', 'Corner wall face', 'Face du mur en coin'],
  ['objectWallLengthInput', 'Wall length', 'Longueur du mur'],
  ['objectWallHeightInput', 'Wall height', 'Hauteur du mur'],
  ['objectDoorStateSelect', 'Door opening', 'Ouverture de la porte'],
  ['objectEssenceSelect', 'Species', 'Essence'],
  ['objectVarianteSelect', 'Variant', 'Variante'],
  ['objectDoorAngleInput', 'Opening angle', "Angle d'ouverture"],
  ['objectWindowStateSelect', 'Window opening', 'Ouverture de la fenêtre'],
  ['objectWindowAngleInput', 'Opening angle', "Angle d'ouverture"],
  ['objectSizeInput', 'Actual size', 'Taille réelle'],
  ['objectHeightInput', 'Height (m)', 'Hauteur (m)'],
  ['personaHeightInput', 'Height (m)', 'Hauteur (m)'],
  ['objectLinkedValue', 'Linked to', 'Lié à'],
  // #461 : trouvés en basculant le système de design en anglais. Les rotations de l'Élément, de la
  // Pièce et du Bâtiment n'étaient traduites que pour le Personnage.
  ['objectRotYInput', 'Turn', 'Rotation'],
  ['objectRotXInput', 'Tilt', 'Inclinaison'],
  ['objectRotZInput', 'Lean', 'Bascule'],
  ['roomRotYInput', 'Turn', 'Rotation'],
  ['roomRotXInput', 'Tilt', 'Inclinaison'],
  ['roomRotZInput', 'Lean', 'Bascule'],
  ['buildingRotYInput', 'Turn', 'Rotation'],
  ['buildingRotXFixe', 'Tilt', 'Inclinaison'],
  ['buildingRotZFixe', 'Lean', 'Bascule'],
  ['objectWallSideSelect', 'Wall side', 'Côté du mur'],
  ['restoreBuiltinPosesBtn', 'Pose library', 'Bibliothèque de poses'],
];

/**
 * #461 : les cases à cocher dont le libellé n'a pas d'enveloppe identifiée. Le texte suit la case,
 * dans son `<label>` parent : on le trouve par l'identifiant de la CASE.
 */
export const I18N_CASES = [
  ['personaHidden3dCheckbox', 'Invisible in the 3D scene', 'Invisible dans la scène 3D'],
  ['objectHidden3dCheckbox', 'Invisible in the 3D scene', 'Invisible dans la scène 3D'],
  ['personaTraverseGroundCheckbox', 'Can pass through the ground', 'Peut traverser le sol'],
  ['roomMagnetGroundCheckbox', 'Snapped to the ground (vertical movement locked)', 'Aimanté au Sol (déplacement vertical bloqué)'],
  ['buildingMagnetGroundCheckbox', 'Snapped to the ground (vertical movement locked)', 'Aimanté au Sol (déplacement vertical bloqué)'],
  ['roomCeilingVisibleCheckbox', 'Ceiling visible', 'Plafond visible'],
  ['buildingCeilingVisibleCheckbox', 'Ceiling visible', 'Plafond visible'],
  // Ces six-là étaient traduits un par un dans applyI18n ; une table les rend aussi lisibles par le
  // système de design (tools/design-system.mjs), qui rejoue les tables et non le code.
  ['exportShowPanelBadgesCheckbox', 'Show panel number badges', 'Afficher le badge numéro sur les Cases'],
  ['exportShowPanelDescriptionsCheckbox', 'Show panel descriptions below the page', 'Afficher la description des Cases sous la Planche'],
  ['objectLightShadowCheckbox', 'Casts a shadow', 'Projette une ombre'],
  ['objectSphereVisibleCheckbox', 'Show the Light\'s sphere', 'Afficher la sphère de la Lumière'],
  ['personaGroundMagnetCheckbox', 'Snapped to the ground (base resting on the ground, vertical movement locked)', 'Aimanté au Sol (base posée au sol, déplacement vertical bloqué)'],
  ['objectGroundMagnetCheckbox', 'Snapped to the ground (base resting on the ground, vertical movement locked)', 'Aimanté au Sol (base posée au sol, déplacement vertical bloqué)'],
];

/**
 * #461 : les libellés qui encadrent un NOMBRE écrit par le code (« Sensibilité (100 %) ») : seul le
 * premier nœud texte change, parenthèse comprise, sans espace ajouté (I18N_LEADING en ajoute un).
 */
export const I18N_AVANT_NOMBRE = [
  // Écrits un par un dans applyI18n jusqu'à #461 ; même forme, donc même table.
  ['label[for="sideBubblePaddingInput"]', 'Inside padding (', 'Écart intérieur ('],
  ['label[for="sideBubbleFillOpacityInput"]', 'Fill opacity (', 'Opacité du fond ('],
  ['label[for="sideImageZoomInput"]', 'Zoom (', 'Zoom ('],
];

/**
 * Le libellé d'un champ de I18N_PREV_LABEL (#461). C'était `input.previousElementSibling`, et ce
 * raccourci échouait EN SILENCE dès que le champ est enveloppé (un curseur et sa valeur dans un
 * `<div>`) : « Taille réelle », « Longueur du mur », « Intensité »… avaient une traduction
 * écrite, jamais appliquée. On prend donc, dans l'ordre : un `<label for>`, l'élément qui précède
 * le champ, puis, en remontant au plus trois enveloppes, un `<label>` qui précède l'enveloppe.
 */
export function etiquetteDuChamp(champ){
  if (!champ) return null;
  if (champ.id && typeof document !== 'undefined') {
    const pour = document.querySelector(`label[for="${champ.id}"]`);
    if (pour) return pour;
  }
  if (champ.previousElementSibling) return champ.previousElementSibling;
  let el = champ.parentElement;
  for (let k = 0; k < 3 && el; k++, el = el.parentElement) {
    const avant = el.previousElementSibling;
    if (avant) return avant.tagName === 'LABEL' ? avant : null;
  }
  return null;
}

// ══════════════════════════════════════════════════════════════════════════════
// i18n APPLICATION FUNCTIONS
// ══════════════════════════════════════════════════════════════════════════════

// Plain text: replaces the targeted element's .textContent.
// LA GARDE `null` VIT DANS CES TROIS FONCTIONS, ET NON DANS LES BOUCLES QUI LES APPELLENT.
//
// `null` veut dire « cette entrée ne porte pas de texte » : soit c'est un bouton-ICÔNE dont le
// libellé va sur un attribut, soit c'est un marqueur délibéré (`#themeSelect`). Dans les deux cas,
// écrire quand même compose ' ' + null et le mot « null » apparaît dans l'interface. C'est arrivé
// sur le crayon de la fiche d'un Modèle importé, signalé à l'usage (#371).
//
// La garde était dans les boucles, et seulement dans DEUX des quatre. La mettre ici la rend
// impossible à oublier en ajoutant une table, et protège aussi tout appel direct.
export function applyTextEntry(el, en, fr, lang){
  if (!el || en === null) return;
  el.textContent = lang === 'en' ? en : fr;
}

export function setLeadingText(el, en, fr, lang){
  if (!el || en === null) return;
  const text = (lang === 'en' ? en : fr) + ' ';
  if (el.firstChild && el.firstChild.nodeType === 3) el.firstChild.textContent = text;
  else el.insertBefore(document.createTextNode(text), el.firstChild);
}

export function setTrailingText(el, en, fr, lang){
  if (!el || en === null) return;
  const text = ' ' + (lang === 'en' ? en : fr);
  if (el.lastChild && el.lastChild.nodeType === 3) el.lastChild.textContent = text;
  else el.appendChild(document.createTextNode(text));
}

export function applyI18n(lang){
  I18N_TEXT.forEach(entry => {
    const [sel, en, fr, attr, attrEn, attrFr] = entry;
    document.querySelectorAll(sel).forEach(el => {
      if (attr) { el.setAttribute(attr, lang === 'en' ? attrEn : attrFr); }
      else { applyTextEntry(el, en, fr, lang); }
    });
  });
  I18N_TRAILING.forEach(([sel, en, fr]) => {
    document.querySelectorAll(sel).forEach(el => setTrailingText(el, en, fr, lang));
  });
  I18N_LEADING.forEach(([sel, en, fr]) => {
    document.querySelectorAll(sel).forEach(el => setLeadingText(el, en, fr, lang));
  });
  I18N_MODALS.forEach(([sel, en, fr]) => {
    document.querySelectorAll(sel).forEach(el => applyTextEntry(el, en, fr, lang));
  });
  I18N_PREV_LABEL.forEach(([id, en, fr]) => {
    applyTextEntry(etiquetteDuChamp(document.getElementById(id)), en, fr, lang);
  });
  I18N_CASES.forEach(([id, en, fr]) => {
    const caseACocher = document.getElementById(id);
    if (caseACocher && caseACocher.parentElement) setTrailingText(caseACocher.parentElement, en, fr, lang);
  });
  I18N_AVANT_NOMBRE.forEach(([sel, en, fr]) => {
    document.querySelectorAll(sel).forEach(el => {
      if (el.firstChild && el.firstChild.nodeType === 3) el.firstChild.textContent = lang === 'en' ? en : fr;
    });
  });
  const badgesCb = document.getElementById('exportShowPanelBadgesCheckbox');
  // "Export" label: no id of its own, found via the parent of the checkbox that follows it.
  if (badgesCb && badgesCb.parentElement && badgesCb.parentElement.previousElementSibling) {
    applyTextEntry(badgesCb.parentElement.previousElementSibling, 'Export', 'Exportation', lang);
  }
  applyI18nModalSectionTitles(lang);
  applyI18nHelpManual(lang);
  // ⚠️ LE LIBELLÉ DE HAUTEUR DIT AUTRE CHOSE SUR UNE LUMIÈRE, ET LA BOUCLE CI-DESSUS VIENT DE LE
  // RÉÉCRIRE (#421c). `I18N_PREV_LABEL` pose « Hauteur (m) » sur l'étiquette de `objectHeightInput`
  // sans savoir quel Élément la fiche montre ; sur une source, ce champ est le DIAMÈTRE DE LA
  // SPHÈRE. Changer de langue avec une fiche de Lumière ouverte aurait donc rendu l'étiquette
  // fausse, en silence, jusqu'à la prochaine réouverture.
  //
  // ⚠️ LE SIGNAL EST LA SECTION « Luminosité » VISIBLE, et non un second test « est-ce une
  // Lumière ». Cette section n'est montrée que pour une source, par la table de #421a : s'en servir
  // ici réutilise un état existant au lieu d'en créer un qui pourrait le contredire.
  const sectionLum = document.querySelector('#objectModal [data-section="luminosite"]');
  const etiquetteHauteur = document.getElementById('objectHeightLabel');
  if (sectionLum && etiquetteHauteur && sectionLum.style.display !== 'none') {
    etiquetteHauteur.textContent = LIBELLE_TAILLE_LUMIERE[lang === 'en' ? 'en' : 'fr'];
  }
  refreshDynamicI18nTexts(lang);
}

// Sub-section titles of the Persona/Object modals (".modal-section-title"), located by their
// order of appearance in each modal rather than by a dedicated id (they don't have one,
// except for #objectPosLabel which is updated dynamically elsewhere anyway).
export function applyI18nModalSectionTitles(lang){
  // Titres appariés par CLÉ (`data-section`), plus par rang. Le rang avait déjà décalé tout le
  // Manuel d'un cran le jour où une section y a été ajoutée d'un seul côté ; ici, la même clé sert
  // en plus à `resetModalSections`, qui décide quelles sections s'ouvrent, deux mécanismes qui ne
  // peuvent plus se contredire.
  const titres = {
    principal:   ['Main characteristics', 'Caractéristiques principales'],
    position:    ['Position', 'Position'],
    orientation: ['Orientation', 'Orientation'],
    modele:      ['3D model', 'Modèle 3D'],
    apercu:      ['Preview', 'Aperçu'],
    // Propre aux Lumières (#421b) : la section n'existe dans la modale que pour une source, mais
    // son titre se traduit comme les autres — la table des titres ne sait pas qui est affiché.
    luminosite:  ['Brightness', 'Luminosité'],
  };
  document.querySelectorAll('#descModal .modal-section, #objectModal .modal-section').forEach(sec => {
    const paire = titres[sec.dataset.section];
    const el = paire && sec.querySelector('.modal-section-title');
    if (el) el.textContent = lang === 'en' ? paire[0] : paire[1];
  });
}

// Le manuel est apparié par CLÉ (data-help sur le <details>), et ses paragraphes sont RENDUS
// depuis les tables, deux changements qui corrigent le même défaut, par ses deux bouts.
//
// L'appariement se faisait par rang d'apparition. Le groupe « Scènes » a été ajouté au HTML sans
// entrée correspondante dans les tables, et tout ce qui suivait s'est décalé : la section Scènes
// s'intitulait « Projet » et affichait le texte du Projet, Projet montrait celui des Tomes, les
// Tomes celui des Raccourcis, et les Raccourcis n'étaient plus traduits. Dans les deux langues, en
// silence. Un rang manquant ne laisse pas de trou : il prend la place du suivant.
//
// Les paragraphes, eux, étaient appariés un à un avec des <p> écrits en dur. Les deux listes ont
// divergé dans les deux sens : dix paragraphes sur les Personnages, dont toute la documentation de
// l'éditeur, n'avaient pas de <p> pour les recevoir et n'atteignaient jamais l'écran, tandis que
// des <p> sans entrée gardaient leur français en dur jusqu'en anglais. Les générer supprime la
// seconde liste, donc la possibilité même de l'écart.
//
// ⚠️ CETTE FONCTION NE RÈGLE PLUS QUE LES TITRES. Les paragraphes s'affichent désormais dans une
// modale, rendue à l'ouverture depuis la même table (cf. openHelpModal). Continuer à les injecter
// ici en aurait fait une seconde copie, invisible, mais bien là, et prête à diverger le jour où
// l'une des deux serait modifiée seule.
export function applyI18nHelpManual(lang){
  const data = lang === 'en' ? HELP_MANUAL_EN : HELP_MANUAL_FR;
  const groups = document.querySelectorAll('#sideHelpSection .help-group');
  groups.forEach((group) => {
    const d = data.find(g => g.id === group.dataset.help);
    // Pas d'entrée : on laisse le groupe tel quel plutôt que de lui donner le contenu d'un autre.
    // Visiblement vide vaut mieux qu'à tort rempli, et tests/i18n.test.mjs refuse ce cas.
    if (!d) return;
    const titre = group.querySelector('.help-group-title');
    if (titre) titre.textContent = d.title;
  });
  const helpMenuTitle = document.querySelector('#helpMenuHeader .menu-title');
  if (helpMenuTitle) helpMenuTitle.textContent = lang === 'en' ? 'User manual' : "Manuel d'utilisation";
}

// Text dynamically generated by JS: refreshed on every call to applyI18n.
// updateSidePanel / renderTree are injected via setI18nCallbacks to avoid a circular dependency.
export function refreshDynamicI18nTexts(lang){
  updateLastSavedIndicator();
  // updateSidePanel() relies on a Project already being loaded (S.tomes/pages): on the very
  // first call to applyI18n (before initStartupProject), that isn't the case yet, silently ignored.
  try { if (_updateSidePanel && hasCurrentVolume()) _updateSidePanel(); } catch (err) { /* project not loaded yet */ }
  // renderTree() regenerates the Volumes/Pages list in the left-hand menu.
  try { if (_renderTree && hasCurrentVolume()) _renderTree(); } catch (err) { /* project not loaded yet */ }
}

// Stacking-rank text ("X / Y (frontmost/backmost/middle)"), used for Panels and Bubbles in
// updateSidePanel(), language-aware via S.appLang.
export function stackRankLabel(rank, total){
  if (S.appLang === 'en') return rank === total ? 'frontmost' : rank === 1 ? 'backmost' : 'middle';
  return rank === total ? 'la plus en avant' : rank === 1 ? 'la plus en arrière' : 'au milieu';
}

// Placeholder text when a Panel has no description (cf. drawPanelList()/exportPage()).
export function noDescriptionLabel(){
  return S.appLang === 'en' ? '(no description)' : '(sans description)';
}
