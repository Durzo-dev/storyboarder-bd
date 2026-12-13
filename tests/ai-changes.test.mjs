/**
 * tests/ai-changes.test.mjs: the journal of an AI's changes to a Scene (src/ai-changes.js, docs/en/mcp.md « A
 * change by the AI »): the review's marks with their cascade both ways, what « Validate » restores and deletes,
 * and the journal kept true to the undo stack. The wrapper that feeds it is tested in tests/mcp.test.mjs.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

const { createAiChanges } = await import('../src/ai-changes.js');

const label = (en) => ({ en, fr: en + ' (fr)' });
/** A building's state: only what the journal needs, an id and something that changes. */
const bld = (id, levels, extra = {}) => ({ id, type: 'objet3d', name: id, levels, ...extra });
const zone = (id, ground) => ({ id, type: 'tracé', tracéType: 'terrain', terrainType: ground });

/** Three changes of one building (levels 3 → 2, windows, stone), each at the next undo depth. */
function threeOfOneBuilding(){
  const j = createAiChanges();
  const s0 = bld('pal', 3), s1 = bld('pal', 2), s2 = bld('pal', 2, { windows: 226 }), s3 = bld('pal', 2, { windows: 226, stone: true });
  const c1 = j.record({ label: label('levels'), group: 'Palais', objects: { pal: { before: s0, after: s1 } }, depth: 1 });
  const c2 = j.record({ label: label('windows'), group: 'Palais', objects: { pal: { before: s1, after: s2 } }, depth: 2 });
  const c3 = j.record({ label: label('stone'), group: 'Palais', objects: { pal: { before: s2, after: s3 } }, depth: 3 });
  return { j, s0, s1, s2, s3, c1, c2, c3 };
}
const refusedIds = (j) => j.changes().filter(c => c.refused).map(c => c.id);

