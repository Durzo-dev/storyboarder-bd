/**
 * tests/mcp.test.mjs: the AI connection (docs/en/mcp.md). The argument checking (src/mcp-schema.js), the
 * protocol (src/mcp-protocol.js), the tools on a real Scene (src/mcp-tools.js: Eguisheim laid as an import
 * lays it, tests/fixtures/osm-eguisheim.json, © OpenStreetMap contributors, ODbL), the local endpoint
 * (electron/mcp-server.js, with a stand-in window) and the stdio bridge (electron/mcp-bridge.js, run as a
 * program, the application open then closed).
 */
import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import http from 'node:http';

const { schemaErrors } = await import('../src/mcp-schema.js');
const { handleMessage, ToolError, PROTOCOL_VERSIONS } = await import('../src/mcp-protocol.js');
const { makeTools, sceneSummary, sceneListItem, boundsOfObjects, framingView, facadesToShow, FRAMING, cameraOfView } = await import('../src/mcp-tools.js');
const { makeAiChangeRunner } = await import('../src/ai-changes.js');
const { toolText } = await import('../src/mcp-protocol.js');
const { translateOsm } = await import('../src/osm-scene.js');
const { sceneContentOf } = await import('../src/real-place-import.js');
const { layRealPlace } = await import('../src/real-place-lay.js');
const { createScene } = await import('../src/scenes.js');
const require = createRequire(import.meta.url);
const { createMcpServer } = require('../electron/mcp-server.js');

const call = (tools, name, args, id = 1) => handleMessage({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }, { tools, serverInfo: { name: 'storyboarder', version: 't' } });

describe('MCP, the arguments checked before anything is done', () => {
  const schema = { type: 'object', additionalProperties: false, required: ['scene_id'], properties: {
    scene_id: { type: 'string' }, size_m: { type: 'integer', minimum: 50, maximum: 400 },
    detail: { type: 'string', enum: ['simple', 'detailed'] }, points: { type: 'array', maxItems: 2, items: { type: 'number' } },
  } };
  test('a right call has no mistake', () => {
    assert.deepEqual(schemaErrors(schema, { scene_id: 'sc1', size_m: 200, detail: 'simple', points: [1, 2] }), []);
  });
  test('each mistake is said, where it is, in words an AI can act on', () => {
    assert.deepEqual(schemaErrors(schema, {}), ['scene_id: is required']);
    assert.deepEqual(schemaErrors(schema, { scene_id: 3 }), ['scene_id: must be a string']);
    assert.deepEqual(schemaErrors(schema, { scene_id: 'a', size_m: 500 }), ['size_m: must be at most 400']);
    assert.deepEqual(schemaErrors(schema, { scene_id: 'a', size_m: 120.5 }), ['size_m: must be an integer']);
    assert.deepEqual(schemaErrors(schema, { scene_id: 'a', detail: 'max' }), ['detail: must be one of "simple", "detailed"']);
    assert.deepEqual(schemaErrors(schema, { scene_id: 'a', colour: 'red' }), ['colour: is not a known argument']);
    assert.deepEqual(schemaErrors(schema, { scene_id: 'a', points: [1, 'x', 3] }), ['points: must have at most 2 items', 'points[1]: must be a number']);
    assert.deepEqual(schemaErrors(schema, null), ['arguments: must be an object']);
  });
});

