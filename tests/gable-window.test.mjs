/**
 * tests/gable-window.test.mjs: a window in a gable tall enough for a room under the roof (src/batiment-3d.js,
 * fenetreDuPignon). Signalled: a big blind gable under a steep roof looked odd.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { fenetreDuPignon, axeDuPignon, GABLE_WINDOW } from '../src/batiment-3d.js';

/** A gable: base from (0, y0, 0) to (L, y0, 0), its peak at u along it, `rise` metres above. */
const gable = (L, rise, u = L / 2, y0 = 3) => [{ x: 0, y: y0, z: 0 }, { x: L, y: y0, z: 0 }, { x: u, y: y0 + rise, z: 0 }];

test('a tall gable: a window under its peak, on its face, with room under the roof', () => {
  const f = fenetreDuPignon(gable(8, 4));
  assert.ok(f);
  assert.equal(f.x, 4);
  assert.equal(f.z, 0);
  assert.ok(f.y >= 3 && f.y <= 3.6, `its sill: ${f.y}`);
  assert.ok(f.y + f.h <= 3 + 4 * (1 - (f.w / 2) / 4) - GABLE_WINDOW.margin + 1e-9, 'under the slopes at its sides');
  assert.equal(f.w, GABLE_WINDOW.width);
});
test('NOT in a low gable nor a narrow one', () => {
  assert.equal(fenetreDuPignon(gable(8, 1.5)), null, 'a gentle roof');
  assert.equal(fenetreDuPignon(gable(2, 4)), null, 'too narrow');
  assert.equal(fenetreDuPignon(null), null);
});
test('under a single slope (a lean-to\'s end), toward its high side, kept off its edge', () => {
  const f = fenetreDuPignon([{ x: 0, y: 3, z: 0 }, { x: 0, y: 3, z: 6 }, { x: 0, y: 6, z: 6 }, { x: 0, y: 3.5, z: 0 }]);
  assert.ok(f && f.z > 4 && f.z <= 6 - GABLE_WINDOW.width / 2 - GABLE_WINDOW.margin + 1e-9, `toward the high side: ${f && f.z}`);
  assert.equal(f.x, 0);
});

// ── A gable cut from a roof's profile: its outline may start anywhere ───────────────────────────────────────────
// Seen on an imported house: its outline started by a VERTICAL edge, the texture's width was measured along that
// edge (none), and the wall was drawn in streaks.
const TRAPEZIUM = [{ x: 2, y: 3, z: 0 }, { x: 2, y: 6, z: 0 }, { x: 8, y: 4, z: 0 }, { x: 8, y: 3, z: 0 }];

test('the axis of a gable: its first two points when they span it, else the two furthest apart', () => {
  const tri = axeDuPignon(gable(8, 4));
  assert.deepEqual([tri.a, tri.d, tri.L], [{ x: 0, y: 3, z: 0 }, { x: 1, z: 0 }, 8]);
  const cut = axeDuPignon(TRAPEZIUM);
  assert.equal(cut.L, 6, 'not the vertical edge it starts by (0 m wide)');
  assert.deepEqual([Math.abs(cut.d.x), cut.d.z], [1, 0]);
  // A degenerate outline (all on one vertical): a direction all the same, never NaN.
  assert.deepEqual(axeDuPignon([{ x: 1, y: 0, z: 1 }, { x: 1, y: 2, z: 1 }, { x: 1, y: 3, z: 1 }]).d, { x: 1, z: 0 });
});
test('its window is the same whichever point its outline starts by', () => {
  const turned = (k) => TRAPEZIUM.map((_, i) => TRAPEZIUM[(i + k) % TRAPEZIUM.length]);
  const all = [0, 1, 2, 3].map(k => fenetreDuPignon(turned(k)));
  assert.ok(all[3], 'the outline that starts by its base has one');
  for (const f of all) assert.deepEqual([f && +f.x.toFixed(6), f && f.y, f && f.z], [+all[3].x.toFixed(6), all[3].y, all[3].z]);
  assert.ok(all[0].x < 5, `toward the high side: ${all[0].x}`);
});
test('⚠️ no wall of a building is drawn in streaks: every face has its texture at its real size, the edge of a slab too', async () => {
  await import('./helpers/dom-stub.mjs');
  const THREE = await import('../node_modules/three/build/three.module.js');
  const { construireBatiment3D, materiauxBatiment3D, ROOF_CLEARANCE } = await import('../src/batiment-3d.js');
  const { creerBatiment } = await import('../src/batiment.js');
  const { ajouterMur } = await import('../src/batiment-trace.js');
  const { ajouterEtage } = await import('../src/batiment-niveaux.js');
  const { actualiserPieces } = await import('../src/batiment-pieces.js');
  const fr = (en, f) => f;
  // A house with a return (8 sides), two levels, a steep two-slope roof: the shape on which it was seen.
  const pts = [[-6.66, -4.78], [-7.27, 1.26], [3.65, 4.78], [3.91, 1.51], [7.27, 1.78], [6.96, -1.85], [4.05, -2.58], [4.04, -2.04]].map(([x, z]) => ({ x, z }));
  const b = creerBatiment('Essai', fr);
  ajouterEtage(b, fr);
  for (const n of b.niveaux) { pts.forEach((p, i) => ajouterMur(b, n.id, p, pts[(i + 1) % pts.length], 0.2)); actualiserPieces(b, n.id, fr); }
  const top = b.niveaux.reduce((p, q) => (q.elevation > p.elevation ? q : p));
  top.toit = { type: 'deux-pans', pente: 45, debord: 0.4, sens: 1, bordure: 'aucune' };
  let faces = 0, streaks = 0, roofs = 0;
  construireBatiment3D(THREE, b, materiauxBatiment3D(THREE)).traverse(m => {
    if (!m.isMesh || !m.geometry.attributes.uv) return;
    if (m.userData.pitchedRoof) { roofs++; assert.equal(m.position.y, ROOF_CLEARANCE); }
    const p = m.geometry.attributes.position, uv = m.geometry.attributes.uv, ix = m.geometry.index;
    for (let i = 0; i < (ix ? ix.count : p.count); i += 3) {
      const at = (k) => (ix ? ix.getX(i + k) : i + k);
      const P = [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(p, at(k)));
      const U = [0, 1, 2].map(k => new THREE.Vector2().fromBufferAttribute(uv, at(k)));
      const area = new THREE.Vector3().crossVectors(P[1].clone().sub(P[0]), P[2].clone().sub(P[0])).length() / 2;
      // Slivers aside (a triangulation's needle).
      if (area < 0.005) continue;
      faces++;
      const drawn = Math.abs((U[1].x - U[0].x) * (U[2].y - U[0].y) - (U[2].x - U[0].x) * (U[1].y - U[0].y)) / 2;
      if (Math.abs(drawn / area - 1) > 0.05) streaks++;
    }
  });
  // Real values: none stretched (4 were, of a gable 6.6 m high: 40 m² in streaks; and the edges of the slabs on
  // every side that runs askew, laid by the extrusion's own rule).
  assert.ok(faces > 300, `${faces} faces`);
  assert.equal(streaks, 0);
  // The pitched roof is laid a hair above the walls' top edge, which its plane passes through (a dotted line).
  assert.equal(roofs, 1);
  assert.ok(ROOF_CLEARANCE >= 0.02 && ROOF_CLEARANCE <= 0.05, 'seen: 1 cm still flickers at 60 m, 3 cm does not');
});
