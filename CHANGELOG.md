# Journal des versions

Ce que chaque version apporte, séparé en deux : **ce qui change pour vous** — visible en utilisant
l'application — et **sous le capot** — le travail interne, qui n'a d'intérêt que si vous lisez le code.

`tools/release-notes.mjs` publie la section correspondant au tag lors de la release GitHub, avec la
liste complète des commits repliée en dessous. Un titre doit valoir exactement `## vX.Y.Z` : sans
correspondance, la release retombe sur la liste des commits, qui ne ment jamais.

Écrit en français uniquement, contrairement aux README et à `docs/`. C'est délibéré : ce fichier
résume des messages de commit, eux-mêmes en français, et doubler un journal qui s'allonge à chaque
version coûterait plus qu'il ne rapporte.

---

## v1.18.0

**Votre IA corrige une Scène.** Branchée à Storyboarder, votre IA ne se contente plus de lire une Scène : elle
peut la rapprocher du lieu réel. Vous lui demandez de corriger un lieu importé, et elle règle les bâtiments
(niveaux, fenêtres, portes, revêtements, toits), les sols, les arbres et les objets, ajoute ce qui manque (un bâtiment, une haie, une pelouse, un banc), prend
des textures et des modèles dans les stores, et se compare aux photos de rue du lieu. Chaque changement
s'applique tout de suite, et vous les revoyez ensuite un par un.

### Ce qui change pour vous

**Ce que l'IA sait faire.** Corriger un bâtiment : le nombre et la hauteur de ses niveaux, ses fenêtres et sa
porte (par travées), les murs aveugles, la matière et la teinte de ses façades, son toit. Corriger le sol :
la matière, la teinte et la hauteur des Zones et des Tracés (une place et les rues qui la traversent d'un seul
geste). Corriger les objets : déplacer, redimensionner (le pied de l'arbre reste en place), changer d'essence
ou de modèle, retirer, copier, en ajouter. Créer ce que l'import a manqué : un bâtiment (un rectangle ou
un contour, ses niveaux, son toit, ses matières, percé comme ceux de l'import), un Tracé (route, mur, clôture,
haie), une Zone ; ce qui sort de la zone de la Scène ou tombe sur un autre bâtiment est refusé. Chercher et télécharger dans les stores : des textures de Poly
Haven et d'ambientCG, et, si votre compte Sketchfab est connecté, des modèles libres et légers ; ils sont
crédités dans la Scène. Voir : la Scène de dessus, ou depuis un point de la rue comme une photo, et les photos
de rue (Panoramax) d'un bâtiment ou d'un point, pour comparer.

**Revoir ses changements.** Une Scène que l'IA a modifiée montre un bandeau « Votre IA a modifié cette Scène :
N changements à revoir ». « Revoir » ouvre la liste, groupée par bâtiment ou par objet ; survoler un
changement montre la Scène avant et après. « Refuser » marque un changement (il se reprend par « Garder »),
« Valider » défait d'un coup les changements refusés et supprime les textures et modèles téléchargés pour la
Scène que plus rien n'utilise. Ctrl+Z défait un appel entier de l'IA. Le manuel en parle dans « Scène depuis
un lieu réel » et « Changements de votre IA ».

**Un guide pour l'IA.** L'IA lit, avant de corriger, un guide écrit pour elle : l'ordre des corrections, comment
compter les niveaux et les travées sur une photo, ce qu'il ne faut pas toucher, quand regarder, quand
s'arrêter, ce que vous allez revoir.

### Sous le capot

- Les outils de la connexion passent de quatre à une vingtaine, dont : `read_building`, `place_photos`, `set_building`,
  `set_openings`, `set_ground`, `edit_objects`, `add_object`, `add_building`, `add_path`, `add_zone`, `search_textures`, `use_texture`,
  `search_models`, `use_model`, `correction_guide`, et `scene_preview` avec une vue `from`.
- Chaque outil qui écrit passe par `deps.change` (`src/ai-changes.js`) : une étape d'annulation, un
  changement au journal, les images avant et après ; les décisions de chaque outil sont pures
  (`building-corrections.js`, `scene-corrections.js`, `ai-store-rules.js`, `street-photos.js`,
  `mcp-guide.js`) et testées sur de vraies Scènes.
- La revue : `src/ai-review.js` (décisions pures) et `src/ai-review-ui.js` (bandeau et fenêtre).
- Un test piloté rejoue une séance de correction entière sur un lieu enregistré
  (`tests/app/ai-correction-session.test.mjs`) ; `tests/mcp-guide.test.mjs` garde le guide contre les vrais
  outils.
- Documentation : `docs/en|fr/mcp.md` mis à jour, `docs/en|fr/correction-guide.md` pour le guide.

## v1.17.0

**Les modèles de Sketchfab se téléchargent.** On se connecte à son compte Sketchfab depuis le store,
dans son propre navigateur, et un modèle s'ajoute à « Mes modèles » d'un clic, crédité à son auteur,
dans la qualité de textures choisie.

### Ce qui change pour vous

**Se connecter à Sketchfab.** En bas de l'onglet Sketchfab : l'état de la connexion à gauche (votre
nom en couleur), le bouton au centre, la mention de Sketchfab à droite. « Se connecter » ouvre la page
de Sketchfab dans votre navigateur habituel : vos connexions (Google…), votre gestionnaire de mots de
passe et votre double authentification y servent, et Storyboarder ne voit jamais votre mot de passe.
Une page aux couleurs de l'application confirme la connexion. Les messages sont courts, la raison
complète s'affiche au survol ; une session expirée le dit.

**Télécharger depuis Sketchfab.** Dans la fiche d'un modèle, « Télécharger », ou « Se connecter et
télécharger » si vous ne l'êtes pas encore. Le modèle est rangé dans « Mes modèles » et crédité comme
ceux de Poly Haven ; un modèle que Sketchfab ne propose qu'en archive glTF est rassemblé en un seul
fichier.

**Choisir la qualité des textures.** La flèche du bouton propose 1k, 2k ou d'origine, quand le modèle
a des textures plus grandes. Les textures sont réduites sur votre ordinateur après le téléchargement
(un modèle de 16 Mo passe à 4,6 Mo en 1k). Les caractéristiques de la fiche et l'avertissement
« Modèle lourd » suivent la qualité choisie, sur Sketchfab comme sur Poly Haven.

**Licences et crédits.** Un avertissement dans la fiche pour les licences non commerciales (NC) et
sans modification (ND), dans le store comme dans « Mes modèles ». Les crédits d'une planche exportée
donnent aussi le lien vers le profil de l'auteur.

**Des vignettes et des fiches plus propres.** Les vignettes des deux stores sont recadrées sans bord
visible ni copie floue du modèle : une image au fond varié couvre sa carte, une image au fond uni
garde sa marge. Dans la fiche, une image en paysage donne sa forme au cadre. Les modèles de Sketchfab
ont dans « Mes modèles » une vignette rendue par l'application, comme les autres.

**Les messages du store.** « Recherche… » s'affiche avec un indicateur animé, centré dans la liste, et
une erreur avec une icône ; la page suivante s'annonce en bas de la liste. Dans une fiche, rien ne
s'affiche plus sous les boutons : « Déjà téléchargé » et « Remplacer » s'expliquent au survol, la
mention de la source est en bas à droite des informations.

**Le carrelage du Sol** est ramené à des carreaux de 60 cm.

### Sous le capot

- Connexion OAuth (Authorization Code, client public, sans secret), page de retour sur
  `127.0.0.1:53682` le temps de la connexion seulement ; le jeton reste chiffré dans le processus
  principal (`safeStorage`) et n'atteint jamais l'interface.
- Les requêtes du store qui échouent s'écrivent dans le terminal ; un délai dépassé se distingue d'une
  absence de réseau (délai porté à 20 s).
- `src/glb-images.js` (lire et réécrire les images d'un `.glb`, pur et testé) et
  `src/glb-reduction.js` (réduction au canevas) ; `electron/bibliotheque/gltf-archive.js`.
- Recadrage des vignettes vérifié sur de vraies vignettes Sketchfab et Poly Haven.
- L'import de plans d'architecte (#456) a été essayé puis retiré : trop peu fiable ; sa trace reste
  dans la documentation.
- Documentation scindée : `docs/` décrit le fonctionnement actuel (EN et FR), les raisonnements vivent
  dans un dépôt privé ; le code s'écrit désormais en anglais.

## v1.16.0

**L'Éditeur de terrain.** Le sol d'une Scène se façonne désormais dans son propre éditeur, comme les
bâtiments : relief, Zones, Tracés et eau, en vue de dessus avec un aperçu 3D, et rien n'arrive sur la
Scène avant « Valider ».

### Ce qui change pour vous

**L'Éditeur de terrain.** Un bouton à la montagne dans le bandeau (une fenêtre demande la Scène, avec
une recherche quand la liste est longue ; grisé sans Scène), ou « Modifier le terrain » au clic droit
d'une Scène. La vue de dessus de la Scène, un aperçu 3D par-dessus, et un menu qui change selon ce
qu'on fait : celui de la Scène (sa liste rangée en Éléments, Bâtiments, Zones, Tracés, repliables,
avec une recherche), celui de chaque outil, celui de l'objet choisi. Commandes en tête, Valider,
Recadrer et Quitter en bas, toujours visibles. Ctrl+Z et Ctrl+Y y annulent et rétablissent ; quitter
sans valider demande, puis rend la Scène telle qu'elle était.

