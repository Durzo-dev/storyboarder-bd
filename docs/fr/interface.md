# Règles d'interface

*[English version](../en/interface.md)*

Les règles visuelles et d'interaction de toute l'application. Celles qui se vérifient sont tenues
par `tests/interface.test.mjs` et `tests/design-system.test.mjs`. Les valeurs font foi dans
`src/style.css` : si un chiffre d'ici diverge, c'est la feuille qui a raison.

Le **système de design** (jetons des quatre rendus, typographie, écarts, rayons, contrôles, et chaque
écran) est une page générée depuis le code : [design-system.html](../design-system.html), par
`node tools/design-system.mjs`, que le hook pre-commit lance à chaque commit.

## Couleurs

### Un bouton dit ce qu'il fait par sa couleur

| Couleur | Classe | Rôle | Exemples |
|---|---|---|---|
| Orange | `.full-btn` | valider, ou **créer** quelque chose | Enregistrer, Appliquer, Ajouter et Dupliquer un étage |
| Gris | `.nav-btn` | naviguer, ou agir sans rien créer | Annuler, Quitter, Recadrer, Tourner de 90° |
| Rouge | `.delete-btn` | supprimer | Supprimer l'escalier |
| Jaune | `.edit-btn` | renommer, éditer | Renommer |

- Un bouton **désactivé** est gris foncé quelle que soit sa classe : il n'annonce pas par sa couleur
  ce qu'il ne peut pas faire.
- Le survol d'un bouton gris n'est **jamais orange** : l'orange promet une création ou une
  validation.
- **Ce qui informe n'est pas orange** : une pastille d'information (dimensions, avancement,
  licence, compte, numéro) est neutre, `--ink-mid` sur `--creux`. L'orange y revient seulement quand
  sa ligne est active. **Exception** : les badges de catégorie et de licence des cartes du store
  (`.store-badge`) restent orange, pour ressortir des vignettes.
- La couleur ne porte jamais seule le sens : le libellé ou l'infobulle le dit aussi (daltonisme,
  cf. [colour-accessibility.md](colour-accessibility.md)).

### Tout passe par les jetons

Aucune couleur d'interface n'est écrite en dur : `--paper`, `--ink`, `--accent`, `--danger`… Les
quatre rendus (Sombre, Clair, et le contraste renforcé de chacun) redéfinissent les mêmes jetons.
Une valeur ajoutée en dur est fausse dans trois thèmes sur quatre.

## Typographie

### Six tailles

**L'échelle** : `--texte-micro` 10 px, `--texte-capitales` 11 px, `--texte-libelle` 12 px,
`--texte-courant` 13 px (boutons, lignes de liste), `--texte-titre-modale` 14,5 px, `--texte-titre`
16 px. Aucune autre taille n'entre dans l'interface (un test le vérifie) ; seuls les aperçus de polices,
le titre d'une fiche du store et le résultat de la Mesure en sortent, exprès.

### Une ligne reste une ligne

Un texte qui doit tenir sur une ligne (nom de Tome et son format, nom d'Élément) ne passe pas à la
ligne et ne grossit pas sa rangée : il est **coupé par « … »** (`white-space:nowrap`,
`text-overflow:ellipsis`). **Au survol, il défile** jusqu'au bout pour se lire en entier, marque une
pause, revient (src/texte-defilant.js, valable pour tout texte coupé ainsi, sans rien à poser). Une **liste déroulante** trop étroite
finit aussi par « … » et défile de même au survol (un calque reprend son texte, le clic le traverse).

## Espacements

### Les quatre écarts

| Écart | Entre |
|---|---|
| 14 px | deux sections (`.side-section`), et entre la dernière section et les boutons du bas |
| 10 px | deux sous-sections, et entre une sous-section et le champ qui la suit |
| 8 px | deux rangées d'une même sous-section (son `gap`, rien d'autre) |
| 6 px | deux boutons voisins ou empilés |

- Dans une sous-section, **seul le `gap` espace** : les marges propres des rangées (choix, cases,
  champs) y sont mises à zéro. Une marge en plus se voit tout de suite comme un trou.
- Un écart se règle **au-dessus et au-dessous d'un élément de la même façon** : un champ entre deux
  blocs a le même vide de chaque côté.
- ⚠️ Deux marges verticales voisines se **confondent** au lieu de s'additionner : la plus grande
  seule compte. Viser un écart en additionnant deux marges donne la plus grande des deux.

## Structure d'un menu de droite

### Un seul menu, une section qui s'ajoute

- Un éditeur a **un seul menu** : ses sections permanentes restent (pour l'éditeur de bâtiment :
  Bâtiment, Niveaux, Pièces).
