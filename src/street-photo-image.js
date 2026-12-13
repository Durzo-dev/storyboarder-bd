/**
 * @file street-photo-image.js
 * THE PICTURE OF A STREET PHOTO FOR AN AI (`place_photos`, mcp-photo-tools.js): the photo's picture is fetched through the
 * main process (the hosts it listed), decoded on a canvas, redrawn as the camera asked (street-photo-view.js decides how)
 * and encoded as a JPEG. The only DOM part of the photo tool.
 */

import { renderView, fitToPhoto, VIEW_SIZE } from './street-photo-view.js';

/** The JPEG quality of the picture an AI is given: about 60 KB at VIEW_SIZE. */
const QUALITY = 0.8;

/**
 * `api`: window.storyboarderAPI; `photo`: { url, yaw, fov }; `camera`: { yaw, pitch, field }. Returns { data (base64),
 * mimeType, camera } (the camera really used: a flat photo's view is brought inside the photo), or null when the picture
 * does not come or cannot be read.
 */
export async function streetPhotoView(api, photo, camera){
  if (!api || !api.realPlaceStreetPhoto || typeof createImageBitmap !== 'function') return null;
  const got = await api.realPlaceStreetPhoto(photo.url);
  if (!got || !got.data) return null;
  let bitmap;
  try { bitmap = await createImageBitmap(new Blob([got.data], { type: 'image/jpeg' })); } catch (e) { return null; }
  try {
    const from = document.createElement('canvas');
    from.width = bitmap.width; from.height = bitmap.height;
    const ctx = from.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    const pixelsIn = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    const source = { data: pixelsIn.data, width: pixelsIn.width, height: pixelsIn.height };
    const used = fitToPhoto(camera, photo, source, VIEW_SIZE);
    const view = renderView(source, photo, used, VIEW_SIZE);
    const to = document.createElement('canvas');
    to.width = view.width; to.height = view.height;
    const out = to.getContext('2d'), pixels = out.createImageData(view.width, view.height);
    pixels.data.set(view.data);
    out.putImageData(pixels, 0, 0);
    const url = to.toDataURL('image/jpeg', QUALITY);
    return { data: url.slice(url.indexOf(',') + 1), mimeType: 'image/jpeg', camera: { yaw: Math.round(used.yaw), pitch: Math.round(used.pitch), field: Math.round(used.field) } };
  } catch (e) { return null; } finally { bitmap.close(); }
}