describe('MCP, the protocol', () => {
  const tools = [{ name: 'echo', title: 'Echo', description: 'd', inputSchema: { type: 'object', properties: { t: { type: 'string' } }, required: ['t'], additionalProperties: false },
    run: async ({ t }) => { if (t === 'no') throw new ToolError('Not that.'); if (t === 'boom') throw new Error('bug'); return { content: [{ type: 'text', text: t }] }; } }];
  const ask = (m) => handleMessage({ jsonrpc: '2.0', ...m }, { tools, serverInfo: { name: 'storyboarder', version: '1' }, instructions: 'hi' });
  test('initialize: the version asked if known, otherwise the newest; the tools capability', async () => {
    const r = await ask({ id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
    assert.equal(r.result.protocolVersion, '2025-03-26');
    assert.deepEqual(r.result.capabilities, { tools: { listChanged: false } });
    assert.equal(r.result.serverInfo.name, 'storyboarder');
    assert.equal(r.result.instructions, 'hi');
    assert.equal((await ask({ id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } })).result.protocolVersion, PROTOCOL_VERSIONS[0]);
  });
  test('a notification has no answer; ping; an unknown method is an error', async () => {
    assert.equal(await ask({ method: 'notifications/initialized' }), null);
    assert.deepEqual((await ask({ id: 3, method: 'ping' })).result, {});
    assert.equal((await ask({ id: 4, method: 'resources/list' })).error.code, -32601);
    assert.equal((await handleMessage({ id: 5, method: 'ping' })).error.code, -32600, 'not JSON-RPC 2.0');
  });
  test('tools/list gives the tools without their code', async () => {
    const r = await ask({ id: 6, method: 'tools/list' });
    assert.deepEqual(Object.keys(r.result.tools[0]).sort(), ['description', 'inputSchema', 'name', 'title']);
  });
  test('tools/call: the result; wrong arguments, a ToolError, a bug: a failure in words (isError), never a crash', async () => {
    assert.equal((await ask({ id: 7, method: 'tools/call', params: { name: 'echo', arguments: { t: 'ok' } } })).result.content[0].text, 'ok');
    const bad = (await ask({ id: 8, method: 'tools/call', params: { name: 'echo', arguments: {} } })).result;
    assert.equal(bad.isError, true); assert.match(bad.content[0].text, /t: is required/);
    const no = (await ask({ id: 9, method: 'tools/call', params: { name: 'echo', arguments: { t: 'no' } } })).result;
    assert.deepEqual(no, { content: [{ type: 'text', text: 'Not that.' }], isError: true });
    const boom = (await ask({ id: 10, method: 'tools/call', params: { name: 'echo', arguments: { t: 'boom' } } })).result;
    assert.equal(boom.isError, true); assert.match(boom.content[0].text, /bug/);
    assert.equal((await ask({ id: 11, method: 'tools/call', params: { name: 'nope' } })).error.code, -32602);
  });
});

describe('MCP, the tools on a real Scene', () => {
  const village = JSON.parse(readFileSync(new URL('./fixtures/osm-eguisheim.json', import.meta.url), 'utf8'));
  const centre = { lat: (village.bbox.sud + village.bbox.nord) / 2, lon: (village.bbox.ouest + village.bbox.est) / 2 };
  let n = 0;
  const content = sceneContentOf(translateOsm(village, { centre, halfSize: 100 }), { panelId: 'P', newId: () => `rp${++n}` });
  const scene = createScene();
  scene.name = 'Eguisheim';
  const { panel } = layRealPlace(scene, { ...content, elements: [] }, { halfSize: 100, newObject: () => null });
  panel.lieu = { lat: centre.lat, lon: centre.lon, size_m: 200, detail: 'detailed', country: 'fr' };
  const imported = [], previews = [];
  let lastCamera;
  const tools = makeTools({
    scenes: () => [scene],
    importPlace: async (a) => { imported.push(a); return a.query === 'nowhere' ? { error: 'No place found for « nowhere ».' } : { scene }; },
    preview: async (s, camera) => { previews.push(s.id); lastCamera = camera; return { data: 'AAAA', mimeType: 'image/jpeg' }; },
  });
  test('the ten tools, each with a description and a closed schema', () => {
    assert.deepEqual(tools.map(t => t.name), ['list_scenes', 'correction_guide', 'read_scene', 'read_building', 'place_photos', 'create_scene_from_place', 'scene_preview', 'set_building', 'set_openings', 'set_ground', 'edit_objects', 'add_object', 'add_building', 'add_path', 'add_zone', 'search_textures', 'use_texture', 'search_models', 'use_model']);
    for (const t of tools) { assert.ok(t.description.length > 40, t.name); assert.equal(t.inputSchema.additionalProperties, false, t.name); }
  });
  test('list_scenes: what each Scene holds, and its place', async () => {
    const r = (await call(tools, 'list_scenes', {})).result;
    const item = r.structuredContent.scenes[0];
    assert.equal(item.id, scene.id);
    assert.equal(item.buildings, content.buildings.length);
    assert.ok(item.buildings > 30, `Eguisheim's buildings (${item.buildings})`);
    assert.equal(item.place.country, 'fr');
    assert.match(r.content[0].text, /Eguisheim/);
  });
  test('read_scene: every building at its place, with its size; an unknown id is said', async () => {
    const r = (await call(tools, 'read_scene', { scene_id: scene.id })).result;
    const s = r.structuredContent;
    assert.equal(s.building_list.length, s.buildings);
    for (const b of s.building_list) {
      assert.ok(Math.abs(b.x) <= 110 && Math.abs(b.z) <= 110, `${b.name} within the zone`);
      assert.ok(b.height_m >= 2 && b.levels >= 1 && b.width_m > 0, b.name);
    }
    assert.ok(s.building_list.some(b => b.name === 'Chapelle Saint-Léon IX'), 'named buildings keep their name');
    assert.ok(s.paths > 0 && s.paths_by_kind.route > 0);
    assert.ok(s.credits.some(c => /OpenStreetMap/.test(c)));
    assert.deepEqual(sceneSummary(scene).building_list, s.building_list, 'one summary');
    const bad = (await call(tools, 'read_scene', { scene_id: 'zz' })).result;
    assert.equal(bad.isError, true); assert.match(bad.content[0].text, /list_scenes/);
  });
  test('create_scene_from_place: by name or coordinates, the defaults, half coordinates refused, a failure said', async () => {
    const r = (await call(tools, 'create_scene_from_place', { place: 'Eguisheim' })).result;
    assert.equal(r.structuredContent.id, scene.id);
    assert.deepEqual(imported[0], { query: 'Eguisheim', lat: undefined, lon: undefined, sideM: 200, detail: 'detailed', name: 'Eguisheim' });
    await call(tools, 'create_scene_from_place', { lat: 48.04, lon: 7.3, size_m: 100, detail: 'realistic' });
    assert.equal(imported[1].query, null); assert.equal(imported[1].sideM, 100);
    assert.equal((await call(tools, 'create_scene_from_place', { lat: 48 })).result.isError, true);
    assert.equal((await call(tools, 'create_scene_from_place', {})).result.isError, true);
    assert.equal(imported.length, 2, 'nothing imported on a wrong call');
    assert.match((await call(tools, 'create_scene_from_place', { size_m: 1000, place: 'x' })).result.content[0].text, /size_m: must be at most 400/);
    assert.match((await call(tools, 'create_scene_from_place', { place: 'nowhere' })).result.content[0].text, /No place found/);
  });
  test('create_scene_from_place: an import longer than a client waits is said to go on (seen: Claude timed out)', async () => {
    const slow = makeTools({ scenes: () => [scene], importWaitMs: 20, importPlace: () => new Promise(ok => setTimeout(() => ok({ scene }), 200)), preview: async () => null });
    const r = (await call(slow, 'create_scene_from_place', { place: 'Montpellier' })).result;
    assert.equal(r.isError, undefined);
    assert.equal(r.structuredContent.pending, true);
    assert.match(r.content[0].text, /list_scenes/);
  });
  test('scene_preview: an image of the Scene', async () => {
    const r = (await call(tools, 'scene_preview', { scene_id: scene.id })).result;
    assert.deepEqual(r.content[0], { type: 'image', data: 'AAAA', mimeType: 'image/jpeg' });
    assert.deepEqual(previews, [scene.id]);
  });
  test('scene_preview from a view (#487): the camera asked, for this image only; out of bounds refused', async () => {
    const r = (await call(tools, 'scene_preview', { scene_id: scene.id, view: { look_at_x: 10, look_at_z: -20, distance: 40, facing: 90, pitch: 20 } })).result;
    assert.match(r.content[1].text, /view asked/);
    assert.ok(Math.abs(lastCamera.camRotX - Math.PI / 9) < 1e-9);
    assert.ok(Math.abs(lastCamera.camRotY + Math.PI / 2) < 1e-9, 'facing east: the camera on the west');
    assert.deepEqual([lastCamera.camWx, lastCamera.camWz, lastCamera.camDist], [10, -20, 40]);
    // Facing east, the camera sits west of the point (scene3d.js: backward = (sin rotY · cos rotX, …)).
    assert.ok(Math.sin(lastCamera.camRotY) < 0);
    await call(tools, 'scene_preview', { scene_id: scene.id });
    assert.equal(lastCamera, null, 'no view: the Scene\'s own camera');
    const bad = await call(tools, 'scene_preview', { scene_id: scene.id, view: { distance: 5000 } });
    assert.match(JSON.stringify(bad), /distance must be between/);
  });
  test('a Scene made by hand: no place', () => {
    assert.equal(sceneListItem(createScene()).place, null);
  });
  test('the images of a change: a building from three-quarters, what stands tilted, the ground from above, all inside', () => {
    const optic = { pageAspect: 1.5, imageAspect: 360 / 220 };
    // The image is the middle of the drawing: here its top and bottom are cut.
    const tanH = Math.tan(FRAMING.field * Math.PI / 360), tanV = tanH / optic.imageAspect;
    /** How much of the image the points take (1: they touch its edge), seen from the view. */
    const fill = (points, v, tH = tanH, tV = tanV) => {
      const f = v.facing * Math.PI / 180, p = Math.min(89.9, v.pitch) * Math.PI / 180;
      const right = [Math.cos(f), 0, Math.sin(f)], up = [Math.sin(f) * Math.sin(p), Math.cos(p), -Math.cos(f) * Math.sin(p)];
      const ahead = [Math.sin(f) * Math.cos(p), -Math.sin(p), -Math.cos(f) * Math.cos(p)];
      const dot = (q, w) => q[0] * w[0] + q[1] * w[1] + q[2] * w[2];
      let most = 0;
      for (const q of points) {
        const rel = [q[0] - v.look_at_x, q[1] - v.look_at_height, q[2] - v.look_at_z];
        const depth = v.distance + dot(rel, ahead);
        assert.ok(depth > 0, 'in front of the camera');
        most = Math.max(most, Math.abs(dot(rel, right)) / depth / tH, Math.abs(dot(rel, up)) / depth / tV);
      }
      return most;
    };
    const house = scene.pages[0].objects.find(o => o.objType === 'batiment' && o.name === 'Chapelle Saint-Léon IX');
    const b = boundsOfObjects([house]);
    assert.equal(b.building, true);
    const v = framingView(b, optic);
    assert.deepEqual([v.facing, v.pitch, v.field], [45, 30, 50]);
    assert.deepEqual([v.look_at_x, v.look_at_z], [+(house.wxFloor).toFixed(2), +(house.wzFloor).toFixed(2)]);
    // The cylinder around it (its foot's circle, ground to top) whole, and not lost in the image.
    const r = (b.maxX - b.minX) / 2, rim = [];
    for (let a = 0; a < 360; a += 5) for (const y of [0, b.maxY]) rim.push([house.wxFloor + r * Math.cos(a * Math.PI / 180), y, house.wzFloor + r * Math.sin(a * Math.PI / 180)]);
    const whole = fill(rim, v);
    // Real value 0.89 (the margin, 1.1, through the perspective); 0.6 to 0.78 with a sphere around the building or the near edge's offset added to the widest point's distance.
    assert.ok(whole <= 1 && whole > 0.85, `whole and not lost (${whole.toFixed(2)})`);
    // A wider drawing: its sides are cut, the height decides.
    const wide = framingView(b, { ...optic, pageAspect: 2 });
    const tv = Math.tan(FRAMING.field * Math.PI / 360) / 2;
    const wideFill = fill(rim, wide, tv * optic.imageAspect, tv);
    assert.ok(wideFill <= 1 && wideFill > 0.85, `cut at the sides (${wideFill.toFixed(2)})`);
    assert.notEqual(wide.distance, v.distance);
    assert.ok(cameraOfView(v, 0, 1.5)._previewFovY > 0, 'the view carries its field to the camera');
    // A building too large to be seen whole (a circle of more than 22 m): one facade, from its open side.
    const large = { minX: -60, maxX: 60, minZ: -60, maxZ: 60, maxY: 12, building: true };
    const south = { centre: { x: 10, z: 40 }, faces_degrees: 180, length_m: 80 };
    const part = framingView(large, optic, [south]);
    assert.deepEqual([part.look_at_x, part.look_at_z, part.look_at_height, part.pitch], [10, 40, 6, FRAMING.partPitch]);
    assert.equal(part.facing, 25, 'looking north at a wall that faces south, 25° off its axis');
    const stretch = [-16, 16].flatMap(k => [0, 12].map(y => [10 + k, y, 40]));
    const partFill = fill(stretch, part);
    assert.ok(partFill <= 1 && partFill > 0.85, `32 m of the facade, ground to top (${partFill.toFixed(2)})`);
    assert.ok(part.distance < framingView(large, optic).distance / 3, 'much closer than the whole building');
    // The camera is on the facade's open side: south of a wall that faces south.
    assert.ok(part.look_at_z + Math.cos(part.facing * Math.PI / 180) * Math.cos(part.pitch * Math.PI / 180) * part.distance > 40);
    assert.equal(framingView({ ...large, minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, optic, [south]).facing, 45, 'a small building: whole, whatever its facades');
    // Trees between the camera and the best facade hide it: the next one is shown; hidden everywhere, the least hidden.
    const east = { centre: { x: 60, z: 0 }, faces_degrees: 90, length_m: 60 };
    const grove = [{ x: 8, z: 50 }, { x: 12, z: 55 }];
    assert.equal(framingView(large, optic, [south, east], grove).look_at_x, 60, 'the east facade, clear');
    assert.equal(framingView(large, optic, [south, east], [...grove, { x: 70, z: 0 }, { x: 72, z: 2 }, { x: 75, z: -2 }]).look_at_x, 10, 'the south one: two trees against three');
    assert.equal(framingView(large, optic, [south, east], [{ x: 8, z: 30 }, { x: 300, z: 300 }]).look_at_x, 10, 'a tree behind the wall or far away hides nothing');
    assert.equal(framingView(large, optic, [south, east], [{ x: 8, z: 50 }, { x: 70, z: 0 }]).look_at_x, 10, 'as hidden one as the other: the better facade');
    // Which facade: the longest that looks at something open; party walls and courtyards only if nothing else.
    const reading = { facades: [
      { id: 'f0', centre: { x: 0, z: 0 }, faces_degrees: 0, length_m: 40, looks_at: { kind: 'party_wall' } }, { id: 'f1', centre: { x: 0, z: 0 }, faces_degrees: 0, length_m: 12, looks_at: { kind: 'zone' } },
      { id: 'f2', centre: { x: 0, z: 0 }, faces_degrees: 0, length_m: 18, looks_at: { kind: 'path' } }, { id: 'f3', centre: { x: 0, z: 0 }, faces_degrees: 0, length_m: 30, looks_at: { kind: 'courtyard' } }] };
    assert.deepEqual(facadesToShow(reading).map(f => f.id), ['f2', 'f1', 'f0', 'f3'], 'the open ones by length, then the others by length');
    assert.deepEqual(facadesToShow({ facades: [] }), []);
    // What stands (trees): tilted so that a height shows, north up, all inside.
    const trees = { minX: -20, maxX: 20, minZ: -5, maxZ: 5, maxY: 9, building: false };
    const tilted = framingView(trees, optic);
    assert.deepEqual([tilted.facing, tilted.pitch, tilted.look_at_height], [0, FRAMING.standingPitch, 4.5]);
    const box = [-20, 20].flatMap(x => [-5, 5].flatMap(z => [0, 9].map(y => [x, y, z])));
    const treesFill = fill(box, tilted);
    assert.ok(treesFill <= 1 && treesFill > 0.85, `the trees' box (${treesFill.toFixed(2)})`);
    // The ground (a zone, two buildings' worth of bounds with nothing standing): from straight above, north up.
    const flat = { minX: -30, maxX: 10, minZ: -8, maxZ: 8, maxY: 0, building: false };
    const g = framingView(flat, optic);
    assert.deepEqual([g.facing, g.pitch, g.look_at_height, g.look_at_x, g.look_at_z], [0, 90, 0, -10, 0]);
    const groundFill = fill([-30, 10].flatMap(x => [-8, 8].map(z => [x, 0, z])), g);
    assert.ok(groundFill <= 1 && groundFill > 0.85, `the ground's bounds (${groundFill.toFixed(2)})`);
    // Several buildings are not « one building »: tilted, as what stands.
    const two = scene.pages[0].objects.filter(o => o.objType === 'batiment').slice(0, 2);
    assert.equal(framingView(boundsOfObjects(two), optic).pitch, FRAMING.standingPitch);
    const zone = scene.pages[0].objects.find(o => o.type === 'tracé' && o.world);
    assert.equal(boundsOfObjects([zone]).building, false);
    assert.equal(boundsOfObjects([panel]), null, 'the Panel has no place on the ground');
    assert.equal(framingView(null, optic), null);
    assert.equal(framingView(boundsOfObjects([{ type: 'objet3d', wxFloor: 3, wzFloor: 4, realHeightFloor: 1 }]), optic).distance, 8, 'a small thing: not closer than 8 m');
  });
});

// ── A change by the AI: the wrapper every writing tool goes through ───────────────────────────────

describe('MCP, a change by the AI (deps.change)', () => {
  const uses = (state, d) => state.texture === d.id;
  const tex = { kind: 'texture', id: 'polyhaven:slab' };
  /** A stand-in application: a Scene's objects, an undo stack of whole copies, images that say what they saw. */
  function fakeApp(){
    const app = { objects: [{ id: 'P', type: 'panel', camDist: 60 }, { id: 'b1', type: 'objet3d', name: 'Palais', levels: 3 },
      { id: 'z1', type: 'tracé', name: 'Square', texture: 'pave' }], stack: [], renders: 0, images: [], removed: [], busy: null, notified: 0, opened: 0 };
    app.runner = makeAiChangeRunner({
      sceneObjects: (id) => (id === 'sc' ? app.objects : null),
      sceneName: () => 'Place',
      busy: () => app.busy,
      open: async () => { app.opened++; },
      view: (states, area) => ({ ids: states.map(o => o.id), area }),
      image: async (id, view) => { const img = { saw: JSON.parse(JSON.stringify(app.objects)), view }; app.images.push(img); return img; },
      snapshot: () => app.stack.push(JSON.stringify(app.objects)),
      dropSnapshot: () => app.stack.pop(),
      undoDepth: () => app.stack.length,
      undoStack: () => app.stack,
      render: () => { app.renders++; },
      downloads: { uses, keep: () => false, remove: async (l) => { app.removed.push(...l); } },
      changed: () => { app.notified++; },
    });
    // Ctrl+Z as events.js does it: the whole copy back (new objects), then the journals reconciled.
    app.undo = () => { app.objects = JSON.parse(app.stack.pop()); app.runner.reconcile(); };
    app.handEdit = (fn) => { app.stack.push(JSON.stringify(app.objects)); fn(app.objects); };
    app.scene = { id: 'sc', name: 'Place' };
    // A writing tool as the next ones will be: it goes through deps.change, and says what it refuses.
    app.tools = [{
      name: 'set_levels', title: 'Set levels', description: 'A stand-in writing tool.',
      inputSchema: { type: 'object', additionalProperties: false, required: ['id', 'levels'], properties: {
        id: { type: 'string' }, levels: { type: 'integer' }, add_tree: { type: 'boolean' }, texture: { type: 'string' }, remove: { type: 'string' } } },
      run: ({ id, levels, add_tree = false, texture, remove }) => app.runner.change(app.scene,
        { label: { en: `${levels} levels`, fr: `${levels} niveaux` }, ids: [id] }, (objects) => {
          const o = objects.find(x => x.id === id);
          if (add_tree) objects.push({ id: 't9', type: 'objet3d', name: 'Tree' });
          if (texture) { const z = objects.find(x => x.id === 'z1'); z.texture = texture; z.edits = (z.edits || 0) + 1; }
          if (remove) objects.splice(objects.findIndex(x => x.id === remove), 1);
          if (!o) throw new ToolError(`No object "${id}". Call read_scene for the ids.`);
          if (levels < 1) { o.levels = levels; throw new ToolError('A building has one level at least.'); }
          o.levels = levels;
          objects[0].camDist = 61;   // the Panel: not journaled
          return toolText(`Now ${levels} levels.`);
        }),
    }];
    app.call = (args) => call(app.tools, 'set_levels', args).then(r => r.result);
    return app;
  }

  test('one call: one undo step, the Scene drawn again, one change journaled with its states and its two images', async () => {
    const app = fakeApp();
    const r = await app.call({ id: 'b1', levels: 2 });
    assert.equal(r.content[0].text, 'Now 2 levels.');
    assert.equal(app.stack.length, 1);
    assert.equal(JSON.parse(app.stack[0])[1].levels, 3, 'the step holds the Scene as it was');
    assert.equal(app.renders, 1);
    const [c] = app.runner.changes('sc');
    assert.deepEqual(c.label, { en: '2 levels', fr: '2 niveaux' });
    assert.equal(c.group, 'Palais', 'one object touched: its name');
    assert.deepEqual(c.objectIds, ['b1'], 'the Panel is not journaled');
    assert.equal(c.images.before.saw[1].levels, 3);
    assert.equal(c.images.after.saw[1].levels, 2);
    assert.deepEqual(c.images.before.view, c.images.after.view, 'both from the same view');
    assert.deepEqual(c.images.before.view.ids, ['b1'], 'framed on what the call is about');
    assert.ok(app.notified >= 1);
    assert.ok(!JSON.stringify(r).includes('saw'), 'the images never go to the AI');
  });
  test('a ToolError leaves nothing: the objects as they were, no undo step, no change; the AI reads why', async () => {
    const app = fakeApp();
    const panelBefore = app.objects[0];
    const r = await app.call({ id: 'b1', levels: 0, add_tree: true });
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /one level at least/);
    assert.deepEqual(app.objects.map(o => o.id), ['P', 'b1', 'z1'], 'the object it made is gone');
    assert.equal(app.objects[1].levels, 3);
    assert.equal(app.objects[0], panelBefore, 'an object it did not touch keeps its identity');
    assert.deepEqual(app.stack, []);
    assert.deepEqual(app.runner.changes('sc'), []);
  });
  test('a call that changes nothing: no undo step, no change', async () => {
    const app = fakeApp();
    await app.call({ id: 'b1', levels: 3 });
    assert.deepEqual(app.stack, []);
    assert.deepEqual(app.runner.changes('sc'), []);
  });
  test('objects created and removed are found without the tool saying so', async () => {
    const app = fakeApp();
    await app.call({ id: 'b1', levels: 2, add_tree: true });
    const [c] = app.runner.changes('sc');
    assert.deepEqual(c.objectIds.sort(), ['b1', 't9']);
    assert.equal(c.group, 'Place', 'several objects: the Scene\'s name');
  });
  test('Ctrl+Z after an AI call undoes the whole call and takes it out of the review; after a hand edit, it stays', async () => {
    const app = fakeApp();
    await app.call({ id: 'b1', levels: 2 });
    await app.call({ id: 'b1', levels: 4 });
    app.handEdit(o => { o[2].name = 'Big square'; });
    app.undo();
    assert.equal(app.runner.changes('sc').length, 2, 'the hand edit undone: both AI changes stay');
    app.undo();
    assert.equal(app.objects[1].levels, 2);
    assert.deepEqual(app.runner.changes('sc').map(c => c.label.en), ['2 levels']);
  });
  test('refusing moves nothing; « Validate » restores in one undo step, which Ctrl+Z takes back with the review', async () => {
    const app = fakeApp();
    await app.call({ id: 'b1', levels: 2 });
    await app.call({ id: 'b1', levels: 4 });
    const [c1] = app.runner.changes('sc');
    const seen = JSON.stringify(app.objects);
    app.runner.mark('sc', c1.id, true);
    assert.equal(JSON.stringify(app.objects), seen, 'nothing moves before « Validate »');
    assert.deepEqual(app.runner.counts('sc'), { kept: 0, refused: 2, downloads: 0 });
    // A third change removes the square, refused too: it comes back.
    await app.call({ id: 'b1', levels: 4, remove: 'z1' });
    app.runner.markAll('sc', true);
    // Edited by hand since: refusing wins.
    app.handEdit(o => { o[1].levels = 7; });
    const r = await app.runner.validate('sc');
    assert.equal(r.restored, 2, 'the building and the square');
    assert.equal(app.objects[1].levels, 3, 'as before the AI');
    assert.deepEqual(app.objects.map(o => o.id).sort(), ['P', 'b1', 'z1'], 'the square removed by a refused change is back');
    assert.equal(app.stack.length, 5, 'one undo step for the validation');
    assert.deepEqual(app.runner.changes('sc'), []);
    app.undo();
    assert.equal(app.objects[1].levels, 7, 'Ctrl+Z: the state before the validation');
    assert.deepEqual(app.runner.changes('sc').map(c => c.refused), [true, true, true], 'and the review with its marks');
  });
  test('the downloads: noted, put to use by a change, deleted at « Validate » once nothing uses them', async () => {
    const app = fakeApp();
    app.runner.noteDownload('sc', tex);
    app.runner.noteDownload('sc', { kind: 'model', id: 'sketchfab:bench' });
    await app.call({ id: 'b1', levels: 2, texture: tex.id });
    const [c] = app.runner.changes('sc');
    assert.deepEqual(c.downloads, [tex], 'the texture this change put to use, not the bench');
    await app.call({ id: 'b1', levels: 3, texture: tex.id });
    assert.deepEqual(app.runner.changes('sc')[1].downloads, [], 'the square already had it: not put to use by this one');
    assert.equal(app.runner.counts('sc').downloads, 1, 'the bench, used nowhere');
    app.runner.markAll('sc', true);
    assert.equal(app.runner.counts('sc').downloads, 2);
    const r = await app.runner.validate('sc');
    assert.deepEqual(r.deleted.map(d => d.id).sort(), ['polyhaven:slab', 'sketchfab:bench']);
    assert.deepEqual(app.removed.length, 2);
    assert.equal(app.objects[2].texture, 'pave');
  });
  test('an editor holding the Scene: the call is refused before anything, with what to tell the user', async () => {
    const app = fakeApp();
    app.busy = 'The user is editing a building in Storyboarder\'s building editor: ask them to close it, then call again.';
    const r = await app.call({ id: 'b1', levels: 2 });
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /building editor/);
    assert.equal(app.opened, 0);
    assert.deepEqual(app.stack, []);
  });
  test('another Project opened: the review is empty', async () => {
    const app = fakeApp();
    await app.call({ id: 'b1', levels: 2 });
    app.stack = ['another Project\'s step'];   // the same depth, another stack
    assert.deepEqual(app.runner.changes('sc'), []);
  });
  test('calls run one after the other: the second starts from the first one\'s result', async () => {
    const app = fakeApp();
    await Promise.all([app.call({ id: 'b1', levels: 2 }), app.call({ id: 'b1', levels: 5 })]);
    const [c1, c2] = app.runner.changes('sc');
    assert.equal(c2.images.before.saw[1].levels, 2);
    assert.deepEqual([c1.label.en, c2.label.en], ['2 levels', '5 levels']);
  });
  test('a change without its label in both languages is a mistake of the tool, said before anything', () => {
    const app = fakeApp();
    assert.throws(() => app.runner.change(app.scene, { label: { en: 'x' } }, () => {}), /label/);
    assert.deepEqual(app.stack, []);
  });
});

