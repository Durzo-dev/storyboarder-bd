/**
 * @file mcp-store-tools.js
 * THE TOOLS THAT FETCH FROM THE STORES, for the AI connected over MCP (docs/en/mcp.md, « The stores »):
 * `search_textures`, `use_texture` (Poly Haven, ambientCG: free textures, 1k), `search_models`, `use_model` (the
 * bundled bank, « My models », then Sketchfab when the user's account is connected). They do what the user's own
 * stores do, through the application's own gestures (`deps.stores`, bound in mcp-stores-link.js): the search, the
 * download, the registration in « My textures » / « My models », the attribution. What is decided here, and
 * nowhere else, is in ai-store-rules.js (the caps per Scene, whether a texture serves a place, which models are
 * offered, the credit line, what « Validate » deletes).
 *
 * The tools lay nothing in the Scene: set_ground, set_building, add_object and edit_objects do, with the `tex:…` id or
 * the model file these return. What a call here writes is the Scene's CREDIT LINE (the Panel's `creditsDuLieu`, as the
 * Realistic import writes it), through `deps.change` like every writing; and a download is declared to the journal
 * (`deps.noteDownload`) so that « Validate » can delete what no kept change uses. A texture or a model the user
 * already had is never declared: it is never deleted.
 */

import { ToolError, toolText } from './mcp-protocol.js';
import { BANK_PREFIX } from './model-bank.js';
import { bankModels } from './scene-corrections.js';
import {
  STORE_CAPS, TEXTURE_SOURCES, SOURCE_NAMES, TEXTURE_PLACES, TEXTURE_USES, capState, capSentence, textureServes, textureRefusal,
  textureNeedsGrain, storeError, ownedTextureMatches, nameSays, offeredModels, notOffered, creditLine, withCredit,
} from './ai-store-rules.js';

/** The most results of a search shown (the AI refines its query rather than paging). */
const SHOWN = 12;

const mb = (bytes) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);
const size = (d) => (Array.isArray(d) && d.length === 2 && d.every(v => v > 0) ? `${d[0]} x ${d[1]} m` : null);

/**
 * The tools that fetch from the stores. `deps`: scenes(), change(scene, meta, apply), noteDownload(scene, download),
 * downloadsOf(scene) (the downloads the journal holds for the Scene), translate(en, fr), ownedModels() (optional,
 * async: the files of « My models »), stores: { textures, models } (the application's gestures: below).
 *
 *   stores.textures: owned() → the entries of « My textures » (registered with the application);
 *     search({ source, text, usage }) → { resultats } | { erreur }; download(source, id) → { entree } | { erreur }
 *     (1k, filed, cooked, registered).
 *   stores.models: connected() → bool; search({ text }) → { resultats } | { erreur } (Sketchfab);
 *     owned(result) → the file already in « My models », or null; download(result) → { ok, fichier } | { ok: false, erreur }
 *     (filed with its attribution).
 */
