/**
 * tests/ai-review.test.mjs: what the review of the AI's changes says and shows (src/ai-review.js, PURE): the rows
 * grouped by object in call order, the banner shown and its sentence, the footer's counts with their plurals in
 * both languages, « Refuse all » or « Keep all », the sentence after a mark (the cascade), the images.
 * The window itself, driven on real changes: tests/app/ai-review.test.mjs.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { reviewGroups, bannerShown, bannerText, countsText, allButton, subjectOf, markNote, imageSource, shownChange } from '../src/ai-review.js';

const EN = (en) => en;
const FR = (en, fr) => fr;
const change = (id, group, extra = {}) => ({ id, group, label: { en: `c${id}`, fr: `c${id}` }, objectIds: ['o1'], refused: false, ...extra });

describe('the list: grouped by object, in call order', () => {
  test('a group appears where its first change appears; later changes of the same group join it', () => {
    const g = reviewGroups([change(1, 'Palace'), change(2, 'Lodge'), change(3, 'Palace'), change(4, 'Square')]);
    assert.deepEqual(g.map(x => [x.group, x.changes.map(c => c.id)]), [['Palace', [1, 3]], ['Lodge', [2]], ['Square', [4]]]);
  });
  test('two buildings with the same name (unnamed: « Building ») stay two groups, each under that name', () => {
    const g = reviewGroups([change(1, 'Building', { objectIds: ['b1'] }), change(2, 'Building', { objectIds: ['b2'] }), change(3, 'Building', { objectIds: ['b1'] })]);
    assert.deepEqual(g.map(x => [x.group, x.changes.map(c => c.id)]), [['Building', [1, 3]], ['Building', [2]]]);
  });
  test('changes of several objects under the same name (the Scene\'s) share one group', () => {
    const g = reviewGroups([change(1, 'Square', { objectIds: ['f1', 'f2'] }), change(2, 'Square', { objectIds: ['f3', 'f4'] })]);
    assert.deepEqual(g.map(x => x.changes.map(c => c.id)), [[1, 2]]);
  });
  test('nothing: no group', () => {
    assert.deepEqual(reviewGroups([]), []);
    assert.deepEqual(reviewGroups(null), []);
  });
});

describe('the banner', () => {
  test('shown in the Scene editor when the Scene has at least one change; hidden at zero or with no Scene', () => {
    assert.equal(bannerShown('sc1', 1), true);
    assert.equal(bannerShown('sc1', 0), false);
    assert.equal(bannerShown(null, 3), false);
  });
  test('its sentence, singular and plural, in both languages', () => {
    assert.equal(bannerText(1, EN), 'Your AI changed this Scene: 1 change to review');
    assert.equal(bannerText(6, EN), 'Your AI changed this Scene: 6 changes to review');
    assert.equal(bannerText(1, FR), 'Votre IA a modifié cette Scène : 1 changement à revoir');
    assert.equal(bannerText(6, FR), 'Votre IA a modifié cette Scène : 6 changements à revoir');
  });
});

describe('the footer', () => {
  test('the counts line as the mockup: kept, refused, downloads only when some, the warning only when something is refused', () => {
    assert.equal(countsText({ kept: 4, refused: 2, downloads: 3 }, FR), '4 gardés, 2 refusés · 3 téléchargements du store à supprimer · rien n\'est défait avant « Valider »');
    assert.equal(countsText({ kept: 6, refused: 0, downloads: 0 }, FR), '6 gardés, 0 refusé');
    assert.equal(countsText({ kept: 5, refused: 1, downloads: 0 }, FR), '5 gardés, 1 refusé · rien n\'est défait avant « Valider »');
    assert.equal(countsText({ kept: 4, refused: 2, downloads: 3 }, EN), '4 kept, 2 refused · 3 store downloads to delete · nothing is undone before « Validate »');
    assert.equal(countsText({ kept: 2, refused: 0, downloads: 1 }, EN), '2 kept, 0 refused · 1 store download to delete');
  });
  test('French agrees in the singular for 0 and 1, in the plural from 2', () => {
    assert.equal(countsText({ kept: 0, refused: 9, downloads: 1 }, FR), '0 gardé, 9 refusés · 1 téléchargement du store à supprimer · rien n\'est défait avant « Valider »');
    assert.equal(countsText({ kept: 1, refused: 2, downloads: 2 }, FR).startsWith('1 gardé, 2 refusés · 2 téléchargements'), true);
  });
  test('« Keep all » only once EVERY change is refused; « Refuse all » otherwise, and with no change', () => {
    assert.equal(allButton([change(1, 'a', { refused: true }), change(2, 'a', { refused: true })]), 'keep');
    assert.equal(allButton([change(1, 'a', { refused: true }), change(2, 'a')]), 'refuse');
    assert.equal(allButton([change(1, 'a')]), 'refuse');
    assert.equal(allButton([]), 'refuse');
  });
});

describe('the sentence after a mark', () => {
  const objects = [{ id: 'b1', objType: 'batiment', batiment: {} }, { id: 't1', type: 'tracé' }];
  test('what changed: one building, one other object, several objects', () => {
    assert.equal(subjectOf({ objectIds: ['b1'] }, objects), 'building');
    assert.equal(subjectOf({ objectIds: ['t1'] }, objects), 'object');
    assert.equal(subjectOf({ objectIds: ['b1', 't1'] }, objects), 'objects');
    assert.equal(subjectOf({ objectIds: ['gone'] }, objects), 'object');
  });
  test('the cascade, refused: the later changes of the same building go with it (the mockup\'s sentence)', () => {
    assert.equal(markNote({ refused: true, changed: 3, subject: 'building' }, FR), 'Les changements suivants du même bâtiment partaient de celui-ci : ils sont refusés avec lui.');
    assert.equal(markNote({ refused: true, changed: 3, subject: 'building' }, EN), 'The later changes to the same building started from this one: they are refused with it.');
  });
  test('the cascade, kept: the earlier ones come back with it', () => {
    assert.equal(markNote({ refused: false, changed: 2, subject: 'building' }, FR), 'Ce changement partait des précédents du même bâtiment : ils sont gardés avec lui.');
    assert.equal(markNote({ refused: false, changed: 2, subject: 'building' }, EN), 'This change started from the earlier ones to the same building: they are kept with it.');
  });
  test('« bâtiment » only for a building; otherwise the same object, or objects', () => {
    assert.equal(markNote({ refused: true, changed: 2, subject: 'object' }, FR), 'Les changements suivants du même objet partaient de celui-ci : ils sont refusés avec lui.');
    assert.equal(markNote({ refused: false, changed: 2, subject: 'objects' }, FR), 'Ce changement partait des précédents des mêmes objets : ils sont gardés avec lui.');
    assert.equal(markNote({ refused: true, changed: 2, subject: 'objects' }, EN), 'The later changes to the same objects started from this one: they are refused with it.');
  });
  test('one mark changed: no cascade, a short sentence; none changed: nothing said', () => {
    assert.equal(markNote({ refused: true, changed: 1, subject: 'building' }, FR), 'Refusé. Un clic sur « Garder » le reprend.');
    assert.equal(markNote({ refused: false, changed: 1, subject: 'building' }, FR), 'Gardé de nouveau.');
    assert.equal(markNote({ refused: true, changed: 1, subject: 'building' }, EN), 'Refused. Click « Keep » to take it back.');
    assert.equal(markNote({ refused: false, changed: 0, subject: 'building' }, EN), '');
  });
});

describe('the images', () => {
  test('a change\'s image is a data source; none: null (a placeholder shows)', () => {
    assert.equal(imageSource({ data: 'AAA', mimeType: 'image/jpeg' }), 'data:image/jpeg;base64,AAA');
    assert.equal(imageSource(null), null);
    assert.equal(imageSource({ data: '', mimeType: 'image/jpeg' }), null);
  });
  test('the row shown: the one asked while it is listed, else the first, else none', () => {
    const list = [change(4, 'a'), change(7, 'b')];
    assert.equal(shownChange(list, 7), 7);
    assert.equal(shownChange(list, 9), 4, 'a row undone: back to the first');
    assert.equal(shownChange(list, null), 4, 'on opening: the first');
    assert.equal(shownChange([], 4), null);
  });
});
