# L'Éditeur de bâtiment

*[English version](../en/building-editor.md)*

## Rôle

L'Éditeur de bâtiment construit un bâtiment en vue de dessus, niveau par niveau : murs, ouvertures,
pièces, escaliers, toits, revêtements et mobilier fixe, avec un aperçu 3D. Un bâtiment est un
**Modèle** : il s'enregistre dans la bibliothèque (`<dossier de Projets>/Batiments/`) et se place
dans une Case ou une Scène, où il devient une **copie indépendante** embarquée dans l'Élément.

On ouvre l'éditeur par le bouton du bandeau, par « Créer un bâtiment » au clic droit d'une Scène, ou
par « Modifier » sur un bâtiment placé (on retouche alors sa copie). C'est un écran central unique,
comme le Lecteur : l'ouvrir ferme l'Éditeur de modèle et le Lecteur.

## Fichiers

Tout ce qui décide est **pur** (sans DOM ni three) et testé sous Node ; l'écran et le rendu ne font
que dessiner et relayer les gestes.

| Fichier | Ce qu'il porte |
|---|---|
| `src/batiment.js` | Le format : créer, relire (`normaliserBatiment`), écrire, nommer les fichiers. |
| `src/batiment-niveaux.js` | Les niveaux : étages, sous-sols, élévations déduites, duplication. |
| `src/batiment-trace.js` | Le tracé des murs : aimantation, jonctions en T, rectangles, déplacement de sommets. |
| `src/batiment-geometrie.js` | La forme des murs jonctions comprises (onglets), et leur découpe aux ouvertures. |
| `src/batiment-pieces.js` | Les pièces, déduites des murs (faces du graphe), îlots, cours. |
| `src/batiment-ouvertures.js` | Portes, fenêtres, baies, passages : placement et retouches. |
| `src/opening-trim.js` | PUR. L'habillage d'une ouverture : encadrement, volets (aucun, ouverts, fermés), « Appliquer » à un étage ou au bâtiment. |
| `src/balconies.js` | PUR. Les balcons : individuel ou filant, où ils courent et se raccordent, leurs boîtes ; jamais au rez-de-chaussée. |
| `src/timber-framing.js` | PUR, UN ESSAI. Les colombages sur les façades d'un bâtiment qui porte `timber` ; rien ne le pose encore. |
| `src/batiment-escaliers.js` | Escaliers droits, en L, en U : marches, trémie, validité, aimantation. |
| `src/batiment-toits.js` | Les toits par niveau : forme couverte, pans, bordures. |
| `src/batiment-squelette.js` | Le squelette droit pondéré, pour les toits des formes en L, T, U. |
| `src/batiment-cours.js` | Une cour (pièce devenue vide) prolongée aux étages du dessus. |
| `src/batiment-revetements.js` | Les revêtements (texture, couleur) des murs, sols, plafonds et façade. |
| `src/batiment-mobilier.js` | Les meubles fixes posés dans l'éditeur. |
| `src/batiment-plan.js` | La vue de dessus : repère, grille, zoom, cadrage. |
| `src/batiment-3d.js` | Le constructeur 3D, partagé par l'aperçu, les vignettes et les Cases. |
| `src/batiment-element.js` | Le bâtiment placé : l'Élément, son encombrement, ses masques et sa coupe. |
| `src/batiment-murs-devant.js` | Les murs entre la caméra et l'intérieur, masqués à la demande. |
| `src/batiment-pose-ui.js` | « Poser dans ce bâtiment » depuis la fiche d'un Personnage ou d'un Objet. |
| `src/batiment-store.js`, `src/batiment-bibliotheque.js`, `src/batiment-vignettes.js` | La bibliothèque : lire, écrire, renommer, lister avec les modèles, vignettes. |
| `src/batiment-icones.js` | Les pictogrammes SVG des réglages. |
| `src/batiment-editeur-ui.js` | L'écran : vue de dessus, aperçu 3D, menu, outils, annulation. |
| `electron/main.js` (`batiments:*`) | Les entrées-sorties disque, dans `Batiments/`. |

## Données

**Unités et repère** : des **mètres**, dans le repère du bâtiment (x vers la droite, z vers le bas en
vue de dessus, y vers le haut en 3D, origine libre). C'est l'Élément placé qui convertit vers la Scène.

