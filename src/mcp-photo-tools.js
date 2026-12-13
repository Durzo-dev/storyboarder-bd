/**
 * @file mcp-photo-tools.js
 * THE STREET PHOTOS an AI's client asks for (`place_photos`, docs/en/mcp.md): for a Scene made from a real place, the
 * photos taken in its streets, around a point or of a building's facade, each with where it was taken from (to ask
 * `scene_preview` for the same view) and its credit. The decisions are in street-photos.js; the pictures are made by the
 * window (`deps.photoView`). Aggregated by mcp-tools.js (`makeTools`), which gives the Scene finders.
 */

import { ToolError, toolText } from './mcp-protocol.js';
import { estUnBatimentPlace } from './batiment-element.js';
import { readBuilding, surroundingsOf } from './building-reading.js';
import { zoneBbox } from './geo-local.js';
import { PHOTOS, photosInScene, photoCredit, photoDay, facadesToPhotograph, eavesOfReading, nextFacadeView, nextPhotoAround, nearestPhoto,
  outlinesNear, cameraOnFacade, cameraToward, previewArguments } from './street-photos.js';

/** How long the photos of a zone are kept between two calls (milliseconds): the AI asks several times in a row. */
const KEEP_MS = 10 * 60 * 1000;
/** How many photos' pictures are tried for one answer before giving up (a picture may not come). */
const TRIES_MAX = 12;
const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

/** A sentence that is not a failure: what there is to know, and what to do next. */
const said = (text, data) => toolText(text, { photos: [], ...data });

/**
 * The photo tool. `finders`: { sceneOf(scenes, id), objectsOf(scene) } (mcp-tools.js). `deps`:
 *   - streetPhotos(bbox): the photos of a zone, { photos } or { error } (the application's Panoramax reading);
 *   - photoView(photo, camera): the picture of a photo seen as `camera` ({ yaw, pitch, field }) says, { data, mimeType,
 *     camera? } (`camera`: the view really drawn, when it had to be brought inside the photo) or null.
 */