export function makeStoreTools(deps, { sceneOf, objectsOf }){
  const tr = deps.translate || ((en) => en);
  const stores = () => {
    if (!deps.stores) throw new ToolError('The stores are not available in this connection.');
    return deps.stores;
  };
  // What the AI's searches showed (a download takes a result as the store gave it, with its author and licence).
  const seenTextures = new Map(), seenModels = new Map();
  const downloadsOf = (scene) => (deps.downloadsOf ? deps.downloadsOf(scene) : []);

  /** The Scene's credit line for a download, once (a Panel's `creditsDuLieu`), through the writing wrapper. */
  async function credit(scene, info){
    const panel = objectsOf(scene).find(o => o.type === 'panel');
    if (!panel) return null;
    const line = creditLine(info, tr);
    if (!withCredit(panel.creditsDuLieu, line)) return line;
    await deps.change(scene, { label: { en: `Credit for "${info.name}"`, fr: `Crédit de « ${info.name} »` }, group: info.name }, (objects) => {
      const p = objects.find(o => o.type === 'panel');
      p.creditsDuLieu = withCredit(p.creditsDuLieu, line) || p.creditsDuLieu;
    });
    return line;
  }

  const textureLine = (r, owned) => {
    const bits = [`usages ${r.usages && r.usages.length ? r.usages.join(', ') : 'none'}`];
    if (r.matieres && r.matieres.length) bits.push(`materials ${r.matieres.join(', ')}`);
    if (size(r.details && r.details.dimensions)) bits.push(size(r.details.dimensions));
    bits.push(r.licence && r.licence.libelle ? r.licence.libelle : 'CC0');
    bits.push(owned ? `ALREADY OWNED: ${`tex:${owned.dossier}`} (lay it with no download)` : 'to download');
    return `- ${r.source}:${r.id} "${r.nom}": ${bits.join('; ')}`;
  };

  return [
    {
      name: 'search_textures',
      title: 'Search the texture stores (Poly Haven, ambientCG)',
      description: 'Searches the free texture stores the user\'s own texture library searches (Poly Haven and ambientCG, CC0) for a surface to lay on the ground, a road, a path, a low wall, a fence, a hedge, or a building\'s walls and roof, '
        + 'so that the Scene matches street photos. The query is English (brick, cobblestone, gravel, plaster, tiles, grass). `use` keeps those that SERVE a place: ' + TEXTURE_USES.map(u => `"${u}" (${TEXTURE_PLACES[u].where})`).join(', ') + '; '
        + 'a texture is offered only where its usages say, and one meant for another place gives a flat colour, so ask for the use you need. '
        + 'The textures the user already has (« My textures ») come first, marked ALREADY OWNED with their tex:… id: lay those with no download (set_ground, set_building). '
        + 'Each other result gives its source and id: call use_texture with them. No download happens here. Refine the query rather than paging.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['query'],
        properties: {
          query: { type: 'string', minLength: 2, maxLength: 100, description: 'What to look for, in English (brick wall, cobblestone, gravel, plaster, roof tiles).' },
          use: { type: 'string', enum: TEXTURE_USES, description: 'Keep only the textures that serve this place.' },
          source: { type: 'string', enum: TEXTURE_SOURCES, description: 'One store only; by default both.' },
        },
      },
      run: async ({ query, use, source }) => {
        const s = stores();
        const owned = await s.textures.owned();
        const mine = ownedTextureMatches(owned, { text: query, usage: use || null });
        const lines = [], notes = [], found = [];
        for (const e of mine) {
          lines.push(`- ${e.cle} "${e.nom}": usages ${(e.usages || []).join(', ') || 'none'}; ALREADY OWNED: tex:${e.dossier} (lay it with no download)`);
          found.push({ source: e.source, id: e.id, name: e.nom, usages: e.usages || [], texture_id: `tex:${e.dossier}`, owned: true });
        }
        let answered = 0;
        for (const src of source ? [source] : TEXTURE_SOURCES) {
          const page = await s.textures.search({ source: src, text: query, usage: use || null });
          if (!page || page.erreur) { notes.push(`${SOURCE_NAMES[src]} did not answer. ${storeError(page && page.erreur)}`); continue; }
          answered++;
          const results = (page.resultats || []).filter(r => !mine.some(e => e.cle === `${r.source}:${r.id}`));
          for (const r of results.slice(0, SHOWN)) {
            seenTextures.set(`${r.source}:${r.id}`, r);
            const own = owned.find(e => e.cle === `${r.source}:${r.id}`);
            lines.push(textureLine(r, own));
            found.push({ source: r.source, id: r.id, name: r.nom, usages: r.usages || [], materials: r.matieres || [], licence: (r.licence && r.licence.libelle) || 'CC0', ...(own ? { texture_id: `tex:${own.dossier}`, owned: true } : { owned: false }) });
          }
        }
        if (!answered) throw new ToolError(`No texture store answered. ${notes.join(' ')}`);
        if (!found.length) return toolText(`No texture found for "${query}"${use ? ` serving ${TEXTURE_PLACES[use].where}` : ''}. Try another English word (brick, stone, plaster, gravel, asphalt, grass) or drop \`use\`.${notes.length ? `\n${notes.join('\n')}` : ''}`, { results: [] });
        const head = `${found.length} texture(s) for "${query}"${use ? `, serving ${TEXTURE_PLACES[use].where}` : ''}:`;
        return toolText(`${head}\n${lines.join('\n')}${notes.length ? `\n${notes.join('\n')}` : ''}\nNext: use_texture { scene_id, source, id${use ? `, for: "${use}"` : ''} } downloads one in 1k (at most ${STORE_CAPS.texture} downloads per Scene) and returns its tex:… id.`, { results: found });
      },
    },
    {
      name: 'use_texture',
      title: 'Download a texture and get its id',
      description: 'Downloads a texture found by search_textures into the user\'s « My textures » (1k, the way their own texture library does) and returns its `tex:…` id and its USAGES, to lay with set_ground (a Zone\'s or a Path\'s material) or set_building (a facade or roof material). '
        + 'It lays nothing itself, and adds the texture\'s credit to the Scene (exports credit it). '
        + 'Say the place it is for in `for`: a texture that does not serve it is REFUSED with its usages, before the download when the search showed them, after it otherwise. '
        + `At most ${STORE_CAPS.texture} textures are downloaded for one Scene (one already owned costs none). A texture downloaded for this Scene that no change you made keeps is DELETED when the user validates the review; one the user already had never is. `
        + 'Anything invalid is refused before anything is downloaded.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['scene_id', 'source', 'id'],
        properties: {
          scene_id: { type: 'string', description: 'The Scene the texture is for, from list_scenes.' },
          source: { type: 'string', enum: TEXTURE_SOURCES, description: 'The store, as search_textures reports it.' },
          id: { type: 'string', minLength: 1, maxLength: 80, description: 'The texture\'s id in that store, as search_textures reports it.' },
          for: { type: 'string', enum: TEXTURE_USES, description: 'The place it is for: refused if it does not serve it.' },
        },
      },
      run: async ({ scene_id, source, id, for: place }) => {
        const scene = sceneOf(deps.scenes(), scene_id);
        const s = stores();
        const cle = `${source}:${id}`;
        const entries = await s.textures.owned();
        let entry = entries.find(e => e.cle === cle) || null;
        const seen = seenTextures.get(cle) || null;
        const wasOwned = !!entry;
        const name = (entry && entry.nom) || (seen && seen.nom) || id;
        // Refused BEFORE the download when the store already said what it serves.
        const known = entry ? entry.usages : seen ? seen.usages : null;
        if (place && known && !textureServes(known, place)) throw new ToolError(textureRefusal(name, known, place));
        if (!entry) {
          const cap = capState('texture', downloadsOf(scene));
          if (cap.reached) throw new ToolError(capSentence('texture', cap));
          const got = await s.textures.download(source, id);
          if (!got || got.erreur || !got.entree) throw new ToolError(`Could not download the texture "${name}". ${storeError(got && got.erreur)}`);
          entry = got.entree;
          // Declared at once: even a texture refused below was downloaded for this Scene, and goes at « Validate » if nothing keeps it.
          deps.noteDownload(scene, { kind: 'texture', id: `tex:${entry.dossier}` });
        }
        const texId = `tex:${entry.dossier}`;
        const usages = entry.usages || [];
        if (place && !textureServes(usages, place)) throw new ToolError(textureRefusal(entry.nom || name, usages, place));
        if (place && textureNeedsGrain(place) && !entry.grain) {
          throw new ToolError(`The texture "${entry.nom || name}" has no relief image (it could be used on buildings only), so it cannot serve ${TEXTURE_PLACES[place].where}. Search again with use: "${place}".`);
        }
        const line = await credit(scene, { name: entry.nom || name, author: entry.auteur && entry.auteur.nom, licence: entry.licence, source: entry.source });
        const where = usages.filter(u => TEXTURE_PLACES[u]).map(u => `${u} (${TEXTURE_PLACES[u].tool})`);
        const text = `Texture "${entry.nom || name}" ${wasOwned ? 'is already in the user\'s « My textures »' : 'downloaded into the user\'s « My textures »'}: ${texId}.\n`
          + `Usages: ${usages.join(', ') || 'none'}.${where.length ? `\nLay it with: ${where.join('; ')}.` : ''}\n`
          + `Credit added to the Scene: ${line}`;
        return toolText(text, { texture_id: texId, name: entry.nom || name, usages, source: entry.source, id: entry.id, downloaded: !wasOwned, credit: line });
      },
    },
    {
      name: 'search_models',
      title: 'Search 3D models (bundled, yours, Sketchfab)',
      description: 'Searches 3D models for an object to place (a bench, a lamp, a fountain, a tree, a statue…): the models bundled with the application and those of the user\'s « My models » first (no download: use their file as `model` in add_object or edit_objects), '
        + 'then Sketchfab if the user has connected their account (the query is English). Sketchfab results are only those the Realistic import takes: a free licence (CC0 or CC BY, credited), not animated, 300 to 30,000 faces, 8 MB at most, no pack or scene, and a name that says the query. '
        + 'Each Sketchfab result gives its id: call use_model with it. Without a connected account only the first two are searched, and the answer says so. No download happens here.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['query'],
        properties: { query: { type: 'string', minLength: 2, maxLength: 100, description: 'What to look for, in English (park bench, street lamp, fountain, plane tree).' } },
      },
      run: async ({ query }) => {
        const s = stores();
        const lines = [], found = [];
        for (const m of bankModels()) {
          if (![m.name, m.fr, m.file].some(w => nameSays(w, query))) continue;
          lines.push(`- ${m.file} "${m.name}": bundled, no download`);
          found.push({ source: 'bank', file: m.file, name: m.name, owned: true });
        }
        const mine = deps.ownedModels ? (await deps.ownedModels().catch(() => [])) || [] : [];
        for (const f of mine) {
          if (f.startsWith(BANK_PREFIX) || !nameSays(f.replace(/\.glb$/i, ''), query)) continue;
          lines.push(`- ${f}: in the user's « My models », no download`);
          found.push({ source: 'mine', file: f, name: f.replace(/\.glb$/i, ''), owned: true });
        }
        let note = '';
        if (!(await s.models.connected())) {
          note = 'The user\'s Sketchfab account is not connected, so only the bundled models and « My models » were searched. Connecting it is up to the user (the store window\'s account button).';
        } else {
          const page = await s.models.search({ text: query });
          if (!page || page.erreur) note = `Sketchfab did not answer (${(page && page.erreur) || 'no reply'}): try again in a moment.`;
          else {
            for (const r of offeredModels(page.resultats, query).slice(0, SHOWN)) {
              seenModels.set(`${r.source}:${r.id}`, r);
              const file = await s.models.owned(r);
              lines.push(`- sketchfab:${r.id} "${r.nom}" by ${(r.auteur && r.auteur.nom) || 'unknown'}: ${r.licence.libelle}; ${mb(r.poids)}; ${r.details.faces.toLocaleString('en-US')} faces; ${file ? `ALREADY OWNED: ${file} (no download)` : 'to download'}`);
              found.push({ source: 'sketchfab', id: r.id, name: r.nom, author: (r.auteur && r.auteur.nom) || null, licence: r.licence.libelle, faces: r.details.faces, bytes: r.poids, owned: !!file, ...(file ? { file } : {}) });
            }
            if (!found.some(f => f.source === 'sketchfab')) note = `Sketchfab has nothing that meets the rules for "${query}" (free licence, not animated, light, a name that says it): try another English word.`;
          }
        }
        if (!found.length) return toolText(`No model for "${query}". ${note}`, { results: [] });
        return toolText(`${found.length} model(s) for "${query}":\n${lines.join('\n')}${note ? `\n${note}` : ''}\nNext: a bundled or owned file goes straight into add_object / edit_objects as \`model\`; a Sketchfab one needs use_model { scene_id, id } (at most ${STORE_CAPS.model} downloads per Scene).`, { results: found, note: note || undefined });
      },
    },
    {
      name: 'use_model',
      title: 'Download a Sketchfab model and get its file',
      description: 'Downloads a Sketchfab model that search_models offered into the user\'s « My models » (the way their own store window does, textures shrunk) and returns its file, to place with add_object or edit_objects (`model`). '
        + 'It places nothing itself, and adds the model\'s credit to the Scene (exports credit it). Needs the user\'s connected Sketchfab account. '
        + `At most ${STORE_CAPS.model} models are downloaded for one Scene (one already owned costs none). A model downloaded for this Scene that no change you made keeps is DELETED when the user validates the review; one the user already had never is. `
        + 'Only a model search_models offered in this connection can be taken. Anything invalid is refused before anything is downloaded.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['scene_id', 'id'],
        properties: {
          scene_id: { type: 'string', description: 'The Scene the model is for, from list_scenes.' },
          id: { type: 'string', minLength: 1, maxLength: 80, description: 'The Sketchfab id search_models reported.' },
        },
      },
      run: async ({ scene_id, id }) => {
        const scene = sceneOf(deps.scenes(), scene_id);
        const s = stores();
        const r = seenModels.get(`sketchfab:${id}`);
        if (!r) throw new ToolError(`No Sketchfab model "${id}" was offered in this connection: call search_models first, then use an id it gives.`);
        const why = notOffered(r);
        if (why) throw new ToolError(why);
        if (!(await s.models.connected())) throw new ToolError('The user\'s Sketchfab account is not connected: ask them to connect it (the store window\'s account button), or use a bundled model (search_models).');
        let file = await s.models.owned(r);
        const wasOwned = !!file;
        if (!file) {
          const cap = capState('model', downloadsOf(scene));
          if (cap.reached) throw new ToolError(capSentence('model', cap));
          const got = await s.models.download(r);
          if (!got || !got.ok || !got.fichier) throw new ToolError(`Could not download the model "${r.nom}". ${storeError(got && got.erreur)}`);
          file = got.fichier;
          deps.noteDownload(scene, { kind: 'model', id: file });
        }
        const line = await credit(scene, { name: r.nom, author: r.auteur && r.auteur.nom, licence: r.licence && r.licence.libelle, source: 'sketchfab' });
        return toolText(`Model "${r.nom}" ${wasOwned ? 'is already in the user\'s « My models »' : 'downloaded into the user\'s « My models »'}: ${file}.\nPlace it with add_object { model: "${file}", at: [...] } or give it to objects with edit_objects { model: "${file}" }.\nCredit added to the Scene: ${line}`,
          { file, name: r.nom, downloaded: !wasOwned, credit: line });
      },
    },
  ];
}
