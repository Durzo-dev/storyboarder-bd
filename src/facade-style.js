/**
 * @file facade-style.js
 * THE FACADE OF A REAL PLACE'S BUILDING, at the « Realistic » level of detail (osm-scene.js): what a street of
 * the region usually shows, since no source surveys facades. Inspired, not surveyed:
 *   - shutters on the windows of a house or a small block (four levels or fewer), not on the tall blocks of a
 *     city centre, nor on a church, a shop, a shed or an industrial building;
 *   - a stone surround on the windows and doors of a dwelling;
 *   - shop windows on the ground floor's street side of a building holding a shop;
 *   - the colours by region: Alsace (pink sandstone, painted shutters), the South (pale stone, pastel
 *     shutters), elsewhere (light stone, grey, green or white shutters). A building's colour is drawn from
 *     its region's palette by its id, so the same place is drawn the same at every import;
 *   - BY ERA (#477b), when the year a dwelling was built is known (the BDNB, bdnb.js): six periods, each its
 *     windows (size, sill, how close they stand), whether it wears shutters and a surround, and its balconies
 *     (ERA_RULES). The region keeps the colours; without a known year, the facade above, as before.
 *     ⚠️ A STARTING TABLE from general knowledge of French housing, NOT a survey: to be corrected on
 *     screenshots; a region changes a period where street photos showed it (REGION_RULES). Timber framing is not part
 *     of it yet. PURE.
 */

/** Building types that wear no shutters (OSM `building`, or what buildingTypeOf gives a surveyed one). */
const WITHOUT_SHUTTERS = ['church', 'chapel', 'cathedral', 'commercial', 'retail', 'industrial', 'warehouse', 'shed',
  'garage', 'garages', 'farm_auxiliary', 'barn', 'office', 'supermarket', 'school', 'government', 'public', 'hut', 'roof'];
/** Building types that are dwellings (a surround on their openings). `yes`: most of a town's buildings. */
const DWELLINGS = ['house', 'detached', 'semidetached_house', 'terrace', 'apartments', 'residential', 'yes', 'farm', 'hotel'];

const REGIONS = {
  alsace: { shutters: ['#3f6b4a', '#8a3b2e', '#3d5f7a', '#6b7f3a', '#c8a24a'], surround: '#b9877a' },
  south: { shutters: ['#7fa2b5', '#8fae8c', '#c9b48a', '#a8c3c9', '#6f8fa6'], surround: '#e8dcc4' },
  north: { shutters: ['#5d6b73', '#6f7f5a', '#e9e6df', '#7a8c99', '#4f5d66'], surround: '#e3ddd0' },
};

/** The six periods, oldest first. */
export const ERAS = Object.freeze(['before-1700', '1700-1849', '1850-1914', '1915-1945', '1946-1975', 'after-1975']);
/** The first year of each period after the first. */
const ERA_STARTS = [1700, 1850, 1915, 1946, 1976];

/** The period of a year built, or null without a usable year. */
export function eraOf(year){
  if (!Number.isFinite(year) || year < 1000 || year > 2100) return null;
  return ERAS[ERA_STARTS.filter(start => year >= start).length];
}

/**
 * Building types that are ONE TALL HALL, not floors of rooms (a church's nave): osm-scene.js cuts their height in
 * as few levels as a level may be high, and gives them the hall's window.
 */
export const HALL_TYPES = Object.freeze(['cathedral', 'church', 'chapel', 'basilica', 'temple', 'mosque', 'synagogue']);
/** A hall's windows: one every so many metres of wall. */
export const HALL_SPACING = 5;
/** A hall's window in a level so high (m): tall and narrow, set high above the ground. */
export function hallWindow(levelHeight){
  const round = (v) => Math.round(v * 100) / 100;
  return { largeur: 1.4, hauteur: round(Math.max(1.3, levelHeight * 0.55)), y: round(Math.max(0.9, levelHeight * 0.25)) };
}

/** The window of a building with no known era (osm-scene.js generated it so before the eras). */
export const PLAIN_WINDOW = Object.freeze({ largeur: 1, hauteur: 1.3, y: 0.9 });
/** A window every so many metres of wall, without a known era. */
export const PLAIN_SPACING = 2.6;

