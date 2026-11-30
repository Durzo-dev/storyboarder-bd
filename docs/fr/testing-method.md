# Méthode de test

*[English version](../en/testing-method.md)*

La suite s'exécute en entier à chaque commit (hook `pre-commit`, cf. [versioning.md](versioning.md)).
Cette note dit comment les tests sont organisés et comment en écrire.

## L'outillage

Le test runner natif de Node, sans dépendance :

```bash
npm test                              # toute la suite
node --test tests/scene3d.test.mjs    # un seul fichier
```

- **Un fichier par module** : `tests/<module>.test.mjs`.
- **`tests/helpers/dom-stub.mjs`** importe le vrai `three` et bouchonne le DOM : les tests travaillent
  sur de la vraie géométrie Three.js. `render-stub.mjs` remplace le rendu, `source.mjs` lit le code
  source (commentaires retirés) pour les tests qui l'inspectent.
- L'**en-tête** de chaque fichier de test dit ce qu'il couvre et ce qu'il exclut ; le tenir à jour.

## Rendre le code testable : des fonctions pures

Toute **décision** (calcul, règle, validation) vit dans une fonction pure exportée, sans DOM ni
three ; l'écran ne fait que l'appeler et dessiner. C'est ce qui permet de la tester sous Node. Une
logique enfermée dans un écouteur d'événement ou une boucle de rendu ne se teste pas : l'extraire.

## Le test par mutation

Un test qui passe ne prouve rien. Après une correction :
1. casser volontairement le code corrigé, de plusieurs façons ;
2. vérifier que la suite tombe **à chaque fois** ;
3. si une mutation passe, le test est décoratif : le renforcer ou extraire la logique.

Deux précautions : vérifier que la mutation a bien été appliquée **au bon endroit** (une substitution
textuelle peut toucher une ligne identique ailleurs) ; et, quand une correction a plusieurs couches
(une cause et un filet), écrire **un test par couche**, sinon chacune masque la disparition de
l'autre.

## Les seuils se mesurent

Un seuil se choisit entre la valeur réelle mesurée et celle que produiraient les régressions
plausibles, et les trois chiffres s'écrivent dans le test :

```js
// Valeur réelle 0.0100 ; régressions plausibles 0.0147 et 0.0200 : seuil 0.012.
assert.ok(debord <= 0.012, …);
```

## Les tests d'invariants

`tests/scene3d.test.mjs` vérifie des **relations entre fonctions** : que le trou, le rig, la boîte de
rendu et la caméra désignent le même endroit, sur toute la plage des paramètres. Un test unitaire ne
voit jamais deux fonctions correctes qui ne parlent pas de la même chose.

## Les tests-gardes

Des tests qui ne visent pas un module, mais une règle du dépôt :

| Test | Ce qu'il garde |
|---|---|
| `tests/persisted-format.test.mjs` | Les noms et valeurs enregistrés (cf. [persisted-data.md](persisted-data.md)). |
| `tests/dom-ids.test.mjs` | Un `getElementById` vise un id réel d'`index.html`. |
| `tests/html.test.mjs`, `tests/style.test.mjs` | L'imbrication du HTML, les règles CSS qui interagissent. |
| `tests/design-system.test.mjs` | L'interface respecte le système de design. |
| `tests/modal-stack.test.mjs` | Chaque modale s'enregistre dans la pile (Échap, clic à l'extérieur). |
| `tests/code-mort.test.mjs` | Un export que personne n'appelle doit être justifié dans le fichier. |
| `tests/docs.test.mjs` | `docs/` : parité des langues, index, liens, renvois depuis le code. |
| `tests/electron-bridge.test.mjs` | Le pont Electron et sa déclaration de types concordent. |
| `tests/packaging.test.mjs` | Ce que l'application charge est dans l'installeur. |
| `tests/events.test.mjs` | Les chemins chauds passent par l'ordonnanceur. |

## L'analyse statique

```bash
npm i -D eslint     # une fois
npm run lint
```

ESLint couvre la grammaire (variable jamais lue ou non déclarée, clé dupliquée, code inatteignable).
Le hook le lance avant les tests, et le saute avec un message s'il n'est pas installé. Ce qui est
propre au projet (HTML, CSS, Markdown, règles métier) reste dans `tests/`.

## Piloter l'application

Ce que Node n'atteint pas (WebGL, le câblage des événements, l'allure d'un écran) se vérifie dans la
**vraie application, lancée sans être vue**, pendant que l'ordinateur sert à autre chose :

```bash
npm run test:app                                         # tests/app/ : l'application lancée et pilotée
node tools/app-driver.mjs shot shot.png --project tests/fixtures/driven-project.json
node tools/app-driver.mjs shot after.png --eval "document.querySelector('#settingsBtn').click()"
node tools/app-driver.mjs tools                          # les outils IA (MCP) proposés
node tools/app-driver.mjs mcp scene_preview '{"scene_id":"sc4"}' --project tests/fixtures/driven-project.json --out view.jpg
node tools/png-diff.mjs before.png after.png --out diff.png   # pixels changés, où, et leur image
npm run test:low                                         # la suite unitaire, priorité basse, deux à la fois
```

