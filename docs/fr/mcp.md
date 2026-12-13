# La connexion d'une IA (MCP)

*[English version](../en/mcp.md)*

Storyboarder ne fournit pas d'IA. L'utilisateur branche la sienne (Claude Desktop, Gemini CLI…) par le
Model Context Protocol : l'application ouverte est un serveur MCP, et l'IA appelle ses outils pour lire
les Scènes et leurs bâtiments, importer un lieu réel, voir une Scène en image (de dessus, ou d'un point de la
rue), regarder les photos de rue du lieu et corriger une Scène (bâtiments, sol, objets, textures et modèles
des stores). L'utilisateur revoit ensuite chaque changement. [Le guide de correction](correction-guide.md)
est le texte que l'IA lit avant de corriger.

## Ce qui vit où

| Fichier | Rôle |
|---|---|
| `electron/mcp-server.js` | Le transport : un point d'accès HTTP local, `http://127.0.0.1:PORT/mcp`, et `mcp.json` (port, jeton, dernière liste d'outils) dans le dossier de données de l'utilisateur. Passe chaque message à la fenêtre et renvoie sa réponse. |
| `electron/mcp-bridge.js` | Le pont stdio pour les clients qui lancent leurs serveurs comme des programmes (Claude Desktop). Modules intégrés de Node seulement. |
| `electron/mcp-bundle.js` | L'extension Claude Desktop : un `.mcpb` (zip et `manifest.json`) fait pour cet ordinateur, qui contient le pont. |
| `src/mcp-protocol.js` | PUR. JSON-RPC 2.0 : `initialize`, `ping`, `tools/list`, `tools/call`. Sans état. |
| `src/mcp-schema.js` | PUR. Vérifie les arguments selon le schéma d'entrée de l'outil (un sous-ensemble de JSON Schema), erreurs en phrases. |
| `src/mcp-tools.js` | Les outils : ce que l'IA lit (nom, description, schéma) et ce qu'ils font, par des gestes injectés. |
| `src/mcp-read-tools.js` | Les outils de lecture (`read_building`), réunis par `makeTools` juste après `read_scene`. |
| `src/mcp-photo-tools.js` | L'outil des photos (`place_photos`), réuni par `makeTools` juste après les outils de lecture : les vérifications, les photos de la zone (gardées dix minutes), les images l'une après l'autre, la réponse. |
| `src/street-photos.js` | PUR. Quelles photos de rue, dans quel ordre, combien, et le cadrage de chacune : les photos dans le repère de la Scène, le crédit, les façades d'une lecture, la photo suivante pour une façade (`bestView`) ou autour d'un point, la caméra sur une façade. |
| `src/street-photo-view.js` | PUR. Une photo redessinée comme une caméra le demande (360° ou plate, son inclinaison défaite) sur de simples tableaux RGBA ; une vue ramenée à l'intérieur d'une photo plate. |
| `src/street-photo-image.js` | Le côté fenêtre d'une image : les octets de la photo, décodés sur un canvas, redessinés, encodés en JPEG. |
| `src/mcp-building-tools.js` | Les outils qui corrigent un bâtiment (`set_building`, `set_openings`) : les libellés du journal dans les deux langues, les réponses, `deps.change`. |
| `src/building-corrections.js` | PUR. Les corrections d'un bâtiment (niveaux, fenêtres, une porte, façades aveugles, finition de façade, toit) construites sur les fonctions de l'éditeur, chacune rendant un compte rendu ; rien d'écrit quand quelque chose est invalide. |
| `src/building-reading.js` | PUR. Un bâtiment lu pour l'IA : ses façades, ce que chacune regarde, ses ouvertures niveau par niveau, le texte ; le bâtiment où se tient un point. |
| `src/scene-reading.js` | PUR. Les Zones, Tracés et objets d'une Scène en entrées compactes (id, genre, nom, position, matière, teinte, hauteur). |
| `src/mcp-link.js` | Le côté fenêtre : reçoit les messages, relie les outils à l'application, l'onglet IA de la Configuration. |
| `src/mcp-status.js` | PUR. Ce que dit l'onglet IA : la connexion, et l'état de chaque client. |
| `src/ai-changes.js` | PUR. Le journal des changements de l'IA dans une Scène (marques, cascade, ce que fait « Valider », fidèle à l'annulation) et l'enveloppe par laquelle passe tout outil qui écrit (`makeAiChangeRunner`). |
| `src/ai-store-rules.js` | PUR. Ce qu'une IA peut prendre aux stores et ce qu'il en devient : les plafonds par Scène, si une texture sert une place, les modèles Sketchfab offerts, la ligne de crédit, et les téléchargements que « Valider » peut supprimer. |
| `src/mcp-store-tools.js` | Les outils qui vont chercher aux stores (`search_textures`, `use_texture`, `search_models`, `use_model`), par les gestes des stores dans `deps.stores`. |
| `src/mcp-stores-link.js` | Leur côté fenêtre : les recherches et téléchargements mêmes de l'application, et ce que « Valider » supprime (`aiDownloads`). |
| `src/mcp-create-tools.js` | Les outils qui créent (`add_building`, `add_path`, `add_zone`) : un essai à blanc sur une copie, les libellés du journal dans les deux langues, `deps.change` cadré sur ce qui est créé, les réponses. |
| `src/scene-creations.js` | PUR. Un bâtiment, un Tracé et une Zone faits comme l'import les fait, et les refus (hors de la zone, sur un autre bâtiment, un contour qui se croise, trop petit). |
| `src/mcp-guide.js` | PUR. Le guide de correction (`correction_guide`) : son texte en parties, écrit pour les outils que l'application a, et l'outil ; agrégé par `makeTools` juste après `list_scenes`. Voir [correction-guide.md](correction-guide.md). |
| `electron/mcp-clients.js` | Le fichier de réglages de Gemini CLI : l'entrée de Storyboarder ajoutée, le reste gardé. |
| `tests/mcp.test.mjs` | Schéma, protocole, les outils sur une vraie Scène, le cadrage des images d'un changement, l'enveloppe des outils qui écrivent (une application de remplacement), le point d'accès, le pont. |
| `tests/building-corrections.test.mjs` | Les corrections d'un bâtiment, sur des bâtiments faits avec les fonctions de l'éditeur et relus par la lecture. |
| `tests/street-photos.test.mjs` | Les décisions sur les photos et le redessin, sur des photos synthétiques dont l'image dit d'où vient chaque pixel. |
| `tests/mcp-photo-tools.test.mjs` | `place_photos` sur une vraie Scène, par des remplaçants des photos de la zone et de l'image d'une photo. |
| `tests/mcp-building-tools.test.mjs` | `set_building` et `set_openings` sur une vraie Scène, par un `deps.change` de remplacement. |
| `tests/building-reading.test.mjs` | La lecture d'un bâtiment (façades, boussole, ce qu'elles regardent, travées, ouvertures), des listes d'une Scène, et la caméra d'une vue depuis un point, sur des bâtiments faits avec les fonctions de l'éditeur. |
| `tests/mcp-reading.test.mjs` | Les outils de lecture et le `from` de `scene_preview` sur une vraie Scène. |
| `tests/ai-changes.test.mjs` | Le journal : la cascade dans les deux sens, ce qui est remis et supprimé, l'annulation. |
| `tests/ai-store-rules.test.mjs` | Les décisions des stores : plafonds, usages, modèles offerts, ligne de crédit, ce qui est cité. |
| `tests/mcp-store-tools.test.mjs` | Les outils des stores sur une vraie Scène avec un remplaçant des stores, et ce que « Valider » supprime par le vrai journal. |
| `tests/scene-creations.test.mjs` | Les créations sur une vraie Scène : contours, la rotation du rectangle, chevauchements et murs mitoyens, un bâtiment relu et corrigé, Tracés et Zones comme l'import les fait, chaque refus n'écrivant rien. |
| `tests/mcp-create-tools.test.mjs` | Les outils qui créent : libellés, groupe, cadrage des images, refus ; une étape d'annulation par appel et une création refusée puis validée, par le vrai journal. |
| `tests/app/ai-stores.test.mjs` | Les outils des stores dans l'application réelle aux stores simulés, et la suppression sur ses bibliothèques. |
| `tests/mcp-guide.test.mjs` | Le guide contre les vrais outils : chaque nom et argument cité, chaque outil cité, sa taille, les instructions du serveur. |
| `tests/app/ai-correction-session.test.mjs` | Une séance de correction entière par les outils sur un lieu rejoué : un changement par appel, libellés dans les deux langues, une annulation, un refus puis « Valider ». |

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
| `correction_guide` | Les consignes pour corriger une Scène importée : l'ordre, comment compter, quoi ne pas toucher, quand regarder et s'arrêter, ce que l'utilisateur revoit. Aucun argument, ou un `topic` pour une partie. À LIRE UNE FOIS AVANT de corriger. Voir « Le guide de correction ». |
| `read_scene` | Le lieu d'une Scène, son sol, son relief, ses crédits, tracés et zones par sorte, et chaque bâtiment, zone, tracé et objet en une entrée avec son id (`building_list`, `zone_list`, `path_list`, `object_list` ; voir « Lire un bâtiment » plus bas). Chaque liste est coupée à `max_items` entrées (400) ; `near` (`x`, `z`, `radius_m`) garde ce qui est dans le rayon ; `omitted` dit ce qui a été laissé de côté. |
| `read_building` | Un bâtiment façade par façade : niveaux, finition, toit, et pour chaque façade son id, sa longueur, sa direction de boussole, ce qu'elle regarde et ses ouvertures niveau par niveau. |
| `place_photos` | Pour une Scène faite d'un lieu réel : les photos de rue autour d'un point (`near`) ou d'une façade de bâtiment (`building_id`, `facade_id`), en images avec d'où chacune a été prise, sa date et son crédit Panoramax. Quatre images au plus. Voir « Les photos de rue ». |
| `set_building` | Les niveaux d'un bâtiment (hauteurs, le total gardé sur demande), la finition de façade (matière, teinte) et le toit (forme, pente, débord, bordure, couverture, teinte). Voir « Corriger un bâtiment ». |
| `set_openings` | Des fenêtres (par travées ou entraxe, taille, allège, volets, encadrement, balcon), une porte (à une travée), ou des façades aveugles, sur des façades et niveaux donnés. Voir « Corriger un bâtiment ». |
| `set_ground` | La matière, la teinte et la hauteur de Zones et de Tracés, choisis par ids ou par un filtre nom/genre (une place et ses routes en un appel). Voir « Corriger le sol et les objets ». |
| `edit_objects` | Déplacer, redimensionner (le pied reste), tourner, changer l'essence ou le modèle de, ou retirer des objets (arbres, mobilier urbain, modèles), par ids ou par filtre. Voir « Corriger le sol et les objets ». |
| `add_object` | Ajoute un objet intégré, un arbre d'une essence, un modèle ou des copies d'un objet à des positions données dans la zone de la Scène. Voir « Corriger le sol et les objets ». |
| `add_building` | Ajoute un bâtiment sur un rectangle ou un contour, avec ses niveaux, son toit, sa finition et ses ouvertures, fait comme l'import en fait un ; refusé hors de la zone, sur un autre bâtiment ou sur un contour qui se croise. Voir « Créer ». |
| `add_path` | Ajoute un Tracé (route, chemin, trottoir, muret, clôture, haie, barrière, rivière, rails, escalier) le long de points, avec sa largeur ou sa hauteur, sa matière et sa couleur. Voir « Créer ». |
| `add_zone` | Ajoute une Zone (un sol) dans un contour, avec sa matière et sa teinte. Voir « Créer ». |
| `search_textures` | Cherche chez Poly Haven et ambientCG une texture qui sert une place (`use`) ; celles que l'utilisateur a déjà viennent d'abord. Voir « Les stores ». |
| `use_texture` | Télécharge une texture (1k, 6 au plus par Scène), la crédite à la Scène et rend son id `tex:…` et ses usages ; refuse celle qui ne sert pas la place. Voir « Les stores ». |
| `search_models` | Cherche dans les modèles livrés, ceux de l'utilisateur et, son compte Sketchfab branché, les modèles libres, légers et fixes de Sketchfab. Voir « Les stores ». |
| `use_model` | Télécharge un modèle offert par `search_models` (14 au plus par Scène), le crédite à la Scène et rend son fichier. Voir « Les stores ». |
| `create_scene_from_place` | Importe un lieu (nom ou `lat`/`lon`, `size_m`, `detail`) par la fenêtre « Nouvelle scène », que l'utilisateur voit et peut annuler (`importerPourIA`). Après 40 s, il répond que l'import continue (`pending` : un client abandonnerait), la Scène à retrouver par `list_scenes`. Il n'attend pas la revue de l'import (les monuments : la fenêtre reste ouverte dessus pour l'utilisateur) ; un nouvel import est refusé tant que cette revue attend. |
| `scene_preview` | Ouvre la Scène, attend qu'elle soit construite (un import en cours, `importEnCours` ; pas la fenêtre « Nouvelle scène », qui peut rester ouverte sur une revue), rend un JPEG de sa vue, lu dans le canevas du plan de travail (`boardImage` : dessiné même fenêtre couverte ou réduite, la page jamais ralentie, `backgroundThrottling: false` ; chaque image attendue 120 ms au plus ; `mcp:capture`, une capture d'écran, seulement si le canevas ne se lit pas), 1280 px de large au plus. Avec une `view` (`look_at_x`, `look_at_z`, `look_at_height`, `distance`, `facing` en degrés de boussole, `pitch` en degrés vers le bas, `field`), la caméra de la Case y est mise pour cette image (`cameraOfView` : le point d'orbite, `camDist`, `camRotX` l'inclinaison, `camRotY` = −facing) puis remise. Avec `from` (`x`, `z`, `facing`, `eye_height`, `pitch`, `field`), le cadrage d'une photo prise dans la rue (voir « Une vue depuis un point »). |

