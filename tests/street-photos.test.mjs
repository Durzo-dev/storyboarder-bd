/**
 * tests/street-photos.test.mjs: the street photos an AI is shown (src/street-photos.js: which photos, in which order, how
 * many, the view each is cut to) and how a photo is redrawn as a camera asks (src/street-photo-view.js), on synthetic
 * photos whose pictures say where each pixel comes from.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { projector, zoneBbox } from '../src/geo-local.js';
import { PHOTOS, photosInScene, photoCredit, photoDay, facadesToPhotograph, eavesOfReading, nextFacadeView, nextPhotoAround, nearestPhoto,
  outlinesNear, cameraOnFacade, cameraToward, previewArguments } from '../src/street-photos.js';
import { renderView, fitToPhoto, VIEW_SIZE, VIEW_FIELD } from '../src/street-photo-view.js';

const photo = (id, x, z, extra = {}) => ({ id, x, z, yaw: 0, fov: 360, license: 'CC-BY-SA-4.0', instance: 'osm-fr', date: '2024-05-01T10:00:00Z', ...extra });

describe('the photos in the Scene\'s frame, their credit and day', () => {
  test('a photo is placed in metres from the centre, x east and z south', () => {
    const centre = { lat: 47.32, lon: 5.04 };
    const { toGeo } = projector(centre);
    const g = toGeo({ x: 30, z: -20 });
    const [p] = photosInScene([{ id: 'a', lat: g.lat, lon: g.lon, yaw: 10 }], centre);
    assert.ok(Math.abs(p.x - 30) < 1e-6 && Math.abs(p.z + 20) < 1e-6);
    assert.equal(p.yaw, 10);
  });
  test('the zone box is the one the import asks its sources for', () => {
    const centre = { lat: 47.3215, lon: 5.0415 };
    const { toGeo } = projector(centre);
    const nw = toGeo({ x: -75, z: -75 }), se = toGeo({ x: 75, z: 75 });
    assert.deepEqual(zoneBbox(centre, 75), { south: se.lat, west: nw.lon, north: nw.lat, east: se.lon });
    const b = zoneBbox(centre, 75);
    assert.ok(b.north > b.south && b.east > b.west);
  });
  test('the credit is the Scene\'s own line, in both languages, with the instance and the licence', () => {
    const c = photoCredit(photo('a', 0, 0));
    assert.equal(c.en, 'Street photos: Panoramax (osm-fr, CC-BY-SA-4.0)');
    assert.equal(c.fr, 'Photos de rue : Panoramax (osm-fr, CC-BY-SA-4.0)');
  });
  test('the day is the date\'s first ten characters; an unknown date is null, not a made-up one', () => {
    assert.equal(photoDay(photo('a', 0, 0)), '2024-05-01');
    assert.equal(photoDay({ date: '' }), null);
    assert.equal(photoDay({}), null);
    assert.equal(photoDay({ date: 'yesterday' }), null);
  });
});

describe('the facades of a building that may be photographed', () => {
  const facade = (id, extra = {}) => ({ id, length_m: 10, faces_degrees: 90, centre: { x: 5, z: 0 }, ends: { left: { x: 5, z: 5 }, right: { x: 5, z: -5 } }, looks_at: { kind: 'zone' }, ...extra });
  const reading = { facades: [facade('f0'), facade('f1', { looks_at: { kind: 'party_wall' } }), facade('f2', { looks_at: { kind: 'courtyard' } }), facade('f3', { length_m: 2.5 }), facade('f4', { looks_at: { kind: 'open_ground' } })] };
  test('without an id: the long ones that look at something; a party wall, a courtyard\'s and a short wall are left out', () => {
    assert.deepEqual(facadesToPhotograph(reading).facades.map(f => f.id), ['f0', 'f4']);
  });
  test('with an id: that facade, whatever it looks at or its length', () => {
    assert.deepEqual(facadesToPhotograph(reading, 'f1').facades.map(f => f.id), ['f1']);
    assert.deepEqual(facadesToPhotograph(reading, 'f3').facades.map(f => f.id), ['f3']);
  });
  test('an id that is not one: the ids there are', () => {
    assert.deepEqual(facadesToPhotograph(reading, 'f9'), { unknown: ['f0', 'f1', 'f2', 'f3', 'f4'] });
  });
  test('the facade takes bestView\'s shape: its outward normal from the compass (east: +x), its ends and middle', () => {
    const [f] = facadesToPhotograph(reading, 'f0').facades;
    assert.ok(Math.abs(f.normal.x - 1) < 1e-9 && Math.abs(f.normal.z) < 1e-9);
    const south = facadesToPhotograph({ facades: [facade('s', { faces_degrees: 180 })] }, 's').facades[0];
    assert.ok(Math.abs(south.normal.z - 1) < 1e-9, 'south is +z');
    assert.deepEqual(f.a, { x: 5, z: 5 }); assert.deepEqual(f.b, { x: 5, z: -5 }); assert.deepEqual(f.mid, { x: 5, z: 0 });
    assert.equal(f.length, 10);
  });
  test('the eaves are the top of the tallest level (a basement\'s top is the ground)', () => {
    assert.equal(eavesOfReading({ levels: [{ index: -1, elevation_m: -3, height_m: 3 }, { index: 0, elevation_m: 0, height_m: 3 }, { index: 1, elevation_m: 3.2, height_m: 2.8 }] }), 6);
    assert.equal(eavesOfReading({ levels: [] }), 0);
  });
});

describe('which photo, in which order', () => {
  // A 10 m wide wall facing east at x = 0 (normal +x), a camera east of it sees it.
  const wall = [{ id: 'f0', a: { x: 0, z: 5 }, b: { x: 0, z: -5 }, mid: { x: 0, z: 0 }, normal: { x: 1, z: 0 }, length: 10 }];
  test('the nearest photo that sees the wall squarely wins (bestView): 8 m before 20 m; 360 photos only differ by 3 m', () => {
    const photos = [photo('far', 20, 0), photo('near', 8, 0)];
    assert.equal(nextFacadeView(wall, photos, []).photo.id, 'near');
  });
  test('a photo behind the wall, too close, too far, or with a building across the sight line: none', () => {
    assert.equal(nextFacadeView(wall, [photo('behind', -10, 0)], []), null);
    assert.equal(nextFacadeView(wall, [photo('close', 2, 0)], []), null);
    assert.equal(nextFacadeView(wall, [photo('far', 40, 0)], []), null);
    const between = [[{ x: 4, z: 3 }, { x: 4, z: -3 }, { x: 6, z: -3 }, { x: 6, z: 3 }]];
    assert.equal(nextFacadeView(wall, [photo('p', 12, 0)], between), null);
    assert.ok(nextFacadeView(wall, [photo('p', 12, 0)], []));
  });
  test('a photo that failed is passed over; one within 12 m of a photo already given is too; one 12 m away is not', () => {
    const photos = [photo('a', 8, 0), photo('b', 8, 3), photo('c', 8, 14)];
    assert.equal(nextFacadeView(wall, photos, [], { exclude: new Set(['a']) }).photo.id, 'b');
    const first = photos[0];
    assert.equal(nextFacadeView(wall, photos, [], { chosen: [first] }).photo.id, 'c', 'b is 3 m from a');
    assert.equal(nextFacadeView(wall, [photo('d', 8, 12)], [], { chosen: [first] }).photo.id, 'd', '12 m is far enough');
    assert.equal(nextFacadeView(wall, [photo('e', 8, 11.9)], [], { chosen: [first] }), null);
  });
  test('around a point: the nearest within the radius first; a tie goes to the more recent; the radius is a limit', () => {
    const photos = [photo('b', 10, 0, { date: '2022-01-01T00:00:00Z' }), photo('a', 5, 0), photo('c', 0, 10, { date: '2024-09-09T00:00:00Z' }), photo('z', 50, 0)];
    const first = nextPhotoAround(photos, { x: 0, z: 0 }, 30);
    assert.equal(first.photo.id, 'a'); assert.equal(first.distance, 5);
    const tie = nextPhotoAround(photos.filter(p => p.id !== 'a'), { x: 0, z: 0 }, 30);
    assert.equal(tie.photo.id, 'c', 'b and c are 10 m away: the 2024 one');
    assert.equal(nextPhotoAround(photos, { x: 0, z: 0 }, 4), null);
    assert.equal(nextPhotoAround(photos, { x: 0, z: 0 }, 10).photo.id, 'a', 'the radius includes its edge');
    assert.equal(nextPhotoAround([photo('e', 30, 0)], { x: 0, z: 0 }, 30).photo.id, 'e');
  });
  test('around a point: the order is by distance and the photos given stand 12 m apart; a failed one is skipped', () => {
    const photos = [photo('p0', 3, 0), photo('p1', 5, 0), photo('p2', 3, 14), photo('p3', 3, -30)];
    const chosen = [];
    for (let k = 0; k < 4; k++) {
      const n = nextPhotoAround(photos, { x: 0, z: 0 }, 60, { chosen });
      if (!n) break;
      chosen.push(n.photo);
    }
    assert.deepEqual(chosen.map(p => p.id), ['p0', 'p2', 'p3']);
    assert.equal(nextPhotoAround(photos, { x: 0, z: 0 }, 60, { exclude: new Set(['p0']) }).photo.id, 'p1');
  });
  test('the nearest photo whatever the radius, to tell the AI where to look', () => {
    assert.equal(nearestPhoto([photo('a', 300, 0), photo('b', 90, 0)], { x: 0, z: 0 }).distance, 90);
    assert.equal(nearestPhoto([], { x: 0, z: 0 }), null);
  });
  test('the outlines that may hide a wall: the buildings whose box is within 60 m of its middle', () => {
    const around = { buildings: [{ box: { x0: 10, x1: 20, z0: 0, z1: 10 }, rings: [[1]] }, { box: { x0: 200, x1: 210, z0: 0, z1: 10 }, rings: [[2]] }, { box: { x0: 0, x1: 5, z0: 66, z1: 70 }, rings: [[3]] }] };
    assert.deepEqual(outlinesNear(around, { x: 0, z: 0 }), [[1]]);
    assert.deepEqual(outlinesNear(around, { x: 0, z: 10 }), [[1], [3]]);
  });
});

/** Where a view's corners fall, in degrees of the photo's own frame, for a flat pinhole check independent of the renderer. */
function cornersOf(photoPos, facade, eaves, camera, aspect = 1.5){
  const tanH = Math.tan(camera.field / 2 * Math.PI / 180), tanV = tanH / aspect;
  const rad = Math.PI / 180;
  return [[facade.a, 0], [facade.b, 0], [facade.a, eaves + PHOTOS.aboveEaves], [facade.b, eaves + PHOTOS.aboveEaves]].map(([p, y]) => {
    const dx = p.x - photoPos.x, dz = p.z - photoPos.z, d = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, -dz) / rad;
    const rel = ((bearing - camera.yaw + 540) % 360) - 180;
    const el = Math.atan2(y - PHOTOS.eyeHeight, d) / rad;
    // Rotate by the camera's pitch.
    const a = rel * rad, e = el * rad, pitch = camera.pitch * rad;
    const fwd = Math.cos(e) * Math.cos(a), right = Math.cos(e) * Math.sin(a), up = Math.sin(e);
    const f2 = fwd * Math.cos(pitch) + up * Math.sin(pitch), u2 = -fwd * Math.sin(pitch) + up * Math.cos(pitch);
    return { u: right / f2 / tanH, v: u2 / f2 / tanV };
  });
}