- Une **section contextuelle** s'ajoute au besoin : ce qu'on va poser avec l'outil pris, ou ce qui
  est sélectionné. Pas de menu propre à chaque outil.
- Les boutons de sortie (Enregistrer, Recadrer, Quitter) restent **toujours** en bas.
- Pas de bouton « Fermer l'outil » : on quitte un outil par un nouveau clic sur son bouton, ou par
  Échap.
- Un élément sans réglage propre (un mur, une pièce) n'a **pas** de section : le sélectionner laisse
  le menu tel quel.

### Hiérarchie des sections

**Une seule hiérarchie**, dans les panneaux, les modales et les fiches du store : **écran ou
modale** (titre 14,5 à 16 px) > **section** (carte papier, titre 11 px en capitales grises précédé
d'un point orange, repliable) > **sous-section** (creux, titre 13 px).

### Sous-sections

Un regroupement à l'intérieur d'une section (Type, Marches, Dimensions) : un **creux** (`--creux`),
un titre de 13 px en `--ink-mid`, un cran sous le titre de section. On y regroupe ce qui se décide
ensemble.

### Commandes

- Une section « Commandes » dit ce qu'on peut faire **selon l'outil et la sélection**.
- Elle est **en tête du menu**, avant tout réglage (éditeur de bâtiment, Lecteur) ; jamais une ligne
  d'aide en bas du menu. Style commun : `.commandes-aide`.
- **Une action par ligne**, sous la forme « Geste : effet. », sans ligne vide entre elles.
- Des phrases courtes : une ligne qui passe à la ligne est trop longue.

### États vides

Une liste vide le dit en une phrase qui invite à agir (« Aucune pièce : fermez un contour de murs »),
avec un seul style, `.empty-hint` : 12 px, gris `--ink-soft`, sans italique. Un message qui avertit (un escalier trop raide pour être monté) ajoute `.avertissement` : le même, en `--warn`.

### Pas de message d'état dans un menu

- Un geste refusé ne produit **aucun message** : l'aperçu était déjà rouge.
- Une réussite non plus : l'état du bouton suffit (« Enregistrer » se grise, son infobulle dit sous
  quel nom).
- Un échec qui demande l'attention (un enregistrement impossible) ouvre une **modale**.

## Écrans

### En-tête

- Le nom de l'application à gauche, puis des **boutons ronds** d'accès aux écrans (bâtiment,
  modèle, bibliothèque, polices, annuler, sauvegarder, configuration, manuel).
- Chaque bouton rond a une infobulle avec son raccourci ; il **s'allume** quand son écran est ouvert.

### Menu de gauche

- Le **nom du Projet** en tête (un clic ouvre la modale Projet), puis une carte par liste : Tomes,
  Scènes, Images. Chaque carte se replie par son titre.
- Les lignes sont des pavés bordés ; la ligne **active** est marquée d'orange (bord, et fond
  orange léger pour une Planche). Clic droit : son menu. Glisser : réordonner, l'endroit d'insertion marqué d'un trait orange.
- Les ajouts secondaires (« Ajouter une planche », « Ajouter un chapitre ») sont des boutons en
  pointillés ; l'ajout principal (« Nouveau tome ») est le bouton orange en bas de la carte.
- Un **pied de page fixe** dit depuis quand le Projet est enregistré.

### Menu de droite de l'application

- Il suit ce qui est choisi : Planche, Case, Bulle ; la Caméra ; le Manuel quand rien ne l'est.
- En-tête centré avec sa croix de fermeture ronde ; sections repliables d'un clic sur leur titre.
- Un réglage est un **bloc** : libellé en capitales au-dessus, champ pleine largeur dessous. Dans le
  panneau droit, un bloc n'est pas en retrait.
- Les cases à cocher du panneau ont une seule apparence (case, puis libellé en casse normale).

### Éditeurs et Lecteur

- L'Éditeur de modèle, l'éditeur de bâtiment et le Lecteur **recouvrent la zone centrale**, pas la
  fenêtre : l'en-tête et le menu de gauche restent visibles.
- Leur menu de droite est construit avec les mêmes sections que celui de l'application, et leurs
  actions de sortie (Appliquer, Enregistrer, Quitter) sont toujours en bas.
- Dans l'Éditeur de modèle, un groupe d'articulations est une carte repliable sur fond creux ; une
  chaîne dans une ancre est séparée de la suivante par un filet.

### Modales

- Un **voile sombre**, une boîte en papier foncé de rayon 10 px, un titre en 14,5 px gras.
- **Une seule zone défile** : la boîte. Les longues modales (un Élément) se découpent en sections
  repliables sur fond creux, plutôt qu'en zones à hauteur plafonnée.
