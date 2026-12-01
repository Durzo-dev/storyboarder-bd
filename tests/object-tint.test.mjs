// Covers the tint of a built-in object (src/object-tint.js): which types take one (kept equal to what the
// rigs of src/rig3d.js do), the tint an object shows, what its window writes back, and the wiring of the
// « Colour » field (HTML, translation, preview, saving).
// Excludes: the window in the real application (tests/app/tint.test.mjs).

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TINTED_OBJECT_TYPES, isTintedObjectType, tintOf, tintToSave } from '../src/object-tint.js';
import { FIXED_COLOR } from '../src/constants.js';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const read = (f) => readFileSync(join(SRC, f), 'utf8').replace(/\r\n/g, '\n');

/** The rigs that use the colour but are not objects one tints: walls and what a wall governs. */
const TINTED_BY_THE_BUILDING = ['mur', 'mur_coin', 'fenetre_ouverte', 'porte_ouverte'];

/** The object types whose rig USES the colour it is given, read in src/rig3d.js. */
function typesTheRigsTint(){
  const s = read('rig3d.js');
  const table = s.match(/const PROP_RIG_BUILDERS_3D = \{([\s\S]*?)\n\};/)[1];
  const out = [];
  for (const [, type, builder] of table.matchAll(/(\w+): (build\w+)/g)) {
    const at = s.indexOf('function ' + builder + '(');
    assert.ok(at >= 0, builder + ' is in src/rig3d.js');
    const signature = s.slice(at, s.indexOf(')', at));
    const rest = s.slice(at + 10).search(/\n(export )?(async )?function /);
    const body = s.slice(s.indexOf('{', at), rest < 0 ? s.length : at + 10 + rest);
    if (signature.includes('colorHex') && body.includes('colorHex')) out.push(type);
  }
  return out;
}

describe('which objects take a tint', () => {
  test('the list is what the rigs do, less what a building dresses', () => {
    const rigs = typesTheRigsTint();
    // Real value: 28 rigs use their colour, 4 of them are walls and their openings, 24 are left.
    assert.ok(rigs.length >= 24, 'the reading of src/rig3d.js finds the rigs: ' + rigs.length);
    assert.deepEqual([...TINTED_OBJECT_TYPES].sort(), rigs.filter(t => !TINTED_BY_THE_BUILDING.includes(t)).sort());
    for (const t of TINTED_BY_THE_BUILDING) assert.ok(rigs.includes(t), t + ' still uses its colour');
  });

  test('a parasol, a table, a car take one; a tree, a stone cross, a wall, a model, a light do not', () => {
    for (const t of ['parasol', 'table', 'chaise', 'voiture']) assert.equal(isTintedObjectType(t), true, t);
    for (const t of ['arbre', 'croix', 'mur', 'porte_ouverte', 'modele', 'lumiere', '', undefined]) assert.equal(isTintedObjectType(t), false, String(t));
  });
});

describe('the tint shown and the tint saved', () => {
  test('an object shows its colour, else the starting one; a broken value falls back', () => {
    assert.equal(tintOf({ color: '#AA3311' }), '#aa3311');
    assert.equal(tintOf({}), FIXED_COLOR.toLowerCase());
    assert.equal(tintOf({ color: 'red' }), FIXED_COLOR.toLowerCase());
    assert.equal(tintOf(null), FIXED_COLOR.toLowerCase());
  });

  test('saving writes a changed tint only, and only for a type that takes one', () => {
    assert.equal(tintToSave({ color: '#aa3311' }, 'parasol', '#00FF00'), '#00ff00');
    assert.equal(tintToSave({ color: '#AA3311' }, 'parasol', '#aa3311'), undefined, 'the same tint: nothing written');
    assert.equal(tintToSave({}, 'table', FIXED_COLOR), undefined, 'an object never given a colour keeps none');
    assert.equal(tintToSave({}, 'arbre', '#00ff00'), undefined, 'a tree takes no tint');
    assert.equal(tintToSave({}, 'parasol', null), undefined, 'the field was hidden');
    assert.equal(tintToSave({}, 'parasol', 'green'), undefined);
  });
});

describe('the « Colour » field of the object window', () => {
  test('one field, hidden until a type takes a tint, its label just before it, in both languages', () => {
    const html = read('index.html');
    assert.equal(html.split('id="objectTintInput"').length - 1, 1);
    assert.match(html, /<div id="objectTintField" style="display:none">\s*<label class="modal-field-label">Couleur<\/label>\s*<input type="color" id="objectTintInput"/);
    assert.match(read('i18n.js'), /\['objectTintInput', 'Colour', 'Couleur'\]/);
  });

  test('the window fills it at opening, the type list shows or hides it, the preview and the saving read it', () => {
    const modals = read('modals.js'), events = read('events.js');
    assert.match(modals, /objectTintField\.style\.display = isTintedObjectType\(objectTypeSelect\.value\) \? '' : 'none'/);
    assert.match(modals, /remplirSectionLuminosite3D\(obj\);\n\s*fillObjectTintField\(obj\);/);
    assert.match(modals, /color: estUneLumiere3D\(S\.modalTarget\) \? objectLightColorInput\.value : \(draftObjectTint\(\) \|\| S\.modalTarget\.color\)/);
    assert.match(events, /objectTypeSelect\.addEventListener\('change', \(\) => \{\n\s*showObjectTintField\(\);/);
    assert.match(events, /e\.target\.id === 'objectTintInput'\) refreshObjectPreview\(\)/);
    // After the type is settled (a hidden type list must not decide), and nowhere else.
    const type = events.indexOf('S.modalTarget.objType = typeGouvernantLaFiche3D(S.modalTarget);');
    const tint = events.indexOf('const tint = tintToSave(S.modalTarget, S.modalTarget.objType, draftObjectTint());');
    assert.ok(type > 0 && tint > type);
    assert.match(events.slice(tint, tint + 200), /if \(tint\) S\.modalTarget\.color = tint;/);
  });
});
