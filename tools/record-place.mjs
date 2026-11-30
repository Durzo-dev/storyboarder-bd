// tools/record-place.mjs — records a real place's requests for the offline tests (docs/en/testing-method.md,
// « Driving the application »): the driven application imports the place for real, and every answer is written
// to tests/fixtures/places/<id>/ (electron/bibliotheque/request-tape.js). Needs the network.
//
//   node tools/record-place.mjs <id>          (ids: tests/fixtures/places/places.mjs)
//
// The store's searches are simulated (STORYBOARD_SIMULER_STORE): a recording asks no account of anyone.

import { readdirSync, statSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchApp } from './app-driver.mjs';
import { PLACES, placeDir } from '../tests/fixtures/places/places.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Imports `place` ({ name, lat, lon, size_m, detail }) through the AI connection and waits for its Scene.
 * Returns the Scene's list item (id, buildings, paths, zones, objects, place).
 */
export async function importPlace(driven, place, { timeoutMs = 300000 } = {}) {
  const args = { place: place.name, lat: place.lat, lon: place.lon, size_m: place.size_m, detail: place.detail };
  const r = await driven.mcp('create_scene_from_place', args);
  if (r.isError) throw new Error(r.content.map(c => c.text).join(' '));
  if (r.structuredContent && !r.structuredContent.pending) return r.structuredContent;
  // The tool answered that the import goes on: the Scene appears in the list once built.
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    await new Promise(ok => setTimeout(ok, 2000));
    const l = await driven.mcp('list_scenes', {});
    const s = l.structuredContent.scenes.find(x => x.place && Math.abs(x.place.lat - place.lat) < 1e-9);
    if (s) return s;
  }
  throw new Error(`the import of ${place.name} did not end in ${timeoutMs} ms`);
}

async function main(id) {
  const place = PLACES[id];
  if (!place) { console.error(`usage: node tools/record-place.mjs <${Object.keys(PLACES).join('|')}>`); process.exit(2); }
  const dir = join(ROOT, placeDir(id));
  if (existsSync(dir)) for (const f of readdirSync(dir)) rmSync(join(dir, f));
  const driven = await launchApp({ tape: `record:${dir}`, env: { STORYBOARD_SIMULER_STORE: '1' } });
  driven.app.process().stdout.on('data', (d) => process.stdout.write(d));
  try {
    const scene = await importPlace(driven, place);
    console.log(JSON.stringify(scene));
    await new Promise(ok => setTimeout(ok, 3000));
  } finally { await driven.close(); }
  const files = readdirSync(dir);
  const bytes = files.reduce((n, f) => n + statSync(join(dir, f)).size, 0);
  console.log(`${files.length - 1} answers, ${(bytes / 1024).toFixed(0)} KB in ${placeDir(id)}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv[2]).catch((e) => { console.error(e); process.exit(1); });
}
