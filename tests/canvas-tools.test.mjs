/**
 * tests/canvas-tools.test.mjs, l'outil qui prend le canevas : Mesurer.
 *
 * Il détourne le sens du clic tant qu'il est actif. Un outil qui ne se range pas laisse l'utilisateur
 * dans un mode dont il ne peut plus sortir, le curseur reste une croix.
 *
 * Les outils Construire et Tracer ont été RETIRÉS (les bâtiments se font dans l'éditeur de bâtiment,
 * les Zones et les Tracés dans l'éditeur de terrain) : ce fichier tient aussi qu'ils ne reviennent pas
 * à moitié (une entrée de menu masquée, un état que plus rien n'écrit).
 *
 * CE QU'ON N'AFFIRME PAS : le dessin de l'aperçu (draw.js), ni les gestionnaires souris qui
 * alimentent l'outil (events.js). On teste ce que l'outil FAIT de son état, pas ce qu'on en voit.
 */
import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import * as outils from '../src/canvas-tools.js';
import { S } from '../src/state.js';

const { startMeasureTool, stopMeasureTool, nomDuTrace } = outils;
const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const lire = (f) => readFileSync(join(RACINE, f), 'utf8');

const CASE = { id: 'c1', type: 'panel', x: 0, y: 0, w: 400, h: 300, shape: 'rect' };

beforeEach(() => {
  S.measureTool = null;
  S.selectedId = null;
  S.editingSceneId = null; S.currentTomeIndex = 0; S.currentPageIndex = 0;
  S.tomes = [{
    id: 't1', name: 'Tome 1', format: 'A4', w: 1240, h: 1754, scale: 1,
    pages: [{ id: 'p1', objects: [CASE] }],
  }];
});

// ─────────────────────────────────────────────────────────────────────────────────────
// 1. L'outil Mesurer
// ─────────────────────────────────────────────────────────────────────────────────────