describe('the view of a photo on a facade', () => {
  const facade = { id: 'f0', a: { x: -5, z: 0 }, b: { x: 5, z: 0 }, mid: { x: 0, z: 0 }, normal: { x: 0, z: 1 }, length: 10 };
  test('centred on the facade, all of it from its foot to above its eaves inside the picture, with a margin', () => {
    const p = photo('p', 0, 20);
    const cam = cameraOnFacade(p, facade, 6);
    assert.equal(cam.yaw, 0);
    assert.ok(cam.field >= VIEW_FIELD.min && cam.field <= VIEW_FIELD.max);
    assert.equal(cam.complete, true);
    for (const c of cornersOf(p, facade, 6, cam)) assert.ok(Math.abs(c.u) < 1 && Math.abs(c.v) < 1, JSON.stringify(c));
    // …and it is not a wasteful one: the facade fills most of the picture.
    const used = Math.max(...cornersOf(p, facade, 6, cam).flatMap(c => [Math.abs(c.u), Math.abs(c.v)]));
    assert.ok(used > 0.7 && used < 0.95, `the widest corner is at ${used.toFixed(2)} of the half picture: a margin is left`);
    // A flat, wide wall is limited across, a tall narrow one up: each keeps its margin.
    const wideWall = { ...facade, a: { x: -12, z: 0 }, b: { x: 12, z: 0 }, length: 24 };
    const q = photo('q', 0, 20), camWide = cameraOnFacade(q, wideWall, 3);
    const across = Math.max(...cornersOf(q, wideWall, 3, camWide).map(c => Math.abs(c.u)));
    assert.ok(across > 0.7 && across < 0.95, `across: ${across.toFixed(2)}`);
  });
  test('a facade seen from its side: the view turns toward the middle of what is seen, not the middle of the wall', () => {
    const p = photo('p', 0, 6);   // 6 m from the wall's middle, the wall 10 m long: from this close the ends are far round
    const cam = cameraOnFacade(p, { ...facade, a: { x: 0, z: 0 }, b: { x: 30, z: 0 }, mid: { x: 15, z: 0 }, length: 30 }, 6);
    // The ends are seen at 0° and 79°; the middle of the wall at 68°: the view is centred on the 39° between the ends.
    assert.ok(cam.yaw >= 38 && cam.yaw <= 41, `centred on what is seen: ${cam.yaw}`);
  });
  test('a facade wider than the widest field is cut to its middle, and says so; a flat photo is not asked for more than its own field', () => {
    const wide = cameraOnFacade(photo('p', 0, 6), { ...facade, a: { x: -40, z: 0 }, b: { x: 40, z: 0 }, length: 80 }, 6);
    assert.equal(wide.field, VIEW_FIELD.max); assert.equal(wide.complete, false);
    const flat = cameraOnFacade(photo('f', 0, 8, { fov: 70 }), { ...facade, a: { x: -20, z: 0 }, b: { x: 20, z: 0 }, length: 40 }, 6);
    assert.equal(flat.field, 70); assert.equal(flat.complete, false);
  });
  test('a tall narrow facade keeps its margin up and down', () => {
    const tall = { ...facade, a: { x: -2, z: 0 }, b: { x: 2, z: 0 }, length: 4 };
    const p = photo('t', 0, 12), cam = cameraOnFacade(p, tall, 20);
    const up = Math.max(...cornersOf(p, tall, 20, cam).map(c => Math.abs(c.v)));
    assert.ok(up > 0.7 && up < 0.95, `up: ${up.toFixed(2)}`);
  });
  test('a tall facade seen from near: the view looks up, the pitch is the middle of what is seen', () => {
    const cam = cameraOnFacade(photo('p', 0, 12), facade, 20);
    assert.ok(cam.pitch > 10 && cam.pitch < 40, `pitch ${cam.pitch}`);
    const level = cameraOnFacade(photo('p', 0, 12), facade, 2);
    assert.ok(Math.abs(level.pitch) < 10, `pitch ${level.pitch}`);
  });
  test('toward a point: a 360° photo looks at it, 80° wide; from under 6 m it keeps its own direction; a direction asked wins', () => {
    const p = photo('p', 0, 0, { yaw: 33 });
    assert.deepEqual(cameraToward(p, { x: 10, z: 0 }), { yaw: 90, pitch: 0, field: 80 });
    assert.deepEqual(cameraToward(p, { x: 0, z: -4 }), { yaw: 33, pitch: 0, field: 80 });
    assert.equal(cameraToward(p, { x: 10, z: 0 }, 270).yaw, 270);
    assert.equal(cameraToward(p, { x: 10, z: 0 }, -90).yaw, 270, 'a bearing is wrapped');
    assert.equal(cameraToward(p, { x: 0, z: 10 }).yaw, 180);
  });
  test('toward a point: a flat photo looks where it did, with its own field (110° at most)', () => {
    assert.deepEqual(cameraToward(photo('f', 0, 0, { yaw: 120, fov: 70 }), { x: 10, z: 0 }, 300), { yaw: 120, pitch: 0, field: 70 });
    assert.equal(cameraToward(photo('f', 0, 0, { yaw: 120, fov: 150 }), { x: 10, z: 0 }).field, VIEW_FIELD.max);
  });
  test('what scene_preview is asked: the same x, z, the eye height, the direction, the field, and the pitch DOWN (the camera\'s is up)', () => {
    const from = previewArguments(photo('p', 3.456, -7.891), { yaw: 120, pitch: 12, field: 60 });
    assert.deepEqual(from, { x: 3.5, z: -7.9, eye_height: PHOTOS.eyeHeight, facing: 120, pitch: -12, field: 60 });
    assert.equal(Object.is(previewArguments(photo('p', 0, 0), { yaw: 0, pitch: 0, field: 60 }).pitch, 0), true, 'no negative zero');
  });
});