/**
 * WHAT EACH PERIOD SHOWS (a dwelling's facade). `window`: its size and sill (m); `spacing`: a window every so
 * many metres of wall (with shutters, wide enough for two open leaves between two windows: seen, the shutters
 * of neighbours touching); `shutters`, `surround`: does it wear them (a block of more than `shuttersUpTo` levels,
 * 4 unless said, never wears shutters); `balconies`: [{ from, kind, railing, depth, levels, alternate?, every?, group? }], the FIRST rule whose
 * `from` the building's count of levels reaches applies (the tallest first). `levels`: 'noble' (the second floor and the top
 * one, a Haussmann block's two running balconies), 'first' (the first floor), 'upper' (every floor above the
 * ground); `alternate`: one window in two; `every`: one window in so many, the middle one of each run, so that a short wall has none (seen on street
 * photos of Lyon's États-Unis and Villeurbanne's Gratte-ciel: a block of the 1930s has few balconies, in a stack); `group`: so many windows share a balcony, the next has none.
 *   - before 1700: small windows set far apart, shutters, stone surrounds, no balcony;
 *   - 1700-1849: taller windows, closer, shutters, surrounds, no balcony;
 *   - 1850-1914: tall French windows; a block of five levels or more has its two running balconies of
 *     ironwork, a house of three or four levels single ones on its first floor;
 *   - 1915-1945: wider windows, shutters, no surround; a block of four levels or more has masonry balconies,
 *     one window in four;
 *   - 1946-1975: wide windows far apart, no shutters (roller blinds), no surround; a block of four levels or
 *     more has balconies two windows wide on every floor;
 *   - after 1975: wide windows, no shutters, no surround; a block of three levels or more has deep glazed balconies two
 *     windows wide on every floor (seen on street photos of Bordeaux, Montpellier and Nantes: most of its windows open on one).
 */
/**
 * Leaf shutters on a building as tall as this at most: 4, and 3 from 1850 to 1914 (seen on street photos of
 * Lyon, Montpellier and Paris: a city block of that time has none; its blinds fold into the window. The older
 * houses of a small town keep theirs on four levels: seen at Pézenas and Uzès).
 */
const SHUTTERS_UP_TO = 4, OLD_SHUTTERS_UP_TO = 3;
/**
 * The guard of a French window (a « balconnet »): seen on street photos of Lyon, Montpellier and Paris, every
 * tall window of a building of before 1915 has its own ironwork, on a slab as shallow as a balcony may be.
 */
const WINDOW_GUARD = Object.freeze({ kind: 'single', railing: 'bars', depth: 0.4 });
/** A guard on a building of this many levels at least: a house of one floor has a plain window with a sill. */
const GUARD_FROM = 3;
/**
 * WHAT A REGION CHANGES in a period: { window?, guard? (false: none), shutters? (false: none) }, by the region
 * of the rules (ruleRegionOf: finer than the palettes'). Alsace before 1850: seen on street photos of Eguisheim
 * and Obernai, a low window on a sill, nearly square, and no ironwork in front of it. Flanders and Artois before
 * 1915: seen at Lille and Arras, no leaf shutters on the brick and stone houses, however low; `unknown`: a building
 * whose year is not known (most of an old centre: seen at Arras, where they alone kept shutters).
 */
const REGION_RULES = Object.freeze({
  alsace: { '1700-1849': { window: Object.freeze({ largeur: 1, hauteur: 1.25, y: 0.95 }), guard: false } },
  flanders: { 'before-1700': { shutters: false }, '1700-1849': { shutters: false }, '1850-1914': { shutters: false }, unknown: { shutters: false } },
});
export const ERA_RULES = Object.freeze({
  'before-1700': { window: { largeur: 0.8, hauteur: 1.1, y: 1 }, spacing: 3.2, shutters: true, surround: true, balconies: [] },
  '1700-1849': { window: { largeur: 1, hauteur: 1.6, y: 0.8 }, spacing: 2.4, shutters: true, surround: true, guard: WINDOW_GUARD, balconies: [] },
  '1850-1914': { window: { largeur: 1.1, hauteur: 2, y: 0.5 }, spacing: 2.6, shutters: true, shuttersUpTo: OLD_SHUTTERS_UP_TO, surround: true, guard: WINDOW_GUARD, balconies: [
    { from: 5, kind: 'running', railing: 'bars', depth: 0.8, levels: 'noble' },
    { from: 3, kind: 'single', railing: 'bars', depth: 0.6, levels: 'first' }] },
  '1915-1945': { window: { largeur: 1.2, hauteur: 1.5, y: 0.9 }, spacing: 3, shutters: true, surround: false, balconies: [
    { from: 4, kind: 'single', railing: 'wall', depth: 0.8, levels: 'upper', every: 4 }] },
  '1946-1975': { window: { largeur: 1.6, hauteur: 1.4, y: 0.9 }, spacing: 3.4, shutters: false, surround: false, balconies: [
    { from: 4, kind: 'running', railing: 'bars', depth: 1, levels: 'upper', group: 2 }] },
  'after-1975': { window: { largeur: 1.5, hauteur: 1.35, y: 0.9 }, spacing: 3.2, shutters: false, surround: false, balconies: [
    { from: 3, kind: 'running', railing: 'glass', depth: 1.5, levels: 'upper', group: 2, everySide: true }] },
});