describe('L\'outil Mesurer se pose, et se range', () => {
  test('il se range complètement', () => {
    startMeasureTool(CASE);
    assert.equal(S.measureTool.panelId, 'c1');
    stopMeasureTool();
    assert.equal(S.measureTool, null, 'le mode Mesure reste actif après son arrêt');
  });

  test('il prend le curseur, et le rend', () => {
    // Le curseur en croix est le SEUL signal qu'un outil est actif. S'il ne se pose pas, rien ne
    // distingue le mode outil du mode normal ; s'il ne se retire pas, l'application a l'air bloquée
    // en mode outil alors qu'elle n'y est plus.
    //
    // Observable seulement depuis que le stub DOM mémorise les éléments par id, auparavant chaque
    // `getElementById` rendait un objet neuf, et toute assertion sur le curseur était vraie quoi
    // qu'il arrive. Le trou a été trouvé par la campagne de mutation, pas par la lecture.
    const canevas = () => document.getElementById('board');
    canevas().style.cursor = 'défaut-de-test';
    startMeasureTool(CASE);
    assert.equal(canevas().style.cursor, 'crosshair', 'Mesurer ne pose pas le curseur');
    stopMeasureTool();
    assert.equal(canevas().style.cursor, '', 'Mesurer ne rend pas le curseur');
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────
// 2. Le nom d'un Tracé neuf (donné par l'éditeur de terrain)
// ─────────────────────────────────────────────────────────────────────────────────────

describe('Le nom d\'un Tracé neuf', () => {
  test('le vocabulaire persisté, en français : il est montré et écrit dans le Projet', () => {
    assert.equal(nomDuTrace('route'), 'Route');
    assert.equal(nomDuTrace('chemin'), 'Chemin de terre');
    assert.equal(nomDuTrace('muret'), 'Muret');
    assert.equal(nomDuTrace('terrain'), 'Terrain');
    assert.equal(nomDuTrace('rails'), 'Voie ferrée');
    assert.equal(nomDuTrace('rails', 'noye'), 'Tramway');
    assert.equal(nomDuTrace('inconnu'), 'Tracé');
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────
// 3. La couture avec events.js
// ─────────────────────────────────────────────────────────────────────────────────────

describe('canvas-tools.js : la couture', () => {
  const evt = lire('src/events.js');
  const ct = lire('src/canvas-tools.js');

  test('RÉGRESSION : canvas-tools.js n\'importe RIEN d\'events.js', () => {
    assert.doesNotMatch(ct, /from '\.\/events\.js'/, 'cycle réintroduit');
  });

  test('l\'outil n\'est plus défini dans events.js', () => {
    ['startMeasureTool', 'stopMeasureTool']
      .forEach(n => assert.ok(!new RegExp(`^(export )?function ${n}\\b`, 'm').test(evt),
        `${n} est revenu dans events.js`));
  });

  test('le canevas est cherché à l\'usage, jamais au chargement du module', () => {
    // Un module importé est évalué AVANT son importateur : un `const canvas = getElementById(...)`
    // en tête de fichier s'exécuterait plus tôt que celui d'events.js et se lierait à ce que le DOM
    // contenait à cet instant. La règle est écrite dans l'en-tête du module ; ce test l'applique.
    const enTeteFini = ct.indexOf('*/');
    // Colonne 0 = portée module. Volontairement PAS de `trim()` : ma première version en mettait
    // un, et elle attrapait la ligne indentée à l'intérieur de setCanvasCursor, c'est-à-dire
    // exactement la bonne façon de faire. Un test trop large échoue sur ce qu'il devrait approuver.
    const corps = ct.slice(enTeteFini).split('\n').filter(l => !l.trimStart().startsWith('//'));
    corps.forEach(l => {
      if (/^(const|let|var) .*getElementById/.test(l)) {
        assert.fail(`recherche DOM au niveau module : ${l.trim()}`);
      }
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────
// 4. Les outils retirés ne reviennent pas à moitié
// ─────────────────────────────────────────────────────────────────────────────────────

describe('#454f : l\'outil Construire de la Scène est retiré (demandé)', () => {
  test('ni ses fonctions, ni son état, ni son entrée de menu', () => {
    const ct = lire('src/canvas-tools.js'), dr = lire('src/draw.js'), ev = lire('src/events.js'), st = lire('src/state.js');
    ['startBuildMode', 'screenToWorldFloor', 'buildApplyAngleSnap', 'buildApplyAlignSnap'].forEach(n =>
      assert.ok(!new RegExp(`function ${n}\\b`).test(ct), n));
    ['addRoomWallElement', 'stopBuildMode', 'buildToolCreateWallSegment', 'buildToolClose', 'drawBuildToolOverlay', 'detectBuildFaces'].forEach(n =>
      assert.ok(!new RegExp(`function ${n}\\b`).test(dr), n));
    assert.ok(!/S\.buildTool/.test(ev + dr + ct + st), 'S.buildTool est encore lu ou écrit');
    assert.ok(!/function addRoomToPanel\b/.test(ev));
  });
  test('le clic droit ne propose plus Murs, Parois ni Bâtiments ; « Créer un bâtiment » reste', () => {
    const html = lire('src/index.html');
    ['ctxMursTrigger', 'ctxWallOpeningTrigger', 'ctxBuildingsTrigger', 'mursSubmenu', 'wallOpeningSubmenu',
      'buildingsSubmenu', 'ctxBuildMode', 'ctxAddRoom', 'ctxAddMurSimple', 'ctxAddMurCoin', 'ctxAddFenetreOuverte',
      'ctxAddPorteOuverte', 'ctxAddEscalier', 'ctxAddBaieVitree'].forEach(id => assert.ok(!html.includes(`id="${id}"`), id));
    assert.ok(html.includes('id="ctxCreerBatiment"'));
  });
});

describe('L\'outil Tracer de la Scène est retiré (décidé : Zones et Tracés se font dans l\'éditeur de terrain)', () => {
  const src = ['canvas-tools.js', 'draw.js', 'events.js', 'state.js', 'i18n.js'].map(f => lire('src/' + f)).join('\n');
  const html = lire('src/index.html');

  test('ni ses fonctions, ni son état, ni son aperçu', () => {
    assert.deepEqual(Object.keys(outils).sort(), ['nomDuTrace', 'startMeasureTool', 'stopMeasureTool']);
    ['startTraceTool', 'stopTraceTool', 'drawTraceToolPreview'].forEach(n => assert.ok(!src.includes(n), n));
    // Lu ou écrit nulle part : un état que plus rien n'écrit ferait croire à un outil encore là.
    assert.ok(!/\btraceTool\b/.test(src), 'S.traceTool est encore lu ou écrit');
  });

  test('le clic droit n\'a plus de sous-menu « Tracer » ni « Zone », ni leurs entrées, ni leurs traductions', () => {
    // Elles étaient masquées depuis que l'éditeur de terrain fait ce travail, donc inatteignables : une
    // entrée ajoutée là (une voie ferrée, une Zone ronde) ne servait à personne, et la doc y envoyait.
    for (const text of [html, src]) {
      assert.ok(!/ctxTracer|ctxZone|tracerSubmenu|zoneSubmenu|TracéSubmenu/.test(text), (text.match(/ctxTracer\w*|ctxZone\w*|\w*Submenu(?=.*Trac)/) || [''])[0]);
    }
    assert.ok(html.includes('id="ctxModifierTerrain"'), '« Modifier le terrain » ouvre l\'éditeur : elle reste');
    assert.ok(html.includes('id="ctxMesure"'), '« Mesure » reste');
  });

  test('Échap, clic droit, molette et double-clic du canevas ne consultent plus un outil de tracé', () => {
    const ev = lire('src/events.js');
    assert.doesNotMatch(ev, /Tracé \/ Zone tool|Terrain Zone tool|polyline trace mode/);
    // « Mesure » garde les siens.
    assert.match(ev, /e\.key === 'Escape' && S\.measureTool\)/);
  });
});
