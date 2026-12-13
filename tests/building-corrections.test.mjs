/**
 * tests/building-corrections.test.mjs: correcting a building for the connected AI (src/building-corrections.js): levels,
 * windows, a door, blind facades, the facade finish and the roof, on buildings made with the editor's own functions and
 * read back with the reading's (read_building), so that the handles the AI reads are the ones it writes with.
 * The tools around it (labels, journal, answers) are in tests/mcp-building-tools.test.mjs.
 */
import './helpers/dom-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

const { creerBatiment } = await import('../src/batiment.js');
const { ajouterRectangle, ajouterMur } = await import('../src/batiment-trace.js');
const { ajouterEtage } = await import('../src/batiment-niveaux.js');
const { actualiserPieces } = await import('../src/batiment-pieces.js');
const { ajouterOuverture } = await import('../src/batiment-ouvertures.js');
const { fixerToit, toitDuNiveau } = await import('../src/batiment-toits.js');
const { installerTexturesUtilisateur } = await import('../src/textures-utilisateur.js');
const R = await import('../src/building-reading.js');
const C = await import('../src/building-corrections.js');

const fr = (en, f) => f;
const nothing = { buildings: [], zones: [], paths: [] };

/** A house of `w` by `d` metres with `levels` levels (levels' heights as given), walls' box centred on its origin. */
function house({ w = 20, d = 8, heights = [3, 3, 3], rot = 0 } = {}){
  const b = creerBatiment('h', fr);
  b.niveaux[0].hauteur = heights[0];
  ajouterRectangle(b, 'n0', { x: -w / 2, z: -d / 2 }, { x: w / 2, z: d / 2 }, 0.2);
  actualiserPieces(b, 'n0', fr);
  for (let k = 1; k < heights.length; k++) {
    const n = ajouterEtage(b, fr);
    n.hauteur = heights[k];
    ajouterRectangle(b, n.id, { x: -w / 2, z: -d / 2 }, { x: w / 2, z: d / 2 }, 0.2);
    actualiserPieces(b, n.id, fr);
  }
  b.niveaux.forEach((n, i) => { if (i) n.elevation = b.niveaux[i - 1].elevation + b.niveaux[i - 1].hauteur + n.dalle; });
  return { id: 'h', type: 'objet3d', objType: 'batiment', name: 'h', batiment: b, wxFloor: 0, wzFloor: 0, rotY: rot };
}
const read = (o) => R.readBuilding(o, nothing);
const snapshot = (b) => JSON.stringify(b);
const top = (b) => b.niveaux.slice().sort((p, q) => p.elevation - q.elevation).pop();
const levelOf = (b, index) => b.niveaux.slice().sort((p, q) => p.elevation - q.elevation)[index];
const opsOn = (b, murId) => b.ouvertures.filter(x => x.murId === murId);
const refuses = (b, request, re) => {
  const before = snapshot(b);
  assert.throws(() => C.correctBuilding(b, request), (e) => e instanceof C.CorrectionError && re.test(e.message), `${JSON.stringify(request)} refused with ${re}`);
  assert.equal(snapshot(b), before, 'nothing written');
};

