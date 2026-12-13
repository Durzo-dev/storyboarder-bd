# La connexion d'une IA (MCP)

*[English version](../en/mcp.md)*

Storyboarder ne fournit pas d'IA. L'utilisateur branche la sienne (Claude Desktop, Gemini CLI…) par le
Model Context Protocol : l'application ouverte est un serveur MCP, et l'IA appelle ses outils pour lire
les Scènes, importer un lieu réel et voir une Scène en image.

## Ce qui vit où

| Fichier | Rôle |
|---|---|
| `electron/mcp-server.js` | Le transport : un point d'accès HTTP local, `http://127.0.0.1:PORT/mcp`, et `mcp.json` (port, jeton, dernière liste d'outils) dans le dossier de données de l'utilisateur. Passe chaque message à la fenêtre et renvoie sa réponse. |
| `electron/mcp-bridge.js` | Le pont stdio pour les clients qui lancent leurs serveurs comme des programmes (Claude Desktop). Modules intégrés de Node seulement. |
| `electron/mcp-bundle.js` | L'extension Claude Desktop : un `.mcpb` (zip et `manifest.json`) fait pour cet ordinateur, qui contient le pont. |
| `src/mcp-protocol.js` | PUR. JSON-RPC 2.0 : `initialize`, `ping`, `tools/list`, `tools/call`. Sans état. |
| `src/mcp-schema.js` | PUR. Vérifie les arguments selon le schéma d'entrée de l'outil (un sous-ensemble de JSON Schema), erreurs en phrases. |
| `src/mcp-tools.js` | Les outils : ce que l'IA lit (nom, description, schéma) et ce qu'ils font, par des gestes injectés. |
| `src/mcp-link.js` | Le côté fenêtre : reçoit les messages, relie les outils à l'application, l'onglet IA de la Configuration. |
| `src/mcp-status.js` | PUR. Ce que dit l'onglet IA : la connexion, et l'état de chaque client. |
| `src/ai-changes.js` | PUR. Le journal des changements de l'IA dans une Scène (marques, cascade, ce que fait « Valider », fidèle à l'annulation) et l'enveloppe par laquelle passe tout outil qui écrit (`makeAiChangeRunner`). |
| `electron/mcp-clients.js` | Le fichier de réglages de Gemini CLI : l'entrée de Storyboarder ajoutée, le reste gardé. |
| `tests/mcp.test.mjs` | Schéma, protocole, les outils sur une vraie Scène, le cadrage des images d'un changement, l'enveloppe des outils qui écrivent (une application de remplacement), le point d'accès, le pont. |
| `tests/ai-changes.test.mjs` | Le journal : la cascade dans les deux sens, ce qui est remis et supprimé, l'annulation. |

## L'activer

Configuration > onglet « IA » (`mcp-link.js`) : une carte par client, deux par rangée ; toute la carte
installe. Pas d'interrupteur : installer un client branche Storyboarder (`mcpEnabled` dans `settings.json`,
éteint par défaut) ; « Déconnecter », à gauche de « Fermer » et montré sur cet onglet seulement, l'éteint ;
un clic sur une carte rebranche. Un client absent de cet ordinateur (`installed: false`) : sa carte ouvre
sa page de téléchargement officielle (`mcp:openDownload`, les adresses sont dans `main.js`).

- **LM Studio** (`mcp:installLmStudio`) ouvre son lien « Add to LM Studio »
  (`lmstudio://add_mcp?name=storyboarder&config=<base64>`, `lmStudioLink`), entrée `url` et `headers`
  (notation de Cursor) : LM Studio montre le serveur et demande de l'installer. Installé quand
  `~/.lmstudio/mcp.json` contient Storyboarder ; présent quand `~/.lmstudio` existe.

