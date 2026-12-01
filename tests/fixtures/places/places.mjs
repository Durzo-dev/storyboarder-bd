// The real places replayed offline by tests/app/ (electron/bibliotheque/request-tape.js): where each one is and
// how large. Their answers are recorded beside this file by `node tools/record-place.mjs <id>`: public data
// (OpenStreetMap, ODbL; IGN and the CSTB's BDNB, Licence Ouverte 2.0; GBIF; INRAE), credited in tools/licences/. « Detailed » level:
// neither street photos nor store models are part of a recording.
export const PLACES = {
  // A village centre: timber-framed houses, the church, the castle square with its chapel.
  eguisheim: { name: 'Eguisheim', lat: 48.0426, lon: 7.3058, size_m: 150, detail: 'detailed' },
  // A city square: the tram, cafe terraces, buildings with balconies, the opera house.
  comedie: { name: 'Place de la Comédie', lat: 43.6084, lon: 3.8795, size_m: 150, detail: 'detailed' },
};

/** The folder of a place's recording, from the repository's root. */
export const placeDir = (id) => `tests/fixtures/places/${id}`;