- **`tools/app-driver.mjs`** lance Electron par Playwright (`playwright-core`, aucun navigateur
  téléchargé) avec **son propre dossier de données** dans le dossier temporaire : réglages, Projets et
  connexion IA de l'utilisateur ne sont jamais touchés, et une copie qu'il a ouverte tourne à côté. Son
  `launchApp()` donne la page (Playwright), le processus principal, `mcp(outil, args)` et `screenshot()`.
- **Rien n'apparaît sur le bureau** : la fenêtre n'est jamais montrée (jamais de focus pris, pas de
  souris) ; un lien, un dossier ou une boîte de dialogue native ouverts par l'application sont notés
  (`calls()`) et répondus « annulé ».
- **Priorité la plus basse** : le pilote et `tools/run-low.mjs` baissent leur priorité ; Electron et ses
  processus en héritent, et le pilote la remet sur chacun une fois chargés (Chromium relève lui-même
  certains fils là où il en a le droit). `tests/app/` le vérifie.
- **Sous Windows, sans l'ordinateur** : `.github/workflows/app-windows.yml` lance `npm run test:app` sur
  une machine Windows à chaque push d'une branche `claude/**`. Aucune capture n'est déposée (le dépôt
  est public) : les tests mesurent les images. En local, `APP_SHOTS_DIR` garde les captures prises par
  `tests/app/`, pour les regarder.
- **La connexion IA est allumée**, sur un port libre : un outil s'appelle comme une IA le ferait, sans
  client à relancer.
- **Aucune erreur dans la page** : `tests/app/` vérifie qu'aucune n'est levée, du démarrage au dernier
  test. En ligne de commande, elles sont toujours listées (« page errors ») ; `--strict` en fait un échec.
- **Linux sans écran** (un serveur) : un écran virtuel (Xvfb) est lancé, et WebGL est dessiné par le
  processeur (SwiftShader). `--software` demande SwiftShader ailleurs aussi.
- **`tools/png-diff.mjs`** mesure un changement visuel avec un témoin (pixels changés, rectangle
  englobant), avec les seuls modules de Node.
- **Un lieu réel, hors ligne** : toutes les requêtes d'un import passent par une seule fonction
  (`request`, `electron/bibliotheque/real-place.js`), et le mode piloté peut y poser une **bande**
  (`electron/bibliotheque/request-tape.js`). `node tools/record-place.mjs <id>` importe un lieu pour de
  bon et écrit chaque réponse (compressée, avec un `index.json`) dans `tests/fixtures/places/<id>/` ;
  `tests/app/place.test.mjs` la rejoue : le réseau n'est jamais sollicité, une requête absente du dossier
  fait échouer le test, et la Scène doit sortir peuplée et dessinée. Les lieux sont listés dans
  `tests/fixtures/places/places.mjs`, leurs sources et licences dans `LICENSES.md` à côté. Les miroirs
  Overpass comptent pour une seule adresse, et les tuiles de la carte de la fenêtre sont laissées de côté.
  Un changement de ce que l'import demande (une nouvelle source, une autre requête Overpass) oblige à
  enregistrer les lieux de nouveau. Niveau « Détaillé » seulement : ni photo de rue ni modèle de store dans
  le dépôt ; les recherches du store sont simulées (`STORYBOARD_SIMULER_STORE`).

Les quatre variables d'environnement derrière (`electron/dev-harness.js`, ignorées par une application
installée) : `STORYBOARD_USER_DATA` (dossier de données), `STORYBOARD_HIDDEN=1` (fenêtre jamais
montrée), `STORYBOARD_SIZE=1280x860` (taille de la fenêtre, pour des captures comparables),
`STORYBOARD_TAPE=record:<dossier>` ou `replay:<dossier>` (les requêtes d'un lieu réel enregistrées ou
rejouées).

## Ce qui est hors de portée

Hors de portée de Node, s'entend ; l'application pilotée, plus haut, atteint le premier et le dernier.

- **Ce qui construit un `THREE.WebGLRenderer`** : échoue sous Node (tout ce qui passe par
  `ensurePersonaScene3D()`, `renderPanelScene3D`, `panelDragRayOnPlane`…).
- **Le câblage des événements** : seule la logique extraite est testée.
- **L'allure d'un dessin** : un test vérifie qu'un chemin est fermé ou qu'une géométrie est la bonne,
  pas qu'un texte tient dans sa bulle. Quand la sortie est une image, **produire l'image et la
  regarder**.

## Pièges

- **Un seuil posé « au jugé »** donne un test qui ne mord pas, ou qui casse pour rien.
- **Une exclusion périmée dans un en-tête** fait croire à une couverture qui n'existe pas.
- **`git commit --no-verify`** saute les tests : seulement pour un commit de travail.
- **Un dossier sorti en CRLF** fait échouer les tests par dizaines : ils lisent les sources comme du
  texte et y cherchent des `\n`. `.gitattributes` impose LF sur tous les systèmes
  (`* text=auto eol=lf`), et `tests/line-endings.test.mjs` en donne la cause en clair. Un dossier sorti
  avant la règle se remet en LF, sur un arbre propre, en supprimant les fichiers suivis puis
  `git checkout -- .`.