- **Claude Desktop** (`mcp:installClaude`) écrit `Storyboarder.mcpb` dans le dossier de données de
  l'utilisateur et l'ouvre : Claude Desktop montre sa fenêtre d'installation, un clic sur « Installer ».
  Le manifeste lance le pont avec le Node de Claude Desktop (`server.type: node`), avec en argument le
  chemin du `mcp.json` de cet ordinateur ; les outils sont listés depuis `mcp.json`. Sans Claude Desktop
  (aucun logiciel n'ouvre les `.mcpb`), le fichier est montré dans son dossier, à glisser dans la fenêtre
  de Claude Desktop.
- **Google Antigravity** (`mcp:installAntigravity`) et **Gemini CLI** (`mcp:installGemini`),
  `electron/mcp-clients.js` : l'entrée de Storyboarder est écrite sous `mcpServers` dans le fichier du
  client, tous les autres réglages gardés, l'ancien fichier copié à côté (`.storyboarder-backup`).
  Antigravity (son application, son CLI et son éditeur le partagent) : `~/.gemini/config/mcp_config.json`,
  entrée `serverUrl` (il ne lit pas `httpUrl`), `headers`, `timeoutSeconds: 600` (son défaut, 3 minutes,
  est plus court qu'un gros import). Gemini CLI (désormais pour les clés d'API et les comptes
  d'entreprise ; les comptes personnels sont passés à Antigravity) : `~/.gemini/settings.json`, entrée
  `httpUrl`, `headers`, `timeout: 600000`. Un fichier qui n'est pas du JSON simple (commentaires) n'est
  pas réécrit : la configuration est copiée dans le presse-papiers, à coller.

Les cartes montrent les logos officiels des clients (`assets/logos/`, leurs sources et leurs droits dans
son `LISEZMOI.md`), jamais recolorés ; un client sans logo garde une illustration générique
(`.ia-illustration`).

Aucun fichier de configuration à modifier par l'utilisateur. `clientConfig('claude')` donne encore la
forme écrite à la main (`claude_desktop_config.json` : l'exécutable de Storyboarder avec
`ELECTRON_RUN_AS_NODE=1` qui lance le pont), pour un client sans extensions.

### Une action qui demande une IA

Toute action de Storyboarder qui demande une IA appelle d'abord `demanderIA(raison)` (`mcp-link.js`). Une
IA prête (`iaPrete`, `mcp-status.js` : connectée, et un client connecté ou installé ; une extension Claude
Desktop proposée ou à mettre à jour ne compte pas) : elle continue aussitôt. Sinon la Configuration s'ouvre
sur l'onglet IA, par-dessus ce qui était ouvert (la pile des modales le garde), la raison dans un bandeau
(`#mcpRaison`) ; `demanderIA` regarde toutes les 1,5 s, et dès qu'une IA est prête ferme la Configuration,
remet l'onglet qu'elle avait et rend vrai : l'appelant reprend là où il était. Configuration fermée sans IA :
faux.

### L'état sous chaque carte

`src/mcp-status.js` (PUR) le formule depuis `mcp:status`, relu toutes les 3 s tant que l'onglet est
affiché :

- le point d'accès note chaque client entendu dans `mcp.json` (`clients` : `claude`, `gemini`, `other`,
  avec son nom et `lastSeen`) : le pont envoie le nom de son client (`clientInfo.name` de son
  `initialize`) dans `X-Mcp-Client`, et fait un ping toutes les 30 s tant que son client tourne ; un
  client en HTTP donne son nom à `initialize` (`clientKind` : « claude », puis « antigravity », puis
  « gemini », sinon `other`) ;
- **connecté** : entendu depuis moins de 75 s ; **installé** : entendu avant, ou le fichier du client
  contient Storyboarder ; **à mettre à jour** : Claude Desktop
  entendu par un pont plus ancien que `BRIDGE_VERSION` (`X-Mcp-Bridge`, absent pour le premier) : sa carte
  réinstalle l'extension ; **proposé** : la fenêtre d'installation de Claude Desktop a été ouverte
  (`mcpClaudeOffered`) mais Claude Desktop jamais entendu ; **absent** : le client n'est pas sur cet
  ordinateur (pas de `~/.gemini/settings.json` pour Gemini CLI ; ni dossier `~/.gemini/antigravity*` ni
  `mcp_config.json` pour Antigravity) ; **aucun** sinon.

ChatGPT ne joint que des serveurs distants en HTTPS : non pris en charge.

## Déroulé

1. Le client envoie un message JSON-RPC (POST au point d'accès, ou une ligne sur l'entrée du pont).
2. `mcp-server.js` le vérifie (ci-dessous) et l'envoie à la fenêtre sur `mcp:request` avec un numéro.
3. `mcp-link.js` répond par `handleMessage` et rend la réponse sur `mcp:response`.
4. Le point d'accès la renvoie (200 avec du JSON, 202 pour une notification).

Au démarrage, la fenêtre donne la liste des outils (`mcp:tools`), gardée dans `mcp.json` : Storyboarder
fermé, le pont répond lui-même à `initialize`, `ping` et `tools/list`, donc le client se connecte ; un
appel d'outil dit alors d'ouvrir Storyboarder. Le protocole ne garde pas de session : un client initialisé
par le pont seul fonctionne dès que l'application s'ouvre.

## Sécurité

- Lié à `127.0.0.1` seulement.
- L'en-tête `Host` doit être `127.0.0.1:PORT` ou `localhost:PORT` (pas de détournement DNS), et toute
  `Origin` est refusée (un navigateur en envoie toujours une).
- Un jeton secret (48 caractères hexadécimaux), créé une fois et gardé dans `mcp.json`, exigé en
  `Authorization: Bearer`. Le pont le lit dans le fichier ; la configuration de Gemini le porte.
- Messages de 1 Mo au plus ; une réponse attend 10 minutes au plus (un gros import).

## Les outils

| Outil | Fait |
|---|---|
| `list_scenes` | Les Scènes du Projet : id, nom, nombres, le lieu réel. |
| `read_scene` | Le lieu d'une Scène, son sol, son relief, ses crédits, tracés et zones par sorte, chaque bâtiment (position, taille, niveaux, toit, couleur de façade). |
| `create_scene_from_place` | Importe un lieu (nom ou `lat`/`lon`, `size_m`, `detail`) par la fenêtre « Nouvelle scène », que l'utilisateur voit et peut annuler (`importerPourIA`). Après 40 s, il répond que l'import continue (`pending` : un client abandonnerait), la Scène à retrouver par `list_scenes`. Il n'attend pas la revue de l'import (les monuments : la fenêtre reste ouverte dessus pour l'utilisateur) ; un nouvel import est refusé tant que cette revue attend. |
| `scene_preview` | Ouvre la Scène, attend qu'elle soit construite (un import en cours, `importEnCours` ; pas la fenêtre « Nouvelle scène », qui peut rester ouverte sur une revue), rend un JPEG de sa vue, lu dans le canevas du plan de travail (`boardImage` : dessiné même fenêtre couverte ou réduite, la page jamais ralentie, `backgroundThrottling: false` ; chaque image attendue 120 ms au plus ; `mcp:capture`, une capture d'écran, seulement si le canevas ne se lit pas), 1280 px de large au plus. Avec une `view` (`look_at_x`, `look_at_z`, `look_at_height`, `distance`, `facing` en degrés de boussole, `pitch` en degrés vers le bas), la caméra de la Case y est mise pour cette image (`cameraOfView` : le point d'orbite, `camDist`, `camRotX` l'inclinaison, `camRotY` = −facing) puis remise. |

Une Scène importée d'un lieu garde d'où elle vient sur sa Case, `panel.lieu` = `{ lat, lon, size_m,
detail, country }`.

Les arguments de chaque outil sont vérifiés avant `run` ; une erreur, un id inconnu ou un import échoué
revient comme résultat de l'outil avec `isError: true` et une phrase sur laquelle l'IA peut agir, jamais
comme un plantage.

## Un changement fait par l'IA

Un outil qui écrit applique son changement tout de suite (l'IA voit son résultat), et l'utilisateur revoit
ensuite les changements de l'IA, chacun refusable. Tout outil qui écrit passe par `deps.change(scene, meta, apply)`
(`makeAiChangeRunner`, `src/ai-changes.js`, relié à l'application dans `mcp-link.js`) :

- `meta` : `label` (`{ en, fr }`, la ligne de la revue), `group` (le nom sous lequel elle se range ; par défaut
  le nom du seul objet touché, sinon celui de la Scène), `ids` (les objets que l'appel va changer) et `area`
  (`{ minX, maxX, minZ, maxZ }`, en mètres, où il va créer quelque chose) : ces deux-là ne servent qu'à cadrer
  les images.
- `apply(objects)` : modifie SUR PLACE le tableau vivant des objets de la Scène (push, splice, les champs d'un
  objet), de façon synchrone s'il le peut, et rend le résultat de l'outil, que `change` rend. Il refuse par
  une `ToolError`. Il ne dit pas ce qu'il a touché : l'enveloppe le trouve.

L'ordre, un appel après l'autre (des appels simultanés attendent leur tour) : refusé d'emblée si un éditeur
tient la Scène (éditeur de terrain, éditeur de bâtiment : `busy`, la phrase dit à l'IA quoi demander à
l'utilisateur) ; la Scène ouverte et construite ; l'image AVANT ; chaque objet sérialisé ; `snapshot()` (UNE
étape d'annulation par appel) ; `apply` ; chaque objet comparé à sa copie : changé, créé (pas de copie) ou
retiré (plus là), la Case de la Scène à part (caméra, crédits : pas dans le journal) ; rien de changé : l'étape
est retirée (`undoLastNoOpSnapshot`) et rien n'est noté ; sinon `renderAll()` (la page et le décor 3D : leurs
caches se fondent sur le contenu des objets), l'image APRÈS, le changement noté. Si `apply` lève, chaque objet
est remis (ceux qu'il n'a pas touchés gardent leur identité), l'étape retirée, la Scène redessinée, rien n'est
noté, et la `ToolError` arrive à l'IA en `isError`.

Les images (`boardImage` avec une taille : JPEG de 360 × 220 découpé au milieu du canevas du plan de travail,
depuis une vue mise sur la Case pour cette image seulement, comme le fait `scene_preview`) sont cadrées par
`framingView` (PUR, `mcp-tools.js`) sur `boundsOfObjects` des objets de `ids` et sur `area` : un bâtiment de
trois quarts (regard vers le nord-est, 30° vers le bas) à la distance d'où le cylindre qui l'entoure (le cercle autour de son pied, du sol au faîte) tient en entier dans l'image ; tout
le reste de dessus, nord en haut, sur leur emprise. Les deux images ont la même vue. Elles restent en mémoire,
dans le journal, et ne partent jamais à l'IA. Sans `ids` ni `area` : la caméra de la Scène.

### Le journal

Un par Scène (`createAiChanges`), pour la session seulement : un Projet ouvert (la pile d'annulation
remplacée) les vide. Un changement : `id`, `label`, `group`, `objects` (`{ [id]: { before, after } }`, copies
profondes ; `null` avant : créé, `null` après : retiré), `downloads` (les `{ kind: 'texture' | 'model', id }`
qu'il a mis en usage : utilisés après, pas avant), `images`, `depth`, `refused`. Une donnée invalide est refusée
avant toute écriture.

- **Les marques.** Refuser est une marque : rien ne bouge dans la Scène. Refuser un changement refuse tous les
  changements SUIVANTS qui partagent un objet avec lui, de proche en proche (ils ont été faits par-dessus) ; le
  garder de nouveau garde tous les changements PRÉCÉDENTS qui partagent un objet avec lui, de proche en proche.
  Un changement gardé ne repose donc jamais sur un refusé. `markAll` : tout refusé, ou tout gardé.
- **« Valider ».** Pour chaque objet qu'un changement refusé a touché, l'état d'AVANT son PREMIER changement
  refusé est remis (`null` : retiré ; un objet qu'un changement refusé a retiré revient, en fin de liste). Un
  objet retouché à la main depuis est remis quand même : c'est ce que veut dire refuser. La remise est UNE
  étape d'annulation : Ctrl+Z rend la Scène telle qu'avant « Valider », et la revue avec ses marques. Puis les
  téléchargements (chaque texture ou modèle noté pour la Scène, par `noteDownload` ou par un changement) dont
  aucun objet ne se servira une fois remis (`uses(state, download)`), et que `keep(download, objectIds)` laisse
  partir (possédé avant l'IA, ou utilisé dans le Projet hors des objets du journal), sont supprimés (`remove`).
  Ces trois-là viennent de `AI_DOWNLOADS` dans `mcp-link.js` : tant que les outils des stores ne les
  remplissent pas, rien n'est supprimé. Le compte de la revue (`counts` : gardés, refusés, téléchargements à
  supprimer) suit le même plan, et dit donc ce que fera « Valider ».
- **Fidèle à l'annulation.** Ctrl+Z après un appel de l'IA défait l'appel entier. Chaque changement retient la
  profondeur de la pile d'annulation après son étape, comptée depuis le début de la session (`undoDepth` dans
  `events.js` : une étape sortie par `MAX_UNDO` compte encore, une profondeur ne resert donc jamais).
  `undo()` appelle alors `reconcileAiChanges()` : tout changement plus profond que la pile ne l'est quitte le
  journal ; une validation qui avait ajouté une étape et qu'on défait ramène ses changements. Le journal ne
  liste jamais un changement qui n'est plus dans la Scène.

Pour la revue (`aiReview`, `mcp-link.js`, sur la Scène en cours d'édition sauf id donné) : `changes()` dans
l'ordre des appels, `counts()`, `mark(changeId, refused)` et `markAll(refused)` (ils rendent les ids dont la
marque a changé : plus d'un veut dire que la cascade a suivi), `validate()`, `onChange(fn)` (un changement
noté, une marque, une validation, une annulation).

## Étendre

Ajouter un outil dans `makeTools` (`src/mcp-tools.js`) : un nom en snake_case, une description qui dit ce
qu'il rend et quand s'en servir, un `inputSchema` fermé (`additionalProperties: false`), et un `run` qui
lève `ToolError` pour ce que l'IA doit corriger. Ce qui a besoin de la fenêtre passe par `deps`, fourni
par `mcp-link.js`. Le tester dans `tests/mcp.test.mjs` avec des `deps` de remplacement. Un outil qui écrit passe par `deps.change` (plus haut), jamais à côté.

## Pièges

- Dans le pont, la sortie standard appartient au protocole : les journaux vont sur la sortie d'erreur.
- L'extension contient le chemin absolu de `mcp.json` : elle est faite sur l'ordinateur qui s'en sert,
  jamais distribuée comme fichier.
- L'extension n'est pas signée : Claude Desktop le dit dans sa fenêtre d'installation.
- `snapshot()` sérialise tout le Projet à chaque appel qui écrit, et l'enveloppe sérialise encore deux fois les
  objets de la Scène (avant et après) : sur une grande Scène réaliste, c'est le coût d'un appel.
- `apply` modifie le tableau qu'on lui donne : remplacer `page.objects` échapperait à la comparaison et à la
  remise. Il ne doit pas attendre (pas d'`await` entre son premier changement et son retour) : l'utilisateur
  peut agir entre-temps.
- La pile d'annulation garde son identité (un modèle ou une image renommé la réécrit sur place) : seule
  l'ouverture d'un Projet la remplace, et c'est ainsi que les journaux savent que le Projet a changé.
- Un téléchargement supprimé à « Valider » ne revient pas par Ctrl+Z : les objets alors remis renvoient à une
  texture ou un modèle qui n'est plus là.
- La Case n'est pas dans le journal : un changement des crédits ou de la caméra de la Scène reste quand le
  changement qui l'a fait est refusé.
