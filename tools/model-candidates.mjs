// tools/model-candidates.mjs — a page of candidate 3D models for the built-in objects, to choose from.
//
//   node tools/model-candidates.mjs <out.html> [usage …] [--per 4]
//
// For each use (src/realistic-models.js, MODEL_USAGES; all of them when none is named) it runs the use's own
// searches on Sketchfab's PUBLIC search (no account, no download) and keeps the first results the « Realistic »
// level itself would take (`candidatesFor`: free licence, not animated, faces and weight within bounds, a name
// that says the use). The page shows each one's thumbnail, author, licence, weight and faces; a click selects
// it, and the line at the bottom lists the codes chosen and their total weight. Beside the page,
// `<out>.codes.json` gives each code's model (uid, name, author, licence, faces, bytes).
//
// Nothing is downloaded here: the models chosen are fetched later by tools/model-bank-download.cjs, which needs
// the user's own Sketchfab session.

import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { MODEL_USAGES, FACES, queriesFor, candidatesFor } from '../src/realistic-models.js';
import { OBJECT_TYPE_LABELS } from '../src/constants.js';

const require = createRequire(import.meta.url);
const sketchfab = require('../electron/bibliotheque/store-sketchfab.js');

/** The pause between two searches (ms): a public service, asked politely. */
const PAUSE_MS = 1200;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** The code of a use's k-th candidate: its first three letters, upper case, and its rank (« CRO1 »). PURE. */
export function codeOf(usage, k) {
  return usage.replace(/_/g, '').slice(0, 3).toUpperCase() + (k + 1);
}

/** The candidates of a use, from the pages its searches gave (in the searches' order), `per` at most. PURE. */
export function pickCandidates(usage, pages, per) {
  const seen = new Set(), out = [];
  for (const results of pages) {
    for (const r of candidatesFor(usage, results)) {
      // The same model published twice (same name, same author) is one candidate.
      const twin = `${r.nom}|${r.auteur.nom}`;
      if (seen.has(r.id) || seen.has(twin) || out.length >= per) continue;
      seen.add(r.id); seen.add(twin);
      out.push(r);
    }
  }
  return out;
}

/** The page. `groups`: [{ usage, label, queries, candidates: [{ code, … }] }]. PURE. */
export function candidatesPage(groups, { title, intro }) {
  const mb = (bytes) => (bytes / 1e6).toFixed(1).replace('.', ',');
  const cards = (g) => g.candidates.map(c => `<div class="card" data-code="${c.code}" data-bytes="${c.poids}"><span class="code">${c.code}</span>`
    + `<img loading="lazy" src="${esc(c.vignettes.petite || '')}" alt=""><div class="n">${esc(c.nom)}</div>`
    + `<div class="m">${esc(c.auteur.nom)} · ${esc(c.licence.libelle || c.licence.code)}<br>${c.details.faces} faces · ${mb(c.poids)} Mo<br>`
    + `<a href="${esc(c.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">Voir en 3D</a></div></div>`).join('\n');
  const sections = groups.map(g => `<h2>${esc(g.label)} <small>(${esc(g.queries.join(' · '))})</small></h2>`
    + (g.candidates.length ? `<div class="row">\n${cards(g)}\n</div>` : '<p class="none">Aucun candidat libre et léger trouvé : à chercher à la main, ou garder l\'objet intégré.</p>')).join('\n');
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title><style>`
    + 'body{font:14px system-ui,sans-serif;margin:24px;background:#f6f5f2;color:#222}h1{font-size:20px}h2{font-size:16px;margin:28px 0 4px}h2 small{font-weight:400;color:#777}'
    + '.row{display:flex;flex-wrap:wrap;gap:12px}.card{width:210px;background:#fff;border:2px solid #ddd;border-radius:8px;padding:8px;cursor:pointer}'
    + '.card.on{border-color:#2a7a3a;background:#eef8ef}.card img{width:194px;height:120px;object-fit:cover;border-radius:4px;background:#ccc}'
    + '.n{font-weight:600;margin:4px 0 2px}.m{font-size:12px;color:#555}.code{float:right;font:12px monospace;color:#2a7a3a}.none{color:#a33}'
    + '#out{position:sticky;bottom:0;background:#222;color:#fff;padding:10px;border-radius:8px;margin-top:24px;font:13px monospace}'
    + `</style></head><body>\n<h1>${esc(title)}</h1><p>${intro}</p>\n${sections}\n`
    + '<div id="out">Choix : (aucun)</div>\n<script>\n'
    + 'const out = document.getElementById("out");\n'
    + 'function tell(){ const on = [...document.querySelectorAll(".card.on")]; const bytes = on.reduce((n, c) => n + Number(c.dataset.bytes), 0);\n'
    + '  out.textContent = on.length ? "Choix : " + on.map(c => c.dataset.code).join(" ") + "   (" + on.length + " modèles, " + (bytes / 1e6).toFixed(1).replace(".", ",") + " Mo avant réduction)" : "Choix : (aucun)"; }\n'
    + 'for (const c of document.querySelectorAll(".card")) c.addEventListener("click", () => { c.classList.toggle("on"); tell(); });\n'
    + '</script></body></html>\n';
}

async function main(argv) {
  const per = argv.includes('--per') ? Number(argv[argv.indexOf('--per') + 1]) : 4;
  const names = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--per');
  const [out, ...asked] = names;
  if (!out) { console.error('usage: node tools/model-candidates.mjs <out.html> [usage …] [--per 4]'); process.exit(2); }
  const usages = asked.length ? asked : Object.keys(MODEL_USAGES);
  for (const u of usages) if (!MODEL_USAGES[u]) { console.error(`unknown use "${u}" (src/realistic-models.js, MODEL_USAGES)`); process.exit(2); }
  const groups = [], codes = {};
  for (const usage of usages) {
    const queries = queriesFor(usage), pages = [];
    for (const q of queries) {
      const res = await fetch(sketchfab.urlRecherche({ texte: q, facesMax: FACES.max }), { headers: { Accept: 'application/json', 'User-Agent': 'storyboarder-bd-dev-tool' } });
      if (!res.ok) { console.error(`${usage} « ${q} »: HTTP ${res.status}`); pages.push([]); }
      else pages.push(sketchfab.pageNormalisee(await res.json()).resultats);
      await new Promise(ok => setTimeout(ok, PAUSE_MS));
    }
    const candidates = pickCandidates(usage, pages, per).map((c, k) => ({ ...c, code: codeOf(usage, k) }));
    for (const c of candidates) codes[c.code] = { usage, uid: c.id, name: c.nom, author: c.auteur.nom, licence: c.licence.code, faces: c.details.faces, bytes: c.poids };
    groups.push({ usage, label: OBJECT_TYPE_LABELS[usage] || usage, queries, candidates });
    console.log(`${usage}: ${candidates.length} candidates (${pages.map(p => p.length).join(' + ')} results for ${queries.map(q => `« ${q} »`).join(', ')})`);
  }
  writeFileSync(out, candidatesPage(groups, {
    title: 'Modèles 3D des objets : candidats',
    intro: 'Recherches publiques de Sketchfab, filtrées comme le niveau Réaliste (licence libre CC0 ou CC-BY, pas d\'animation, '
      + `${FACES.min} à ${FACES.max} faces, 8 Mo au plus). Clique les modèles voulus, puis copie la ligne du bas.`,
  }));
  writeFileSync(out.replace(/\.html$/, '') + '.codes.json', JSON.stringify(codes, null, 1) + '\n');
  console.log(`page: ${out}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv.slice(2)).catch((e) => { console.error(e); process.exit(1); });
}
