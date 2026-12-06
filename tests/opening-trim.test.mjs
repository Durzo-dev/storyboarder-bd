// Covers src/opening-trim.js (the trim of an opening: surround, shutters none / open / closed, their colours;
// which openings take one; « Apply » to a level or the whole building), how it is drawn (src/batiment-3d.js,
// closed shutters over the glass) and the « Trim » sub-section of the opening's form (src/batiment-editeur-ui.js,
// read as text; tests/app/trim.test.mjs clicks it in the application).
// Excludes: how a trimmed facade looks (screenshots).

import './helpers/dom-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../node_modules/three/build/three.module.js';
import { sourceSansCommentaires } from './helpers/source.mjs';
import { SHUTTER_STATES, TRIM_COLOURS, trimOf, trimFields, takesSurround, takesShutters, outsideOf, applyTrim } from '../src/opening-trim.js';
import { creerBatiment, normaliserBatiment } from '../src/batiment.js';
import { ajouterMur } from '../src/batiment-trace.js';
import { ajouterEtage } from '../src/batiment-niveaux.js';
import { actualiserPieces } from '../src/batiment-pieces.js';
import { ajouterOuverture, modifierOuverture } from '../src/batiment-ouvertures.js';
import { construireBatiment3D, materiauxBatiment3D } from '../src/batiment-3d.js';

const fr = (en, f) => f;
const source = (f) => sourceSansCommentaires(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));

/**
 * A house of two rooms side by side (8 × 4 m, a wall between them at x = 4), on two levels. On each level: a
 * window and a door on the south facade, a window on the north one, a door between the two rooms, a bay.
 */
function house(){
  const b = creerBatiment('Essai', fr);
  const level = (id) => {
    const outline = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 4 }, { x: 4, z: 4 }, { x: 0, z: 4 }];
    for (let i = 0; i < outline.length; i++) ajouterMur(b, id, outline[i], outline[(i + 1) % outline.length], 0.2);
    ajouterMur(b, id, { x: 4, z: 0 }, { x: 4, z: 4 }, 0.1);
    actualiserPieces(b, id, fr);
    const wall = (a, c) => b.murs.find(m => m.niveauId === id && ((near(m.a, a) && near(m.b, c)) || (near(m.a, c) && near(m.b, a))));
    const add = (w, type, le) => { const r = ajouterOuverture(b, w.id, le, { type, largeur: type === 'baie' ? 1.8 : 0.9, hauteur: type === 'fenetre' ? 1.2 : 2, y: type === 'fenetre' ? 0.9 : 0 }); assert.ok(r.ouverture, JSON.stringify(r)); return r.ouverture; };
    return {
      window: add(wall({ x: 0, z: 4 }, { x: 4, z: 4 }), 'fenetre', 0.3), door: add(wall({ x: 0, z: 4 }, { x: 4, z: 4 }), 'porte', 0.75),
      north: add(wall({ x: 0, z: 0 }, { x: 4, z: 0 }), 'fenetre', 0.5), inside: add(wall({ x: 4, z: 0 }, { x: 4, z: 4 }), 'porte', 0.5),
      bay: add(wall({ x: 4, z: 4 }, { x: 8, z: 4 }), 'baie', 0.5),
    };
  };
  const near = (p, q) => Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.z - q.z) < 1e-6;
  const ground = level('n0');
  const up = ajouterEtage(b, fr);
  const upper = level(up.id);
  return { b, ground, upper, upId: up.id };
}

