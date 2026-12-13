/**
 * @file street-photo-view.js
 * A STREET PHOTO SEEN FROM A CHOSEN DIRECTION (the AI connection's `place_photos`, docs/en/mcp.md). A street photo is
 * either flat (a pinhole camera, level, looking along its `yaw`) or a 360° one (equirectangular, its centre at its
 * `yaw`): both are redrawn as the flat picture of a virtual camera standing where the photo was taken, looking along
 * `camera.yaw` (compass degrees: 0 north, 90 east), `camera.pitch` degrees up, with a horizontal `camera.field`.
 * That picture is what `scene_preview` shows for `from: { x, z, facing: yaw, pitch: −pitch, field }`, so that the AI
 * compares the same view. The pixels are plain RGBA arrays; the canvas that decodes and encodes is the window's
 * (street-photo-image.js). PURE.
 */

const DEG = Math.PI / 180;
const wrap180 = (a) => ((a + 180) % 360 + 360) % 360 - 180;

/** The size of the picture an AI is given (pixels): 3:2, small enough for four of them in one answer. */
export const VIEW_SIZE = Object.freeze({ width: 768, height: 512 });
/** The smallest and largest horizontal field of a view (degrees): scene_preview's `from` takes 15 to 110. */
export const VIEW_FIELD = Object.freeze({ min: 30, max: 110 });

const is360 = (photo) => !(photo.fov < 360);

/**
 * A direction of the world, as the camera that took a 360° photo saw it: `turn` degrees from the photo's own direction,
 * `elevation` degrees above the horizon, undone from the camera's tilt (`photo.pitch`: degrees its centre looks above the
 * horizon, `photo.roll`: degrees it is rolled clockwise, seen from behind; none: level). Returns [turn, elevation] in the
 * photo's own frame.
 */
function inCameraFrame(turn, elevation, photo){
  const pitch = (photo.pitch || 0) * DEG, roll = (photo.roll || 0) * DEG;
  if (!pitch && !roll) return [turn, elevation];
  const t = turn * DEG, e = elevation * DEG;
  const right = Math.cos(e) * Math.sin(t), ahead = Math.cos(e) * Math.cos(t), up = Math.sin(e);
  const ahead2 = ahead * Math.cos(pitch) + up * Math.sin(pitch), up2 = -ahead * Math.sin(pitch) + up * Math.cos(pitch);
  const right3 = right * Math.cos(roll) - up2 * Math.sin(roll), up3 = right * Math.sin(roll) + up2 * Math.cos(roll);
  return [Math.atan2(right3, ahead2) / DEG, Math.atan2(up3, Math.hypot(right3, ahead2)) / DEG];
}

/**
 * Where output pixel (i, j) of a view is in the source picture, `{ px, py }` in source pixels, or null when the photo does
 * not hold it (outside a flat photo, behind it).
 */
function sourceAt(i, j, photo, camera, size, source){
  const f = (size.width / 2) / Math.tan(camera.field / 2 * DEG);
  const right = i + 0.5 - size.width / 2, up = size.height / 2 - (j + 0.5);
  const pitch = camera.pitch * DEG, c = Math.cos(pitch), s = Math.sin(pitch);
  const ahead = f * c - up * s, high = f * s + up * c;
  const flat = Math.hypot(right, ahead);
  const turn = Math.atan2(right, ahead) / DEG + camera.yaw - photo.yaw;   // relative to the photo's own direction
  const rel = wrap180(turn);
  if (is360(photo)) {
    const [turned, elevation] = inCameraFrame(rel, Math.atan2(high, flat) / DEG, photo);
    return { px: (0.5 + turned / 360) * source.width, py: (0.5 - elevation / 180) * source.height };
  }
  if (Math.abs(rel) >= 89) return null;
  const forward = flat * Math.cos(rel * DEG);
  const fs = (source.width / 2) / Math.tan(photo.fov / 2 * DEG);
  const px = source.width / 2 + fs * flat * Math.sin(rel * DEG) / forward, py = source.height / 2 - fs * high / forward;
  return px < 0 || py < 0 || px > source.width - 1 || py > source.height - 1 ? null : { px, py };
}

/**
 * The camera brought inside a FLAT photo: the view must not ask for pixels the photo does not have. The view is turned
 * toward the photo's own direction, levelled and narrowed a little at a time until every sampled point of the picture falls
 * inside the photo. A 360° photo holds everything: unchanged. `source`: { width, height } of the photo's picture.
 */
export function fitToPhoto(camera, photo, source, size = VIEW_SIZE){
  if (is360(photo)) return camera;
  let c = { ...camera };
  const inside = (cam) => {
    for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8; b++) {
      if (!sourceAt(a / 8 * (size.width - 1), b / 8 * (size.height - 1), photo, cam, size, source)) return false;
    }
    return true;
  };
  for (let k = 0; k < 120 && !inside(c); k++) {
    const toward = wrap180(photo.yaw - c.yaw);
    c = { yaw: c.yaw + Math.sign(toward) * Math.min(1, Math.abs(toward)), pitch: c.pitch - Math.sign(c.pitch) * Math.min(1, Math.abs(c.pitch)),
      field: Math.max(VIEW_FIELD.min, c.field * 0.99) };
  }
  return c;
}

/**
 * The picture of a view: `source` ({ data: RGBA bytes, width, height }) seen as `camera` ({ yaw, pitch, field }) says, from
 * where `photo` ({ yaw, fov }: 360 for a 360° one) was taken, `size.width` × `size.height`, bilinear. A pixel the photo does
 * not hold stays black. Returns { data, width, height }.
 */
export function renderView(source, photo, camera, size = VIEW_SIZE){
  const out = new Uint8ClampedArray(size.width * size.height * 4);
  const src = source.data, w = source.width, h = source.height;
  for (let j = 0; j < size.height; j++) {
    for (let i = 0; i < size.width; i++) {
      const o = (j * size.width + i) * 4;
      const at = sourceAt(i, j, photo, camera, size, source);
      if (!at) { out[o + 3] = 255; continue; }
      // 360°: the picture wraps sideways, and stops at the poles.
      const x0 = Math.floor(at.px), y0 = Math.max(0, Math.min(h - 1, Math.floor(at.py)));
      const x1 = is360(photo) ? (x0 + 1) % w : Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
      const xx = ((x0 % w) + w) % w, fx = at.px - x0, fy = at.py - Math.floor(at.py);
      const a = (y0 * w + xx) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + xx) * 4, d = (y1 * w + x1) * 4;
      for (let k = 0; k < 3; k++) {
        out[o + k] = (src[a + k] * (1 - fx) + src[b + k] * fx) * (1 - fy) + (src[c + k] * (1 - fx) + src[d + k] * fx) * fy;
      }
      out[o + 3] = 255;
    }
  }
  return { data: out, width: size.width, height: size.height };
}
