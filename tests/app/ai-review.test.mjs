// Covers the review of the AI's changes in the real application, on a real place replayed offline (Eguisheim,
// tests/fixtures/places/): real calls of set_building journal real changes, then the banner and the window are
// driven as a user would: the count, the rows grouped by building, the images of the hovered row, refusing with
// the cascade, the counts line, « Refuse all » ↔ « Keep all », a change arriving while the window is open,
// Ctrl+Z removing a row, « Validate » restoring the building and hiding the banner.
// Excludes: the wordings in French and their plurals (tests/ai-review.test.mjs), the journal's own rules
// (tests/ai-changes.test.mjs). Run with `npm run test:app`.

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

describe('the review of the AI\'s changes, on Eguisheim replayed', () => {
  let driven, page, sid, A, B, beforeA, beforeB;
  const objectJson = (id) => page.evaluate(async ({ sid, id }) => {
    const { S } = await import('./state.js');
    return JSON.stringify(S.scenes.find(s => s.id === sid).pages[0].objects.find(o => o.id === id));
  }, { sid, id });
  const call = async (args) => {
    const r = await driven.mcp('set_building', { scene_id: sid, ...args });
    assert.ok(!r.isError, JSON.stringify(r.content));
    await settle(page, 300);
  };
  /** What the window and the banner show, read from the screen. */
  const screen = () => page.evaluate(() => {
    const $ = (id) => document.getElementById(id);
    return {
      banner: !$('aiReviewBanner').hidden && window.getComputedStyle($('aiReviewBanner')).display !== 'none',
      bannerText: $('aiReviewBannerText').textContent,
      open: !$('aiReviewModal').classList.contains('hidden'),
      list: [...$('aiReviewList').children].map(e => (e.classList.contains('ai-review-group') ? { group: e.textContent }
        : { label: e.querySelector('.ai-review-label').textContent, button: e.querySelector('button').textContent,
          refused: e.classList.contains('refused'), struck: window.getComputedStyle(e.querySelector('.ai-review-label')).textDecorationLine })),
      counts: $('aiReviewCounts').textContent, all: $('aiReviewAll').textContent, note: $('aiReviewNote').textContent,
      before: $('aiReviewBefore').getAttribute('src') || '', after: $('aiReviewAfter').getAttribute('src') || '',
    };
  });
  const rows = () => page.locator('#aiReviewList .ai-review-row');
  const shot = async (name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, name), await page.screenshot()); } };

  before(async () => {
    driven = await launchApp({ tape: `replay:${join(ROOT, placeDir('eguisheim'))}`, env: { STORYBOARD_SIMULER_STORE: '1' } });
    page = driven.page;
    await settle(page, 1000);
    sid = (await importPlace(driven, PLACES.eguisheim, { timeoutMs: 180000 })).id;
    await settle(page, 800);
    // Two buildings: A with two levels or more (three calls on it: the cascade), B another one.
    [A, B] = await page.evaluate(async (sid) => {
      const { S } = await import('./state.js');
      const blds = S.scenes.find(s => s.id === sid).pages[0].objects.filter(o => o.objType === 'batiment' && o.batiment && !(o.batiment.elements || []).length);
      const a = blds.find(o => o.batiment.niveaux.filter(n => n.elevation > -1e-9).length >= 2);
      return [a.id, blds.find(o => o !== a).id];
    }, sid);
    beforeA = await objectJson(A);
    beforeB = await objectJson(B);
  });
  after(async () => { if (driven) await driven.close(); });

  test('no change: no banner', async () => {
    assert.equal((await screen()).banner, false);
  });

  test('real calls journal changes: the banner shows their count', async () => {
    await call({ building_id: A, levels: { heights_m: [3.2, 3.0, 2.8] } });
    await call({ building_id: B, facade: { colour: '#aabbcc' } });
    await call({ building_id: A, roof: { slope_deg: 40 } });
    await call({ building_id: A, facade: { colour: '#ddccbb' } });
    const s = await screen();
    assert.equal(s.banner, true);
    assert.equal(s.bannerText, 'Your AI changed this Scene: 4 changes to review');
    await shot('ai-review-banner.png');
  });

  test('the window lists the rows grouped by building, in call order, the first row\'s images shown', async () => {
    await page.click('#aiReviewOpen');
    await settle(page, 300);
    const s = await screen();
    assert.equal(s.open, true);
    const shape = s.list.map(e => (e.group !== undefined ? 'G' : 'r'));
    assert.deepEqual(shape, ['G', 'r', 'r', 'r', 'G', 'r'], 'A\'s three changes under its name, then B\'s');
    assert.match(s.list[1].label, /3 levels/);
    assert.equal(s.list.filter(e => e.button).every(e => e.button === 'Refuse'), true);
    assert.equal(s.counts, '4 kept, 0 refused');
    assert.equal(s.all, 'Refuse all');
    assert.match(s.before, /^data:image\/jpeg;base64,/);
  });

  test('hovering a row shows that change\'s images, before and after different', async () => {
    await rows().nth(0).hover();
    const a = await screen();
    assert.match(a.before, /^data:image\/jpeg;base64,./);
    assert.match(a.after, /^data:image\/jpeg;base64,./);
    assert.notEqual(a.before, a.after, 'three levels instead of two: the images differ');
    await rows().nth(3).hover();
    const b = await screen();
    assert.notEqual(b.before, a.before, 'B\'s row shows B\'s images');
    await shot('ai-review-window.png');
  });

  test('refusing A\'s first change refuses its later ones (the cascade), struck; B untouched; nothing moves', async () => {
    await rows().nth(0).locator('button').click();
    const s = await screen();
    const r = s.list.filter(e => e.button);
    assert.deepEqual(r.map(e => [e.button, e.refused]), [['Keep', true], ['Keep', true], ['Keep', true], ['Refuse', false]]);
    assert.equal(r[0].struck, 'line-through');
    assert.equal(r[3].struck, 'none');
    assert.equal(s.note, 'The later changes to the same building started from this one: they are refused with it.');
    assert.equal(s.counts, '1 kept, 3 refused · nothing is undone before « Validate »');
    assert.notEqual(await objectJson(A), beforeA, 'a mark: the Scene keeps the change until « Validate »');
    await shot('ai-review-refused.png');
  });

  test('keeping A\'s last change keeps the earlier ones it started from', async () => {
    await rows().nth(2).locator('button').click();
    const s = await screen();
    assert.equal(s.note, 'This change started from the earlier ones to the same building: they are kept with it.');
    assert.equal(s.list.filter(e => e.refused).length, 0);
  });

  test('« Refuse all » becomes « Keep all » once everything is refused, and back', async () => {
    await page.click('#aiReviewAll');
    let s = await screen();
    assert.equal(s.all, 'Keep all');
    assert.equal(s.list.filter(e => e.refused).length, 4);
    assert.equal(s.counts, '0 kept, 4 refused · nothing is undone before « Validate »');
    await page.click('#aiReviewAll');
    s = await screen();
    assert.equal(s.all, 'Refuse all');
    assert.equal(s.list.filter(e => e.refused).length, 0);
    // One refused out of four: still « Refuse all ».
    await rows().nth(3).locator('button').click();
    s = await screen();
    assert.equal(s.all, 'Refuse all');
    assert.equal(s.note, 'Refused. Click « Keep » to take it back.');
    await rows().nth(3).locator('button').click();
  });

  test('a change by the AI while the window is open appears; Ctrl+Z removes its row', async () => {
    await call({ building_id: B, facade: { colour: '#bbccdd' } });
    let s = await screen();
    assert.equal(s.list.filter(e => e.button).length, 5);
    assert.equal(s.bannerText, 'Your AI changed this Scene: 5 changes to review');
    assert.deepEqual(s.list.map(e => (e.group !== undefined ? 'G' : 'r')), ['G', 'r', 'r', 'r', 'G', 'r', 'r'], 'it joins B\'s group');
    await page.keyboard.press('Control+z');
    await settle(page, 400);
    s = await screen();
    assert.equal(s.open, true);
    assert.equal(s.list.filter(e => e.button).length, 4);
    assert.equal(s.bannerText, 'Your AI changed this Scene: 4 changes to review');
  });

  test('« Validate » undoes the refused changes, closes the window and hides the banner; B keeps its change', async () => {
    await rows().nth(0).locator('button').click();
    await page.click('#aiReviewValidate');
    await settle(page, 1200);
    const s = await screen();
    assert.equal(s.open, false);
    assert.equal(s.banner, false);
    assert.equal(await objectJson(A), beforeA, 'A as it was before the AI');
    assert.notEqual(await objectJson(B), beforeB, 'B\'s change was kept');
    await shot('ai-review-validated.png');
  });

  test('one change undone by Ctrl+Z leaves no change: the banner goes', async () => {
    await call({ building_id: B, roof: { slope_deg: 35 } });
    assert.equal((await screen()).banner, true);
    await page.keyboard.press('Control+z');
    await settle(page, 400);
    assert.equal((await screen()).banner, false);
  });
});
