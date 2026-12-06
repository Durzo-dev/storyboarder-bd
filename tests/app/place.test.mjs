// Covers a real place imported OFFLINE in the real application: the import's requests are replayed from
// tests/fixtures/places/<id>/ (electron/bibliotheque/request-tape.js), the network is never asked, and the
// Scene is populated and drawn in 3D. One application per place.
// Excludes: the « Realistic » level (street photos, store models: none is recorded), the place search and the
// map of the window (its tiles are not the import's). Run with `npm run test:app`.

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchApp, settle } from '../../tools/app-driver.mjs';
import { importPlace } from '../../tools/record-place.mjs';
import { PLACES, placeDir } from '../fixtures/places/places.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = process.env.APP_SHOTS_DIR || null;
function keep(name, bytes) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, name), bytes);
}

/**
 * What each replayed place must hold at least. Real values (Detailed level): Eguisheim 76 buildings, 78
 * paths, 5 zones, 32 objects; the Comédie 33 buildings (its two tram shelters are shelters), 52 paths, 7 zones, 133 objects (its café terraces). A source that stopped
 * being read (the survey, the cadastre, the trees) or an extract cut short falls well under.
 */
const EXPECTED = {
  eguisheim: { buildings: 70, paths: 50, zones: 3, objects: 10 },
  comedie: { buildings: 28, paths: 35, zones: 5, objects: 80 },
};