describe('levels', () => {
  test('removing a level removes its walls and openings and says how many; the roof stays on the top level', () => {
    const o = house();
    const b = o.batiment;
    const wall = b.murs.find(m => m.niveauId === levelOf(b, 2).id);
    ajouterOuverture(b, wall.id, 0.5, { type: 'fenetre', largeur: 1, hauteur: 1.2, y: 0.9 });
    fixerToit(b, top(b).id, { type: 'quatre-pans', pente: 40, revetement: { texture: 'int:toit:ardoise', couleur: '#59606b' } });
    const { account, changed } = C.correctBuilding(b, { levels: { heights_m: [4.3, 5] } });
    assert.ok(changed);
    assert.equal(b.niveaux.length, 2);
    assert.equal(account.levels.levels_removed, 1);
    assert.equal(account.levels.openings_removed, 1);
    assert.deepEqual(b.niveaux.map(n => n.hauteur), [4.3, 5]);
    assert.equal(b.murs.some(m => !b.niveaux.some(n => n.id === m.niveauId)), false, 'no wall left on a removed level');
    assert.equal(toitDuNiveau(top(b)).type, 'quatre-pans', 'the roof is on the new top level');
    assert.equal(toitDuNiveau(top(b)).revetement.texture, 'int:toit:ardoise');
    assert.deepEqual(account.levels.after.levels.map(l => l.height_m), [4.3, 5]);
  });
  test('adding a level copies the top one with its openings; the roof moves up and the old top has none', () => {
    const o = house({ heights: [3, 3] });
    const b = o.batiment;
    const upper = levelOf(b, 1);
    ajouterOuverture(b, b.murs.find(m => m.niveauId === upper.id).id, 0.5, { type: 'fenetre', largeur: 1, hauteur: 1.2, y: 0.9 });
    fixerToit(b, upper.id, { type: 'deux-pans', pente: 35 });
    const { account } = C.correctBuilding(b, { levels: { heights_m: [3, 3, 3.5] } });
    assert.equal(b.niveaux.length, 3);
    assert.equal(account.levels.levels_added, 1);
    assert.equal(account.levels.openings_added, 1);
    assert.equal(b.ouvertures.length, 2);
    assert.equal(toitDuNiveau(top(b)).type, 'deux-pans');
    assert.equal(levelOf(b, 1).toit, undefined, 'the former top no longer carries the roof');
    assert.notEqual(top(b).toit, levelOf(b, 1).toit);
  });
  test('the numbers given are what you get; keep_total_height scales them so the walls rise as before', () => {
    const o = house({ heights: [3, 3, 3] });
    const topOf = (b) => top(b).elevation + top(b).hauteur;
    const before = topOf(o.batiment);
    const given = house({ heights: [3, 3, 3] }).batiment;
    C.correctBuilding(given, { levels: { heights_m: [2, 2] } });
    assert.deepEqual(given.niveaux.map(n => n.hauteur), [2, 2], 'as given');
    const kept = o.batiment;
    const { account } = C.correctBuilding(kept, { levels: { heights_m: [4, 5], keep_total_height: true } });
    assert.ok(Math.abs(topOf(kept) - before) < 0.01, `the walls still rise to ${before}: ${topOf(kept)}`);
    assert.ok(account.levels.total_height_kept);
    assert.ok(Math.abs(kept.niveaux[0].hauteur / kept.niveaux[1].hauteur - 4 / 5) < 0.01, 'in the proportion given');
  });
  test('a bare count keeps the total height and makes the levels equal', () => {
    const o = house({ heights: [3, 3, 3] });
    const b = o.batiment, before = top(b).elevation + top(b).hauteur;
    C.correctBuilding(b, { levels: { count: 2 } });
    assert.equal(b.niveaux.length, 2);
    assert.ok(Math.abs(top(b).elevation + top(b).hauteur - before) < 0.01);
    assert.equal(b.niveaux[0].hauteur, b.niveaux[1].hauteur);
  });
  test('heights outside the application\'s bounds are refused before anything is written, with the bounds', () => {
    const b = house().batiment;
    refuses(b, { levels: { heights_m: [4, 30] } }, /between 2 and 10 m/);
    refuses(b, { levels: { heights_m: [1, 3] } }, /between 2 and 10 m/);
    refuses(b, { levels: { heights_m: [3, 3], count: 2 } }, /heights_m .* or count|not both/);
    refuses(b, { levels: { count: 0 } }, /between 1 and 20/);
    // Keeping the total (9.4 m to the top of the walls) with heights in the proportion 2:9: the ground floor would be 1.67 m.
    refuses(b, { levels: { heights_m: [2, 9], keep_total_height: true } }, /Keeping the total height/);
  });
  test('a request half valid writes nothing: good levels, bad roof', () => {
    const b = house().batiment;
    refuses(b, { levels: { heights_m: [4, 4] }, roof: { slope_deg: 70 } }, /roof\.slope_deg must be between 5 and 60/);
  });
});

