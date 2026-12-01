// Déclarations ambiantes — lues UNIQUEMENT par la vérification de types (jsconfig.json).
// Ce fichier n'est jamais chargé à l'exécution et ne fait partie d'aucun bundle : il n'y en a pas.
//
// ─────────────────────────────────────────────────────────────────────────────
// POURQUOI CE FICHIER EXISTE
//
// La première mesure a donné 1070 diagnostics, dont 652 d'un seul code — TS2304, « Cannot find
// name ». Ce n'étaient pas 652 défauts : c'était UN fait de configuration, répété 652 fois.
// `THREE` est chargé par une balise <script> dans index.html, pas importé. Le vérificateur ne
// pouvait pas le savoir.
//
// C'est exactement le motif redouté en installant l'outil : du bruit de configuration qui noie le
// signal et finit par faire éteindre l'outil. On le retire ici, en une déclaration, plutôt qu'en
// touchant 458 lignes de code qui n'ont rien de faux.
// ─────────────────────────────────────────────────────────────────────────────

// three r128 ne publie PAS ses types (aucun champ `types` dans son package.json, aucun .d.ts dans
// le paquet). `any` est donc la seule description honnête disponible sans ajouter @types/three.
//
// CE QU'ON PERD, assumé : aucune vérification à l'intérieur du monde THREE — un `mesh.positionn`
// mal orthographié passera. CE QU'ON GARDE : tout le reste, c'est-à-dire les frontières entre nos
// propres modules, qui sont le sujet.
//
// À REVOIR si l'on passe à une version de three qui embarque ses types : la déclaration ci-dessous
// devient alors `const THREE: typeof import('three')` et le vérificateur couvre aussi le 3D.
declare const THREE: any;

/**
 * Pont Electron exposé par preload.js (contextIsolation). C'est LA frontière du renderer avec le
 * disque : tout ce qui sort de l'application passe par là.
 *
 * La typer sert deux choses. D'abord, un appel avec le mauvais nombre d'arguments devient visible —
 * c'est le genre de faute qu'aucun test du renderer n'attrape, puisqu'ils simulent ce pont. Ensuite,
 * la forme des RÉPONSES est documentée à l'endroit où on la lit : `{ ok, error }` pour une écriture,
 * `{ canceled, filePath, data }` pour une boîte de dialogue. Le défaut « un échec annoncé comme un
 * succès », corrigé aujourd'hui, vivait précisément dans la lecture de ce `ok`.
 */
/** The Sketchfab session as the interface sees it: never the token. */
interface SketchfabStatus { connected: boolean; user: { name: string; url: string | null } | null; expired?: boolean }