// ── The endpoint and the bridge ─────────────────────────────────────────────────────────────────

/** A stand-in for the window: answers every message with the real protocol and an `echo` tool. */
function fakeWindow(server){
  return {
    isDestroyed: () => false,
    webContents: {
      isLoading: () => false,
      send: async (channel, n, message) => {
        const tools = [{ name: 'echo', title: 'Echo', description: 'Echo', inputSchema: { type: 'object' }, run: async () => ({ content: [{ type: 'text', text: 'from the app' }] }) }];
        server.answer(n, await handleMessage(message, { tools, serverInfo: { name: 'storyboarder', version: 't' } }));
      },
    },
  };
}

/** The status of a ping sent with this Host header (fetch does not let one set it). */
function statusWithHost(port, host, token){
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' });
    const req = http.request({ host: '127.0.0.1', port, path: '/mcp', method: 'POST', headers: { Host: host, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } },
      (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.end(body);
  });
}

function post(port, body, headers = {}){
  return fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers } });
}

describe('MCP, the local endpoint', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sb-mcp-'));
  const port = 47000 + Math.floor(Math.random() * 900);
  writeFileSync(join(dir, 'mcp.json'), JSON.stringify({ port }));
  let server, token;
  before(async () => {
    server = createMcpServer({ userData: dir, window: () => fakeWindow(server), log: { info() {}, warn() {} } });
    const st = await server.start();
    assert.equal(st.listening, true);
    token = JSON.parse(readFileSync(join(dir, 'mcp.json'), 'utf8')).token;
  });
  after(() => server.stop());
  test('a token is made once, long enough, and kept', () => {
    assert.match(token, /^[0-9a-f]{48}$/);
  });
  test('a call with the token is answered by the window', async () => {
    const r = await post(port, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo' } }, { Authorization: `Bearer ${token}` });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).result.content[0].text, 'from the app');
  });
  test('a notification: 202, no body', async () => {
    const r = await post(port, { jsonrpc: '2.0', method: 'notifications/initialized' }, { Authorization: `Bearer ${token}` });
    assert.equal(r.status, 202);
  });
  test('refused: no token, a wrong token, a browser (Origin), another host, GET, broken JSON', async () => {
    const m = { jsonrpc: '2.0', id: 1, method: 'ping' };
    assert.equal((await post(port, m)).status, 401);
    assert.equal((await post(port, m, { Authorization: 'Bearer nope' })).status, 401);
    assert.equal((await post(port, m, { Authorization: `Bearer ${token}`, Origin: 'https://evil.example' })).status, 403);
    assert.equal(await statusWithHost(port, `evil.example:${port}`, token), 403, 'a DNS trick');
    assert.equal(await statusWithHost(port, `localhost:${port}`, token), 200);
    assert.equal((await fetch(`http://127.0.0.1:${port}/mcp`, { headers: { Authorization: `Bearer ${token}` } })).status, 405);
    assert.equal((await fetch(`http://127.0.0.1:${port}/other`)).status, 404);
    const broken = await post(port, '{', { Authorization: `Bearer ${token}` });
    assert.equal(broken.status, 400); assert.equal((await broken.json()).error.code, -32700);
  });
  test('the clients\' configurations: Claude Desktop through the bridge, Gemini CLI over HTTP with the token', () => {
    const c = server.clientConfig('claude', { execPath: 'C:/App/Storyboarder.exe', bridgePath: 'C:/App/mcp-bridge.js' }).mcpServers.storyboarder;
    assert.deepEqual(c, { command: 'C:/App/Storyboarder.exe', args: ['C:/App/mcp-bridge.js', join(dir, 'mcp.json')], env: { ELECTRON_RUN_AS_NODE: '1' } });
    const g = server.clientConfig('gemini', {}).mcpServers.storyboarder;
    assert.equal(g.httpUrl, `http://127.0.0.1:${port}/mcp`);
    assert.equal(g.headers.Authorization, `Bearer ${token}`);
  });
  test('the bridge passes messages to the open application', async () => {
    const lines = await runBridge(join(dir, 'mcp.json'), [
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'echo' } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'ping' },
    ]);
    assert.equal(lines.length, 2, 'no answer to the notification');
    assert.equal(lines.find(l => l.id === 1).result.content[0].text, 'from the app');
  });
  test('the clients seen: the bridge says its client\'s name (Claude Desktop), an HTTP client at initialize', async () => {
    await runBridge(join(dir, 'mcp.json'), [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', clientInfo: { name: 'claude-ai', version: '1' } } },
      { jsonrpc: '2.0', id: 2, method: 'ping' },
    ]);
    const c = server.status().clients.claude;
    assert.equal(c.name, 'claude-ai');
    assert.equal(c.bridge, 2, 'the bridge says its version');
    assert.ok(Date.now() - c.lastSeen < 5000);
    await post(port, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'gemini-cli-mcp-client' } } }, { Authorization: `Bearer ${token}` });
    await post(port, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, { Authorization: `Bearer ${token}` });
    assert.equal(server.status().clients.gemini.name, 'gemini-cli-mcp-client', 'later messages keep the HTTP client\'s name');
    assert.ok(JSON.parse(readFileSync(join(dir, 'mcp.json'), 'utf8')).clients.claude, 'kept in mcp.json');
  });
  test('a refused message is not a client seen', async () => {
    const avant = JSON.stringify(server.status().clients);
    await post(port, { jsonrpc: '2.0', id: 1, method: 'ping' }, { Authorization: 'Bearer nope', 'X-Mcp-Client': 'other-ai' });
    assert.equal(JSON.stringify(server.status().clients), avant);
  });
});

