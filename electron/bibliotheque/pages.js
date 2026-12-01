/**
 * pages.js, A LIST AN API GIVES A FEW ROWS AT A TIME, read page after page (the BDNB: 10 buildings a page at
 * most, real-place.js `bdnb`). PURE: the request itself is the caller's.
 */
'use strict';

/**
 * Reads the pages 0, 1, 2… of a list. `ask(page)` → { json: rows[] } or { error } (real-place.js's `request`).
 * `atOnce` pages are asked together; the reading ends at the first page that comes short of `size` rows (the
 * last one), at a page that failed, or after `max` pages. A page asked beyond the last one is not counted.
 * Returns { rows, pages, complete, failure }: `complete` only when the last page was seen; what was read before a
 * failure or the cap is kept (`failure`: the page's error, or null).
 */
async function readPages(ask, { size, atOnce = 1, max }){
  const rows = [];
  let pages = 0, complete = false, failure = null;
  while (pages < max && !complete && !failure) {
    const batch = [];
    for (let i = 0; i < atOnce && pages + i < max; i++) batch.push(pages + i);
    const answers = await Promise.all(batch.map(page => ask(page)));
    for (const r of answers) {
      if (!r || !Array.isArray(r.json)) { failure = (r && r.error) || 'response'; break; }
      pages++;
      rows.push(...r.json);
      if (r.json.length < size) { complete = true; break; }
    }
  }
  return { rows, pages, complete, failure };
}

module.exports = { readPages };