interface StoryboarderAPI {
  // Recopié de preload.js, qui est la source de vérité. tests/electron-bridge.test.mjs vérifie que
  // les deux listes ne divergent pas — sans quoi une méthode ajoutée au pont resterait invisible
  // ici, et une méthode retirée continuerait d'être « déclarée » alors qu'elle n'existe plus.
  //
  // AUCUNE signature d'index. La première version en portait une (`[autre: string]: unknown`), et
  // elle rendait `unknown` TOUTE méthode non listée — donc non appelable. Neuf diagnostics
  // « This expression is not callable » en sont sortis, tous faux, tous produits par cette
  // déclaration et non par le code. Une signature d'index sur une interface de frontière ne
  // documente rien : elle autorise tout et ne vérifie rien.
  saveProjectAs(json: string, suggestedName: string):
    Promise<{ canceled: boolean; filePath?: string }>;
  writeProjectFile(filePath: string, json: string): Promise<{ ok: boolean; error?: string }>;
  openProjectDialog(): Promise<{ canceled: boolean; filePath?: string; data?: string }>;
  renameProjectFile(filePath: string, newName: string):
    Promise<{ ok: boolean; error?: string; filePath?: string }>;
  deleteProjectFile(filePath: string): Promise<{ ok: boolean; error?: string }>;
  getLastProject(): Promise<{ filePath?: string; data?: string } | null>;
  getSettings(): Promise<Record<string, unknown>>;
  setSetting(key: string, value: unknown): Promise<unknown>;
  getProjectsDir(): Promise<string>;
  chooseProjectsDir(): Promise<{ canceled: boolean; dir?: string }>;
  onRequestQuitConfirmation(callback: () => void): void;
  confirmQuit(): void;
  // Mises à jour (#442) : l'état décidé au démarrage par le processus principal (cf. main.js,
  // etatPourAffichage), l'installation, et sa progression en octets.
  majEtat(): Promise<{
    etat: 'libre' | 'obligatoire' | 'horsLigne'; raison: string | null; jours: number | null;
    enLigne: boolean; versionMinimale: string | null; installee: string; disponible: boolean;
    version: string | null; taille: string; notes: { version: string; obligatoire: boolean; notes: string }[];
    lang: 'fr' | 'en'; theme: string | null; contraste: boolean; simulation: string | null;
  }>;
  majInstaller(): Promise<{ ok: boolean; erreur?: string }>;
  onMajProgression(callback: (recus: number, total: number) => void): void;
  // Store de ressources (#444) : les filtres d'une source, et une page de résultats au format commun
  // (store-sources.js) ou une erreur.
  storeInfos(sourceId: string): Promise<{
    source?: { id: string; nom: string; site: string; credit: { fr: string; en: string }; connexion: { recherche: boolean; telechargement: boolean } };
    categories?: { slug: string; fr: string; en: string }[];
    licences?: { code: string; libelle: string; commercial: boolean }[];
    tris?: string[];
    simulation: boolean;
  }>;
  // #446b : le store de textures (une fenêtre à part).
  texturesInfos(): Promise<{ sources: string[]; matieres: { slug: string; fr: string; en: string; usages: string[] }[]; usages: { slug: string; fr: string; en: string; cible: string }[]; simulation: boolean }>;
  texturesChercher(sourceId: string, params: object): Promise<{ resultats?: object[]; suivant?: string | null; erreur?: string }>;
  texturesOptions(sourceId: string, id: string): Promise<{ options?: { resolution: string; octets: number }[]; erreur?: string }>;
  texturesTelecharger(sourceId: string, id: string, resolution?: string): Promise<{ entree?: object; erreur?: string }>;
  texturesMes(): Promise<object[]>;
  texturesTags(): Promise<{ id: string; nom: string }[]>;
  texturesOperationTags(op: string, args: object): Promise<{ id?: string | null; erreur?: string; tags: { id: string; nom: string }[] }>;
  texturesSupprimer(cle: string): Promise<{ ok: boolean }>;
  texturesImage(cle: string, quoi?: string): Promise<{ ok: boolean; data?: Uint8Array; type?: string }>;
  texturesImporter(): Promise<{ annule?: boolean; entree?: object; ignores?: string[]; refus?: string; trouves?: string[]; doublons?: string[] }>;
  texturesMatieres(cle: string, matieres: string[]): Promise<{ ok: boolean }>;
  texturesRenommer(cle: string, nom: string): Promise<{ ok?: boolean, erreur?: string }>;
  texturesIntegrees(): Promise<{ noms: Record<string, string>, poids: Record<string, number> }>;
  texturesCartes(sourceId: string, id: string): Promise<{ cartes?: Record<string, { data: Uint8Array; type: string }>; erreur?: string }>;
  surProgressionTexture(rappel: (sourceId: string, id: string, recus: number | null, total: number | null) => void): () => void;
  storeVignette(url: string): Promise<{ data?: Uint8Array; erreur?: string }>;
  realPlaceSearch(query: string, lang?: string): Promise<{ places?: { name: string; lat: number; lon: number; country: string | null }[]; error?: string }>;
  realPlaceSuggest(query: string, lang?: string, source?: 'ign' | 'photon'): Promise<{ places?: { name: string; lat: number; lon: number; country: string | null }[]; error?: string }>;
  realPlaceCountry(lat: number, lon: number): Promise<{ country?: string | null; error?: string }>;
  realPlaceOsm(bbox: { south: number; west: number; north: number; east: number }): Promise<{ json?: any; server?: string; error?: string }>;
  onRealPlaceOsmProgress(callback: (p: { server: number; servers: number; bytes: number }) => void): void;
  realPlaceAbort(): Promise<boolean>;
  realPlaceStreetPhotos(bbox: { south: number; west: number; north: number; east: number }): Promise<{ photos?: { id: string; lon: number; lat: number; yaw: number; fov: number; url: string; license: string; instance: string; date: string }[]; error?: string }>;
  realPlaceStreetPhoto(url: string): Promise<{ data?: Uint8Array; error?: string }>;
  realPlaceAerialPhoto(bbox: { south: number; west: number; north: number; east: number }, width: number, height: number): Promise<{ data?: Uint8Array; error?: string }>;
  realPlaceFlora(lat: number, lon: number, km?: number): Promise<{ json?: any; error?: string }>;
  realPlaceHeightGrid(bbox: { south: number; west: number; north: number; east: number }, width: number, height: number): Promise<{ data?: Uint8Array; error?: string }>;
  realPlaceLidarClasses(bbox: { south: number; west: number; north: number; east: number }, width: number, height: number): Promise<{ data?: Uint8Array; error?: string }>;
  realPlaceTerrainGrid(bbox: { south: number; west: number; north: number; east: number }, width: number, height: number): Promise<{ data?: Uint8Array; error?: string }>;
  realPlaceBdTopo(bbox: { south: number; west: number; north: number; east: number }): Promise<{ json?: any; error?: string }>;
  realPlaceBdnb(box: { xmin: number; ymin: number; xmax: number; ymax: number }): Promise<{ rows?: any[]; pages?: number; complete?: boolean; error?: string }>;
  realPlaceExtras(bbox: { south: number; west: number; north: number; east: number }): Promise<{ hedges?: any; sports?: any; cemeteries?: any; waters?: any; error?: string }>;
  realPlaceSoils(bbox: { south: number; west: number; north: number; east: number }): Promise<{ json?: any; error?: string }>;
  realPlaceLandmarks(bbox: { south: number; west: number; north: number; east: number }): Promise<{ json?: any; error?: string }>;
  realPlaceVegetation(bbox: { south: number; west: number; north: number; east: number }): Promise<{ forests?: any; zones?: any; error?: string }>;
  realPlaceAltitudes(requests: any[], perSecond?: number): Promise<{ answers?: any[]; error?: string }>;
  realPlaceTile(z: number, x: number, y: number): Promise<{ data?: Uint8Array; error?: string }>;
  mcpStatus(): Promise<any>;
  mcpSetEnabled(on: boolean): Promise<any>;
  onMcpRequest(callback: (n: number, message: any) => void): void;
  mcpRespond(n: number, response: any): Promise<boolean>;
  mcpTools(tools: any[]): Promise<boolean>;
  mcpInstallClaude(): Promise<{ ok: boolean; file: string; state: any }>;
  mcpInstallGemini(): Promise<{ ok: boolean; reason?: string; config?: string; file?: string; state: any }>;
  mcpInstallAntigravity(): Promise<{ ok: boolean; reason?: string; config?: string; file?: string; state: any }>;
  mcpInstallLmStudio(): Promise<{ ok: boolean; state: any }>;
  mcpOpenDownload(kind: 'claude' | 'antigravity' | 'gemini' | 'lmstudio'): Promise<boolean>;
  mcpCapture(rect: { x: number; y: number; width: number; height: number }): Promise<{ data: string; mimeType: string } | null>;
  storeChercher(sourceId: string, params: object): Promise<{ resultats?: object[]; suivant?: string | null; ecartes?: number; erreur?: string }>;
  bibliothequeLire(): Promise<{ version: number; categories: Record<string, string>; tags: { id: string; nom: string }[]; tagsParModele: Record<string, string[]> }>;
  bibliothequeOperation(op: string, args: object): Promise<{ bibliotheque?: object; id?: string | null; erreur?: string }>;
  modelesInfos(): Promise<{ nom: string; taille: number | null; modifie: number | null }[]>;
  vignettesEtat(): Promise<{ aFaire: { nom: string; signature: string }[]; aMesurer: { nom: string; signature: string }[]; pretes: string[]; metas: Record<string, { dimensions: number[] | null; noms: string[] }> }>;
  vignettesLire(nom: string): Promise<{ ok: boolean; data?: Uint8Array; type?: string }>;
  vignettesEcrire(nom: string, data: Uint8Array, meta?: object): Promise<{ ok: boolean }>;
  vignettesMesures(nom: string, meta: object): Promise<{ ok: boolean }>;
  storeTelecharges(): Promise<{ source: string; id: string; fichier: string; resolution: string | null }[]>;
  storePoids(sourceId: string, id: string): Promise<{ options?: { resolution: string; octets: number }[]; erreur?: string }>;
  storeTelecharger(sourceId: string, id: string, resolution?: string): Promise<{ data?: Uint8Array; nom?: string; resolution?: string; erreur?: string }>;
  storeAttribuer(resultat: object, fichier: string, resolution?: string): Promise<{ ok: boolean; raison?: string }>;
  onStoreProgression(callback: (recus: number, total: number) => void): void;
  storeApercu(sourceId: string, id: string): Promise<{ data?: Uint8Array; nom?: string; resolution?: string; erreur?: string }>;
  sketchfabStatus(): Promise<SketchfabStatus>;
  sketchfabLogin(lang?: string): Promise<SketchfabStatus & { error?: string; status?: number }>;
  sketchfabCancelLogin(): Promise<SketchfabStatus>;
  sketchfabLogout(): Promise<SketchfabStatus>;
  onStoreApercuProgression(callback: (sourceId: string, id: string, recus: number, total: number) => void): void;
  // Modèles 3D importés. `data` voyage en Uint8Array par le clonage structuré de l'IPC : décrire
  // ici la forme des réponses évite d'aller relire main.js pour savoir si un échec se lit sur `ok`
  // ou sur `error` — la même confusion qui avait produit « un échec annoncé comme un succès ».
  pickModelFile():
    Promise<{ canceled: true } | { canceled: false; name?: string; data?: Uint8Array; error?: string }>;
  writeModelFile(name: string, data: Uint8Array):
    Promise<{ ok: boolean; name?: string; error?: string }>;
  readModelFile(name: string): Promise<{ ok: boolean; data?: Uint8Array; error?: string }>;
  listModelFiles(): Promise<string[]>;
  deleteModelFile(name: string): Promise<{ ok: boolean; error?: string }>;
  // `ok: false` couvre aussi le refus d'écraser un homonyme : le renommage ne remplace jamais
  // un fichier existant, il échoue et le dit.
  renameModelFile(ancien: string, nouveau: string):
    Promise<{ ok: boolean; name?: string; error?: string }>;
  // Images de Case. Mêmes formes de réponse que pour les modèles, et pour la même raison : ce sont
  // les mêmes canaux, à l'extension acceptée près.
  pickImageFile():
    Promise<{ canceled: true } | { canceled: false; name?: string; data?: Uint8Array; error?: string }>;
  writeImageFile(name: string, data: Uint8Array):
    Promise<{ ok: boolean; name?: string; error?: string }>;
  readImageFile(name: string): Promise<{ ok: boolean; data?: Uint8Array; error?: string }>;
  listImageFiles(): Promise<string[]>;
  // ⚠️ EFFACE LE FICHIER, ce que la section Image d'une Case ne fait JAMAIS : elle détache
  // (cf. docs/en/panel-images.md). Deux Cases peuvent porter la même image.
  deleteImageFile(name: string): Promise<{ ok: boolean; error?: string }>;
  renameImageFile(ancien: string, nouveau: string):
    Promise<{ ok: boolean; name?: string; error?: string }>;
  // Bâtiments (#454a) : <dossier de Projets>/Batiments, des `.batiment.json` (du TEXTE, pas des
  // octets). src/batiment-store.js décide du nom ; le pont refuse tout autre nom de fichier.
  listBatimentFiles(): Promise<string[]>;
  readBatimentFile(name: string): Promise<{ ok: boolean; texte?: string; error?: string }>;
  writeBatimentFile(name: string, texte: string): Promise<{ ok: boolean; name?: string; error?: string }>;
  deleteBatimentFile(name: string): Promise<{ ok: boolean; error?: string }>;
  renameBatimentFile(ancien: string, nouveau: string):
    Promise<{ ok: boolean; name?: string; error?: string }>;
  // Polices de l'utilisateur (#423) : <dossier de Projets>/Polices et son index. L'import se fait en
  // deux temps (pickFonts puis commitFonts, sous un jeton) ; `integrees` : les noms des polices
  // intégrées, qu'une police importée ne peut pas prendre.
  listFonts(): Promise<{ familles: any[]; renommages: Record<string, string> }>;
  readFontFile(fichier: string): Promise<{ ok: boolean; data?: Uint8Array; error?: string }>;
  pickFonts(integrees: string[]): Promise<{ canceled: boolean; jeton?: string; familles?: any[]; illisibles?: string[] }>;
  commitFonts(jeton: string, choix: Record<string, string>, integrees: string[]): Promise<{ ok: boolean; error?: string }>;
  renameFont(ancien: string, nouveau: string, integrees: string[]): Promise<{ ok: boolean; error?: string }>;
  deleteFont(nom: string): Promise<{ ok: boolean; error?: string }>;
  fontStoreInfos(): Promise<{ categories: string[]; simulation: boolean }>;
  fontStoreChercher(params: any): Promise<{ resultats?: any[]; suivant?: number | null; total?: number; simulation?: boolean; erreur?: string }>;
  fontStoreApercu(id: string, graisse?: number | null, italique?: boolean): Promise<{ data?: Uint8Array; erreur?: string }>;
  fontStoreAjouter(id: string, integrees: string[]): Promise<{ jeton?: string; familles?: any[]; erreur?: string }>;
  fontUsageOperation(op: string, args: any, depart: any): Promise<{ usages?: any[]; usagesDesPolices?: Record<string, string[]>; id?: string; erreur?: string }>;
  // Correspondances de squelette : un seul fichier partagé par tous les Projets, à côté du dossier
  // Modeles. `ok: false` couvre l'absence au premier usage comme le fichier illisible — les deux
  // se traitent pareil côté renderer, on repart d'une correspondance vide.
  readSkeletonMaps(): Promise<{ ok: boolean; data?: unknown; error?: string }>;
  writeSkeletonMaps(contenu: unknown): Promise<{ ok: boolean; error?: string }>;
}

