/**
 * tests/helpers/ground-scene.mjs: a Scene to correct the ground and the objects of: Eguisheim laid as an import lays it
 * (tests/fixtures/osm-eguisheim.json, © OpenStreetMap contributors, ODbL: its Zone, roads, paths and low wall), with trees,
 * benches, a lamp and two fountain models laid by the import's own `layRealPlace` with the application's own factory of
 * built-in objects (src/new-object.js), three fences and a pond added.
 */
import './dom-stub.mjs';
import './render-stub.mjs';
import { readFileSync } from 'node:fs';

const { translateOsm } = await import('../../src/osm-scene.js');
const { sceneContentOf } = await import('../../src/real-place-import.js');
const { layRealPlace } = await import('../../src/real-place-lay.js');
const { createScene } = await import('../../src/scenes.js');
const { newBuiltInObject: newObject } = await import('../../src/new-object.js');

export { newObject };

/** The Scene: `{ scene, objects (the live array), panel, ids }`. */
export function groundScene(){
  const village = JSON.parse(readFileSync(new URL('../fixtures/osm-eguisheim.json', import.meta.url), 'utf8'));
  const centre = { lat: (village.bbox.sud + village.bbox.nord) / 2, lon: (village.bbox.ouest + village.bbox.est) / 2 };
  let n = 0;
  const content = sceneContentOf(translateOsm(village, { centre, halfSize: 100 }), { panelId: 'P', newId: () => `rp${++n}` });
  const trees = [0, 1, 2, 3, 4].map(i => ({ objType: 'arbre', essence: 'Platane', variante: 1, height: 8 + i, x: -30 + i * 6, z: 12 }));
  const others = [
    { objType: 'banc', x: 10, z: 20 }, { objType: 'banc', x: 14, z: 20 }, { objType: 'lampadaire', x: 0, z: 25 }, { objType: 'conifere', essence: 'Cedre', variante: 2, height: 12, x: -40, z: -30 },
    { objType: 'fontaine', modelFile: 'bank--fontaine-1.glb', modelName: 'Fountain 1', usage: 'fontaine', height: 1.8, modelRatio: 1.2, x: 30, z: 30 },
    { objType: 'fontaine', modelFile: 'bank--fontaine-2.glb', modelName: 'Fountain 2', usage: 'fontaine', height: 1.8, modelRatio: 1.2, x: 36, z: 30 },
  ];
  const scene = createScene();
  scene.name = 'Eguisheim';
  const { panel } = layRealPlace(scene, { ...content, elements: [...trees, ...others] }, { halfSize: 100, newObject });
  panel.lieu = { lat: centre.lat, lon: centre.lon, size_m: 200 };
  const objects = scene.pages[0].objects;
  // Three fences at the gate, a hedge, and a pond (the Zone's clone, water).
  const wall = objects.find(o => o.type === 'tracé' && o.tracéType === 'muret');
  const fenceIds = [];
  for (let i = 0; i < 3; i++) {
    const f = JSON.parse(JSON.stringify(wall));
    Object.assign(f, { id: `fence${i}`, tracéType: 'cloture', name: 'Palace gate', wallHeight: 0.8, color: '#7A5230' });
    delete f.traceTexture;
    objects.push(f); fenceIds.push(f.id);
  }
  const hedge = JSON.parse(JSON.stringify(wall));
  Object.assign(hedge, { id: 'hedge0', tracéType: 'haie', name: 'Garden hedge', wallHeight: 0.9, color: '#3A7A3A' });
  delete hedge.traceTexture;
  objects.push(hedge);
  const zone = objects.find(o => o.type === 'tracé' && o.tracéType === 'terrain');
  const pond = JSON.parse(JSON.stringify(zone));
  Object.assign(pond, { id: 'pond0', name: 'Pond', terrainType: 'eau' });
  delete pond.terrainColor;
  objects.push(pond);
  return { scene, objects, panel, zone, fenceIds };
}