describe('the facades are the reading\'s: f<k> is the k-th OUTER wall, bays count from the left', () => {
  test('a partition wall first in the list does not shift the ids: f0 is the first outer wall, not the first wall', () => {
    const o = house({ heights: [3] });
    const b = o.batiment;
    ajouterMur(b, 'n0', { x: 0, z: -4 }, { x: 0, z: 4 }, 0.1);
    actualiserPieces(b, 'n0', fr);
    const partition = b.murs.pop();
    b.murs.unshift(partition);
    const located = R.locateFacades(b);
    assert.equal(located.facades.length, 4);
    assert.ok(!located.facades.some(f => f.wall.id === partition.id), 'the partition is not a facade');
    const f0 = located.facades.find(f => f.id === 'f0');
    assert.notEqual(f0.wall.id, b.murs[0].id, 'f0 is not the first wall of the list');
    C.correctBuilding(b, { openings: { facades: ['f0'], windows: { bays: 2, width_m: 1, height_m: 1.2 } } });
    assert.equal(opsOn(b, f0.wall.id).length, 2, 'laid on the outer wall');
    assert.equal(opsOn(b, partition.id).length, 0, 'nothing on the partition');
  });
  test('bays are numbered from the left as seen from outside on every facade, whichever way its wall runs: the door at bay 1 reads as bay 1', () => {
    for (const rot of [0, 1.2]) {
      const o = house({ heights: [3], rot });
      const b = o.batiment;
      for (const f of R.locateFacades(b).facades) {
        const id = f.id;
        C.correctBuilding(b, { openings: { facades: [id], windows: { bays: 3, width_m: 1, height_m: 1.2 } } });
        C.correctBuilding(b, { openings: { facades: [id], door: { bay: 1, width_m: 0.8 } } });
        const read1 = read(o).facades.find(x => x.id === id);
        const door = read1.levels[0].doors[0];
        assert.equal(door.bay, 1, `${id} (${read1.faces}): the door is in bay 1`);
        const windows = read1.levels[0].bays;
        assert.ok(door.from_left_m <= read1.length_m / 3, `${id}: bay 1 is at the left (${door.from_left_m} of ${read1.length_m})`);
        assert.deepEqual(windows, [1, 2, 3].filter(x => x <= read1.bays), 'the other two windows are bays 2 and 3');
      }
    }
  });
  test('skip_bays counts from the left too: the bay left blind is the one read_building numbers', () => {
    const o = house({ heights: [3] });
    const b = o.batiment;
    for (const f of R.locateFacades(b).facades) {
      C.correctBuilding(b, { openings: { facades: [f.id], windows: { bays: 4, width_m: 1, height_m: 1.2, skip_bays: [1] } } });
      const r = read(o).facades.find(x => x.id === f.id);
      const here = R.locateFacades(b).items.get(f.id).sort((p, q) => p.from_left_m - q.from_left_m);
      assert.equal(here.length, 3, `${f.id}: one of four left blind`);
      assert.ok(here[0].from_left_m > f.length / 4, `${f.id}: the blind bay is on the left (first window at ${here[0].from_left_m} of ${f.length})`);
      assert.equal(r.openings, 3);
    }
  });
});