interface Window {
  storyboarderAPI?: StoryboarderAPI;
  // Exposée volontairement : index.html porte des `onclick="toggleModalSection(this)"` en ligne, qui
  // ne peuvent atteindre qu'une globale. events.js l'y installe explicitement, avec un commentaire.
  // Ce n'est pas une fuite, c'est une liaison HTML → JS assumée.
  toggleModalSection?: (headerEl: HTMLElement) => void;
  // Poignée de diagnostic posée à la main depuis la console, quand il y en a une. Déclarée
  // optionnelle : rien dans l'application ne doit en dépendre.
  perf?: Record<string, (...args: unknown[]) => unknown>;
  // API File System Access — le chemin navigateur, alternatif au pont Electron. Le typage minimal
  // ci-dessous décrit CE QU'ON EN UTILISE, pas l'API complète : sans lui, le vérificateur rendait
  // `unknown` et signalait `getFile` et `requestPermission` comme inexistants. C'étaient deux faux
  // positifs venant de ma propre déclaration — pas du code.
  showOpenFilePicker?: (options?: unknown) => Promise<FileSystemFileHandleMinimal[]>;
  showSaveFilePicker?: (options?: unknown) => Promise<FileSystemFileHandleMinimal>;
}

/** Ce que l'application utilise réellement d'un handle File System Access. */
interface FileSystemFileHandleMinimal {
  name: string;
  getFile(): Promise<{ text(): Promise<string> }>;
  createWritable(): Promise<{ write(contenu: string): Promise<void>; close(): Promise<void> }>;
  requestPermission?(options?: { mode?: string }): Promise<string>;
}
