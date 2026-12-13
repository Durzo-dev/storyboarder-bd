# Le guide de correction

*[English version](../en/correction-guide.md)*

## Rôle

Un lieu importé est un bon premier jet fait de données de carte, et les outils de la connexion d'une IA
([mcp.md](mcp.md)) peuvent le rapprocher du lieu réel : niveaux, fenêtres, revêtements, toits, sol, arbres,
mobilier. Le bien faire tient plus à la méthode qu'aux outils : dans quel ordre, comment compter ce que montre
une photo, quoi laisser, quand regarder, quand s'arrêter. `correction_guide` est l'outil qui donne cette méthode
à une IA, en texte, à lire une fois avant de corriger une Scène. Les instructions du serveur
(`INSTRUCTIONS`, `src/mcp-tools.js`) disent seulement, en une phrase, de le lire : elles partent à chaque
connexion et restent courtes.

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/mcp-guide.js` | PUR. Le texte, en parties (`SECTIONS`), `guideText(topic, available)` et l'outil (`makeGuideTools`). Agrégé par `makeTools` juste après `list_scenes`. |
| `tests/mcp-guide.test.mjs` | Le texte contre les vrais outils : chaque nom, chaque argument, chaque outil cité, la taille, les instructions. |
| `tests/app/ai-correction-session.test.mjs` | Une séance entière rejouée par les outils dans l'application réelle : le journal, une annulation, un refus puis « Valider ». |

## L'outil

`correction_guide({ topic? })`. Sans `topic`, il répond tout le guide (environ 10 000 caractères, quelques
milliers de jetons du contexte de l'IA) ; avec un `topic` (`principles`, `order`, `looking`, `counting`,
`finishes`, `objects`, `leave`, `stop`, `review`), une seule partie, à relire plus tard dans une longue séance.
La réponse est du texte ; son contenu structuré dit le sujet, la liste des sujets et la taille. Il n'écrit rien
et ne journalise rien.

Le guide est écrit pour les outils que l'application a : `guideText` reçoit leurs noms (lus à chaque appel) et
ne cite les outils qui créent (`add_building`, `add_path`, `add_zone`, `add_object`) et la recherche de modèles
que s'ils sont là. Un outil ajouté plus tard lui est connu sans toucher au texte des autres parties.

## Ce qu'il dit, et pourquoi

1. **Comment se passe une séance** (`principles`). Chaque appel d'un outil qui écrit s'applique aussitôt (l'IA
   en voit le résultat) et fait UN changement dans la revue que l'utilisateur fait ensuite : donc une seule
   chose cohérente par appel, bâtiment par bâtiment, avec en fin de séance la courte liste de ce qui a été fait.
2. **L'ordre** (`order`) : niveaux, fenêtres et portes, revêtement de façade et toit, sol, arbres, mobilier.
   Changer le nombre de niveaux supprime ou copie les murs avec leurs fenêtres : les fenêtres posées avant
   sont perdues ; l'identifiant d'une façade et le numéro d'une travée sont ceux des murs tels qu'ils sont,
   donc on relit un bâtiment après avoir changé ses niveaux.
3. **Quand et comment regarder** (`looking`). `place_photos` pour les vraies photos (la meilleure d'une
   façade, ou celles autour d'un point), `scene_preview` avec `from` pour la Scène vue du même endroit au même
   champ, `view` pour toute une place ou un toit vu de dessus. La date de la photo compte, et une photo qui ne
   montre pas une chose ne prouve pas qu'elle est absente. Sans photo, l'IA travaille d'après `read_building`
   et corrige moins.
4. **Comment compter** (`counting`). Les niveaux sur la photo, la hauteur totale gardée (l'import divise une
   hauteur par l'étage d'une maison : un palais, une mairie ou une halle ont des niveaux plus hauts, un petit
   pavillon n'en a qu'un). Les travées sur UN mur vu de face, puis le même entraxe sur les autres murs du
   bâtiment ; un mur que la photo ne montre pas garde ce que l'import a posé ; un mur qui donne sur un mur
   mitoyen reste aveugle, un mur qui donne sur une rue ou une place et que la photo montre percé s'ouvre. Trois
   gabarits de fenêtre au plus par façade (rez-de-chaussée, étages, attique). Une porte prend une travée. Volets,
   balcons et encadrements seulement quand on les voit.
5. **Matières et couleurs** (`finishes`). La matière d'après la photo, la teinte lue sur un mur éclairé ; garder
   la texture choisie par l'import et la teinter, n'en changer que si le motif est faux ; une texture
   multicolore (brique) vire à l'orange ou au violet quand on la teinte ; le `use` et le `for` des stores (une
   texture ne sert qu'aux endroits que disent ses usages) ; les plafonds et ce que « Valider » supprime ; une
   place et les rues qui la traversent sont une seule surface (`set_ground` avec `where`) ; grilles et
   murets sont des Tracés avec une `height_m`.
6. **Arbres et objets** (`objects`). Un arbre se juge à sa hauteur contre les étages, sa hauteur se corrige
   avant son essence (le pied reste) ; un objet ne se retire que s'il est faux et qu'une photo récente montre
   l'endroit vide ; un groupe se corrige par un filtre en un seul appel ; ce que l'import a manqué s'ajoute avec
   les outils qui créent.
7. **Ce qu'il ne faut pas toucher** (`leave`). Ce qu'aucune photo ne montre, les murs mitoyens et les cours,
   l'intérieur des bâtiments, les Cases et leurs caméras, les crédits ; ce que les outils ne savent pas faire
   (arcs, fenêtres rondes, lucarnes, toits à la Mansart, corniches, arcades, relief) se dit à la fin au lieu
   d'être imité avec ce que les outils savent faire ; ce qui est déjà juste.
8. **Quand s'arrêter** (`stop`). Un bâtiment est fini quand ses niveaux, travées, porte, revêtement et toit
   collent ; cinq à huit appels par bâtiment au plus ; une correction qui échoue deux fois se signale au lieu
   de se répéter ; quelques bâtiments bien faits (ceux que cadrent les plans) plutôt que tous un peu.
9. **Ce que l'utilisateur va revoir** (`review`). Une ligne par appel, la Scène avant et après, des refus qui
   se répercutent sur le même bâtiment ou objet, rien de défait avant « Valider », les téléchargements que
   personne ne garde supprimés, aucun appel permis quand un éditeur tient la Scène ; et le résumé de fin : ce
   qui a été corrigé, ce qui a été laissé, ce que les outils ne savent pas faire, les photos utilisées avec leur
   date et leur crédit.

## Étendre

Une consigne est une ligne dans une partie de `SECTIONS` (`text(available)`). Un nouvel outil doit être cité
dans le guide : le test échoue tant qu'il ne l'est pas. Un outil qui peut manquer se cite par `available`,
comme ceux qui créent.

## Tester

`tests/mcp-guide.test.mjs` construit la vraie liste d'outils et vérifie :

- chaque mot du guide en snake_case est un outil, un argument du schéma d'un outil, ou une valeur listée dans
  le test (`VALUES`) : un argument renommé ou un nom d'outil mal écrit fait échouer ;
- chaque outil de l'application, sauf le guide lui-même, est cité au moins une fois ;
- le guide écrit pour les outils sans ceux qui créent ne les nomme jamais, et avec eux les nomme chacun ;
- les arguments sur lesquels reposent les corrections existent là où le guide les met ;
- chaque partie se lit seule et fait partie du tout ; l'ordre de `order` ; la taille (moins de 12 000
  caractères) ; les instructions du serveur (moins de 1 300 caractères) renvoient au guide.

`NOT_YET_REQUIRED` dans ce test liste les outils qui créent pour qu'il passe qu'ils existent ou non ; il est
vide quand ils existent tous.

`tests/app/ai-correction-session.test.mjs` rejoue une séance sur un lieu enregistré (stores simulés) : le
guide, la Scène, un bâtiment, trois corrections de lui, le sol, un arbre, un banc, puis le journal (un
changement par appel, libellés dans les deux langues), un Ctrl+Z, un refus et « Valider » qui rend le
bâtiment octet pour octet.

## Pièges

- Un nom écrit dans le guide que les outils n'ont pas envoie l'IA vers un appel qui échoue : le garde est le
  test, pas la relecture.
- Le guide se lit d'un seul tenant : une partie qui grossit au-delà de ce qu'une IA garde en tête se coupe, ne
  s'allonge pas (le tout est mesuré par le test).
- Il pose des consignes, pas des limites : les limites de chaque outil (bornes, plafonds, refus) sont dans la
  description de l'outil et dans ses réponses, que l'IA lit au moment où elle en a besoin.
