// Covers src/object-group.js (a group of objects handled as one: who belongs, where each member goes when the
// group is moved or turned, taking it apart), the rule that any other selection drops the selected group
// (src/state.js), its section in the list of Elements (src/sidebar.js), how an import gives its members their
// group (src/real-place-lay.js) and the wiring of its gestures and menu (src/events.js, read as text).
// Excludes: the gestures themselves on the canvas (tests/app/terrace.test.mjs drives them in the application).

import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sourceSansCommentaires } from './helpers/source.mjs';
const lireSource = (f) => sourceSansCommentaires(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
import { GROUP_KINDS, groupIdOf, groupMembers, groupsOf, groupOrigins, groupCentre, movedGroup, turnedGroup,
  dissolveGroup, terraceLabel } from '../src/object-group.js';
import { S } from '../src/state.js';

const { renderSidePersonas } = await import('../src/sidebar.js');
const { layRealPlace } = await import('../src/real-place-lay.js');
const { createScene } = await import('../src/scenes.js');

const obj = (id, groupId, x, z, rotY = 0) => ({ id, type: 'objet3d', objType: 'table', wxFloor: x, wzFloor: z, rotY, ...(groupId ? { groupId, groupLabel: 'Terrasse, Café' } : {}) });

describe('a group is the set of the objects that carry its id', () => {
  const objects = [obj('a', 'terrace:1', 0, 0), obj('b', null, 5, 5), obj('c', 'terrace:1', 2, 0), obj('d', 'terrace:2', 9, 9)];
  test('groupMembers, groupsOf (in the order of their first member)', () => {
    assert.deepEqual(groupMembers(objects, 'terrace:1').map(o => o.id), ['a', 'c']);
    assert.deepEqual(groupMembers(objects, null), []);
    assert.deepEqual(groupsOf(objects).map(g => [g.id, g.label, g.members.length]), [['terrace:1', 'Terrasse, Café', 2], ['terrace:2', 'Terrasse, Café', 1]]);
  });
  test('the id starts with the kind; an unknown kind is refused', () => {
    assert.deepEqual([...GROUP_KINDS], ['terrace', 'set']);
    assert.equal(groupIdOf('terrace', 'o12'), 'terrace:o12');
    assert.throws(() => groupIdOf('piece', 'o12'), /unknown kind/);
  });
  test('terraceLabel: the café\'s name after the word, in the interface\'s language', () => {
    assert.equal(terraceLabel('Café Riche', 'fr'), 'Terrasse, Café Riche');
    assert.equal(terraceLabel('Café Riche', 'en'), 'Terrace, Café Riche');
    assert.equal(terraceLabel('', 'fr'), 'Terrasse');
  });
});

describe('moved and turned as one', () => {
  const origins = groupOrigins([obj('a', 'g', 0, 0, 0), obj('b', 'g', 2, 0, Math.PI / 2), { id: 'x', groupId: 'g' }]);
  test('origins: the members that have a place', () => {
    assert.deepEqual(origins, [{ id: 'a', x: 0, z: 0, rotY: 0 }, { id: 'b', x: 2, z: 0, rotY: Math.PI / 2 }]);
    assert.deepEqual(groupCentre(origins), { x: 1, z: 0 });
    assert.equal(groupCentre([]), null);
  });
  test('moved: every member by the same vector, from the origins, facing as before', () => {
    assert.deepEqual(movedGroup(origins, 3, -1), [{ id: 'a', x: 3, z: -1, rotY: 0 }, { id: 'b', x: 5, z: -1, rotY: Math.PI / 2 }]);
    assert.equal(origins[0].x, 0, 'the origins are not touched');
  });
  test('⚠️ turned: each member goes round the middle AND turns on itself by the same angle', () => {
    const t = turnedGroup(origins, Math.PI / 2);
    const near = (a, b) => Math.abs(a - b) < 1e-9;
    // a was 1 m west of the middle, looking south (+z). A quarter turn of rotY makes « south » « east »
    // ((sin θ, cos θ)): the terrace's west end goes where its front was… to the north of the middle.
    assert.ok(near(t[0].x, 1) && near(t[0].z, 1), `a at ${t[0].x}, ${t[0].z}`);
    assert.ok(near(t[1].x, 1) && near(t[1].z, -1), `b at ${t[1].x}, ${t[1].z}`);
    assert.ok(near(t[0].rotY, Math.PI / 2) && near(t[1].rotY, Math.PI));
    // The shape is kept: the vector from a to b, in a's own frame, is what it was.
    const local = (o, p) => { const dx = p.x - o.x, dz = p.z - o.z, c = Math.cos(o.rotY), s = Math.sin(o.rotY); return [dx * c - dz * s, dx * s + dz * c]; };
    const before = local(origins[0], origins[1]), after = local(t[0], t[1]);
    assert.ok(near(before[0], after[0]) && near(before[1], after[1]), `${before} → ${after}`);
    // A full turn brings everything back.
    const back = turnedGroup(origins, 2 * Math.PI);
    assert.ok(near(back[1].x, 2) && near(back[1].z, 0));
  });
  test('dissolved: the members stay, plain objects again', () => {
    const objects = [obj('a', 'g', 0, 0), obj('b', 'h', 1, 1)];
    assert.equal(dissolveGroup(objects, 'g'), 1);
    assert.ok(!('groupId' in objects[0]) && !('groupLabel' in objects[0]));
    assert.equal(objects[1].groupId, 'h');
    assert.equal(objects.length, 2);
  });
});

describe('⚠️ any other selection drops the selected group (state.js)', () => {
  test('choosing an id, the same id, or nothing clears it; choosing the group after its Panel keeps it', () => {
    S.selectedId = 'panel1'; S.selectedGroupId = 'terrace:1';
    assert.equal(S.selectedGroupId, 'terrace:1');
    assert.equal(S.selectedId, 'panel1');
    S.selectedId = 'o7';
    assert.equal(S.selectedGroupId, null, 'another object selected');
    S.selectedId = 'panel1'; S.selectedGroupId = 'terrace:1';
    S.selectedId = 'panel1';
    assert.equal(S.selectedGroupId, null, 'the Panel chosen again (a click in the void)');
    S.selectedGroupId = 'terrace:1';
    S.selectedId = null;
    assert.equal(S.selectedGroupId, null);
    assert.ok(Object.keys(S).includes('selectedId'), 'still listed among the state\'s fields');
  });
});

describe('the list of Elements: a group under its header', () => {
  const panel = { id: 'p1', type: 'panel', x: 0, y: 0, w: 400, h: 300, camDist: 30 };
  const page = { w: 800, h: 600, objects: [] };
  const el = (id, name, extra = {}) => ({ id, name, type: 'objet3d', objType: 'table', homePanelId: 'p1', x: 10, y: 10, w: 40, h: 40, ...extra });
  const container = () => document.getElementById('sidePersonas');
  const flat = (n, out = []) => { (n.children || []).forEach(c => { out.push(c); flat(c, out); }); return out; };
  const text = (n) => (n.textContent || '') + (n.children || []).map(text).join('');
  const T = { groupId: 'terrace:t1', groupLabel: 'Terrasse, Café Riche' };
  beforeEach(() => {
    page.objects = [panel, el('t1', 'Table', T), el('c1', 'Chaise', T), el('f', 'Banc')];
    S.selectedId = null;
    globalThis.localStorage.clear?.();
  });

  test('one header with the group\'s name, its members under it, the free objects apart', () => {
    renderSidePersonas(panel, page, () => false);
    const all = flat(container());
    const headers = all.filter(n => (n.className || '').includes('piece-group-header'));
    assert.equal(headers.length, 1);
    assert.match(text(headers[0]), /Terrasse, Café Riche/);
    assert.equal(headers[0].dataset.groupId, 'terrace:t1');
    const blocks = all.filter(n => (n.className || '').includes('piece-group-members'));
    assert.equal(blocks.length, 1);
    assert.equal(flat(blocks[0]).filter(n => (n.className || '').includes('perso-row')).length, 2);
    // Every object once, none lost: two in the group, one free.
    assert.equal(all.filter(n => (n.className || '').includes('perso-row')).length, 3);
  });
  test('the header is marked when its group is selected, not when one of its members is', () => {
    S.selectedId = 'p1'; S.selectedGroupId = 'terrace:t1';
    renderSidePersonas(panel, page, () => false);
    const header = () => flat(container()).find(n => (n.className || '').includes('piece-group-header'));
    assert.match(header().className, /\bactive\b/);
    S.selectedId = 't1';
    renderSidePersonas(panel, page, () => false);
    assert.doesNotMatch(header().className, /\bactive\b/);
  });
  test('a member of a Room is never also listed under a group, and a grouped object never among the free ones', () => {
    // Read in the source: the DOM stub cannot draw a Room's header.
    const src = lireSource('src/sidebar.js');
    assert.match(src, /groupsOf\(list\.filter\(o => !o\.pieceId && !estUneLumiere3D\(o\)\)\)/);
    assert.match(src, /const freeElements = list\.filter\(p => !p\.pieceId && !p\.groupId && !estUneLumiere3D\(p\)\);/);
  });
});

describe('an import gives its terraces their group (real-place-lay.js)', () => {
  let n = 0;
  const newObject = (panel, view, objType) => ({ id: `og${++n}`, type: 'objet3d', objType, x: 0, y: 0, w: 20, h: 40,
    baseW: 20, baseH: 40, z: 0, rotY: 0, color: '#3E5FA8', realHeightFloor: 1, magnetGround: true, homePanelId: panel.id });
  test('the members of one terrace share an id made from the first one\'s, and its name; their colour is kept', () => {
    const scene = createScene();
    const g1 = { key: 'terrace-42', name: 'Terrasse, Café Riche' }, g2 = { key: 'terrace-43', name: 'Terrasse' };
    const { page } = layRealPlace(scene, { traces: [], buildings: [], credits: [], elements: [
      { objType: 'table', x: 0, z: 0, group: g1, color: '#4b4b4f' }, { objType: 'parasol', x: 1, z: 0, group: g1, color: '#a83a32' },
      { objType: 'banc', x: 5, z: 5 }, { objType: 'table', x: 9, z: 9, group: g2 }] }, { halfSize: 50, newObject });
    const [table, parasol, bench, other] = page.objects.filter(o => o.type === 'objet3d');
    assert.equal(table.groupId, `terrace:${table.id}`);
    assert.equal(parasol.groupId, table.groupId);
    assert.equal(parasol.groupLabel, 'Terrasse, Café Riche');
    assert.equal(parasol.color, '#a83a32');
    assert.ok(!('groupId' in bench));
    assert.equal(bench.color, '#3E5FA8', 'no colour given: the object\'s own');
    assert.notEqual(other.groupId, table.groupId);
    assert.match(other.groupId, /^terrace:/);
  });
});

describe('the gestures are wired (events.js, sidebar.js)', () => {
  const events = lireSource('src/events.js'), sidebar = lireSource('src/sidebar.js'), scene3d = lireSource('src/scene3d.js');
  test('Delete removes the whole group before a Room or a single Element is considered', () => {
    const group = events.indexOf("S.selectedGroupId) {\n    deleteGroup(S.selectedGroupId);");
    const room = events.indexOf("tag !== 'TEXTAREA' && S.selectedRoomId) {");
    assert.ok(group > 0 && room > group);
  });
  test('a drag in the Panel moves the group from its members\' original places', () => {
    assert.match(events, /S\.dragMode\s+= 'moveGroup';/);
    assert.match(events, /origins: groupOrigins\(members\)/);
    assert.match(events, /placeGroup\(page, ownerPanel, movedGroup\(S\.dragOrig\.origins, planeNow\.x - planeAnchor\.x, planeNow\.z - planeAnchor\.z\)\)/);
  });
  test('the menu: turn by 15° each way, ungroup, delete; each change is one undo step', () => {
    for (const id of ['ctxGroupDissolve', 'ctxGroupDelete']) assert.ok(events.includes(`document.getElementById('${id}').onclick`), id);
    assert.ok(events.includes("for (const [id, sign] of [['ctxGroupTurnLeft', -1], ['ctxGroupTurnRight', 1]])"));
    assert.ok(events.includes('turnGroup(_ctxGroup.groupId, _ctxGroup.panel, sign * GROUP_TURN_STEP_DEG)'));
    for (const fn of ['deleteGroup', 'turnGroup']) {
      const body = events.slice(events.indexOf(`function ${fn}(`), events.indexOf('\n}\n', events.indexOf(`function ${fn}(`)));
      assert.equal(body.match(/snapshot\(\)/g).length, 1, fn);
    }
    assert.match(events, /const GROUP_TURN_STEP_DEG = 15;/);
  });
  test('the header selects the Panel FIRST, then the group (the Panel\'s selection would drop it)', () => {
    const at = sidebar.indexOf('const was = S.selectedGroupId === g.id;');
    const body = sidebar.slice(at, at + 400);
    assert.ok(body.indexOf('S.selectedId = panel.id;') > 0 && body.indexOf('S.selectedId = panel.id;') < body.indexOf('if (!was) S.selectedGroupId = g.id;'));
  });
  test('a free preview of the Scene puts the selected group back, after the selected id', () => {
    assert.match(scene3d, /S\.selectedId = sel; S\.selectedRoomId = selPiece; S\.selectedGroupId = selGroup;/);
  });
});
