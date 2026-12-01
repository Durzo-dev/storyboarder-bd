/**
 * Les textures livrées dans « Mes textures » (src/textures-integrees.js), et le mode « choisir ».
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GROUND_TYPE_DEFS, TRACÉ_TEXTURES } from '../src/constants.js';
import * as I from '../src/textures-integrees.js';

const licences = readFileSync(new URL('../assets/textures/LICENSES.md', import.meta.url), 'utf8');

describe('les textures livrées, dans « Mes textures » (demandé)', () => {
  test('toutes y sont : chaque matière du Sol (Neutre et Eau comprises) et chaque texture de Tracé', () => {
    const t = I.texturesIntegrees();
    for (const d of GROUND_TYPE_DEFS.filter(x => !x.importee)) assert.ok(t.some(x => x.choix.sol === d.id), d.id);
    for (const type of Object.keys(TRACÉ_TEXTURES)) assert.ok(t.some(x => x.choix.trace === type), type);
    assert.equal(new Set(t.map(x => x.cle)).size, t.length, 'clés uniques');
  });

  test('RÉGRESSION : leur provenance est celle de LICENSES.md, ligne pour ligne', () => {
    for (const [grain, [ressource, banque, page]] of Object.entries(I.PROVENANCE)) {
      const ligne = licences.split('\n').find(l => l.startsWith(`| \`${grain}.png\``));
      assert.ok(ligne, `${grain} absent de LICENSES.md`);
      assert.ok(ligne.includes(`| ${ressource} | ${banque} |`) && ligne.includes(page), `${grain} : la provenance diffère`);
    }
    for (const t of I.texturesIntegrees()) if (t.grain) assert.ok(I.PROVENANCE[t.grain], `${t.grain} sans provenance`);
  });

  test('choisir une texture livrée : l\'identifiant de la matière pour le Sol, l\'originale (null) pour un Tracé', () => {
    const t = I.texturesIntegrees();
    assert.equal(I.valeurChoisie(t.find(x => x.choix.sol === 'gravier'), 'sol'), 'gravier');
    assert.equal(I.valeurChoisie(t.find(x => x.choix.trace === 'chemin'), 'chemin'), null);
    assert.equal(I.valeurChoisie(t.find(x => x.choix.trace === 'chemin'), 'sol'), undefined);   // pas cet usage
    assert.equal(I.valeurChoisie({ dossier: 'polyhaven-x', usages: ['sol'] }, 'sol'), 'tex:polyhaven-x');
  });

  test('le carré montre la texture posée : livrée, de l\'utilisateur, ou l\'originale d\'un Tracé', () => {
    const mes = [{ dossier: 'polyhaven-x', nom: 'X', usages: ['sol', 'chemin'] }];
    assert.equal(I.textureDeLaValeur('sable', 'sol').choix.sol, 'sable');
    assert.equal(I.textureDeLaValeur(undefined, 'sol').choix.sol, 'herbe');           // le Sol par défaut
    assert.equal(I.textureDeLaValeur('tex:polyhaven-x', 'sol', mes).nom, 'X');
    assert.equal(I.textureDeLaValeur(null, 'chemin').choix.trace, 'chemin');
    assert.equal(I.textureDeLaValeur('tex:absente', 'chemin', mes).choix.trace, 'chemin');
  });

  test('câblage : le carré dans la section Sol et dans la fenêtre d\'un Tracé, le store en mode « choisir »', () => {
    const lire = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    assert.match(lire('sidebar.js'), /carreDeTexture\(\{\s*valeur: sel\.groundType \|\| 'herbe', usage: 'sol'/);
    assert.match(lire('modals.js'), /carreDeTexture\(\{\s*valeur: S\.tracéModalTexture, usage: USAGE_DU_TRACE\[type\]/);
    const ui = lire('textures-store-ui.js');
    assert.match(ui, /c\.onclick = \(\) => \(choix \? choisirCarte\(r, local\) : ouvrirFiche\(r, local\)\)/);
    assert.match(ui, /\$\('texturesUsage'\)\.disabled = true/);            // l'usage est verrouillé
    assert.match(ui, /await chargerTexturesUtilisateur\(api\(\), null\)/);   // inscrite AVANT d'être appliquée
  });

  test('RÉGRESSION : un identifiant de Sol inconnu se range sous la matière de repli (sinon figée pour la session)', () => {
    assert.match(readFileSync(new URL('../src/rig3d.js', import.meta.url), 'utf8'), /if \(!trouve\) type = def\.id;/);
  });
});

describe('renommer une texture, la supprimer (clic droit, demandé)', async () => {
  const { createRequire } = await import('node:module');
  const B = createRequire(import.meta.url)('../electron/bibliotheque/bibliotheque-textures.js');
  const biblio = { version: 1, textures: [{ cle: 'polyhaven:x', nom: 'X', dossier: 'polyhaven-x', matieres: [], usages: [] }], tags: [{ id: 't1', nom: 'Jardin' }] };

  test('une texture de « Mes textures » change de nom ; vide : refusé', () => {
    assert.equal(B.renommer(biblio, 'polyhaven:x', '  Mon  sol ').biblio.textures[0].nom, 'Mon sol');
    assert.equal(B.renommer(biblio, 'polyhaven:x', '  ').erreur, 'vide');
    assert.equal(B.renommer(biblio, 'polyhaven:y', 'Z').erreur, 'inconnue');
  });

  test('une texture LIVRÉE garde son nom donné à part ; un nom vide lui rend le sien', () => {
    const b = B.renommer(biblio, 'integree:sol:herbe', 'Pelouse').biblio;
    assert.deepEqual(b.nomsIntegrees, { 'integree:sol:herbe': 'Pelouse' });
    assert.deepEqual(B.renommer(b, 'integree:sol:herbe', '').biblio.nomsIntegrees, {});
  });

  test('RÉGRESSION : une opération sur les tags ou les matières ne perd pas ces noms', () => {
    const b = B.renommer(biblio, 'integree:sol:herbe', 'Pelouse').biblio;
    assert.deepEqual(B.creerTag(b, 'Ville').biblio.nomsIntegrees, { 'integree:sol:herbe': 'Pelouse' });
    assert.deepEqual(B.supprimerTag(b, 't1').nomsIntegrees, { 'integree:sol:herbe': 'Pelouse' });
    assert.deepEqual(B.avecMatieres(b, 'polyhaven:x', ['terre'], () => ['sol']).nomsIntegrees, { 'integree:sol:herbe': 'Pelouse' });
  });

  test('câblage : menu au clic droit d\'une carte locale, « Supprimer » masqué pour une livrée, poids des grains', () => {
    const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.match(lire('src/textures-store-ui.js'), /if \(local\) c\.addEventListener\('contextmenu'/);
    assert.match(lire('src/events.js'), /document\.getElementById\('ctxDeleteTexture'\)\.style\.display = t\.integree \? 'none' : '';/);
    // RÉGRESSION : l'attribut hidden ne masque pas un bouton de menu contextuel (display:block l'écrase).
    assert.match(lire('src/style.css'), /\.context-menu button\{[^}]*display:block/);
    assert.match(lire('electron/main.js'), /'textures:integrees'[\s\S]{0,200}path\.join\(RACINE, 'assets', 'textures'\)/);
    assert.match(lire('src/textures-store-ui.js'), /poids: t\.grain \? infosIntegrees\.poids\[t\.grain\]/);
  });

  test('la fiche d\'une livrée : l\'aperçu 3D tire ses cartes du grain, l\'image se répète', () => {
    const ui = readFileSync(new URL('../src/textures-store-ui.js', import.meta.url), 'utf8');
    assert.match(ui, /r\.integree \? await cartesIntegrees\(r\)/);
    assert.match(ui, /const image = \(\) => \(urlImage \? \[tuileDeFiche\(urlImage\)\] : \[\]\);/);
    assert.match(readFileSync(new URL('../src/style.css', import.meta.url), 'utf8'), /\.texture-fiche-tuile\{[^}]*background-repeat:repeat/);
  });
});

describe('la couleur du Sol d\'une Case (demandé, comme un Tracé)', async () => {
  const { teinteDuSol3D, GROUND_TYPE_DEFS: D } = await import('../src/constants.js');
  const herbe = D.find(d => d.id === 'herbe'), eau = D.find(d => d.id === 'eau');
  test('absente, illisible ou égale à la naturelle : pas de teinte ; une autre : elle', () => {
    assert.equal(teinteDuSol3D(herbe, undefined), null);
    assert.equal(teinteDuSol3D(herbe, 'vert'), null);
    assert.equal(teinteDuSol3D(herbe, herbe.swatch.toUpperCase()), null);
    assert.equal(teinteDuSol3D(herbe, '#A0B0C0'), '#a0b0c0');
    assert.equal(teinteDuSol3D(eau, '#A0B0C0'), null);   // l'Eau a son propre rendu
  });
  test('câblage : la couleur SOUS la texture, dans le Sol et dans un Tracé ; le rendu et la signature la lisent', () => {
    const lire = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    const html = lire('index.html');
    assert.ok(html.indexOf('id="sideGroundGrid"') < html.indexOf('id="sideGroundColor"'));
    assert.ok(html.indexOf('id="tracéTextureGrid"') < html.indexOf('id="tracéColorInput"'));
    assert.match(lire('rig3d.js'), /buildGroundTexture\(type, teinteDuSol3D\(def, panel\.groundColor\)\)/);
    assert.match(lire('scene3d.js'), /groundColor: panel\.groundColor \|\| null,/);
    assert.match(lire('sidebar.js'), /delete sel\.groundColor;/);   // une autre texture repart du naturel
  });
});

describe('la couleur EN DIRECT, et « Origine » (demandé)', () => {
  const lire = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  test('Sol : appliquée au glissé (une image au plus), une seule étape d\'annulation par geste, un bouton pour revenir', () => {
    const sb = lire('sidebar.js');
    assert.match(sb, /saisie\.oninput = \(\) => \{\s*if \(!gesteEnCours\) \{ _snapshot\(\); gesteEnCours = true; \}/);
    assert.match(sb, /requestAnimationFrame\(\(\) => poser\(saisie\.value\)\)/);
    assert.match(sb, /carreSol\.teinter\(t\)/);
    // RÉGRESSION : le menu est refait à chaque dessin ; le carré est GARDÉ (même Case, même texture),
    // sinon il repartait d'une image vide et devenait sombre pendant le glissé.
    assert.match(sb, /ancien\._case === sel && ancien\._texture === \(sel\.groundType \|\| 'herbe'\)/);
    assert.match(lire('textures-store-ui.js'), /b\.teinter = \(t\) => \{ if \(\(t \|\| null\) === voulue\) return;/);
    assert.match(sb, /saisie\.couleurOrigine = \(\) => defSol\.swatch;/);   // « Origine » dans le sélecteur
  });
  test('Tracé : aperçu en direct, rendu à l\'ancienne couleur si on ferme sans enregistrer, annulation propre', () => {
    const ev = lire('events.js');
    assert.match(ev, /saisie\.addEventListener\('input', \(\) => \{ cancelAnimationFrame\(image\); image = requestAnimationFrame\(apercu\); \}\)/);
    assert.match(ev, /new MutationObserver\(\(\) => \{\s*const o = S\.tracéModalOrigine;/);
    // L'annulation photographie la couleur d'AVANT l'aperçu.
    // (rendreTrace : la couleur, et depuis, la largeur et la hauteur aussi.)
    assert.match(ev, /if \(_o\) rendreTrace\(_o\);\s*snapshot\(\);/);
    assert.match(lire('modals.js'), /document\.getElementById\('tracéColorInput'\)\.couleurOrigine = \(\) => _def\.color \|\| null;/);
    // Le bouton sous la couleur a été retiré (demandé) : la remise se fait dans le sélecteur.
    assert.doesNotMatch(lire('index.html'), /tracéColorReset|sideGroundColorReset/);
  });
  test('RÉGRESSION : les nuances traversées sont plafonnées (Sol et Tracés), pas une tuile de 4 Mo par pas', () => {
    assert.match(lire('rig3d.js'), /const TEINTES_DU_SOL_MAX = 6;/);
    assert.match(lire('trace-textures-3d.js'), /const TEXTURES_DE_TRACE_MAX = 24;/);
  });
});

describe('la Zone de terrain, comme le Sol d\'une Case (demandé)', () => {
  const lire = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  test('le carré de texture remplace la grille, la couleur est dessous', () => {
    const html = lire('index.html');
    assert.ok(!html.includes('id="terrainTypeGrid"'), 'la grille a disparu');
    assert.ok(html.indexOf('id="terrainTextureZone"') < html.indexOf('id="terrainColorInput"'));
    assert.match(lire('modals.js'), /carreDeTexture\(\{\s*valeur: type, usage: 'sol'/);
    assert.match(lire('modals.js'), /saisie\.couleurOrigine = \(\) => def\.swatch;/);
  });
  test('le rendu, le plan et les signatures lisent terrainColor ; l\'aperçu est rendu si l\'on ferme sans enregistrer', () => {
    assert.match(lire('scene3d.js'), /buildGroundTexture\(tType, teinteDuSol3D\(tDef, o\.terrainColor\)\)/);
    assert.equal((lire('scene3d.js').match(/tc: o\.terrainColor \|\| null/g) || []).length, 2);
    assert.match(lire('draw.js'), /teinteDuSol3D\(_tDef, o\.terrainColor\)/);
    const ev = lire('events.js');
    assert.match(ev, /const o = S\.terrainModalOrigine;\s*if \(!o \|\| !document\.getElementById\('terrainModal'\)/);
    assert.match(ev, /if \(_o\) rendreZone\(_o\);\s*snapshot\(\);/);
  });
});

describe('la largeur d\'une route ou d\'un chemin, en mètres (à la place de « Épaisseur (px) »)', async () => {
  const { largeurDeTrace3D } = await import('../src/constants.js');
  test('elle règle la largeur 3D ; le trait 2D garde sa proportion, même dans une Scène réduite', () => {
    // Une route dessinée à 8 px pour 2 m ; chargée dans une Case, son trait est tombé à 0,24 px.
    assert.deepEqual(largeurDeTrace3D({ width: 8, world: { width: 2 } }, '3'), { world: 3, width: 12 });
    const r = largeurDeTrace3D({ width: 0.24, world: { width: 2 } }, '4,5');
    assert.equal(r.world, 4.5);
    assert.ok(Math.abs(r.width - 0.54) < 1e-9);
  });
  test('bornée (0,2 à 30 m) ; illisible ou sans largeur 3D : rien', () => {
    assert.equal(largeurDeTrace3D({ width: 8, world: { width: 2 } }, '0').world, 0.2);
    assert.equal(largeurDeTrace3D({ width: 8, world: { width: 2 } }, '500').world, 30);
    assert.equal(largeurDeTrace3D({ width: 8, world: { width: 2 } }, 'large'), null);
    assert.equal(largeurDeTrace3D({ width: 8 }, '3'), null);
  });
  test('câblage : le champ n\'existe que pour la route, le chemin, le trottoir et l\'escalier ; l\'ancien parseInt a disparu', () => {
    const lire = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    assert.match(lire('modals.js'), /\(obj\.tracéType === 'route' \|\| obj\.tracéType === 'chemin' \|\| obj\.tracéType === 'trottoir' \|\| obj\.tracéType === 'escalier'\) && obj\.world && obj\.world\.width > 0/);
    assert.doesNotMatch(lire('events.js'), /parseInt\(document\.getElementById\('tracéWidthInput'\)\.value\)/);
    assert.match(lire('index.html'), /id="tracéWidthLabel">Largeur \(m\)</);
  });
});

describe('la largeur et la hauteur d\'un Tracé, EN DIRECT (demandé)', () => {
  const lire = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  test('appliquées à la frappe, depuis l\'ORIGINE (pas de dérive), rendues si l\'on ferme sans enregistrer', () => {
    const ev = lire('events.js');
    assert.match(ev, /largeurDeTrace3D\(\{ width: o\.width, world: \{ width: o\.largeur \} \}, largeur\.value\)/);
    assert.match(ev, /hauteur\.addEventListener\('input'/);
    assert.match(ev, /for \(const k of \['color', 'width', 'wallHeight', 'wallThickness', 'marquage'\]\)/);
    assert.match(ev, /if \(t\.world && o\.largeur !== undefined\) t\.world\.width = o\.largeur;/);
    assert.match(lire('modals.js'), /largeur: obj\.world \? obj\.world\.width : undefined/);
  });
});

describe('le marquage au sol d\'une route (demandé, coché par défaut)', () => {
  const lire = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  test('absent = affiché ; `marquage: false` le retire en 3D et sur le plan ; les signatures le lisent', () => {
    assert.match(lire('scene3d.js'), /if \(isRoute && o\.marquage !== false\)/);
    assert.equal((lire('scene3d.js').match(/mq: o\.marquage !== false/g) || []).length, 2);
    assert.match(lire('draw.js'), /if \(tt === 'route' && o\.marquage !== false\)/);
  });
  test('la case, pour une route seulement, en direct, rendue si l\'on ferme sans enregistrer', () => {
    assert.match(lire('index.html'), /<input type="checkbox" id="tracéMarquageInput" checked>/);
    assert.match(lire('modals.js'), /tracéMarquageField'\)\.style\.display = obj\.tracéType === 'route' \? '' : 'none'/);
    assert.match(lire('events.js'), /\['color', 'width', 'wallHeight', 'wallThickness', 'marquage'\]/);
  });
});

// #458c : trois couvertures de toit livrées (choisies par Durzo dans ses textures téléchargées).
describe('les couvertures de toit livrées', () => {
  test('trois, pour le toit seulement, avec leur grain, leur provenance et une taille de tuile', () => {
    const toits = I.texturesIntegrees().filter(t => t.toit);
    assert.deepEqual(toits.map(t => t.id), ['toit:tuiles-plates', 'toit:tuiles-canal', 'toit:ardoise']);
    for (const t of toits) {
      assert.deepEqual(t.usages, ['toit']);
      assert.ok(I.PROVENANCE[t.grain] && t.dimensions, t.id);
      assert.equal(I.valeurChoisie(t, 'toit'), 'int:' + t.id);
      assert.equal(I.valeurChoisie(t, 'mur-ext'), undefined);
      assert.equal(I.textureDeLaValeur('int:' + t.id, 'toit').id, t.id);
    }
  });
});


// Demandé : la texture d'une Bulle se choisit dans le store, filtré sur le tag « Bulle de dialogue ».
describe('les textures de Bulle dans le store', () => {
  test('les quatre livrées portent le tag « bulle », « Sans texture » aussi ; chacune rend sa clé du registre', () => {
    const t = I.texturesIntegrees();
    const bulles = t.filter(x => x.bulle);
    assert.deepEqual(bulles.map(x => I.valeurChoisie(x, I.USAGE_BULLE)), ['papier', 'glace', 'lave', 'nuit-etoile']);
    for (const x of bulles) assert.deepEqual(x.tags, [I.TAG_BULLE]);
    assert.equal(I.valeurChoisie(t.find(x => x.uni), I.USAGE_BULLE), 'aucune');
    assert.deepEqual(t.find(x => x.uni).tags, [I.TAG_BULLE]);
  });
  test('n\'importe quelle texture à grain : `int:` pour une livrée, `tex:` pour une de Mes textures', () => {
    const t = I.texturesIntegrees();
    assert.equal(I.valeurChoisie(t.find(x => x.id === 'sol:gazon'), I.USAGE_BULLE), 'int:sol:gazon');
    assert.equal(I.valeurChoisie(t.find(x => x.id === 'sol:neutre'), I.USAGE_BULLE), undefined, 'une matière dessinée n\'a pas de grain');
    assert.equal(I.valeurChoisie({ dossier: 'polyhaven-x', grain: 'grain.png', usages: [] }, I.USAGE_BULLE), 'tex:polyhaven-x');
    assert.equal(I.textureDeLaValeur('lave', I.USAGE_BULLE).id, 'bulle:lave');
    assert.equal(I.textureDeLaValeur(undefined, I.USAGE_BULLE).uni, true);
    assert.equal(I.textureDeLaValeur('int:sol:gazon', I.USAGE_BULLE).id, 'sol:gazon');
  });
});

// Demandé : l'épaisseur d'un muret se règle (en cm), en direct ; sans réglage, elle suit la hauteur.
describe('l\'épaisseur d\'un muret', () => {
  const lire = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  test('le champ (muret seulement), en direct, écrit seulement s\'il change ; le rendu la lit', () => {
    assert.match(lire('index.html'), /id="tracéThicknessInput" min="2" max="200" step="1"/);
    assert.match(lire('modals.js'), /const _epaisseur = TRACÉS_A_EPAISSEUR\.includes\(obj\.tracéType\);/);
    assert.match(lire('scene3d.js'), /export const TRACÉS_A_EPAISSEUR = \['muret', 'haie'\];/);
    assert.match(lire('scene3d.js'), /const epH = tracéWallThickness3D\(o\);/);
    assert.match(lire('events.js'), /o\.target\.wallThickness = Math\.min\(2, Math\.max\(0\.02, cm \/ 100\)\);/);
    assert.match(lire('events.js'), /if \(champ\.value !== champ\.dataset\.initial && isFinite\(cm\) && cm > 0\)/);
    assert.match(lire('scene3d.js'), /if \(TRACÉS_A_EPAISSEUR\.includes\(host\.tracéType\) && host\.wallThickness > 0\) return host\.wallThickness;/);
    assert.match(lire('scene3d.js'), /wt: o\.wallThickness/);
    assert.match(lire('io.js'), /o\.wallThickness \*= invS/);
  });
});

