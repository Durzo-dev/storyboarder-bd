# L'Éditeur de terrain

*[English version](../en/terrain-editor.md)*

Façonner le sol d'une Scène : relief, Zones, Tracés, eau.

## Où vit quoi

| Fichier | Rôle |
|---|---|
| `src/terrain-editeur-ui.js` | L'éditeur : ouverture (une Scène seulement), outils, menus, plan, aperçu 3D, validation. |
| `src/terrain-plan.js` | PUR. Le plan en mètres (zones, tracés, bâtiments, éléments), son cadrage, le toucher, déplacer et tourner une Zone. |
| `src/terrain-relief.js` | PUR. La grille de hauteurs, le pinceau, les rivières, les Zones relevées ou en pente, le profil « franchissant » des routes. |
| `src/terrain-zone-pinceau.js` | PUR. Les Zones peintes : un masque de cases de 50 cm. |
| `src/scene3d.js` | Le rendu : `reliefEffectif3D`, `poserRelief3D`, `draperSurLeRelief3D`, l'eau, `rendreSceneVueLibre3D`. |

## Les données ajoutées

Des champs ajoutés : un fichier ancien se lit tel quel.

- **`panel.relief`** (le canevas de la Scène, et une Case qui la charge) : `{ pas, x0, z0, nx, nz, h, v }`,
  hauteurs en mètres au pas de 1 m, ligne par ligne en z, entre `HAUTEUR_MIN` et `HAUTEUR_MAX` (±300 m ;
  tout ancien Projet y tient). Absent : Sol plat. `altitude`
  facultative : l'altitude réelle (mètres au-dessus de la mer) du niveau 0 de la grille, pour un relief
  tiré d'un lieu réel (posée par l'import) ; les hauteurs restent relatives à elle, l'altitude
  réelle d'un point vaut `altitude` + hauteur. Gardée par toute opération qui refait la grille.
- **Zone ronde** (`terrain-plan.js`) : enregistrée par son centre et ses deux rayons, sans grille. Son `world`
  est celui d'un rectangle (`cx`, `cz`, `w` et `h` : les deux diamètres, `rotY`, les `corners` de la boîte qui
  l'entoure) plus `shape: 'round'` : tout ce qui déplace, tourne ou cadre une Zone rectangulaire la manie sans
  changement ; ce qui la dessine ou demande si un point est dedans lit son contour (`outlineOfZone` : 48
  points). Le geste (`roundZone`) : un clic pour le centre, on écarte la souris (le cercle et son rayon sont
  dessinés en direct), un second clic pour la poser, Échap pour l'abandonner ; dans l'outil Zone de l'éditeur
  (« Ronde », entre « Rectangle » et « Pinceau »). Le menu du clic droit d'une Scène n'a pas d'entrée « Tracer »
  ni « Zone » : les Zones et les Tracés se font dans cet éditeur seulement.
  Choisie dans l'éditeur, une Zone non peinte a deux curseurs, largeur et longueur (`resizeZone`) : un cercle
  devient un ovale. Sur une Zone RONDE choisie, la molette change sa taille, d'un dixième par cran, largeur et
  longueur ensemble (`scaleZone` : un cercle reste un cercle, un ovale garde ses proportions, tenu entre le plus
  petit et le plus grand côté), et Ctrl + molette zoome le plan ; les crans d'un même tour de molette (pas de
  pause de plus de `WHEEL_GESTURE_MS` entre deux, mesurée après le redessin) font une seule étape d'annulation. En 3D (`sheetOfZone3D`, scene3d.js), c'est la grille du rectangle resserrée dans l'ellipse
  (au moins 16 bandes dans chaque sens : 64 segments au bord), drapée sur le relief comme un rectangle ; une
  Zone ronde relevée ou creusée soulève son disque, pas sa boîte.
- **Le contour exact d'une Zone importée** (`src/zone-outline.js`, pur) : `world.outline` (`[[x, z]…]`, en
  mètres, non fermé, coupé à la zone importée), gardé À CÔTÉ du masque. Le masque répond toujours à « ce point
  est-il dans la Zone » (la lecture aérienne, les parcelles agricoles, le relief qu'une Zone relève, un clic sur
  le plan) ; le contour est la façon dont la Zone est dessinée : nette, là où le masque seul donnait des cases de
  1 m aux coins adoucis. Il se déplace et tourne avec la Zone (`movedOutline`, `turnedOutline`) ; une Zone
  repeinte, ou rognée par une parcelle, le perd (son masque seul dit alors sa forme) ; un sol à trous n'en a
  jamais. En 3D (`trianglesOfOutlines`), les Zones d'une Case sont partagées ENSEMBLE sur la grille du relief
  (cases de 1 m, chacune coupée le long de la diagonale du relief) : une demi-case entièrement dedans est un
  triangle, une demi-case traversée par le contour porte le contour découpé à sa mesure ; dans chaque demi-case
  la dernière Zone se montre entière et une plus ancienne seulement ce que les suivantes en laissent (ses
  triangles moins les leurs, exactement) : deux Zones ne dessinent jamais le même endroit (deux nappes dans le
  même plan scintillent). Une Zone au contour qu'une Zone sans contour peut recouvrir (leurs boîtes se touchent)
  est dessinée par son masque avec les autres (`trianglesDesZones`), pour la même raison. Sur le plan, elle est
  dessinée par son contour.
