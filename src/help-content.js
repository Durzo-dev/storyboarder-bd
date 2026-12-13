/**
 * @file help-content.js
 * Built-in help manual content (EN / FR) displayed in the Help panel.
 * Also contains the list of BD fonts to preload.
 *
 * Exported by: src/help-content.js
 * Consumed by: src/app.js
 */

import { POLICES_DAFONT } from './polices-dafont.js';

// Manuel d'utilisation (#sideHelpSection) : un groupe par bouton de section, chacun avec un titre
// et ses paragraphes, traduit intégralement sur demande utilisateur ("Tout traduire, y compris le
// Manuel d'utilisation").
//
// Le panneau latéral n'affiche que les TITRES ; les paragraphes sont rendus dans #helpModal à
// l'ouverture (cf. sectionDuManuel, en bas de ce fichier). Ils ne sont donc écrits qu'ici.
//
// Chaque entrée porte un `id`, qui doit correspondre à l'attribut data-help du bouton de section.
//
// L'appariement se faisait auparavant par RANG d'apparition, « ordre stable, jamais réordonné ».
// L'ordre l'est bien resté ; c'est la LISTE qui a bougé. Le groupe « Scènes » a été ajouté au HTML
// sans entrée ici, et tout ce qui suivait s'est décalé d'un cran : la section Scènes s'intitulait
// « Projet » et affichait le texte du Projet, Projet affichait celui des Tomes, les Tomes celui des
// Raccourcis, et les Raccourcis n'étaient plus traduits du tout. En français comme en anglais, et
// sans que rien ne le signale, un rang manquant ne manque pas, il vole celui du voisin.
//
// Avec une clé, une entrée absente est absente : elle ne peut plus emprunter le contenu d'une
// autre. C'est aussi ce que vérifie tests/i18n.test.mjs, qui refuse tout groupe HTML sans entrée
// correspondante dans les deux langues.
//
// Les paragraphes sont RENDUS à partir de ces tables (cf. applyI18nHelpManual) : le HTML n'en
// contient plus aucun. Deux listes de paragraphes à tenir en accord, c'était la seconde moitié du
// même défaut, dix paragraphes sur les Personnages étaient écrits ici et n'atteignaient jamais
// l'écran, faute de <p> pour les recevoir.
export const HELP_MANUAL_EN = [
  { id: 'projet', title: 'Project', paragraphs: [
    'A Project groups together all Volumes, Pages and Panels. Its name is shown at the top of the left-hand menu ("Project" by default); click it to open the Project dialog.',
    '"New project" starts from a blank Volume and offers to choose a .json file to save it to.',
    '"Load an existing project" opens a previously saved .json file.',
    '"Save project" writes the current state to the chosen .json file (or offers to download it if no file has been chosen yet, or if the browser does not allow writing to it directly).',
    '"Delete project" erases its .json file from disk, FOR GOOD: there is no bin and no undo. You must type DELETE in capitals for the button to become active. Your imported models and their mappings are shared by every project and are never touched.',
    'Once a .json file has been chosen, the Project is saved automatically every minute if it has been modified.',
    'If there are unsaved changes, a confirmation is shown when closing the application.',
    'Loading, saving and autosaving require the Storyboarder BD application (launched via its shortcut or executable); they do not work if index.html is opened directly in a regular browser.',
    'The application reopens at the size and place where you left it (at its default size if that screen is no longer connected).',
    'Everything the application displays is bundled with it, fonts included: a page exported as PNG looks exactly the same online and offline.',
    'Settings (General, Projects, 3D) offer a dark or light theme, "Increased contrast" and four interface sizes, without touching your Pages.',
    '"Pages kept in memory" keeps the pages you leave ready, without redrawing their panels when you return; at zero, only the page on screen is kept.',
    '"Don\'t show this message again", on some confirmations, lets them go through; the General tab shows them again.',
    'The 3D rotation and panning speeds set the left and right click everywhere; the object rotation speed, turning an Element, a joint or a building element.',
  ]},
  { id: 'maj', title: 'Updates', paragraphs: [
    'When a newer version is published, an "Update" button appears next to the version number. It shows what is new and the download size; the application saves your Project, installs the update and restarts.',
    'A required update opens the application on a full screen, with no menus, until it is installed.',
    'The application works offline for up to 14 days in a row. Beyond that, and on the very first launch, it asks for a connection to check that no required update is waiting. Your Projects are never affected.',
  ]},
  { id: 'ressources', title: 'Missing files', paragraphs: [
    'Imported 3D models, panel images and added fonts are not stored inside the Project file, but in the Modeles, Images and Polices folders of the Projects folder chosen in Settings. By default, that folder is Documents\\Storyboarder BD\\Projets, out of reach of updates.',
    'If an opened Project uses files missing from those folders, a window says so: how many, where the application looked, and how to fix it. Most often, choosing the right Projects folder in Settings is enough: the files come back right away.',
  ]},
  { id: 'raccourcis', title: 'Keyboard shortcuts', paragraphs: [
    '[ / ]: navigate between panels and speech bubbles on the page (by reading order); when a bubble is reached, its text field is automatically focused.',
    'Tab / Shift+Tab: navigate between Elements within a panel (next/previous).',
    'Enter: open the dialog for the selected Element or panel.',
    'Escape: closes the frontmost dialog, and only that one, opening nothing behind it. With no dialog open, it goes up one level (selects the parent panel if an Element is active).',
    'C: toggle Camera mode on the selected panel.',
    'E: open or close the Model editor. On a character or an articulated imported model, it opens that Element\u2019s dialog then the editor, so that \u201cApply\u201d has somewhere to go; with nothing selected, it opens on the built-in character.',
    'F: centre the panel\u2019s 3D view on the selected Element. A second press returns to the previous framing.',
    'Ctrl+[ / Ctrl+]: previous / next page. It wraps around within the volume, from the last page back to the first.',
    'F1: show or hide the user manual, like the \u201c?\u201d button. Its sections are grouped; the search field finds the words you type and highlights them.',
    'T: toggle between perspective and top-down view (Scene editor only).',
    'B: open or close the model library, where you left it during the session; after a restart, it starts afresh.',
    'H / P: open or close the Building editor / the fonts.',
    'In the Reader: ← → turn the pages (in manga, left moves forward), Home / End go to the first / last page, Space starts or stops automatic scrolling, F toggles full screen, Esc leaves full screen then the Reader.',
    '↑ ↓ ← → or W A S D (in Camera mode): pan the camera sideways and vertically.',
    'Delete: delete the selected Element.',
    'Ctrl+Z: undo the last action. The history keeps the last 50.',
    'Ctrl+S: save the project.',
    'Ctrl+, : open Settings, like the gear button.',
  ]},
  { id: 'tomes', title: 'Volumes & pages', paragraphs: [
    '"New volume" and "Add a page" in the left-hand menu.',
    'Right-click a volume or a chapter → "Read" opens the Reader in place of the page: click the left or right edge, or use the arrow keys, to turn pages; Space starts or stops automatic scrolling, F goes full screen, Esc leaves.',
    'The Reader menu, on the right: one or two pages, reading to the right or to the left (manga), first page on the left or right (a blank page fills the gap), book view (pages that turn) or flat, automatic scrolling and its speed, guided view panel by panel, thumbnail strip, whole page or fit width, background.',
    'Chapters are optional: "Add a chapter" in an expanded volume, then drag pages onto it. A chapter folds with a click, reorders by dragging, and its right-click menu renames, exports or deletes it (its pages are kept). Page numbering stays continuous across the volume.',
    'Right-click a volume or a page to export it as PNG or delete it.',
    'An exported page lists under its image the credits of the 3D models downloaded from the library that can be seen in its panels: title, author, license, source and links. The licenses require it, so it is always there.',
    'Expand a volume in the left-hand menu to change its format. The formats belong to the project, shared by all its volumes: "Manage formats…" at the bottom of the list creates one (name, width, height, in mm or px), renames one, or deletes one that no volume uses. A format\'s dimensions cannot be changed, since the panels of its volumes would move.',
    'Select a page to set its "Background" on the right: "Page color" is the colour of the paper under the panels. It belongs to the page, not to the volume, so each page can have its own.',
  ]},
  { id: 'cases', title: 'Panels', paragraphs: [
    'Right-click an empty area of the page, then "Create a panel".',
    'Select a panel to view/edit its description and the list of its Elements on the right. Those not visible in the panel, out of frame or hidden behind something else, are grouped at the bottom, under "Not visible", where they stay selectable.',
    'Drag a corner to give it an oblique shape, or a side to move it while keeping it straight (automatic right-angle snapping).',
    'Right-click a panel → "Bring forward"/"Send backward" to change its stacking order relative to the other panels on the page: when panels overlap, the one in front is drawn on top of the others. Its rank is shown in the "Stacking order" section on the right when several panels are present.',
    'Clicking outside the page canvas (in an empty area with no panel or bubble) deselects the active panel.',
    'The "Dimensions" section gives the length of each side of the panel in millimetres, worked out from the page format. It is read, not typed: a panel is resized by dragging its sides or its corners.',
    'The "Border" section drives the panel outline: the "Show border" tick, its thickness (Thin, Medium, Thick) and its colour. Unticking leaves the panel with no outline at all.',
    'Right-click an empty area of the page → "Import a page" turns an image of an already drawn page into a new page, its panels detected. Correct them on the page: drag a panel or a corner, right-click to add one, Delete, Esc to finish.',
    'Nothing else in it can be edited: hold the right button to move the image, set the zoom in the page menu, where each panel\'s description is typed. Its "Detected panels" section returns to correcting them.',
  ]},
  { id: 'images', title: 'Panel images', paragraphs: [
    'Right-click a panel → "Insert an image" to place a drawing or a photo there instead of the 3D scene. PNG, JPG and WebP are accepted; the image is cropped and centred to fill the panel.',
    'A panel cannot have both: one holding Elements is not offered an image, empty it first; one showing an image offers no Elements, no Scene and no model.',
    'The Image section on the right names the file, changes it or removes it. Removing DETACHES the image, without asking and without deleting the file. Ctrl+Z brings it back.',
    'Right-click a panel → "Move the image", or the button in the Framing section, to reframe it: drag with the left button. Escape, or a click anywhere outside the panel, ends it. Releasing the button does not: you can adjust several times.',
    'Quicker: hold the RIGHT button down on a selected panel and drag. The menu still opens on a right-click that does not move.',
    'The image cannot be pulled past its own edge, so no white band ever appears. The axis that exactly fits the panel has no slack, and does not move.',
    'The Framing section zooms in, from 1x (the covering fit) up to 4x: use its slider, or the mouse wheel over a selected panel. It does not go below 1x, which would stop the image from filling the panel. Zooming also frees the axis that had no slack.',
    '"Recentre" puts the framing back to its original state. It only appears once you have moved or zoomed the image, and it does not remove it.',
    'Files are copied into an "Images" folder next to your projects, shared by all of them. One moved or deleted outside shows "Image not found", and the panel recovers if it comes back.',
    'The "Images" section of the left menu lists the files on disk, grouped into used in Panels and unused, both foldable by their title. Other projects are not checked.',
    'Under a used image, click a panel to go straight to it.',
    'Right-click an image → "Rename the file…" or "Delete from disk". Renaming updates the panels of the OPEN project and its undo history. Deleting does not empty the panels: they show "Image not found".',
  ]},
  { id: 'bulles', title: 'Speech bubbles', paragraphs: [
    'Right-click an empty spot on the page, then "Create a speech bubble". Right-click a Bubble to raise it, lower it or delete it.',
    'Eight shapes: Oval, Straight-sided oval, Rounded rectangle, Sharp rectangle, Octagon, Star, Shield and Blot. Text wraps on the shape\'s usable area, not its bounding box: a Star holds fewer words. The Sharp rectangle is the caption box, for narration, and is therefore born without a tail.',
    'Five tails: Triangle, Lightning, Curved, Circles or None. Drag the tail to move it around the outline and lengthen it. "Flip the tail", below the list, leans the Curved tail the other way; the others have no reverse side.',
    '"Bubble look" sets the inner padding, the fill colour and opacity, and the texture: its square opens the texture library on the "Speech bubble" tag (old paper, ice, lava, starry night); untick it to pick any texture. A texture suggests its own tint until a colour is picked. At 0% opacity only the outline and the text remain.',
    'The Bubble has its own "Border" section, separate from a Panel\'s: visibility, width, colour, pattern (Solid, Dotted, Dashed, Thorns) and regularity (Clean, or Shaky for a hand-drawn outline). Hiding the border hides those settings.',
    'The "Text" section sets the font, size and colour of the letters, plus an outline that draws a halo behind them so they stay legible on a dark or busy background.',
    'Sixty-five fonts, each with its uses: dialogue, handwriting, shouts, sound effects, robot voice, narration, typewriter, horror. Hover one in the list to see its use. B and I, under the list, set bold and italic; marked ~ when the font lacks the style and it is simulated.',
  ]},
  { id: 'style', title: 'Bubble styles', paragraphs: [
    'The "Style" section, between "Border" and "Text", keeps a Bubble\'s look under a name so you can reapply it elsewhere. "Save" asks for that name.',
    'A style keeps everything that makes the look, text settings included. It keeps neither the text itself, nor the position, size, stacking order, nor the tail\'s angle and length.',
    'The "Saved styles" menu appears as soon as a first style exists. Picking an entry applies it to the selected Bubble, and Ctrl+Z steps back.',
    'When the Bubble already matches a style, "Save" gives way to "Rename" and "Delete". Deleting a style touches no Bubble: those that used it keep their look.',
    'Styles are stored with the Application settings: they follow you from one Project to the next, but do not travel with a file you send.',
  ]},
  { id: 'fusion', title: 'Merged bubbles', paragraphs: [
    'Two Bubbles can be merged into one. Tick "Mergeable bubble" on both, unticked by default, then bring one against the other: a broken outline announces the pair, and a question is asked on release.',
    'A merged Bubble keeps one text area per lobe and takes on the look of the one you moved. Its lobes still move and resize, but never far enough to come apart. "Separate the bubbles", under "Mergeable bubble", detaches them.',
    'Deleting a merged Bubble separates its whole group, each one recovering the look it had before the merge. A question says so first, and a single Ctrl+Z undoes the lot.',
  ]},
  { id: 'polices', title: 'Fonts', paragraphs: [
    'The Aa button at the top, right of the model library, opens "My fonts": the ten built-in fonts, then yours, as a thumbnail grid or a list, with a filter by use.',
    'Uses work like model tags: set them on a font from its details, create, rename or delete them there or in the filter.',
    'Click a font to see all its characters, try a sentence of your own in its four styles, and read its licence. A style marked ~ is simulated: the font does not have it.',
    '"Search online" opens the font store: search, filter by category, "Complete only" for real bold and italic, then "Add to my fonts". A tick marks the fonts you already have.',
    'The "Import a font" card, first in the grid, takes a .ttf, .otf, .woff or .woff2 file. Its name is the one the font gives itself; the files of one family (Regular, Bold, Italic) make a single font. Your fonts appear under "My fonts" in a bubble\'s font list.',
    'Right-click one of your fonts to rename or delete it. Renaming changes no project: bubbles that used the old name follow.',
    'Check that you are allowed to use a font: the window shows the licence it declares, and warns when it calls itself restricted.',
  ]},
  { id: 'scenes', title: 'Scenes', paragraphs: [
    'Scenes let you compose a reusable 3D set (Walls, Furniture, Characters, Roads, Buildings…) and load it into any Panel of a page.',
    'Create or open a Scene from the "Scenes" menu at the top. The Scene editor shows a full-frame canvas; its Elements are placed, oriented and resized exactly as in a normal panel.',
    'A Scene has no Camera mode: hold the left button in an empty spot to turn the view (around the selected Element, if any), the right button to move it, the wheel to zoom when no Element is selected.',
    'A click without dragging still selects, and a right-click still opens the menu. The 3D gizmo shows while turning; the camera settings stay under the Scene menu.',
    'To load a Scene into a panel: right-click the panel → "Load a scene" → pick the Scene. The content is copied into the panel at its real size (Characters at 1.75 m, and so on); the camera is automatically pulled back to frame the whole set.',
    'After loading, use the mouse wheel in Camera mode to zoom in on a detail. Characters and Objects added afterwards match the same scale as the rest of the Scene.',
    'Editing the source Scene after loading does not affect the panels that already embedded it: the copy is independent.',
  ]},
  { id: 'lieu_reel', title: 'Scene from a real place', paragraphs: [
    '"New scene" offers two ways: "Manual creation" (an empty Scene) or "From an existing place", which builds it from OpenStreetMap.',
    'For a place, search a town or an address, or click on the map, choose the zone (100 to 400 m), then "Create the scene". A bar shows the progress and the steps.',
    'Buildings, roads, pavements, paths, walls, grounds, trees, street lamps, signs, benches, fountains, bollards, litter bins, bus shelters, crosses, calvaries, wind turbines, relay masts and bell towers come with their places, and the relief too. The windows are generated: the facades are inspired by the place, not surveyed.',
    'A café with seats outside gets its terrace (tables, chairs, parasols), one set in the list of Elements: click its header to move or delete it whole, right-click it to turn it or take it apart.',
    'In France the IGN also gives the buildings\' heights, roofs and materials, the woods with their species, the orchards, heaths and hedges, and the ground to the metre.',
    'The map and relief credits (OpenStreetMap, and the relief\'s source) follow the Scene into the panels that load it, and appear in the credits of the export.',
    "Once imported, your AI (Settings, AI tab) can bring the Scene closer to the real place: correct the buildings (levels, windows, doors, finishes, roofs), the grounds, the trees and objects, add objects, take textures and models from the stores, and compare with the street photos. Each change is applied at once and reviewed afterwards: see « Your AI's changes ».",
  ]},
  { id: 'revue_ia', title: 'Your AI\'s changes', paragraphs: [
    'An AI connected to Storyboarder (Settings, AI tab) can change a Scene: each of its changes is applied at once, and can be undone with Ctrl+Z like any other.',
    'A Scene the AI changed shows a blue banner at the top: « Your AI changed this Scene: 3 changes to review ». « Review » opens the list of its changes, grouped by building or object, in the order they were made.',
    'Hover a change, or reach it with Tab, to see the Scene before and after it, side by side.',
    '« Refuse » marks a change, struck through; « Keep » takes it back. The later changes to the same building are refused with it, and keeping a change keeps the earlier ones it started from. « Refuse all » and « Keep all » mark every change.',
    'Nothing is undone before « Validate »: it undoes the refused changes at once, deletes the downloads nothing uses any more, and closes the review. Closing the window without validating keeps the marks.',
  ]},
  { id: 'camera', title: 'Camera', paragraphs: [
    'Right-click a panel → "Camera" (only visible if the panel already contains at least one Element) to switch to Camera mode and show the 3D gizmo.',
    'In Camera mode: drag with the left button on the panel to orient the view, with the right button to move it, the wheel to move forward/backward, and the right-hand menu shows the 3D axes (click Y or X to turn around it only), the two angles and the rotation centre.',
    'Rotation pivots around whatever sits at the centre of the panel: the rotation centre re-anchors itself onto the first Element aimed at (or onto the Ground) at the start of every drag, without the image moving. Without this, repeated zooming could leave the centre stranded behind in empty space, making the whole scene appear to slide on the slightest rotation.',
    'The arrow keys, or W/A/S/D, pan the camera sideways and vertically (Camera mode only, outside a text field).',
    'The F key centres the panel\u2019s view on the selected Element; a second press returns to the previous framing. In Camera mode, the selected Element becomes the permanent centre of rotation.',
    'Keyboard shortcut C (outside a text field, with a panel selected) to toggle Camera mode. In the Scene editor, the T key switches between perspective and top-down view.',
  ]},
  // ⚠️ CETTE SECTION EST PLEINE À 94 % : 1870 caractères sur 2000 en français, mesurés. La dette
  // annoncée en #420g a été payée en #421z, par la première des deux issues prévues — ÉLAGUER la
  // prose existante — et sans toucher au seuil.
  //
  // CE QUI EST PARTI, ET LE CRITÈRE QUI A SERVI : trois passages qui JUSTIFIAIENT au lieu de
  // DÉCRIRE. « c'est exactement l'éclairage que l'application a toujours eu, une Case dessinée avant
  // garde son aspect » rassurait sur une migration ; « c'est ce qui permet à Nuit d'être une vraie
  // nuit » défendait un choix de conception. Ces phrases ont leur place dans docs/, pas dans un
  // manuel : le lecteur d'ici cherche à FAIRE quelque chose. Aucun comportement n'a été retiré.
  //
  // ⚠️ ET LA SECONDE ISSUE A ÉTÉ PRISE EN #429, exactement là où #421z l'annonçait : « c'est elle
  // qu'il faudra prendre au prochain ajout ». Une phrase sur le ciel a porté la section à 2 042
  // caractères, et les sources posées sont parties dans une section « Sources de lumière » à elles.
  // La prévision était juste, y compris sur le moment — ce qui vaut d'être noté, parce que la
  // tentation, au moment venu, est toujours de monter le seuil plutôt que d'appliquer le plan écrit.
  //
  // Ce qu'il ne faut toujours pas faire est monter ce seuil, qui existe pour que le manuel reste un
  // manuel.
  // Cf. docs/en/positioned-lights.md pour ce que ces sources sont.
  { id: 'lumiere', title: 'Light', paragraphs: [
    'The "Light" section of the right-hand menu drives the sun of the selected Panel. Three modes: Day, Night and Custom. Day is the default, and it is the application’s original lighting.',
    'In Custom, a dome shows where the light comes from. Click and drag on it to move the sun over the vault; hold the right button and drag to turn the view, which changes nothing to the setting. The N, E, S and W marks on the base are those of the Panel: North goes away from you, South comes towards you.',
    'Still in Custom, the colour and the intensity sit under the dome. Intensity drives the sun and the ambient light together: at 0 % the Panel is black, at 100 % you get the original lighting back.',
    'The Panel\u2019s sky follows the mode: a day sky with clouds in Day, a starry night with its moon in Night, and in Custom the light\u2019s colour. The sun or the moon is drawn where the light comes from. There is nothing to set for this.',
    'The Reset button at the bottom of the section puts the Panel back to Day and to its starting values.',
    'Lighting is set per Panel, and a Scene’s locked page is one: it has its own Light section. Loading a Scene into a Panel copies its lighting, just as its Elements; the two are independent afterwards.',
  ]},
  { id: 'sources', title: 'Light sources', paragraphs: [
    'Right-click a Panel → "Add" → "Light" places a source in the Scene. A glowing sphere appears and lights the Panel, on top of the sun. You move it like any Element: the mouse for height and width, the wheel for depth.',
    'Unlike other Elements, a source is not snapped to the ground: it floats at whatever height you want, without going below it. It sits at the top of the Elements list, in a block of its own.',
    'Double-click a source to open its dialog, where the "Brightness" section sets its colour, intensity and range. A range of 0 means "unlimited"; beyond a finite range, the light no longer carries at all. In the Preview, "Invisible in the 3D scene" turns the source off, whereas "Show the sphere" only hides the marker and leaves the light shining.',
  ]},
  { id: 'ombres', title: 'Cast shadows', paragraphs: [
    'The "Cast shadows" box, in the Light section of the right-hand menu, makes a Panel\u2019s Elements cast shadows on the ground and on each other.',
    'It is off by default: every page you have already drawn keeps its look to the pixel. Turning shadows on is an explicit act, panel by panel.',
    'Two switches, and they are hierarchical: the Panel decides that there ARE shadows, each light decides whether it takes part. The sun always takes part.',
    'A placed source takes part only if "Casts a shadow" is ticked in its own dialog. Ticked on a Panel whose shadows are off, that box does nothing \u2014 a hint below it says so.',
    'That box starts unticked because a source\u2019s shadow is costly: it is rendered six times per frame, once per direction. Ticking a fourth one may freeze the application for a second, the first time. The sun\u2019s shadow is nearly free.',
    'Shadows carry to four times the distance of what the Panel is aimed at, which covers a back wall or a street. Pulling back coarsens them in steps, so they stay still while you zoom rather than crawling.',
    'Paths, roads and terrain zones receive shadows but never cast any: they are flat drawings laid on the ground.',
  ]},
  { id: 'objets', title: 'Objects & scenery', paragraphs: [
    'Right-click a panel → "Add" groups all the categories: Vehicles, Furniture, Plants, Animals, Garden, Town… Walls, doors, windows and rooms are built in the Building editor ("Create a building" in a panel or a Scene).',
    'Double-click an object to adjust its rotations and size, and its colour when it takes one (a car, a piece of furniture, a parasol; a tree or a stone keeps its own). Hold the right button on the selected character or object to turn it (Ctrl: by 15°, Alt: free, Shift: finer); R: a quarter turn.',
    'Right after adding, Cancel (or Escape) in the dialog deletes the Element: it is only kept if you save. Once saved, cancelling merely closes the dialog.',
    'Mouse wheel over a selected character or object to move it closer or further away. It looks bigger or smaller, but its real size does not change.',
    'Position X/Y fields in the dialog to place it precisely; disabled if the object is snapped to the ground (Position Y) or to a wall (Position X/Y).',
    'Walls and wall openings already placed in older Projects stay as they are: openings still snap to their walls.',
    'An Animal (bird, lizard, wolf, griffin, monkey) IS POSED IN THE EDITOR, opened with the pencil on its card. Its pose library is its archetype\'s, shared with imported creatures: a pose built on the built-in wolf is offered to an imported dog.',
    'If ground snapping is disabled, a "Can cross the ground" option appears in the Position section: uncheck it to keep the object above the ground plane.',
  ]},
  { id: 'personnages', title: 'Characters', paragraphs: [
    'Right-click a panel → "Add" → "Add a character".',
    'Double-click a character to set name, gender, emotion, position, hands and size.',
    'Right after adding, Cancel (or Escape) in the dialog deletes the Element: it is only kept if you save. Once saved, cancelling merely closes the dialog.',
    '3D orientation is set in the card; the joints, however, are set in the editor, opened with the pencil on the preview.',
    'Joints available: neck, head, torso, collarbones, shoulders, elbows, wrists, hips, knees and ankles: the same body an imported skeleton offers. The character has feet, so ankle movement is visible.',
    'Head and torso each have three axes: nod, turn and tilt for the head; bend, twist and side-lean for the torso.',
    'Position X/Y fields in the dialog to place it precisely within its panel; Position Y is disabled automatically if "Snapped to the ground" is checked.',
    'If ground snapping is disabled, a "Can cross the ground" option appears in the Position section: uncheck it to keep the character above the ground plane.',
  ]},
  { id: 'modeles', title: 'Imported 3D models', paragraphs: [
    'Import models made in Blender, Maya or elsewhere, in glTF format (.glb or .gltf). The format guarantees the unit (the metre), so a model arrives at its real size.',
    'Right-click a panel or a Scene → "Import a model" opens My models: click a thumbnail (model or building) to place it there, the "Import a model" tile takes a .glb from disk. Reusable set: import it into a Scene.',
    'Files are copied into a "Modeles" folder next to your projects. One moved or deleted outside the application can no longer be read: its Elements become placeholder boxes, and the library marks it "file not found".',
    '"Model library", at the top next to the version, opens "My models": your files as cards, searchable, filtered by category, by use in the open project (by Scenes, in Panels, unused) and by skeleton (joint icon: can be posed). Other projects are not checked.',
    'A model\'s details list where it is used: click a Scene or a Panel to go there ("×2": two Elements in the same place, you pick one).',
    'Right-click a model, or use the buttons of its details → "Rename the file…" (your Elements keep their names), "Delete from disk". Renaming updates the Elements of the OPEN project, its undo history and the skeleton mapping. Other projects using that model cannot be repaired from here: they will show placeholder boxes until the name is put back.',
    'Renames are remembered: opening another project that still refers to the old name offers to update it. That offer only appears on the computer where the rename happened.',
    'Above 20 m tall, the application offers to resize the model on import: it is nearly always a scale problem in the file.',
    'The first 3D Element placed in an EMPTY Panel sets its camera distance from its own height, so a small model fills the frame like a Character would. A Panel that already holds something is never re-framed.',
    'Its selection box on the Page follows the span of the model\'s own skeleton: a slim figure gets a slim box, not a square one.',
  ]},
  { id: 'store', title: 'Online models', paragraphs: [
    'Next to "My models", one tab per source of free models: Sketchfab, and Poly Haven, all in CC0 (free for any use, no credit required). Keywords, category (the same for every source), license, maximum size, sorting.',
    'Click a model for its details: author, license and what it allows, size, and "View in 3D" to look at it (left drag to turn, right drag to move, wheel to zoom), the same on every tab. Heavy models are flagged before downloading. On Poly Haven, the preview loads the model in memory without saving it: downloading it right after is instant.',
    '"Download" on a Poly Haven model puts it in your models, as a single .glb; it then appears in "My models".',
    'The arrow on the button picks the texture quality: 1k by default, 2k or 4k for a close-up. Another resolution replaces the file, and its panels follow.',
    'From Sketchfab, downloading requires an account: the "Sign in" button, at the bottom of the Sketchfab tab, opens the Sketchfab sign-in page in your browser (Storyboarder never sees your password). In a model\'s details, "Sign in and download" does both.',
    'A model you already downloaded carries a tick at the top right of its thumbnail, and its details give the file name instead of downloading it twice.',
    'Opened to pick a model (Model editor, "Import a model", "Add an element" in a building), the store starts on "My models": a thumbnail picks it. The other tabs stay: "Download" on an online model saves it and places it at once.',
    'In "My models", the category under the source opens a list to change it. "+ Tags" adds your own tags (several per model), and renames or deletes them. The "Tags" filter, next to the categories, does the same and keeps the models that have all the ticked ones.',
  ]},
  { id: 'modeles_articules', title: 'Rigged models', paragraphs: [
    'A model with a skeleton IS POSED IN THE EDITOR, opened with the pencil on its card: three sliders per drivable bone, with the mapping table below them. The card only applies a pose: it describes ONE Element, while the rest holds for the whole file.',
    'A humanoid shows its eighteen slots, THEN its other chains: fingers, twists, ponytail. Other morphologies show the CHAINS ticked in the mapping table, under the names you gave them.',
    'In the editor, click a joint point to unfold its sliders, and the other way round. Axes are the bone\'s own, so which one bends an elbow depends on the file. A creature has its own points, one per drivable bone, and drags like a character.',
    'A creature opens in the editor with ITS own joints: every figure is posed in its own language. Poses are CREATED there and nowhere else: set the sliders, name the pose, and "Save" adds it to its archetype\'s library. The card applies poses, it no longer makes them.',
    'Poses are filed BY ARCHETYPE: a quadruped only sees quadruped poses. A pose REPLACES the sliders; the resulting angles appear in them and stay adjustable. Applied to another model of the same archetype, it says what did not land.',
    'An Element keeps the model it was placed with, in its dialog as in the editor opened from it: for another model, place another Element. The editor opened on its own still lets you try any model.',
    '"Height (m)" and the "Actual size" slider are two views of the same thing and follow each other. It is the height that gets saved: type it to the centimetre, the slider is only a rounded display.',
    'Some files place a mesh far away from the body, touching no other part: a prop that would float across your Panel. Those are hidden on import, and named in the message that tells you so.',
    '"Show detached parts", in the model\'s card, brings them back. Your file is never modified: the fix belongs in the 3D software it came from.',
  ]},
  { id: 'correspondance', title: 'Mapping table', paragraphs: [
    'It says which bone in the file plays which role. Open it from the editor, at the bottom of Joint settings, or by right-clicking a model in "My models". It holds for the FILE, so for every Element wearing it, in all your projects.',
    'It starts with the MORPHOLOGY: humanoid, quadruped, winged biped, centaur, arachnid, radial, serpentine. Correct it if it is wrong, that is what the dropdown is for.',
    'Only serpentine, radial and arachnid are recognised for certain, their structure looking like nothing else. The others carry "to confirm", which blocks nothing: the model can be used straight away, and the badge stays visible until you decide.',
    'The proposal is mostly wrong when a file names its bones poorly: a quadruped whose FRONT legs are called "arm" is proposed as humanoid, and a model with numbered bones says nothing at all.',
    'Then come the slots, hips, head, arms, legs. Each row carries a badge saying where the proposal comes from: the bone name, the skeleton\'s shape, or your own choice.',
    'On any OTHER morphology the list comes from the archetype: a quadruped has a head, four legs and a tail, a centaur two arms more. Same layout, same menus, only the roles change.',
    'A limb FOLDS when the application is sure of it, and stays open when it is not. You therefore see at a glance what needs a decision, without scanning rows that are already right.',
    'Chains no role claims, such as a cerberus\'s two extra heads, fall to the bottom of the screen. Untick one to remove its sliders: it stays in the file, it simply cannot be moved. A box at the top of the list ticks or unticks them all.',
    'Clearing a name restores the one the application proposes: that is how to go back. Only your own choices are kept in the file, the rest is recomputed each time.',
    'A file you have already set up, with the SAME bones, is offered at the top: taking its mapping saves redoing it, morphology included. Rows taken this way say so, and nothing is written before Save.',
  ]},
  { id: 'editeur', title: 'Model editor', paragraphs: [
    'Open the editor with the pencil button in the corner of a 3D preview, from the "Model editor" button at the top (or "Editor" in a model\'s details) to compose a pose with no target; in that case there is no "Apply" button.',
    '"Model" section: the figure posed. With no target, "My models" opens your models: a clicked thumbnail opens here.',
    'Hold the left button in an empty spot to turn, the right button to move, scroll wheel to zoom. The figure is shown facing front, without changing its orientation in the panel.',
    'Click a point to select it: the other points disappear, and the orange area shows where you can click without losing the selection. A creature only shows its archetype\'s joints, in bright blue; hovering a limb, or its chain title, reveals that chain\'s other bones in pale blue.',
    'Drag a point to adjust its joint. The orange guide shows the gesture: a double arrow to drag, a ring to turn.',
    'Only one field moves at a time, the one the panel highlights most. The scroll wheel switches from one to the next while a joint is selected; deselect to get the zoom back.',
    '"Pose" section: click a pose to apply it as a starting point, or type a name then Save to add the current one. Save stays greyed out until a joint is turned. Rename and Delete apply to any pose; the Settings dialog restores deleted built-in poses. The library is shared by all your projects.',
    'A project made with an older version may use a pose that is no longer offered: it still displays correctly, its angles being kept as a last resort.',
    '"Reset pose" returns to the pose the editor opened with. "Apply changes", the same button for every figure, sends the pose back to the dialog it came from: nothing is written there until you save. Closing without applying changes nothing.',
    'The editor covers the central area only, the left menu stays usable. Clicking a Page or a Scene leaves it, without reopening the dialog you came from.',
  ]},
  { id: 'batiments', title: 'Building editor', paragraphs: [
    'Buildings are built in their own editor, then placed in Scenes. Open it with the house button at the top or the H key, with "Create a building" when right-clicking a panel or a Scene, or with "Edit" when right-clicking a Building or a Room in the right-hand menu.',
    '"Edit" opens a COPY of the walls already drawn in the Scene: the Scene does not change. "Save to the library" stores the building with your models, in the Batiments folder next to your projects.',
    'The top view of the current level fills the editor: scroll wheel to zoom, hold the right button to move the view. The 3D preview, over it (left button: turn, right button: move, wheel: zoom), recentres the building (framing button in its bar; moving the camera turns it off). "Reframe" fits the top view.',
    'Drag the preview by its bar to anchor it to another corner. − minimises it, ⤢ (or a double-click on the bar) switches it to full screen and back. The choice is remembered.',
    'Opened with "Create a building", the editor offers "Place in the panel" (or "in the scene"): the building is placed at the centre, as an independent copy. On a placed building, "Edit" (right-click on its row) or a double-click reopens the editor with "Apply the changes".',
    '"Roof" section: the roof of the current level, over its rooms with no level above: flat (parapet, railing), single, gable or hip, with slope, overhang and covering; elements set on it (chimney).',
    'A placed building picked in "Elements": "Building display" cuts it at a level, or hides walls, ceilings and floors chosen in the editor. "Hide front walls" removes those facing the camera. Per Panel.',
    'Your buildings are listed in My models (B), in the Architecture & buildings category. Open one to see it in 3D, edit, rename or delete it. Saving a building opened from there replaces that model (you are asked first; placed copies do not change); rename it in the editor to make a new model instead.',
    'Esc or "Quit" leaves the editor (asked first if changes are unsaved).',
  ]},
  { id: 'batiments_trace', title: 'Drawing walls', paragraphs: [
    'The tools sit at the bottom centre of the top view: Wall (M) and Selection (V). The right-hand menu stays the same (Building, Levels, Rooms, Save to the library, Reframe, Quit); a section is added when needed (the opening or staircase to place or the one selected) and Controls follows the tool and the selection. Clicking the active tool again, or Esc, leaves it.',
    'Wall tool (M): click to start, then one click per corner; the chain stops on an existing corner, or with a double-click, Enter, a right-click or Esc. Ending on the middle of a wall makes a T junction. Corners join cleanly, at any angle.',
    'The angle snaps by 15°, the length to the centimetre, existing corners and alignments too (dashed guides); hold Alt to place freely. A wall that would cross another shows in red and is refused.',
    'Selection tool (V): click a wall to pick it (Del deletes it; walls have a fixed thickness), drag a corner to move it along with every wall attached to it. Ctrl+Z and Ctrl+Y undo and redo inside the editor.',
    'Rooms: every closed contour of walls is a room, named Room 1, Room 2… with its area. Drag with the Wall tool to draw a rectangular room in one go. Click a room in the Rooms list to select it; right-click it to rename or delete it. It keeps its name when its walls move.',
    'A room closed by its neighbours\' walls becomes, when deleted, an empty space (a hatched courtyard); "Make it a room again" restores it, "Delete the courtyard" removes it (this level only).',
  ]},
  { id: 'batiments_ouvertures', title: 'Doors and windows', paragraphs: [
    'Opening tool (O): choose a door, a window, a bay window or a passage in the right-hand menu, with its width, height and elevation (from the floor), one leaf, two or sliding, a solid or glazed door, a straight or arched passage. A door shows its handles on both faces, its hinges on the side it opens to.',
    'Hover over a wall: the opening sits there, centred under the mouse; it shows in red if it does not fit (too close to a corner or another opening). The wheel changes its type, a right-click its opening direction; a click places it, selects it and takes Selection. The wall is cut in the top view, like an architect\'s plan, and pierced in 3D (frame, glass, leaves).',
    'With Selection, click an opening to adjust it in the menu (changing its type takes that type\'s sizes), drag it along its wall, raise or lower it with the scroll wheel (5 cm per notch, 1 cm with Shift), flip the side or the hinge of a door, or delete it (Del).',
  ]},
  { id: 'batiments_niveaux', title: 'Building levels', paragraphs: [
    'The round buttons on the left of the top view switch level (Page Up / Page Down too); the level below shows faintly under the current one, and its walls and corners snap too, to draw a floor over the one beneath.',
    'In the right-hand menu, "Levels": rename a level, set its ceiling height (the levels above move with it), drag it to change its place in the stack, delete it (with what it holds). Four buttons: on top, add a floor (N) and duplicate the current level above (D); below, add a basement (Shift+N) and duplicate it underneath (Shift+D). ↑ / ↓ or Page Up / Down change level.',
    'If a staircase would no longer fit after such a change, a window names it with the reason, and offers to delete it to go on.',
    'A basement goes under the lowest level: the ground floor stays on the Ground, and the level above shows faintly. No roof: in a panel the Ground covers it, and opens when the building is cut at the basement.',
    'In 3D, every room is covered: by the floor of the room above, or else by a flat roof; the walls run through the slabs. The layers button of the preview cuts it at the current level, to see inside.',
  ]},
  { id: 'batiments_escaliers', title: 'Staircases', paragraphs: [
    'Stairs tool (S): straight, L-shaped or U-shaped, with its width, the side it turns to, risers or open steps, and a rail on one side, both or none. The steps are computed from the height to climb (about 17 cm high, 24 to 30 cm deep).',
    'Click to place it: it is selected and the Selection tool is taken. Drag from the foot to orient it (by 15°); right-click turns it by 90°, the wheel changes its type (Ctrl + wheel zooms). It links the current level to the one above and pierces its floor, shown dashed on the upper level. It is refused (in red) with no level above, or if it would cross a wall.',
    'It snaps to nearby walls when placed or dragged (Alt: free). With Selection, click a staircase to adjust it in the menu, drag it to move it, R to turn it by 90°, Del to delete it. A change that does not fit moves it within its room, keeping the walls it touched if it can, then letting go of one, then two; if nothing fits in the room, the button is greyed.',
  ]},
  { id: 'terrain', title: 'Terrain editor', paragraphs: [
    'The terrain editor works on a Scene: open it with the mountain button at the top (it asks which Scene; greyed out without one) or with "Edit the terrain" when right-clicking a Scene.',
    'The top view of the Scene fills it (wheel: zoom, right button held: move the view), with a 3D preview over it (left drag: turn, right drag: move, wheel: zoom). Every Element of the Scene shows, but none can be changed or moved here.',
    'Nothing reaches the Scene before "Validate" (Ctrl+Z and Ctrl+Y undo and redo inside the editor); "Quit" or Esc without validating asks first, then drops the changes.',
    'Terrain zones and paths are made here only. Zone tool (Z; right-click switches): a rectangle (once drawn, it is selected and the Selection tool is taken), a Round zone (click its centre, move away, click again; Esc cancels; selected: wheel = its size), or a Brush (drag to paint; a selected painted zone grows, Shift erases).',
    'Paths tool (T): pick the kind (right-click: next one; Steps climb the relief) and set it up below (texture, colour, sizes; wheel: width, else height); click one point per bend (the plan and the 3D preview show it as it will be); hold the click (last point), Enter or right-click to finish.',
    'Selection tool (V): click a zone or path to select it, drag to move it, right-click to turn a zone a quarter (held: it follows the mouse), Del to delete it; each tool, and a selected zone or path, gets its own menu (Esc: back to the scene menu), named after it, where everything is set up (a path: width, height, thickness, texture, colour, markings).',
    'A zone is set up right under "Selection": name, texture, colour; ground height (it raises or digs the ground under it); slope and, on a dial, the direction it rises to (an inclined plane around its centre, turning with the zone). Its edges blend into the ground.',
  ]},
  { id: 'terrain_relief', title: 'Relief and water', paragraphs: [
    'Relief tool (R): drag to paint the ground (held still, it keeps working): Raise, Dig, Flatten (to the height under the first click) or Smooth, with a size and a strength (wheel: size, right-click: next mode, Ctrl + wheel: zoom). The circle shows the brush and the height under it; brown is above the ground, blue below.',
    '"Remove all the relief" makes the Scene flat again.',
    'What stands on the ground follows the relief: Elements, paths, low walls, zones; a road or path crosses a hollow instead of sinking into it. Under a building, the ground is flattened at the height of its centre. A Scene loaded into a panel brings its relief.',
    'Pavement: a Paths kind, a paved walkway as wide as you set it, its kerb 14 cm above the street.',
    'Water: the River path (Paths tool) digs its bed and fills it, with its width and depth under "Selection". A zone with the Water texture (under "Selection") is a flat sheet at its level: whatever is dug below it is under water.',
    'In the Elements list, zones and paths sit in the "Terrain" group (it folds, like "Not visible"); right-click: "Edit" opens the terrain editor on them. They can no longer be moved or deleted on the Scene itself.',
  ]},
];

