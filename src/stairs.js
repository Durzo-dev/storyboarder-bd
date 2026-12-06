/**
 * src/stairs.js: A FLIGHT OF STEPS, a Path of its own kind (`tracéType: 'escalier'`). Pure.
 *
 * Its line (`world.pts`) and its width (`world.width`, metres) are a Path's; `steps` (optional) is the number of
 * its steps when it is known (an OSM `step_count`). Drawn as FLAT TREADS going up the ground under it: the
 * relief gives the height to climb, the steps share the line in equal goings, and each tread stands at the
 * highest ground under it, so the ground never comes through a step. On a flat ground there is nothing to
 * climb: the flight is a slab.
 */

/** A step's rise when nothing gives their number (metres): a comfortable outdoor step. */
export const STEP_RISE_M = 0.17;
/**
 * The highest a step may be (metres): steps are for people. A known number of steps that would make them higher
 * (an OSM `step_count` of 5 for 2 m to climb) gives way: more steps are made.
 */
export const STEP_RISE_MAX_M = 0.18;
/**
 * The shortest going of a comfortable step (metres). With steps no higher than STEP_RISE_MAX_M, a flight steeper
 * than about 35° has shorter ones: its line is too short for the height it climbs, and nothing but a longer line
 * mends it. It is drawn all the same, and said (stairsProfile, `tooSteep`).
 */
export const STEP_GOING_MIN_M = 0.25;
/** The width of a flight drawn or imported without one (metres). */
export const STAIRS_WIDTH_M = 1.5;
/** The most steps of one flight (a `step_count` beyond is a slip of the keyboard; a kilometre of slope is not a flight). */
export const STEPS_MAX = 300;
/** How far a tread stands above the ground under it (metres), and how far its sides go down under its lowest ground. */
const TREAD_CLEAR = 0.02, SKIRT = 0.1;
/** A tread's block is cut this often along the line, where it bends (metres). */
const SAMPLE = 0.25;
/** The ground is read this often along the line (metres), and at this many points across the flight. */
const GROUND_SAMPLE = 0.1, ACROSS = 5;
/**
 * The ground is read this far beyond a tread's two ends and its two edges too (metres): the ground drawn is made
 * of triangles, a little off the height read between their corners, and came through the back of a step (seen).
 */
const GROUND_MARGIN = 0.2;

/** A known number of steps (a whole number from 1 to STEPS_MAX), or null. */
export function stepCountOf(value){
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= STEPS_MAX ? n : null;
}

/**
 * The number of steps of a flight that climbs `rise` metres: its known number, else one every STEP_RISE_M, and
 * in both cases enough of them for none to be higher than STEP_RISE_MAX_M.
 */
export function stepsFor(rise, count = null){
  const h = Math.abs(Number(rise)) || 0;
  const wanted = stepCountOf(count) || Math.max(1, Math.round(h / STEP_RISE_M));
  // (A hair under the quotient: 0.9 m in steps of 18 cm is 5 steps, not 6 for a rounding error.)
  const needed = Math.ceil(h / STEP_RISE_MAX_M - 1e-9);
  return Math.max(1, Math.min(STEPS_MAX, Math.max(wanted, needed)));
}

/** The line walked in equal steps of SAMPLE at most: [{ x, z, s, tx, tz }] (arc length, direction). */
function walk(pts){
  const legs = [];
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-9) continue;
    legs.push({ a, b, len, from: total });
    total += len;
  }
  if (!legs.length) return { total: 0, at: () => null };
  const at = (s) => {
    const d = Math.max(0, Math.min(total, s));
    const leg = legs.find(l => d <= l.from + l.len + 1e-9) || legs[legs.length - 1];
    const t = (d - leg.from) / leg.len;
    return { x: leg.a.x + (leg.b.x - leg.a.x) * t, z: leg.a.z + (leg.b.z - leg.a.z) * t, s: d, tx: (leg.b.x - leg.a.x) / leg.len, tz: (leg.b.z - leg.a.z) / leg.len };
  };
  return { total, at };
}

/**
 * THE TREADS of a flight: `pts` its line, `heightAt(x, z)` the ground's height, `width` its width (the ground
 * is read all across it), `count` its number of steps when known. Returns
 * `[{ from, to, y, low }]` in the line's order: the arc lengths it spans, the height of its top, the lowest
 * ground under it. Their tops go up (or down) all along, never back.
 */
