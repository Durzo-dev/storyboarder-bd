/**
 * src/timber-framing.js: TIMBER FRAMING drawn on a building's facades (half-timbered houses). Pure.
 *
 * ⚠️ A TRIAL, TO MEASURE ITS COST BEFORE GOING ON: a building that carries `timber` ({ colour?, pattern?,
 * groundFloor? }) has its facades framed; nothing in the application sets it yet (neither the editor nor an
 * import). What the trial draws: on each facade of each framed level, a sill and a plate (the horizontal beams
 * at its foot and head), a post at each end of the wall and on either side of each opening, a lintel over each
 * opening and a rail under each window, posts so that no bay is wider than BAY_MAX, and in each solid bay the
 * pattern: nothing ('posts'), a brace ('braces') or a Saint Andrew's cross ('cross'). The gables are not
 * treated yet.
 *
 * The beams are boxes lying on the wall's outside face; batiment-3d.js makes ONE mesh of all of them.
 */
import { outsideOf } from './opening-trim.js';
import { formesDesPieces } from './batiment-pieces.js';
import { hauteurDuMur } from './batiment-ouvertures.js';

/** The patterns of a solid bay. */
export const TIMBER_PATTERNS = Object.freeze(['posts', 'braces', 'cross']);
/**
 * A beam's face (m), its thickness and how much of it is sunk in the wall (its back never lies in the wall's own
 * face: two sheets in one plane speckle, seen), the widest bay left without a post, the narrowest one braced.
 */
export const TIMBER = Object.freeze({ beam: 0.16, proud: 0.05, sunk: 0.015, bayMax: 1.5, bayMin: 0.6 });
/** The wood of a framing that names none. */
export const TIMBER_COLOUR = '#4a3626';

/** The framing a building asks for, or null: { colour, pattern, groundFloor }. An unknown pattern: braces. */
export function timberOf(batiment){
  const t = batiment && batiment.timber;
  if (!t) return null;
  return { colour: typeof t.colour === 'string' && t.colour ? t.colour : TIMBER_COLOUR,
    pattern: TIMBER_PATTERNS.includes(t.pattern) ? t.pattern : 'braces', groundFloor: t.groundFloor === true };
}

/**
 * THE BEAMS of a building's framing: [{ c: [x, y, z], ax, ay, az: unit vectors [x, y, z], h: [half sizes along
 * each] }] (a box each, lying on its wall's outside face: `ax` along the beam, `az` out of the wall). Empty
 * without `timber`. `levels`: the ids of the levels to frame (all by default).
 */