Une Scène importée d'un lieu garde d'où elle vient sur sa Case, `panel.lieu` = `{ lat, lon, size_m,
detail, country }`.

Les arguments de chaque outil sont vérifiés avant `run` ; une erreur, un id inconnu ou un import échoué
revient comme résultat de l'outil avec `isError: true` et une phrase sur laquelle l'IA peut agir, jamais
comme un plantage.

### Lire un bâtiment

`read_building(scene_id, building_id)` répond en texte et en contenu structuré (`building-reading.js`, `readBuilding`). Le contenu structuré :

- `id`, `name`, `position` (`x`, `z`, `rotation_deg`), `size` (`width_m`, `depth_m`, `height_m`) ;
- `levels` : `[{ index, name, elevation_m, height_m }]`, le rez-de-chaussée d'abord (0), puis 1, 2…, un sous-sol −1 ;
- `facade_finish` : `{ material, texture, colour }` ou null ; `roof` : celui du dernier niveau `{ level, shape, slope_deg, overhang_m, edge, ridge_turn, covering, covering_texture, colour }` (les identifiants de l'application : `shape` vaut `plat`, `un-pan`, `deux-pans`, `quatre-pans`) et `lower_roofs` pour le toit en pente propre d'un niveau plus bas ;
- `partitions` : combien de murs du rez-de-chaussée ne sont pas des façades ; `notes` : ce qui n'a pas pu être placé ;
- `facades` : une par mur extérieur du rez-de-chaussée, chacune :
  `{ id, wall_id, length_m, faces, faces_degrees, centre, ends: { left, right }, minor?, looks_at, finish?, openings, bays, levels? }`.

**Ce qu'est une façade.** Un mur EXTÉRIEUR du rez-de-chaussée : un mur sans pièce d'un côté, la règle même de l'application
(`outsideOf`, `opening-trim.js`, que le dessin 3D et les balcons emploient aussi). Un mur entre deux pièces est une cloison et
n'est pas listé. Une cour (une pièce `vide`) est dehors : ses murs sont des façades. Un rez-de-chaussée sans pièce fermée n'a aucune façade (rien ne dit quel côté est dehors) et `notes`
le dit. Un mur de moins de 1,5 m n'a pas la place d'une porte : `minor: true`.

**L'identifiant.** `f<k>`, `k` le rang du mur parmi les murs extérieurs du rez-de-chaussée, dans l'ordre des murs du bâtiment (`wall_id` est l'id propre de ce mur). C'est la poignée
que les outils d'édition prennent pour une façade : stable tant que les murs du rez-de-chaussée ne changent pas. Une ouverture d'un étage appartient à la façade sur la ligne de laquelle elle
se tient et dont elle partage le côté extérieur : un étage coupé autrement que le rez-de-chaussée se lit donc juste ; une ouverture sur aucune façade (un étage en retrait, un sous-sol) est comptée dans `notes`.

**Où.** `faces` est le mot de boussole à huit points de la normale vers l'EXTÉRIEUR et `faces_degrees` son cap (0 nord, 90 est ; x vers l'est, z vers le sud ; la rotation `rotY` du bâtiment
est appliquée, la boîte de ses murs centrée sur sa position comme le dessin le fait). `centre` et `ends` sont en mètres de la Scène ; `left` et `right` sont les bouts de la façade tels que les voit
une personne dehors, face à elle. Chaque `from_left_m` se compte depuis `left`.

**Ce qu'elle regarde** (`lookAtFacade`), `looks_at.kind` :
`courtyard` (la façade est dans l'emprise du bâtiment lui-même) ; `party_wall` (des emprises d'autres bâtiments se tiennent à moins de 0,6 m, `PARTY_REACH`, sur 60 % de sa longueur ou plus : `against`
les liste avec leur hauteur, pour dire la partie du mur au-dessus d'eux) ; sinon des rayons partent droit devant depuis cinq points du mur, tous les 0,5 m jusqu'à 60 m, et le Tracé ou la Zone NOMMÉ le plus proche rencontré est la réponse
(`zone` ou `path`, avec `name`, `id`, `ground` ou `path_kind`, `distance_m` depuis la face du mur ; un Tracé est dessiné sur une Zone : il l'emporte là où les deux couvrent un point), les autres nommés
rencontrés dans `also`, et ce qui est juste devant le mur, nommé ou non, dans `adjacent` ; rien de nommé mais un bâtiment qui ferme la vue : `building` (`id`, `distance_m`) ; sinon `open_ground`. Un nom est un nom
propre : celui que l'application donne par défaut à un Tracé ou une Zone neufs (`nomDuTrace`) ne compte pas.

**Ouvertures.** `openings` les compte, `bays` les colonnes (les ouvertures de tous les niveaux à moins de 0,6 m de la précédente forment une travée ; numérotées de 1 depuis la gauche). `levels` liste les niveaux qui en ont, le rez-de-chaussée
d'abord : `{ level, windows, bays, window, doors, exceptions?, exceptions_more? }`. `window` est la fenêtre typique (l'aspect le plus courant) `{ width_m, height_m, sill_m, leaves?, shutters?, shutter_colour?, surround?, balcony?, railing?, count }` ;
`doors` et `exceptions` (les fenêtres qui en diffèrent, baies et passages) sont `{ id, type, bay, from_left_m, …l'aspect }`, `exceptions` plafonné à 8 par niveau. Un niveau non listé n'a aucune ouverture sur cette façade. Encadrements et
balcons se lisent avec les lecteurs de l'application (`trimOf`, `balconyOf`).

`read_scene` donne le reste (`scene-reading.js`) : une Zone `{ id, name, ground, tint, area_m2, bounds }` (`area_m2` : les cases peintes), un Tracé (route, trottoir, mur, clôture, haie…)
`{ id, kind, name, texture, colour, width_m, height_m?, from, to, length_m, bounds }`, un objet `{ id, type, name, x, z, height_m, rotation_deg?, species?, model?, colour?, group? }`. Dijon (139 objets) pèse 26 Ko ; le Palais des Ducs
(environ 970 ouvertures, 160 façades) 96 Ko.

### Une vue depuis un point

`scene_preview` avec `from: { x, z, facing, eye_height?, pitch?, field? }` (`cameraOfFrom`, `mcp-tools.js`) est le cadrage d'une photo de rue : l'œil en `x`, `z`, à `eye_height` mètres (1,6 par défaut) au-dessus du sol de la Scène
à cet endroit (le plan du sol du monde plus le relief), regardant vers `facing` (degrés de boussole), `pitch` degrés vers le bas (0 à l'horizontale ; négatif regarde vers le haut ; −80 à 80). La caméra de la Case tourne autour d'un point :
la caméra est en orbite + arrière · `camDist`, donc le point d'orbite est posé 10 m devant l'œil sur la ligne de visée, `camDist` vaut 10, `camRotX` l'inclinaison, `camRotY` = −facing, et la caméra est exactement à l'œil (un test la reconstruit
avec `framePanelCamera3D` à partir des champs). Un point dans un bâtiment (son emprise au sol, et l'épaisseur de ses murs) est refusé avec une sortie (`buildingAt`), sauf si l'œil est au-dessus du bâtiment. `view` et `from` s'excluent.

LE CHAMP. La caméra de la Scène en a un étroit, que `framePanelCamera3D` tire de la hauteur de la Scène : 2·atan(h / 40 / 2 / 30), 17° en vertical sur 23° en horizontal
pour une Scène par défaut (480 × 360), un téléobjectif (`cameraFieldOf`) ; `view` le garde sauf s'il donne son propre `field` (degrés à l'horizontale, 15 à 110). Une vue `from` prend à la place le champ d'une photo : `field`, degrés à
l'horizontale (15 à 110 ; 65 par défaut, une photo de téléphone), converti en champ vertical de la caméra par le rapport de la Scène et porté par `_previewFovY`, que
`framePanelCamera3D` utilise à la place du sien quand il est posé. `sceneImage` (`mcp-link.js`) le pose sur la Case pour l'image et le retire après : ce n'est jamais un
champ propre à la Case, et il n'est pas enregistré.

Le `look_at_height` d'une `view` et le `eye_height` d'un `from` sont tous deux au-dessus du SOL en leur point (`groundYAt` : le sol du monde plus le relief à cet endroit).

### Les photos de rue

`place_photos(scene_id, { building_id?, facade_id?, near?, max_photos? })` (`src/mcp-photo-tools.js`) montre à l'IA les photos prises dans les rues d'une Scène faite d'un lieu réel, pour y comparer la Scène. Ce sont celles de Panoramax, les mêmes que l'import lit pour colorer les façades.

**D'où elles viennent.** Le `panel.lieu` de la Scène donne son centre et sa taille ; les photos de toute la zone sont demandées avec la boîte que l'import demande à ses sources (`zoneBbox`, `geo-local.js`) par `deps.streetPhotos` (le `streetPhotos` du processus principal : place, cap du centre, champ, inclinaison, adresse de l'image, licence, instance, date ; le processus principal ne va chercher d'images que chez les hôtes de cette liste). La liste est gardée dix minutes pour l'appel suivant. Une Scène sans `lieu`, une zone sans photo, un point ou une façade que personne n'a photographiés : une phrase (pas d'`isError`) qui le dit et dit quoi appeler ensuite (`reason` : `not_a_real_place`, `no_photo_in_zone`, `no_photo_near`, `facade_not_photographed`, `no_facade`, `pictures_unavailable`). Panoramax injoignable, un id faux, `building_id` et `near` ensemble ou aucun des deux, un `facade_id` sans son bâtiment : une `ToolError`.

**Quelles photos.**

- `near: { x, z, radius_m?, facing? }` (mètres depuis le centre de la Scène, x à l'est, z au sud ; rayon 40 par défaut, 150 au plus) : la photo la plus proche d'abord (la plus récente quand deux sont aussi proches), puis les suivantes, jamais à moins de 12 m d'une photo déjà donnée (les photos d'une voiture se suivent tous les quelques mètres). Chacune regarde le point ; une photo 360° à moins de 6 m du point garde sa propre direction, et `facing` (degrés de boussole) remplace la direction d'une photo 360°. 3 images par défaut.
- `building_id` (et `facade_id`, comme `read_building` le donne) : `bestView` (`facade-colour.js`) sur les façades du bâtiment, avec les contours des voisins à moins de 60 m comme ce qui peut s'interposer : la photo prise à 4 à 35 m du mur, en face (à 75° de l'équerre au plus), le mur dans son champ, la plus proche et la plus frontale d'abord, sans bâtiment sur la ligne de visée. Sans `facade_id`, les façades qu'une rue peut voir : 3 m ou plus, ni mur mitoyen ni façade de cour (le `looks_at` de `read_building`). L'image suivante est la meilleure photo suivante à 12 m au moins de la première. 1 image par défaut.
- `max_photos` : 1 à 4, le plafond de la réponse. Une photo dont l'image ne se télécharge pas (`deps.photoView` rend null) est passée pour la suivante, 12 essais au plus ; moins d'images que demandé se dit, avec la raison.

**L'image.** `deps.photoView(photo, camera)` (`street-photo-image.js`) va chercher la photo (`realPlaceStreetPhoto`), la décode sur un canvas et la redessine (`renderView`, `street-photo-view.js`) en image plate de 768 × 512 pour une caméra `{ yaw, pitch, field }` placée là où la photo a été prise : yaw en degrés de boussole, pitch en degrés vers le HAUT, field en degrés horizontaux (30 à 110). Une photo 360° (équirectangulaire, son centre à son `yaw`) se redessine quelle que soit la direction ; son inclinaison (`pers:pitch`, `pers:roll` : le centre de la caméra au-dessus de l'horizon, penchée dans le sens horaire) est défaite, pour que les verticales soient verticales. Une photo plate (un sténopé, de niveau, le long de son `yaw`) se redessine dans son propre champ : la vue est tournée vers la direction de la photo, mise de niveau et resserrée jusqu'à ce que chaque pixel soit celui de la photo (`fitToPhoto`), et la caméra réellement employée revient avec l'image. Un JPEG de qualité 0,8 : 60 à 80 Ko, donc quatre images avec leurs mots font environ 0,3 Mo.

Sur une façade (`cameraOnFacade`) la caméra est centrée sur ce qu'on voit du mur, du pied à un mètre au-dessus de l'égout, avec une marge ; le champ est ce qu'il faut pour cela, 30° au moins et 110° (une photo plate : son propre champ) au plus. Un mur plus large est coupé à son milieu (`whole_facade: false`). Un point (`cameraToward`) : 80° de large, de niveau.

**Ce qui revient.** Pour chaque image une image et un texte, puis un texte de fin ; le contenu structuré est `{ photos: [...] }`, chacune `{ photo_id, kind ('360' ou 'flat'), taken_at: { x, z }, distance_m, date (le jour, null si inconnu), licence, instance, credit, compare_with: { scene_preview: { from } }, building_id?, facade_id?, seen_from_degrees_off_square?, whole_facade? }`. `credit` est la ligne de crédit de la Scène (`photoCredit` : « Photos de rue : Panoramax (instance, licence) » en français pour la Scène, l'anglais dans la réponse), écrite aussi dans le texte sous chaque image. `from` est exactement ce que `scene_preview` prend (`x`, `z`, `eye_height` 2,5 m, la caméra d'une photo de rue, `facing`, `pitch` vers le BAS, `field`), pour voir la Scène du même endroit et comparer. L'application ne garde aucun auteur pour une photo (le compte d'un contributeur peut être une adresse e-mail) : le crédit est l'instance et la licence.

**Tester.** `tests/street-photos.test.mjs` (les décisions et le redessin, sur des photos dont les pixels disent d'où ils viennent : le milieu, un quart de tour, le haut et le bas, la couture, les bords du sténopé, l'inclinaison et le roulis dans les deux sens, du noir hors d'une photo plate), `tests/mcp-photo-tools.test.mjs` (l'outil sur une vraie Scène : les ordres, le plafond, l'écart, les phrases, la mémoire, un voisin sur la ligne de visée).

## Un changement fait par l'IA

Un outil qui écrit applique son changement tout de suite (l'IA voit son résultat), et l'utilisateur revoit
ensuite les changements de l'IA, chacun refusable. Tout outil qui écrit passe par `deps.change(scene, meta, apply)`
(`makeAiChangeRunner`, `src/ai-changes.js`, relié à l'application dans `mcp-link.js`) :

- `meta` : `label` (`{ en, fr }`, la ligne de la revue), `group` (le nom sous lequel elle se range ; par défaut
  le nom du seul objet touché, sinon celui de la Scène), `ids` (les objets que l'appel va changer) et `area`
  (`{ minX, maxX, minZ, maxZ }`, en mètres, où il va créer quelque chose) et `created` (l'état des objets que l'appel
  va créer, tel qu'un essai à blanc les a faits) : ceux-là ne servent qu'à cadrer les images.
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
`framingView` (PUR, `mcp-tools.js`) sur `boundsOfObjects` des objets de `ids` et sur `area`, avec un champ de 50° (`FRAMING`),
pour que ce qui a changé se voie de près :

- un bâtiment : de trois quarts (regard vers le nord-est, 30° vers le bas) à la distance d'où le cylindre qui l'entoure (le
  cercle autour de son pied, du sol au faîte) tient en entier dans l'image (`fitDistance` : la distance exacte pour un jeu de points) ;
- un bâtiment trop grand pour cela (un cercle de plus de 22 m autour de son pied) : 32 m d'une façade, du sol au faîte, depuis
  le côté dégagé de cette façade, à 25° de son axe et 35° vers le bas. `facadesToShow` ordonne les façades de sa lecture
  (`readBuilding`) : d'abord celles qui donnent sur une place, une rue ou un sol dégagé, par longueur. La première sans arbre ni
  autre bâtiment entre la caméra et le mur est montrée, sinon la moins cachée (`changeView`, `mcp-link.js`, donne la lecture et les obstacles) ;
- ce qui est debout (arbres, objets, clôtures, plusieurs bâtiments) : incliné de 40°, nord en haut, tout dans l'image ;
- le sol seul (Zones, routes) : de dessus, nord en haut, sur son emprise.

Les deux images ont la même vue. Elles restent en mémoire,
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
  partir (utilisé dans le Projet hors des objets du journal ; un téléchargement que l'utilisateur possédait avant n'est jamais noté), sont supprimés (`remove`).
  Ces trois-là viennent de `AI_DOWNLOADS` dans `mcp-link.js` (`aiDownloads`, `mcp-stores-link.js` : voir « Les stores »). Le compte de la revue (`counts` : gardés, refusés, téléchargements à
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

### La revue, à l'écran

`src/ai-review-ui.js` la montre, ses décisions dans `src/ai-review.js` (PUR, `tests/ai-review.test.mjs`) ;
câblée une fois par `wireAiReview()` (`events.js`) et rafraîchie par `refreshAiReview()` à chaque `onChange`,
chaque fois que la liste des Scènes est redessinée (une Scène ouverte ou quittée) et au changement de langue.

- **Le bandeau** (`#aiReviewBanner`, dans `main`) : en haut de la Scène en cours d'édition quand son journal
  tient au moins un changement (`bannerShown`), « Votre IA a modifié cette Scène : N changements à revoir » et
  « Revoir ». Il flotte (la mise en page ne bouge pas) et un clic dessus ne désélectionne pas.
- **La fenêtre** (`#aiReviewModal`) : les lignes groupées sous leur `group` dans l'ordre des appels
  (`reviewGroups`), chaque libellé dans la langue de l'interface avec « Refuser » / « Garder » (barrée une fois
  refusée). Les lignes sont repérées par l'id du changement : un rafraîchissement les ajoute, les retire et
  les réordonne, donc un changement que l'IA fait pendant que la fenêtre est ouverte apparaît, et Ctrl+Z
  retire sa ligne (la dernière partie ferme la fenêtre). Les images avant et après sont celles de la ligne
  survolée ou atteinte au clavier, celles de la première à l'ouverture ; un changement sans image montre un
  emplacement vide. Après une marque, la phrase sous les images dit si la cascade a suivi (`markNote` :
  « du même bâtiment » pour un bâtiment, sinon « du même objet » / « des mêmes objets »).
- **Le pied** : les comptes (`countsText` : gardés, refusés, les téléchargements à supprimer s'il y en a,
  « rien n'est défait avant « Valider » » si quelque chose est refusé), « Tout refuser », qui devient
  « Tout garder » quand tout est refusé, et « Valider », qui appelle `validate()` puis ferme ; un refus (un
  éditeur tient la Scène) est dit dans la fenêtre. Échap, la croix ou un clic dehors la ferment, les marques
  restent.

## Corriger un bâtiment

`set_building` et `set_openings` (`src/mcp-building-tools.js`) corrigent un bâtiment. Chacun passe par `deps.change` (plus haut) : UNE étape
d'annulation et UN changement noté par appel. Les décisions sont dans `src/building-corrections.js` (PUR) : les fonctions propres de l'éditeur de bâtiment
(`supprimerNiveau`, `dupliquerNiveau`, `modifierNiveau`, `ajouterOuverture`, `modifierOuverture`, `fixerToit`, `trimFields`, `withBalcony`), et `locateFacades` /
`bayNumbering` de la lecture (`building-reading.js`), si bien que l'id de façade et le numéro de travée que donne `read_building` sont les poignées que prend une correction.

**Le déroulé d'un appel.** L'outil trouve le bâtiment et passe toute la demande sur une COPIE de son `batiment` (`correctBuilding`) : une demande invalide quelque part est
refusée par une phrase (`CorrectionError`, une `ToolError` pour l'IA) avant que rien soit écrit, sans image ni étape d'annulation ; une demande qui ne change rien le dit et n'est
pas notée. Sinon le libellé se fait d'après la demande et le compte rendu, et `deps.change` passe `correctBuilding` sur le bâtiment vivant (la copie est échangée sur place),
puis `appliquerBatiment` (le geste de l'éditeur : le cadre 2D de l'élément et sa hauteur réelle suivent le bâtiment). La réponse est du texte et du contenu structuré : le
compte rendu (ce qui est posé, refusé avec sa raison, remplacé, retiré, les nouveaux niveaux), et un rappel d'appeler `read_building` et `scene_preview`.

**`set_building(scene_id, building_id, { levels?, facade?, roof? })`**, dans cet ordre (volumes, finitions, toit : l'ordre qui ne perd aucun travail) :

- `levels` : `{ heights_m: [..] }` (une hauteur par niveau au-dessus du sol, rez-de-chaussée d'abord ; le nombre est sa longueur) ou `{ count }`, et `keep_total_height`
  (faux par défaut avec `heights_m` : les nombres donnés sont ce qu'on obtient ; vrai avec `count` : les niveaux sont égaux et les murs montent aussi haut qu'avant). Total gardé :
  les hauteurs sont mises à l'échelle pour que le haut des murs reste où il était, dalles comprises. Chaque hauteur doit tenir dans les bornes de l'éditeur (2 à 10 m) :
  refusée, avec les bornes, avant toute écriture. Seulement les niveaux au-dessus du sol ; les sous-sols restent. Retirer un niveau retire ses murs, ouvertures, pièces et escaliers ;
  en ajouter un duplique le niveau du haut avec ses ouvertures ; LE TOIT RESTE SUR LE NIVEAU DU HAUT (l'ancien n'en garde pas). Le compte rendu dit les ouvertures retirées ou copiées.
- `facade` : `{ material?, colour? }` pour tout le bâtiment (`b.facade`). `material` est un mot comme `read_building` le rend (`pierre`), un id livré
  (`int:facade:pierre`), une texture de « Mes textures » (`tex:…`), ou `"none"` pour la couleur unie. Un mur qui a un revêtement propre sur sa face extérieure le perd (compté).
- `roof` : `{ shape?, slope_deg?, overhang_m?, edge?, ridge_turn?, covering?, colour? }` sur le niveau du haut, les ids et bornes de l'éditeur (pente 5 à 60°, débord 0 à 1,5 m :
  refusés, pas ramenés aux bornes comme le ferait `fixerToit` en silence). Ce qui n'est pas donné reste.
- `textureFor` décide de chaque matière : les choix sont ceux que l'éditeur offre pour l'endroit (`texturesIntegrees()` dont les usages comptent `mur-ext` ou `toit`, le registre de
  « Mes textures » pour `tex:…`). Une matière inconnue est refusée avec la liste des valides ; une texture qui existe mais ne sert pas l'endroit (une texture de sol sur un mur donne un aplat)
  est refusée avec la phrase qui le dit et ses usages.

**`set_openings(scene_id, building_id, { facades, levels?, windows?, door?, blind? })`**, une chose par appel :

- `facades` : les ids `f0`… de `read_building`, ou `["dressed"]` (les façades qui portent des ouvertures aujourd'hui : l'import laisse les murs mitoyens aveugles), ou `["all"]`. Ces deux
  derniers laissent de côté les murs de moins de 1,5 m (comptés). `levels` : des indices, 0 le rez-de-chaussée (un sous-sol −1) ; absent, tous les niveaux au-dessus du sol. Sur un niveau au-dessus du sol,
  le mur d'une façade est celui qui a les mêmes deux bouts ; un niveau découpé autrement n'en a pas là (le compte rendu dit `no_wall`).
- `windows` : `bays` (combien par mur) ou `spacing_m` (`floor((longueur − 0,6) / entraxe)` fenêtres, réparties également : l'entraxe réel est dans le compte rendu), `width_m`, `height_m`, `sill_m`
  (les valeurs de l'éditeur pour le type), `type` `window` ou `bay`, `shutters` (couleur ; `shutters_closed`), `surround` (couleur), `balcony` (`single`/`running`, niveaux supérieurs
  seulement : l'ouverture descend alors jusqu'au sol, `withBalcony`), `railing`, `railing_colour`, `skip_bays` (numéros comptés depuis la gauche). Elles REMPLACENT les fenêtres et baies du mur ;
  ses portes restent. Une fenêtre qui ne peut pas être posée est comptée, pas une erreur : `overlap` (une autre ouverture, une porte), `too_wide`, `too_tall` (l'allège est trop haute pour le niveau) ;
  une fenêtre trop haute pour le plafond est abaissée par l'éditeur (`clamped`). Une baie ne prend ni volets ni encadrement (refusé).
- `door` : sur UNE seule façade, à `bay` (son numéro depuis 1 à GAUCHE de la façade vue de l'extérieur, comme `read_building` a numéroté la façade AVANT l'appel ; la porte prend l'ouverture du
  rez-de-chaussée de cette travée) ou à `from_left_m` ; `level` (0), `width_m`, `height_m`, `glazed`, `leaves`, `surround`. Ce qui se trouve là où elle va (fenêtres, baies, portes) lui cède la place.
  Les autres portes du bâtiment sur ses façades sont GARDÉES sauf `replace_other_doors` ; les portes des cloisons ne sont jamais touchées. Avec `windows`, les fenêtres sont posées d'abord, puis la porte.
- `blind: true` : toutes les ouvertures des façades sur les niveaux sont retirées (les portes aussi). Il ne va pas avec `windows` ni `door`.

**Gauche et droite.** `locateFacades` mesure chaque position depuis le bout GAUCHE de la façade tel que le voit une personne debout dehors (`rightward` : le mur va-t-il de gauche à droite) ; les
outils d'écriture convertissent vers le sens propre du mur (`runsRight`), si bien qu'un numéro de travée, `skip_bays` et `from_left_m` disent la même chose sur chaque mur, quel que soit son sens de tracé.

**Le libellé** (`buildingLabel`, `openingsLabel`) : anglais et français, court, nombres écrits comme la langue les écrit (4,3 en français) : « 3 niveaux → 2 niveaux (4,3 et 5 m) », « Fenêtres 1,3 × 3 m
tous les 3,4 m (niveau 1) », « Porte 1,2 × 2,8 m », « Façade beige clair » (une couleur est nommée, `colourName`, `colour-name.js` ; l'identifiant d'une façade est un mot de l'IA et n'entre pas dans un libellé), « Façade en pierre de taille, toit en ardoise ». `group` est le nom du bâtiment, sinon « Building <id> » ; `ids` est le bâtiment.

**Tester.** `tests/building-corrections.test.mjs` (le module pur, sur des bâtiments faits avec les fonctions de l'éditeur et relus par la lecture de `read_building`),
`tests/mcp-building-tools.test.mjs` (les outils sur une vraie Scène, par un `deps.change` de remplacement : libellés, groupe, un refus ne note rien, un appel qui ne change rien).

## Corriger le sol et les objets

`set_ground`, `edit_objects` et `add_object` (`src/mcp-scene-tools.js`) corrigent ce qui entoure les bâtiments. Chacun passe par `deps.change` (plus haut) : UNE étape d'annulation
et UN changement journalisé par appel. Les décisions sont dans `src/scene-corrections.js` (PUR), qui reprend celles de l'application : les sols sont `GROUND_TYPE_DEFS` (la liste de la fenêtre du
terrain), les matières d'un Tracé sont ce que le store offre pour son genre (`texturesIntegrees`, `USAGE_DU_TRACE`, `valeurChoisie`), la teinte d'une Zone est celle de `teinteDuSol3D`, les
essences celles de `SPECIES`, les objets intégrés ceux du menu « Ajouter » (`OBJECT_REAL_HEIGHT_M`, faits par `newBuiltInObject`, `src/new-object.js`, l'usine que `layRealPlace` reçoit comme `newObject`), un objet se pose sur le Sol par `placeOnGround`, un modèle est celui de la banque (`MODEL_BANK`) ou l'un de « Mes modèles » (`deps.ownedModels`, la liste du
dossier du Projet sans les fichiers de la banque).

**Le déroulé d'un appel.** L'outil joue toute la demande sur une COPIE de ce qu'elle peut toucher (les Zones et Tracés, ou les objets ; les bâtiments sont partagés et jamais écrits) : une demande invalide
quelque part est refusée par une phrase (`SceneCorrectionError`, un `ToolError` pour l'IA) avant que rien soit écrit, sans image ni étape d'annulation ; une demande qui ne change rien le dit et n'est pas
journalisée. Sinon le libellé se fait de la demande et du compte rendu, et `deps.change` joue la même fonction sur les objets vivants (en place ; un objet retiré est enlevé du tableau, un objet créé
y est ajouté). La réponse est un texte et un contenu structuré (le compte rendu), avec le rappel de regarder par `scene_preview`.

**`set_ground(scene_id, { ids | where, material?, colour?, height_m? })`**

- Choisir : `ids` (Zones et Tracés de `read_scene` : `zone_list`, `path_list`) OU `where` `{ name?, kind? }` : `name` comme `read_scene` le donne (entier, casse et accents ignorés), `kind` `zone` ou un genre de
  Tracé (`route`, `chemin`, `trottoir`, `muret`, `cloture`, `haie`, `barriere`, `riviere`, `rails`, `escalier`). Une place est une seule surface : sa Zone et les routes qui la traversent se font en un appel
  (`where: { name }`). Les deux donnés, aucun, un filtre vide (il prendrait tout), un filtre qui ne trouve rien, ou un id qui n'est ni une Zone ni un Tracé (un bâtiment renvoie à `set_building`, un objet à
  `edit_objects`) sont refusés.
- `material` : pour une Zone, un sol (`herbe`… `paves`, `pierre`, `eau` : l'id, le nom anglais ou français, accents ignorés) ou une texture `tex:…` de « Mes textures » dont les usages comptent `sol` ; pour un Tracé,
  une texture que la fenêtre du Tracé offre pour son genre (`USAGE_DU_TRACE` : `route`, `chemin`, `muret`, `cloture`, `haie` ; aujourd'hui une route prend `paves`, un chemin `paves` et `gravier`, un muret `pierre` et
  `enduit`), `original` pour la texture propre du genre, ou une texture `tex:…` dont les usages comptent le genre. Un trottoir, une rivière, des rails, un escalier et une barrière n'en prennent pas (la fenêtre n'en
  offre pas). Une matière inconnue est refusée avec la liste de ce genre ; une texture `tex:…` dont les usages ne servent pas le lieu est refusée par la phrase qui le dit, avec ses usages
  (`usagesDeLaTexture`, `textures-utilisateur.js`).
- `colour` : `#rrggbb`, ou `natural`. Une Zone : `terrainColor` par `teinteDuSol3D` (la couleur propre de la matière n'en stocke aucune ; l'eau n'en prend pas : refusé). Un Tracé : `color` (`natural` : celle par
  défaut du genre, qui montre la texture au naturel). Une Zone qui change de matière perd sa teinte, comme dans la fenêtre du terrain (le compte rendu le dit) ; un Tracé garde sa couleur (elle teinte la
  nouvelle texture : le compte rendu le dit).
- `height_m` : `wallHeight`, pour `muret`, `cloture`, `haie`, `barriere` seulement (ceux de la fenêtre du Tracé), de 0,1 à 10 m ; toute autre chose choisie fait refuser tout l'appel.
- Le compte rendu : Zones et Tracés changés (par genre), les ids, ceux qui l'avaient déjà, les notes. Le libellé : « Dallage clair sur Place de la Libération » (matière, teinte, `sur` le nom commun ou le nombre et le genre),
  « Clôtures de 3,4 m, noires » (la hauteur d'abord : le genre au pluriel, la hauteur, la matière et le nom de la teinte, `colourName`). `group` : le nom commun, sinon celui de la Scène.

**`edit_objects(scene_id, { edits: [{ ids | where, move_to?, height_m?, rotation_deg?, species?, model?, remove? }] })`**

- Une modification nomme ses objets par `ids` ou `where` `{ type?, species?, model?, name?, near: { x, z, radius_m }?, box: { min_x, max_x, min_z, max_z }? }` : chaque critère donné doit tenir, un au moins, un filtre
  qui ne trouve rien est refusé. `type` est ce que `read_scene` donne ou l'usage d'un modèle (`fontaine`). Les bâtiments, Zones, Tracés et la Case ne sont pas des objets ici : refusés avec l'outil à employer.
- `move_to` `{ x, z }` (UN objet par modification ; dans la zone de la Scène : `panel.lieu.size_m` de côté centrée sur l'origine, sinon ±1000 m) : `placeOnGround`, donc posé sur le Sol (un objet non aimanté garde sa hauteur).
  `height_m` (0,05 à 200) : LE PIED RESTE (`resizeKeepingFoot`) : le cadre 2D change d'échelle autour de son bas-milieu, donc la position dans le monde, le bas du cadre et son centre ne bougent pas, les proportions sont gardées,
  `realHeightFloor` suit. La base du curseur de taille reste tant que la hauteur est dans les 10 à 400 % de l'éditeur, sinon la base devient la nouvelle taille. Une lumière n'a pas de hauteur à régler. `rotation_deg` : le
  tour autour de la verticale (`rotY`), comme `read_scene` le donne. `species` : parmi celles du type de l'objet (`speciesOfType`), refusée avec la liste. `model` : pour un objet modèle seulement, un fichier de la banque
  (`bank--banc-1.glb`) ou de « Mes modèles » ; le cadre 2D suit le rapport largeur sur hauteur d'un modèle de la banque. `remove: true` est seul.
- Les modifications se jouent dans l'ordre, sur la Scène telle que les précédentes l'ont laissée (un objet retiré ne se modifie plus). Libellé : un segment par (action, valeur, type), les nombres additionnés :
  « 17 arbres ramenés à 4,5 m ; 2 fontaines retirées », les participes accordés (« 2 fontaines retirées ») ; plus de quatre segments : « 9 objets modifiés ». `group` : le nom de l'objet quand il n'y en a qu'un, sinon celui de la Scène.

**`add_object(scene_id, { type | species | model | copy_of, at: [{ x, z, height_m?, rotation_deg? }], height_m?, rotation_deg?, name? })`**

- Exactement un parmi : `type` (`builtInObjectTypes()` : ceux du menu « Ajouter », sans murs, ouvertures, lumières, modèles ni bâtiments), `species` (un arbre : l'essence donne son type, son `essence`, une variante, sa hauteur
  habituelle), `model` (un fichier de la banque ou possédé ; un modèle de la banque apporte son usage et son rapport), `copy_of` (l'id d'un objet : la copie garde sa hauteur, son tour, son essence et son modèle, et quitte son
  groupe). `at` : de 1 à 200 positions dans la zone (refusé hors d'elle, en nommant la zone) ; chaque objet est fait par `newBuiltInObject` / `createModelElement`, posé sur le Sol à sa position, puis amené à la hauteur
  demandée (le pied reste), nommé sans collision. `meta.area` cadre les images du journal sur les nouveaux objets. Un `type` intégré est la forme générique (teinte `#3E5FA8`) : un modèle de la banque rend mieux.

**Où se branchent les outils des stores.** Une texture ou un modèle téléchargé pour une Scène sert à `set_ground` par son id `tex:…` dès que `installerTexturesUtilisateur` l'a inscrite (ses `usages` décident où elle est acceptée), et à
`add_object` / `edit_objects` par son nom de fichier, dès qu'il est dans `deps.ownedModels()`. Voir « Les stores ».

**Tester.** `tests/scene-corrections.test.mjs` (le module pur sur une vraie Scène : le pied, les filtres, les usages, les bornes, les refus), `tests/mcp-scene-tools.test.mjs` (les outils par un `deps.change` de remplacement :
libellés dans les deux langues, groupes, `area`, un refus n'écrit rien et ne journalise rien) ; la Scène est `tests/helpers/ground-scene.mjs`.

## Créer

`add_building`, `add_path` et `add_zone` (`src/mcp-create-tools.js`) font ce qui manque à une Scène. Chacun passe par `deps.change` (plus haut) : UNE étape
d'annulation et UN changement journalisé par appel. Les décisions sont dans `src/scene-creations.js` (PUR), faites des fonctions mêmes de l'import, pour que ce que
l'IA crée soit ce que l'import d'un lieu réel aurait fait.

**Le déroulé d'un appel.** L'outil fait l'objet sur une COPIE des objets de la Scène (toutes les vérifications, son id, son état) : une demande invalide où que ce
soit est refusée par une phrase (`SceneCorrectionError`, un `ToolError` pour l'IA), sans image ni étape d'annulation. Puis `deps.change` reçoit `ids` (celui du nouvel
objet) et `created` (son état, qui cadre les images comme `framingView` cadre tout changement : un bâtiment de trois quarts, une Zone ou une route de dessus, un mur
ou une haie incliné) et le refait sur les objets vivants avec le même id. La réponse est du texte et du contenu structuré (le compte rendu).

**Où.** En mètres depuis le centre de la Scène, x à l'est, z au sud, comme `read_scene` les donne. Chaque point doit être dans la zone de la Scène (`inZone`,
`zoneText`, `scene-corrections.js` : `panel.lieu.size_m` de côté, sinon ±1000 m). Ce qui est créé tient sur le sol : un bâtiment est posé par `placeOnGround` avec
l'aimant du Sol, comme un bâtiment importé, et le relief sous lui est aplani par le dessin ; un Tracé et une Zone suivent le relief comme les autres.

**`add_building(scene_id, { outline | centre, width_m, depth_m, rotation_deg?, levels?, roof?, facade?, openings?, name? })`**

- L'emprise : `outline` (3 à 200 points dans l'ordre, une répétition du premier à la fin retirée) ou un rectangle (`footprintOf`) : `centre`, `width_m` selon x
  et `depth_m` selon z (1,5 à 300 m), `rotation_deg` qui le tourne dans le sens des aiguilles d'une montre vu de dessus (0 : la largeur va vers l'est ; 90 : vers le
  sud). Le rectangle est tourné dans ses coins, pas par le `rotY` de l'élément (0, comme un bâtiment importé) : `read_building` lit droit les directions de ses façades.
- Refusé, avant tout : un point hors de la zone ; deux points de suite identiques ; un contour qui se croise (`selfCrossing` : deux côtés non voisins se croisent,
  se touchent ou se recouvrent, la phrase les nomme) ; une emprise de moins de 4 m² ou de moins de `BUILDING_MIN_WIDTH` (1,5 m) de large en moyenne (`meanWidth`),
  les limites mêmes de l'import ; un contour que `cleanFootprint` réduit à rien ; une emprise SUR un autre bâtiment (`overlappingBuildings`).
- **Sur un autre bâtiment.** Un bâtiment couvre les pièces de son rez-de-chaussée qui ne sont pas des cours (`groundShapesOf`, `building-reading.js` : l'anneau de
  chaque pièce et ses trous, si bien que la cour d'un îlot est un sol libre). Le nouveau contour est échantillonné tous les 0,2 m sur la boîte de chaque pièce
  (250 000 points au plus, le pas élargi au-delà) ; un point dans les deux compte par sa distance au NOUVEAU contour. Plus profond que `PARTY_REACH` (0,6 m) est
  refusé, en nommant le bâtiment et la profondeur. Un bâtiment peut donc se tenir CONTRE un autre (les contours de deux bâtiments d'un import se rejoignent à
  moins que cela), jamais dessus : 0,5 m dans un voisin est accepté, 1 m refusé (testé).
- **Fait comme l'import en fait un.** `buildingOf` (`osm-scene.js`) avec des étiquettes à la manière d'OSM (`building=yes`, `building:levels`, `height`,
  `roof:shape`, `name`) : des murs le long du contour nettoyé à chaque niveau, le toit de sa forme à la pente de la région (`rulesFor(panel.lieu.country)`), une
  porte au milieu du mur du rez-de-chaussée le plus proche d'une route ou d'un chemin de la Scène, des fenêtres au pas de l'import, et dans une Scène réaliste le
  style de façade de la région. Ses fenêtres contre un voisin sont retirées (`closePartyWindows`, les emprises des voisins données, jamais écrites : seul le
  nouveau bâtiment change). Puis `correctBuilding` (`building-corrections.js`, ce que lance `set_building`) donne les `levels.heights_m` exactes, la `facade` et les
  autres champs de `roof` ; le bâtiment est posé au milieu de la boîte de son contour (`creerElementBatiment`, `placeOnGround`).
- `levels` : `heights_m` (2 à 10 m chacun, rez-de-chaussée d'abord) ou `count` (à la hauteur de l'import) ; sans lui, les niveaux de l'import pour un bâtiment
  ordinaire. Avec `heights_m`, le bâtiment est d'abord fait à sa hauteur la PLUS BASSE (pour que l'import loge chaque fenêtre sous son plafond), puis chaque niveau
  mis à sa hauteur.
- `roof` et `facade` comme `set_building` les prend ; `roof.shape` est donnée à l'import comme son `roof:shape` OSM (un toit plat reçoit ainsi la couverture grise
  de l'import). `openings` : `import` (par défaut) ou `none` (murs aveugles et pas de porte, à poser par `set_openings`).
- Le compte rendu : id, nom, position, taille, niveaux, toit, façade, ouvertures (fenêtres, portes), `party_windows_closed`. Le libellé : « Bâtiment ajouté,
  2 niveaux, toit à deux pans, façade beige clair » (la façade seulement si elle est demandée, sa couleur nommée, `colourName`) ; `group` : son nom.

**`add_path(scene_id, { kind, points, width_m?, height_m?, material?, colour?, rail_style?, name? })`** : `pathObject` (`real-place-import.js`), comme l'import pose un
Tracé. `points` : 2 à 500, dans la zone, jamais deux fois le même de suite, 1 m de long au moins. `width_m` pour les genres qui ont une largeur dans la fenêtre du
terrain (`WIDTH_KINDS` : route, chemin, trottoir, riviere, escalier ; `LARGEUR_TRACE_M`, 0,2 à 30 m ; par défaut `LARGEUR_PAR_DEFAUT_M`) ; la largeur d'une voie
ferrée est celle de son style (`rail_style`, `RAIL_STYLES`). `material`, `colour` et `height_m` sont posés par `correctGround` sur le seul nouveau Tracé : ce que
`set_ground` accepte et refuse. Son nom par défaut est celui de l'application (`nomDuTrace`). Libellé : « Clôture ajoutée, 24 m, 1,8 m de haut, noire ».

**`add_zone(scene_id, { outline, material, colour?, name? })`** : `zoneObject` avec le sol de l'import : le masque de cases de 1 m dans le contour (`maskOfPolygon`,
`mondeDuMasque`) et son contour exact (`outlineOfRing`). `outline` : 3 à 500 points, dans la zone, sans se croiser, couvrant une case au moins. `material`
(obligatoire) par `resolveZoneMaterial`, `colour` par `correctGround` (l'eau n'en prend pas). Elle est mise juste après la dernière Zone de la Scène (sur les autres
Zones, sous les Tracés), sinon avant son premier Tracé. Libellé : « Zone de pavés ajoutée, 320 m², teinte gris clair » / « Cobbles zone added… ».

**Tester.** `tests/scene-creations.test.mjs` (le module pur sur Eguisheim : les vérifications du contour, la rotation du rectangle, un bâtiment relu par
`read_building` et corrigé par les fonctions de `set_building` et `set_openings`, contre un voisin à 0,5 m et refusé à 1 m avec ses fenêtres retirées, dans une cour,
Tracés et Zones comme les objets de l'import, chaque refus laissant les objets tels quels), `tests/mcp-create-tools.test.mjs` (libellés, groupe, `ids` et `created`,
des refus qui n'appellent aucun changement ; par le vrai journal : une étape d'annulation par appel, un bâtiment et une Zone refusés puis validés ont disparu et le
reste est comme avant).

## Les stores

`search_textures`, `use_texture`, `search_models` et `use_model` (`src/mcp-store-tools.js`) vont chercher ce qu'une correction demande dans les stores
qu'utilisent les bibliothèques de l'utilisateur : Poly Haven et ambientCG pour les textures (CC0, 1k), la banque livrée, « Mes modèles » et Sketchfab pour les modèles. Ils font ce que
font les fenêtres de store de l'utilisateur, par les fonctions mêmes de l'application, reliées dans `src/mcp-stores-link.js` (`storeGestures`, donné aux outils comme `deps.stores`) :
la recherche, les options et le téléchargement du store de textures (`texturesChercher`, `texturesOptions`, `texturesTelecharger` : 1k, sinon la plus petite offerte ; puis
`chargerTexturesUtilisateur` l'inscrit pour le Sol, les Tracés et les bâtiments) ; pour les modèles, la session Sketchfab (`sketchfabConnecte`),
`storeChercher('sketchfab', { texte, facesMax })`, `dejaPossede` et `telechargerEnSilence` (le téléchargement de l'import Réaliste : textures réduites, rangé avec
« Mes modèles », l'attribution notée), puis `preloadModels`. Ce qui se décide est PUR et dans `src/ai-store-rules.js`.

**Les outils.** Ils ne posent rien dans la Scène : `set_ground`, `set_building`, `add_object` et `edit_objects` le font, avec l'id `tex:…` ou le fichier de modèle qu'ils rendent.

- `search_textures({ query, use?, source? })` : `query` en anglais ; `use`, l'un de `sol`, `route`, `chemin`, `muret`, `cloture`, `haie`, `mur-ext`, `toit`, garde les
  textures dont les `usages` servent cette place (transmis au store) ; `source` `polyhaven` ou `ambientcg` (les deux par défaut). Les textures de « Mes textures » qui correspondent viennent d'abord, marquées
  possédées avec leur id `tex:…` (posées sans téléchargement) ; les autres donnent leur source, id, usages, matières, licence. Douze au plus par store ; pas de pagination (affiner la requête). Un store qui
  ne répond pas est dit, l'autre sert quand même.
- `use_texture({ scene_id, source, id, for? })` : télécharge (sauf si possédée), déclare, crédite, et répond `texture_id`, `usages`, `downloaded`, `credit` et les outils qui
  la posent. `for` est la place : une texture dont les usages ne la servent pas est refusée avec ses usages et pourquoi (`textureRefusal`) AVANT le téléchargement quand la recherche de cette connexion les a montrés
  (ou que la texture est possédée), APRÈS sinon (le téléchargement est alors déclaré, et supprimé à « Valider » si rien ne le garde). Une texture sans image de relief (son grain) ne sert qu'aux murs et aux toits, refusée pour le sol et les Tracés.
- `search_models({ query })` : la banque livrée et les modèles de l'utilisateur dont le nom dit chaque mot (le « s » d'un pluriel ôté), sans téléchargement ; puis Sketchfab si le compte est connecté (`connected`), sinon une phrase dit que seuls les deux premiers ont été
  cherchés. Les résultats Sketchfab sont ceux que prend l'import Réaliste (`fitsRules`, `realistic-models.js`, partagé avec lui) : CC0 ou CC BY, pas animé, de 300 à 30 000 faces, 8 Mo au plus, ni lot, ni scène, ni dessin animé, et un nom qui dit la requête.
- `use_model({ scene_id, id })` : `id` doit être un id que `search_models` a offert dans cette connexion (le résultat, avec son auteur et sa licence, est gardé pour l'attribution) ; les règles sont revérifiées ; le compte doit être encore connecté. Répond le fichier à donner à `add_object` / `edit_objects`.

**Les plafonds.** Pour une Scène, 6 textures et 14 modèles (`STORE_CAPS` ; celui des modèles est le `MAX_DOWNLOADS` de l'import Réaliste), comptés d'après les téléchargements que le journal tient pour la Scène
(`downloadsOf`) : une texture ou un modèle déjà dans la bibliothèque de l'utilisateur n'en coûte aucun, et le compte repart après « Valider ». Un appel au-delà est refusé AVANT le téléchargement, avec la liste de ce que la Scène tient.

**Ce qui est déclaré, ce qui est crédité.** Chaque téléchargement fait pour un appel est déclaré aussitôt (`deps.noteDownload`) : le changement du journal qui le pose le tient (`uses`), et un téléchargement posé nulle part reste sur la liste. Un téléchargement que l'utilisateur
avait déjà n'est JAMAIS déclaré : il ne peut donc jamais être supprimé. La ligne de crédit de la Scène (`« Nom » par Auteur, licence, Source`, la ligne qu'écrit l'import Réaliste) est ajoutée aux `creditsDuLieu` du Panneau par `deps.change`, une fois : le Panneau n'est pas journalisé, ce n'est donc ni un changement à
revoir ni une étape d'annulation.

**À « Valider »** (`aiDownloads`, `mcp-stores-link.js` ; `AI_DOWNLOADS` dans `mcp-link.js`). Un téléchargement est supprimé quand aucun état d'objet laissé après la remise ne le cite (`holds` : toute valeur `tex:…` ou `….glb`, où qu'elle soit dans l'objet : une façade, un Tracé, un modèle)
ET que rien hors de la revue ne le cite (`citedElsewhere` : chaque objet de chaque Scène et Volume sauf les objets du journal de cette Scène, en UNE passe par plan, non une par téléchargement). Une texture posée par un seul changement refusé est donc supprimée ; posée par deux changements dont un gardé, elle reste ; une texture utilisée par une autre Scène,
un Volume ou un objet que personne n'a journalisé reste. La suppression fait ce que fait le « Supprimer » de l'utilisateur : une texture par `texturesSupprimer` et le registre relu (elle quitte le menu du Sol) ; un modèle par `deleteModelFile`,
le cache des modèles, sa correspondance de squelette et sa vignette oubliés ; et sa ligne de crédit quitte la Scène, dans la langue où elle a été écrite. Le compte de la revue (`aiReview.counts().downloads`) est ce plan.

**Limites.** Les autres Projets ne peuvent pas être vérifiés (comme le dit la suppression de l'utilisateur) ; un téléchargement supprimé ne revient pas par Ctrl+Z (les objets alors remis pointent vers ce qui n'est plus là) ; dans le mode des réponses enregistrées de l'application (`STORYBOARD_SIMULER_STORE`)
les recherches répondent d'après des enregistrements et un téléchargement répond « simulation », rien n'est téléchargé.

**Tester.** `tests/ai-store-rules.test.mjs` (les décisions : les plafonds au seuil et en dessous, les usages, les modèles offerts, le crédit, ce qui est cité), `tests/mcp-store-tools.test.mjs` (les outils sur une vraie Scène avec un remplaçant des stores qui sert les réponses enregistrées
normalisées par le code même des stores, et l'enveloppe réelle du journal autour de `set_ground` et `add_object` : ce que « Valider » supprime et ne supprime jamais), `tests/app/ai-stores.test.mjs` (l'application réelle aux stores simulés : les recherches par l'IPC réel, une
texture possédée posée puis refusée, et la suppression sur les bibliothèques mêmes de l'application).

## Le guide de correction

`correction_guide({ topic? })` (`src/mcp-guide.js`, PUR) répond les consignes qu'une IA suit pour rapprocher une Scène importée du lieu réel : comment se passe une séance, l'ordre des corrections, quand et comment regarder, comment compter, matières et couleurs, arbres et objets, ce qu'il ne faut pas toucher, quand s'arrêter, ce que l'utilisateur va revoir. Le guide entier fait environ 10 000 caractères ; `topic` (`principles`, `order`, `looking`, `counting`, `finishes`, `objects`, `leave`, `stop`, `review`) en donne une partie. Les `INSTRUCTIONS` du serveur disent seulement de le lire avant de corriger une Scène, pour que ce qui part à chaque connexion reste court. Le texte est écrit pour les outils que l'application a : il reçoit leurs noms à chaque appel, et ne cite un outil qui peut manquer (ceux qui créent) que s'il est là. Son texte, pourquoi chaque consigne y est et ses tests : [correction-guide.md](correction-guide.md).

## Étendre

Ajouter un outil dans `makeTools` (`src/mcp-tools.js`) : un nom en snake_case, une description qui dit ce
qu'il rend et quand s'en servir, un `inputSchema` fermé (`additionalProperties: false`), et un `run` qui
lève `ToolError` pour ce que l'IA doit corriger. Ce qui a besoin de la fenêtre passe par `deps`, fourni
par `mcp-link.js`. Le citer dans le guide de correction (`src/mcp-guide.js`) : `tests/mcp-guide.test.mjs` échoue pour un outil que le guide ne mentionne jamais. Le tester dans `tests/mcp.test.mjs` avec des `deps` de remplacement ; les outils de lecture sont dans `src/mcp-read-tools.js` et leurs décisions dans `src/building-reading.js`. Un outil qui écrit passe par `deps.change` (plus haut), jamais à côté.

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
- L'inclinaison d'une photo de rue est celle de la caméra (`pers:pitch`, `pers:roll`, lus par le `streetPhotos` du processus principal) ; une photo qui n'en a pas est prise de niveau. La lecture des couleurs de l'import (`samplePoints`) prend toutes les photos de niveau.
- Les ids de façade d'un bâtiment sont les rangs de ses murs EXTÉRIEURS du rez-de-chaussée : changer les murs du rez-de-chaussée les renumérote. Un numéro de travée se lit avant l'appel, pas après les fenêtres qu'il pose.
- Un id libéré par une ouverture retirée est redonné à la suivante posée (la numérotation de l'éditeur) : un test ou une revue qui suit une ouverture par son id doit regarder son mur.
- La Case n'est pas dans le journal : un changement des crédits ou de la caméra de la Scène reste quand le
  changement qui l'a fait est refusé.