**Le relief (R).** Un pinceau pour monter, creuser, aplanir ou adoucir le sol (molette : taille ; clic
droit : mode suivant ; maintenu sur place, il continue). Ce qui est posé suit : Personnages, Objets,
murets, Zones ; une route ou un chemin franchit un creux au lieu de s'y enfoncer ; le sol s'aplanit
sous un bâtiment. Une Scène chargée dans une Case apporte son relief. « Retirer tout le relief ».

**Les Zones (Z).** En rectangle ou au pinceau (clic droit pour passer de l'un à l'autre ; Maj gomme).
Une Zone se règle dans son menu : texture (l'Eau en fait un lac ou une mer, avec son niveau), couleur,
hauteur du sol (elle relève ou creuse le terrain, bords doux), pente et sens de la pente sur un cadran.
Clic droit sur la Zone choisie : un quart de tour ; maintenu, elle suit la souris.

**Les Tracés (T).** Route, chemin, rivière (qui creuse son lit et se remplit d'eau), muret, clôture,
haie, barrière : chaque genre se règle avant de poser (texture, couleur, largeur, hauteur, marquage,
profondeur) ; clic droit : genre suivant ; molette : largeur, sinon hauteur. Un aperçu montre le Tracé
tel qu'il sera, sur le plan et en 3D. Clic maintenu : le dernier point, et la ligne est finie.

**Dans les Scènes.** Les Zones et les Tracés ne se font plus qu'à l'Éditeur de terrain ; la liste des
Éléments les range dans « Terrain » (et « Non visible »), deux sous-catégories repliables ; clic droit
« Modifier » ouvre l'éditeur sur eux. « Vider la scène » au clic droit d'une Scène.

**Sélection en 3D.** Un Personnage, un Objet ou un bâtiment choisi est entouré de sa boîte 3D, orientée
comme lui, au lieu d'un rectangle approximatif.

**Bâtiments.** Une Case peut masquer les murs de devant d'un bâtiment (ceux face à la caméra), aussi
dans l'aperçu de l'éditeur ; après « Choisir ce qui est masqué », le bâtiment reste choisi ; la trémie
d'un escalier de sous-sol ne troue plus le plancher tant que le Sol est entier.

**Divers.** La section Commandes a une hauteur fixe par menu (le menu ne saute plus au choix d'un
Élément) ; la croix des champs de recherche prend les couleurs de l'interface.

### Sous le capot

- `terrain-editeur-ui.js`, `terrain-plan.js` (le plan, en mètres), `terrain-relief.js` (la grille de
  hauteurs, le pinceau, les rivières, les pentes, le profil franchissant), `terrain-zone-pinceau.js`
  (les Zones peintes, en cases de 50 cm).
- Le relief est rendu à la matière même du Sol, le Sol plat percé dessous par le pochoir des
  sous-sols ; ni lui ni les dessins drapés ne projettent d'ombre (le marquage des ombres les reconnaît
  à une marque, plus à leur hauteur).
- `rendreSceneVueLibre3D` : la Scène sous une caméra libre (l'aperçu de l'éditeur) ; les Tracés figés
  pendant un coup de pinceau (665 → 2 ms par image mesurés).
- `package.json` : le champ `license` renvoie au fichier LICENSE.

## v1.15.0

**Les mêmes gestes 3D partout, des sous-sols, et des Bulles habillées par le store.** On tourne
désormais un Personnage ou un Objet à la souris, la caméra se manie pareil d'un écran à l'autre, et
une section Commandes dit à chaque instant ce que font les gestes.

### Ce qui change pour vous

**Tourner un Élément à la souris.** Dans une Case ou une Scène, clic droit maintenu sur le
Personnage ou l'Objet choisi : de face, un plateau tournant (glisser à gauche ou à droite) ; de
biais ou de dessus (plus de 45° de plongée), un bouton rotatif (tourner autour de lui, un tour complet
sans inversion). Aimant tous les 90°, Ctrl par 15°, Alt libre, Maj plus fin ; R : un quart de tour.

**Déplacer un Élément.** Le glisser le déplace de côté (et en hauteur s'il n'est pas collé au Sol),
sans plus dériver en profondeur ; la molette l'avance ou le recule le long de la direction de la
caméra (Maj : plus fin).

**La caméra.** Un seul zoom, proportionnel à la molette, partout (aperçus, fenêtres, Éditeur de
modèle, plan du bâtiment, Cases, Scènes) ; Ctrl + molette zoome toujours. En mode Caméra, le glisser
droit déplace la vue, comme dans les Scènes. Le menu Caméra prend le repère de l'éditeur de bâtiment
(un clic sur Y ou X bloque le glisser sur cet angle), ses deux angles en champs, et le centre de
rotation ; il passe en tête du menu d'une Scène. Plus de repère dans l'image.

**Commandes.** Une section en tête du menu d'une Case, de son mode Caméra et d'une Scène liste les
gestes, selon l'Élément choisi et le geste de rotation actif ; les aperçus 3D les donnent en
infobulle.

**Fenêtres d'Élément.** Rotation, Inclinaison, Bascule, comme dans l'éditeur de bâtiment, chacune
avec un champ en degrés, et « Remettre droit ». La fenêtre d'un Objet reliait « Rotation
horizontale » au mauvais axe : corrigé.

**Configuration.** « Vitesse de rotation des objets » rejoint les vitesses de la vue ; les
sensibilités propres à une Case disparaissent (celles de la Configuration valent partout).

**Sous-sols.** Quatre boutons images dans « Niveaux » : ajouter un étage (N) ou un sous-sol (Maj+N),
dupliquer au-dessus (D) ou en dessous (Maj+D). Le rez-de-chaussée reste au Sol ; un sous-sol montre
le niveau du dessus, n'a pas de toit, et dans une Case le Sol le couvre ; il s'ouvre quand on coupe
le bâtiment au sous-sol.

**Bâtiments.** « Créer un bâtiment » aussi depuis une Case (« Placer dans la Case »). L'épaisseur
d'un muret et d'une haie se règle en centimètres.

**Bulles.** La texture du fond se choisit dans le store des textures, ouvert sur le tag livré
« Bulle de dialogue », retirable pour prendre n'importe quelle texture. La section Style passe en
second, et l'Apparence suit l'ordre forme, pointe, texture, couleur, opacité, écart intérieur.

**Polices.** La carte « Importer une police » en tête de la grille, comme dans les autres stores.

**Confirmations.** « Ne plus afficher ce message » sur seize confirmations choisies ; « Réafficher
les messages masqués » dans la Configuration.

### Sous le capot

- `rotation-objet-3d.js` (plateau ou bouton rotatif selon la plongée), `commandes-3d.js`,
  `orientation-champs.js` ; `facteurDeZoom3D` et `deltaMolette3D` (utils.js) pour tous les zooms.
- Sous-sols : `nbSousSols`, `recalerNiveaux(b, sousSols)`, `empriseDesSousSols` ; le Sol percé par
  un masque au pochoir (`MARQUE_SOL_PERCE`), le bâtiment posé par sa boîte hors Sol.
- Textures de Bulle `int:` / `tex:` par un résolveur (`definirResolveurDeTexturesDeBulle`) ; tag
  livré `bulle` dans la bibliothèque des textures.

## v1.14.0

**Le dépôt change d'adresse, et les éléments posés sur un toit y restent.**

### Ce qui change pour vous

**Nouvelle adresse.** Le projet vit désormais sur GitHub sous `Durzo-dev/storyboarder-bd`.
L'application y cherche ses mises à jour ; rien à faire de votre côté.

**Éléments sur le toit.** Un élément posé sur le toit ne peut plus en sortir : tiré au-delà, il
s'arrête au bord. Sa section Position ne garde que l'Élévation, une marge au-dessus du toit (utile
quand un modèle s'enfonce dans une pente) ; la molette la règle, 5 cm par cran (1 cm avec Maj), et
0 le repose sur le toit. « Sur le toit », « Collé au toit » et « Peut traverser les murs » ne sont
plus proposés : la place d'un élément, pièce ou toit, se choisit en l'ajoutant.

**Menu d'un élément de bâtiment.** Le curseur de taille rejoint la section Dimensions, sous la
largeur, la longueur et la hauteur : une section de moins.

### Sous le capot

- `ramenerSurLeToit` (batiment-toits.js) : un point hors du toit revient au bord le plus proche
  (face extérieure des murs, hors des cours).
- Adresse du dépôt mise à jour partout (attestation, installeur, publication, User-Agent du store,
  README, LICENSE).

## v1.13.0

**Des toits, des cours, et une icône.** Chaque niveau d'un bâtiment reçoit son toit automatiquement,
même sur des plans en L, T ou U ; une pièce peut devenir une cour ouverte au ciel ; l'application a
enfin son icône.

### Ce qui change pour vous

**Toits.** Section « Toit » de l'éditeur de bâtiment, par niveau, sur les pièces qui n'ont pas
d'étage au-dessus : plat (sans bordure, acrotère ou garde-corps), un pan, deux pans ou quatre pans ;
pente, débord, sens du faîtage, couverture (texture et couleur). Les formes en L, T ou U ont de vrais
toits en pente, avec arêtiers, noues et pignons des ailes. Un toit adossé à l'étage du dessus s'y
raccorde sans débord, sous son égout, comme une aile ou un appentis.

**Couvertures livrées.** Tuiles plates anciennes, tuiles canal et ardoise, proposées pour les toits.

**Éléments sur le toit.** « Ajouter un élément sur le toit » pose un modèle (une cheminée…) au plus
bas du toit sous son empreinte ; « Sur le toit » et « Collé au toit » dans sa section Position.

**Cours.** Supprimer une pièce fermée par ses voisines, ou posée au milieu d'une autre, en fait une
cour (hachurée) : ni plafond ni toit, le toit en pente l'entoure. Avec des étages au-dessus, une
fenêtre propose de la faire monter jusqu'en haut, murs tracés automatiquement (ou dit ce qui
l'empêche). Au-dessus d'une pièce, c'est une terrasse. « Refaire une pièce » la rend, « Supprimer la
cour » (ou Suppr) l'efface, à son niveau seulement.

**Aperçu 3D de l'éditeur de bâtiment.** Il recadre seul la construction à chaque changement, et tout
le bâtiment tient dans l'image quel que soit l'angle. Un bouton de sa barre active ou coupe ce
cadrage automatique ; bouger la caméra le coupe aussi.

**Store de modèles.** Ouvert pour choisir un modèle (Éditeur de modèle, « Importer un modèle »,
« Ajouter un élément »), il garde tous ses onglets : « Télécharger » sur un modèle en ligne le range
et le pose aussitôt.

**Icône.** L'application a son icône : exécutable, installeur, raccourcis, fenêtre.

**Corrections.** Un modèle articulé (anime_girl1) posé dans un bâtiment s'affiche et se mesure
correctement, et ne devient plus géant en traversant un mur. Le bouton de l'Éditeur de bâtiment
l'ouvre aussi depuis l'Éditeur de modèle. Dupliquer un niveau ne donne plus deux « Étage 1 ».

### Sous le capot

- `src/batiment-toits.js` : contour du toit par union des pièces découvertes (trous compris), méthode
  des plans pour les formes convexes, côtés adossés, pignons et rives.
- `src/batiment-squelette.js` : squelette droit pondéré (événements de côté, de scission, de sommet,
  soudure entre fronts pour les trous) et triangulation à ponts.
- `src/batiment-cours.js` : prolonger une cour aux étages (copie, erreur sans rien modifier) ;
  `supprimerCour` dans batiment-pieces.js.
- `cadrageOriente3D` (store-apercu-3d.js) : cadrage exact d'une boîte pour un angle de vue donné.
- L'icône vit dans `assets/icone/`, hors de la licence CC (tous droits réservés).

## v1.12.0

**Un éditeur de bâtiment, un store de textures, et des planches déjà dessinées qu'on importe.**
Les bâtiments se construisent désormais dans leur propre éditeur, sur plusieurs niveaux, habillés de
vraies textures et meublés, puis se placent dans les Scènes, où chaque Case choisit ce qu'elle en
montre.

### Ce qui change pour vous

**Éditeur de bâtiment.** Bouton maison du bandeau (H), « Créer un bâtiment » au clic droit dans une
Scène, ou « Modifier » sur un bâtiment placé. Une vue de dessus en mètres et un aperçu 3D en fenêtre
(ancrée à un coin, plein écran ou réduite). Murs aimantés (sommets, jonctions en T, angles, guides ;
Alt libre), pièces détectées et nommées avec leur surface, portes, fenêtres, baies et passages
(battants, coulissantes, vitrées, en arche, sens d'ouverture), escaliers droits, en L ou en U qui
percent le plafond, plusieurs niveaux (ajouter, dupliquer, réordonner sans casser d'escalier). Une
section « Commandes » en tête du menu dit, à chaque instant, ce que font les gestes.

**Revêtements.** Façade du bâtiment, murs, sol et plafond de chaque pièce : une texture et une
couleur, appliquées en direct. Une pièce née dans une autre en hérite.

**Mobilier.** « Ajouter un élément » dans le menu d'une pièce pose un de vos modèles en son centre :
on le déplace (aimanté aux murs), on le tourne, l'incline ou le bascule sur l'axe choisi, on règle sa
taille et son élévation ; il revient à sa place s'il finit dans un mur.

**Bâtiments dans les Scènes.** Un bâtiment se place en copie indépendante, et se range dans « Mes
modèles » (catégorie Architecture). Depuis la fiche d'un Personnage ou d'un Objet, « Poser dans ce
bâtiment » ouvre l'éditeur pour le placer dans une pièce, puis le ramène à sa place exacte dans la
Scène. Choisi dans « Éléments », un bâtiment placé montre « Affichage du bâtiment » : le couper à un
niveau, ou masquer des murs, plafonds et sols (choisis dans l'éditeur), pour filmer l'intérieur.
Chaque Case a son réglage.

**L'ancien outil de construction de la Scène est retiré**, comme « Ajouter → Murs », « Parois » et
« Bâtiments » au clic droit : on construit dans l'éditeur. Les murs, parois et pièces de vos Projets
restent tels quels, et « Modifier » en ouvre une copie dans l'éditeur.

**Store de textures.** Son bouton dans le bandeau : Poly Haven et ambientCG (1k, 2k, 4k pour les
bâtiments), import d'un dossier de textures, « Mes textures » avec fiche, aperçu 3D, poids, tags.
Un grand carré de texture ouvre le store filtré sur l'usage : Sol d'une Case, Zones de terrain,
routes et murets, revêtements de bâtiment.

**Couleurs.** Le Sol, les Zones de terrain et les Tracés se teintent, en direct. Un sélecteur de
couleur propre à l'application remplace celui du système dans tous les champs couleur (pipette,
retour à la couleur d'origine).

**Routes et Tracés.** La largeur d'une route se règle en mètres, la hauteur d'un muret en direct,
et le marquage au sol se décoche.

**Importer une planche.** Au clic droit dans le vide d'une Planche : une image de planche déjà
dessinée devient une Planche, ses Cases détectées. On les corrige sur la Planche (déplacer,
redimensionner, déformer, ajouter, retirer), on cadre l'image, on décrit chaque Case.

**Formats.** Les formats de Tome sont propres au Projet : créés en mm ou en px, renommés, supprimés
s'ils ne servent pas, depuis « Gérer les formats… ».

**Polices.** Cinquante-cinq polices DaFont intégrées, choisies par licence.

**Interface.** Une seule famille d'icônes au trait, plus aucun emoji ; un texte coupé par « … »
défile au survol ; le Lecteur passe ses réglages en pictogrammes ; une section « Commandes » en tête
du Lecteur, de l'Éditeur de modèle et de la correction des Cases ; les menus contextuels passent
devant les éditeurs.

### Sous le capot

- Le bâtiment est un fichier à part (`src/batiment.js`, en mètres), rangé dans `Batiments/` (pont
  `batiments:*`) ; un bâtiment placé embarque sa copie (`objType: 'batiment'`). Géométrie, pièces,
  ouvertures, escaliers, niveaux, revêtements et mobilier vivent dans des modules purs `batiment-*.js`.
- L'affichage d'un bâtiment placé (`affichage.jusquA`, `affichage.masques`) est un champ AJOUTÉ ;
  le rig coupé ou masqué garde la boîte du bâtiment entier (gabarit invisible).
- L'outil Construire de la Scène (environ 1 500 lignes) est retiré, avec ses couleurs et ses tests.
- Le store de textures (`src/textures-*.js`) suit le guide « Faire un store »
  (`docs/fr/store-guide.md`) ; les vignettes des stores se recadrent sur leur sujet.
- Un système de design généré (`docs/design-system.html`, `tools/design-system.mjs`) et des règles
  d'interface tenues par des tests (`docs/fr/interface.md`) ; échelle typographique et rayons en
  jetons.
- `docs/fr/gestes-3d.md` relève tous les gestes 3D de l'application, avec leurs incohérences.

## v1.11.0

**Une bibliothèque de modèles et de polices, des Chapitres, et un Lecteur pour relire vos Tomes.**
Les modèles 3D se cherchent en ligne et se rangent avec des tags, les polices des Bulles sont
complètes et extensibles, et un Tome se lit désormais comme un album.

### Ce qui change pour vous

**Bibliothèque de modèles.** Un bouton du bandeau (B) ouvre la bibliothèque. « Mes modèles »
montre vos modèles en vignettes, avec catégorie, tags, articulé ou statique, et les endroits où
chacun sert. Les onglets Sketchfab et Poly Haven cherchent en ligne, avec un aperçu 3D (clic gauche
pour tourner, clic droit pour déplacer, molette pour zoomer) ; Poly Haven se télécharge en un clic,
dans la qualité de textures choisie. La liste se charge au fil du défilement.

**Crédits dans les exports.** Les modèles venus d'une source en ligne et VISIBLES dans une Planche
sont crédités sous l'image exportée (PNG et PDF), licence comprise.

**« Non visible ».** Un Élément caché derrière un autre, ou hors du cadre, est signalé comme « Non
visible » dans la liste des Éléments, et n'est pas crédité dans les exports.

**Chapitres.** Facultatifs, entre les Tomes et les Planches, avec une numérotation qui reste
continue. On les crée, renomme, supprime (les Planches restent), réordonne et exporte ; on y glisse
des Planches.

**Le Lecteur.** Clic droit sur un Tome ou un Chapitre, puis « Lire » : une ou deux pages, sens de
lecture BD ou manga, première page à gauche ou à droite, vue livre où les pages se tournent,
défilement automatique, vue guidée case par case, miniatures et plein écran (F).

**Polices des Bulles.** Dix polices, une par usage, dont huit complètes : le gras et l'italique
sont dessinés par leur auteur. Deux interrupteurs, G et I, sous la police d'une Bulle ; une variante
qu'une police n'a pas est simulée, et marquée d'un ~. Les Bulles qui utilisaient une police retirée
s'affichent avec sa remplaçante, sans que vos fichiers changent.

**Mes polices.** Le bouton Aa ouvre vos polices, en grille ou en liste : leur détail (tous les
caractères, une phrase d'essai, la licence), des usages qui se gèrent comme des tags, et un filtre.
On en ajoute depuis un fichier (.ttf, .otf, .woff, .woff2), ou depuis l'onglet « En ligne », un
store de polices libres (Fontsource) avec un filtre « Complètes seulement ». Une police manquante
est signalée dans « Fichiers introuvables ».

**Gestes 3D.** Dans les Scènes, plus de mode Caméra : clic gauche maintenu pour tourner, clic droit
pour déplacer, molette pour zoomer, comme dans l'aperçu du store et l'Éditeur de modèle. Les
vitesses sont les mêmes partout, et se règlent dans la Configuration.

**Éditeur de modèle.** Bouton du bandeau, tout à gauche (E). La figure posée se choisit parmi vos
modèles, depuis la bibliothèque ; « Éditeur » dans la fiche d'un modèle l'ouvre directement.

**Configuration et Manuel.** La Configuration passe en trois onglets (Général, Projets, 3D). Le
Manuel range ses sections en groupes repliables, et une recherche trouve les mots tapés et les
surligne.

**Horizon.** Le bord du Sol ne se coupe plus au loin quand on dézoome : une brume à la couleur de
l'horizon l'efface.

### Sous le capot

- La racine du dépôt est rangée : le processus principal dans `electron/` (le store et la
  bibliothèque dans `electron/bibliotheque/`), `index.html` et `style.css` dans `src/`,
  CONTRIBUTING dans `.github/`.
- Nouvelles exceptions documentées pour le processus principal : `fonts:*` (les polices de
  l'utilisateur, lues jusque dans les WOFF2) et `fontstore:*` (Fontsource), sur le modèle de
  `models:*` et `images:*`.
- « Non visible » repose sur un rendu d'identifiants (`src/visibilite-3d.js`), qui voit
  l'occultation et pas seulement le cadre.
- Les vitesses des gestes 3D viennent d'une seule source (`src/utils.js`), lue par le store,
  l'Éditeur et les Scènes.
- Notes de conception nouvelles ou mises à jour : `lecteur.md`, `polices.md`, `non-visible.md`,
  `asset-store.md`, `architecture.md`, `missing-resources.md`.

---

## v1.10.0

**L'application devient Storyboarder BD, et vos Projets sont à l'abri des mises à jour.** Un nom
plus court, et la correction d'un défaut qui aurait effacé le dossier des Projets par défaut à la
première mise à jour.

### Ce qui change pour vous

**Storyboarder BD.** L'application change de nom. Elle se met à jour comme d'habitude : vos
réglages, la mémoire des menus et vos Projets suivent, rien n'est à refaire. Les raccourcis
Bureau et Menu Démarrer portent le nouveau nom.

**Vos Projets dans Documents.** Le dossier des Projets par défaut est désormais
`Documents\Storyboarder BD\Projets`. Il se trouvait à côté du programme, là où chaque mise à jour
efface tout. Si vous l'utilisiez, il est déplacé automatiquement, et un message vous le dit. Un
dossier choisi ailleurs dans la Configuration ne bouge pas.

### Sous le capot

- L'installeur déplace l'ancien dossier `Projets` vers Documents AVANT de désinstaller la version
  précédente (`build/installer.nsh`) ; l'application refait la vérification au démarrage
  (`projects-dir.js`). Une cible déjà occupée n'est jamais écrasée : « Projets (anciens) ».
- Au premier lancement sous le nouveau nom, réglages, attestation des mises à jour et mémoire des
  menus sont recopiés depuis l'ancien dossier de données. L'identifiant de l'application et le
  dépôt GitHub ne changent pas.
- Documentation des simulations (`STORYBOARD_SIMULER_MAJ`, `STORYBOARD_SIMULER_RESSOURCES`), de la
  reprise d'une release dont l'installeur échoue, et de la modale des ressources introuvables.

---

## v1.9.0

**L'application se met à jour toute seule.** Une nouvelle version s'annonce d'un bouton, se
télécharge et s'installe sans repasser par le site. Les menus se souviennent de ce qui est plié, et
un Projet dont les fichiers manquent dit enfin où il les a cherchés.

### Ce qui change pour vous

**Mises à jour intégrées.** Quand une version plus récente est publiée, un bouton « Mise à jour »
apparaît à côté du numéro de version. Il montre les nouveautés et le poids du téléchargement ;
l'application enregistre votre Projet, installe la mise à jour et redémarre.

**Mises à jour obligatoires.** Une version peut être déclarée obligatoire : l'application s'ouvre
alors sur un écran plein qui explique ce qu'elle apporte et propose de la télécharger.
L'application fonctionne hors ligne jusqu'à 14 jours d'affilée ; au-delà, un écran « Connexion
requise » le dit clairement, sans parler de mise à jour.

**Fichiers introuvables expliqués.** Si un Projet ouvert cite des modèles ou des images absents du
dossier des Projets, une fenêtre dit combien, où l'application a cherché, et comment corriger.
Choisir le bon dossier dans la Configuration les fait revenir aussitôt, sans redémarrer.

**Les menus se souviennent.** Les sections pliées à gauche (Tomes compris) et à droite (pour chaque
Case, Bulle ou Page), ainsi que les groupes Pièce et Bâtiment, gardent leur état d'une séance à
l'autre.

**Toutes les modales** ont leur croix de fermeture en haut à droite, et se déplacent en les
saisissant par leur titre.

Dans la Configuration, le bouton « Réinitialiser » du dossier des Projets s'appelle désormais
« Dossier par défaut », ce qu'il fait.

### Sous le capot

- Une attestation signée (Ed25519), republiée chaque nuit par GitHub Actions, dit quelle version
  est exigée ; l'application la vérifie avec une clé publique embarquée. Les releases construisent
  désormais l'installeur sous Windows et l'attachent avec `latest.yml`.
- `npm run obligatoire` marque une version obligatoire ; `npm run cles-attestation` crée la paire
  de clés (une seule fois). Voir `docs/fr/updates.md`.
- Fusibles Electron : intégrité de l'archive de l'application, ni `--inspect` ni `NODE_OPTIONS`.
- La CI était rouge depuis la v1.7 : trois tests supposaient présent un dossier tenu hors du dépôt.
  Elle teste désormais Node 22 et 24, Node 20 étant en fin de vie.
- Simulations pour le développement : `STORYBOARD_SIMULER_MAJ` et `STORYBOARD_SIMULER_RESSOURCES`.

---

## v1.8.0

**Le décor prend matière.** Le Sol, l'eau, le ciel et les Traces quittent les aplats et les
dessins pour des matières photographiées ou calculées, nettes de près comme de loin. Et une Case
chargée de modèles importés se redessine six fois plus vite.

### Ce qui change pour vous

**Douze Sols photographiés** : herbe, gazon, terre, sable, gravier, bitume, béton, neige,
carrelage, plancher, marbre et moquette. Ils restent nets en gros plan, ne laissent plus voir de
quadrillage quand on dézoome, et gardent du relief au loin. Les personnages et les objets reposent
sur le Sol au lieu de flotter au-dessus, sur toutes les matières.

**L'eau** est recalculée d'après Sea of Thieves : des vagues, un turquoise lumineux sur les crêtes à
contre-jour, un peu d'écume, le ciel de la Case qui s'y reflète.

**Un ciel** remplace le fond uni. Nuages de jour, nuit étoilée avec sa lune, et en Personnalisé la
couleur de la lumière ; le soleil et la lune sont dessinés là d'où vient la lumière, donc raccord
avec les ombres. Il est calculé, donc net à toute taille de Case. L'horizon rejoint le Sol sans
bande grise.

**Les Traces ont leur matière** : asphalte pour la Route, terre pour le Chemin, pierre pour le
Muret, bois pour la Clôture, feuillage pour la Haie, métal pour la Barrière. À la couleur par
défaut, la photo est affichée au naturel ; une autre couleur la teinte. La texture suit le tracé,
courbes comprises, et garde sa taille réelle quelle que soit sa longueur.

**Les grandes Scènes ne sont plus coupées au fond** : les murets et chemins lointains restaient
tranchés net.

**Plus rapide.** Sur une Scène chargée de modèles importés articulés, un rendu de Case est passé
de 108 ms à 17 ms, et un changement de Planche de près de 200 ms à 80 ms. Les modèles dont le
fichier porte deux fois la même image ne la chargent plus qu'une fois.

### Sous le capot

- **Le cuiseur de textures** sert le Sol et les Traces en 1024², décide toujours à l'échelle 512
  où ses seuils ont été calibrés, refuse deux jeux de cartes dans un même dossier, ne laisse plus
  survivre l'ancienne texture quand une recuisson change de nature, étire au lieu de recadrer une
  matière non carrée, et reconnaît un joint de parquet pris pour une couture.
- **Le Sol** : couche large multi-échelles, pavage anti-répétition (Heitz et Neyret) sur les
  matières qui l'acceptent, densité de texels commune, relief retiré (il n'existait pas et faisait
  flotter les personnages).
- **Le ciel** a d'abord été photographié (panoramas 4K puis 8K), puis entièrement calculé : une
  Case de 2 000 pixels ne recevait que 750 pixels d'un panorama 4K, et les étoiles devenaient des
  taches. Les panoramas et leur outil ont été retirés.
- **La sonde de performance** est revenue (`sonde.demarrer()` puis `sonde.rapport()` dans la
  console, avec une ligne de synthèse à copier). Elle a trouvé quatre coûts : la boîte d'un modèle
  articulé recalculée à chaque rendu, les rigs masqués des autres Cases parcourus à chaque rendu,
  la hauteur debout remesurée à chaque rendu, et les programmes de shader des Traces recompilés à
  chaque glissé. Consigné dans la dixième campagne de `docs/fr/rendering-performance.md`.
- **Les licences des textures** voyagent avec elles (`assets/textures/LICENSES.md`, 22 textures,
  toutes CC0), tenues par un test.
- **L'installeur** n'emporte plus les 145 Mo de cartes sources des textures.

### Ce que ce cycle a appris

Une mesure prise sur une planche réduite a fait croire un ciel photographié assez net : la
comparaison était rendue à 420 pixels, une Case en fait 2 000. Et la première sonde de performance
ne mesurait pas le chargement des modèles, parce qu'elle avait été démarrée après l'ouverture du
Projet ; un Projet lourd a été généré pour mesurer dans des conditions reproductibles.

---

## v1.7.0

**Une Bulle cesse d'être un ovale avec un triangle.** Elle a maintenant une forme, une pointe, une
matière, un trait, et tout cela se règle. Deux Bulles peuvent se souder en une seule. Et l'aspect
d'une Bulle, une fois trouvé, se range sous un nom et se repose ailleurs en un clic.

Le chantier est parti d'un relevé de planches publiées, mis en regard de chaque fiche de réglage.
Les proportions, les densités et les arrondis viennent de là, pas d'un goût : quand un réglage a
changé, c'est qu'un rendu avait été REGARDÉ à côté de sa source.

### Ce qui change pour vous

**Huit formes** : Ovale, Ovale à côtés droits, Rectangle arrondi, Rectangle net, Octogone, Étoile,
Écu et Tache. Le texte se replie sur la zone utile de la forme et non sur son encombrement, donc une
Étoile tient moins de mots qu'un rectangle de même taille. Le Rectangle net est le récitatif, la
boîte de narration, et naît sans pointe.

**Cinq pointes** : Triangle, Éclair, Courbe, Ronds ou Aucune. On attrape la pointe et on la fait
glisser pour la déplacer autour du contour et l'allonger. La pointe Courbe a un envers, par la case
« Inverser la pointe ». La chaîne de ronds espace ses ronds quand on l'étire, au lieu de les
grossir.

**Le trait a un motif et une régularité** : Plein, Pointillé, Tirets ou Épines, en Net ou en
Tremblé. Le tremblé donne un contour tracé à la main. Les épines donnent la Bulle de cri, une frange
de traits courts serrés le long du contour, dont la densité a été réglée sur la source en cinq
passes.

**Quatre matières photographiées** remplacent l'ancienne « Encre sombre » : vieux papier, glace,
lave et nuit étoilée. Une matière propose sa propre teinte tant qu'aucune couleur n'a été choisie,
parce qu'un vieux papier bleu ou une tache d'encre rose n'existent sur aucune planche. Le fond a
aussi une opacité : à 0 %, seuls le contour et le texte subsistent.

**Le texte des Bulles a un contour**, avec sa couleur et son épaisseur. Sur une glace craquelée ou
une coulée de lave, un lettrage sans contour se perd par endroits, et aucune couleur ne le sauve.

**Deux Bulles se fusionnent en une seule.** Cochez « Bulle fusionnable » sur les deux, décochée par
défaut pour que rien ne se soude tout seul dans un Projet existant, puis amenez l'une contre
l'autre : le contour de la paire s'affiche pendant le glissement et la question est posée au
relâchement. La Bulle fusionnée garde une zone de texte par lobe, chacune avec sa fiche. Ses lobes
se déplacent et se redimensionnent encore, mais jamais assez loin pour se décoller. « Séparer les
bulles » les détache, et supprimer un lobe dissout le groupe après confirmation, chaque Bulle
retrouvant l'aspect qu'elle avait avant.

**Les styles de Bulle.** Une nouvelle section « Style » garde l'aspect d'une Bulle sous un nom :
forme, pointe, matière, trait, réglages du texte. Le menu des styles enregistrés les repose sur
n'importe quelle autre Bulle, et Ctrl+Z revient en arrière. Un style se renomme et se supprime, et
le supprimer ne touche aucune Bulle. Les styles sont rangés avec les réglages de l'Application et
vous suivent d'un Projet à l'autre.

**Le ciel d'une Case suit son éclairage** : bleu clair de jour, bleu de nuit la nuit, au lieu d'un
fond unique quel que soit le mode.

**« Supprimer la bulle »** est entré dans le menu contextuel d'une Bulle. Et « Vider une Case » ne
supprime plus aucune Bulle : le chemin qui aurait dû le faire n'existait pas.

Le manuel intégré a été refondu sur ce chantier : quatre sections de Bulle pour trois, la prose
allégée de tout ce qui expliquait POURQUOI un réglage existe, qui vit dans les notes.

### Sous le capot

**Les quatre axes d'une Bulle sont des REGISTRES**, un par fichier, où chaque entrée DÉCLARE son
contour, ses appuis et ses défauts. Avant, deux formes vivaient dans un `if`. Un registre applique
partout la même politique : échec bruyant sur une clé inconnue, valeur par défaut explicite, et rien
ne bouge pour ce qui est déjà enregistré. Les clés persistées ne se reprennent jamais : les trois
formes retirées et l'ancienne « Encre sombre » survivent dans des tables d'alias.

**Un cuiseur de textures** transforme une photographie en grain carrelable, mesuré plutôt que
jugé. Il a démenti trois de mes chiffres à sa première vraie cuisson, dont un « 54 Ko » répété dans
cinq écrits sans être revérifié : le fichier en pèse 255. Le JPEG, qu'il visait, dégrade exactement
les deux grandeurs que l'outil existe pour tenir, parce qu'un encodeur JPEG ignore que l'image se
carrelle et trahit ses coutures. Sans perte, donc.

⚠️ **Le cache de textures avait une falaise.** La question posée était « faut-il un cache » ; la
réponse est qu'il existait et qu'il s'effondrait. Huit entrées, politique « la plus ancienne sort »,
et un dessin qui parcourt les Bulles dans l'ordre : l'entrée évincée est toujours exactement celle
qu'on redemande au tour suivant. Compté en interceptant `getImageData`, une teinte de plus faisait
passer une image de 0,03 ms à 63,5 ms. Une Planche est un balayage séquentiel par construction.

**Le dessin lui-même n'a jamais été le sujet** : la configuration la plus chère reste sous 1,3 ms
pour quarante Bulles, et une Bulle fusionnée ne coûte que 2,2 fois une Bulle nette malgré ses trois
passes de peinture.

⚠️ **Mon instrument de comparaison était faux, et il a fait écarter à tort deux réglages.**
L'utilisateur l'a repéré en demandant pourquoi le rendu de l'application ne ressemblait pas à mes
images. Le rasteriseur des planches de contact posait une encre pleine, sans couverture partielle :
un trait de 0,4 px en sortait noir sur un pixel entier là où un canevas en fait un gris. Il a
maintenant ses propres tests, et le premier qu'ils ont trouvé est que le suréchantillonnage seul ne
suffisait pas. Un instrument faux ne produit pas des mesures bruitées, il produit des décisions
fausses, et avec assurance.

**Une faute expédiée deux fois par deux tests successifs** : une Bulle était remplie avec le chemin
d'un rond de sa pointe, parce que les ronds se peignaient entre la construction du chemin du corps
et son remplissage. Compter les appels ne l'a pas vue ; exiger un chemin non vide non plus.
L'invariant qui la tient est l'ÉTENDUE du dernier chemin rempli.

Et une passe de relecture du manuel a trouvé ce qu'aucune garde ne pouvait trouver : une phrase
exacte le jour où elle a été écrite, devenue fausse deux commits plus tard, qui contredisait un
autre paragraphe de sa propre section.

La suite compte 3 705 tests, contre 3 146 à la v1.6.0.

---

## v1.6.0

**La lumière devient une chose qu'on règle, et les corps se mettent à porter une ombre.** Jusqu'ici
une Case était éclairée d'une seule façon, celle que le style posait depuis toujours. Elle a
désormais un soleil qu'on oriente, des sources qu'on pose dans la Scène, et — c'est le gros morceau —
des ombres portées.

Tout a été mesuré avant d'être décidé, sur le vrai GPU, avec un instrument vérifié à chaque fois
avant d'être cru. Il a menti cinq fois.

### Ce qui change pour vous

**Le soleil d'une Case** se règle dans la section Lumière du menu de droite : trois modes — Jour,
Nuit, Personnalisé. Jour est le défaut et reproduit exactement l'éclairage d'avant, au pixel près :
une Planche déjà dessinée ne bouge pas. En Personnalisé, un dôme montre d'où vient la lumière ;
cliquer-glisser déplace le soleil, clic droit glissé tourne la vue sans rien changer au réglage. La
couleur et l'intensité vivent sous le dôme, et « Réinitialiser » ramène la Case à l'état de base.

**Une Scène transmet son éclairage** à la Case qui la charge, comme ses Éléments ; les deux vivent
ensuite indépendamment.

**Des sources de lumière se posent dans une Scène** — clic droit → Ajouter → Lumière. Une sphère
lumineuse apparaît et éclaire la Case en plus du soleil. Elle se déplace comme un Élément, flotte à
la hauteur voulue sans passer sous le sol, et occupe un bloc à elle en tête de la liste des Éléments.
Sa fiche règle sa couleur, son intensité et sa portée ; son halo suit l'intensité, si bien qu'un
coup d'œil sur une Planche dit quelle source est forte. Deux cases à ne pas confondre : « Invisible
dans la scène 3D » éteint la source, « Afficher la sphère » ne masque que la bille.

**Les ombres portées**, enfin, s'allument par Case. Éteintes par défaut — toutes les Planches déjà
finies gardent leur aspect. Elles fonctionnent par deux interrupteurs hiérarchiques : la Case décide
qu'il Y A des ombres, chaque lumière décide si elle y participe. Le soleil y participe toujours ;
une source posée seulement si on le lui demande, source par source, parce que son ombre coûte six
fois le prix des autres. Les Chemins, Routes et Terrains reçoivent les ombres mais n'en projettent
jamais : ce sont des dessins plats posés sur le sol.

Le manuel intégré a gagné une section « Ombres portées » à lui.

### Sous le capot

**Cinq campagnes de mesure**, dans un vrai navigateur sur le vrai GPU, avec le three.js du dépôt
vérifié identique par son empreinte. Ce qu'elles ont donné : une source coûte 30 ms de compilation
la première fois, huit sources 252 ms ; l'ombre du soleil est quasi gratuite, huit sources qui
projettent coûtent 2 004 ms à la première rencontre — c'est ce chiffre qui a décidé du réglage par
source. Et la résolution d'une carte d'ombre est GRATUITE en temps : 1024, 2048, 4096 et 8192
rendent dans le même bruit, parce que le prix est une passe de profondeur sur la géométrie et non du
remplissage. Seule la mémoire l'arrête.

⚠️ **L'instrument a menti cinq fois**, et c'est le fil de ce cycle. `gl.finish()` ne synchronise
rien sous ANGLE ; `readPixels` sur le tampon d'affichage mesure le moniteur ; une boîte d'ombre
étirée au Sol coûte plein tarif pour 0,00 % de pixels changés ; basculer `shadowMap.enabled` change
le shader et n'est pas un A/B neutre ; et une sonde qui ne montre qu'un maillage isolé conclut « 0 %
» là où il y en a 1,83. La règle qui en sort tient en une phrase : **on vérifie d'abord que
l'instrument sait voir une présence, ensuite seulement on lit ce qu'il dit.**

**Quatre défauts signalés à l'usage**, tous d'une même famille. Un moiré sur les chemins — un ruban
plat sept millimètres au-dessus du Sol s'ombrait lui-même, la carte ne sachant pas séparer deux
surfaces si proches. Des ombres qui rampaient au zoom — la boîte suivait la caméra en continu, donc
la grille de texels se redessinait à chaque cran. Un mur de fond qui perdait son ombre — le champ
visible était mesuré à une seule profondeur alors qu'un tronc de vision s'élargit derrière. Et des
ombres absentes au redémarrage — non pas un défaut de persistance, mais un parcours de scène qui
tournait avant que les rigs existent, et un cache qui figeait le résultat.

⚠️ **Quatre mutations ont échappé, toutes pour la même raison** : un test vérifiait qu'un appel
EXISTE plutôt qu'il GOUVERNE. À la quatrième, la leçon a cessé d'être « écrire un test plus fin » :
la garantie elle-même était mauvaise, puisqu'elle reposait sur « tous les chemins pensent à
appeler ». Elle a été inversée — l'état de repos des ombres est éteint, et seul le rendu d'une Case
les allume puis les repose.

Deux constantes choisies à la main ont disparu en cours de route, remplacées par des grandeurs
dérivées d'une exigence énonçable. Une mutation équivalente a fait SUPPRIMER du code plutôt
qu'ajouter un test : un garde-fou dont on peut démontrer qu'il ne se déclenche jamais fait croire à
un danger.

La suite compte 3 146 tests.

---

## v1.5.0

**Tout ce qui a des os se pose, et se pose au même endroit.** La v1.4.0 avait appris à l'application
à poser un humanoïde importé, en passant par le corps plutôt que par les noms d'os. Restaient dehors
tous les autres : un chien, une araignée, un dragon, un cerbère. Et restait une question qu'on
pouvait encore éviter, celle de savoir OÙ l'on pose.

Un humanoïde a dix-huit emplacements connus d'avance. Une créature n'en a aucun : elle a des
CHAÎNES, que le fichier nomme comme il veut, et rien ne dit laquelle est une patte avant. Mesuré sur
dix-sept fichiers réels, 3 032 os : la reconnaissance humanoïde remplit quand même ses cases avec ce
qu'elle trouve, et range une patte de cerbère dans la case « tête ». Le silence est le vrai danger,
pas l'échec.

La réponse est en deux temps. D'abord un **archétype** — quadrupède, arachnide, radial, centaure,
serpentin, bipède ailé — qui dit quels RÔLES un corps de ce genre possède. Ensuite une pose qui vise
des rôles et saute ceux qui manquent : appliquée à un modèle qui a trois pattes de moins, elle en
pose trois de moins, sans rien casser.

### Ce qui change pour vous

**Une créature se pose dans l'Éditeur de modèle**, avec SES articulations à elle. Attrapez un point
et glissez : le geste suit l'axe réel de l'os, pas un axe supposé. Un repère orange dit ce que la
souris va faire, flèche ou anneau. Par défaut seules les articulations de l'archétype sont montrées,
en bleu vif ; survoler un membre, ou le titre de sa chaîne dans le panneau, révèle le reste de la
chaîne en bleu pâle. Une créature peut porter plus de cent os pilotables, les montrer tous d'un coup
ne servait personne.

**Les Animaux intégrés — oiseau, lézard, loup, griffon, singe — s'y posent aussi**, par le crayon de
leur fiche. Et ils **partagent leur bibliothèque de poses avec les créatures importées du même
archétype** : une pose faite sur le loup intégré est proposée à un chien importé.

**Les poses se rangent par archétype.** Un quadrupède ne voit que des poses de quadrupède. Une pose
appliquée à un autre modèle du même genre dit ce qui n'a pas atterri, plutôt que de le laisser
découvrir.

**Poser se fait dans l'Éditeur, et nulle part ailleurs.** Les trois fiches — Personnage, Animaux,
Modèles — ont perdu leurs curseurs et leurs points d'articulation. Viser un point parmi les
quarante-cinq d'un cerbère dans un aperçu de quelques centaines de pixels n'a jamais été confortable ;
l'Éditeur a la zone centrale entière. Une fiche décrit UN Élément ; ce qui vaut pour le fichier
entier — les articulations, le tableau de correspondance, la bibliothèque — vit dans l'Éditeur.

**L'écran de correspondance montre ce qui pilote**, une ligne par os, chacune disant d'où vient la
proposition. Il s'ouvre depuis l'Éditeur. Et il sait **reprendre une correspondance déjà faite** : deux
exports du même personnage, ou deux fichiers au même squelette, ne se corrigent plus deux fois — même
lorsque leurs os ne portent aucun nom exploitable.

**Une convention de couleur pour les boutons**, appliquée partout : orange pour valider ou ajouter,
gris clair pour naviguer, rouge pour supprimer, jaune pour renommer. Un bouton désactivé garde sa
couleur au lieu de changer de sens.

**Supprimer un Projet** depuis sa modale, en écrivant le mot SUPPRIMER en toutes lettres. Une
confirmation qui demande un geste, pas un clic distrait.

**Une dizaine de défauts signalés à l'usage, chacun mesuré avant d'être corrigé** : des modèles qui
arrivaient sous le sol, un crayon d'aperçu affichant « null », une créature ouverte avec les
articulations d'un humanoïde, des curseurs qui ne bougeaient rien, un survol qui mettait des secondes
à répondre, des Animaux qui s'ouvraient de dos, un aperçu de fiche qui ne se rafraîchissait qu'au
clic, un bouton Enregistrer qui restait gris sur un travail bien réel, et une pose où rien n'est
tourné qu'on pouvait enregistrer sous un nom.

### Sous le capot

Le corpus est la pièce maîtresse : dix-sept squelettes réels réduits à leur structure, 3 032 os, 488
chaînes. Il a servi à mesurer plutôt qu'à supposer, et il a démenti plusieurs de mes hypothèses —
elles sont consignées, avec leur chiffre, dans `docs/en/archetype-poses.md` et sa version française.

Un défaut est revenu trois fois sous trois visages : une fonction écrite pour un vocabulaire de pose
en reçoit un autre, et répond faux sans lever d'erreur. La règle qui en sort tient en une ligne, la
condition suit le vocabulaire et non la figure, et elle est écrite là où elle a été apprise.

Le format de Projet n'a pas changé d'un champ existant. Les identifiants d'articulations d'Animaux,
les clés de pose, les discriminants de type : tout ce qui est enregistré est resté tel quel, les
nouveautés se sont ajoutées à côté. Un Projet d'avant s'ouvre et rend à l'identique.

Le chantier s'est terminé par un inventaire du code mort, qui a rendu 618 lignes, dont une silhouette
2D de Personnage devenue inatteignable et une fonction validée par ses tests sur des données que
l'application ne produit jamais. Deux tests gardent la porte : aucun export sans appelant, aucun
identifiant CSS visé pour rien.

La suite compte 2 435 tests.

---

## v1.4.0

**Poser un modèle importé comme un Personnage.** La v1.3.0 ouvrait l'application aux fichiers venus
d'ailleurs, mais ils y arrivaient figés : on pouvait les placer, les tourner, les redimensionner —
pas les animer. Cette version leur donne le même vocabulaire de pose qu'au Personnage intégré.

Ce n'est pas une affaire de câblage. **Aucun fichier ne nomme ses os de la même façon**, et aucun ne
garantit dans quel sens ils pointent : sur les six fichiers d'essai, cinq conventions différentes.
Appliquer tels quels les angles du Personnage à un squelette importé produirait un membre qui part de
travers — sans qu'aucune erreur ne soit levée, ce qui est le pire des deux mondes.

La réponse est de **passer par le corps** : l'application mesure le haut, la droite et l'avant sur le
squelette lui-même, à partir d'os que la correspondance reconnaît, puis traduit chaque geste dans ce
repère-là. « Lever le bras » veut alors dire la même chose partout, quelle que soit la façon dont le
fichier a été exporté.

### Ce qui change pour vous

**Un modèle articulé se règle comme un Personnage.** Sa fiche gagne une section d'articulations —
des curseurs par articulation reconnue, et des points cliquables sur l'aperçu. Le bassin n'en a pas :
racine du squelette, le tourner ferait pivoter tout le personnage, ce que fait déjà l'Orientation.

**L'écran de correspondance.** Reconnaître un squelette est une affaire de conventions, et aucune
n'est universelle : l'application propose, vous corrigez. Chaque proposition dit d'où elle vient —
du nom de l'os ou de la structure du squelette — pour qu'on sache laquelle mérite un second regard.
Une correspondance validée cesse d'alerter, et l'Élément n'est créé qu'après validation.

**La bibliothèque de poses s'applique aux modèles importés**, depuis leur fiche ou depuis l'Éditeur
de Personnage — la même bibliothèque, partagée par tous vos Projets. Les poses couchées basculent le
modèle quel que soit son axe vertical, et sans changer sa taille.

**Changer de figure.** Un Élément articulé peut porter un autre fichier importé : la pose du corps
est conservée et retraduite pour le nouveau squelette. Les retouches faites aux curseurs, elles, sont
perdues — elles étaient exprimées dans les axes de l'ancienne figure et n'y voudraient plus rien dire.

**L'Éditeur de Personnage affiche le modèle**, pas une silhouette de substitution : ses poignées se
posent sur ses propres os. Poser un personnage trapu en regardant une figure élancée fait juger de
travers. Le panneau droit permet de choisir la figure sur laquelle on compose.

**Le Personnage intégré gagne les articulations qui lui manquaient** — cou, clavicules et chevilles,
avec des pieds pour que le mouvement se voie — et trois axes pour la tête et le torse : hocher,
tourner, pencher. Il parle enfin le même corps qu'un squelette importé.

**La taille se saisit en mètres.** La fiche d'un Élément 3D affiche sa hauteur réelle à côté du
curseur de pourcentage ; les deux se suivent, et c'est la hauteur qui est enregistrée.

**Les poses de base sont réduites à six** — debout, assis, allongé, course, accroupi, à genoux. Les
autres restent lisibles dans les Projets qui les citent : rien n'a été perdu, seule la liste proposée
a été resserrée.

**Cinq défauts trouvés en essayant de vrais fichiers**, tous invisibles sur un modèle simple : un
personnage réduit à ses articulations à l'écran ; un accessoire flottant à trois fois la hauteur du
corps, correctement lié mais projeté hors de lui par sa géométrie de liaison ; un modèle qui
atterrissait hors de sa Case ; une boîte de sélection trop large ; un aperçu rogné en haut. Chacun a
été mesuré avant d'être corrigé, et les hypothèses fausses sont consignées dans le code.

### Sous le capot

Le changement de repère est écrit sur des tableaux de nombres, sans dépendance au moteur 3D, pour
que la seule chose capable de tordre silencieusement un personnage soit vérifiable sous Node. Aucune
convention de signe n'y est écrite à la main : le Personnage intégré est mesuré comme les autres, si
bien qu'un changement de son orientation serait suivi tout seul.

Le format de Projet n'a pas changé d'un champ existant — les nouveautés s'ajoutent, rien n'est
renommé. Un Projet d'avant s'ouvre et rend à l'identique.

La suite compte 1 765 tests. Ce qu'ils ne peuvent pas dire est documenté : aucun ne décode un vrai
`.glb` de modélisateur, faute de pouvoir le faire sous Node — ce qui explique que tous les défauts
sérieux de ce cycle aient été trouvés à l'usage.

---

## v1.3.0

**Vos propres modèles 3D.** Cette version ouvre l'application aux fichiers venus d'ailleurs :
Blender, Maya, ou n'importe quel logiciel sachant exporter du glTF. Jusqu'ici, le décor se composait
uniquement à partir des Éléments intégrés.

Le choix du format n'est pas anodin. **glTF est le seul à garantir l'unité — le mètre.** Un modèle
importé arrive donc à sa taille réelle, à côté d'un Personnage de 1,75 m, sans réglage d'échelle à
refaire à chaque fois. Les formats propriétaires (FBX et consorts) laissent chaque logiciel décider
de son unité, et cette confusion se paie à l'usage.

### Ce qui change pour vous

**Importer.** Trois portes d'entrée, et c'est le geste qui dit l'intention plutôt qu'une question
posée après coup :

- clic droit sur une Case → **Importer** → *Modèle* pose un objet unique ; *Scène* crée un décor
  réutilisable à partir du fichier **et** le charge dans la Case ;
- clic droit dans une Scène → *Importer un Modèle* — une Scène ne s'imbrique pas dans une Scène ;
- menu de gauche → *Importer un décor…*, qui crée la Scène sans la charger nulle part.

**La section Modèles**, dans le menu de gauche. Elle montre le disque, pas le Projet — les Scènes et
les Éléments ont déjà leurs listes. Les fichiers y sont groupés selon l'usage qu'en fait le Projet
ouvert : par des Scènes, dans des Cases, ou **non utilisés**. Ce dernier groupe répond à la seule
question qu'on se pose en venant ici : puis-je supprimer sans rien casser ? Les autres Projets, eux,
ne peuvent pas être vérifiés d'ici, et l'application le dit plutôt que de laisser croire à une
garantie qu'elle n'a pas.

**Retrouver un modèle.** Un clic gauche mène là où il sert : directement s'il n'y a qu'un endroit,
sinon une fenêtre les liste par Scène et par Case, avec l'Élément à sélectionner. Un modèle utilisé
nulle part est inerte — et cela se voit avant le clic, pas après.

**Quand un fichier disparaît.** Déplacé, renommé ou supprimé hors de l'application, il n'est plus
lisible. Les Éléments qui s'en servaient deviennent des **boîtes de remplacement** et la
bibliothèque le signale « fichier introuvable ». Le Projet s'ouvre entièrement : on ne s'arrête pas
au premier trou.

**Deux garde-fous nés de l'usage.** Un modèle dont la hauteur mesurée dépasse 10 m relève presque
toujours d'un souci d'échelle à l'export, pas d'un objet volontairement gigantesque : l'application
propose de le redimensionner tout de suite. Et le nom de fichier **ne se renomme pas** — il
identifie le modèle dans tous les Projets, y compris ceux qui ne sont pas ouverts. Ce qui se
renomme, c'est l'Élément.

**Trois défauts trouvés en essayant de vrais fichiers**, tous invisibles sur un objet simple : la
boîte de sélection d'un personnage articulé ignorait sa pose et gardait celle du repos ; un second
exemplaire du même fichier perdait la liaison à son squelette ; les modèles démesurés rendaient la
caméra inutilisable.

**Affichage du menu de gauche**, corrigé sur retours : liste des modèles empilée et tronquée
proprement plutôt que débordante, écarts haut et bas des sections rendus symétriques, et menus
contextuels qui se referment enfin tous au clic extérieur — deux d'entre eux ne le faisaient pas.

### Sous le capot

- **Sept modules** pour l'import, plutôt qu'un bloc : rangement des fichiers, cache de décodage,
  gestes d'import, bibliothèque, usages, boîte englobante tenant compte du skinning, et les deux
  copies adaptées de three (`GLTFLoader`, `SkeletonUtils`) — sans bundler, comme le reste.
- **L'unique exception à la règle n°1** (aucune logique applicative dans `main.js`) est désormais
  documentée : les canaux `models:*`, parce que l'accès disque est le métier déclaré du processus
  principal et que les octets n'arrivent qu'à l'exécution.
- **1096 → 1295 tests.** Dont le premier qui décode réellement un `.glb` : jusqu'ici toute la chaîne
  était éprouvée maillon par maillon, mais aucun test ne transformait des octets en modèle. Le
  fichier d'essai est **généré par script**, dimensions écrites en clair — un binaire déposé aurait
  fait affirmer une taille que personne n'aurait pu vérifier.
- **Le stub DOM conserve les enfants** et mémorise les éléments par identifiant. Sans cela,
  plusieurs assertions sur le DOM étaient vraies quoi qu'il arrive.
- **La liste des menus contextuels est déduite du DOM**, plus énumérée à la main. Troisième
  occurrence de cette famille de défaut ; compléter l'énumération une fois de plus n'aurait réparé
  que le cas signalé.

## v1.2.0

**Une version de fiabilité.** L'Éditeur de Personnage était la nouveauté de la v1.1.0 ; celle-ci ne
lui ajoute rien. Elle corrige neuf défauts qui avaient tous la même forme — l'application continuait
comme si de rien n'était. Un enregistrement raté annoncé comme réussi, un Personnage devenu
invisible, une question restée sans réponse : rien ne levait, rien ne s'affichait, et le problème se
découvrait bien plus tard, souvent en rouvrant un fichier.

Aucun ne se voyait à l'usage. Tous ont été trouvés en écrivant les tests qui manquaient.

### Ce qui change pour vous

**Enregistrement et chargement — cinq silences, tous corrigés.**

- Un **échec d'enregistrement ne prévenait personne**. Les messages existaient dans le code depuis
  toujours, mais l'élément censé les afficher n'était pas dans la page : la garde qui vérifiait sa
  présence absorbait le tout sans un mot. Sur l'opération la moins pardonnable.
- « Projet enregistré » s'affichait **même quand l'écriture avait échoué**, par-dessus le message
  d'erreur. Sur un disque plein ou un fichier en lecture seule, vous refermiez la modale, rassuré.
- Un fichier projet **illisible pouvait détruire celui qui l'était** : après un chargement raté, la
  sauvegarde automatique restait arrêtée, puis repartait sur un état incomplet.
- Une confirmation **ouverte par-dessus une autre** laissait la première sans réponse : l'action en
  cours — charger un projet, en créer un — était abandonnée en silence. L'application avait
  simplement l'air de ne pas avoir entendu. Atteignable en deux clics.
- Les messages de la modale Projet étaient **écrits en français en dur** ; invisibles, personne ne
  pouvait s'en apercevoir. Ils sont désormais traduits.

**Éléments qui disparaissaient.**

- Charger une Scène dans une Case pouvait écrire des **coordonnées monde invalides** sur les
  Personnages et le mobilier, ce qui les rendait définitivement invisibles — y compris dans le
  fichier enregistré.
- Un Personnage dont une valeur de pose n'était pas numérique **devenait invisible** au lieu de
  retomber sur une pose neutre.
- Le **style 3D choisi pour un Volume n'était jamais appliqué** : une garde d'apparence prudente
  masquait un import manquant, et le style par défaut gagnait toujours.

**Erreurs en cours de geste.**

- L'outil **Construire** levait une erreur dès qu'on approchait du point de départ.
- **Changer le type d'un Objet** dans sa modale levait une erreur.

**Confort.**

- Déplacement, zoom et rotation de caméra **redessinent une fois par image** au lieu d'une fois par
  événement souris. Une souris à 1000 Hz produisait une quinzaine de redessins entre deux images :
  quatorze quinzièmes du travail n'étaient jamais vus.
- **Manuel intégré** : dix paragraphes n'atteignaient jamais l'écran, faute d'emplacement pour les
  recevoir. Les rendre visibles a montré que la section Personnages mélangeait deux sujets ;
  l'Éditeur de Personnage a désormais sa propre section, réordonnée selon l'usage et allégée d'un
  tiers — un manuel décrit des gestes, il n'explique pas le fonctionnement interne.
- **README** : l'Éditeur de Personnage y devient une vraie sous-section au lieu d'une puce noyée
  dans la liste des Éléments.

**Un défaut qui n'a jamais atteint personne, corrigé avant qu'il ne le fasse.** Depuis le découpage
d'`index.html` fin juillet, l'installeur **n'embarquait plus la feuille de style** : le prochain
`.exe` construit aurait affiché l'application en HTML brut. La liste de packaging est une liste
blanche, et personne ne l'avait mise à jour.

### Sous le capot

- **`events.js` : 8028 → 5547 lignes** (−31 %). Six modules en sont sortis — l'Éditeur de
  Personnage, les Scènes, l'arborescence du menu de gauche, les modales Pièce/Bâtiment, la géométrie
  du clic, les trois outils du canevas. Le reste attend une raison concrète, pas une envie de
  ranger.
- **848 → 1096 tests.** Priorité donnée au risque, pas à la couverture : le format de fichier
  persisté, le chemin d'enregistrement, le chargement de Scène, la géométrie du clic.
- **ESLint** branché au hook de commit. Sa première exécution a signalé 315 problèmes, dont **quatre
  vrais défauts** — ceux listés plus haut.
- **Intégration continue** (GitHub Actions, Linux, Node 20 et 22), **`CONTRIBUTING`** bilingue,
  **`docs/`** bilingue et gardé par un test de parité.
- **Vérification de types** évaluée puis écartée : 402 diagnostics, **zéro défaut réel**. Le résultat
  est consigné pour que personne ne refasse la campagne.
- **Performance de rendu mesurée** et consignée plutôt que supposée : 8,3 ms médians par image sur
  207 Éléments. La sonde a été retirée, ses mesures gardées.
- **Notes de release automatiques** — ce fichier, et le workflow qui le publie.