export function timberBoxes(batiment, levels = null){
  const t = timberOf(batiment);
  const boxes = [];
  if (!t) return boxes;
  const ground = Math.min(...(batiment.niveaux || []).filter(n => n.elevation > -1e-6).map(n => n.elevation));
  for (const niveau of batiment.niveaux || []) {
    if (niveau.elevation < -1e-6 || (levels && !levels.has(niveau.id))) continue;
    if (!t.groundFloor && Math.abs(niveau.elevation - ground) < 1e-6) continue;
    const shapes = formesDesPieces(batiment, niveau.id);
    for (const mur of (batiment.murs || []).filter(m => m.niveauId === niveau.id)) {
      const L = Math.hypot(mur.b.x - mur.a.x, mur.b.z - mur.a.z);
      if (!(L > TIMBER.beam * 2)) continue;
      const side = outsideOf(batiment, { murId: mur.id, le: 0.5 }, shapes);
      if (side === 0) continue;
      const u = { x: (mur.b.x - mur.a.x) / L, z: (mur.b.z - mur.a.z) / L }, n = { x: -u.z * side, z: u.x * side };
      const H = hauteurDuMur(batiment, mur), y0 = niveau.elevation, B = TIMBER.beam;
      const off = mur.epaisseur / 2 + TIMBER.proud / 2 - TIMBER.sunk;
      // A beam in the wall's plane, from (s0, h0) to (s1, h1) (metres along the wall, metres up from the floor).
      const beam = (s0, h0, s1, h1) => {
        const ds = s1 - s0, dh = h1 - h0, len = Math.hypot(ds, dh);
        if (!(len > 0.05)) return;
        const sm = (s0 + s1) / 2, hm = (h0 + h1) / 2;
        const ax = [u.x * ds / len, dh / len, u.z * ds / len], ay = [-u.x * dh / len, ds / len, -u.z * dh / len];
        boxes.push({ c: [mur.a.x + u.x * sm + n.x * off, y0 + hm, mur.a.z + u.z * sm + n.z * off], ax, ay, az: [n.x, 0, n.z], h: [len / 2, B / 2, TIMBER.proud / 2] });
      };
      beam(0, B / 2, L, B / 2);
      beam(0, H - B / 2, L, H - B / 2);
      // The posts: the wall's ends, each side of each opening.
      const openings = (batiment.ouvertures || []).filter(o => o.murId === mur.id && o.type !== 'passage')
        .map(o => ({ s0: o.le * L - o.largeur / 2, s1: o.le * L + o.largeur / 2, y: o.y, top: Math.min(H - B, o.y + o.hauteur), window: o.y > 0.05 }))
        .sort((p, q) => p.s0 - q.s0);
      const posts = [B / 2, L - B / 2];
      for (const o of openings) { posts.push(o.s0 - B / 2, o.s1 + B / 2); }
      const marks = [...new Set(posts.filter(s => s >= B / 2 - 1e-6 && s <= L - B / 2 + 1e-6).map(s => Math.round(s * 1000) / 1000))].sort((p, q) => p - q);
      for (const s of marks) beam(s, B, s, H - B);
      for (const o of openings) {
        beam(o.s0, o.top + B / 2, o.s1, o.top + B / 2);
        if (o.window) beam(o.s0, o.y - B / 2, o.s1, o.y - B / 2);
      }
      // The solid bays between two posts: more posts so that none is wider than bayMax, then the pattern.
      for (let k = 0; k + 1 < marks.length; k++) {
        const s0 = marks[k], s1 = marks[k + 1], w = s1 - s0;
        if (openings.some(o => o.s0 < s1 - 1e-6 && o.s1 > s0 + 1e-6)) continue;
        if (w < TIMBER.bayMin) continue;
        const parts = Math.max(1, Math.ceil(w / TIMBER.bayMax));
        for (let p = 0; p < parts; p++) {
          const b0 = s0 + w * p / parts, b1 = s0 + w * (p + 1) / parts;
          if (p > 0) beam(b0, B, b0, H - B);
          if (t.pattern === 'posts') continue;
          const rising = (k + p) % 2 === 0;
          beam(b0 + B / 2, rising ? B : H - B, b1 - B / 2, rising ? H - B : B);
          if (t.pattern === 'cross') beam(b0 + B / 2, rising ? H - B : B, b1 - B / 2, rising ? B : H - B);
        }
      }
    }
  }
  return boxes;
}

/** Oriented boxes as ONE geometry's numbers (8 vertices and 12 triangles each): { positions, indices, count }. */
export function orientedBoxesGeometry(boxes){
  const positions = new Float32Array(boxes.length * 24), indices = new Uint32Array(boxes.length * 36);
  const FACES = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
  boxes.forEach((b, i) => {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let c = 0; c < 8; c++) {
      const [sx, sz] = corners[c % 4], sy = c < 4 ? -1 : 1;
      for (let d = 0; d < 3; d++) positions[i * 24 + c * 3 + d] = b.c[d] + b.ax[d] * sx * b.h[0] + b.ay[d] * sy * b.h[1] + b.az[d] * sz * b.h[2];
    }
    // Wound outwards whichever way the three axes turn.
    const det = b.ax[0] * (b.ay[1] * b.az[2] - b.ay[2] * b.az[1]) - b.ax[1] * (b.ay[0] * b.az[2] - b.ay[2] * b.az[0]) + b.ax[2] * (b.ay[0] * b.az[1] - b.ay[1] * b.az[0]);
    const flip = det > 0;
    for (let f = 0; f < 36; f += 3) {
      indices[i * 36 + f] = i * 8 + FACES[f];
      indices[i * 36 + f + 1] = i * 8 + FACES[flip ? f + 2 : f + 1];
      indices[i * 36 + f + 2] = i * 8 + FACES[flip ? f + 1 : f + 2];
    }
  });
  return { positions, indices, count: boxes.length };
}