export function stairTreads(pts, heightAt, { width = STAIRS_WIDTH_M, count = null } = {}){
  const line = walk(Array.isArray(pts) ? pts : []);
  if (!(line.total > 0)) return [];
  const ground = (s) => {
    const p = line.at(s), half = width / 2 + GROUND_MARGIN;
    const hs = [];
    for (let k = 0; k < ACROSS; k++) { const t = (k / (ACROSS - 1) * 2 - 1) * half; hs.push(Number(heightAt(p.x - p.tz * t, p.z + p.tx * t)) || 0); }
    return { high: Math.max(...hs), low: Math.min(...hs) };
  };
  const first = ground(0).high, last = ground(line.total).high;
  // Climbed from its low end: the treads are made going up, then given back in the line's order.
  const up = last >= first;
  const rise = Math.abs(last - first);
  const n = stepsFor(rise, count);
  const treads = [];
  let before = -Infinity;
  for (let i = 0; i < n; i++) {
    // The i-th tread from the low end, in the line's arc lengths.
    const a = line.total * i / n, b = line.total * (i + 1) / n;
    const from = up ? a : line.total - b, to = up ? b : line.total - a;
    let high = -Infinity, low = Infinity;
    const cuts = Math.max(1, Math.ceil((to - from) / GROUND_SAMPLE));
    const a0 = Math.max(0, from - GROUND_MARGIN), b0 = Math.min(line.total, to + GROUND_MARGIN);
    for (let k = 0; k <= cuts; k++) { const g = ground(a0 + (b0 - a0) * k / cuts); high = Math.max(high, g.high); low = Math.min(low, g.low); }
    const y = Math.max(high + TREAD_CLEAR, before);
    before = y;
    treads.push({ from, to, y, low });
  }
  return up ? treads : treads.reverse();
}

/**
 * WHAT A FLIGHT IS LIKE: `{ steps, rise, length, stepRise, going, tooSteep, flat }` (metres): the height it climbs
 * between its two ends, its length, the height and the going of one step. `tooSteep`: its steps are shorter
 * than STEP_GOING_MIN_M (the line is too short for the height: to be drawn longer, or across the slope). A flight
 * of one step (a flat ground) is never too steep: it is `flat`, a slab with nothing to climb. Null under two points.
 */
export function stairsProfile(pts, heightAt, { width = STAIRS_WIDTH_M, count = null } = {}){
  const treads = stairTreads(pts, heightAt, { width, count });
  if (!treads.length) return null;
  const length = Math.max(...treads.map(t => t.to)) - Math.min(...treads.map(t => t.from));
  const ys = treads.map(t => t.y);
  const rise = Math.max(...ys) - Math.min(...ys), steps = treads.length;
  const going = length / steps, stepRise = steps > 1 ? rise / (steps - 1) : 0;
  return { steps, rise, length, stepRise, going, tooSteep: steps > 1 && going < STEP_GOING_MIN_M - 1e-9, flat: steps <= 1 };
}

/**
 * THE FLIGHT'S TRIANGLES (not indexed: flat faces), from its treads: each a block as wide as the flight, its
 * top at the tread's height, its sides going down under its lowest ground, following the line where it bends.
 * Returns `{ positions: Float32Array, treads }` (positions: x, y, z per vertex, heights relative to the ground's
 * zero), or `{ positions: empty, treads: 0 }`.
 */
export function stairsGeometry(pts, heightAt, { width = STAIRS_WIDTH_M, count = null } = {}){
  const treads = stairTreads(pts, heightAt, { width, count });
  const line = walk(Array.isArray(pts) ? pts : []);
  const out = [];
  const quad = (a, b, c, d) => { out.push(...a, ...b, ...c, ...a, ...c, ...d); };
  const half = width / 2;
  for (const t of treads) {
    const bottom = Math.min(t.low, t.y) - SKIRT;
    const cuts = Math.max(1, Math.ceil((t.to - t.from) / SAMPLE));
    const rows = [];
    for (let k = 0; k <= cuts; k++) {
      const p = line.at(t.from + (t.to - t.from) * k / cuts);
      rows.push({ l: [p.x - p.tz * half, p.z + p.tx * half], r: [p.x + p.tz * half, p.z - p.tx * half] });
    }
    const top = ([x, z]) => [x, t.y, z], low = ([x, z]) => [x, bottom, z];
    for (let k = 0; k + 1 < rows.length; k++) {
      const a = rows[k], b = rows[k + 1];
      quad(top(a.l), top(b.l), top(b.r), top(a.r));        // the tread
      quad(low(a.l), low(b.l), top(b.l), top(a.l));        // its left side
      quad(top(a.r), top(b.r), low(b.r), low(a.r));        // its right side
    }
    const s = rows[0], e = rows[rows.length - 1];
    quad(low(s.r), low(s.l), top(s.l), top(s.r));          // its riser at one end
    quad(low(e.l), low(e.r), top(e.r), top(e.l));          // and at the other
  }
  return { positions: new Float32Array(out), treads: treads.length };
}