for (const id of Object.keys(PLACES)) {
  describe(`${PLACES[id].name}, replayed`, () => {
    let driven, scene;
    before(async () => {
      // The store's searches are simulated too (the monuments' models): nothing leaves the computer.
      driven = await launchApp({ tape: `replay:${join(ROOT, placeDir(id))}`, env: { STORYBOARD_SIMULER_STORE: '1' } });
      await settle(driven.page, 1000);
      scene = await importPlace(driven, PLACES[id], { timeoutMs: 180000 });
    });
    after(async () => { if (driven) await driven.close(); });

    test('the Scene is populated: buildings, paths, zones, objects', () => {
      const want = EXPECTED[id];
      for (const k of Object.keys(want)) assert.ok(scene[k] >= want[k], `${k}: ${scene[k]} (at least ${want[k]})`);
      assert.equal(scene.place.country, 'fr');
      assert.equal(scene.place.size_m, PLACES[id].size_m);
    });

    if (id === 'eguisheim') {
      test('the church is cut into parts of different heights, and is still one monument', async () => {
        const r = await driven.page.evaluate(async () => {
          const { currentPage } = await import('./state.js');
          const { monumentsOf, monumentParts } = await import('./monuments.js');
          const objects = currentPage().objects;
          const church = objects.find(o => o.monument && /Saints-Pierre-et-Paul/.test(o.monument.name));
          const { meanWidth } = await import('./height-reading.js');
          const parts = church ? monumentParts(objects, church) : [];
          const roofOf = (o) => o.batiment.niveaux.reduce((p, q) => (q.elevation > p.elevation ? q : p)).toit.type;
          const ground = (o) => o.batiment.murs.filter(m => m.niveauId === o.batiment.niveaux[0].id).map(m => m.a);
          return { parts: parts.length, roofs: parts.map(roofOf).sort(), listed: monumentsOf(objects).map(o => o.monument.name).sort(),
            narrowest: Math.min(...objects.filter(o => o.batiment && !(o.batiment.elements || []).length).map(o => meanWidth(ground(o)))) };
        });
        // Real values: 3 parts (the nave, the north aisle, the south aisle with the porch); 3 monuments listed,
        // each once. No part in a strip, and the two aisles lean on the nave (one slope each).
        assert.equal(r.parts, 3, `${r.parts} parts`);
        assert.deepEqual(r.roofs, ['deux-pans', 'un-pan', 'un-pan']);
        assert.ok(r.narrowest >= 1.5, `a building ${r.narrowest} m wide`);
        assert.deepEqual(r.listed, ['Chapelle Saint-Léon IX', 'Château Saint-Léon Pfalz', 'Église Saints-Pierre-et-Paul']);
      });
    }

    if (id === 'comedie') {
      test('a ground mapped as a circle is a round Zone: the Place de Compostelle', async () => {
        const round = await driven.page.evaluate(async () => {
          const { currentPage } = await import('./state.js');
          return currentPage().objects.filter(o => o.tracéType === 'terrain' && o.world && o.world.shape === 'round').map(o => [o.name, o.world.w, !!o.world.masque]);
        });
        // Real value: one, 16.18 m across.
        assert.equal(round.length, 1);
        assert.equal(round[0][0], 'Place de Compostelle');
        assert.ok(Math.abs(round[0][1] - 16.2) < 0.5 && round[0][2] === false, JSON.stringify(round));
      });
      test('the flights of steps are imported as steps, with their number of steps; the car park under the square is not laid', async () => {
        const r = await driven.page.evaluate(async () => {
          const { currentPage } = await import('./state.js');
          const objects = currentPage().objects;
          const flights = objects.filter(o => o.tracéType === 'escalier');
          return { flights: flights.length, counted: flights.filter(o => o.stepCount > 0).length, widths: [...new Set(flights.map(o => o.world.width))],
            asphalt: objects.filter(o => o.tracéType === 'terrain' && o.terrainType === 'bitume').map(o => o.name),
            beds: objects.filter(o => o.tracéType === 'terrain' && o.terrainType === 'eau').map(o => o.bed || null) };
        });
        // Real values: 24 flights (the curved steps between the two squares, by stretches), 21 with their step_count.
        assert.ok(r.flights >= 20 && r.counted >= 15, JSON.stringify(r));
        assert.deepEqual(r.widths, [1.5]);
        assert.deepEqual(r.asphalt, [], 'the Parking Comédie is underground');
        // The fountain's basin, three rings of water: each with its bed of stone.
        assert.deepEqual(r.beds, ['pierre', 'pierre', 'pierre']);
      });
      test('the tramway is imported: two tracks embedded in the square', async () => {
        const tracks = await driven.page.evaluate(async () => {
          const { currentPage } = await import('./state.js');
          return currentPage().objects.filter(o => o.tracéType === 'rails').map(o => [o.name, o.railStyle, o.world.width]);
        });
        assert.deepEqual(tracks, [['Tramway', 'noye', 2.6], ['Tramway', 'noye', 2.6]]);
      });
    }

    test('the imported grounds come with their exact outline, beside their mask', async () => {
      const zones = await driven.page.evaluate(async () => {
        const { currentPage } = await import('./state.js');
        return currentPage().objects.filter(o => o.tracéType === 'terrain').map(o => [!!(o.world.outline && o.world.outline.length >= 3), !!o.world.masque, o.world.shape || '']);
      });
      // Real values: Eguisheim 5 Zones, the Comédie 7 (6 outlined, 1 round).
      const outlined = zones.filter(z => z[0]);
      assert.ok(outlined.length >= 2, JSON.stringify(zones));
      assert.ok(outlined.every(z => z[1]), 'an outlined Zone keeps its mask');
    });

    test('every request was answered by the recording', async () => {
      assert.deepEqual(await driven.tapeMissing(), []);
    });

    test('the Scene is drawn in 3D: its preview is not one flat colour', async () => {
      const r = await driven.mcp('scene_preview', { scene_id: scene.id, view: { distance: 120, pitch: 40, facing: 30 } });
      const img = r.content.find(p => p.type === 'image');
      const bytes = Buffer.from(img.data, 'base64');
      keep(`place-${id}.jpg`, bytes);
      // Real values: 149 KB (Eguisheim) and 126 KB (the Comédie): roofs, facades, paved grounds. A Scene that drew
      // nothing but its sky or one flat ground compresses to a few KB.
      assert.ok(bytes.length > 30000, `the preview weighs ${bytes.length} bytes`);
    });

    test('nothing was thrown in the page', () => {
      assert.deepEqual(driven.errors, []);
    });
  });
}
