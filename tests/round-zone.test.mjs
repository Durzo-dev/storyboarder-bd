// Covers the ROUND Zones: src/terrain-plan.js (roundZone, resizeZone, outlineOfZone, roundRing and its
// measured threshold, the plan's content), the sheet drawn in 3D (src/scene3d.js, sheetOfZone3D), a nearly
// round ground of OpenStreetMap imported as one (src/osm-scene.js), the gesture in the terrain editor (click,
// move away, click; Esc) and in a Scene (read as text), and the shape kept by what rebuilds a Zone's `world`.
// Excludes: how a round Zone looks on a relief (looked at on the Comédie replayed; tests/app/place.test.mjs
// checks it is imported).

import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sourceSansCommentaires } from './helpers/source.mjs';
import { roundZone, resizeZone, scaleZone, ZONE_WHEEL_STEP, COTE_MAX_DE_ZONE, outlineOfZone, isRoundZone, roundRing, contenuDuPlan, sousLePoint, tournerLaZone, deplacerLeMonde,
  ZONE_SHAPE_ROUND, ROUND_OUTLINE_POINTS, ROUND_RING_TOLERANCE, ROUND_RING_MIN_POINTS, COTE_MIN_DE_ZONE } from '../src/terrain-plan.js';
import { translateOsm } from '../src/osm-scene.js';
import { S } from '../src/state.js';

