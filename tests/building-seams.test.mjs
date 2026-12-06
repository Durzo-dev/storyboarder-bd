// Covers the seams of a building drawn in 3D: the top of a wall is not built under a wall of the level above
// (it flickered into a dashed light line at every floor), and is still built wherever it can be seen; across a
// wall cut by an opening, only the two jambs are built (a hairline under and over each one).
// Excludes: the pitched roof's clearance and the slabs' edges (tests/gable-window.test.mjs); what the seams
// look like (looked at on screenshots of a replayed place).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/dom-stub.mjs';
import * as THREE from '../node_modules/three/build/three.module.js';
import { construireBatiment3D, materiauxBatiment3D, coveredBy } from '../src/batiment-3d.js';
import { creerBatiment } from '../src/batiment.js';
import { ajouterMur } from '../src/batiment-trace.js';
import { ajouterEtage } from '../src/batiment-niveaux.js';
import { actualiserPieces } from '../src/batiment-pieces.js';

const fr = (en, f) => f;
const box = (x0, z0, x1, z1) => [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }];
// A fictitious building: one outline of walls a level, the ground floor first.
const building = (...outlines) => {
  const b = creerBatiment('Essai', fr);
  for (let i = 1; i < outlines.length; i++) ajouterEtage(b, fr);
  const levels = b.niveaux.slice().sort((p, q) => p.elevation - q.elevation);
  levels.forEach((n, i) => { const pts = outlines[i]; pts.forEach((p, j) => ajouterMur(b, n.id, p, pts[(j + 1) % pts.length], 0.2)); actualiserPieces(b, n.id, fr); });
  return { b, levels };
};
// The area of the faces turned up, of the walls' plain matter, at a height (the tops of the walls there).
const topsAt = (group, mats, y) => {
  let area = 0;
  group.traverse(m => {
    if (!m.isMesh || m.material !== mats.mur || !m.geometry.index || !m.geometry.attributes.normal) return;
    const p = m.geometry.attributes.position, nor = m.geometry.attributes.normal, ix = m.geometry.index;
    for (let i = 0; i < ix.count; i += 3) {
      const [a, c, d] = [0, 1, 2].map(k => ix.getX(i + k));
      if (nor.getY(a) < 0.5 || Math.abs(p.getY(a) + m.position.y - y) > 1e-6) continue;
      const P = [a, c, d].map(k => new THREE.Vector3().fromBufferAttribute(p, k));
      area += new THREE.Vector3().crossVectors(P[1].clone().sub(P[0]), P[2].clone().sub(P[0])).length() / 2;
    }
  });
  return +area.toFixed(3);
};

test('coveredBy: a piece of wall under the walls above, corner by corner', () => {
  const piece = box(0, 0, 4, 0.2);
  assert.equal(coveredBy(piece, [box(-0.1, -0.1, 4.1, 0.3)]), true);
  assert.equal(coveredBy(piece, [box(0, 0, 2, 0.2), box(2, 0, 4, 0.2)]), true, 'under two walls end to end');
  assert.equal(coveredBy(piece, [box(0, 0, 2, 0.2)]), false, 'half of it in the open');
  assert.equal(coveredBy(piece, [box(0, 5, 4, 5.2)]), false);
  assert.equal(coveredBy(piece, []), false);
});

test('⚠️ two levels of the same outline: no wall top at the floor between them, the tops of the upper walls stay', () => {
  const { b, levels } = building(box(0, 0, 8, 5), box(0, 0, 8, 5));
  const mats = materiauxBatiment3D(THREE);
  const g = construireBatiment3D(THREE, b, mats);
  const junction = levels[1].elevation, roofLine = junction + (junction - levels[0].elevation);
  assert.equal(topsAt(g, mats, junction), 0);
  // Real value: 5.2 m² of wall tops (26 m of walls 0.2 m thick, their corners counted once).
  assert.ok(topsAt(g, mats, roofLine) > 4, `${topsAt(g, mats, roofLine)} m² on top`);
});

test('the top stays where it can be seen: an upper level set back, and a building cut at its ground floor', () => {
  const setBack = building(box(0, 0, 8, 5), box(2, 1.5, 6, 3.5));
  const mats = materiauxBatiment3D(THREE);
  const y = setBack.levels[1].elevation;
  assert.ok(topsAt(construireBatiment3D(THREE, setBack.b, mats), mats, y) > 4, 'the walls of the ground floor stand in the open');
  const same = building(box(0, 0, 8, 5), box(0, 0, 8, 5));
  const mats2 = materiauxBatiment3D(THREE);
  assert.ok(topsAt(construireBatiment3D(THREE, same.b, mats2, { jusquA: same.levels[0].id }), mats2, same.levels[1].elevation) > 4, 'cut: the level above is not drawn');
});

test('⚠️ where an opening cuts a wall, only its two jambs are built across the wall: nothing under the sill nor over the head', async () => {
  const { ajouterOuverture } = await import('../src/batiment-ouvertures.js');
  const { b, levels } = building(box(0, 0, 8, 5));
  const south = b.murs.find(m => m.a.z === 5 && m.b.z === 5);
  const r = ajouterOuverture(b, south.id, 0.5, { type: 'fenetre', largeur: 1, hauteur: 1.3, y: 0.9 });
  assert.ok(r.ouverture);
  const mats = materiauxBatiment3D(THREE);
  // The faces that look ALONG the south wall, away from its two ends: by their height span.
  const spans = [];
  construireBatiment3D(THREE, b, mats).traverse(m => {
    if (!m.isMesh || !m.geometry.index || !m.geometry.attributes.normal) return;
    const p = m.geometry.attributes.position, nor = m.geometry.attributes.normal, ix = m.geometry.index;
    for (let i = 0; i < ix.count; i += 6) {
      const ids = [0, 1, 2, 3, 4, 5].map(k => ix.getX(i + k));
      const a = ids[0];
      if (Math.abs(nor.getX(a)) < 0.9) continue;
      const xs = ids.map(k => p.getX(k)), zs = ids.map(k => p.getZ(k)), ys = ids.map(k => p.getY(k));
      if (Math.min(...xs) < 1 || Math.max(...xs) > 7 || Math.min(...zs) < 4.85 || Math.max(...zs) > 5.15) continue;
      spans.push([+Math.min(...ys).toFixed(3), +Math.max(...ys).toFixed(3), +xs[0].toFixed(3)]);
    }
  });
  const e = levels[0].elevation;
  assert.deepEqual(spans.sort((p, q) => p[2] - q[2]), [[e + 0.9, e + 2.2, 3.5], [e + 0.9, e + 2.2, 4.5]]);
});