export const HELP_MANUAL_FR = [
  { id: 'projet', title: 'Projet', paragraphs: [
    'Un Projet regroupe tous les Tomes, Planches et Cases. Son nom s\'affiche en haut du menu de gauche (« Projet » par défaut) ; cliquez dessus pour ouvrir la modale Projet.',
    '« Nouveau projet » repart d\'un Tome vierge et propose de choisir un fichier .json où l\'enregistrer.',
    '« Charger un projet existant » ouvre un fichier .json précédemment enregistré.',
    '« Enregistrer le projet » écrit l\'état actuel dans le fichier .json choisi, ou propose de le télécharger si aucun n\'a encore été choisi.',
    '« Supprimer le projet » efface son fichier .json du disque, DÉFINITIVEMENT : ni corbeille ni annulation. Écrivez SUPPRIMER en majuscules pour activer le bouton. Vos modèles importés et leurs correspondances, partagés par tous vos Projets, ne sont jamais touchés.',
    'Une fois un fichier .json choisi, le Projet est sauvegardé automatiquement chaque minute s\'il a été modifié.',
    "Si des modifications n'ont pas été enregistrées, une confirmation s'affiche à la fermeture de l'application.",
    "Le chargement, l'enregistrement et la sauvegarde automatique nécessitent l'application Storyboarder BD : ils ne fonctionnent pas si index.html est ouvert dans un navigateur.",
    "L'application rouvre à la taille et à la place où vous l'avez laissée (à sa taille par défaut si cet écran n'est plus branché).",
    "Tout ce que l'application affiche est embarqué avec elle, polices comprises : une Planche exportée a le même aspect en ligne et hors ligne.",
    "La Configuration (Général, Projets, 3D) propose un thème sombre ou clair, « Contraste renforcé » et quatre tailles d'interface, sans toucher à vos Planches.",
    "« Planches en mémoire » garde prêtes les Planches quittées, sans redessiner leurs Cases au retour ; à zéro, seule la Planche affichée reste.",
    "« Ne plus afficher ce message », sur certaines confirmations, les fait passer d'office ; l'onglet Général les réaffiche.",
    "Les vitesses de rotation et de déplacement 3D règlent le clic gauche et le clic droit partout ; celle des objets, tourner un Élément, une articulation, un élément du bâtiment.",
  ]},
  { id: 'maj', title: 'Mises à jour', paragraphs: [
    "Quand une version plus récente est publiée, un bouton « Mise à jour » apparaît à côté du numéro de version. Il montre les nouveautés et le poids du téléchargement ; l'application enregistre votre Projet, installe la mise à jour et redémarre.",
    "Une mise à jour obligatoire ouvre l'application sur un écran plein, sans menus, tant qu'elle n'est pas installée.",
    "L'application fonctionne hors ligne jusqu'à 14 jours d'affilée. Au-delà, et au tout premier lancement, elle demande une connexion pour vérifier qu'aucune mise à jour obligatoire n'attend. Vos Projets ne sont jamais touchés.",
  ]},
  { id: 'ressources', title: 'Fichiers introuvables', paragraphs: [
    "Les modèles 3D, les images de Case et les polices ajoutées ne sont pas rangés dans le fichier du Projet, mais dans les dossiers Modeles, Images et Polices du dossier des Projets choisi dans la Configuration. Par défaut, ce dossier est Documents\\Storyboarder BD\\Projets, hors de portée des mises à jour.",
    "Si un Projet ouvert cite des fichiers absents de ces dossiers, une fenêtre le signale : combien, où l'application a cherché, et comment corriger. Le plus souvent, il suffit de choisir le bon dossier des Projets dans la Configuration : les fichiers reviennent aussitôt.",
  ]},
  { id: 'raccourcis', title: 'Raccourcis clavier', paragraphs: [
    "[ / ] : naviguer entre les Cases et les Bulles de la Planche (dans l'ordre de lecture) ; quand une Bulle est atteinte, le focus est mis automatiquement sur son champ texte.",
    'Tab / Maj+Tab : naviguer entre les Éléments d\'une Case (suivant/précédent).',
    "Entrée : ouvrir la modale de l'Élément ou de la Case sélectionnée.",
    "Échap : ferme la modale du dessus, et elle seule, sans en ouvrir aucune derrière. Sans modale ouverte, remonte au niveau supérieur (sélectionne la Case parente si un Élément est actif).",
    'C : activer/désactiver le mode Caméra sur la Case sélectionnée.',
    'E : ouvrir ou fermer l\'Éditeur de modèle. Sur un Personnage ou un Modèle importé articulé, il ouvre sa fiche puis l\'éditeur, pour qu\'« Appliquer » ait un destinataire ; sans sélection, le Personnage intégré.',
    'F : centrer la vue 3D de la Case sur l\'Élément sélectionné. Un second appui revient au cadrage précédent.',
    'Ctrl+[ / Ctrl+] : Planche précédente / suivante. Le parcours boucle dans le Tome, de la dernière Planche à la première.',
    'F1 : afficher ou masquer le Manuel d\'utilisation, comme le bouton « ? ». Ses sections sont groupées ; la recherche trouve les mots tapés et les surligne.',
    "T : basculer entre vue perspective et vue de dessus (éditeur de Scène uniquement).",
    'B : ouvrir ou fermer la bibliothèque de modèles, là où vous l\'aviez laissée pendant la session ; après un redémarrage, elle repart de zéro.',
    "H / P : ouvrir ou fermer l'Éditeur de bâtiment / les Polices.",
    "Dans le Lecteur : ← → tournent les pages (en manga, la gauche avance), Origine / Fin vont à la première / dernière page, Espace lance ou arrête le défilement automatique, F bascule le plein écran, Échap quitte le plein écran puis le Lecteur.",
    '↑ ↓ ← → ou W A S D (en mode Caméra) : translater la caméra latéralement et verticalement.',
    'Suppr : supprimer l\'Élément sélectionné.',
    'Ctrl+Z : annuler la dernière action. L\'historique en garde 50 au maximum.',
    'Ctrl+S : enregistrer le projet.',
    'Ctrl+, : ouvrir la Configuration, comme le bouton en forme d\'engrenage.',
  ]},
  { id: 'tomes', title: 'Tomes & planches', paragraphs: [
    '« Nouveau tome » et « Ajouter une planche » dans le menu de gauche.',
    "Clic droit sur un tome ou un chapitre → « Lire » ouvre le Lecteur à la place de la planche : clic sur le bord gauche ou droit, ou flèches du clavier, pour tourner les pages ; Espace lance ou arrête le défilement automatique, F passe en plein écran, Échap sort.",
    "Le menu du Lecteur, à droite : une ou deux pages, lecture vers la droite ou vers la gauche (manga), première page à gauche ou à droite (une page blanche comble le vide), vue livre (pages qui se tournent) ou à plat, défilement automatique et sa vitesse, vue guidée case par case, miniatures, page entière ou largeur, fond.",
    "Les chapitres sont facultatifs : « Ajouter un chapitre » dans un tome déplié, puis glissez-y des planches. Un chapitre se replie d'un clic, se réordonne en le glissant, et son clic droit le renomme, l'exporte ou le supprime (ses planches sont gardées). La numérotation des planches reste continue dans le tome.",
    "Clic droit sur un tome ou une planche pour l'exporter en PNG ou le supprimer.",
    "Une Planche exportée liste sous son image les crédits des modèles 3D téléchargés depuis la bibliothèque visibles dans ses Cases : titre, auteur, licence, source et liens. Les licences l'exigent, la section est donc toujours là.",
    "Dépliez un tome dans le menu de gauche pour changer son format. Les formats appartiennent au projet, partagés par tous ses tomes : « Gérer les formats… » en bas de la liste en crée un (nom, largeur, hauteur, en mm ou en px), en renomme un, ou supprime celui qu'aucun tome n'utilise. Les dimensions d'un format ne se modifient pas, les cases de ses tomes se déplaceraient.",
    "Sélectionnez une Planche pour régler son « Arrière-plan » à droite : « Couleur de la Planche » est celle du papier sous les Cases. Elle appartient à la Planche et non au Tome, chacune peut donc avoir la sienne.",
  ]},
  { id: 'cases', title: 'Cases', paragraphs: [
    'Clic droit sur un espace vide de la planche, puis « Créer une case ».',
    'Sélectionnez une case pour voir/modifier sa description et la liste de ses Éléments à droite. Ceux qui ne se voient pas dans la Case, hors du cadre ou cachés derrière autre chose, sont regroupés en bas de la liste, sous « Non visible » : ils restent sélectionnables.',
    "Faites glisser un coin pour lui donner une forme oblique, ou un côté pour le déplacer tout en le gardant droit (accrochage automatique à angle droit).",
    "Clic droit sur une case → « Avancer »/« Reculer » pour changer son ordre d'empilement par rapport aux autres Cases de la planche : en cas de chevauchement, la Case la plus avancée s'affiche par-dessus les autres. Son rang s'affiche dans la section « Niveau d'avancement » à droite quand plusieurs Cases sont présentes.",
    "Cliquer en dehors de la Planche (dans une zone sans Case ni Bulle) désélectionne la Case active.",
    "La section « Dimensions » donne la longueur de chaque côté de la Case en millimètres, calculée d'après le format de la Planche. Elle se lit, elle ne se saisit pas : une Case se redimensionne en faisant glisser ses côtés ou ses coins.",
    "La section « Bordure » commande le trait de la Case : la coche « Afficher la bordure », son épaisseur (Fine, Moyenne, Épaisse) et sa couleur. Décocher laisse la Case sans aucun contour.",
    "Clic droit dans un espace vide de la planche → « Importer une planche » fait d'une image de planche déjà dessinée une nouvelle Planche, Cases détectées. Corrigez-les sur la Planche : tirez une Case ou un coin, clic droit pour en ajouter une, Suppr, Échap pour terminer.",
    "Rien d'autre ne s'y modifie : maintenez le clic droit pour déplacer l'image, réglez le zoom dans le menu de la Planche, où se tape la description de chaque Case. Sa section « Cases détectées » ramène à leur correction.",
  ]},
  { id: 'images', title: 'Images de case', paragraphs: [
    "Clic droit sur une Case → « Insérer une image » pour y placer un dessin ou une photo à la place de la scène 3D. PNG, JPG et WebP sont acceptés ; l'image est recadrée et centrée pour remplir la Case.",
    "Une Case ne peut pas avoir les deux : celle qui contient des Éléments ne se voit pas proposer d'image, videz-la d'abord ; celle qui affiche une image n'offre ni Éléments, ni Scène, ni modèle.",
    "La section Image, à droite, nomme le fichier, le change ou le retire. Retirer DÉTACHE l'image, sans rien demander et sans supprimer le fichier. Ctrl+Z la ramène.",
    "Clic droit sur une Case → « Déplacer l'image », ou le bouton de la section Cadrage : glissez au bouton gauche. Échap, ou un clic hors de la Case, termine ; relâcher le bouton, non.",
    "Plus court : maintenez le bouton DROIT sur une Case sélectionnée et glissez. Un clic droit sans mouvement ouvre toujours le menu.",
    "L'image ne peut pas sortir de son propre bord : aucune bande blanche n'apparaît. L'axe qui tombe juste sur la Case ne bouge pas.",
    "La section Cadrage zoome de 1× (le cadrage couvrant) à 4×, par son curseur ou à la molette sur une Case sélectionnée. Zoomer libère aussi l'axe qui n'avait pas de marge.",
    "« Recentrer » remet le cadrage d'origine. Il n'apparaît qu'une fois l'image déplacée ou zoomée, et ne la retire pas.",
    "Les fichiers sont recopiés dans un dossier « Images », à côté de vos projets, partagé par tous. Déplacé ou supprimé hors de l'application, un fichier affiche « Image introuvable », et la Case redevient normale s'il revient.",
    "La section « Images » du menu de gauche liste les fichiers du disque, groupés en utilisées dans des Cases et non utilisées, repliables par leur titre. Les autres Projets ne sont pas consultés.",
    "Sous une image utilisée, cliquez une Case pour vous y rendre directement.",
    "Clic droit sur une image → « Renommer le fichier… » ou « Supprimer du disque ». Le renommage met à jour les Cases du Projet OUVERT. La suppression ne les vide pas : elles affichent « Image introuvable ».",
  ]},
  { id: 'bulles', title: 'Bulles de dialogue', paragraphs: [
    'Clic droit sur un espace vide de la planche, puis « Créer une bulle de dialogue ». Clic droit sur une Bulle pour l\'avancer, la reculer ou la supprimer.',
    "Huit formes : Ovale, Ovale à côtés droits, Rectangle arrondi, Rectangle net, Octogone, Étoile, Écu et Tache. Le texte se replie sur la zone utile de la forme et non sur son encombrement : une Étoile tient moins de mots. Le Rectangle net est le récitatif, la boîte de narration, et naît donc sans pointe.",
    "Cinq pointes : Triangle, Éclair, Courbe, Ronds ou Aucune. Faites glisser la pointe pour la déplacer autour du contour et l'allonger. « Inverser la pointe », sous la liste, renverse la pointe Courbe ; les autres n'ont pas d'envers.",
    "« Apparence de la bulle » règle l'écart intérieur, la couleur et l'opacité du fond, ainsi que sa texture : son carré ouvre les textures sur le tag « Bulle de dialogue » (vieux papier, glace, lave, nuit étoilée), à décocher pour en prendre une autre. Une texture propose sa propre teinte tant qu'aucune couleur n'a été choisie. À 0 % d'opacité, seuls le contour et le texte subsistent.",
    "La Bulle a sa propre section « Bordure », distincte de celle des Cases : affichage, épaisseur, couleur, motif (Plein, Pointillé, Tirets, Épines) et régularité (Net, ou Tremblé pour un contour tracé à la main). Masquer la bordure masque ces réglages.",
    "La section « Texte » règle la police, la taille et la couleur des lettres, ainsi qu'un contour qui dessine un halo derrière elles pour qu'elles restent lisibles sur un fond sombre ou chargé.",
    "Soixante-cinq polices, chacune avec ses usages : dialogue, écrit à la main, cris, onomatopées, voix robotique, narration, machine à écrire, horreur. Survolez-en une dans la liste pour voir son usage. G et I, sous la liste, mettent le texte en gras et en italique ; marqués ~ quand la police n'a pas la variante et qu'elle est simulée.",
  ]},
  { id: 'style', title: 'Styles de bulle', paragraphs: [
    "La section « Style », entre « Bordure » et « Texte », garde l'apparence d'une Bulle sous un nom pour la réappliquer ailleurs. « Enregistrer » demande ce nom.",
    "Un style retient tout ce qui fait l'apparence, réglages du texte compris. Il ne retient ni le texte lui-même, ni la position, ni la taille, ni le niveau d'avancement, ni l'angle et la longueur de la pointe.",
    "Le menu « Styles enregistrés » apparaît dès le premier style créé. Y choisir une entrée l'applique à la Bulle sélectionnée, et Ctrl+Z revient en arrière.",
    "Quand la Bulle porte déjà un style, « Enregistrer » cède la place à « Renommer » et « Supprimer ». Supprimer un style ne touche aucune Bulle : celles qui le portaient gardent leur apparence.",
    "Les styles sont rangés avec les réglages de l'Application : ils vous suivent d'un Projet à l'autre, mais ne voyagent pas avec un fichier que vous envoyez.",
  ]},
  { id: 'fusion', title: 'Bulles fusionnées', paragraphs: [
    "Deux Bulles peuvent être fusionnées en une seule. Cochez « Bulle fusionnable » sur les deux, décochée par défaut, puis amenez l'une contre l'autre : un contour discontinu annonce la paire, et une question est posée au relâchement.",
    "Une Bulle fusionnée garde une zone de texte par lobe et prend l'apparence de celle qu'on a déplacée. Ses lobes se déplacent et se redimensionnent encore, mais jamais assez loin pour se décoller. « Séparer les bulles », sous « Bulle fusionnable », les détache.",
    "Supprimer une Bulle fusionnée sépare tout son groupe, chacune retrouvant l'apparence qu'elle avait avant la fusion. Une question le dit d'abord, et un seul Ctrl+Z défait l'ensemble.",
  ]},
  { id: 'polices', title: "Polices d'écriture", paragraphs: [
    "Le bouton Aa, en haut, à droite de la bibliothèque de modèles, ouvre « Mes polices » : les dix intégrées, puis les vôtres, en grille de vignettes ou en liste, avec un filtre par usage.",
    "Les usages se manient comme les tags des modèles : posez-en sur une police depuis son détail, créez, renommez ou supprimez-les là ou dans le filtre.",
    "Cliquez une police pour voir tous ses caractères, essayer votre propre phrase dans ses quatre styles et lire sa licence. Un style marqué ~ est simulé : la police ne l'a pas.",
    "« Rechercher en ligne » ouvre le store de polices : recherche, filtre par catégorie, « Complètes seulement » pour un vrai gras et un vrai italique, puis « Ajouter à mes polices ». Une coche marque celles que vous avez déjà.",
    "La carte « Importer une police », en tête de la grille, prend un fichier .ttf, .otf, .woff ou .woff2. Son nom est celui que la police se donne ; les fichiers d'une même famille (Regular, Bold, Italic) n'en font qu'une. Vos polices apparaissent sous « Mes polices » dans la liste d'une Bulle.",
    "Clic droit sur une de vos polices pour la renommer ou la supprimer. Renommer ne change aucun Projet : les Bulles qui utilisaient l'ancien nom suivent.",
    "Vérifiez que vous avez le droit d'utiliser une police : la fenêtre montre la licence qu'elle déclare, et prévient quand elle se dit restreinte.",
  ]},
  { id: 'scenes', title: 'Scènes', paragraphs: [
    'Les Scènes permettent de composer un décor 3D réutilisable (Murs, Mobilier, Personnages, Routes, Bâtiments…) et de le charger dans n\'importe quelle Case d\'une Planche.',
    'Créez ou ouvrez une Scène via le menu « Scènes » en haut. L\'éditeur de Scène affiche un canevas plein cadre ; ses Éléments se placent, s\'orientent et se redimensionnent comme dans une Case normale.',
    "Une Scène n'a pas de mode Caméra : clic gauche maintenu dans le vide pour tourner la vue (autour de l'Élément sélectionné s'il y en a un), clic droit maintenu pour la déplacer, molette pour zoomer quand aucun Élément n'est sélectionné.",
    "Un clic sans glisser sélectionne toujours, un clic droit ouvre toujours le menu. Le repère 3D s'affiche pendant la rotation ; les réglages de caméra restent sous le menu de la Scène.",
    'Pour charger une Scène dans une Case : clic droit sur la Case → « Charger une scène » → choisissez la Scène. Le contenu est copié dans la Case à sa taille réelle (Personnages à 1,75 m, etc.) ; la caméra est automatiquement reculée pour englober l\'ensemble.',
    'Après chargement, molette de la souris en mode Caméra pour zoomer sur un détail. Les Personnages et Objets ajoutés ensuite s\'intègrent à la même échelle que le reste de la Scène.',
    'Modifier la Scène source après chargement n\'affecte pas les Cases qui l\'ont déjà intégrée (la copie est indépendante).',
  ]},
  { id: 'lieu_reel', title: 'Scène depuis un lieu réel', paragraphs: [
    "« Nouvelle scène » propose deux voies : « Création manuelle » (une Scène vide) ou « Depuis un lieu existant », qui la construit d'après OpenStreetMap.",
    "Pour un lieu, cherchez une ville ou une adresse, ou cliquez sur la carte, choisissez la zone (100 à 400 m), puis « Créer la scène ». Une barre montre la progression et les étapes.",
    "Bâtiments, routes, trottoirs, chemins, murets, sols, arbres, lampadaires, panneaux, bancs, fontaines, bornes, poubelles, abribus, croix, calvaires, éoliennes, antennes-relais et clochers arrivent à leur place, et le relief aussi. Les fenêtres sont générées : les façades sont inspirées du lieu, pas relevées.",
    "Un café avec des places dehors reçoit sa terrasse (tables, chaises, parasols), un seul ensemble dans la liste des Éléments : un clic sur son en-tête pour la déplacer ou la supprimer en bloc, un clic droit pour la tourner ou la dissocier.",
    "En France, l'IGN donne aussi la hauteur, le toit et les matériaux des bâtiments, les bois avec leur essence, les vergers, landes et haies, et le relief au mètre près.",
    "Les crédits de la carte et du relief (OpenStreetMap, et la source du relief) suivent la Scène dans les Cases qui la chargent, et figurent dans les crédits de l'export.",
    "Une fois importée, votre IA (Configuration, onglet IA) peut rapprocher la Scène du lieu réel : corriger les bâtiments (niveaux, fenêtres, portes, revêtements, toits), les sols, les arbres et les objets, ajouter des objets, prendre textures et modèles dans les stores, et comparer aux photos de rue. Chaque changement s'applique aussitôt et se revoit ensuite : voir « Changements de votre IA ».",
  ]},
  { id: 'revue_ia', title: 'Changements de votre IA', paragraphs: [
    'Une IA branchée à Storyboarder (Configuration, onglet IA) peut modifier une Scène : chacun de ses changements est appliqué aussitôt, et se défait par Ctrl+Z comme tout autre.',
    'Une Scène que l\'IA a modifiée montre un bandeau bleu en haut : « Votre IA a modifié cette Scène : 3 changements à revoir ». « Revoir » ouvre la liste de ses changements, groupés par bâtiment ou par objet, dans l\'ordre où ils ont été faits.',
    'Survoler un changement, ou l\'atteindre avec Tab, montre la Scène avant et après lui, côte à côte.',
    '« Refuser » marque un changement, barré ; « Garder » le reprend. Les changements suivants du même bâtiment sont refusés avec lui, et garder un changement garde les précédents dont il partait. « Tout refuser » et « Tout garder » marquent tous les changements.',
    'Rien n\'est défait avant « Valider » : il défait d\'un coup les changements refusés, supprime les téléchargements qui ne servent plus et ferme la revue. Fermer la fenêtre sans valider garde les marques.',
  ]},
  { id: 'camera', title: 'Caméra', paragraphs: [
    'Clic droit sur une case → « Caméra » (visible uniquement si la case contient déjà au moins un Élément) pour passer en mode Caméra et afficher le repère 3D.',
    'En mode Caméra : glisser au clic gauche sur la case pour orienter la vue, au clic droit pour la déplacer, molette pour avancer/reculer, et le menu de droite montre le repère 3D (cliquer Y ou X pour ne tourner que sur lui), les deux angles et le centre de rotation.',
    "La rotation pivote autour de ce que vous avez au centre de la Case : le centre de rotation se replace tout seul sur le premier Élément visé (ou sur le Sol) au début de chaque glisser, sans que l'image ne bouge. Sans cela, après plusieurs zooms le centre pouvait rester en arrière dans le vide et toute la scène semblait déraper à la moindre rotation.",
    'Les flèches directionnelles ou W/A/S/D permettent de translater la caméra latéralement et verticalement (uniquement en mode Caméra, hors champ texte).',
    "La touche F centre la vue de la Case sur l'Élément sélectionné ; un second appui revient au cadrage précédent. En mode Caméra, l'Élément sélectionné devient le centre de rotation permanent.",
    "Raccourci C (hors champ texte, Case sélectionnée) pour basculer en mode Caméra. Dans l'éditeur de Scène, la touche T bascule entre la vue perspective et la vue de dessus.",
  ]},
  { id: 'lumiere', title: 'Lumière', paragraphs: [
    "La section « Lumière » du menu de droite pilote le soleil de la Case sélectionnée. Trois modes : Jour, Nuit et Personnalisé. Jour est le réglage par défaut, et c'est l'éclairage d'origine de l'application.",
    "En Personnalisé, un dôme montre d'où vient la lumière. Cliquer-glisser dessus déplace le soleil sur la coupole ; clic droit glissé fait tourner la vue, ce qui ne change rien au réglage. Les repères N, E, S et O de la base sont ceux de la Case : le Nord s'éloigne de vous, le Sud vient vers vous.",
    "Toujours en Personnalisé, la couleur et l'intensité se règlent sous le dôme. L'intensité pilote le soleil et la lumière ambiante ensemble : à 0 % la Case est noire, à 100 % on retrouve l'éclairage d'origine.",
    "Le ciel de la Case suit le mode : un ciel de jour nuageux en Jour, une nuit étoilée avec sa lune en Nuit, et en Personnalisé la couleur de la lumière. Le soleil ou la lune se dessine là d'où vient la lumière. Il n'y a rien à régler pour cela.",
    "Le bouton « Réinitialiser » en bas de la section ramène la Case au mode Jour et à ses valeurs de départ.",
    "L'éclairage se règle par Case, et la Planche verrouillée d'une Scène en est une : elle a sa propre section Lumière. Charger une Scène dans une Case y copie son éclairage, comme ses Éléments ; les deux sont ensuite indépendants.",
  ]},
  { id: 'sources', title: 'Sources de lumière', paragraphs: [
    "Clic droit sur une Case → « Ajouter » → « Lumière » pose une source dans la Scène. Une sphère lumineuse apparaît et éclaire la Case, en plus du soleil. On la déplace comme un Élément : la souris pour la hauteur et la largeur, la molette pour la profondeur.",
    "Contrairement aux autres Éléments, une source n'est pas aimantée au sol : elle flotte à la hauteur voulue, sans passer dessous. Elle figure en tête de la liste des Éléments, dans un bloc à elle.",
    "Double-cliquer sur une source ouvre sa fiche, où la section « Luminosité » règle sa couleur, son intensité et sa portée. Une portée de 0 vaut « sans limite » ; au-delà d'une portée finie, la lumière ne porte plus du tout. Dans l'Aperçu, « Invisible dans la scène 3D » éteint la source, tandis qu'« Afficher la sphère » ne masque que la bille et laisse la lumière éclairer.",
  ]},
  { id: 'ombres', title: 'Ombres portées', paragraphs: [
    "La case « Ombres portées », dans la section Lumière du menu de droite, fait projeter des ombres aux Éléments d'une Case, sur le sol et les uns sur les autres.",
    "Elle est éteinte par défaut : toutes les Planches déjà dessinées gardent leur aspect au pixel près. Allumer les ombres est un geste explicite, Case par Case.",
    "Deux interrupteurs, et ils sont hiérarchiques : la Case décide qu'il Y A des ombres, chaque lumière décide si ELLE y participe. Le soleil y participe toujours.",
    "Une source posée n'y participe que si « Projette une ombre » est cochée dans sa propre fiche. Cochée sur une Case dont les ombres sont éteintes, elle ne fait rien, et un indice sous elle le dit.",
    "Cette case part décochée parce que l'ombre d'une source coûte cher : elle est rendue six fois par image, une par direction. En cocher une quatrième peut figer l'application une seconde, la première fois. L'ombre du soleil est quasi gratuite.",
    "Les ombres portent jusqu'à quatre fois la distance de ce que la Case regarde, ce qui couvre un mur de fond ou une rue. Reculer les rend plus grossières par paliers, de sorte qu'elles restent immobiles pendant qu'on zoome au lieu de ramper.",
    "Les Chemins, Routes et Zones de terrain reçoivent les ombres mais n'en projettent jamais : ce sont des dessins plats posés sur le sol.",
  ]},
  { id: 'objets', title: 'Objets & décor', paragraphs: [
    'Clic droit sur une case → « Ajouter » regroupe toutes les catégories : Véhicules, Mobiliers, Plantes, Animaux, Jardin, Ville… Les murs, portes, fenêtres et pièces se construisent dans l\'éditeur de bâtiment (« Créer un bâtiment » dans une Case ou une Scène).',
    'Double-clic sur un objet pour ajuster ses rotations et sa taille, et sa couleur quand il en prend une (une voiture, un meuble, un parasol ; un arbre ou une pierre garde la sienne). Clic droit maintenu sur le personnage ou l\'objet choisi pour le tourner (Ctrl : par 15°, Alt : libre, Maj : plus fin) ; R : un quart de tour.',
    "Juste après l'ajout, « Annuler » (ou Échap) dans la modale supprime l'Élément : il n'est conservé que si vous validez. Une fois enregistré, annuler ne fait plus que fermer la modale.",
    'Molette de la souris sur un personnage ou un objet sélectionné pour le rapprocher ou l\'éloigner. Il paraît plus grand ou plus petit, mais sa taille réelle ne change pas.',
    "Champs Position X/Y dans la modale pour le placer précisément ; désactivés si l'objet est aimanté au Sol (Position Y) ou à un Mur (Position X/Y).",
    'Les Murs et Parois déjà posés dans d\'anciens Projets restent tels quels : les Parois restent aimantées à leur Mur.',
    'Un Animal (oiseau, lézard, loup, griffon, singe) SE POSE DANS L\'ÉDITEUR, ouvert par le crayon de sa fiche. Sa bibliothèque de poses est celle de son archétype, partagée avec les créatures importées : une pose faite sur le loup intégré est proposée à un chien importé.',
    "Si l'aimantation au Sol est désactivée, une option « Peut traverser le Sol » apparaît dans la section Position : décochez-la pour bloquer l'objet au-dessus du Sol.",
  ]},
  { id: 'personnages', title: 'Personnages', paragraphs: [
    'Clic droit sur une case → « Ajouter » → « Ajouter un personnage ».',
    'Double-clic sur un personnage pour régler nom, genre, émotion, position, mains et taille.',
    "Juste après l'ajout, « Annuler » (ou Échap) dans la modale supprime l'Élément : il n'est conservé que si vous validez. Une fois enregistré, annuler ne fait plus que fermer la modale.",
    'Orientation 3D ajustable dans la fiche ; les articulations, elles, se règlent dans l\'Éditeur, ouvert par le crayon de l\'aperçu.',
    "Articulations disponibles : cou, tête, torse, clavicules, épaules, coudes, poignets, hanches, genoux et chevilles : le même corps que celui d'un squelette importé. Le Personnage a des pieds, ce qui rend le mouvement des chevilles visible.",
    "La tête et le torse ont chacun trois axes : hocher, tourner et pencher pour la tête ; se plier, se tourner et s'incliner pour le buste.",
    'Champs Position X/Y dans la modale pour le placer précisément dans sa Case ; Position Y se désactive automatiquement si « Aimanté au Sol » est cochée.',
    "Si l'aimantation au Sol est désactivée, une option « Peut traverser le Sol » apparaît dans la section Position : décochez-la pour bloquer le personnage au-dessus du Sol.",
  ]},
  { id: 'modeles', title: 'Modèles 3D importés', paragraphs: [
    'Importez des modèles faits dans Blender, Maya ou ailleurs, au format glTF (.glb ou .gltf). Ce format garantit l\'unité, le mètre : un modèle arrive à sa taille réelle.',
    'Clic droit sur une Case ou une Scène → « Importer un modèle » ouvre Mes modèles : un clic sur une vignette (modèle ou bâtiment) l\'y place, la vignette « Importer un modèle » prend un .glb du disque. Décor : importez-le dans une Scène.',
    'Les fichiers sont copiés dans un dossier « Modeles », près de vos projets. Déplacé ou supprimé hors de l\'application, un fichier devient illisible : ses Éléments deviennent des boîtes « fichier introuvable ».',
    "« Bibliothèque de modèles », en haut à côté de la version, ouvre « Mes modèles » : vos fichiers en vignettes, avec recherche, catégorie, usage dans le Projet ouvert (Scènes, Cases, non utilisés) et squelette (icône d'articulation : se pose).",
    'La fiche d\'un modèle liste où il sert : cliquez une Scène ou une Case pour y aller (« ×2 » : deux Éléments au même endroit, à choisir).',
    'Clic droit sur un modèle, ou boutons de sa fiche → « Renommer le fichier… » (vos Éléments gardent leur nom), « Supprimer du disque ». Le renommage met à jour les Éléments du Projet OUVERT, son historique d\'annulation et la correspondance de squelette. Les autres Projets qui l\'utilisent ne peuvent pas être réparés d\'ici : ils afficheront des boîtes de remplacement jusqu\'à ce que le nom soit remis.',
    'Les renommages sont mémorisés : ouvrir un autre Projet qui cite encore l\'ancien nom propose de le mettre à jour. Cette proposition n\'apparaît que sur l\'ordinateur où le renommage a eu lieu.',
    'Au-delà de 20 m de haut, l\'import propose de redimensionner le modèle.',
    'Le premier Élément 3D posé dans une Case VIDE règle sa distance de caméra sur sa propre hauteur : un petit modèle remplit l\'image comme un Personnage. Une Case qui contient déjà quelque chose n\'est jamais recadrée.',
    'Sa boîte de sélection sur la Planche suit l\'envergure du squelette du modèle : une figure élancée reçoit une boîte élancée, pas un carré.',
  ]},
  { id: 'store', title: 'Modèles en ligne', paragraphs: [
    "À côté de « Mes modèles », un onglet par source de modèles gratuits : Sketchfab, et Poly Haven, tout en CC0 (libre pour tout usage, sans crédit obligatoire). Mots-clés, catégorie (la même pour toutes les sources), licence, taille maximale, tri.",
    "Cliquez un modèle pour sa fiche : auteur, licence et ce qu'elle permet, poids, et « Voir en 3D » pour le regarder (clic gauche maintenu pour tourner, droit pour déplacer, molette pour zoomer), pareil dans tous les onglets. Les modèles lourds sont signalés avant le téléchargement. Chez Poly Haven, l'aperçu charge le modèle en mémoire, sans le ranger : le télécharger juste après est immédiat.",
    "« Télécharger », sur un modèle Poly Haven, le range dans vos modèles, en un seul .glb ; il apparaît aussitôt dans « Mes modèles ».",
    "La flèche du bouton choisit la qualité des textures : 1k par défaut, 2k ou 4k pour un gros plan. Une autre résolution remplace le fichier, et ses Cases suivent.",
    "Depuis Sketchfab, le téléchargement demande un compte : le bouton « Se connecter », en bas de l'onglet Sketchfab, ouvre la page de connexion de Sketchfab dans votre navigateur (Storyboarder ne voit jamais votre mot de passe). Dans la fiche d'un modèle, « Se connecter et télécharger » fait les deux.",
    "Un modèle déjà téléchargé porte une coche en haut à droite de sa vignette, et sa fiche donne le nom du fichier au lieu de le télécharger une seconde fois.",
    "Ouvert pour choisir un modèle (Éditeur de modèle, « Importer un modèle », « Ajouter un élément » d'un bâtiment), le store part de « Mes modèles » : une vignette le choisit. Les autres onglets restent : « Télécharger » sur un modèle en ligne le range et le pose aussitôt.",
    "Dans « Mes modèles », la catégorie sous la source s'ouvre pour la changer. « + Tags » ajoute vos propres tags (plusieurs par modèle), et les renomme ou les supprime. Le filtre « Tags », à côté des catégories, en fait autant et garde les modèles qui portent tous les tags cochés.",
  ]},
  { id: 'modeles_articules', title: 'Modèles articulés', paragraphs: [
    'Un modèle porteur d\'un squelette SE POSE DANS L\'ÉDITEUR, ouvert par le crayon de sa fiche : trois curseurs par os pilotable, et le tableau de correspondance en dessous. La fiche ne fait qu\'appliquer une pose : elle décrit UN Élément, le reste vaut pour le fichier entier.',
    'Un humanoïde montre ses dix-huit emplacements, PUIS ses autres chaînes : doigts, torsions, queue de cheval. Les autres morphologies montrent leurs CHAÎNES, sous le nom que vous leur avez donné.',
    'Dans l\'Éditeur, cliquez un point d\'articulation pour déplier ses curseurs, et l\'inverse. Les axes sont ceux de l\'os. Une créature a les siens, un par os pilotable, et se glisse comme un Personnage.',
    'Une créature s\'ouvre dans l\'Éditeur avec SES articulations : chaque figure s\'y pose dans sa propre langue. C\'est LÀ que les poses se créent, et nulle part ailleurs : réglez les curseurs, nommez la pose, « Enregistrer » l\'ajoute à sa bibliothèque. La fiche applique les poses, elle n\'en fabrique pas.',
    'Les poses se rangent PAR ARCHÉTYPE : un quadrupède ne voit que des poses de quadrupède. Une pose REMPLACE les curseurs ; les angles obtenus s\'y affichent et restent retouchables. Appliquée à un autre modèle du même archétype, elle dit ce qui n\'a pas atterri.',
    "Un Élément garde le modèle avec lequel il a été posé, dans sa fiche comme dans l'Éditeur ouvert depuis elle : pour un autre modèle, posez un autre Élément. L'Éditeur ouvert seul permet toujours d'essayer n'importe quel modèle.",
    '« Hauteur (m) » et le curseur « Taille réelle » sont deux vues d\'une même chose et se suivent. C\'est la hauteur qui est enregistrée : saisissez-la au centimètre, le curseur n\'en est qu\'un affichage arrondi.',
    'Certains fichiers placent un maillage loin du corps : un accessoire qui flotterait au travers de votre Case. Ceux-là sont masqués à l\'import, et nommés dans le message qui vous en avertit.',
    '« Afficher les morceaux détachés », dans la fiche du modèle, les rend. Votre fichier n\'est jamais modifié : la correction se fait dans le logiciel 3D d\'origine.',
  ]},
  { id: 'correspondance', title: 'Tableau de correspondance', paragraphs: [
    'Il dit quel os du fichier joue quel rôle. Ouvrez-le depuis l\'Éditeur, en bas des Réglages des articulations, ou par un clic droit sur un modèle dans « Mes modèles ». Il vaut pour le FICHIER, donc pour tous les Éléments qui le portent.',
    'Il commence par la MORPHOLOGIE : humanoïde, quadrupède, bipède ailé, centaure, arachnide, radial, serpentin. Corrigez-la si elle est fausse, la liste déroulante est là pour ça.',
    'Seuls serpentin, radial et arachnide se reconnaissent à coup sûr, leur structure ne ressemblant à aucune autre. Les autres portent « à confirmer », qui ne bloque rien : le modèle s\'utilise aussitôt.',
    'La proposition se trompe surtout quand le fichier nomme mal ses os : un quadrupède dont les pattes AVANT s\'appellent « bras » est proposé humanoïde.',
    'Viennent ensuite les emplacements, bassin, tête, bras, jambes. Chaque ligne porte une étiquette qui dit d\'où vient la proposition : le nom de l\'os, la forme du squelette, ou votre choix.',
    'Sur toute AUTRE morphologie, la liste vient de l\'archétype : un quadrupède a une tête, quatre pattes et une queue, un centaure deux bras de plus. Même présentation, mêmes menus, seuls les rôles changent.',
    'Un membre se REPLIE quand l\'application est sûre de lui, et reste ouvert quand elle ne l\'est pas. Vous voyez donc d\'un coup d\'œil ce qui demande une décision, sans parcourir des lignes déjà justes.',
    'Les chaînes qu\'aucun rôle ne réclame, comme les deux têtes en trop d\'un cerbère, tombent en bas de l\'écran. Décochez-en une pour retirer ses curseurs : elle reste dans le fichier, elle n\'est simplement plus pilotable. Une case en tête de liste les coche ou les décoche toutes.',
    'Un nom effacé revient à celui que l\'application propose : c\'est la façon de revenir en arrière. Seuls vos choix sont conservés, le reste est recalculé à chaque ouverture.',
    'Un fichier déjà réglé aux MÊMES os est proposé en haut : le reprendre évite de tout refaire, morphologie comprise. Les lignes reprises le disent, rien n\'est écrit avant Enregistrer.',
  ]},
  { id: 'editeur', title: 'Éditeur de modèle', paragraphs: [
    "Ouvrez l'éditeur par le crayon d'un aperçu, ou par « Éditeur de modèle » en haut (« Éditeur » dans la fiche d'un modèle) pour une pose sans cible, sans « Appliquer ».",
    "Section « Modèle » : la figure posée. Sans cible, « Mes modèles » ouvre vos modèles : une vignette cliquée s'ouvre ici.",
    "Clic gauche maintenu dans le vide : tourner ; clic droit maintenu : déplacer ; molette : zoomer. La figure est présentée de face, sans changer son orientation dans la Case.",
    "Cliquez un point pour le sélectionner : les autres disparaissent, et la zone orange montre où cliquer sans le désélectionner. Une créature ne montre que les articulations de son archétype, en bleu vif ; survoler un membre, ou le titre de sa chaîne, révèle les autres os, en bleu pâle.",
    "Glissez un point pour régler son articulation. Le repère orange montre le geste : double flèche pour glisser, anneau pour tourner.",
    "Un seul champ bouge à la fois, celui que le panneau surligne le plus. La molette passe de l'un à l'autre tant qu'une articulation est sélectionnée ; désélectionnez pour retrouver le zoom.",
    "Section « Pose » : cliquez une pose pour l'appliquer, ou saisissez un nom puis Enregistrer pour ajouter celle en cours. « Enregistrer » s'éteint tant que rien n'est tourné. Renommer et Supprimer valent pour toute pose ; Configuration restaure les poses de base supprimées. Bibliothèque partagée par tous vos Projets.",
    "Une pose qui n'est plus proposée s'affiche toujours : ses angles sont conservés.",
    "« Réinitialiser la pose » revient à la pose d'ouverture. « Appliquer les modifications », le même bouton pour toutes les figures, renvoie la pose vers la modale d'où l'on vient : rien n'y est écrit tant que vous n'avez pas enregistré. Fermer sans appliquer ne change rien.",
    "L'éditeur n'occupe que la zone centrale, le menu de gauche reste utilisable. Cliquer une Planche ou une Scène le quitte, sans rouvrir la fiche d'où vous veniez.",
  ]},
  { id: 'batiments', title: 'Éditeur de bâtiment', paragraphs: [
    "Un bâtiment se construit dans son éditeur, puis se place dans les Scènes. On l'ouvre par le bouton maison en haut ou la touche H, par « Créer un bâtiment » au clic droit dans une Case ou une Scène, ou par « Modifier » au clic droit sur un Bâtiment ou une Pièce du menu de droite.",
    "« Modifier » ouvre une COPIE des murs déjà tracés dans la Scène, qui ne change pas. « Enregistrer dans la bibliothèque » range le bâtiment avec vos modèles (dossier Batiments).",
    "La vue de dessus du niveau courant occupe l'éditeur : molette pour zoomer, clic droit maintenu pour déplacer la vue. L'aperçu 3D, par-dessus (clic gauche : tourner, clic droit : déplacer, molette : zoomer), se recadre seul (bouton de sa barre ; bouger la caméra l'arrête). « Recadrer » ajuste la vue de dessus.",
    "Tirez l'aperçu par sa barre pour l'ancrer à un coin ; − le réduit, ⤢ (ou un double-clic sur la barre) le met en plein écran.",
    "Ouvert par « Créer un bâtiment », l'éditeur propose « Placer dans la Case » (ou « la scène ») : il s'y pose au centre, en copie indépendante. Sur un bâtiment placé, « Modifier » (clic droit sur sa ligne) ou un double-clic rouvre l'éditeur avec « Appliquer les modifications ».",
    "« Toit » : celui du niveau courant, sur ses pièces sans étage au-dessus : plat (acrotère, garde-corps), un, deux ou quatre pans ; pente, débord, couverture ; une cheminée dessus.",
    "Un bâtiment placé choisi dans « Éléments » : « Affichage du bâtiment » le coupe à un niveau, ou masque des murs, plafonds et sols choisis dans l'éditeur. « Masquer les murs de devant » efface ceux face à la caméra. Par Case.",
    "Vos bâtiments sont dans Mes modèles (B), catégorie Architecture & bâtiments : les voir en 3D, les éditer, renommer ou supprimer. Enregistrer un bâtiment ouvert de là remplace ce modèle (après confirmation ; les copies placées ne changent pas) ; renommez-le dans l'éditeur pour en faire un nouveau modèle.",
    "Échap ou « Quitter » quitte l'éditeur (confirmation si des modifications ne sont pas enregistrées).",
  ]},
  { id: 'batiments_trace', title: 'Tracer les murs', paragraphs: [
    "Les outils sont en bas au centre de la vue de dessus : Mur (M) et Sélection (V). Le menu de droite reste le même (Bâtiment, Niveaux, Pièces, Enregistrer dans la bibliothèque, Recadrer, Quitter) ; une section s'y ajoute au besoin (l'ouverture ou l'escalier à poser ou celui choisi) et Commandes suit l'outil et la sélection. Un nouveau clic sur l'outil actif, ou Échap, le quitte.",
    "Outil Mur (M) : un clic pour commencer, puis un clic par angle ; la chaîne s'arrête sur un angle existant, ou par un double-clic, Entrée, un clic droit ou Échap. Finir au milieu d'un mur fait une jonction en T. Les angles se raccordent proprement, quel que soit l'angle.",
    "L'angle s'aimante par 15°, la longueur au centimètre, les angles existants et les alignements aussi (guides en pointillés) ; Alt maintenu pour poser librement. Un mur qui en traverserait un autre s'affiche en rouge et est refusé.",
    "Outil Sélection (V) : un clic sur un mur le choisit (Suppr le supprime ; les murs ont une épaisseur fixe), tirer un angle le déplace avec tous les murs qui y sont attachés. Ctrl+Z et Ctrl+Y annulent et rétablissent dans l'éditeur.",
    "Les pièces : chaque contour de murs fermé est une pièce, nommée Pièce 1, Pièce 2… avec sa surface. Glisser avec l'outil Mur trace une pièce rectangulaire d'un coup. Un clic sur une pièce de la liste Pièces la sélectionne ; un clic droit la renomme ou la supprime. Elle garde son nom quand ses murs bougent.",
    "Une pièce fermée par les murs de ses voisines devient, supprimée, un vide (une cour, hachurée) ; « Refaire une pièce » la rend, « Supprimer la cour » l'efface (à son niveau seulement).",
  ]},
  { id: 'batiments_ouvertures', title: 'Portes et fenêtres', paragraphs: [
    "Outil Ouverture (O) : choisissez une porte, une fenêtre, une baie vitrée ou un passage dans le menu de droite, avec sa largeur, sa hauteur et son élévation (depuis le sol), un battant, deux ou coulissante, une porte pleine ou vitrée, un passage droit ou en arche. Une porte montre ses poignées des deux côtés, ses paumelles du côté où elle s'ouvre.",
    "Survolez un mur : l'ouverture s'y place, centrée sous la souris, en rouge si elle ne tient pas (trop près d'un angle ou d'une autre ouverture). La molette change son type, le clic droit son sens d'ouverture ; un clic la pose, la choisit et prend Sélection. Le mur est coupé dans la vue de dessus, comme sur un plan d'architecte, et percé en 3D (cadre, verre, battants).",
    "Avec Sélection, un clic sur une ouverture la retouche dans le menu (changer de type reprend les dimensions de ce type), la tirer la fait glisser le long de son mur, la molette la monte ou la descend (5 cm par cran, 1 cm avec Maj) ; on peut inverser le côté ou la charnière d'une porte, ou la supprimer (Suppr).",
  ]},
  { id: 'batiments_niveaux', title: 'Niveaux d\'un bâtiment', paragraphs: [
    "Les boutons ronds à gauche de la vue de dessus changent de niveau (Page haut / Page bas aussi) ; le niveau du dessous s'affiche en transparence sous le niveau courant, et ses murs et ses angles aimantent aussi, pour tracer un étage par-dessus celui d'en dessous.",
    "Dans le menu de droite, « Niveaux » : renommer un niveau, régler sa hauteur sous plafond (les niveaux du dessus suivent), le glisser pour le déplacer dans la pile, le supprimer (avec ce qu'il porte). Ajouter un étage (N), dupliquer le niveau au-dessus (D) ; ajouter un sous-sol (Maj+N), dupliquer en dessous (Maj+D). ↑ / ↓ ou Page haut / bas changent de niveau.",
    "Si un escalier ne tiendrait plus après un tel changement, une fenêtre le cite avec la raison, et propose de le supprimer pour continuer.",
    "Un sous-sol s'ajoute sous le plus bas : le rez-de-chaussée reste au Sol, et le niveau du dessus s'y voit en transparence. Pas de toit : dans une Case, le Sol le couvre, et s'ouvre quand on coupe le bâtiment au sous-sol.",
    "En 3D, chaque pièce est couverte : par le plancher de la pièce du dessus, sinon par un toit plat ; les murs traversent les dalles. Le bouton des calques de l'aperçu le coupe au niveau courant, pour voir dedans.",
  ]},
  { id: 'batiments_escaliers', title: 'Escaliers', paragraphs: [
    "Outil Escalier (S) : droit, en L ou en U, avec sa largeur, le côté où il tourne, des marches pleines (contremarches) ou ouvertes, et une rampe d'un côté, des deux ou aucune. Les marches se calculent d'après la hauteur à franchir (environ 17 cm de haut, 24 à 30 cm de profondeur).",
    "Un clic le pose : il est choisi et l'outil Sélection est pris. Tirer depuis le pied l'oriente (par 15°) ; le clic droit le tourne de 90°, la molette change son type (Ctrl + molette zoome). Il relie le niveau courant à celui du dessus et perce son plancher, dessiné en pointillés à l'étage. Il est refusé (en rouge) sans niveau au-dessus, ou s'il traverserait un mur.",
    "Il s'aimante aux murs proches quand on le pose ou le tire (Alt : libre). Avec Sélection, un clic sur un escalier le retouche dans le menu ; le tirer le déplace, R le tourne de 90°, Suppr le supprime. Une retouche qui ne tient pas le déplace dans sa pièce, en gardant les murs qu'il touchait si possible, puis en en lâchant un, puis deux ; si rien ne tient dans la pièce, le bouton est grisé.",
  ]},
  { id: 'terrain', title: 'Éditeur de terrain', paragraphs: [
    "L'éditeur de terrain travaille sur une Scène : il s'ouvre par le bouton à la montagne en haut (il demande laquelle ; grisé sans Scène), ou par « Modifier le terrain » au clic droit dans une Scène.",
    "La vue de dessus de la Scène l'occupe (molette : zoomer, clic droit maintenu : déplacer la vue), avec un aperçu 3D par-dessus (glisser gauche : tourner, droit : déplacer, molette : zoomer). Les Éléments de la Scène s'y voient tous, mais aucun ne s'y modifie ni ne s'y déplace.",
    "Rien ne va sur la Scène avant « Valider » (Ctrl+Z et Ctrl+Y annulent et rétablissent dans l'éditeur) ; « Quitter » ou Échap sans valider demande d'abord, puis abandonne les modifications.",
    "Les Zones et les Tracés se font ici seulement. Outil Zone (Z ; le clic droit alterne) : un Rectangle (tracé, il est choisi et l'outil Sélection est pris), une Zone ronde (choisie : molette = sa taille ; un clic pour le centre, écarter, un second clic ; Échap annule), ou le Pinceau (glisser pour peindre ; une Zone peinte choisie s'agrandit, Maj gomme).",
    "Outil Tracés (T) : choisir le genre (clic droit : le suivant ; l'Escalier suit le relief) et le régler dessous (texture, couleur, tailles ; molette : largeur, sinon hauteur) ; un clic par virage (le plan et l'aperçu 3D le montrent tel qu'il sera) ; clic maintenu (dernier point), Entrée ou clic droit pour terminer.",
    "Outil Sélection (V) : clic sur une Zone ou un Tracé pour le choisir, glisser pour le déplacer, clic droit pour tourner une Zone d'un quart (maintenu : elle suit la souris), Suppr pour le supprimer  ; chaque outil, et une Zone ou un Tracé choisi, a son menu (Échap : retour à celui de la Scène), à son nom, où tout se règle (un Tracé : largeur, hauteur, épaisseur, texture, couleur, marquage).",
    "Une Zone se règle dans « Sélection » même : nom, texture, couleur ; hauteur du sol (elle relève ou creuse le terrain sous elle) ; pente et, sur un cadran, la direction où ça monte (un plan incliné autour de son centre, qui tourne avec elle). Ses bords rejoignent le sol en douceur.",
  ]},
  { id: 'terrain_relief', title: 'Relief et eau', paragraphs: [
    "Outil Relief (R) : glisser pour peindre le sol (maintenu sur place, il continue) : Monter, Creuser, Aplanir (à la hauteur du premier clic) ou Adoucir, avec une taille et une force (molette : taille, clic droit : mode suivant, Ctrl + molette : zoom). Le cercle montre le pinceau et la hauteur dessous ; le brun est au-dessus du Sol, le bleu en dessous.",
    "« Retirer tout le relief » rend la Scène plate.",
    "Ce qui est posé suit le relief : Éléments, Tracés, murets, Zones ; une route ou un chemin franchit un creux au lieu de s'y enfoncer. Sous un bâtiment, le sol est aplani à la hauteur de son centre. Une Scène chargée dans une Case apporte son relief.",
    "Trottoir : un genre de Tracé, un passage pavé de la largeur réglée, sa bordure à 14 cm au-dessus de la rue.",
    "L'eau : le Tracé Rivière (outil Tracés) creuse son lit et s'y remplit, avec sa largeur et sa profondeur dans « Sélection ». Une Zone à la texture Eau (dans « Sélection ») est une nappe plate à son niveau : ce qui est creusé plus bas est sous l'eau.",
    "Dans la liste des Éléments, Zones et Tracés sont rangés dans « Terrain » (repliable, comme « Non visible ») ; clic droit : « Modifier » ouvre l'éditeur de terrain sur eux. Ils ne se déplacent ni ne se suppriment plus sur la Scène elle-même.",
  ]},
];