describe('MCP, Gemini CLI\'s and Antigravity\'s settings', () => {
  const { withStoryboarder, hasStoryboarder, geminiSettingsPath, antigravityConfigPath, httpEntry } = require('../electron/mcp-clients.js');
  const { clientKind } = require('../electron/mcp-server.js');
  test('each client\'s entry: Antigravity wants serverUrl (httpUrl is not read), both wait 10 minutes for a tool', () => {
    const t = { url: 'http://127.0.0.1:1/mcp', token: 'k' };
    assert.deepEqual(httpEntry('antigravity', t), { serverUrl: t.url, headers: { Authorization: 'Bearer k' }, timeoutSeconds: 600 });
    assert.deepEqual(httpEntry('gemini', t), { httpUrl: t.url, headers: { Authorization: 'Bearer k' }, timeout: 600000 });
    assert.equal(antigravityConfigPath('/h'), join('/h', '.gemini', 'config', 'mcp_config.json'));
  });
  test('which client a name is', () => {
    assert.equal(clientKind('claude-ai'), 'claude');
    assert.equal(clientKind('Antigravity CLI (gemini)'), 'antigravity', 'Antigravity before Gemini');
    assert.equal(clientKind('gemini-cli-mcp-client'), 'gemini');
    assert.equal(clientKind('LM Studio'), 'lmstudio');
    assert.equal(clientKind('lmstudio-mcp-host'), 'lmstudio');
    assert.equal(clientKind('cursor'), 'other');
  });
  test('LM Studio: its « Add to LM Studio » link carries the entry, in Cursor\'s notation', () => {
    const { lmStudioLink } = require('../electron/mcp-clients.js');
    const entry = httpEntry('lmstudio', { url: 'http://127.0.0.1:1/mcp', token: 'k' });
    assert.deepEqual(entry, { url: 'http://127.0.0.1:1/mcp', headers: { Authorization: 'Bearer k' } });
    const u = new URL(lmStudioLink(entry));
    assert.equal(u.protocol, 'lmstudio:');
    assert.equal(u.searchParams.get('name'), 'storyboarder');
    assert.deepEqual(JSON.parse(Buffer.from(u.searchParams.get('config'), 'base64').toString('utf8')), entry);
  });
  test('the bridge and the endpoint agree on the bridge\'s version', () => {
    const { BRIDGE_VERSION } = require('../electron/mcp-server.js');
    const source = readFileSync(new URL('../electron/mcp-bridge.js', import.meta.url), 'utf8');
    assert.equal(Number(/const BRIDGE_VERSION = (\d+);/.exec(source)[1]), BRIDGE_VERSION);
  });
  const entry = { httpUrl: 'http://127.0.0.1:47615/mcp', headers: { Authorization: 'Bearer t' } };
  test('no file yet: the settings with Storyboarder alone', () => {
    assert.deepEqual(JSON.parse(withStoryboarder(null, entry).text), { mcpServers: { storyboarder: entry } });
    assert.deepEqual(JSON.parse(withStoryboarder('', entry).text), { mcpServers: { storyboarder: entry } });
  });
  test('the other settings and servers are kept; ours is replaced', () => {
    const before = JSON.stringify({ theme: 'Dracula', mcpServers: { other: { command: 'x' }, storyboarder: { httpUrl: 'old' } } });
    const after = JSON.parse(withStoryboarder(before, entry).text);
    assert.equal(after.theme, 'Dracula');
    assert.deepEqual(after.mcpServers.other, { command: 'x' });
    assert.deepEqual(after.mcpServers.storyboarder, entry);
  });
  test('a file with comments or broken is not rewritten', () => {
    assert.deepEqual(withStoryboarder('{ // mine\n "theme": "x" }', entry), { error: 'unreadable' });
    assert.deepEqual(withStoryboarder('[1]', entry), { error: 'unreadable' });
  });
  test('is Storyboarder there? plain JSON, or its key in a file with comments', () => {
    assert.equal(hasStoryboarder(withStoryboarder(null, entry).text), true);
    assert.equal(hasStoryboarder('{"mcpServers":{"other":{}}}'), false);
    assert.equal(hasStoryboarder(null), false);
    assert.equal(hasStoryboarder('{ // c\n "mcpServers": { "storyboarder": {} } }'), true);
    assert.equal(geminiSettingsPath('/home/u'), join('/home/u', '.gemini', 'settings.json'));
  });
});