describe('the trim of an opening', () => {
  test('three states of shutters; a window takes a surround and shutters, a door a surround, a bay and a passage nothing', () => {
    assert.deepEqual([...SHUTTER_STATES], ['none', 'open', 'closed']);
    assert.deepEqual(['fenetre', 'porte', 'baie', 'passage'].map(t => [takesSurround(t), takesShutters(t)]), [[true, true], [true, false], [false, false], [false, false]]);
  });
  test('read from the saved fields: nothing by default; an import\'s open shutters; closed ones', () => {
    assert.deepEqual(trimOf({ type: 'fenetre' }), { surround: false, surroundColour: TRIM_COLOURS.surround, shutters: 'none', shutterColour: TRIM_COLOURS.shutters });
    assert.deepEqual(trimOf({ type: 'fenetre', encadrement: '#aa9988', volets: true, couleurVolets: '#224466' }),
      { surround: true, surroundColour: '#aa9988', shutters: 'open', shutterColour: '#224466' });
    assert.equal(trimOf({ type: 'fenetre', encadrement: true }).surroundColour, TRIM_COLOURS.surround, '`true`: the default stone');
    assert.equal(trimOf({ type: 'fenetre', volets: true, voletsFermes: true }).shutters, 'closed');
    assert.equal(trimOf({ type: 'fenetre', voletsFermes: true }).shutters, 'none', 'closed means nothing without shutters');
    assert.equal(trimOf({ type: 'porte', volets: true }).shutters, 'none', 'a door has no shutters');
    assert.equal(trimOf({ type: 'baie', encadrement: true }).surround, false);
  });
  test('written as fields: every one of them, so that a trim taken off is taken off', () => {
    const trim = { surround: true, surroundColour: '#ccbbaa', shutters: 'closed', shutterColour: '#335577' };
    assert.deepEqual(trimFields(trim, 'fenetre'), { encadrement: '#ccbbaa', volets: true, voletsFermes: true, couleurVolets: '#335577' });
    assert.deepEqual(trimFields(trim, 'porte'), { encadrement: '#ccbbaa' }, 'a door: the surround only');
    assert.deepEqual(trimFields(trim, 'baie'), {});
    assert.deepEqual(trimFields({ ...trim, surround: false, shutters: 'none' }, 'fenetre'), { encadrement: false, volets: false, voletsFermes: false, couleurVolets: '#335577' });
    assert.deepEqual(trimFields({ ...trim, shutters: 'open' }, 'fenetre').voletsFermes, false);
    assert.throws(() => trimFields({ ...trim, shutters: 'ajar' }, 'fenetre'), /unknown shutters/);
  });
  test('a round trip through the fields gives the trim back; the building read again keeps it', () => {
    const trim = { surround: true, surroundColour: '#ccbbaa', shutters: 'closed', shutterColour: '#335577' };
    assert.deepEqual(trimOf({ type: 'fenetre', ...trimFields(trim, 'fenetre') }), trim);
    const { b, ground } = house();
    modifierOuverture(b, ground.window.id, trimFields(trim, 'fenetre'));
    const { batiment } = normaliserBatiment(JSON.parse(JSON.stringify(b)), fr);
    assert.deepEqual(trimOf(batiment.ouvertures.find(o => o.id === ground.window.id)), trim);
  });
});

describe('which side looks out', () => {
  test('a facade\'s opening looks out on the side with no room; a door between two rooms on neither', () => {
    const { b, ground } = house();
    assert.notEqual(outsideOf(b, ground.window), 0);
    assert.notEqual(outsideOf(b, ground.north), 0);
    assert.equal(outsideOf(b, ground.inside), 0);
    // South and north facades look out on opposite sides of the world, whatever their walls' directions.
    const normalZ = (o) => { const m = b.murs.find(x => x.id === o.murId), L = Math.hypot(m.b.x - m.a.x, m.b.z - m.a.z); return outsideOf(b, o) * (m.b.x - m.a.x) / L; };
    assert.ok(normalZ(ground.window) > 0 && normalZ(ground.north) < 0, 'south looks to +z, north to -z');
    assert.equal(outsideOf(b, { murId: 'nowhere', le: 0.5 }), 0);
  });
  test('a wall with no room on either side looks out on +1', () => {
    const b = creerBatiment('Mur', fr);
    ajouterMur(b, 'n0', { x: 0, z: 0 }, { x: 5, z: 0 }, 0.2);
    const { ouverture } = ajouterOuverture(b, b.murs[0].id, 0.5, { type: 'fenetre', largeur: 1, hauteur: 1, y: 1 });
    assert.equal(outsideOf(b, ouverture), 1);
  });
});

describe('« Apply »', () => {
  const trim = { surround: true, surroundColour: '#ccbbaa', shutters: 'closed', shutterColour: '#335577' };
  test('to this level: every window and door of ITS facades; not the inside door, not the bay, not the other level', () => {
    const { b, ground, upper } = house();
    assert.equal(applyTrim(b, trim, 'n0'), 3, 'two windows and the front door');
    assert.deepEqual(trimOf(ground.window), trim);
    assert.deepEqual(trimOf(ground.north), trim);
    assert.deepEqual([ground.door.encadrement, ground.door.volets], ['#ccbbaa', undefined], 'the door: the surround, no shutters');
    assert.equal(ground.inside.encadrement, undefined, 'a door between two rooms keeps no stone frame');
    assert.equal(ground.bay.encadrement, undefined);
    assert.equal(upper.window.encadrement, undefined, 'the other level is left');
  });
  test('to the whole building: both levels; applied twice, nothing more changes', () => {
    const { b, upper } = house();
    assert.equal(applyTrim(b, trim, null), 6);
    assert.deepEqual(trimOf(upper.window), trim);
    assert.equal(applyTrim(b, trim, null), 0, 'already so: no change (and so no undo step)');
    assert.equal(applyTrim(b, { ...trim, shutters: 'none', surround: false }, null), 6, 'and taken off again');
    assert.equal(trimOf(upper.window).shutters, 'none');
  });
});

