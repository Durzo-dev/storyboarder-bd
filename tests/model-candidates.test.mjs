// Covers the pure parts of tools/model-candidates.mjs (the page of candidate 3D models for the built-in
// objects): which results become candidates, their codes, the page written.
// Excludes: the searches themselves (Sketchfab's public search, the network).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeOf, pickCandidates, candidatesPage } from '../tools/model-candidates.mjs';

const result = (id, nom, extra = {}) => ({ id, nom, auteur: { nom: extra.auteur || 'Someone' }, licence: { code: 'by', libelle: 'CC Attribution' },
  poids: extra.poids || 2e6, details: { faces: extra.faces || 5000, anime: false }, url: `https://sketchfab.com/models/${id}`,
  vignettes: { petite: `https://media.sketchfab.com/models/${id}/t.jpeg` } });

test('codeOf: the use\'s first three letters and the rank', () => {
  assert.equal(codeOf('croix', 0), 'CRO1');
  assert.equal(codeOf('bac_fleurs', 2), 'BAC3');
  assert.equal(codeOf('pin_parasol', 0), 'PIN1');
});

test('pickCandidates: what the Realistic level would take, each once, in the searches\' order, `per` at most', () => {
  const first = [result('a', 'Wayside Cross'), result('b', 'Crossbow'), result('c', 'Stone cross', { faces: 99999 })];
  const second = [result('a', 'Wayside Cross'), result('d', 'Stone Cross'), result('e', 'Old stone cross'), result('f', 'Mossy cross')];
  assert.deepEqual(pickCandidates('croix', [first, second], 4).map(r => r.id), ['a', 'd', 'e', 'f']);
  assert.deepEqual(pickCandidates('croix', [first, second], 2).map(r => r.id), ['a', 'd']);
  assert.deepEqual(pickCandidates('croix', [[], []], 4), []);
});

test('pickCandidates: the same model published twice (same name, same author) is one candidate', () => {
  const page = [result('a', 'Olive tree from Poly by Google', { auteur: 'IronEqual' }), result('b', 'Olive tree from Poly by Google', { auteur: 'IronEqual' }),
    result('c', 'Olive tree from Poly by Google', { auteur: 'Another' })];
  assert.deepEqual(pickCandidates('olivier', [page], 4).map(r => r.id), ['a', 'c']);
});

test('candidatesPage: a card per candidate with what choosing needs; a use without any says so', () => {
  const html = candidatesPage([
    { usage: 'croix', label: 'Croix', queries: ['wayside cross'], candidates: [{ ...result('a', 'Wayside <Cross>', { poids: 2.7e6, faces: 26254 }), code: 'CRO1' }] },
    { usage: 'pin_parasol', label: 'Pin parasol', queries: ['umbrella pine'], candidates: [] },
  ], { title: 'Candidats', intro: 'Intro.' });
  assert.match(html, /^<!doctype html><html lang="fr">/);
  assert.ok(html.includes('data-code="CRO1" data-bytes="2700000"'));
  assert.ok(html.includes('Wayside &lt;Cross&gt;'), 'a name is text, never markup');
  assert.ok(html.includes('Someone · CC Attribution<br>26254 faces · 2,7 Mo'));
  assert.ok(html.includes('href="https://sketchfab.com/models/a"'));
  assert.ok(html.includes('Aucun candidat libre et léger trouvé'));
  assert.equal(html.split('class="card"').length - 1, 1);
});
