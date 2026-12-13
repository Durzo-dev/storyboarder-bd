/**
 * tests/mcp-building-tools.test.mjs: the tools that correct a building (set_building, set_openings, src/mcp-building-tools.js)
 * on a real Scene (Eguisheim laid as an import lays it, tests/fixtures/osm-eguisheim.json, © OpenStreetMap contributors, ODbL),
 * through a stand-in for `deps.change` that runs `apply` on the Scene's live objects as the journal's wrapper does. The
 * decisions are in tests/building-corrections.test.mjs; the wrapper's own in tests/mcp.test.mjs.
 */
import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { handleMessage } = await import('../src/mcp-protocol.js');
const { makeTools } = await import('../src/mcp-tools.js');
const { translateOsm } = await import('../src/osm-scene.js');
const { sceneContentOf } = await import('../src/real-place-import.js');
const { layRealPlace } = await import('../src/real-place-lay.js');
const { createScene } = await import('../src/scenes.js');
const { buildingLabel, openingsLabel } = await import('../src/mcp-building-tools.js');
const R = await import('../src/building-reading.js');

const call = (tools, name, args) => handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { tools, serverInfo: { name: 'storyboarder', version: 't' } });

describe('MCP, the tools that correct a building, on a real Scene', () => {
  const village = JSON.parse(readFileSync(new URL('./fixtures/osm-eguisheim.json', import.meta.url), 'utf8'));
  const centre = { lat: (village.bbox.sud + village.bbox.nord) / 2, lon: (village.bbox.ouest + village.bbox.est) / 2 };
  let n = 0;
  const content = sceneContentOf(translateOsm(village, { centre, halfSize: 100 }), { panelId: 'P', newId: () => `rp${++n}` });
  const scene = createScene();
  scene.name = 'Eguisheim';
  layRealPlace(scene, { ...content, elements: [] }, { halfSize: 100, newObject: () => null });
  const objects = scene.pages[0].objects;
  const calls = [];
  const tools = makeTools({
    scenes: () => [scene],
    change: async (s, meta, apply) => { calls.push(meta); return apply(objects); },
  });
  // A building with a ground floor of outer walls long enough to dress, and two levels or more.
  const candidates = objects.filter(o => o.objType === 'batiment' && R.locateFacades(o.batiment).facades.some(f => f.length > 6));
  const subject = candidates.find(o => o.batiment.niveaux.length >= 2) || candidates[0];
  const levelsOf = (o) => R.locateFacades(o.batiment).levels.filter(l => l.elevation > -1e-9).length;
  const facades = R.locateFacades(subject.batiment).facades.filter(f => f.length > 6);
  const ids = { scene_id: scene.id, building_id: subject.id };
  const state = () => JSON.stringify(objects);

  test('both tools are listed after scene_preview, with closed schemas and descriptions that name their handles', () => {
    const mine = tools.filter(t => ['set_building', 'set_openings'].includes(t.name));
    assert.deepEqual(mine.map(t => t.name), ['set_building', 'set_openings']);
    assert.ok(tools.findIndex(t => t.name === 'set_building') > tools.findIndex(t => t.name === 'scene_preview'));
    for (const t of mine) {
      assert.equal(t.inputSchema.additionalProperties, false);
      assert.match(t.description, /read_building/);
      assert.ok(t.description.length > 600, `${t.name} says enough for a first call`);
    }
    assert.match(tools.find(t => t.name === 'set_openings').description, /LEFT/);
    assert.match(tools.find(t => t.name === 'set_building').description, /pierre/);
  });

  test('set_building: levels, facade and roof in ONE journaled call, labelled in both languages under the building\'s name, framed on it', async () => {
    const before = levelsOf(subject);
    const r = (await call(tools, 'set_building', { ...ids, levels: { heights_m: [4.3, 5] }, facade: { material: 'pierre', colour: '#e9dfc6' }, roof: { shape: 'quatre-pans', slope_deg: 45, covering: 'ardoise', colour: '#59606b' } })).result;
    assert.ok(!r.isError, r.content[0].text);
    const meta = calls[calls.length - 1];
    const move = before === 2 ? '2 levels' : `${before} ${before === 1 ? 'level' : 'levels'} → 2 levels`;
    assert.equal(meta.label.en, `${move} (4.3 and 5 m); Dressed stone facade, slate hipped roof, slope 45°, grey tint`);
    assert.match(meta.label.fr, /^\d niveaux?( → 2 niveaux)? \(4,3 et 5 m\); Façade en pierre de taille, toit à quatre pans en ardoise, pente 45°, teinte grise$/);
    assert.equal(meta.group, subject.name || subject.batiment.nom);
    assert.deepEqual(meta.ids, [subject.id]);
    const b = subject.batiment;
    assert.deepEqual(b.niveaux.map(l => l.hauteur), [4.3, 5]);
    assert.equal(b.facade.texture, 'int:facade:pierre');
    assert.equal(r.structuredContent.changed, true);
    assert.match(r.content[0].text, /Levels: \d → 2/);
    assert.match(r.content[0].text, /scene_preview/);
    const { encombrementDuBatiment } = await import('../src/batiment-element.js');
    assert.ok(Math.abs(subject.realHeightFloor - encombrementDuBatiment(b).hauteur) < 1e-9, 'the element\'s real height is the building\'s (the editor\'s own gesture)');
  });

  test('set_openings: windows on the facades named, the label says the size and the rhythm, the answer counts per level', async () => {
    const f = facades[0];
    const r = (await call(tools, 'set_openings', { ...ids, facades: [f.id], levels: [0], windows: { spacing_m: 3.4, width_m: 1.3, height_m: 2.4, sill_m: 0.7 } })).result;
    assert.ok(!r.isError, r.content[0].text);
    const meta = calls[calls.length - 1];
    assert.equal(meta.label.en, 'Windows 1.3 × 2.4 m, every 3.4 m, 1 facade (level 0)');
    assert.equal(meta.label.fr, 'Fenêtres 1,3 × 2,4 m, tous les 3,4 m, 1 façade (niveau 0)');
    assert.match(r.content[0].text, /Level 0: \d+ windows? laid/);
    const read = (await call(tools, 'read_building', ids)).result.structuredContent;
    const facade = read.facades.find(x => x.id === f.id);
    assert.equal(facade.levels[0].window.width_m, 1.3);
    assert.equal(facade.levels[0].windows, r.structuredContent.account.openings.totals.laid);
  });

  test('set_openings: a door at a bay, then blind; labels', async () => {
    const f = facades[0];
    const r = (await call(tools, 'set_openings', { ...ids, facades: [f.id], door: { bay: 1, width_m: 1.2, height_m: 2.8, glazed: true, leaves: 2 } })).result;
    assert.ok(!r.isError, r.content[0].text);
    assert.equal(calls[calls.length - 1].label.en, 'Door 1.2 × 2.8 m');
    assert.equal(calls[calls.length - 1].label.fr, 'Porte 1,2 × 2,8 m');
    const door = (await call(tools, 'read_building', ids)).result.structuredContent.facades.find(x => x.id === f.id).levels[0].doors.find(d => d.width_m === 1.2);
    assert.equal(door.bay, 1);
    const blind = (await call(tools, 'set_openings', { ...ids, facades: [f.id], blind: true })).result;
    assert.equal(calls[calls.length - 1].label.en, '1 facade made blind');
    assert.equal(calls[calls.length - 1].label.fr, '1 façade aveuglée');
    assert.equal((await call(tools, 'read_building', ids)).result.structuredContent.facades.find(x => x.id === f.id).openings, 0);
    assert.match(blind.content[0].text, /Blind: level 0: \d+ openings? removed/);
  });

  test('a refused call changes nothing, goes through no journal, and says why with the way out', async () => {
    const before = state(), n0 = calls.length;
    const cases = [
      [{ ...ids, levels: { heights_m: [4, 30] } }, 'set_building', /between 2 and 10 m/],
      [{ ...ids, facade: { material: 'int:sol:herbe' } }, 'set_building', /does not serve exterior walls/],
      [{ ...ids, facade: { material: 'unobtainium' } }, 'set_building', /Valid: .*int:facade:pierre/],
      [{ ...ids, roof: { slope_deg: 70 } }, 'set_building', /between 5 and 60/],
      [{ ...ids }, 'set_building', /Give levels, facade and\/or roof/],
      [{ ...ids, facades: ['f99'], windows: { bays: 2 } }, 'set_openings', /No facade "f99".*read_building/],
      [{ ...ids, facades: ['f0'] }, 'set_openings', /Say what to do/],
      [{ ...ids, facades: ['f0'], windows: { bays: 2, spacing_m: 3 } }, 'set_openings', /bays .* or spacing_m/],
      [{ ...ids, building_id: 'nope', facade: { colour: '#aaaaaa' } }, 'set_building', /read_scene/],
      [{ ...ids, facade: { colour: '#aaaaaa' }, extra: 1 }, 'set_building', /extra: is not a known argument/],
    ];
    for (const [args, name, re] of cases) {
      const r = (await call(tools, name, args)).result;
      assert.equal(r.isError, true, JSON.stringify(args));
      assert.match(r.content[0].text, re);
    }
    assert.equal(state(), before, 'the Scene is byte-identical');
    assert.equal(calls.length, n0, 'no change was asked of the journal');
  });

  test('a call that changes nothing says so and is not journaled', async () => {
    await call(tools, 'set_building', { ...ids, facade: { colour: '#aaaaaa' } });
    const n0 = calls.length, before = state();
    const r = (await call(tools, 'set_building', { ...ids, facade: { colour: '#aaaaaa' } })).result;
    assert.ok(!r.isError);
    assert.match(r.content[0].text, /nothing changed/);
    assert.equal(r.structuredContent.changed, false);
    assert.equal(calls.length, n0);
    assert.equal(state(), before);
  });

  test('an unnamed building is grouped under a readable fallback; labels read well in both languages', () => {
    const request = { facade: { colour: '#e9dfc6' } };
    assert.deepEqual(buildingLabel(request, { facade: { texture: null, colour: '#e9dfc6' } }), { en: 'Pale beige facade', fr: 'Façade beige clair' });
    assert.deepEqual(buildingLabel({ facade: { material: 'pierre' }, roof: { covering: 'ardoise' } }, { facade: { texture: 'int:facade:pierre', colour: null } }),
      { en: 'Dressed stone facade, slate roof', fr: 'Façade en pierre de taille, toit en ardoise' });
    assert.deepEqual(buildingLabel({}, { levels: { before: { count: 3 }, after: { count: 3, levels: [{ height_m: 3 }, { height_m: 3 }, { height_m: 2.6 }] } } }),
      { en: '3 levels (3, 3 and 2.6 m)', fr: '3 niveaux (3, 3 et 2,6 m)' });
    assert.equal(openingsLabel({ facades: ['dressed'], windows: { bays: 5, type: 'bay' } }).en, 'Bays 2.4 × 2.2 m, 5 per facade');
    assert.equal(openingsLabel({ facades: ['dressed'], blind: true }).fr, 'Façades percées aveuglées');
  });
});