describe('drawn', () => {
  /** The shutters' leaves of a building: the boxes painted with the shutters' colour, as [x, width] along their wall. */
  const leaves = (b, o) => {
    const g = construireBatiment3D(THREE, b, materiauxBatiment3D(THREE));
    const out = [];
    g.traverse(m => { if (m.isMesh && m.material && m.material.color && '#' + m.material.color.getHexString() === o.couleurVolets) out.push([Math.round(m.position.x * 1000) / 1000, Math.round(m.scale.x * 1000) / 1000]); });
    return out.sort((p, q) => p[0] - q[0]);
  };
  test('open: a leaf each side of the window, flat on the wall; closed: the two leaves over the glass', () => {
    const { b, ground } = house();
    const w = ground.window.largeur;
    modifierOuverture(b, ground.window.id, trimFields({ surround: false, shutters: 'open', shutterColour: '#123456' }, 'fenetre'));
    const open = leaves(b, ground.window);
    assert.equal(open.length, 2);
    assert.ok(open[0][0] < -w / 2 && open[1][0] > w / 2, `beside the window: ${JSON.stringify(open)}`);
    modifierOuverture(b, ground.window.id, { voletsFermes: true });
    const closed = leaves(b, ground.window);
    assert.equal(closed.length, 2);
    assert.ok(Math.abs(closed[0][0] + w / 4) < 1e-3 && Math.abs(closed[1][0] - w / 4) < 1e-3, `over the glass: ${JSON.stringify(closed)}`);
    assert.ok(closed[0][1] < w / 2 && closed[0][1] > w / 2 - 0.02, 'each half the window wide, a hair apart');
    modifierOuverture(b, ground.window.id, { volets: false });
    assert.equal(leaves(b, ground.window).length, 0);
  });
  test('the drawing asks the same question as « Apply » for the outside face', () => {
    assert.ok(source('src/batiment-3d.js').includes('const exterieur = outsideOf(b, o, formesDuNiveau) || 1;'));
  });
});