/** A 360° picture whose colour says where each pixel is: red the column, green the row. */
function sphere(w = 360, h = 180){
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; data[o] = Math.floor(255 * x / (w - 1)); data[o + 1] = Math.floor(255 * y / (h - 1)); data[o + 2] = 0; data[o + 3] = 255; }
  return { data, width: w, height: h };
}
const SMALL = { width: 64, height: 48 };
const at = (img, i, j) => { const o = (j * img.width + i) * 4; return [img.data[o], img.data[o + 1], img.data[o + 2]]; };
const centre = (img) => at(img, img.width / 2, img.height / 2);

describe('a 360° photo redrawn as a camera asks', () => {
  const src = sphere();
  test('looking along the photo\'s own direction, level: the middle of the picture; a quarter turn east: a quarter of the way along', () => {
    const p = { yaw: 40, fov: 360 };
    const [r, g] = centre(renderView(src, p, { yaw: 40, pitch: 0, field: 90 }, SMALL));
    assert.ok(Math.abs(r - 127) < 4 && Math.abs(g - 127) < 4, `${r}, ${g}`);
    const [r2] = centre(renderView(src, p, { yaw: 130, pitch: 0, field: 90 }, SMALL));
    assert.ok(Math.abs(r2 - 191) < 4, `${r2}`);
    const [r3] = centre(renderView(src, p, { yaw: 310, pitch: 0, field: 90 }, SMALL));
    assert.ok(Math.abs(r3 - 64) < 4, `${r3}`);
  });
  test('the picture wraps behind the photo: looking opposite its direction is its edge, and it is continuous across it', () => {
    const p = { yaw: 0, fov: 360 };
    const img = renderView(src, p, { yaw: 180, pitch: 0, field: 60 }, SMALL);
    const left = at(img, 1, 24)[0], right = at(img, 62, 24)[0];
    assert.ok(left > 200 && right < 60, `${left} ${right}: the seam is crossed, the left side is the picture's far right`);
  });
  test('looking up 30°: the row is a third of the way down from the top; down: below the middle', () => {
    const p = { yaw: 0, fov: 360 };
    const [, up] = centre(renderView(src, p, { yaw: 0, pitch: 30, field: 90 }, SMALL));
    assert.ok(Math.abs(up - 255 * (0.5 - 30 / 180)) < 5, `${up}`);
    const [, down] = centre(renderView(src, p, { yaw: 0, pitch: -30, field: 90 }, SMALL));
    assert.ok(Math.abs(down - 255 * (0.5 + 30 / 180)) < 5, `${down}`);
  });
  test('the field is the width: a 90° view reaches 45° each side of its middle', () => {
    const img = renderView(src, { yaw: 0, fov: 360 }, { yaw: 0, pitch: 0, field: 90 }, SMALL);
    const left = at(img, 0, 24)[0], right = at(img, 63, 24)[0];
    // 45° either side of the middle: 0.375 and 0.625 of the width, as a pinhole puts the edge (tan 45° = 1: the edge is on the 45° ray).
    assert.ok(Math.abs(left - 255 * 0.375) < 6 && Math.abs(right - 255 * 0.625) < 6, `${left} ${right}`);
  });
  test('the camera\'s tilt is undone: a horizon that was 20° below the camera\'s middle is the middle row of a level view', () => {
    // The photo's own picture has its horizon 20° below the middle row (the camera looked 20° up): blue above, green below.
    const w = 360, h = 180, data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; const sky = y < h / 2 + 20; data[o] = 0; data[o + 1] = sky ? 0 : 255; data[o + 2] = sky ? 255 : 0; data[o + 3] = 255; }
    const tilted = { data, width: w, height: h };
    const big = { width: 64, height: 64 };
    const row = (img, j) => at(img, 32, j)[1];
    const fixed = renderView(tilted, { yaw: 0, fov: 360, pitch: 20 }, { yaw: 0, pitch: 0, field: 60 }, big);
    assert.equal(row(fixed, 28), 0, 'sky just above the middle');
    assert.equal(row(fixed, 36), 255, 'ground just below it');
    const notFixed = renderView(tilted, { yaw: 0, fov: 360 }, { yaw: 0, pitch: 0, field: 60 }, big);
    assert.equal(row(notFixed, 36), 0, 'without the tilt the horizon would stay 20° low');
  });
  test('the camera\'s roll is undone, both ways: a horizon level in the picture slopes in the level view, to opposite sides', () => {
    const w = 360, h = 180, data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; const sky = y < h / 2; data[o + 1] = sky ? 0 : 255; data[o + 3] = 255; }
    const flat = { data, width: w, height: h };
    const big = { width: 64, height: 64 };
    const edge = (img, i) => { for (let j = 0; j < 64; j++) if (at(img, i, j)[1] === 255) return j; return 64; };
    const a = renderView(flat, { yaw: 0, fov: 360, roll: 10 }, { yaw: 0, pitch: 0, field: 60 }, big);
    const b = renderView(flat, { yaw: 0, fov: 360, roll: -10 }, { yaw: 0, pitch: 0, field: 60 }, big);
    assert.ok(Math.abs(edge(a, 4) - edge(a, 59)) >= 10, `${edge(a, 4)} ${edge(a, 59)}`);
    assert.ok(Math.sign(edge(a, 4) - edge(a, 59)) === -Math.sign(edge(b, 4) - edge(b, 59)));
    const none = renderView(flat, { yaw: 0, fov: 360 }, { yaw: 0, pitch: 0, field: 60 }, big);
    assert.ok(Math.abs(edge(none, 4) - edge(none, 59)) <= 1);
  });
  test('the roll\'s direction: a level world seen by a camera rolled clockwise is made level again', () => {
    // The truth, from geometry alone: a camera rolled clockwise by R sees the world\'s up leaning left, (−sin R, cos R) across its right and up;
    // a direction is above the horizon when it points along it.
    const R = 10 * Math.PI / 180, w = 360, h = 180, data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = (x / w - 0.5) * 2 * Math.PI, e = (0.5 - y / h) * Math.PI;
      const sky = Math.sin(e) * Math.cos(R) - Math.cos(e) * Math.sin(a) * Math.sin(R) > 0;
      const o = (y * w + x) * 4; data[o + 1] = sky ? 0 : 255; data[o + 3] = 255;
    }
    const big = { width: 64, height: 64 };
    const edge = (img, i) => { for (let j = 0; j < 64; j++) if (at(img, i, j)[1] === 255) return j; return 64; };
    const level = renderView({ data, width: w, height: h }, { yaw: 0, fov: 360, roll: 10 }, { yaw: 0, pitch: 0, field: 60 }, big);
    assert.ok(Math.abs(edge(level, 4) - edge(level, 59)) <= 2, `${edge(level, 4)} ${edge(level, 59)}`);
    const left = renderView({ data, width: w, height: h }, { yaw: 0, fov: 360, roll: -10 }, { yaw: 0, pitch: 0, field: 60 }, big);
    assert.ok(Math.abs(edge(left, 4) - edge(left, 59)) >= 8, 'the other way is not level');
  });
});