- **Tracé `terrain`** (Zone) : `world.masque` `{ pas, x0, z0, nx, nz, plein }` pour une Zone peinte
  (le rectangle englobant reste dans `world`) ; `hauteurZone`, `penteZone` (degrés), `sensPente`
  (degrés) ; `niveauEau` quand `terrainType === 'eau'`. Les Zones peintes d'une Case sont dessinées ENSEMBLE
  (`trianglesDesZones`) : une grille d'étiquettes, chaque coin de case prenant l'étiquette de la plupart de ses quatre
  cases (une égalité à une Zone), chaque case partagée par les étiquettes de ses coins, ses côtés coupés en leur
  milieu (marching squares ; trois étiquettes ou plus, un quart chacune) : bords adoucis, aucun trou où des Zones se
  touchent, une Zone déborde d'une demi-case sur le sol nu ; chaque triangle coupé par la diagonale de case du relief
  pour que, drapé, il repose sur le relief ; sommets partagés (normales lissées). Sa texture a la densité du Sol
  (`repetitionDuSol3D` : `repeat` tuiles sur `GROUND_PLANE_SIZE_3D`), comme le sol d'une pièce, et son relief s'il en a un.
- **Tracé `escalier`** (une volée de marches, `src/stairs.js`, pur) : `world.pts`, `world.width` (1,5 m sauf réglage),
  `stepCount` quand son nombre de marches est connu (un import). Dessiné en MARCHES À PLAT qui montent le relief
  sous sa ligne (`stairTreads`) : la hauteur à gravir donne le nombre de marches (`stepsFor` : une tous les `STEP_RISE_M`,
  17 cm, ou `stepCount`, et dans les deux cas assez pour qu'aucune ne dépasse `STEP_RISE_MAX_M`, 18 cm : un
  escalier est fait pour des gens), les marches se partagent la ligne en girons égaux, et chacune se tient
  au sol le plus haut sous elle, lu sur toute la largeur de la volée et un peu au-delà de ses bouts, pour que
  le sol ne perce jamais une marche ; une marche n'est jamais plus basse que la précédente. Un seul maillage
  (`stairsGeometry`, `buildStairsMesh3D` dans scene3d.js), de la couleur du Tracé, construit aux hauteurs du
  relief et JAMAIS drapé (drapées, ses marches pencheraient). Sur un sol plat il n'y a rien à gravir : la volée
  est une dalle. Une volée plus raide que 35° environ a des marches plus courtes que `STEP_GOING_MIN_M` (25 cm) :
  sa ligne est trop courte pour la hauteur à gravir. Elle est dessinée quand même, et l'éditeur le dit dans
  « Sélection » (`stairsProfile`, `tooSteep` : « Pente trop forte pour un escalier… allongez-le ou tracez-le en
  biais ») ; une volée qui n'a rien à gravir (`flat`) est dite aussi, par un simple message (« Le terrain est plat
  sous cet escalier… »). Créé par l'outil Tracés de l'éditeur (« Escalier », entre « Trottoir » et « Voie ferrée »),
  avec une largeur.