const { sheetOfZone3D, computeTracéWorld3D } = await import('../src/scene3d.js');
const U = await import('../src/terrain-editeur-ui.js');
const source = (f) => sourceSansCommentaires(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
const circle = (cx, cz, r, n, wobble = () => 1) => Array.from({ length: n }, (_, k) => { const a = 2 * Math.PI * k / n, q = r * wobble(k); return { x: cx + Math.cos(a) * q, z: cz + Math.sin(a) * q }; });

describe('a round Zone: a centre and two radii, no grid', () => {
  test('the gesture gives a circle: the centre clicked, the radius to the second click', () => {
    const w = roundZone({ x: 10, z: -4 }, { x: 13, z: 0 });
    assert.equal(w.shape, ZONE_SHAPE_ROUND);
    assert.deepEqual([w.cx, w.cz, w.w, w.h, w.rotY], [10, -4, 10, 10, 0]);
    assert.deepEqual(w.corners, [{ x: 5, z: -9 }, { x: 15, z: -9 }, { x: 15, z: 1 }, { x: 5, z: 1 }], 'the box around it, as a rectangle\'s');
    assert.ok(!('masque' in w), 'no grid');
    assert.equal(isRoundZone(w), true);
    assert.equal(isRoundZone({ ...w, shape: undefined }), false);
  });
  test('too small to be a Zone, or a second click on the centre: nothing', () => {
    assert.equal(roundZone({ x: 0, z: 0 }, { x: 0, z: 0 }), null);
    assert.equal(roundZone({ x: 0, z: 0 }, { x: COTE_MIN_DE_ZONE / 2 - 0.01, z: 0 }), null);
    assert.ok(roundZone({ x: 0, z: 0 }, { x: COTE_MIN_DE_ZONE / 2, z: 0 }));
    assert.equal(roundZone({ x: NaN, z: 0 }, { x: 1, z: 0 }), null);
  });
  test('the wheel grows or shrinks it, width and length together: a circle stays one, an oval keeps its proportions', () => {
    const w = roundZone({ x: 3, z: -2 }, { x: 8, z: -2 });   // 10 m across
    const up = scaleZone(w, 1), down = scaleZone(w, -1);
    assert.ok(near(up.w, 11) && near(up.h, 11), 'a notch: a tenth more');
    assert.ok(near(down.w, 10 / 1.1) && near(down.h, 10 / 1.1), 'a notch back: a tenth less');
    assert.deepEqual([up.cx, up.cz, up.shape], [3, -2, 'round'], 'its centre and shape are kept');
    assert.ok(near(scaleZone(scaleZone(w, 1), -1).w, 10), 'a notch and back: the same size');
    const xs = up.corners.map(p => p.x);
    assert.ok(near(Math.max(...xs) - Math.min(...xs), 11), 'its box follows');
    const oval = scaleZone(resizeZone(w, 20, 5), 1);
    assert.ok(near(oval.w / oval.h, 4), 'an oval keeps its proportions');
    // The limits hold the WHOLE Zone: its proportions are kept at the smallest and at the largest.
    const tiny = scaleZone(resizeZone(w, 2, 0.5), -5);
    assert.ok(near(tiny.h, COTE_MIN_DE_ZONE) && near(tiny.w / tiny.h, 4), JSON.stringify([tiny.w, tiny.h]));
    const huge = scaleZone(resizeZone(w, 390, 100), 5);
    assert.ok(near(huge.w, COTE_MAX_DE_ZONE) && near(huge.w / huge.h, 3.9), JSON.stringify([huge.w, huge.h]));
    // Nothing to do: no notch, a painted Zone, a broken value.
    assert.equal(scaleZone(w, 0), w);
    const painted = { cx: 0, cz: 0, w: 4, h: 4, masque: { plein: '1' } };
    assert.equal(scaleZone(painted, 1), painted);
    assert.equal(scaleZone(w, NaN), w);
    assert.equal(scaleZone(null, 1), null);
    assert.equal(ZONE_WHEEL_STEP, 1.1);
  });
  test('in the editor: the wheel on a ROUND Zone selected changes its size, one undo step a turn; Ctrl + wheel zooms', () => {
    const ui = readFileSync(new URL('../src/terrain-editeur-ui.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    // Only a round Zone, only with the Selection tool, and never with Ctrl (the zoom).
    assert.match(ui, /return o && o\.tracéType === 'terrain' && isRoundZone\(o\.world\) \? o : null;/);
    const wheel = ui.slice(ui.indexOf("plan.addEventListener('wheel'"), ui.indexOf("plan.addEventListener('contextmenu'"));
    const plain = wheel.slice(wheel.indexOf('if (!e.ctrlKey && !e.metaKey) {'), wheel.indexOf('T.vue = zoomerLePlan('));
    assert.match(plain, /const ronde = T\.outil === 'selection' \? rondeChoisie\(\) : null;\n\s*if \(ronde\) \{/);
    assert.match(plain, /if \(T\.molette\.id !== ronde\.id \|\| Date\.now\(\) - T\.molette\.t > WHEEL_GESTURE_MS\) retenirPourAnnuler\(\);\n\s*ronde\.world = scaleZone\(ronde\.world, sens\);\n\s*apresModification\(ronde\);/);
    // The gesture is timed after the redraw (the pause counts, not the drawing).
    assert.ok(plain.indexOf('apresModification(ronde);') < plain.indexOf('T.molette = { id: ronde.id, t: Date.now() };'));
    // The editor says so when one is selected, in both languages.
    assert.match(U.commandesDuTerrain((en, fr) => fr, 'selection', true, true).join('\n'), /Zone ronde choisie : molette = sa taille, Ctrl \+ molette = zoom\./);
    assert.match(U.commandesDuTerrain((en) => en, 'selection', true, true).join('\n'), /Round zone selected: wheel = its size, Ctrl \+ wheel = zoom\./);
    assert.doesNotMatch(U.commandesDuTerrain((en, fr) => fr, 'selection', true, false).join('\n'), /Zone ronde choisie/);
  });
  test('resized, it becomes an oval; its centre, turn and shape are kept, its box follows', () => {
    const w = tournerLaZone(roundZone({ x: 0, z: 0 }, { x: 5, z: 0 }), Math.PI / 2);
    const o = resizeZone(w, 20, 6);
    assert.deepEqual([o.cx, o.cz, o.w, o.h, o.shape], [0, 0, 20, 6, 'round']);
    assert.ok(near(o.rotY, Math.PI / 2));
    // Turned a quarter: its 20 m lie along z.
    const zs = o.corners.map(p => p.z), xs = o.corners.map(p => p.x);
    assert.ok(near(Math.max(...zs) - Math.min(...zs), 20) && near(Math.max(...xs) - Math.min(...xs), 6));
    const rect = resizeZone({ cx: 1, cz: 1, w: 4, h: 4, rotY: 0, corners: [] }, 8, 2);
    assert.deepEqual([rect.w, rect.h, rect.shape], [8, 2, undefined], 'a rectangle stays one');
    const painted = { cx: 0, cz: 0, w: 4, h: 4, masque: { nx: 1 } };
    assert.equal(resizeZone(painted, 9, 9), painted, 'a painted Zone is left');
    assert.equal(resizeZone(w, 0.01, 0.01).w, COTE_MIN_DE_ZONE);
  });
  test('moved and turned as a rectangle is: its shape survives', () => {
    const w = roundZone({ x: 0, z: 0 }, { x: 5, z: 0 });
    assert.equal(deplacerLeMonde(w, 3, 4).shape, 'round');
    assert.deepEqual([deplacerLeMonde(w, 3, 4).cx, deplacerLeMonde(w, 3, 4).cz], [3, 4]);
    assert.equal(tournerLaZone(w, 1).shape, 'round');
  });
  test('its outline: an ellipse of 48 points, turned with it; a rectangle\'s is its four corners', () => {
    const oval = resizeZone(roundZone({ x: 2, z: 3 }, { x: 7, z: 3 }), 10, 4);
    const pts = outlineOfZone(oval);
    assert.equal(pts.length, ROUND_OUTLINE_POINTS);
    for (const p of pts) assert.ok(near(((p.x - 2) / 5) ** 2 + ((p.z - 3) / 2) ** 2, 1, 1e-9), 'on the ellipse');
    const turned = outlineOfZone(tournerLaZone(oval, Math.PI / 2));
    for (const p of turned) assert.ok(near(((p.x - 2) / 2) ** 2 + ((p.z - 3) / 5) ** 2, 1, 1e-9), 'a quarter turn swaps its radii');
    const rect = { cx: 0, cz: 0, w: 2, h: 2, corners: [{ x: -1, z: -1 }, { x: 1, z: -1 }, { x: 1, z: 1 }, { x: -1, z: 1 }] };
    assert.deepEqual(outlineOfZone(rect), rect.corners);
  });
  test('⚠️ on the plan it is drawn and found by its outline: the corner of its box is NOT in it', () => {
    const world = roundZone({ x: 0, z: 0 }, { x: 5, z: 0 });
    const formes = contenuDuPlan({ objects: [{ id: 'z', type: 'tracé', tracéType: 'terrain', terrainType: 'herbe', world }] }, null);
    assert.equal(formes[0].pts.length, ROUND_OUTLINE_POINTS);
    assert.equal(sousLePoint(formes, { x: 3, z: 3 }, 0.1).id, 'z', 'inside the circle');
    assert.equal(sousLePoint(formes, { x: 4.5, z: 4.5 }, 0.1), null, 'in the box, outside the circle');
  });
});

describe('roundRing: a ground mapped as a circle, or nearly', () => {
  test('a circle of 20 points is round: its centre and radius', () => {
    const w = roundRing(circle(10, 20, 8, 20));
    assert.ok(near(w.cx, 10, 1e-6) && near(w.cz, 20, 1e-6));
    assert.ok(near(w.w, 16, 0.2) && w.w === w.h, `a circle of ${w.w / 2} m`);
    assert.equal(w.shape, 'round');
  });
  test('the MEASURED threshold: 5 % of the radius', () => {
    // Real values on the recorded places: the Place de Compostelle (a circle of 20 points) is 0.4 % off; the
    // nearest shapes that are not circles, with 8 points or more, are 7.1 % (an old fountain's basin) and 11.4 % off.
    assert.equal(ROUND_RING_TOLERANCE, 0.05);
    assert.ok(roundRing(circle(0, 0, 8, 20, (k) => (k % 2 ? 1.004 : 0.996))), '0.4 % off: round');
    assert.ok(roundRing(circle(0, 0, 8, 20, (k) => (k % 2 ? 1.04 : 0.96))), '4 % off: round');
    assert.equal(roundRing(circle(0, 0, 8, 20, (k) => (k % 2 ? 1.071 : 0.929))), null, '7.1 % off: not round');
  });
  test('a hexagon is no circle (8 points at least); nor a square; nor an arc', () => {
    assert.equal(ROUND_RING_MIN_POINTS, 8);
    assert.equal(roundRing(circle(0, 0, 5, 6)), null, 'a regular hexagon: every point at the radius, and still no circle');
    assert.ok(roundRing(circle(0, 0, 5, 8)), 'an octagon passes');
    const square = [{ x: -1, z: -1 }, { x: 0, z: -1 }, { x: 1, z: -1 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 1 }, { x: -1, z: 1 }, { x: -1, z: 0 }];
    assert.equal(roundRing(square), null);
    const arc = circle(0, 0, 5, 40).filter((p) => p.z >= 0 || p.x > 4.9);
    assert.equal(roundRing(arc), null, 'half a circle');
    // A circle with a quarter missing (its ring closed by a chord): every point is still at the radius from
    // the middle of its box (0.8 % off), and it is no circle: its points are not spread all around.
    const bitten = circle(0, 0, 5, 180).filter((p) => { const deg = Math.atan2(p.z, p.x) * 180 / Math.PI; return !(deg > 2 && deg < 100); });
    assert.equal(roundRing(bitten), null, 'a quarter missing');
    assert.equal(roundRing(null), null);
  });
});

describe('imported from OpenStreetMap', () => {
  const centre = { lat: 43.6, lon: 3.88 };
  const ring = (n, r, east = 0) => { const pts = Array.from({ length: n }, (_, k) => { const a = 2 * Math.PI * k / n;
    return { lat: centre.lat + (Math.sin(a) * r) / 111320, lon: centre.lon + (east + Math.cos(a) * r) / (111320 * Math.cos(centre.lat * Math.PI / 180)) }; }); return [...pts, pts[0]]; };
  const way = (id, tags, geometry) => ({ type: 'way', id, tags, geometry });
  test('a round lawn is a round Zone (no grid); a square one a painted mask, as before', () => {
    const square = [[-5, -5], [5, -5], [5, 5], [-5, 5], [-5, -5]].map(([x, z]) => ({ lat: centre.lat + (z + 30) / 111320, lon: centre.lon + x / (111320 * Math.cos(centre.lat * Math.PI / 180)) }));
    const r = translateOsm({ elements: [way(1, { leisure: 'park', name: 'Rond-point' }, ring(24, 9)), way(2, { leisure: 'park' }, square)] }, { centre, halfSize: 100 });
    const [round, mask] = r.zones;
    assert.equal(round.world.shape, 'round');
    assert.ok(!round.world.masque);
    assert.ok(near(round.world.w, 18, 0.2) && near(round.world.cx, 0, 0.05) && near(round.world.cz, 0, 0.05), JSON.stringify(round.world));
    assert.equal(round.name, 'Rond-point');
    assert.equal(round.osmId, 1);
    assert.ok(mask.world.masque && !mask.world.shape);
  });
  test('not at the « Simple » level; not a circle that leaves the zone imported; not a vineyard', () => {
    const el = [way(1, { leisure: 'park' }, ring(24, 9))];
    assert.ok(translateOsm({ elements: el }, { centre, halfSize: 100, detail: 'simple' }).zones[0].world.masque);
    assert.ok(translateOsm({ elements: [way(1, { leisure: 'park' }, ring(24, 9, 95))] }, { centre, halfSize: 100 }).zones[0].world.masque, 'cut by the edge: a mask');
    assert.ok(translateOsm({ elements: [way(1, { landuse: 'vineyard' }, ring(24, 9))] }, { centre, halfSize: 100 }).zones[0].world.masque, 'a vineyard\'s rows need its mask');
  });
});

describe('drawn in 3D: the rectangle\'s grid squeezed into the ellipse', () => {
  test('every point inside the ellipse, the rim on it, as many points as the rectangle\'s grid', () => {
    const w = resizeZone(roundZone({ x: 0, z: 0 }, { x: 5, z: 0 }), 10, 6);
    const g = sheetOfZone3D(w, 4, 4);
    const pos = g.attributes.position;
    assert.equal(pos.count, 17 * 17, 'at least 16 strips each way: the rim is drawn by 64 segments');
    let onRim = 0;
    for (let i = 0; i < pos.count; i++) {
      const e = (pos.getX(i) / 5) ** 2 + (pos.getY(i) / 3) ** 2;
      assert.ok(e <= 1 + 1e-6, `point ${i} at ${e}`);
      if (near(e, 1, 1e-6)) onRim++;
    }
    assert.equal(onRim, 64);
    assert.equal(sheetOfZone3D(w, 40, 20).attributes.position.count, 41 * 21, 'a finer grid on a relief is kept');
  });
  test('the texture keeps its scale: the coordinates of texture follow the points', () => {
    const w = roundZone({ x: 0, z: 0 }, { x: 4, z: 0 });
    const g = sheetOfZone3D(w, 1, 1), pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i += 7) {
      assert.ok(near(uv.getX(i), pos.getX(i) / 8 + 0.5, 1e-6) && near(uv.getY(i), pos.getY(i) / 8 + 0.5, 1e-6));
    }
  });
  test('a rectangle keeps its plain sheet', () => {
    const g = sheetOfZone3D({ cx: 0, cz: 0, w: 10, h: 6 }, 2, 3);
    assert.equal(g.attributes.position.count, 3 * 4);
  });
});

describe('the gesture', () => {
  test('terrain editor: a click for the centre, the mouse moved away, a second click lays it', () => {
    globalThis.requestAnimationFrame = (f) => { f(); return 0; };
    globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
    const panel = { id: 'p', type: 'panel', x: 0, y: 0, w: 480, h: 360, camRotX: Math.PI / 2, pts: [] };
    S.scenes = [{ id: 's1', name: 'Scène 1', w: 480, h: 360, pages: [{ objects: [panel] }] }];
    S.editingSceneId = 's1';
    U.setTerrainEditeurCallbacks({ instantane: () => {}, ouvrirLaScene: () => {}, apresModification: () => {}, confirmer: async () => true });
    U.initEditeurDeTerrain();
    U.ouvrirEditeurDeTerrain('s1');
    const plan = document.getElementById('terrainPlan');
    const play = (type, ev) => (plan._ecouteurs[type] || []).forEach(f => f({ preventDefault(){}, stopPropagation(){}, pointerId: 1, detail: 1, ...ev, type }));
    const objects = S.scenes[0].pages[0].objects;
    const zones = () => objects.filter(o => o.tracéType === 'terrain');
    document.getElementById('terrainOutilZone').onclick();
    document.getElementById('terrainSortesZone').children.find(b => b.dataset.valeur === 'ronde').onclick();
    // The first click and its release lay nothing.
    play('pointerdown', { button: 0, clientX: 400, clientY: 300 });
    play('pointerup', { clientX: 400, clientY: 300 });
    assert.equal(zones().length, 0, 'a round Zone is not laid by releasing the first click');
    play('pointermove', { clientX: 500, clientY: 300 });
    assert.equal(zones().length, 0);
    play('pointermove', { clientX: 460, clientY: 300 });
    play('pointerdown', { button: 0, clientX: 460, clientY: 300 });
    play('pointerup', { clientX: 460, clientY: 300 });
    const [zone] = zones();
    assert.ok(zone, 'laid by the second click');
    assert.equal(zone.world.shape, 'round');
    assert.equal(zone.world.w, zone.world.h, 'a circle');
    assert.ok(zone.world.w > 1, `${zone.world.w} m across`);
    // Its sliders: width and length, and making it an oval.
    U.rafraichirEditeurDeTerrain();
    const sliders = document.getElementById('terrainChoisiReglages').children.filter(c => c.type === 'range');
    assert.deepEqual(sliders.slice(0, 2).map(c => c.dataset.cle), ['largeurZone', 'longueurZone']);
    sliders[0].value = '30'; sliders[0].oninput();
    const now = S.scenes[0].pages[0].objects.find(o => o.id === zone.id);
    assert.equal(now.world.w, 30);
    assert.equal(now.world.shape, 'round', 'an oval');
    document.getElementById('terrainValiderBtn').onclick();
  });
  test('terrain editor: « Round » sits between « Rectangle » and « Brush »', () => {
    assert.match(source('src/terrain-editeur-ui.js'), /const SORTES_DE_ZONE = \['rectangle', 'ronde', 'pinceau'\];/);
  });
  test('Scene: Zone > « Zone ronde »; the first click sets the centre, the second lays it, releasing lays nothing', () => {
    const events = source('src/events.js'), tools = source('src/canvas-tools.js'), html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
    const menu = html.slice(html.indexOf('id="zoneSubmenu"'), html.indexOf('</div>', html.indexOf('id="zoneSubmenu"')));
    assert.ok(menu.indexOf('id="ctxZoneTerrain"') > 0 && menu.indexOf('id="ctxZoneRonde"') > menu.indexOf('id="ctxZoneTerrain"'));
    assert.ok(events.includes("startTraceTool(panel, 'terrain', { round: true })"));
    assert.ok(events.includes("if (S.traceTool.type === 'terrain' && S.traceTool.round && S.traceTool.drawing) {"));
    assert.ok(events.includes("S.traceTool.drawing && !S.traceTool.round) {\n    stopTraceTool(true);"));
    assert.ok(tools.includes('const world = centre && rim ? roundZone(centre, rim) : null;'));
  });
});

describe('what rebuilds a Zone\'s world keeps its shape', () => {
  test('a Zone moved in a Scene (computeTracéWorld3D)', () => {
    const panel = { id: 'p', type: 'panel', x: 0, y: 0, w: 480, h: 360, camRotX: Math.PI / 2, camRotY: 0 };
    const page = { w: 480, h: 360, objects: [panel] };
    const o = { id: 'z', type: 'tracé', tracéType: 'terrain', x: 100, y: 100, w: 80, h: 80, world: { shape: 'round', cx: 0, cz: 0, w: 2, h: 2, corners: [] } };
    computeTracéWorld3D(o, panel, page);
    assert.equal(o.world.shape, 'round');
    assert.equal(o.world.corners.length, 4);
    const rect = { id: 'r', type: 'tracé', tracéType: 'terrain', x: 100, y: 100, w: 80, h: 80, world: { cx: 0, cz: 0, w: 2, h: 2, corners: [] } };
    computeTracéWorld3D(rect, panel, page);
    assert.ok(!('shape' in rect.world));
  });
  test('a Scene loaded into a Panel, an old file scaled on opening', () => {
    assert.ok(source('src/scenes.js').includes('...(copy.world.shape ? { shape: copy.world.shape } : {}),'));
    assert.ok(source('src/io.js').includes('...(o.world.shape ? { shape: o.world.shape } : {}),'));
  });
  test('a raised or dug round Zone lifts its disc, not its box', () => {
    assert.ok(source('src/scene3d.js').includes('const c = isRoundZone(o.world) ? outlineOfZone(o.world) : o.world.corners,'));
  });
});