- Les actions sont **en bas à droite** : Annuler en gris, puis l'action dans sa couleur.
- Un champ n'est pas collé au titre ; l'écart entre deux champs (14 px) vient de la marge basse du
  champ qui précède. Une ligne d'erreur, quand le champ en a une, se place dessous.
- Une modale longue a une croix ronde en haut à droite ; Échap la ferme.
- **Modale Projet** : ses boutons gardent un fond uniforme, et la couleur du rôle n'apparaît
  qu'**au survol**. C'est le premier écran de l'application ; quatre couleurs de fond en feraient un
  arc-en-ciel.

### Onglets

Le store et la Configuration ont des onglets : un texte, l'actif **souligné d'orange**. Les pages
d'une modale à onglets ont la hauteur de la plus longue : la modale ne change pas de taille d'un
onglet à l'autre.

### Menus contextuels

- Fond `--white`, rayon 8 px, ombre portée ; une entrée = une **icône au trait** (15 px, `currentColor`) puis un libellé de 12,5 px ; une action garde la même icône partout.
- Un sous-menu s'annonce par ▶ à droite. Supprimer vient en dernier.

### Store et fenêtre des polices

- Un onglet par source, les filtres en haut, la mention des licences en bas : **seule la grille
  défile**.
- Une carte : vignette, nom, auteur, badge de licence (orange si l'usage commercial est permis,
  gris sinon), poids. La tuile d'import est une carte en pointillés.
- La **fiche remplace la grille** au lieu de s'ouvrir par-dessus ; la fenêtre des polices fait de
  même.

### Bandeaux d'information

Une **information** (le bandeau de reprise) est en **bleu**, pas dans une couleur d'action : la
couleur dit la nature du bandeau, pas la conséquence d'un bouton. Le jeton `--info` se mélange à la surface ;
le texte reste en `--ink`.

- **Les changements de l'IA** (src/ai-review-ui.js) : une Scène que l'IA a modifiée montre un bandeau bleu
  flottant en haut de la zone centrale, « Votre IA a modifié cette Scène : N changements à revoir » et
  « Revoir ». Il ne déplace rien et ne couvre aucune commande de la Scène (elles sont dans le menu de droite) ;
  un clic dessus ne désélectionne pas.
- **Sa fenêtre** : les changements groupés par objet à gauche (seule partie qui défile), les images avant et
  après de la ligne survolée ou atteinte au clavier à droite, les comptes et les boutons en bas (« Tout
  refuser » ou « Tout garder » en gris, « Valider » en orange). La ligne montrée est la ligne active ; une
  ligne refusée est barrée, son « Refuser » devient « Garder ».

## Accessibilité

### Thèmes et contraste

- Quatre rendus : Sombre, Clair, et le **contraste renforcé** de chacun (un modificateur qui se
  cumule, pas un cinquième thème). Les valeurs sont **mesurées** : 4,5:1 pour le texte, 7:1 en
  contraste renforcé ; un test rejoue le calcul.
- Trois jetons de filet : `--line` encadre (décoratif), `--line-strong` sépare dans un bloc,
  `--bord-actif` borde ce qui se clique ou se saisit (3:1 minimum).
- Le texte sur un bouton coloré a son propre jeton (`--sur-accent`, `--sur-danger`, `--sur-warn`).
- La **bague de focus** (`--focus`) épouse la forme du champ.
- Les fonds d'aperçu 3D (`--fond-3d`) restent clairs dans les quatre thèmes ; les ascenseurs sont
  stylés partout de la même façon.

### Taille de l'interface

Un réglage agrandit l'interface (`--echelle-ui`) : en-tête, menus, modales et menus contextuels.
**La Planche n'est pas agrandie**, ni le voile des modales : seulement ce qui se lit.

### Champs

**La règle des champs** : un **nombre court** avec son unité se règle sur une ligne, libellé
à gauche, champ à droite (`.modal-field-ligne`, `.batiment-champ`). Une **liste**, un **curseur**, une
**couleur** ou un **texte** gardent leur libellé au-dessus, champ pleine largeur.

### Champ de recherche

**Une recherche** est un seul champ (`.champ-recherche`, src/search-field.js) : le texte, puis DEDANS à droite
un bouton d'effacement (une croix, seulement quand il y a du texte : il vide le champ et lui rend le focus) et,
quand la recherche ne se fait pas pendant la frappe, le bouton de recherche (une loupe, son nom en
infobulle). Avec des suggestions en direct, pas de bouton de recherche : Entrée cherche toujours.
Le champ est un champ TEXTE (`type="text"`, `enterkeyhint="search"`) : un champ `type="search"` ajoute la
croix du navigateur, une seconde. Le cadre est celui du conteneur, la bague de focus aussi (sur le champ intérieur, elle dessinait une boîte dans la boîte).
Les suggestions, s'il y en a, se déroulent dessous (une animation de 0,18 s, aucune en mouvement
réduit) ; en choisir une remplit le champ et vaut sa recherche.

