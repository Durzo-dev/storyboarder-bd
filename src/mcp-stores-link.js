/**
 * @file mcp-stores-link.js
 * THE STORES' TOOLS, BOUND TO THE APPLICATION (docs/en/mcp.md, « The stores »): the gestures mcp-store-tools.js
 * fetches with, and what « Validate » does with the downloads of a Scene's review. The decisions are in
 * ai-store-rules.js; here is what only the window can do, with the application's own functions: the textures'
 * search, download, registration and deletion (the texture store's IPC, textures-utilisateur.js), the models' (the
 * store window's `telechargerEnSilence`, the Realistic import's way, and the model library's deletion).
 */

import { S } from './state.js';
import { chargerTexturesUtilisateur } from './textures-utilisateur.js';
import { telechargerEnSilence, dejaPossede, rafraichirPossedes, sketchfabConnecte, rafraichirBibliothequeLocale } from './store-ui.js';
import { FACES } from './realistic-models.js';
import { clearModelCache, preloadModels } from './model-cache.js';
import { oublierVignette } from './model-thumbnails.js';
import { oublierCorrespondance } from './skeleton-store.js';
import { creditLine, holds, citedElsewhere } from './ai-store-rules.js';

const api = () => window.storyboarderAPI;

/** The resolution a texture is downloaded in: 1k, else the smallest the store offers (as the Realistic import takes it). */
const pickResolution = (options) => (Array.isArray(options) ? (options.find(x => /^1k$/i.test(x.resolution)) || options[0] || null) : null);

/**
 * The gestures of mcp-store-tools.js. `render()`: the page and 3D set drawn again, once a texture is registered (the
 * Ground, the Paths and the walls then know it).
 */
export function storeGestures(render){
  return {
    textures: {
      owned: async () => {
        const list = (await api().texturesMes()) || [];
        await chargerTexturesUtilisateur(api(), render);
        return list;
      },
      search: ({ source, text, usage }) => api().texturesChercher(source, { texte: text, matiere: '', usage: usage || '', tri: 'populaires', curseur: null }),
      download: async (source, id) => {
        const o = await api().texturesOptions(source, id).catch(() => ({ erreur: 'reseau' }));
        const res = pickResolution(o && o.options);
        if (!res) return { erreur: (o && o.erreur) || 'reponse' };
        const got = await api().texturesTelecharger(source, id, res.resolution);
        if (!got || got.erreur || !got.entree) return { erreur: (got && got.erreur) || 'reponse' };
        await chargerTexturesUtilisateur(api(), render);
        return { entree: got.entree };
      },
    },
    models: {
      connected: () => sketchfabConnecte(),
      search: async ({ text }) => { await rafraichirPossedes(); return api().storeChercher('sketchfab', { texte: text, facesMax: FACES.max }); },
      owned: async (r) => { await rafraichirPossedes(); const e = dejaPossede(r); return e ? e.fichier : null; },
      download: async (r) => {
        const d = await telechargerEnSilence(r);
        if (!d.ok) return { ok: false, erreur: d.erreur };
        // Read at once: its width over height is known to the objects placed with it (the Realistic import does the same).
        try { await preloadModels([d.fichier]); } catch { /* the box stands in until the file is read */ }
        return { ok: true, fichier: d.fichier };
      },
    },
  };
}

/** The Panel of a Scene, or null. */
const panelOfScene = (sceneId) => {
  const scene = S.scenes.find(x => x.id === sceneId);
  const page = scene && scene.pages && scene.pages[0];
  return (page && page.objects.find(o => o.type === 'panel')) || null;
};

/** A Scene's credit line removed (the download it credited is gone), in whichever language it was written. */
function dropCredit(sceneId, info){
  const panel = panelOfScene(sceneId);
  if (!panel || !Array.isArray(panel.creditsDuLieu) || !info) return;
  const lines = [creditLine(info, (en) => en), creditLine(info, (en, fr) => fr)];
  panel.creditsDuLieu = panel.creditsDuLieu.filter(l => !lines.includes(l));
}

/**
 * The downloads of a Scene's review (ai-changes.js, `downloads`): which object state uses one, which stay whatever
 * the review says, and how those nothing uses any more are deleted at « Validate », as the user deletes them (the
 * texture library's « Delete », the model library's), with their credit line. `render()`: the page drawn again.
 */
export function aiDownloads(render){
  const cited = new WeakMap();
  return {
    uses: (state, d) => holds(state, d),
    // One pass over the Project per plan (the plan hands every download the same `objectIds`), not one per download.
    keep: (d, objectIds, sceneId) => {
      if (!cited.has(objectIds)) cited.set(objectIds, citedElsewhere({ scenes: S.scenes, tomes: S.tomes }, sceneId, objectIds));
      return cited.get(objectIds).has(d.id);
    },
    remove: async (list, sceneId) => {
      let texturesChanged = false;
      for (const d of list) {
        try {
          if (d.kind === 'texture') {
            const e = ((await api().texturesMes()) || []).find(x => `tex:${x.dossier}` === d.id);
            if (!e) continue;
            await api().texturesSupprimer(e.cle);
            texturesChanged = true;
            dropCredit(sceneId, { name: e.nom, author: e.auteur && e.auteur.nom, licence: e.licence, source: e.source });
          } else {
            const a = ((await api().storeTelecharges()) || []).find(x => x.fichier === d.id);
            const r = await api().deleteModelFile(d.id);
            if (!r || !r.ok) continue;
            clearModelCache();
            await oublierCorrespondance(d.id);
            oublierVignette(d.id);
            if (a) dropCredit(sceneId, { name: a.nom, author: a.auteur && a.auteur.nom, licence: a.licence && a.licence.libelle, source: a.source });
          }
        } catch (e) { console.warn('[ai-downloads] not deleted:', d, e && e.message); }
      }
      if (texturesChanged) await chargerTexturesUtilisateur(api(), render);
      rafraichirBibliothequeLocale();
      render();
    },
  };
}