describe('MCP, what the AI tab says', async () => {
  const { connectionTexts, CONNECTED_MS, iaPrete } = await import('../src/mcp-status.js');
  const tr = (en) => en;
  const now = 1e12;
  const base = { enabled: true, listening: true, port: 47615, now, clients: {}, gemini: { installed: true, configured: false } };
  test('disconnected, connected, port taken', () => {
    assert.match(connectionTexts({ ...base, enabled: false, listening: false }, tr).general, /^Disconnected/);
    assert.match(connectionTexts(base, tr).general, /^Connected/);
    assert.match(connectionTexts({ ...base, listening: false, error: 'port-in-use' }, tr).general, /Port 47615/);
  });
  test('Claude Desktop: never seen, offered, connected (heartbeat), installed but closed', () => {
    const lvl = (s) => connectionTexts({ ...base, ...s }, tr).claude.level;
    assert.equal(lvl({}), 'none');
    assert.equal(lvl({ claudeOffered: now - 1000 }), 'offered');
    assert.equal(lvl({ clients: { claude: { lastSeen: now - 30000 } } }), 'connected');
    assert.equal(lvl({ clients: { claude: { lastSeen: now - CONNECTED_MS - 1 } } }), 'installed');
    assert.equal(lvl({ enabled: false, listening: false, clients: { claude: { lastSeen: now - 1000 } } }), 'installed', 'connection off: not connected');
    assert.match(connectionTexts({ ...base, clients: { claude: { lastSeen: now - 3 * 3600e3 } } }, tr).claude.text, /3 h ago/);
  });
  test('Claude Desktop\'s extension made with an older bridge: to install again', () => {
    const t = (bridge) => connectionTexts({ ...base, bridgeVersion: 2, clients: { claude: { lastSeen: now - 1000, bridge } } }, tr).claude.level;
    assert.equal(t(null), 'outdated', 'the first extension said no version');
    assert.equal(t(1), 'outdated');
    assert.equal(t(2), 'connected');
  });
  test('disconnected: an installed client says so, and a click connects it again', () => {
    const t = connectionTexts({ ...base, enabled: false, listening: false, antigravity: { installed: true, configured: true } }, tr);
    assert.equal(t.antigravity.level, 'installed');
    assert.match(t.antigravity.text, /^Disconnected/);
  });
  test('LM Studio: missing (download), not added, added, connected', () => {
    const lvl = (g, clients = {}) => connectionTexts({ ...base, lmstudio: g, clients }, tr).lmstudio.level;
    assert.equal(lvl({ installed: false, configured: false }), 'missing');
    assert.match(connectionTexts({ ...base, lmstudio: { installed: false } }, tr).lmstudio.text, /download/);
    assert.equal(lvl({ installed: true, configured: false }), 'none');
    assert.equal(lvl({ installed: true, configured: true }), 'installed');
    assert.equal(lvl({ installed: true, configured: true }, { lmstudio: { lastSeen: now - 1000 } }), 'connected');
  });
  test('an AI is ready (an action that needs one goes on) only connected and with a client set up', () => {
    assert.equal(iaPrete({ ...base }), false, 'nothing set up');
    assert.equal(iaPrete({ ...base, gemini: { installed: true, configured: true } }), true, 'a client added');
    assert.equal(iaPrete({ ...base, enabled: false, listening: false, gemini: { installed: true, configured: true } }), false, 'disconnected');
    assert.equal(iaPrete({ ...base, claudeOffered: now - 1000 }), false, 'Claude Desktop offered, not yet installed');
    assert.equal(iaPrete({ ...base, clients: { claude: { lastSeen: now - 1000, bridge: 2 } }, bridgeVersion: 2 }), true);
    assert.equal(iaPrete({ ...base, clients: { claude: { lastSeen: now - 1000 } }, bridgeVersion: 2 }), false, 'an outdated extension');
    assert.equal(iaPrete(null), false);
  });
  test('Google Antigravity: the same states, its own client kind', () => {
    const lvl = (g, clients = {}) => connectionTexts({ ...base, antigravity: g, clients }, tr).antigravity.level;
    assert.equal(lvl({ installed: false, configured: false }), 'missing');
    assert.equal(lvl({ installed: true, configured: true }), 'installed');
    assert.equal(lvl({ installed: true, configured: true }, { antigravity: { lastSeen: now - 1000 } }), 'connected');
    assert.equal(lvl({ installed: true, configured: true }, { gemini: { lastSeen: now - 1000 } }), 'installed', 'Gemini CLI seen is not Antigravity');
  });
  test('Gemini CLI: missing, not added, added, connected', () => {
    const lvl = (g, clients = {}) => connectionTexts({ ...base, gemini: g, clients }, tr).gemini.level;
    assert.equal(lvl({ installed: false, configured: false }), 'missing');
    assert.equal(lvl({ installed: true, configured: false }), 'none');
    assert.equal(lvl({ installed: true, configured: true }), 'installed');
    assert.equal(lvl({ installed: true, configured: true }, { gemini: { lastSeen: now - 1000 } }), 'connected');
  });
});