describe('the form', () => {
  const ui = source('src/batiment-editeur-ui.js');
  test('« Trim » is the last sub-section of an opening\'s form, at both moments: the opening to lay, the opening chosen', () => {
    assert.ok(ui.includes("bas),\n    sectionHabillage(v, changer, appliquer),\n  ].filter(Boolean));"));
    assert.ok(ui.includes('  }, null, appliquerLHabillage);'), 'the opening to lay');
    assert.ok(ui.includes("  }, appliquerLHabillage);"), 'the opening chosen');
    assert.ok(ui.includes("if (!takesSurround(v.type) && !takesShutters(v.type) && !takesBalcony(v.type)) return null;"), 'none for a passage');
  });
  test('« Apply » is ONE undo step, and none when nothing would change', () => {
    const body = ui.slice(ui.indexOf('function appliquerLHabillage('), ui.indexOf('function sectionHabillage('));
    assert.equal(body.match(/modifier\(/g).length, 1);
    assert.ok(body.includes('if (!faire(JSON.parse(JSON.stringify(E.batiment)))) return;'));
    assert.ok(body.includes('const niveauId = toutLeBatiment ? null : E.niveauId;'));
  });
  test('a colour is written when its picker closes: one step for one choice', () => {
    assert.ok(ui.includes("c.addEventListener('change', () => ecrire({ [quoi]: c.value }));"));
    assert.doesNotMatch(ui.slice(ui.indexOf('function sectionHabillage('), ui.indexOf('function formulaireOuverture(')), /addEventListener\('input'/);
  });
});

describe('open shutters never overlap: a leaf is as wide as its side has room for', async () => {
  const { shutterLeaves, SURROUND_WIDTH, SHUTTER_LEAF_MIN } = await import('../src/opening-trim.js');
  /** One wall of 10 m along x, windows 1 m wide with open shutters at the given places (metres from its end). */
  const wall = (places, extra = {}) => {
    const b = { murs: [{ id: 'm', a: { x: 0, z: 0 }, b: { x: 10, z: 0 }, epaisseur: 0.2 }], ouvertures: [] };
    places.forEach((c, i) => b.ouvertures.push({ id: 'o' + i, murId: 'm', le: c / 10, type: 'fenetre', largeur: 1, hauteur: 1.3, y: 0.9, volets: true, ...extra }));
    return b;
  };
  test('room on both sides: half the window each', () => {
    const b = wall([5]);
    assert.deepEqual(shutterLeaves(b, b.ouvertures[0]), { before: 0.5, after: 0.5 });
  });
  test('two windows 0.6 m apart, both with shutters: they share the gap (they overlapped by 0.4 m)', () => {
    const b = wall([4, 5.6]);
    assert.deepEqual(shutterLeaves(b, b.ouvertures[0]), { before: 0.5, after: 0.28 });
    assert.deepEqual(shutterLeaves(b, b.ouvertures[1]), { before: 0.28, after: 0.5 });
    // Their surrounds take their width off the gap: 0.6 - 2 × 0.12 = 0.36 to share.
    const s = wall([4, 5.6], { encadrement: true });
    assert.equal(SURROUND_WIDTH, 0.12);
    assert.equal(shutterLeaves(s, s.ouvertures[0]).after, 0.16);
  });
  test('beside an opening without shutters the whole gap is the leaf\'s; beside the wall\'s end, what is left of the wall', () => {
    const b = wall([4, 5.4]);
    b.ouvertures[1].volets = false;
    assert.equal(shutterLeaves(b, b.ouvertures[0]).after, 0.38);
    const end = wall([0.8]);
    assert.deepEqual(shutterLeaves(end, end.ouvertures[0]), { before: 0.28, after: 0.5 });
  });
  test('no room worth a leaf: none; closed shutters, a door, an unknown wall: none either', () => {
    const b = wall([4, 5.15]);
    assert.equal(shutterLeaves(b, b.ouvertures[0]).after, 0, `under ${SHUTTER_LEAF_MIN} m`);
    const closed = wall([5], { voletsFermes: true });
    assert.deepEqual(shutterLeaves(closed, closed.ouvertures[0]), { before: 0, after: 0 });
    assert.deepEqual(shutterLeaves(wall([5]), { murId: 'none', type: 'fenetre', volets: true, le: 0.5, largeur: 1 }), { before: 0, after: 0 });
  });
  test('⚠️ drawn: on a facade of close windows no two shutter boxes share a spot', () => {
    const b = creerBatiment('Essai', fr);
    ajouterEtage(b, fr);
    const pts = [{ x: 0, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 5 }, { x: 0, z: 5 }];
    for (const n of b.niveaux) { pts.forEach((p, i) => ajouterMur(b, n.id, p, pts[(i + 1) % 4], 0.2)); actualiserPieces(b, n.id, fr); }
    const south = b.murs.find(m => m.niveauId === b.niveaux[1].id && m.a.z === 5 && m.b.z === 5);
    for (const le of [0.2, 0.4, 0.6, 0.8]) assert.ok(ajouterOuverture(b, south.id, le, { type: 'fenetre', largeur: 1, hauteur: 1.3, y: 0.9, volets: true, couleurVolets: '#123456' }));
    // The shutters' boxes: the meshes of their colour, 3 cm thick, as intervals along the wall (world x).
    const spans = [];
    const g = construireBatiment3D(THREE, b, materiauxBatiment3D(THREE));
    g.updateMatrixWorld(true);
    g.traverse(m => {
      if (!m.isMesh || !m.material || !m.material.color || m.material.color.getHexString() !== '123456') return;
      const box = new THREE.Box3().setFromObject(m);
      spans.push([box.min.x, box.max.x]);
    });
    // Windows 1.6 m from centre to centre: 0.6 m between them, 0.28 m a leaf; the two end leaves keep 0.5 m.
    assert.equal(spans.length, 8);
    spans.sort((p, q) => p[0] - q[0]);
    for (let i = 1; i < spans.length; i++) assert.ok(spans[i][0] >= spans[i - 1][1] + 0.015, `leaves ${i - 1} and ${i} overlap: ${spans[i - 1][1]} > ${spans[i][0]}`);
    assert.ok(Math.abs((spans[0][1] - spans[0][0]) - 0.5) < 1e-6 && Math.abs((spans[1][1] - spans[1][0]) - 0.28) < 1e-6);
  });
});