describe('windows', () => {
  test('by spacing: floor((length − 0.6) / spacing) on each wall and level; the account says laid, replaced, per facade and level', () => {
    const o = house({ heights: [3, 3] });
    const b = o.batiment;
    const long = R.locateFacades(b).facades.find(f => f.length === 20);
    const { account } = C.correctBuilding(b, { openings: { facades: [long.id], windows: { spacing_m: 3.4, width_m: 1.3, height_m: 2, sill_m: 0.5 } } });
    const e = account.openings.facades[0];
    assert.equal(e.id, long.id);
    assert.deepEqual(e.levels.map(l => [l.level, l.laid]), [[0, 5], [1, 5]], 'floor(19.4 / 3.4) = 5');
    assert.equal(account.openings.totals.laid, 10);
    assert.equal(e.levels[0].axis_spacing_m, 4);
    assert.equal(b.ouvertures.length, 10);
  });
  test('levels: only those named; 0 is the ground floor; an unknown level is refused with the list', () => {
    const o = house({ heights: [3, 3, 3] });
    const b = o.batiment;
    const f = R.locateFacades(b).facades[0];
    C.correctBuilding(b, { openings: { facades: [f.id], levels: [1], windows: { bays: 2, width_m: 1, height_m: 1.2 } } });
    assert.deepEqual([0, 1, 2].map(i => b.ouvertures.filter(op => b.murs.find(m => m.id === op.murId).niveauId === levelOf(b, i).id).length), [0, 2, 0]);
    refuses(b, { openings: { facades: [f.id], levels: [5], windows: { bays: 2 } } }, /no level 5\. Its levels: 0, 1, 2/);
  });
  test('they REPLACE the wall\'s windows and bays and keep its doors', () => {
    const o = house({ heights: [3] });
    const b = o.batiment;
    const f = R.locateFacades(b).facades.find(x => x.length === 20);
    const m = f.wall;
    ajouterOuverture(b, m.id, 0.1, { type: 'fenetre', largeur: 1, hauteur: 1.2, y: 0.9 });
    ajouterOuverture(b, m.id, 0.3, { type: 'baie', largeur: 2, hauteur: 2.2, y: 0 });
    const door = ajouterOuverture(b, m.id, 0.9, { type: 'porte', largeur: 1, hauteur: 2.1, y: 0 }).ouverture;
    const { account } = C.correctBuilding(b, { openings: { facades: [f.id], windows: { bays: 3, width_m: 1, height_m: 1.2 } } });
    assert.equal(account.openings.facades[0].levels[0].replaced, 2);
    assert.ok(b.ouvertures.some(x => x.id === door.id), 'the door stayed');
    assert.equal(b.ouvertures.filter(x => x.type === 'fenetre').length, 3);
    assert.equal(b.ouvertures.filter(x => x.type === 'baie').length, 0);
  });
  test('what cannot be laid is counted with its reason, not an error: overlap with a door, too wide, sill too high', () => {
    const o = house({ heights: [3] });
    const b = o.batiment;
    const f = R.locateFacades(b).facades.find(x => x.length === 20);
    ajouterOuverture(b, f.wall.id, 0.5, { type: 'porte', largeur: 1.2, hauteur: 2.1, y: 0 });
    const { account } = C.correctBuilding(b, { openings: { facades: [f.id], windows: { bays: 5, width_m: 2.5, height_m: 1.2 } } });
    const l = account.openings.facades[0].levels[0];
    assert.equal(l.laid + (l.refused.overlap || 0), 5);
    assert.equal(l.refused.overlap, 1, 'the middle window meets the door');
    const narrow = house({ w: 20, d: 4, heights: [3] }).batiment;
    const side = R.locateFacades(narrow).facades.find(x => x.length === 4);
    const wide = C.correctBuilding(narrow, { openings: { facades: [side.id], windows: { bays: 2, width_m: 4.5, height_m: 1.2 } } });
    assert.equal(wide.account.openings.facades[0].levels[0].refused.too_wide, 2);
    const short = R.locateFacades(b).facades.find(x => x.length === 8);
    const tall = C.correctBuilding(b, { openings: { facades: [short.id], windows: { bays: 1, width_m: 1, height_m: 1, sill_m: 2.9 } } });
    assert.equal(tall.account.openings.facades[0].levels[0].refused.too_tall, 1);
    const low = C.correctBuilding(b, { openings: { facades: [short.id], windows: { bays: 1, width_m: 1, height_m: 2.5, sill_m: 0.9 } } });
    assert.equal(low.account.openings.facades[0].levels[0].clamped, 1, 'a window too tall for the ceiling is lowered, and says so');
  });
  test('shutters, surround and type: the editor\'s own fields; a bay takes neither', () => {
    const o = house({ heights: [3] });
    const b = o.batiment;
    const f = R.locateFacades(b).facades[0];
    C.correctBuilding(b, { openings: { facades: [f.id], windows: { bays: 2, width_m: 1, height_m: 1.2, shutters: '#5d7a8c', surround: '#e6dccb' } } });
    const w = b.ouvertures[0];
    assert.equal(w.volets, true); assert.equal(w.couleurVolets, '#5d7a8c'); assert.equal(w.encadrement, '#e6dccb');
    const looks = read(o).facades.find(x => x.id === f.id).levels[0].window;
    assert.equal(looks.shutters, 'open'); assert.equal(looks.surround, '#e6dccb');
    refuses(b, { openings: { facades: [f.id], windows: { type: 'bay', bays: 2, shutters: '#5d7a8c' } } }, /takes no shutters and no surround/);
    refuses(b, { openings: { facades: [f.id], windows: { bays: 2, shutters: 'blue' } } }, /colour written #rrggbb/);
  });
  test('a balcony goes on upper levels only; asked for the ground floor alone it is refused, with both it is laid above', () => {
    const o = house({ heights: [3, 3] });
    const b = o.batiment;
    const f = R.locateFacades(b).facades[0];
    refuses(b, { openings: { facades: [f.id], levels: [0], windows: { bays: 2, balcony: 'single' } } }, /upper level/);
    const { account } = C.correctBuilding(b, { openings: { facades: [f.id], windows: { bays: 2, width_m: 1, height_m: 1.2, balcony: 'running', railing: 'bars' } } });
    const [g, up] = account.openings.facades[0].levels;
    assert.equal(g.balconies, 0); assert.equal(g.balconies_refused, 2);
    assert.equal(up.balconies, 2);
    assert.ok(b.ouvertures.filter(x => x.balcony === 'running').length === 2);
  });
  test('refusals, all before a write: no facade named, an unknown facade, nothing to lay, both bays and spacing, bad sizes', () => {
    const b = house().batiment;
    refuses(b, { openings: { facades: [], windows: { bays: 1 } } }, /name the facades/);
    refuses(b, { openings: { facades: ['f9'], windows: { bays: 1 } } }, /No facade "f9".*f0, f1, f2, f3.*read_building/);
    refuses(b, { openings: { facades: ['f0'] } }, /Say what to do/);
    refuses(b, { openings: { facades: ['f0'], windows: {} } }, /bays .* or spacing_m/);
    refuses(b, { openings: { facades: ['f0'], windows: { bays: 2, spacing_m: 3 } } }, /bays .* or spacing_m/);
    refuses(b, { openings: { facades: ['f0'], windows: { bays: 2, width_m: 9 } } }, /width_m must be between 0\.3 and 6/);
    refuses(b, { openings: { facades: ['f0'], blind: true, windows: { bays: 2 } } }, /cannot go with/);
    refuses(b, { openings: { facades: ['all', 'f0'], windows: { bays: 2 } } }, /stands alone/);
  });
  test('"dressed" is the facades that carry openings today, "all" every facade of 1.5 m and more', () => {
    const o = house({ heights: [3] });
    const b = o.batiment;
    const [f0, f1] = R.locateFacades(b).facades;
    ajouterOuverture(b, f0.wall.id, 0.5, { type: 'fenetre', largeur: 1, hauteur: 1.2, y: 0.9 });
    const dressed = C.correctBuilding(b, { openings: { facades: ['dressed'], windows: { bays: 2, width_m: 1, height_m: 1.2 } } });
    assert.deepEqual(dressed.account.openings.facades.map(f => f.id), [f0.id]);
    assert.equal(opsOn(b, f1.wall.id).length, 0);
    const all = C.correctBuilding(b, { openings: { facades: ['all'], windows: { bays: 2, width_m: 1, height_m: 1.2 } } });
    assert.equal(all.account.openings.facades.length, 4);
    const bare = house({ heights: [3] }).batiment;
    refuses(bare, { openings: { facades: ['dressed'], windows: { bays: 2 } } }, /No facade carries an opening/);
  });
  test('a level cut differently has no wall over the facade: skipped and said', () => {
    const o = house({ heights: [3, 3] });
    const b = o.batiment;
    const upper = levelOf(b, 1);
    b.murs = b.murs.filter(m => m.niveauId !== upper.id);
    const { account } = C.correctBuilding(b, { openings: { facades: ['f0'], windows: { bays: 2, width_m: 1, height_m: 1.2 } } });
    assert.deepEqual(account.openings.facades[0].levels.map(l => l.no_wall || false), [false, true]);
  });
});

describe('the door', () => {
  const longOf = (b) => R.locateFacades(b).facades.find(f => f.length === 20);
  test('what stands where it goes gives way; the building\'s other doors are kept by default, removed when asked', () => {
    const o = house({ heights: [3] });
    const b = o.batiment;
    const f = longOf(b), g = R.locateFacades(b).facades.find(x => x.length === 8);
    const other = ajouterOuverture(b, g.wall.id, 0.5, { type: 'porte', largeur: 1, hauteur: 2.1, y: 0 }).ouverture;
    C.correctBuilding(b, { openings: { facades: [f.id], windows: { bays: 5, width_m: 1, height_m: 1.2 } } });
    const { account } = C.correctBuilding(b, { openings: { facades: [f.id], door: { from_left_m: 10, width_m: 1.2, height_m: 2.8, glazed: true, leaves: 2 } } });
    const d = account.openings.door;
    assert.equal(d.removed_in_the_way.fenetre, 1, 'the middle window made room');
    assert.equal(d.other_doors_kept, 1);
    assert.ok(b.ouvertures.some(x => x.id === other.id), 'the other door is kept');
    const laid = b.ouvertures.find(x => x.type === 'porte' && x.murId === f.wall.id);
    assert.equal(laid.vitre, true); assert.equal(laid.battants, 2); assert.equal(laid.largeur, 1.2); assert.ok(Math.abs(laid.hauteur - 2.8) < 0.06);
    assert.equal(b.ouvertures.filter(x => x.murId === f.wall.id).length, 5, 'four windows and the door');
    const again = C.correctBuilding(b, { openings: { facades: [f.id], door: { bay: 1, replace_other_doors: true } } });
    assert.ok(!b.ouvertures.some(x => x.id === other.id), 'replace_other_doors removed it');
    assert.equal(again.account.openings.door.other_doors_removed >= 1, true);
  });
  test('a door in a partition (an inside door) is never one of the "other doors"', () => {
    const o = house({ heights: [3] });
    const b = o.batiment;
    ajouterMur(b, 'n0', { x: 0, z: -4 }, { x: 0, z: 4 }, 0.1);
    actualiserPieces(b, 'n0', fr);
    const partition = b.murs[b.murs.length - 1];
    const inside = ajouterOuverture(b, partition.id, 0.5, { type: 'porte', largeur: 0.9, hauteur: 2.1, y: 0 }).ouverture;
    C.correctBuilding(b, { openings: { facades: [longOf(b).id], door: { from_left_m: 3, replace_other_doors: true } } });
    // (An id freed by a removed opening is given again: look at the wall, not at the id.)
    assert.deepEqual(opsOn(b, partition.id).map(x => x.type), ['porte'], 'the inside door stayed');
    assert.equal(opsOn(b, partition.id)[0].largeur, inside.largeur);
  });
  test('a bay that does not exist, no opening to number, a door wider than the wall, two facades: refused, nothing written', () => {
    const o = house({ heights: [3] });
    const b = o.batiment;
    const f = longOf(b);
    refuses(b, { openings: { facades: [f.id], door: { bay: 1 } } }, /has 0 bays \(no opening\)/);
    C.correctBuilding(b, { openings: { facades: [f.id], windows: { bays: 3, width_m: 1, height_m: 1.2 } } });
    refuses(b, { openings: { facades: [f.id], door: { bay: 4 } } }, /has 3 bays: bay 4 does not exist/);
    refuses(b, { openings: { facades: [f.id], door: { from_left_m: 40 } } }, /beyond the end/);
    refuses(b, { openings: { facades: ['f0', 'f1'], door: { from_left_m: 2 } } }, /exactly one facade/);
    refuses(b, { openings: { facades: [f.id], door: { bay: 1, from_left_m: 2 } } }, /bay .* or from_left_m/);
    refuses(b, { openings: { facades: [f.id], door: { from_left_m: 2, leaves: 3 } } }, /leaves must be 1 or 2/);
  });
});

describe('blind', () => {
  test('removes every opening of the facades on the levels named, doors included; the others are untouched', () => {
    const o = house({ heights: [3, 3] });
    const b = o.batiment;
    const [f0, f1] = R.locateFacades(b).facades;
    C.correctBuilding(b, { openings: { facades: ['all'], windows: { bays: 2, width_m: 1, height_m: 1.2 } } });
    ajouterOuverture(b, f0.wall.id, 0.9, { type: 'porte', largeur: 0.9, hauteur: 2.1, y: 0 });
    const total = b.ouvertures.length;
    const upperOf = (f) => b.murs.find(m => m.niveauId === levelOf(b, 1).id && Math.hypot(m.a.x - f.wall.a.x, m.a.z - f.wall.a.z) < 0.05 && Math.hypot(m.b.x - f.wall.b.x, m.b.z - f.wall.b.z) < 0.05);
    const { account } = C.correctBuilding(b, { openings: { facades: [f0.id], levels: [0], blind: true } });
    assert.equal(opsOn(b, f0.wall.id).length, 0, 'the ground wall is blind, its door gone');
    assert.equal(opsOn(b, upperOf(f0).id).length, 2, 'the level above keeps its windows');
    assert.equal(opsOn(b, f1.wall.id).length, 2);
    assert.equal(account.openings.totals.removed, 3);
    assert.equal(b.ouvertures.length, total - 3);
  });
});

describe('the facade finish', () => {
  test('a material word as read_building reports it, an id, "none"; the tint; the building\'s finish replaces a wall\'s own', () => {
    const b = house().batiment;
    b.murs[0].revetement = { interieur: null, exterieur: { texture: 'int:facade:enduit', couleur: null } };
    const { account } = C.correctBuilding(b, { facade: { material: 'pierre', colour: '#E9DFC6' } });
    assert.deepEqual(b.facade, { texture: 'int:facade:pierre', couleur: '#e9dfc6' });
    assert.equal(account.facade.walls_with_own_finish_cleared, 1);
    assert.equal(b.murs[0].revetement.exterieur, null);
    C.correctBuilding(b, { facade: { colour: '#d9d0c3' } });
    assert.deepEqual(b.facade, { texture: 'int:facade:pierre', couleur: '#d9d0c3' }, 'a colour alone keeps the texture');
    C.correctBuilding(b, { facade: { material: 'int:facade:enduit' } });
    assert.equal(b.facade.texture, 'int:facade:enduit');
    C.correctBuilding(b, { facade: { material: 'none', colour: '#aaaaaa' } });
    assert.deepEqual(b.facade, { texture: null, couleur: '#aaaaaa' });
    assert.equal(read({ ...house(), batiment: b }).facade_finish.colour, '#aaaaaa');
  });
  test('an unknown material is refused with the list of valid ones; a texture that does not serve exterior walls, with the sentence that says why', () => {
    const b = house().batiment;
    refuses(b, { facade: { material: 'marshmallow' } }, /Unknown material "marshmallow" for exterior walls\. Valid: .*int:facade:enduit \(Render\), int:facade:pierre \(Dressed stone\)/);
    refuses(b, { facade: { material: 'int:sol:herbe' } }, /does not serve exterior walls \(its usages: sol/);
    refuses(b, { facade: { material: 'int:toit:ardoise' } }, /does not serve exterior walls/);
    refuses(b, { facade: { material: 'tex:nowhere' } }, /No texture "tex:nowhere" is available on this computer/);
    refuses(b, { facade: {} }, /material and\/or a colour/);
    refuses(b, { facade: { colour: 'beige' } }, /#rrggbb/);
  });
  test('a texture of « My textures »: accepted when its usages include mur-ext, refused when it serves the ground only', () => {
    installerTexturesUtilisateur([
      { dossier: 'polyhaven-sandstone', cle: 'k1', grain: 'g1', usages: ['mur-ext', 'sol'], nom: 'Sandstone' },
      { dossier: 'polyhaven-granite', cle: 'k2', grain: 'g2', usages: ['sol-int'], nom: 'Granite' },
      { dossier: 'polyhaven-roofy', cle: 'k3', grain: 'g3', usages: ['toit'], nom: 'Roofy' },
    ]);
    try {
      const b = house().batiment;
      C.correctBuilding(b, { facade: { material: 'tex:polyhaven-sandstone', colour: '#e9dfc6' } });
      assert.equal(b.facade.texture, 'tex:polyhaven-sandstone');
      const before = snapshot(b);
      refuses(b, { facade: { material: 'tex:polyhaven-granite' } }, /does not serve exterior walls \(its building uses: sol-int.*usages include "mur-ext"/);
      refuses(b, { facade: { material: 'tex:polyhaven-roofy' } }, /does not serve exterior walls/);
      refuses(b, { roof: { covering: 'tex:polyhaven-sandstone' } }, /does not serve roofs/);
      C.correctBuilding(b, { roof: { covering: 'tex:polyhaven-roofy' } });
      assert.equal(toitDuNiveau(top(b)).revetement.texture, 'tex:polyhaven-roofy');
      assert.notEqual(snapshot(b), before);
    } finally { installerTexturesUtilisateur([]); }
  });
});

describe('the roof', () => {
  test('shape, slope, overhang, edge, covering and tint on the top level; what is not given stays', () => {
    const b = house().batiment;
    fixerToit(b, top(b).id, { type: 'deux-pans', pente: 35, debord: 0.3 });
    const { account } = C.correctBuilding(b, { roof: { shape: 'quatre-pans', slope_deg: 15, covering: 'ardoise', colour: '#59606b' } });
    const t = toitDuNiveau(top(b));
    assert.deepEqual([t.type, t.pente, t.debord, t.bordure], ['quatre-pans', 15, 0.3, 'aucune']);
    assert.deepEqual(t.revetement, { texture: 'int:toit:ardoise', couleur: '#59606b' });
    assert.equal(account.roof.level, 2);
    assert.equal(levelOf(b, 0).toit, undefined, 'only the top level');
    C.correctBuilding(b, { roof: { overhang_m: 0.5, edge: 'acrotere' } });
    assert.deepEqual([toitDuNiveau(top(b)).debord, toitDuNiveau(top(b)).bordure], [0.5, 'acrotere']);
    assert.equal(toitDuNiveau(top(b)).revetement.texture, 'int:toit:ardoise', 'the covering stayed');
    C.correctBuilding(b, { roof: { covering: 'none', colour: '#8f8a7c' } });
    assert.deepEqual(toitDuNiveau(top(b)).revetement, { texture: null, couleur: '#8f8a7c' });
  });
  test('values out of the editor\'s bounds are refused, never clamped, with the bounds; unknown choices with the valid ones', () => {
    const b = house().batiment;
    refuses(b, { roof: { slope_deg: 70 } }, /between 5 and 60°/);
    refuses(b, { roof: { slope_deg: 2 } }, /between 5 and 60°/);
    refuses(b, { roof: { overhang_m: 3 } }, /between 0 and 1\.5 m/);
    refuses(b, { roof: { shape: 'dome' } }, /one of plat, un-pan, deux-pans, quatre-pans/);
    refuses(b, { roof: { edge: 'moat' } }, /one of aucune, acrotere, garde-corps/);
    refuses(b, { roof: { covering: 'gold' } }, /Unknown material "gold" for roofs\. Valid: int:toit:tuiles-plates .*int:toit:tuiles-canal .*int:toit:ardoise/);
    refuses(b, { roof: { covering: 'int:facade:pierre' } }, /does not serve roofs/);
    refuses(b, { roof: {} }, /at least one of/);
  });
});

describe('the whole correction', () => {
  test('a call that changes nothing says so; a refusal leaves the building as it was, byte for byte', () => {
    const b = house().batiment;
    C.correctBuilding(b, { facade: { material: 'pierre' } });
    const same = C.correctBuilding(b, { facade: { material: 'pierre' } });
    assert.equal(same.changed, false);
    const before = snapshot(b);
    assert.throws(() => C.correctBuilding(b, { levels: { heights_m: [3, 3] }, openings: { facades: ['zz'], windows: { bays: 1 } } }), C.CorrectionError);
    assert.equal(snapshot(b), before);
  });
  test('the order is levels, then openings, then finishes, then the roof: windows laid in the same call land on the new levels', () => {
    const o = house({ heights: [3, 3, 3] });
    const b = o.batiment;
    const { account } = C.correctBuilding(b, { levels: { heights_m: [4, 4] }, openings: { facades: ['f0'], windows: { bays: 2, width_m: 1, height_m: 1.2 } }, roof: { shape: 'plat' } });
    assert.equal(b.niveaux.length, 2);
    assert.equal(account.openings.facades[0].levels.length, 2);
    assert.equal(b.ouvertures.length, 4);
  });
});
