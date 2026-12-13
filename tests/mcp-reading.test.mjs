/**
 * tests/mcp-reading.test.mjs: the reading tools on a real Scene (Eguisheim laid as an import lays it,
 * tests/fixtures/osm-eguisheim.json, © OpenStreetMap contributors, ODbL): read_building, read_scene's lists,
 * scene_preview from a standing point. The pure decisions are in tests/building-reading.test.mjs.
 */
import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { handleMessage } = await import('../src/mcp-protocol.js');
const { makeTools } = await import('../src/mcp-tools.js');
const { translateOsm } = await import('../src/osm-scene.js');
const { sceneContentOf } = await import('../src/real-place-import.js');
const { layRealPlace } = await import('../src/real-place-lay.js');
const { createScene } = await import('../src/scenes.js');
const { buildingAt } = await import('../src/building-reading.js');
const { GROUND_Y_DEFAULT_3D } = await import('../src/constants.js');

const call = (tools, name, args) => handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { tools, serverInfo: { name: 'storyboarder', version: 't' } });

describe('MCP, the reading tools on a real Scene', () => {
  const village = JSON.parse(readFileSync(new URL('./fixtures/osm-eguisheim.json', import.meta.url), 'utf8'));
  const centre = { lat: (village.bbox.sud + village.bbox.nord) / 2, lon: (village.bbox.ouest + village.bbox.est) / 2 };
  let n = 0;
  const content = sceneContentOf(translateOsm(village, { centre, halfSize: 100 }), { panelId: 'P', newId: () => `rp${++n}` });
  const scene = createScene();
  scene.name = 'Eguisheim';
  const { panel } = layRealPlace(scene, { ...content, elements: [] }, { halfSize: 100, newObject: () => null });
  let lastCamera;
  const tools = makeTools({ scenes: () => [scene], preview: async (s, camera) => { lastCamera = camera; return { data: 'AAAA', mimeType: 'image/jpeg' }; } });
  const objects = scene.pages[0].objects;
  const buildings = objects.filter(o => o.objType === 'batiment');
  const chapel = buildings.find(o => o.name === 'Chapelle Saint-Léon IX');

  test('read_building: the facades of a real building, each with its id, its compass word, what it looks at and its openings', async () => {
    const r = (await call(tools, 'read_building', { scene_id: scene.id, building_id: chapel.id })).result;
    const s = r.structuredContent;
    assert.equal(s.id, chapel.id);
    assert.equal(s.name, 'Chapelle Saint-Léon IX');
    assert.ok(s.facades.length >= 4);
    s.facades.forEach((f, i) => {
      assert.equal(f.id, `f${i}`);
      assert.match(f.faces, /^(N|NE|E|SE|S|SW|W|NW)$/);
      assert.ok(['zone', 'path', 'courtyard', 'party_wall', 'building', 'open_ground'].includes(f.looks_at.kind), f.looks_at.kind);
    });
    assert.ok(s.levels.length >= 1 && s.levels[0].index === 0);
    assert.ok(s.roof && s.roof.shape);
    assert.match(r.content[0].text, new RegExp(`Building ${chapel.id} « Chapelle Saint-Léon IX »`));
    assert.match(r.content[0].text, /f0 \(wall m\d+\)/);
    assert.ok(r.content[0].text.length < 20000, 'the text is compact');
  });
  test('read_building: the openings of every facade add up to the building\'s own (nothing lost, nothing counted twice)', async () => {
    for (const o of buildings.slice(0, 40)) {
      const s = (await call(tools, 'read_building', { scene_id: scene.id, building_id: o.id })).result.structuredContent;
      const onFacades = s.facades.reduce((t, f) => t + f.openings, 0);
      const noted = (s.notes.join(' ').match(/(\d+) opening\(s\)/g) || []).reduce((t, m) => t + parseInt(m, 10), 0);
      assert.equal(onFacades + noted, o.batiment.ouvertures.length, o.id);
    }
  });
  test('read_building: an unknown id, a tree, an unknown Scene: said in words that point to the next call', async () => {
    const unknown = (await call(tools, 'read_building', { scene_id: scene.id, building_id: 'nope' })).result;
    assert.equal(unknown.isError, true); assert.match(unknown.content[0].text, /read_scene/);
    const tree = objects.find(o => o.type === 'objet3d' && o.objType !== 'batiment');
    if (tree) {
      const r = (await call(tools, 'read_building', { scene_id: scene.id, building_id: tree.id })).result;
      assert.equal(r.isError, true); assert.match(r.content[0].text, /is not a building/);
    }
    assert.match((await call(tools, 'read_building', { scene_id: 'zz', building_id: 'x' })).result.content[0].text, /list_scenes/);
    assert.match((await call(tools, 'read_building', { scene_id: scene.id })).result.content[0].text, /building_id: is required/);
  });
  test('read_scene: the Zones, Paths and objects with their ids, within a size that stays small; a radius and a cap', async () => {
    const r = (await call(tools, 'read_scene', { scene_id: scene.id })).result;
    const s = r.structuredContent;
    assert.equal(s.zone_list.length, s.zones);
    assert.equal(s.path_list.length, s.paths);
    assert.equal(s.object_list.length, s.objects);
    assert.ok(s.path_list.every(p => p.id && p.kind && p.bounds && p.length_m >= 0));
    assert.ok(s.zone_list.every(z => z.id && z.ground && z.bounds));
    assert.ok(JSON.stringify(r).length < 1e6, `the answer stays under 1 MB (${JSON.stringify(r).length})`);
    const some = (await call(tools, 'read_scene', { scene_id: scene.id, near: { x: 0, z: 0, radius_m: 25 }, max_items: 3 })).result;
    assert.ok(some.structuredContent.path_list.length <= 3 && some.structuredContent.building_list.length <= 3);
    assert.ok(some.structuredContent.omitted, 'what was left out is said');
    assert.match(some.content[0].text, /call again with near/);
    const bad = (await call(tools, 'read_scene', { scene_id: scene.id, near: { x: 0, z: 0 } })).result;
    assert.match(bad.content[0].text, /near\.radius_m: is required/);
  });
  test('scene_preview from: the camera is at the eye (the Scene\'s ground + the eye height), toward the direction asked', async () => {
    const r = (await call(tools, 'scene_preview', { scene_id: scene.id, from: { x: 80, z: 80, facing: 270, eye_height: 1.6, pitch: -5 } })).result;
    assert.match(r.content[1].text, /from \(80, 80\) toward 270°.*field of view 65° horizontal/);
    const c = lastCamera;
    // Camera = orbit + backward · distance; backward = (sin rotY cos rotX, sin rotX, cos rotY cos rotX).
    const back = { x: Math.sin(c.camRotY) * Math.cos(c.camRotX), y: Math.sin(c.camRotX), z: Math.cos(c.camRotY) * Math.cos(c.camRotX) };
    const eye = { x: c.camWx + back.x * c.camDist, y: c.camWy + back.y * c.camDist, z: c.camWz + back.z * c.camDist };
    assert.ok(Math.abs(eye.x - 80) < 1e-9 && Math.abs(eye.z - 80) < 1e-9);
    assert.ok(eye.y >= GROUND_Y_DEFAULT_3D + 1.6 - 1.2 && eye.y <= GROUND_Y_DEFAULT_3D + 1.6 + 1.2, `1.6 m over the ground (relief within a metre): ${eye.y}`);
    assert.ok(back.x > 0.99, 'facing west: the orbit point is west of the eye, so the camera is east of it');
  });
  test('scene_preview from: a photo\'s field, the horizontal one asked, given to the camera as its vertical one', async () => {
    const aspect = scene.w / scene.h;
    const vertical = (h) => 2 * Math.atan(Math.tan(h * Math.PI / 360) / aspect) * 180 / Math.PI;
    await call(tools, 'scene_preview', { scene_id: scene.id, from: { x: 80, z: 80, facing: 270 } });
    assert.ok(Math.abs(lastCamera._previewFovY - vertical(65)) < 0.01, `65° by default: ${lastCamera._previewFovY}`);
    await call(tools, 'scene_preview', { scene_id: scene.id, from: { x: 80, z: 80, facing: 270, field: 25 } });
    assert.ok(Math.abs(lastCamera._previewFovY - vertical(25)) < 0.01, `25° asked: ${lastCamera._previewFovY}`);
    assert.ok(lastCamera._previewFovY < 25, 'the vertical field of a wide image is narrower than its horizontal one');
    const wide = (await call(tools, 'scene_preview', { scene_id: scene.id, from: { x: 80, z: 80, facing: 270, field: 170 } })).result;
    assert.match(wide.content[0].text, /from\.field must be between 15 and 110/);
    // A view looked at from afar keeps the Scene's own field.
    await call(tools, 'scene_preview', { scene_id: scene.id, view: { distance: 50 } });
    assert.equal(lastCamera._previewFovY, undefined);
  });
  test('scene_preview view: the point looked at is that high above the GROUND there, not above the world\'s zero', async () => {
    await call(tools, 'scene_preview', { scene_id: scene.id, view: { look_at_x: 80, look_at_z: 80, look_at_height: 4, distance: 50 } });
    const flat = lastCamera.camWy;
    assert.ok(Math.abs(flat - (GROUND_Y_DEFAULT_3D + 4)) < 1.2, `4 m over the ground (relief within a metre): ${flat}`);
    const saved = panel.relief;
    try {
      panel.relief = null;
      await call(tools, 'scene_preview', { scene_id: scene.id, view: { look_at_x: 80, look_at_z: 80, look_at_height: 4, distance: 50 } });
      assert.equal(lastCamera.camWy, GROUND_Y_DEFAULT_3D + 4);
    } finally { panel.relief = saved; }
  });
  test('scene_preview from: refused inside a building (with the way out), allowed above its roof; view and from together are refused', async () => {
    const o = chapel;
    const inside = (await call(tools, 'scene_preview', { scene_id: scene.id, from: { x: o.wxFloor, z: o.wzFloor, facing: 0 } })).result;
    assert.equal(inside.isError, true);
    assert.match(inside.content[0].text, new RegExp(`inside the building ${o.id} « Chapelle Saint-Léon IX »`));
    const exit = inside.content[0].text.match(/at \((-?[\d.]+), (-?[\d.]+)\)/);
    assert.equal(buildingAt(objects, { x: +exit[1], z: +exit[2] }, 1.6), null, 'the way out is outside every building');
    const out = (await call(tools, 'scene_preview', { scene_id: scene.id, from: { x: +exit[1], z: +exit[2], facing: 0 } })).result;
    assert.ok(!out.isError, 'and a camera there is accepted');
    const roof = (await call(tools, 'scene_preview', { scene_id: scene.id, from: { x: o.wxFloor, z: o.wzFloor, facing: 0, eye_height: 80 } })).result;
    assert.ok(!roof.isError, 'high above it');
    const both = (await call(tools, 'scene_preview', { scene_id: scene.id, view: { distance: 50 }, from: { x: 0, z: 0, facing: 0 } })).result;
    assert.match(both.content[0].text, /view or from, not both/);
    const half = (await call(tools, 'scene_preview', { scene_id: scene.id, from: { x: 0, z: 0 } })).result;
    assert.match(half.content[0].text, /from\.facing: is required/);
  });
  test('the eye is never under the ground: the relief at the spot is added to the eye height', async () => {
    const reliefPanel = panel;
    const saved = reliefPanel.relief;
    // A hill of 6 m at x = 60..62, z = 0: the eye 1.6 m over IT.
    reliefPanel.relief = { pas: 1, x0: 0, z0: -5, nx: 120, nz: 11, h: new Array(120 * 11).fill(0).map((_, k) => (k % 120 >= 55 ? 6 : 0)), v: 0 };
    try {
      await call(tools, 'scene_preview', { scene_id: scene.id, from: { x: 80, z: 0, facing: 270, eye_height: 1.6 } });
      const c = lastCamera;
      const eyeY = c.camWy + Math.sin(c.camRotX) * c.camDist;
      assert.ok(Math.abs(eyeY - (GROUND_Y_DEFAULT_3D + 6 + 1.6)) < 1e-6, `on the hill: ${eyeY}`);
    } finally { reliefPanel.relief = saved; }
  });
});