describe('AI changes, the cascade of the review\'s marks', () => {
  test('refusing the 1st of 3 changes of a building refuses all three; validating gives it back as before the AI', () => {
    const { j, s0, c1, c2, c3 } = threeOfOneBuilding();
    assert.deepEqual(j.mark(c1.id, true), [c1.id, c2.id, c3.id]);
    assert.deepEqual(j.validate().restore, [{ id: 'pal', state: s0 }]);
    assert.deepEqual(j.changes(), [], 'the journal is empty once validated');
  });
  test('refusing the 3rd keeps the first two: the building as the 2nd left it', () => {
    const { j, s2, c1, c2, c3 } = threeOfOneBuilding();
    assert.deepEqual(j.mark(c3.id, true), [c3.id]);
    assert.deepEqual(refusedIds(j), [c3.id]);
    assert.ok(!j.changes().find(c => c.id === c1.id).refused && !j.changes().find(c => c.id === c2.id).refused);
    assert.deepEqual(j.plan().restore, [{ id: 'pal', state: s2 }]);
  });
  test('refusing the 2nd restores the state before the EARLIEST refused change, not the latest', () => {
    const { j, s1, c2 } = threeOfOneBuilding();
    j.mark(c2.id, true);
    assert.deepEqual(j.plan().restore, [{ id: 'pal', state: s1 }]);
  });
  test('refusing the 1st, then keeping the 3rd again, keeps all three', () => {
    const { j, c1, c2, c3 } = threeOfOneBuilding();
    j.mark(c1.id, true);
    assert.deepEqual(j.mark(c3.id, false), [c3.id, c2.id, c1.id]);
    assert.deepEqual(refusedIds(j), []);
    assert.deepEqual(j.plan().restore, []);
  });
  test('keeping the 2nd again keeps the 1st, not the 3rd (it was made on top of the 2nd)', () => {
    const { j, c1, c2, c3 } = threeOfOneBuilding();
    j.mark(c1.id, true);
    j.mark(c2.id, false);
    assert.deepEqual(refusedIds(j), [c3.id]);
  });
  test('a change of another object is left alone, both ways', () => {
    const j = createAiChanges();
    const a = j.record({ label: label('a'), group: 'A', objects: { a: { before: bld('a', 1), after: bld('a', 2) } }, depth: 1 });
    const b = j.record({ label: label('b'), group: 'B', objects: { b: { before: bld('b', 1), after: bld('b', 2) } }, depth: 2 });
    const a2 = j.record({ label: label('a2'), group: 'A', objects: { a: { before: bld('a', 2), after: bld('a', 3) } }, depth: 3 });
    assert.deepEqual(j.mark(a.id, true), [a.id, a2.id]);
    assert.deepEqual(refusedIds(j), [a.id, a2.id]);
    j.mark(b.id, true);
    assert.deepEqual(j.mark(a2.id, false), [a2.id, a.id], 'keeping a2 again keeps a, not b');
    assert.deepEqual(refusedIds(j), [b.id]);
  });
  test('a change touching two objects carries the cascade through both, transitively', () => {
    const j = createAiChanges();
    // 1 touches A; 2 touches B only (before 3: not built on 1); 3 touches A and B; 4 touches B; 5 touches C.
    const c1 = j.record({ label: label('1'), group: 'A', objects: { A: { before: bld('A', 1), after: bld('A', 2) } }, depth: 1 });
    const c2 = j.record({ label: label('2'), group: 'B', objects: { B: { before: bld('B', 1), after: bld('B', 2) } }, depth: 2 });
    const c3 = j.record({ label: label('3'), group: 'A+B', objects: { A: { before: bld('A', 2), after: bld('A', 3) }, B: { before: bld('B', 2), after: bld('B', 3) } }, depth: 3 });
    const c4 = j.record({ label: label('4'), group: 'B', objects: { B: { before: bld('B', 3), after: bld('B', 4) } }, depth: 4 });
    const c5 = j.record({ label: label('5'), group: 'C', objects: { C: { before: bld('C', 1), after: bld('C', 2) } }, depth: 5 });
    assert.deepEqual(j.mark(c1.id, true), [c1.id, c3.id, c4.id], 'through A to 3, through B to 4; 2 came before, 5 is elsewhere');
    assert.deepEqual(j.plan().restore, [{ id: 'A', state: bld('A', 1) }, { id: 'B', state: bld('B', 2) }]);
    // Keeping 4 again keeps 3 (shares B), then 1 (shares A with 3).
    assert.deepEqual(j.mark(c4.id, false), [c4.id, c3.id, c1.id]);
    // Refusing 2 refuses 3 (B) and 4 (B), not 1.
    assert.deepEqual(j.mark(c2.id, true), [c2.id, c3.id, c4.id]);
    assert.deepEqual(refusedIds(j), [c2.id, c3.id, c4.id]);
    assert.ok(!j.changes().find(c => c.id === c5.id).refused);
  });
  test('all refused, all kept', () => {
    const { j, c1, c2, c3 } = threeOfOneBuilding();
    j.mark(c2.id, true);
    assert.deepEqual(j.markAll(true), [c1.id]);
    assert.deepEqual(j.counts(), { kept: 0, refused: 3, downloads: 0 });
    assert.deepEqual(j.markAll(false), [c1.id, c2.id, c3.id]);
    assert.deepEqual(j.counts(), { kept: 3, refused: 0, downloads: 0 });
  });
  test('an unknown change is refused aloud', () => {
    assert.throws(() => createAiChanges().mark(7, true), /No change 7/);
  });
});