## Choix et icônes

### Des pictogrammes plutôt que des mots

- Un choix entre formes ou variantes s'affiche en **icônes au trait** (`currentColor`), **sans
  libellé** : le nom est dans l'infobulle.
- L'icône est dessinée dans la vue où la différence se lit :
  - **de dessus** pour ce qui se lit sur le plan (forme d'un escalier, rampe, gestes d'une porte) ;
  - **de face** pour les ouvertures (porte, fenêtre, baie, passage, battants, arche) ;
  - **de profil** pour les marches (pleines ou ouvertes).
- Le choix actif est **orange** : bordure `--accent`, fond `--accent-soft`.
- **Types et options** : les types (porte, fenêtre…) sont de grandes tuiles ; les options d'un type
  (battants, pleine ou vitrée, côté où tourne un escalier) viennent sous un filet, en sélecteurs
  segmentés compacts. À nombre égal, une option reste plus petite qu'un type, et sa forme la
  distingue d'un type sans avoir à comparer les tailles.
- Une case à cocher devient deux icônes quand les deux états se dessinent (Pleines / Ouvertes,
  Pleine / Vitrée).
- Un choix qui ne change rien de visible pour ce type n'est **pas proposé** (le nombre de battants
  d'une baie coulissante, le remplissage d'une fenêtre).

Les icônes vivent dans `src/batiment-icones.js`.

### Infobulles

- Une infobulle **nomme** : elle ne dépend pas du contexte (pas de « Déplacera l'escalier de
  207 cm »).
- **Seule exception : un choix impossible**. Il est grisé, non cliquable, et son infobulle donne la
  raison. Vaut aussi pour un outil (l'outil Escalier sans niveau au-dessus).
- Un raccourci clavier s'écrit entre parenthèses à la fin : « Ajouter un niveau vide en haut (N) ».

## Gestes

### Les mêmes gestes d'un outil à l'autre

| Geste | Effet pendant une pose |
|---|---|
| Clic | poser, **sélectionner** ce qui est posé, et prendre l'outil Sélection |
| Clic droit | tourner, ou changer le sens |
| Molette | changer de type |
| Ctrl + molette | zoomer (quand la molette change le type) |
| Alt maintenu | poser sans aimant |
| Échap | désélectionner, puis quitter l'outil, puis fermer l'éditeur |

- Un éditeur vide s'ouvre sur l'outil qui le remplit (l'outil Mur), et un nouvel étage aussi.
- Un clic **n'importe où** dans une ligne de liste la choisit ; le clic droit ouvre son menu
  (Renommer, Supprimer).
- **Une ligne active** a partout le même aspect : bord orange, fond `--accent-soft`, texte
  orange en gras. **Glisser pour réordonner** montre un trait orange de 3 px au-dessus ou au-dessous
  de la ligne visée.

### Modales

- **Jamais deux modales d'affilée** : on les fusionne en une.
- Une modale qui bloque **liste ce qui bloque, avec la raison**, et propose de le résoudre.
- Ses boutons sont **courts** : « Supprimer », pas « Supprimer le niveau et l'escalier ».

## Mots

### Libellés

- Courts : un libellé qui passe à la ligne est trop long.
- Un terme technique qui n'est pas clair est **remplacé** et expliqué en infobulle : « Hauteur
  d'allège » est devenu « Élévation » (« Distance entre le sol et le bas de l'ouverture »).
- Les noms de l'application gardent leur majuscule : Projet, Tome, Planche, Case, Bulle, Scène,
  Élément.

## Composants communs

- Curseurs et cases à cocher natifs à l'orange : `accent-color: var(--accent)` sur `<body>`.
- Un seul composant de choix, `.choix`, avec ses variantes `.choix-types`, `.choix-options` et
  `.choix-bascules`.
- Un seul composant d'onglets, `.onglets` / `.onglet` (store, polices, Configuration).
- Trois rayons, en jetons : `--rayon-petit` (6 px : champ, choix, entrée de menu), `--rayon-moyen`
  (8 px : bouton, ligne, menu, sous-section), `--rayon-grand` (10 px : section, modale), plus
  `--rayon-pilule` et le rond (50 %). Seuls les très petits éléments gardent 3 px.
- Une seule famille d'icônes au trait (grille 24, trait 2), dans `src/icones.js` : bandeau, entrées des
  menus contextuels, lignes de liste (un Personnage montre le visage de son émotion). « Renommer » (un
  champ) et « Modifier » (un crayon) ne se confondent pas.
- Aucun emoji : les listes déroulantes et les boutons texte n'ont que leur texte. Restent les signes
  typographiques ✓ ⚠ ✖ ▶ ⏸.