export function makePhotoTools(deps, { sceneOf, objectsOf }){
  const kept = new Map();
  const now = () => (deps.now ? deps.now() : Date.now());

  /** The photos of the Scene's zone, in its frame; `{ photos }`, or `{ error }`. Asked for the whole zone, as the import does. */
  async function photosOf(lieu){
    const key = `${lieu.lat},${lieu.lon},${lieu.size_m}`;
    const known = kept.get(key);
    if (known && now() - known.at < KEEP_MS) return { photos: known.photos };
    const r = await deps.streetPhotos(zoneBbox({ lat: lieu.lat, lon: lieu.lon }, lieu.size_m / 2));
    if (!r || r.error) return { error: `Panoramax's photos could not be fetched (${r && r.error ? r.error : 'no answer'}). Try again in a moment.` };
    const photos = photosInScene(r.photos || [], { lat: lieu.lat, lon: lieu.lon });
    kept.set(key, { at: now(), photos });
    return { photos };
  }

  /** The pictures, one after the other: `next(exclude, chosen)` gives { photo, camera, ...extra }; one whose picture does not come is passed over. */
  async function pictures(count, next){
    const out = [], failed = new Set();
    for (let tries = 0; out.length < count && tries < TRIES_MAX; tries++) {
      const step = next(failed, out.map(o => o.photo));
      if (!step) break;
      let img = null;
      try { img = await deps.photoView(step.photo, step.camera); } catch (e) { img = null; }
      if (!img || !img.data) { failed.add(step.photo.id); continue; }
      out.push({ ...step, camera: img.camera ? { ...step.camera, ...img.camera } : step.camera, image: img });
    }
    return { out, failed };
  }

  return [
    {
      name: 'place_photos',
      title: 'Street photos of a real place',
      description: 'For a Scene made from a real place: the street photos (Panoramax) taken around a point or of a building\'s facade, as pictures to compare the Scene with. '
        + 'Give `building_id` (with `facade_id`, as read_building gives it, to ask for one facade; without it, the facade a photo sees best): the photo that sees it best, cut to the facade. '
        + 'Or give `near` (a point x, z in metres from the Scene\'s centre, x east, z south): the photos taken closest to it, each looking at the point. '
        + 'Each picture comes with where it was taken from (x, z, the direction it looks toward, its field: the arguments of scene_preview\'s `from` for the same view, to compare), its date and its Panoramax credit '
        + '(instance and licence). Four pictures at most per call. A Scene that is not from a real place, a point or a facade nobody photographed: said in a sentence, with what to do.',
      inputSchema: {
        type: 'object',
        properties: {
          scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' },
          building_id: { type: 'string', description: 'A building\'s id, from read_scene (building_list): its facades are photographed.' },
          facade_id: { type: 'string', description: 'With building_id: one facade, by its id (f0, f1…) from read_building. Without it, the facade the best photo sees.' },
          near: {
            type: 'object', additionalProperties: false, required: ['x', 'z'],
            description: 'Instead of building_id: the photos taken closest to this point.',
            properties: {
              x: { type: 'number', description: 'Metres east of the Scene\'s centre.' },
              z: { type: 'number', description: 'Metres south of the Scene\'s centre.' },
              radius_m: { type: 'number', minimum: 1, maximum: PHOTOS.maxRadius, description: `Only photos taken within this distance of the point (${PHOTOS.defaultRadius} by default, at most ${PHOTOS.maxRadius}).` },
              facing: { type: 'number', description: 'The direction to look toward, compass degrees (a 360° photo only; by default toward the point).' },
            },
          },
          max_photos: { type: 'integer', minimum: 1, maximum: PHOTOS.maxImages, description: `How many pictures at most (${PHOTOS.defaultFacade} for a building, ${PHOTOS.defaultNear} for near; at most ${PHOTOS.maxImages}). They are taken at least ${PHOTOS.apart} m apart.` },
        },
        required: ['scene_id'], additionalProperties: false,
      },
      run: async ({ scene_id, building_id, facade_id, near, max_photos }) => {
        const scene = sceneOf(deps.scenes(), scene_id);
        if (facade_id && !building_id) throw new ToolError('facade_id needs building_id: give the building\'s id (from read_scene), then one of its facades (from read_building).');
        if (building_id && near) throw new ToolError('Give building_id or near, not both.');
        if (!building_id && !near) throw new ToolError('Say what to photograph: building_id (with facade_id for one facade), or near (a point x, z in metres from the Scene\'s centre).');
        const objects = objectsOf(scene);
        const panel = objects.find(o => o.type === 'panel');
        const lieu = panel && panel.lieu;
        if (!lieu || !Number.isFinite(lieu.lat) || !Number.isFinite(lieu.lon) || !(lieu.size_m > 0)) {
          return said(`The Scene « ${scene.name || scene.id} » was not made from a real place, so there are no street photos of it. Photos exist for Scenes made with create_scene_from_place.`, { reason: 'not_a_real_place' });
        }
        // The building and its facades are checked before the network is asked.
        let building = null, reading = null, facades = null;
        if (building_id) {
          building = objects.find(o => o.id === building_id);
          if (!building) throw new ToolError(`No object of this Scene has the id "${building_id}". Call read_scene: building_list gives the buildings' ids.`);
          if (!estUnBatimentPlace(building)) throw new ToolError(`"${building_id}" is not a building (it is: ${building.objType || building.type}). Call read_scene: building_list gives the buildings' ids.`);
          reading = readBuilding(building, surroundingsOf(objects, building.id, estUnBatimentPlace));
          const f = facadesToPhotograph(reading, facade_id || null);
          if (f.unknown) throw new ToolError(`Building ${building_id} has no facade "${facade_id}"${f.unknown.length ? ` (its facades: ${f.unknown.join(', ')})` : ' (it has no facade)'}. Call read_building for its facades.`);
          facades = f.facades;
          if (!facades.length) return said(`Building ${building_id} has no facade a street photo could see (every one is a party wall, a courtyard's, or under ${PHOTOS.minFacade} m). Give a facade_id to try one anyway, or use near.`, { reason: 'no_facade' });
        }
        if (!deps.streetPhotos || !deps.photoView) throw new ToolError('Street photos are not available in this Storyboarder window.');
        const got = await photosOf(lieu);
        if (got.error) throw new ToolError(got.error);
        const photos = got.photos;
        const where = `around the Scene's centre (${round(lieu.lat, 5)}, ${round(lieu.lon, 5)}), within ${Math.round(lieu.size_m)} m`;
        if (!photos.length) return said(`No street photo (Panoramax) exists ${where}: nobody has photographed these streets. Work from the map data and the aerial view instead.`, { reason: 'no_photo_in_zone' });

        const count = max_photos || (building ? PHOTOS.defaultFacade : PHOTOS.defaultNear);
        let steps;   // how a photo is chosen and seen
        let subject;
        if (building) {
          const around = surroundingsOf(objects, building.id, estUnBatimentPlace);
          const eaves = eavesOfReading(reading);
          const others = (point) => outlinesNear(around, point);
          const asked = facades.flatMap(f => others(f.mid));
          subject = facade_id ? `facade ${facade_id} of building ${building_id}` : `the facades of building ${building_id}`;
          steps = (exclude, chosen) => {
            const v = nextFacadeView(facades, photos, asked, { exclude, chosen });
            return v && { photo: v.photo, camera: cameraOnFacade(v.photo, v.facade, eaves), distance: round(v.distance), facade: v.facade.id, angle: Math.round(v.angle) };
          };
        } else {
          const radius = near.radius_m || PHOTOS.defaultRadius;
          subject = `the point (${near.x}, ${near.z})`;
          steps = (exclude, chosen) => {
            const n = nextPhotoAround(photos, near, radius, { exclude, chosen });
            return n && { photo: n.photo, camera: cameraToward(n.photo, near, near.facing), distance: round(n.distance) };
          };
        }
        const { out, failed } = await pictures(count, steps);
        if (!out.length) {
          if (failed.size) return said(`Street photos exist for ${subject} but their pictures could not be downloaded (${failed.size} tried). Try again in a moment.`, { reason: 'pictures_unavailable' });
          if (building) {
            const nearest = nearestPhoto(photos, building.wxFloor === undefined ? { x: 0, z: 0 } : { x: building.wxFloor, z: building.wzFloor });
            return said(`No street photo sees ${subject}: a photo must be taken 4 to 35 m from the wall, in front of it (within 75° of square), with the wall in its field and no other building between. `
              + `There are ${photos.length} photos ${where}${nearest ? `; the nearest to the building is ${Math.round(nearest.distance)} m from it, at (${round(nearest.photo.x)}, ${round(nearest.photo.z)})` : ''}. `
              + `Try another facade${facade_id ? '' : ' with facade_id'}, or near on the street in front of it.`, { reason: 'facade_not_photographed', photos_in_zone: photos.length });
          }
          const nearest = nearestPhoto(photos, near);
          return said(`No street photo was taken within ${near.radius_m || PHOTOS.defaultRadius} m of (${near.x}, ${near.z}). There are ${photos.length} photos ${where}; the nearest is ${Math.round(nearest.distance)} m away, at (${round(nearest.photo.x)}, ${round(nearest.photo.z)}): `
            + `call again with near at that place${nearest.distance > PHOTOS.maxRadius ? '' : `, or with radius_m ${Math.ceil(nearest.distance)}`}.`, { reason: 'no_photo_near', photos_in_zone: photos.length });
        }

        const entries = out.map((o, k) => {
          const credit = photoCredit(o.photo);
          const entry = {
            photo_id: o.photo.id, kind: o.photo.fov < 360 ? 'flat' : '360',
            taken_at: { x: round(o.photo.x), z: round(o.photo.z) }, distance_m: o.distance,
            date: photoDay(o.photo), licence: o.photo.license, instance: o.photo.instance, credit: credit.en,
            compare_with: { scene_preview: { from: previewArguments(o.photo, o.camera) } },
            ...(o.facade ? { building_id, facade_id: o.facade, seen_from_degrees_off_square: o.angle, whole_facade: o.camera.complete !== false } : {}),
          };
          const f = entry.compare_with.scene_preview.from;
          const text = `Photo ${k + 1} of ${out.length}: taken at (${entry.taken_at.x}, ${entry.taken_at.z}), ${o.distance} m from ${o.facade ? `facade ${o.facade} of ${building_id}` : `the point`}, `
            + `${entry.date ? `on ${entry.date}` : 'date unknown'}; shown looking toward ${f.facing}°, pitch ${f.pitch}° (down is positive), ${f.field}° wide${o.facade ? (entry.whole_facade ? ', cut to the whole facade' : ', cut to the middle of the facade (it is wider than a photo\'s field)') : ''}. `
            + `Credit: ${entry.credit}. Same view in the Scene: scene_preview with from ${JSON.stringify(f)}.`;
          return { entry, text, image: o.image };
        });
        const content = entries.flatMap(e => [{ type: 'image', data: e.image.data, mimeType: e.image.mimeType || 'image/jpeg' }, { type: 'text', text: e.text }]);
        const note = out.length < count ? ` Only ${out.length} of ${count} asked: no other photo sees ${subject}${failed.size ? ` (${failed.size} picture(s) did not download)` : ''} at least ${PHOTOS.apart} m from these.` : '';
        content.push({ type: 'text', text: `${out.length} street photo(s) of ${subject}.${note} Show each credit with its picture.` });
        return { content, structuredContent: { photos: entries.map(e => e.entry) } };
      },
    },
  ];
}