// Précharge les polices "BD" du sélecteur de la Bulle dès le démarrage : sans ça, le canevas peut
// continuer à afficher la police de repli (sans-serif) tant que le navigateur n'a pas effectivement
// chargé la police choisie, même après avoir changé la valeur du sélecteur.
// La même liste que POLICES_BULLES (constants.js), dans le même ordre : un test tient l'accord.
// Les polices de DaFont (#423) suivent, lues dans leur table générée plutôt que recopiées.
export const BUBBLE_FONT_PRELOAD_LIST = ['Comic Neue', 'Shantell Sans', 'Nunito', 'Kanit', 'Grandstander', 'Bangers', 'Chakra Petch', 'EB Garamond', 'Courier Prime', 'Creepster',
  ...POLICES_DAFONT.map(p => p.nom)];



/**
 * Une section du manuel, par sa clé et sa langue. Fonction PURE.
 *
 * POURQUOI ELLE EXISTE PLUTÔT QU'UN `find` SUR PLACE. La modale du manuel rend son contenu à
 * l'OUVERTURE, depuis ces tables, et non depuis des paragraphes déjà injectés dans le panneau
 * latéral. C'est ce qui garde une seule liste de textes : celle-ci. Le jour où la modale et le
 * panneau se seraient nourris à deux endroits, ils auraient fini par ne plus dire la même chose.
 *
 * ⚠️ RENDRE `null` PLUTÔT QU'UNE SECTION VIDE. Une clé inconnue est un défaut d'appariement, le
 * même que celui qui avait décalé tous les groupes d'un cran. Une section vide s'afficherait comme
 * une section légitimement sans contenu ; `null` laisse l'appelant refuser d'ouvrir.
 */
export function sectionDuManuel(id, lang){
  const table = lang === 'en' ? HELP_MANUAL_EN : HELP_MANUAL_FR;
  if (!id) return null;
  const g = table.find(x => x && x.id === id);
  if (!g) return null;
  return { id: g.id, title: g.title, paragraphs: [...(g.paragraphs || [])] };
}