- **Tracé `riviere`** : `world.pts`, `world.width`, `profondeur`.
- **Tracé `trottoir`** : `world.pts`, `world.width` (2 m par défaut) ; dessiné en dalle de `TROTTOIR_BORDURE_M` (0,14 m) de haut, sa bordure des deux côtés, dans le grain béton du Sol, plus clair.
- **Tracé `rails`** (une voie de train ou de tramway, `src/rails.js`, pur) : `world.pts`, `railStyle`, et
  `world.width`, qui est le lit de son style (pas un réglage). Une voie par Tracé, à l'écartement standard
  (`RAIL_GAUGE_M`, 1,435 m, fixe). Trois styles (`railStyle(id)` lève sur un style inconnu ; `railStyleOf(o)`
  retombe sur le ballast) : `ballast`, un lit de 3 m haut de 25 cm, une traverse tous les 60 cm au plus
  (`sleeperLayout` : un nombre entier, le même demi-espace aux deux bouts), les rails posés dessus ; `noye`,
  les rails presque à fleur d'une bande revêtue de 2,6 m ; `gazon`, pareil dans une bande d'herbe. Dessiné par
  `buildRailsGroup3D` (scene3d.js) : la ligne d'axe est lissée une fois et les deux rails décalés de cette même
  courbe (`railLines`), toutes les traverses forment UN SEUL maillage (`sleepersGeometry` : un kilomètre fait
  1 667 traverses, 20 004 triangles, construits en quelques millisecondes), puis l'ensemble est posé sur le
  relief COMME UNE ROUTE : le relief est taillé dessous, elle franchit les creux avec le même profil, et un
  chemin qui la croise s'arrête à son bord (posée comme un Tracé ordinaire, un chemin franchissant un creux
  passait par-dessus les rails et les coupait). Elle passe PAR-DESSUS les routes qu'elle croise
  (`hauteurSurLesRoutes`, terrain-relief.js : jamais plus basse que la route dans son emprise, ramenée à sa
  propre hauteur sur 4 m, donc sans marche). Sa ligne d'axe (`railCentreLine3D`) est la ligne TELLE QUE TRACÉE,
  lissée par la spline propre aux rails (`smoothRailLine`, rails.js : centripète, des points à un mètre l'un de
  l'autre entre de longs segments n'y font pas de boucle, là où la spline ordinaire nouait les rails), puis
  parcourue à PAS ÉGAUX (`evenLine` : 50 cm sur un relief, 1 m à plat ; chaque rail est lissé de nouveau là où
  il est construit, et des pas inégaux le faisaient dévier de côté). La bande à plat reçoit des points tous les 50 cm en travers et se tient 3 cm
  plus haut, pour que le sol ne la traverse pas. La couleur du Tracé, quand ce n'est pas celle par
  défaut du genre, teinte le lit. Créé par l'outil Tracés de l'éditeur de terrain (deux entrées, « Voie ferrée » et
  « Tramway », `SORTES_DE_RAILS`, un seul genre de Tracé ; un clic par virage, puis clic maintenu, Entrée ou clic
  droit) ; sa fenêtre a une liste « Style » à la place de la
  largeur. Non dessinés : caténaires, quais, aiguillages, barrières de passage à niveau, voie étroite.

## Les règles qui comptent

- **Rien n'est appliqué avant « Valider ».** L'éditeur travaille sur la Scène (l'aperçu et les
  réglages en ont besoin) mais garde son état de départ ; quitter sans valider le remet ; valider fait
  UNE annulation de l'application. Pendant l'édition, `snapshot()` alimente l'historique de l'éditeur,
  et la sauvegarde automatique attend.
- **Le relief rendu = le relief peint, relevé par les Zones, creusé par les rivières, aplani sous les
  bâtiments, entaillé sous les routes et chemins** (`reliefEffectif3D`), recalculé à chaque rendu. Une route
  est drapée par son axe (`profilFranchissant` : un creux entre deux points plus hauts de la ligne est comblé ; un
  point dans la bande de bord d'un lieu réel, `raccord` (20 m ramenés à 0 pour rejoindre le Sol plat), ou hors de la
  grille, ne soutient jamais un creux), donc de niveau sur sa largeur : `cutUnderRoads` descend
  chaque point de la grille à moins d'une demi-largeur (plus 0,5 m et une case et demie) à 10 cm sous la
  route, puis adoucit le sol sur un accotement de 3 m, de la hauteur de la route à la sienne (descendu entièrement,
  relevé de 0,6 m au plus), et le drapé reprend le même profil. Un chemin dans la largeur d'une route (plus 0,5 m) est ramené 8 cm
  sous cette route (`hauteurSousLesRoutes`), et le ruban d'un chemin sur un relief a des sommets tous les 50 cm en
  travers : chaque ligne lit sa hauteur sur son axe, un chemin qui longe une route sur une pente la traverserait et
  serait coupé en son milieu ; ainsi c'est le bord de la route qui le coupe. Un arbre se pose sur le sol le plus bas
  autour de son tronc (`hauteurSousLeTronc`, 60 cm à la ronde) : sur une pente il s'enfonce côté haut au lieu de
  flotter côté bas. L'entaille est gardée par Case tant que ni le relief ni les
  lignes ne changent, et tout le relief effectif est gardé par Case tant que relief, Zones, rivières, routes
  et bâtiments sont inchangés (`_reliefsEffectifs3D`, clé faite de leurs réglages et de leur `world` /
  `batiment` par identité, jamais de la caméra) : aplanir sous des centaines de bâtiments à chaque image
  coûtait environ 1 s par image sur un centre-ville. Il prend la matière même du Sol ; le Sol plat est
  percé dessous par un masque au pochoir sans test de profondeur (avec, il lutterait avec le relief
  presque plat : moiré).
- **Le relief et les dessins drapés ne projettent jamais d'ombre** : `marquerProjectionDOmbre3D` les
  reconnaît à `userData.relief` / `userData.dessinAuSol`, pas à leur hauteur (sinon acné d'ombre).
- **La hauteur d'un point suit les triangles du maillage** (diagonale (i+1, j)–(i, j+1)), pas une
  interpolation bilinéaire : sinon ce qui est posé dessus passe dessous.
- **Performance** : pendant un coup de pinceau, les Tracés sont figés (`figerLesTraces3D`) et l'aperçu
  bridé à 8 images/s.
- **Les boutons et listes du menu sont construits une fois et seulement remis à jour** : le menu est
  repassé à chaque dessin, et un bouton remplacé entre l'appui et le relâcher perd le clic.