/** Runs the bridge with `messages` on stdin; resolves to the JSON lines it wrote on stdout. */
function runBridge(file, messages){
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [new URL('../electron/mcp-bridge.js', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), file]);
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('error', reject);
    p.on('close', () => resolve(out.split('\n').filter(Boolean).map(l => JSON.parse(l))));
    for (const m of messages) p.stdin.write(`${typeof m === 'string' ? m : JSON.stringify(m)}\n`);
    setTimeout(() => p.stdin.end(), 400);
  });
}

describe('MCP, the bridge with Storyboarder closed', () => {
  test('the client still connects (initialize, tools/list from mcp.json); a tool call says to open Storyboarder', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sb-mcp-'));
    const file = join(dir, 'mcp.json');
    // A port nobody listens on.
    writeFileSync(file, JSON.stringify({ port: 9, token: 'x'.repeat(48), tools: [{ name: 'list_scenes' }] }));
    const lines = await runBridge(file, [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_scenes' } },
      'not json',
    ]);
    const by = (id) => lines.find(l => l.id === id);
    assert.equal(by(1).result.protocolVersion, '2025-06-18');
    assert.deepEqual(by(2).result.tools, [{ name: 'list_scenes' }]);
    assert.equal(by(3).result.isError, true);
    assert.match(by(3).result.content[0].text, /open Storyboarder/);
    assert.equal(lines.find(l => l.id === null).error.code, -32700);
  });
});

