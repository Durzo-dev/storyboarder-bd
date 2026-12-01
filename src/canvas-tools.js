/**
 * @file canvas-tools.js
 * The tool that takes over the canvas: Measure. The Build tool and the Tracé tool were removed: buildings are
 * made in the building editor, Zones and Paths in the terrain editor, which names a new Path with `nomDuTrace`.
 *
 * It owns a state object in `S` (`S.measureTool`) and takes over the cursor while active: the click means
 * something else until the tool is stopped.
 *
 * WHERE THEY COME FROM. The section of events.js banner-headed "BUILD A BUILDING TOOL". That banner
 * lied, for the third time in this repository: under it sat the Build tool, the Tracé tool, the
 * Measure tool, three keyboard-navigation helpers and the wiring of the Undo button, five subjects.
 * Only the three tools moved here; a banner is a comment, not a map.
 *
 * NOT HERE, on purpose:
 *   — the DRAWING of the previews (drawTracé…) which lives in draw.js;
 *   — the mouse handlers that feed the tools, which stay in the event layer.
 *
 * The canvas element is looked up when needed rather than held in a module-level `const`. An
 * imported module is evaluated BEFORE the module that imports it (cf. docs/en/architecture.md rule
 * #2): a top-level `getElementById` here would run earlier than the one in events.js, and would
 * silently bind to whatever the DOM held at that instant.
 */

import { S, tr } from './state.js';
import { drawCurrentPage } from './draw.js';

// Cursor shown while a tool is active. Set through a helper so the three tools cannot drift apart
// on this detail, and so a missing #board never throws mid-gesture.
function setCanvasCursor(valeur){
  const canvas = document.getElementById('board');
  if (canvas) canvas.style.cursor = valeur;
}

// #454f : L'OUTIL « CONSTRUIRE UN BÂTIMENT » A ÉTÉ RETIRÉ (demandé : la construction se fait dans
// l'éditeur de bâtiment). Avec lui : startBuildMode, screenToWorldFloor, buildApplyAngleSnap et
// buildApplyAlignSnap, qui ne servaient qu'à lui.

// ════════════════════════════════════════════════════════════
// The names of the Paths (the terrain editor gives them to the Paths it lays)
// ════════════════════════════════════════════════════════════

// Display names, kept next to the only place that assigns them. French because they are shown to
// the user and stored in the project file.
const TRACÉ_NAMES = {
  route: 'Route', chemin: 'Chemin de terre', trottoir: 'Trottoir', muret: 'Muret',
  cloture: 'Clôture', haie: 'Haie végétale', barriere: 'Barrière de route', riviere: 'Rivière', rails: 'Voie ferrée', escalier: 'Escalier',
};
/** A track's name says what it is: a tramway when its rails are in the street or the grass (rails.js). */
const nomDesRails = (railStyle) => (railStyle && railStyle !== 'ballast' ? 'Tramway' : TRACÉ_NAMES.rails);
/** Le nom donné à un Tracé neuf (aussi par l'éditeur de terrain, #462b). */
export const nomDuTrace = (type, railStyle = null) => (type === 'terrain' ? 'Terrain' : type === 'rails' ? nomDesRails(railStyle) : TRACÉ_NAMES[type] || 'Tracé');

// ════════════════════════════════════════════════════════════
// MEASURE tool, distance on the ground, top-down view only
// ════════════════════════════════════════════════════════════

export function startMeasureTool(panel){
  S.measureTool = { panelId: panel.id, start: null, end: null, live: null };
  setCanvasCursor('crosshair');
  const sec = document.getElementById('sideMesureSection');
  if (sec) sec.style.display = '';
  const res = document.getElementById('sideMesureResult');
  if (res) res.style.display = 'none';
  const st = document.getElementById('sideMesureStatus');
  if (st) st.textContent = tr('Click a 1st point on the ground.', 'Cliquez un 1er point sur le sol.');
  drawCurrentPage();
}

/** Called by the Finish button, by Escape, and by a right-click. */
export function stopMeasureTool(){
  S.measureTool = null;
  setCanvasCursor('');
  const sec = document.getElementById('sideMesureSection');
  if (sec) sec.style.display = 'none';
  drawCurrentPage();
}