**Le fichier** `*.batiment.json` (`VERSION_BATIMENT = 1`) :

```
{ version, nom,
  niveaux:    [{ id, nom, elevation, hauteur, dalle, toit? }]
  murs:       [{ id, niveauId, a:{x,z}, b:{x,z}, epaisseur, hauteurPropre?, revetement? }]
  ouvertures: [{ id, murId, type, le, y, largeur, hauteur, battants, coulissant, vitre, sens,
                 charniere, dessus, encadrement?, volets?, voletsFermes?, couleurVolets?,
                 balcony?, balconyDepth?, railing?, railingColour? }]
  escaliers:  [{ id, niveauId, type, depart:{x,z}, angle, largeur, sens, contremarches, rampe }]
  pieces:     [{ id, niveauId, nom, repere, vide?, murs?, sol?, plafond? }]
  elements:   [{ id, niveauId, modelFile, nom, x, z, rotY, echelle, dims, base, colle?, y? }]
  facade?, toit }
```

- **Niveaux** : `elevation` est le dessus du plancher, `hauteur` la hauteur sous plafond, `dalle`
  l'épaisseur du plancher, sous l'élévation. Les élévations se **déduisent** (`recalerNiveaux`) ; le
  rez-de-chaussée reste à 0, les sous-sols ont une élévation négative.
- **Murs** : un mur par niveau ; deux murs ne se touchent que par leurs bouts.
- **Ouvertures** : rattachées à un mur ; `le` est la fraction de la longueur du mur où tombe leur
  centre, `y` la hauteur d'allège. Types : `porte`, `fenetre`, `baie`, `passage`.