describe('MCP, the Claude Desktop extension (.mcpb)', () => {
  const { buildBundle, manifestOf } = require('../electron/mcp-bundle.js');
  const { fichiersDuZip } = require('../electron/bibliotheque/zip-lecture.js');
  const bridgePath = new URL('../electron/mcp-bridge.js', import.meta.url);
  const iconPath = new URL('../assets/icone/storyboarder-bd-512.png', import.meta.url);
  const archive = buildBundle({ version: '1.17.39', mcpJsonPath: 'C:\\Users\\u\\AppData\\Roaming\\Storyboarder BD\\mcp.json',
    bridgePath, iconPath, tools: [{ name: 'list_scenes', description: 'The Scenes', inputSchema: {} }] });
  const files = fichiersDuZip(archive);
  const byName = (n) => files.get(n);
  test('a zip a reader opens: the manifest, the bridge as is, the icon', () => {
    assert.deepEqual([...files.keys()].sort(), ['icon.png', 'manifest.json', 'server/index.js']);
    assert.ok(byName('server/index.js').equals(readFileSync(bridgePath)));
    assert.ok(byName('icon.png').equals(readFileSync(iconPath)));
  });
  test('the manifest: the bridge started by Claude Desktop\'s Node, with this computer\'s mcp.json', () => {
    const m = JSON.parse(byName('manifest.json').toString('utf8'));
    assert.equal(m.manifest_version, '0.3');
    assert.equal(m.name, 'storyboarder');
    assert.equal(m.version, '1.17.39');
    assert.equal(m.server.type, 'node');
    assert.equal(m.server.entry_point, 'server/index.js');
    assert.deepEqual(m.server.mcp_config.args, ['${__dirname}/server/index.js', 'C:\\Users\\u\\AppData\\Roaming\\Storyboarder BD\\mcp.json']);
    assert.deepEqual(m.tools, [{ name: 'list_scenes', description: 'The Scenes' }]);
    assert.ok(m.author.name && m.description);
  });
  test('a version that is not semver falls back (the manifest requires one)', () => {
    assert.equal(manifestOf({ version: 'dev', mcpJsonPath: 'x' }).version, '1.0.0');
  });
});
