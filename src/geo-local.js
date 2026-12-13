/**
 * @file geo-local.js
 * Local metres around a geographic centre: the frame of a Scene built from a real place. PURE.
 */

const EARTH_RADIUS = 6371008.8;
const DEG = Math.PI / 180;

/**
 * Local metres around `centre` ({lat, lon}): an equirectangular projection, exact enough on 400 m (the
 * error grows with the square of the distance: well under a centimetre here). x to the east, z to the SOUTH
 * (north is up in the top view), as the Scene's frame.
 */
export function projector(centre){
  const kx = EARTH_RADIUS * DEG * Math.cos(centre.lat * DEG), kz = EARTH_RADIUS * DEG;
  return {
    toLocal: (p) => ({ x: (p.lon - centre.lon) * kx, z: -(p.lat - centre.lat) * kz }),
    toGeo: (q) => ({ lat: centre.lat - q.z / kz, lon: centre.lon + q.x / kx }),
  };
}

/**
 * The geographic box of a square zone of `halfSize` metres around `centre` ({ south, west, north, east }, degrees): the
 * box a real place's sources are asked for (the import, and the street photos an AI asks for later: the same box).
 */
export function zoneBbox(centre, halfSize){
  const { toGeo } = projector(centre);
  const nw = toGeo({ x: -halfSize, z: -halfSize }), se = toGeo({ x: halfSize, z: halfSize });
  return { south: se.lat, west: nw.lon, north: nw.lat, east: se.lon };
}