describe('AI changes, what « Validate » restores', () => {
  test('nothing refused: nothing to restore, nothing to delete', () => {
    const { j } = threeOfOneBuilding();
    assert.deepEqual(j.plan({ uses: () => false }), { restore: [], deletions: [] });
  });
  test('an object a refused change created goes (null), one it removed comes back', () => {
    const j = createAiChanges();
    const made = j.record({ label: label('add'), group: 'Tree', objects: { t1: { before: null, after: bld('t1', 0) } }, depth: 1 });
    const gone = j.record({ label: label('remove'), group: 'Fountains', objects: { f1: { before: bld('f1', 0), after: null }, f2: { before: bld('f2', 0), after: null } }, depth: 2 });
    j.mark(made.id, true); j.mark(gone.id, true);
    assert.deepEqual(j.plan().restore, [{ id: 't1', state: null }, { id: 'f1', state: bld('f1', 0) }, { id: 'f2', state: bld('f2', 0) }]);
  });
  test('the states are the journal\'s own copies: an object edited by hand since does not change what is restored', () => {
    const j = createAiChanges();
    const before = bld('a', 1), after = bld('a', 2);
    const c = j.record({ label: label('a'), group: 'A', objects: { a: { before, after } }, depth: 1 });
    before.levels = 99; after.levels = 98;   // the caller's objects, edited later
    j.mark(c.id, true);
    assert.deepEqual(j.plan({ current: () => bld('a', 5) }).restore, [{ id: 'a', state: bld('a', 1) }]);
  });
  test('marks change nothing but the marks: the plan is the only thing that says what to do', () => {
    const { j, s3, c1 } = threeOfOneBuilding();
    const seen = JSON.stringify(j.changes().map(({ refused, ...c }) => c));
    j.mark(c1.id, true); j.markAll(false); j.mark(c1.id, true);
    assert.equal(JSON.stringify(j.changes().map(({ refused, ...c }) => c)), seen);
    assert.deepEqual(s3, bld('pal', 2, { windows: 226, stone: true }));
  });
});

describe('AI changes, the downloads deleted at « Validate »', () => {
  const tex = { kind: 'texture', id: 'polyhaven:slab' };
  const uses = (state, d) => d.kind === 'texture' && state.terrainType === d.id;
  /** Zone z1 paved with the store's slab by change 1, zone z2 by change 2. */
  function twoZones(){
    const j = createAiChanges();
    const c1 = j.record({ label: label('z1'), group: 'Square', objects: { z1: { before: zone('z1', 'pave'), after: zone('z1', tex.id) } }, downloads: [tex], depth: 1 });
    const c2 = j.record({ label: label('z2'), group: 'Street', objects: { z2: { before: zone('z2', 'pave'), after: zone('z2', tex.id) } }, downloads: [tex], depth: 2 });
    return { j, c1, c2 };
  }
  test('a texture two changes use, one of them kept: it stays', () => {
    const { j, c1 } = twoZones();
    j.mark(c1.id, true);
    assert.deepEqual(j.plan({ uses }).deletions, []);
    assert.equal(j.counts({ uses }).downloads, 0);
  });
  test('both refused: it is deleted, once', () => {
    const { j } = twoZones();
    j.markAll(true);
    assert.deepEqual(j.plan({ uses }).deletions, [tex]);
    assert.equal(j.counts({ uses }).downloads, 1);
  });
  test('what the user owned before, or what the Project uses elsewhere, stays (`keep`, given the journal\'s objects)', () => {
    const { j } = twoZones();
    j.markAll(true);
    let asked = null;
    assert.deepEqual(j.plan({ uses, keep: (d, ids) => { asked = ids; return true; } }).deletions, []);
    assert.deepEqual(asked, ['z1', 'z2']);
  });
  test('a download the AI put nowhere is deleted; one an object still uses in the Scene now is not', () => {
    const j = createAiChanges();
    j.noteDownload({ kind: 'model', id: 'sketchfab:bench' });
    j.noteDownload({ kind: 'model', id: 'sketchfab:bench' });
    assert.deepEqual(j.plan({ uses: () => false }).deletions, [{ kind: 'model', id: 'sketchfab:bench' }]);
    // A change kept, its zone edited by hand since to another texture: the current state decides.
    const c = j.record({ label: label('z'), group: 'Z', objects: { z: { before: zone('z', 'pave'), after: zone('z', tex.id) } }, downloads: [tex], depth: 1 });
    assert.deepEqual(j.plan({ uses, current: () => zone('z', 'herbe') }).deletions.map(d => d.id), ['sketchfab:bench', tex.id]);
    assert.deepEqual(j.plan({ uses }).deletions.map(d => d.id), ['sketchfab:bench'], 'by default, the state the journal left');
    assert.equal(c.downloads.length, 1);
  });
  test('without `uses`, nothing is ever deleted', () => {
    const { j } = twoZones();
    j.markAll(true);
    assert.deepEqual(j.plan().deletions, []);
  });
  test('an invalid download is refused before anything is written', () => {
    const j = createAiChanges();
    assert.throws(() => j.noteDownload({ kind: 'sound', id: 'x' }), /kind/);
    assert.throws(() => j.record({ label: label('z'), group: 'Z', objects: { z: { before: null, after: zone('z', 'x') } }, downloads: [{ kind: 'texture' }], depth: 1 }), /kind/);
    assert.deepEqual(j.changes(), []);
    assert.deepEqual(j.downloads(), []);
  });
});