/** A flat 400 × 300 picture whose colour says where each pixel is. */
function flatPicture(w = 400, h = 300){ return sphere(w, h); }

describe('a flat photo redrawn as a camera asks', () => {
  const src = flatPicture();
  const photoFlat = { yaw: 90, fov: 60 };
  test('looking where it looked: its middle; the edges of a view of half its field are where a pinhole puts them', () => {
    const img = renderView(src, photoFlat, { yaw: 90, pitch: 0, field: 30 }, SMALL);
    const [r, g] = centre(img);
    assert.ok(Math.abs(r - 127) < 4 && Math.abs(g - 127) < 4);
    // The left edge of a 30° view is the −15° ray: 200 − 200 × tan 15° / tan 30° pixels of 400.
    const expected = 255 * (200 - 200 * Math.tan(15 * Math.PI / 180) / Math.tan(30 * Math.PI / 180)) / 399;
    assert.ok(Math.abs(at(img, 0, 24)[0] - expected) < 6, `${at(img, 0, 24)[0]} vs ${expected.toFixed(0)}`);
  });
  test('what the photo does not hold stays black: a view turned 60° away, and one turned right round (behind the camera)', () => {
    const img = renderView(src, photoFlat, { yaw: 150, pitch: 0, field: 30 }, SMALL);
    assert.deepEqual(at(img, 32, 24), [0, 0, 0]);
    const behind = renderView(src, photoFlat, { yaw: 270, pitch: 0, field: 30 }, SMALL);
    assert.deepEqual(at(behind, 32, 24), [0, 0, 0]);
    assert.deepEqual(at(behind, 10, 10), [0, 0, 0]);
  });
  test('fitToPhoto brings a view inside the photo: turned toward it, levelled, narrowed; every pixel is then the photo\'s', () => {
    const asked = { yaw: 130, pitch: 25, field: 90 };
    const used = fitToPhoto(asked, photoFlat, src, SMALL);
    assert.ok(Math.abs(used.yaw - 90) < Math.abs(asked.yaw - 90));
    assert.ok(used.field < asked.field);
    const img = renderView(src, photoFlat, used, SMALL);
    let black = 0;
    for (let j = 0; j < img.height; j++) for (let i = 0; i < img.width; i++) { const p = at(img, i, j); if (!p[0] && !p[1] && !p[2]) black++; }
    assert.ok(black <= 3, `${black} black pixels (the very first pixel is black in the source: 0, 0)`);
  });
  test('a view already inside the photo is left as it is; a 360° photo always', () => {
    const ok = { yaw: 90, pitch: 0, field: 40 };
    assert.deepEqual(fitToPhoto(ok, photoFlat, src, SMALL), ok);
    const any = { yaw: 10, pitch: 70, field: 110 };
    assert.deepEqual(fitToPhoto(any, { yaw: 0, fov: 360 }, src, SMALL), any);
  });
  test('the view never gets narrower than the smallest field', () => {
    const used = fitToPhoto({ yaw: 270, pitch: 0, field: 40 }, photoFlat, src, SMALL);
    assert.ok(used.field >= VIEW_FIELD.min);
  });
  test('the picture an AI gets is VIEW_SIZE, 3:2', () => {
    assert.equal(VIEW_SIZE.width / VIEW_SIZE.height, 1.5);
  });
});
