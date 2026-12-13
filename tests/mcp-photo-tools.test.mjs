/**
 * tests/mcp-photo-tools.test.mjs: `place_photos` on a real Scene (Eguisheim laid as an import lays it,
 * tests/fixtures/osm-eguisheim.json, © OpenStreetMap contributors, ODbL), through stand-ins for what the window gives
 * (the Panoramax photos of the zone, the picture of a photo). The decisions are in tests/street-photos.test.mjs.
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
const { readBuilding, surroundingsOf } = await import('../src/building-reading.js');
const { estUnBatimentPlace } = await import('../src/batiment-element.js');
const { projector, zoneBbox } = await import('../src/geo-local.js');
const { facadesToPhotograph, nextFacadeView, outlinesNear } = await import('../src/street-photos.js');

const call = (tools, name, args) => handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { tools, serverInfo: { name: 'storyboarder', version: 't' } });

describe('MCP, place_photos on a real Scene', () => {
  const village = JSON.parse(readFileSync(new URL('./fixtures/osm-eguisheim.json', import.meta.url), 'utf8'));
  const centre = { lat: (village.bbox.sud + village.bbox.nord) / 2, lon: (village.bbox.ouest + village.bbox.est) / 2 };
  let n = 0;
  const content = sceneContentOf(translateOsm(village, { centre, halfSize: 100 }), { panelId: 'P', newId: () => `rp${++n}` });
  const scene = createScene();
  scene.name = 'Eguisheim';
  const { panel } = layRealPlace(scene, { ...content, elements: [] }, { halfSize: 100, newObject: () => null });
  panel.lieu = { lat: centre.lat, lon: centre.lon, size_m: 200, detail: 'detailed', country: 'fr' };
  const objects = scene.pages[0].objects;
  const buildings = objects.filter(estUnBatimentPlace);
  const { toGeo } = projector(centre);

  /** A Panoramax photo (as the main process lists them) at (x, z) metres from the Scene's centre. */
  const listed = (id, x, z, extra = {}) => ({ id, ...toGeo({ x, z }), yaw: 0, fov: 360, pitch: 0, roll: 0, url: `https://pics.example/${id}.jpg`, license: 'CC-BY-SA-4.0', instance: 'osm-fr', date: '2024-05-01T10:00:00Z', ...extra });

  /** Stand-in deps: records what the tool asked for. */
  function setup(photos, { fail = new Set(), error = null, scenes = [scene] } = {}){
    const log = { bboxes: [], views: [] };
    const deps = {
      scenes: () => scenes,
      streetPhotos: async (bbox) => { log.bboxes.push(bbox); return error ? { error } : { photos }; },
      photoView: async (photo, camera) => {
        log.views.push({ id: photo.id, camera });
        if (fail.has(photo.id)) return null;
        return { data: 'AAAA' + photo.id, mimeType: 'image/jpeg' };
      },
    };
    return { tools: makeTools(deps), log };
  }
  const run = async (tools, args) => (await call(tools, 'place_photos', { scene_id: scene.id, ...args })).result;
  const texts = (r) => r.content.filter(c => c.type === 'text').map(c => c.text);
  const images = (r) => r.content.filter(c => c.type === 'image');

  /** A building and a facade a photo `away` metres in front of it sees, found by the same bestView the import uses. */
  function viewable(away = 9){
    for (const o of buildings) {
      const reading = readBuilding(o, surroundingsOf(objects, o.id, estUnBatimentPlace));
      for (const f of facadesToPhotograph(reading).facades) {
        const out = { x: f.mid.x + f.normal.x * away, z: f.mid.z + f.normal.z * away };
        const p = { id: 'front', x: out.x, z: out.z, yaw: 0, fov: 360 };
        const v = nextFacadeView([f], [p], outlinesNear(surroundingsOf(objects, o.id, estUnBatimentPlace), f.mid));
        if (v) return { o, facade: f.id, out, reading };
      }
    }
    throw new Error(`no building of the village has a facade a photo ${away} m away can see`);
  }
  const { o: target, facade: targetFacade, out: front } = viewable();

  test('the tool is listed after read_building, with a closed schema', () => {
    const { tools } = setup([]);
    const names = tools.map(t => t.name);
    assert.equal(names[names.indexOf('read_building') + 1], 'place_photos');
    const t = tools.find(x => x.name === 'place_photos');
    assert.equal(t.inputSchema.additionalProperties, false);
    assert.deepEqual(t.inputSchema.required, ['scene_id']);
    assert.equal(t.inputSchema.properties.max_photos.maximum, 4);
  });

  test('a Scene that is not from a real place: a sentence that says so and what to do, not an error; the network is not asked', async () => {
    const plain = createScene(); plain.name = 'Studio';
    const { tools, log } = setup([listed('a', 0, 0)], { scenes: [plain] });
    const r = (await call(tools, 'place_photos', { scene_id: plain.id, near: { x: 0, z: 0 } })).result;
    assert.ok(!r.isError);
    assert.match(texts(r)[0], /not made from a real place/);
    assert.match(texts(r)[0], /create_scene_from_place/);
    assert.equal(r.structuredContent.reason, 'not_a_real_place');
    assert.deepEqual(r.structuredContent.photos, []);
    assert.equal(images(r).length, 0);
    assert.equal(log.bboxes.length, 0);
  });

  test('near a point: the photos asked for the whole zone, as the import does; the nearest first, three by default, 12 m apart; each looking at the point', async () => {
    const photos = [listed('p0', 5, 0), listed('p1', 8, 0), listed('p2', 5, 20), listed('p3', -20, 0), listed('p4', 25, 25), listed('far', 90, 90)];
    const { tools, log } = setup(photos);
    const r = await run(tools, { near: { x: 0, z: 0, radius_m: 50 } });
    assert.ok(!r.isError);
    assert.deepEqual(log.bboxes, [zoneBbox({ lat: centre.lat, lon: centre.lon }, 100)]);
    assert.deepEqual(r.structuredContent.photos.map(p => p.photo_id), ['p0', 'p3', 'p2'], 'by distance (5, 20, 20.6 m); p1 is 3 m from p0; three by default');
    assert.equal(images(r).length, 3);
    assert.deepEqual(log.views.map(v => v.id), ['p0', 'p3', 'p2']);
    // p0 is 5 m from the point: under 6 m it keeps its own direction (north); p3 (west of it) looks east, p2 (20 m south) looks north, a little west.
    assert.equal(log.views[0].camera.yaw, 0);
    assert.equal(log.views[1].camera.yaw, 90);
    assert.equal(log.views[2].camera.yaw, 346);
  });

  test('each picture comes with where it was taken from, the arguments of scene_preview\'s from, its date and its Panoramax credit', async () => {
    const { tools } = setup([listed('p0', 12, -8, { yaw: 30, date: '2023-11-03T08:00:00Z' })]);
    const r = await run(tools, { near: { x: 0, z: 0 }, max_photos: 1 });
    const p = r.structuredContent.photos[0];
    assert.deepEqual(p.taken_at, { x: 12, z: -8 });
    assert.equal(p.date, '2023-11-03');
    assert.equal(p.licence, 'CC-BY-SA-4.0'); assert.equal(p.instance, 'osm-fr');
    assert.equal(p.credit, 'Street photos: Panoramax (osm-fr, CC-BY-SA-4.0)');
    assert.equal(p.kind, '360');
    const from = p.compare_with.scene_preview.from;
    assert.equal(from.x, 12); assert.equal(from.z, -8); assert.equal(from.eye_height, 2.5);
    assert.ok(from.facing >= 0 && from.facing < 360 && from.field >= 15 && from.field <= 110);
    // The text under the picture says it too, so that the credit is WITH the image.
    assert.equal(r.content[0].type, 'image'); assert.equal(r.content[0].data, 'AAAAp0'); assert.equal(r.content[0].mimeType, 'image/jpeg');
    assert.match(r.content[1].text, /\(12, -8\)/); assert.match(r.content[1].text, /2023-11-03/);
    assert.match(r.content[1].text, /Credit: Street photos: Panoramax \(osm-fr, CC-BY-SA-4\.0\)/);
    assert.ok(r.content[1].text.includes(JSON.stringify(from)), 'the from to give scene_preview, verbatim');
    // scene_preview accepts exactly that.
    const preview = makeTools({ scenes: () => [scene], preview: async () => ({ data: 'B', mimeType: 'image/jpeg' }) });
    const seen = (await call(preview, 'scene_preview', { scene_id: scene.id, from })).result;
    assert.ok(!seen.isError, JSON.stringify(seen.content));
  });

  test('a photo without a known date says so; the date is never invented', async () => {
    const { tools } = setup([listed('p0', 12, -8, { date: '' })]);
    const r = await run(tools, { near: { x: 0, z: 0 }, max_photos: 1 });
    assert.equal(r.structuredContent.photos[0].date, null);
    assert.match(r.content[1].text, /date unknown/);
  });

  test('at most four pictures, and fewer when asked; the schema refuses more', async () => {
    const photos = Array.from({ length: 8 }, (_, i) => listed(`p${i}`, i * 13, 0));
    const { tools } = setup(photos);
    assert.equal(images(await run(tools, { near: { x: 40, z: 0, radius_m: 150 }, max_photos: 4 })).length, 4);
    assert.equal(images(await run(tools, { near: { x: 40, z: 0, radius_m: 150 }, max_photos: 2 })).length, 2);
    const tooMany = await run(tools, { near: { x: 40, z: 0 }, max_photos: 5 });
    assert.equal(tooMany.isError, true); assert.match(texts(tooMany)[0], /max_photos: must be at most 4/);
    const radius = await run(tools, { near: { x: 40, z: 0, radius_m: 500 } });
    assert.equal(radius.isError, true); assert.match(texts(radius)[0], /radius_m: must be at most 150/);
  });

  test('a point with no photo near: a sentence with the nearest photo\'s place and what to call next, not an error', async () => {
    const { tools } = setup([listed('p0', 90, 0), listed('p1', 60, 60)]);
    const r = await run(tools, { near: { x: -80, z: 0 } });
    assert.ok(!r.isError);
    assert.match(texts(r)[0], /within 40 m of \(-80, 0\)/);
    assert.match(texts(r)[0], /nearest is 140 m away, at \(90, 0\)|nearest is 1\d\d m away/);
    assert.match(texts(r)[0], /call again with near at that place\./, 'farther than the longest radius: only a new point helps');
    const closer = await run(setup([listed('p0', 90, 0)]).tools, { near: { x: 0, z: 0 } });
    assert.match(texts(closer)[0], /nearest is 90 m away.*or with radius_m 90\./);
    assert.equal(r.structuredContent.reason, 'no_photo_near');
    assert.equal(images(r).length, 0);
  });

  test('a zone nobody photographed: a sentence', async () => {
    const { tools } = setup([]);
    const r = await run(tools, { near: { x: 0, z: 0 } });
    assert.ok(!r.isError);
    assert.match(texts(r)[0], /No street photo \(Panoramax\) exists/);
    assert.equal(r.structuredContent.reason, 'no_photo_in_zone');
  });

  test('Panoramax unreachable: an error that says to try again', async () => {
    const { tools } = setup([], { error: 'network' });
    const r = await run(tools, { near: { x: 0, z: 0 } });
    assert.equal(r.isError, true);
    assert.match(texts(r)[0], /could not be fetched \(network\)\. Try again/);
  });

  test('a picture that does not download is passed over: the next photo is given; all failing: a sentence', async () => {
    const photos = [listed('a', 5, 0), listed('b', 6, 20), listed('c', 7, -20)];
    const { tools, log } = setup(photos, { fail: new Set(['a']) });
    const r = await run(tools, { near: { x: 0, z: 0 }, max_photos: 2 });
    assert.deepEqual(r.structuredContent.photos.map(p => p.photo_id), ['b', 'c']);
    assert.deepEqual(log.views.map(v => v.id), ['a', 'b', 'c']);
    const all = setup(photos, { fail: new Set(['a', 'b', 'c']) });
    const none = await run(all.tools, { near: { x: 0, z: 0 } });
    assert.ok(!none.isError);
    assert.match(texts(none)[0], /could not be downloaded \(3 tried\)/);
    assert.equal(none.structuredContent.reason, 'pictures_unavailable');
  });

  test('fewer pictures than asked: said, with why', async () => {
    const { tools } = setup([listed('a', 5, 0), listed('b', 7, 0)]);
    const r = await run(tools, { near: { x: 0, z: 0 }, max_photos: 3 });
    assert.equal(images(r).length, 1);
    assert.match(texts(r).at(-1), /Only 1 of 3 asked/);
  });

  test('the camera a picture was really drawn with (a flat photo brought inside its field) is the one reported', async () => {
    const deps = {
      scenes: () => [scene], streetPhotos: async () => ({ photos: [listed('f', 5, 0, { yaw: 90, fov: 60 })] }),
      photoView: async () => ({ data: 'AAAA', mimeType: 'image/jpeg', camera: { yaw: 95, pitch: 0, field: 55 } }),
    };
    const r = (await call(makeTools(deps), 'place_photos', { scene_id: scene.id, near: { x: 30, z: 0 } })).result;
    const from = r.structuredContent.photos[0].compare_with.scene_preview.from;
    assert.equal(from.facing, 95); assert.equal(from.field, 55);
    assert.equal(r.structuredContent.photos[0].kind, 'flat');
  });

  test('the photos of a zone are asked once, then kept: the AI asks several times in a row', async () => {
    let now = 1000;
    const log = { n: 0 };
    const deps = { scenes: () => [scene], now: () => now, streetPhotos: async () => { log.n++; return { photos: [listed('a', 5, 0)] }; }, photoView: async () => ({ data: 'AAAA' }) };
    const tools = makeTools(deps);
    await call(tools, 'place_photos', { scene_id: scene.id, near: { x: 0, z: 0 } });
    await call(tools, 'place_photos', { scene_id: scene.id, near: { x: 1, z: 0 } });
    assert.equal(log.n, 1);
    now += 11 * 60 * 1000;
    await call(tools, 'place_photos', { scene_id: scene.id, near: { x: 2, z: 0 } });
    assert.equal(log.n, 2, 'asked again after ten minutes');
  });

  test('a failure to fetch is not kept: the next call asks again', async () => {
    let calls = 0;
    const deps = { scenes: () => [scene], streetPhotos: async () => (++calls === 1 ? { error: 'network' } : { photos: [listed('a', 5, 0)] }), photoView: async () => ({ data: 'AAAA' }) };
    const tools = makeTools(deps);
    assert.equal((await call(tools, 'place_photos', { scene_id: scene.id, near: { x: 0, z: 0 } })).result.isError, true);
    assert.equal(images((await call(tools, 'place_photos', { scene_id: scene.id, near: { x: 0, z: 0 } })).result).length, 1);
  });

  test('a building: the photo that sees its facade best, cut to the facade; where it was taken from and the facade it shows', async () => {
    const { tools, log } = setup([listed('front', front.x, front.z), listed('behind', -90, 90)]);
    const r = await run(tools, { building_id: target.id });
    assert.ok(!r.isError, texts(r)[0]);
    const p = r.structuredContent.photos[0];
    assert.equal(p.photo_id, 'front');
    assert.equal(p.building_id, target.id);
    assert.ok(/^f\d+$/.test(p.facade_id));
    assert.equal(images(r).length, 1, 'one for a building by default');
    // The view is turned toward the building, and its whole facade is held.
    const cam = log.views[0].camera;
    const bearing = (Math.atan2(target.wxFloor - front.x, -(target.wzFloor - front.z)) * 180 / Math.PI + 360) % 360;
    const off = Math.abs(((cam.yaw - bearing + 540) % 360) - 180);
    assert.ok(off < 75, `the view looks toward the building (${cam.yaw}° vs ${Math.round(bearing)}°)`);
    assert.equal(typeof p.whole_facade, 'boolean');
    assert.match(texts(r)[0], new RegExp(`facade ${p.facade_id} of ${target.id}`));
    assert.match(texts(r)[0], /Credit: Street photos: Panoramax/);
  });

  test('a facade by its id: only that facade is looked at; the photo is the one that sees it', async () => {
    const { tools, log } = setup([listed('front', front.x, front.z)]);
    const r = await run(tools, { building_id: target.id, facade_id: targetFacade });
    assert.ok(!r.isError, texts(r)[0]);
    assert.equal(r.structuredContent.photos[0].facade_id, targetFacade);
    assert.equal(log.views.length, 1);
  });

  test('a facade nobody photographed: a sentence with the nearest photo and what to try, not an error', async () => {
    const reading = readBuilding(target, surroundingsOf(objects, target.id, estUnBatimentPlace));
    const other = reading.facades.find(f => f.id !== targetFacade && f.length_m >= 3);
    const { tools, log } = setup([listed('front', front.x, front.z)]);
    // The photo stands in front of targetFacade; ask for another facade it cannot see.
    const r = await run(tools, { building_id: target.id, facade_id: other.id });
    assert.ok(!r.isError, texts(r)[0]);
    assert.match(texts(r)[0], new RegExp(`No street photo sees facade ${other.id} of building ${target.id}`));
    assert.match(texts(r)[0], /4 to 35 m/);
    assert.match(texts(r)[0], /near/);
    assert.equal(r.structuredContent.reason, 'facade_not_photographed');
    assert.equal(images(r).length, 0);
    assert.equal(log.views.length, 0, 'no picture was made for a photo that does not see it');
  });

  test('two pictures of a building come from places 12 m apart', async () => {
    const f = facadesToPhotograph(readBuilding(target, surroundingsOf(objects, target.id, estUnBatimentPlace)), targetFacade).facades[0];
    const side = { x: -f.normal.z, z: f.normal.x };
    const photos = [listed('a', front.x, front.z), listed('a2', front.x + side.x * 3, front.z + side.z * 3), listed('b', front.x + side.x * 14, front.z + side.z * 14)];
    const { tools } = setup(photos);
    const r = await run(tools, { building_id: target.id, facade_id: targetFacade, max_photos: 2 });
    const ids = r.structuredContent.photos.map(p => p.photo_id);
    assert.deepEqual(ids, ['a', 'b'], 'the same photo is not given twice, nor one 3 m from it');
    assert.equal(images(r).length, 2);
  });

  test('a building across the sight line hides the facade: no photo, whatever its distance', async () => {
    const { o: seen, facade: seenFacade, out: far } = viewable(24);
    const small = buildings.filter(o => o !== seen).sort((p, q) => (p.batiment.murs || []).length - (q.batiment.murs || []).length)[0];
    const reading = readBuilding(seen, surroundingsOf(objects, seen.id, estUnBatimentPlace));
    const f = reading.facades.find(x => x.id === seenFacade);
    const blocker = structuredClone(small);
    blocker.id = 'blocker';
    // Its middle on the line between the photo (24 m out) and the facade's middle, 10 m from the wall.
    const nx = Math.sin(f.faces_degrees * Math.PI / 180), nz = -Math.cos(f.faces_degrees * Math.PI / 180);
    blocker.wxFloor = f.centre.x + nx * 10; blocker.wzFloor = f.centre.z + nz * 10;
    const { tools } = setup([listed('far', far.x, far.z)]);
    assert.equal(images(await run(tools, { building_id: seen.id, facade_id: seenFacade })).length, 1, 'seen before the blocker stands there');
    objects.push(blocker);
    try {
      const r = await run(tools, { building_id: seen.id, facade_id: seenFacade });
      assert.ok(!r.isError);
      assert.equal(r.structuredContent.reason, 'facade_not_photographed');
      assert.equal(images(r).length, 0);
    } finally { objects.splice(objects.indexOf(blocker), 1); }
  });

  test('refused: both a building and a point, neither, a facade without its building, an unknown building, not a building, an unknown facade, an unknown Scene', async () => {
    const { tools } = setup([listed('a', 5, 0)]);
    const both = await run(tools, { building_id: target.id, near: { x: 0, z: 0 } });
    assert.equal(both.isError, true); assert.match(texts(both)[0], /not both/);
    const neither = await run(tools, {});
    assert.equal(neither.isError, true); assert.match(texts(neither)[0], /building_id.*near/);
    const orphan = await run(tools, { facade_id: 'f0' });
    assert.equal(orphan.isError, true); assert.match(texts(orphan)[0], /facade_id needs building_id/);
    const unknown = await run(tools, { building_id: 'nope' });
    assert.equal(unknown.isError, true); assert.match(texts(unknown)[0], /read_scene/);
    const thing = objects.find(o => o.type === 'objet3d' && !estUnBatimentPlace(o));
    if (thing) { const r = await run(tools, { building_id: thing.id }); assert.equal(r.isError, true); assert.match(texts(r)[0], /is not a building/); }
    const facade = await run(tools, { building_id: target.id, facade_id: 'f99' });
    assert.equal(facade.isError, true); assert.match(texts(facade)[0], /no facade "f99" \(its facades: f0/);
    assert.match(texts((await call(tools, 'place_photos', { scene_id: 'zz', near: { x: 0, z: 0 } })).result)[0], /list_scenes/);
    const bad = await run(tools, { near: { x: 'a', z: 0 } });
    assert.equal(bad.isError, true);
  });

  test('an answer of four pictures stays small (stand-in pictures: the size of the text around them)', async () => {
    const photos = Array.from({ length: 6 }, (_, i) => listed(`p${i}`, i * 13, 0));
    const { tools } = setup(photos);
    const r = await run(tools, { near: { x: 30, z: 0, radius_m: 150 }, max_photos: 4 });
    const text = JSON.stringify(r.content.filter(c => c.type === 'text')) + JSON.stringify(r.structuredContent);
    assert.ok(text.length < 8000, `${text.length} characters of words`);
  });

  test('without the window\'s photo functions (a stand-in without them): said, not a crash', async () => {
    const tools = makeTools({ scenes: () => [scene] });
    const r = await run(tools, { near: { x: 0, z: 0 } });
    assert.equal(r.isError, true); assert.match(texts(r)[0], /not available/);
  });
});