describe('AI changes, true to undo', () => {
  test('an undo drops the changes deeper than the stack now is, and only them', () => {
    const { j, c1, c2 } = threeOfOneBuilding();
    assert.equal(j.reconcile(3), false, 'nothing undone: nothing changes');
    assert.equal(j.reconcile(2), true);
    assert.deepEqual(j.changes().map(c => c.id), [c1.id, c2.id]);
    j.reconcile(0);
    assert.deepEqual(j.changes(), []);
  });
  test('a hand edit after the AI, undone, leaves the AI\'s change listed', () => {
    const { j } = threeOfOneBuilding();
    // The hand edit pushed depth 4; Ctrl+Z goes back to 3.
    assert.equal(j.reconcile(3), false);
    assert.equal(j.changes().length, 3);
  });
  test('undoing a validation brings its changes back with their marks; a later change of the AI goes', () => {
    const { j, c1, c2, c3 } = threeOfOneBuilding();
    j.mark(c3.id, true);
    j.validate({ depth: 4 });
    j.record({ label: label('after'), group: 'Palais', objects: { pal: { before: bld('pal', 2), after: bld('pal', 4) } }, depth: 5 });
    assert.equal(j.reconcile(4), true, 'the AI\'s new change undone');
    assert.equal(j.changes().length, 0);
    assert.equal(j.reconcile(3), true, 'the validation undone');
    assert.deepEqual(j.changes().map(c => [c.id, c.refused]), [[c1.id, false], [c2.id, false], [c3.id, true]]);
  });
  test('a validation that restored nothing pushed no step: nothing comes back', () => {
    const { j } = threeOfOneBuilding();
    j.validate();
    assert.equal(j.reconcile(2), false);
    assert.deepEqual(j.changes(), []);
  });
  test('the depths only grow: a change at a depth already used is refused', () => {
    const { j } = threeOfOneBuilding();
    assert.throws(() => j.record({ label: label('x'), group: 'X', objects: { x: { before: null, after: bld('x', 1) } }, depth: 3 }), /deeper/);
  });
});

describe('AI changes, invalid changes refused before anything is written', () => {
  const ok = () => ({ label: label('a'), group: 'A', objects: { a: { before: bld('a', 1), after: bld('a', 2) } }, depth: 1 });
  for (const [why, broken, said] of [
    ['no French label', (c) => { c.label = { en: 'a' }; }, /label/],
    ['no group', (c) => { delete c.group; }, /group/],
    ['no object', (c) => { c.objects = {}; }, /at least one object/],
    ['an object without its states', (c) => { c.objects.a = { after: bld('a', 2) }; }, /before and after/],
    ['an object absent before and after', (c) => { c.objects.a = { before: null, after: null }; }, /absent before and after/],
    ['no undo depth', (c) => { delete c.depth; }, /depth/],
  ]) {
    test(why, () => {
      const j = createAiChanges();
      const c = ok(); broken(c);
      assert.throws(() => j.record(c), said);
      assert.deepEqual(j.changes(), []);
    });
  }
});