- **L'habillage d'une ouverture** (`src/opening-trim.js`, pur) : ce qui l'habille en façade. Un encadrement
  (fenêtres et portes) : `encadrement`, `true` ou sa couleur. Des volets (fenêtres) : `volets` (elle en a),
  `voletsFermes` (ils sont fermés, les deux vantaux devant la vitre ; sinon ouverts à plat contre le mur, à côté
  de la fenêtre, chaque vantail d'une demi-fenêtre ou de la place qu'a son côté, `shutterLeaves` : deux fenêtres proches se partagent l'intervalle), `couleurVolets`. `trimOf(o)` les lit (`{ surround, surroundColour, shutters: 'none' | 'open' |
  'closed', shutterColour }`), `trimFields(trim, type)` les écrit, tous, pour qu'un habillage retiré le soit
  vraiment. Un lieu réel réaliste les pose aussi. Dessiné sur la face extérieure, le côté sans pièce
  (`outsideOf` : la même question pour le dessin et pour « Appliquer »). Dans l'éditeur : la sous-section
  « Habillage », la dernière du formulaire d'une ouverture, aux deux moments (l'ouverture à poser, l'ouverture
  choisie ; le panneau défile jusqu'au formulaire d'une ouverture quand on la choisit, une fois,
  `montrerLOuvertureChoisie` : il est sous les autres sections, hors de vue) : une case « Encadrement » et sa couleur, « Volets : Aucun / Ouverts / Fermés » et leur couleur,
  puis « Appliquer : À cet étage / À tout le bâtiment » (`applyTrim`) : chaque fenêtre et porte des façades
  prend ce que son type peut avoir (une porte : l'encadrement) ; une porte entre deux pièces, une baie et un
  passage sont laissés ; une seule étape d'annulation, aucune si rien ne changerait.
- **Les balcons** (`src/balconies.js`, pur) : un balcon appartient à une ouverture (fenêtre, porte ou baie),
  réglé dans son habillage : `balcony` (`'single'` ou `'running'` ; absent : aucun), `balconyDepth` (0,9 m par
  défaut, de 0,4 à 3), `railing` (`'bars'`, `'wall'`, `'glass'`), `railingColour`. `balconiesOf(batiment)` dit
  quels balcons le bâtiment a : un balcon individuel fait la largeur de son ouverture plus 20 cm de chaque
  côté ; des ouvertures VOISINES du même mur et du même étage, toutes en « Filant », partagent un seul balcon, de
  la première à la dernière (une ouverture entre elles qui n'est pas filante le coupe en deux ; le balcon prend
  la profondeur et le garde-corps de sa première ouverture (l'éditeur les écrit donc sur TOUTES les ouvertures qui
  partagent le balcon, quelle que soit celle qu'on retouche, en une étape d'annulation : `runOf`, `setRunBalcony` ;
  le formulaire de n'importe laquelle montre alors ce qui est dessiné)) ; quand TOUTES les ouvertures de façade de l'étage
  sont filantes, le balcon court sur toute la longueur de chaque mur et fait le tour des angles (`joinCorners` :
  à un angle sortant l'un des deux continue de sa profondeur et le ferme, l'autre s'arrête, ouvert ; à un angle
  rentrant l'un s'arrête avant : deux dalles ne partagent jamais le même endroit). Jamais au rez-de-chaussée ni
  sur un mur entre deux pièces (`balconyAllowed` ; dans le formulaire les choix sont grisés, la raison en
  infobulle). L'ouverture derrière un balcon descend au sol (`withBalcony` : `y: 0`, son haut gardé) et remonte à son allège d'avant (`sillBefore`) quand on retire le balcon.
  « Appliquer » prend le balcon avec l'habillage (`applyBalcony`) et épargne le rez-de-chaussée. Dessinés par
  `construireBalcons` (batiment-3d.js) d'après `balconyBoxes` (une dalle de 15 cm dont le dessus est le sol, un
  garde-corps de 1 m le long du devant et des bouts fermés : deux lisses et un barreau tous les 11 cm au plus, ou
  un muret, ou des vitres sous une lisse), ⚠️ UN SEUL MAILLAGE PAR MATIÈRE POUR TOUT LE BÂTIMENT
  (`boxesGeometry`) : mesuré sur un immeuble de 4 niveaux avec un balcon autour de chaque étage, 15 570
  triangles de plus (19 510 contre 3 940) et 5 ms de plus à construire. Non dessinés : les loggias ; un
  Personnage ne s'aimante pas sur un balcon.
- **Les colombages, ⚠️ UN ESSAI** (`src/timber-framing.js`, pur) : fait pour mesurer ce que coûtent des façades
  à pans de bois avant d'aller plus loin ; RIEN DANS L'APPLICATION NE LES POSE (ni l'éditeur ni un import, et
  `timber` n'est pas encore dans le format persisté). Un bâtiment qui porte `timber`
  (`{ colour?, pattern?, groundFloor? }` ; motifs `'posts'`, `'braces'` par défaut, `'cross'` ; le
  rez-de-chaussée laissé nu sauf demande) a chaque façade de chaque niveau charpentée (`timberBoxes`) : une
  sablière basse et une haute, un poteau à chaque bout et de chaque côté de chaque ouverture, un linteau sur
  chaque ouverture et une traverse sous chaque fenêtre, des poteaux pour qu'aucune travée ne dépasse 1,5 m, et
  le motif dans chaque travée pleine de 60 cm ou plus. Les poutres sont des boîtes larges de 16 cm, en saillie
  de 3,5 cm sur le mur (leur dos enfoncé de 1,5 cm : deux feuilles dans un même plan mouchettent), ⚠️ UN SEUL
  MAILLAGE pour tout le bâtiment (`orientedBoxesGeometry`, enroulé vers l'extérieur quel que soit le sens du
  mur ; `construireColombages`). Mesuré sur Eguisheim rejoué (82 bâtiments, tous charpentés au-dessus du
  rez-de-chaussée) : 348 310 triangles nus, 487 414 avec poteaux (+40 %), 530 998 avec écharpes (+52 %),
  574 582 avec croix (+65 %) ; les construire tous prend 2 à 9 % de plus (environ 400 ms nus, la mesure
  bougeant de 15 % d'une passe à l'autre). Non traités : les pignons.
- **Pièces** : seuls le nom, le `repere` (un point intérieur) et les revêtements sont gardés ; la forme
  se recalcule. `vide: true` fait une cour.
- **Toits** : un par niveau (`niveau.toit`, absent = plat) : `{ type, pente, debord, sens, bordure,
  revetement }`. Le champ `toit` au niveau du bâtiment est relu et gardé, mais n'est pas dessiné. Un pignon de
  2,2 m de haut ou plus et de 2,5 m de large ou plus reçoit une fenêtre sous sa pointe (`fenetreDuPignon`,
  `GABLE_WINDOW` : 0,7 × 1 m, avec 0,25 m de marge sous les pans), dessinée, pas enregistrée.
- **Revêtements** : `{ texture: 'int:<id>' | 'tex:<dossier>' | null, couleur: '#rrggbb' | null }`.

Une valeur illisible prend sa valeur par défaut, un mur illisible est écarté, un champ inconnu est
gardé tel quel. Les règles communes aux fichiers sont dans [persisted-data.md](persisted-data.md).

**Le bâtiment placé** : un Élément `type: 'objet3d'`, `objType: 'batiment'`, qui embarque le bâtiment
entier dans `batiment`, et `batimentSource` (le fichier d'origine, informatif). Ses réglages
d'affichage (niveau de coupe, éléments masqués, murs de devant) sont dans `affichage`.

## Déroulé

1. **Tracer** : l'écran convertit le pointeur en mètres (`batiment-plan.js`), `aimanter` propose le
   point retenu (sommets, guides, angle par pas de 15°, longueur au centimètre ; Alt coupe tout), puis
   `ajouterMur` l'insère. Un mur qui finit au milieu d'un autre le coupe en deux (`couperMur`) ; un mur
   qui en croise un autre est refusé (`croiseUnMur`).
2. **Pièces** : après chaque modification, `actualiserPieces` parcourt les faces fermées du réseau des
   axes et réattribue noms et revêtements par le `repere`.
3. **Toute modification** passe par `modifier(b => …)` dans l'écran : une étape d'annulation (200 au
   plus), puis actualisation des pièces, redessin de la vue de dessus et de l'aperçu.
4. **3D** : `construireBatiment3D` extrude les polygones de `polygonesDesMurs`, les tranche aux
   ouvertures, pose sols, menuiseries, escaliers, toits et meubles. Le même constructeur sert à
   l'aperçu, aux vignettes et aux Cases.
5. **Enregistrer** : `ecrireBatiment` puis le pont `batiments:write`. **Placer** :
   `creerElementBatiment` copie le bâtiment dans un nouvel Élément.

## Étendre

- **Un type d'ouverture** : l'ajouter à `TYPES_D_OUVERTURE` et `DEFAUTS_OUVERTURE` (`batiment.js`),
  son dessin dans `batiment-3d.js` et la vue de dessus, son icône dans `batiment-icones.js`.
- **Un type de toit** : `TYPES_TOIT` et `geometrieDuToit` (`batiment-toits.js`), puis l'icône.
- **Un champ** : l'ajouter, ne jamais en renommer un ; le relire dans `normaliserBatiment` avec une
  valeur par défaut.

## Tester

`tests/batiment*.test.mjs` couvrent le format, le tracé, les pièces, les ouvertures, les niveaux et
sous-sols, les escaliers, les toits, les cours, les revêtements, le mobilier, les murs de devant, la
pose et la bibliothèque. À l'écran : tracer un rectangle et une cloison, vérifier les deux pièces,
poser une porte, ajouter un étage et un escalier, changer le toit, enregistrer, placer dans une Scène.

## Pièges

- **Ne pas faire toucher deux murs ailleurs qu'à leurs bouts** : les pièces ne se déduisent plus.
  Passer par `ajouterMur`, qui coupe le mur touché.
- **Ne pas régler une élévation à la main** : elle est écrasée par `recalerNiveaux`.
- **Ne pas dessiner un bâtiment avec un autre constructeur que `construireBatiment3D`** : le bâtiment
  placé ne serait plus celui de l'aperçu.
- **Ne pas lier un bâtiment placé à son fichier** : c'est une copie, retoucher le fichier ne doit pas
  le changer.
- **Ne pas créer un renderer par vignette** : les contextes WebGL s'épuisent ; `batiment-vignettes.js`
  en garde un seul.
- **Ne pas dessiner deux faces par la même ligne** : de loin, elles scintillent en pointillé. Le dessus d'un
  mur n'est pas construit sous un mur du niveau du dessus (`coveredBy`), une face entre deux morceaux d'un mur
  coupé par une ouverture se réduit au tableau, et un toit en pente est dessiné
  `ROOF_CLEARANCE` au-dessus de l'arête haute des murs, par laquelle son plan passe.
- **Ne pas extruder une forme sans `extrusionUV`** : three.js pose le côté d'une extrusion d'après son x ou
  son y seul, et la texture s'étire sur chaque côté de biais.