/**
 * The balcony of a window, by its style (facadeStyleOf's `balcony`): { kind, railing, depth } or null. `level`:
 * the window's level, 0 the ground floor; `count`: how many levels the building has; `bay`: the window's rank
 * along its wall. Never on the ground floor.
 */
export function balconyAt(balcony, level, count, bay = 0){
  if (!balcony || level < 1 || level >= count) return null;
  const on = balcony.levels === 'noble' ? level === 2 || level === count - 1 : balcony.levels === 'first' ? level === 1 : true;
  if (!on || (balcony.alternate && bay % 2 === 1) || (balcony.every > 0 && bay % balcony.every !== balcony.every >> 1)) return null;
  // In groups: `group` windows share a balcony, the next one has none (it cuts the run: balconies.js).
  if (balcony.group > 0 && bay % (balcony.group + 1) === balcony.group) return null;
  return { kind: balcony.kind, railing: balcony.railing, depth: balcony.depth };
}

/** The region of a point (WGS 84): rough boxes, enough for a palette. */
export function regionOf(lat, lon){
  if (lat > 47.4 && lat < 49.1 && lon > 6.8 && lon < 8.3) return 'alsace';
  if (lat < 46) return 'south';
  return 'north';
}

/** The region whose rules a point follows (REGION_RULES): Flanders and Artois apart from the rest of the North. */
export function ruleRegionOf(lat, lon){
  if (lat > 50 && lon > 1.5 && lon < 4.5) return 'flanders';
  return regionOf(lat, lon);
}

/**
 * A BLOCK OF FLATS OF AFTER 1945 HAS A FLAT ROOF: a dwelling built from 1946 on, of FLAT_ROOF_LEVELS or more.
 * Seen on street photos of Marseille, Toulouse and Strasbourg: the slabs and towers are flat, while the LiDAR
 * reads their lift housings and stepped tops as slopes (rises of 2 to 5 m; the share of sloping cells does not
 * tell them from a pitched roof: 0.4 to 0.8 on these flat roofs).
 */
export const FLAT_ROOF_FROM = 1946, FLAT_ROOF_LEVELS = 5;
export function flatRoofedBlock({ type, year, levels } = {}){
  return DWELLINGS.includes(type) && Number.isFinite(year) && year >= FLAT_ROOF_FROM && levels >= FLAT_ROOF_LEVELS;
}

/** A number from a string or a number, the same every time (FNV-1a). */
function hash(seed){
  let h = 0x811c9dc5;
  for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/**
 * The facade of one building: { shutters, shutterColour, surround, shopWindows, era, window, spacing, balcony,
 * guard } (`guard`: the ironwork every upper window of the street side has when it has no balcony, or null;
 * `window` and `guard` are the period's, as its region changes them: REGION_RULES).
 * `type`: its OSM `building` value; `levels`: its number of levels; `lat`, `lon`: where it stands; `seed`: its
 * id (OSM or survey); `shop`: does it hold a shop (an OSM shop inside its footprint, or a commercial use);
 * `year`: the year it was built, when known. A DWELLING of a known era follows ERA_RULES (`era`; `balcony`: the
 * rule for its count of levels, read by balconyAt, or null); any other building, and a dwelling of unknown
 * year, has the plain window and no balcony (`era`: null).
 */
export function facadeStyleOf({ type = 'yes', levels = 1, lat = 46, lon = 2, seed = 0, shop = false, year = null } = {}){
  const place = regionOf(lat, lon), region = REGIONS[place];
  const dwelling = DWELLINGS.includes(type);
  const era = dwelling ? eraOf(year) : null, rules = era ? ERA_RULES[era] : null;
  const ruled = ruleRegionOf(lat, lon);
  const local = (REGION_RULES[ruled] && REGION_RULES[ruled][era || 'unknown']) || {};
  const shutters = !WITHOUT_SHUTTERS.includes(type) && levels <= ((rules && rules.shuttersUpTo) || SHUTTERS_UP_TO) && (!rules || rules.shutters) && local.shutters !== false;
  return {
    shutters,
    shutterColour: shutters ? region.shutters[hash(seed) % region.shutters.length] : null,
    surround: dwelling && (!rules || rules.surround) ? region.surround : null,
    shopWindows: !!shop,
    era,
    window: rules ? local.window || rules.window : PLAIN_WINDOW,
    spacing: rules ? rules.spacing : PLAIN_SPACING,
    balcony: (rules && rules.balconies.find(r => levels >= r.from)) || null,
    guard: (rules && local.guard !== false && levels >= GUARD_FROM && rules.guard) || null,
  };
}
