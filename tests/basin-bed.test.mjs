// Covers the bed of a fountain's basin: at the import (src/osm-scene.js: every water Zone a fountain stands in
// gets a bed of stone), on the Zone object (src/real-place-import.js), in the catalogue of Grounds (the stone it
// names) and the wiring of its drawing (src/scene3d.js: laid on the relief under the flat sheet of water).
// Excludes: what it looks like (looked at on screenshots of the replayed Place de la Comédie).

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { translateOsm, BASIN_BED } from '../src/osm-scene.js';
import { zoneObject } from '../src/real-place-import.js';
import { GROUND_TYPE_DEFS } from '../src/constants.js';

const centre = { lat: 48, lon: 7 };
const dLat = 1 / 111320, dLon = 1 / (111320 * Math.cos(48 * Math.PI / 180));
const at = (x, z) => ({ lat: 48 - z * dLat, lon: 7 + x * dLon });
/** A hexagon of water, `r` metres around (cx, cz). */
const water = (id, cx, cz, r) => {
  const geometry = [];
  for (let k = 0; k <= 6; k++) { const a = Math.PI * 2 * k / 6; geometry.push(at(cx + Math.cos(a) * r, cz + Math.sin(a) * r)); }
  return { type: 'way', id, tags: { natural: 'water' }, geometry };
};
const fountain = { type: 'node', id: 9, ...at(0.5, 0.5), tags: { amenity: 'fountain' } };

describe('a fountain\'s basin has a bed of stone', () => {
  test('the stone is a Ground of the catalogue: the dressed stone already bundled, laid flat', () => {
    assert.equal(BASIN_BED, 'pierre');
    const stone = GROUND_TYPE_DEFS.find(d => d.id === 'pierre');
    assert.deepEqual([stone.label, stone.labelEn, stone.grain, stone.motifTailleReelle], ['Pierre', 'Stone', 'facade-pierre.couleur', true]);
    // 3 m across (a Ground's repeat is 12 000 over its tile in metres: 3000 for 4 m, 6000 for the 2 m cobbles).
    assert.equal(stone.repeat, 4000);
  });

  test('every water Zone a fountain stands in gets it, and no other', () => {
    // A basin of two rings, one in the other, with its fountain; a pond 60 m away, without.
    const t = translateOsm({ elements: [water(1, 0, 0, 7), water(2, 0, 0, 4), water(3, 60, 0, 7), fountain] }, { centre, halfSize: 100 });
    const bedOf = (id) => t.zones.find(z => z.osmId === id).bed;
    assert.deepEqual([bedOf(1), bedOf(2), bedOf(3)], ['pierre', 'pierre', undefined]);
    // Without a fountain: none.
    const bare = translateOsm({ elements: [water(1, 0, 0, 7)] }, { centre, halfSize: 100 });
    assert.equal(bare.zones[0].bed, undefined);
    // Simple level: no fountain is laid, so no bed either.
    const simple = translateOsm({ elements: [water(1, 0, 0, 7), fountain] }, { centre, halfSize: 100, detail: 'simple' });
    assert.equal(simple.zones[0].bed, undefined);
  });

  test('the Zone object keeps it; a Zone without one gets no field', () => {
    const t = translateOsm({ elements: [water(1, 0, 0, 7), water(3, 60, 0, 7), fountain] }, { centre, halfSize: 100 });
    const object = (id) => zoneObject(t.zones.find(z => z.osmId === id), { panelId: 'p', newId: () => 'z' });
    assert.equal(object(1).bed, 'pierre');
    assert.equal('bed' in object(3), false);
  });

  test('it is drawn under the water, laid on the relief, and is part of what redraws the Zone', () => {
    const scene = readFileSync(new URL('../src/scene3d.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const drawn = scene.slice(scene.indexOf("if (o.tracéType === 'terrain' && o.terrainType === 'eau') {"), scene.indexOf("} else if (o.tracéType === 'riviere') {"));
    // An unknown Ground, or a Zone with no triangles of its own (a plain rectangle): no bed, nothing thrown.
    assert.match(drawn, /const _bedDef = o\.bed && _tris \? GROUND_TYPE_DEFS\.find\(d => d\.id === o\.bed\) : null;\n\s*if \(_bedDef\) \{/);
    // The water is a flat sheet, never draped; the bed is, alone.
    assert.match(drawn, /draperSurLeRelief3D\(bed, _relief\);\n\s*group\.add\(bed\);/);
    assert.equal(scene.match(/o\.bed \|\| null/g).length, 2, 'the Zone\'s mesh and the Panel\'s picture');
  });
});
