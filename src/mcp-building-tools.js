/**
 * @file mcp-building-tools.js
 * THE TOOLS THAT CORRECT A BUILDING, for the AI connected over MCP (docs/en/mcp.md): `set_building` (levels, facade
 * finish, roof) and `set_openings` (windows, a door, blind facades). The decisions are in building-corrections.js
 * (the editor's own functions); this file finds the building, words the journal's label, goes through `deps.change`
 * (ONE undo step and ONE journaled change per call, ai-changes.js) and says what happened. Aggregated by mcp-tools.js (`makeTools`).
 */

import { ToolError, toolText } from './mcp-protocol.js';
import { colourName } from './colour-name.js';
import { estUnBatimentPlace, appliquerBatiment } from './batiment-element.js';
import { correctBuilding, CorrectionError, CORRECTION_LIMITS, bundledTextures } from './building-corrections.js';
import { TYPES_TOIT, BORDURES_TOIT } from './batiment-toits.js';
import { texturesIntegrees } from './textures-integrees.js';

const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const copyOf = (v) => JSON.parse(JSON.stringify(v));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ── The journal's label, in both languages ──────────────────────────────────────────────────────

/** A number as the language writes it: 4.3 or 4,3. */
export const num = (v, lang) => { const s = `${round(v)}`; return lang === 'fr' ? s.replace('.', ',') : s; };
/** « 4.3 and 5 m »: a list of lengths, the unit once. */
const metresList = (list, lang) => {
  const w = lang === 'fr' ? 'et' : 'and', xs = list.map(v => num(v, lang));
  return `${xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${w} ${xs[xs.length - 1]}` : xs[0]} m`;
};
/** A roof shape in a label's words, by language and the editor's id. */
export const SHAPE = { en: { plat: 'flat', 'un-pan': 'shed', 'deux-pans': 'gable', 'quatre-pans': 'hipped' }, fr: { plat: 'plat', 'un-pan': 'à un pan', 'deux-pans': 'à deux pans', 'quatre-pans': 'à quatre pans' } };
const EDGE = { en: { aucune: 'no edge', acrotere: 'parapet', 'garde-corps': 'railing' }, fr: { aucune: 'sans bordure', acrotere: 'acrotère', 'garde-corps': 'garde-corps' } };

/** What a material is called in a label: a bundled texture by name, a texture of « My textures » by its id, "none" a plain colour. */
function materialName(id, lang){
  if (!id) return null;
  const t = texturesIntegrees().find(x => `int:${x.id}` === id);
  const name = t ? (lang === 'fr' ? t.nom : t.nomEn) : id.slice(id.lastIndexOf(':') + 1);
  return name.charAt(0).toLowerCase() + name.slice(1);
}

/** « pale beige facade », « façade en pierre »: an account's `facade` ({ texture, colour }) in a label's words. */
export const facadePhrase = (account, lang) => {
  const f = account.facade, name = materialName(f.texture, lang);
  if (name) return lang === 'fr' ? `façade en ${name}` : `${name} facade`;
  return f.colour ? (lang === 'fr' ? `façade ${colourName(f.colour, 'fr', { fem: true, n: 1 })}` : `${colourName(f.colour, 'en')} facade`) : (lang === 'fr' ? 'façade unie' : 'plain facade');
};
function roofPhrase(spec, lang){
  const cover = spec.covering === undefined ? null : materialName(spec.covering === 'none' ? null : roofId(spec.covering), lang);
  const shape = spec.shape ? SHAPE[lang][spec.shape] : null;
  const extras = [];
  if (spec.slope_deg !== undefined) extras.push(lang === 'fr' ? `pente ${spec.slope_deg}°` : `slope ${spec.slope_deg}°`);
  if (spec.overhang_m !== undefined) extras.push(lang === 'fr' ? `débord ${num(spec.overhang_m, lang)} m` : `overhang ${num(spec.overhang_m, lang)} m`);
  if (spec.edge !== undefined) extras.push(EDGE[lang][spec.edge]);
  if (spec.colour !== undefined) extras.push(lang === 'fr' ? `teinte ${colourName(spec.colour, 'fr', { fem: true, n: 1 })}` : `${colourName(spec.colour, 'en')} tint`);
  const base = lang === 'fr'
    ? `toit${shape ? ` ${shape}` : ''}${cover ? ` en ${cover}` : ''}`
    : `${[cover, shape].filter(Boolean).join(' ')}${cover || shape ? ' ' : ''}roof`;
  return [base, ...extras].join(', ');
}
/** The bundled roof texture a word names, for the label (the tool already refused what is not one). */
const roofId = (v) => { const t = bundledTextures('toit').find(x => x.id === v || x.short.toLowerCase() === String(v).toLowerCase()); return t ? t.id : v; };

const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const levelsText = (list, lang) => (list ? ` (${lang === 'fr' ? (list.length === 1 ? 'niveau' : 'niveaux') : (list.length === 1 ? 'level' : 'levels')} ${list.join(lang === 'fr' ? ' et ' : ' and ')})` : '');

/** The label of a set_building call, from the request and its dry account: { en, fr }. */
export function buildingLabel(request, account){
  const out = { en: [], fr: [] };
  if (account.levels) {
    const a = account.levels, heights = a.after.levels.map(l => l.height_m);
    for (const lang of ['en', 'fr']) {
      const word = (n) => (lang === 'fr' ? plural(n, 'niveau', 'niveaux') : plural(n, 'level'));
      const move = a.before.count === a.after.count ? word(a.after.count) : `${word(a.before.count)} → ${word(a.after.count)}`;
      out[lang].push(`${move} (${metresList(heights, lang)})`);
    }
  }
  const finishes = { en: [], fr: [] };
  for (const lang of ['en', 'fr']) {
    if (account.facade) finishes[lang].push(facadePhrase(account, lang));
    if (request.roof) finishes[lang].push(roofPhrase(request.roof, lang));
  }
  return { en: [...out.en, upper(finishes.en.join(', '))].filter(Boolean).join('; '), fr: [...out.fr, upper(finishes.fr.join(', '))].filter(Boolean).join('; ') };
}

/** The label of a set_openings call: { en, fr }. */
export function openingsLabel(request){
  const { facades, levels, windows, door, blind } = request;
  const set = facades.length === 1 && (facades[0] === 'dressed' || facades[0] === 'all') ? facades[0] : null;
  // The facades' ids (f3) are the AI's words: a person reads how many.
  const n = facades.length;
  if (blind) {
    return { en: `${set ? (set === 'all' ? 'All facades' : 'Dressed facades') : plural(n, 'facade')} made blind${levelsText(levels, 'en')}`,
      fr: `${set ? (set === 'all' ? 'Toutes les façades aveuglées' : 'Façades percées aveuglées') : `${n} façade${n === 1 ? '' : 's'} aveuglée${n === 1 ? '' : 's'}`}${levelsText(levels, 'fr')}` };
  }
  if (door) {
    const size = (lang) => `${num(door.width_m === undefined ? 0.9 : door.width_m, lang)} × ${num(door.height_m === undefined ? 2.1 : door.height_m, lang)} m`;
    return { en: `Door ${size('en')}`, fr: `Porte ${size('fr')}` };
  }
  const bay = windows.type === 'bay';
  const size = (lang) => `${num(windows.width_m === undefined ? (bay ? 2.4 : 1.2) : windows.width_m, lang)} × ${num(windows.height_m === undefined ? (bay ? 2.2 : 1.2) : windows.height_m, lang)} m`;
  const rhythm = (lang) => (windows.spacing_m !== undefined ? `${lang === 'fr' ? 'tous les' : 'every'} ${num(windows.spacing_m, lang)} m` : lang === 'fr' ? `${windows.bays} par façade` : `${windows.bays} per facade`);
  const onFew = (lang) => (set ? '' : lang === 'fr' ? `, ${n} façade${n === 1 ? '' : 's'}` : `, ${plural(n, 'facade')}`);
  return { en: `${bay ? 'Bays' : 'Windows'} ${size('en')}, ${rhythm('en')}${onFew('en')}${levelsText(levels, 'en')}`, fr: `${bay ? 'Baies' : 'Fenêtres'} ${size('fr')}, ${rhythm('fr')}${onFew('fr')}${levelsText(levels, 'fr')}` };
}

// ── What the AI is told ─────────────────────────────────────────────────────────────────────────

const REASONS = { overlap: 'overlapping another opening', too_wide: 'wider than the wall allows', too_tall: 'sill too high for the level', no_wall: 'no wall' };
const reasonList = (refused) => Object.entries(refused).map(([k, n]) => `${n} ${REASONS[k] || k}`).join(', ');
/** « f0, f1, f2 … (73 facades) »: the first few ids, then the count. */
const idList = (ids, max = 10) => (ids.length <= max ? ids.join(', ') : `${ids.slice(0, max).join(', ')} … (${ids.length} facades)`);

function describeLevels(a){
  const heights = a.after.levels.map(l => l.height_m);
  const bits = [`Levels: ${a.before.count} → ${a.after.count} (heights, ground floor first: ${heights.join(', ')} m${a.total_height_kept ? '; total height kept' : ''}).`];
  if (a.levels_removed) bits.push(`${plural(a.levels_removed, 'level')} removed with its walls, ${plural(a.openings_removed, 'opening')} and rooms.`);
  if (a.levels_added) bits.push(`${plural(a.levels_added, 'level')} added as a copy of the top one (${plural(a.openings_added, 'opening')} copied).`);
  if (a.roof_moved_to_top) bits.push('The roof stays on the top level.');
  if (a.levels_removed || a.levels_added) bits.push('Windows laid on the levels before this call may need laying again: call set_openings after the levels.');
  return bits.join(' ');
}

function describeOpenings(a, request){
  const lines = [];
  if (request.blind) {
    const per = new Map();
    for (const f of a.facades) for (const l of f.levels) if (!l.no_wall) per.set(l.level, (per.get(l.level) || 0) + l.removed);
    lines.push(`Blind: ${[...per].map(([k, n]) => `level ${k}: ${plural(n, 'opening')} removed`).join('; ')} on ${idList(a.facades.map(f => f.id))}.`);
  }
  if (request.windows) {
    const per = new Map();
    for (const f of a.facades) for (const l of f.levels) {
      const e = per.get(l.level) || { laid: 0, replaced: 0, refused: {}, clamped: 0, skipped: 0, balconies: 0, noWall: [] , refusedOn: [] };
      per.set(l.level, e);
      if (l.no_wall) { e.noWall.push(f.id); continue; }
      e.laid += l.laid; e.replaced += l.replaced; e.clamped += l.clamped; e.skipped += l.skipped_bays; e.balconies += l.balconies;
      const n = Object.values(l.refused).reduce((t, v) => t + v, 0);
      if (n) e.refusedOn.push(f.id);
      for (const [k, v] of Object.entries(l.refused)) e.refused[k] = (e.refused[k] || 0) + v;
    }
    const what = request.windows.type === 'bay' ? 'bay' : 'window';
    for (const [k, e] of [...per].sort((p, q) => p[0] - q[0])) {
      const bits = [`${plural(e.laid, what)} laid`];
      if (e.replaced) bits.push(`${plural(e.replaced, 'window')} or bay replaced`);
      if (Object.keys(e.refused).length) bits.push(`refused: ${reasonList(e.refused)} (on ${idList(e.refusedOn)})`);
      if (e.skipped) bits.push(`${plural(e.skipped, 'bay')} left blind (skip_bays)`);
      if (e.clamped) bits.push(`${plural(e.clamped, what)} made lower to stay under the ceiling`);
      if (e.balconies) bits.push(`${plural(e.balconies, 'balcony', 'balconies')}`);
      if (e.noWall.length) bits.push(`no wall over ${e.noWall.join(', ')}`);
      lines.push(`Level ${k}: ${bits.join('; ')}.`);
    }
    lines.push(`Total: ${a.totals.laid} laid, ${a.totals.refused} refused, ${a.totals.replaced} replaced, on ${idList(a.facades.map(f => f.id))}.`);
  }
  if (a.door) {
    const d = a.door, gone = Object.entries(d.removed_in_the_way).map(([t, n]) => `${n} ${t}`).join(', ');
    lines.push(`Door ${d.width_m} × ${d.height_m} m (${d.glazed ? 'glazed' : 'solid'}, ${plural(d.leaves, 'leaf', 'leaves')}) on ${d.facade}, level ${d.level}, ${d.from_left_m} m from its left end.${gone ? ` Removed where it stands: ${gone}.` : ''}`
      + ` Other doors of the building: ${d.other_doors_removed ? `${d.other_doors_removed} removed` : `${d.other_doors_kept} kept`}.`);
  }
  if (a.skipped_short_facades) lines.push(`${plural(a.skipped_short_facades, 'short wall')} (under 1.5 m) left out of the facades named by "all" or "dressed".`);
  return lines.join('\n');
}

function describeFinishes(a){
  const lines = [];
  if (a.facade) lines.push(`Facade finish: ${[a.facade.texture, a.facade.colour].filter(Boolean).join(' ') || 'plain'}.${a.facade.walls_with_own_finish_cleared ? ` ${plural(a.facade.walls_with_own_finish_cleared, 'wall')} had a finish of its own on its outside face: cleared, the building's finish applies.` : ''}`);
  if (a.roof) {
    const r = a.roof;
    lines.push(`Roof of level ${r.level}: ${r.shape}${r.slope_deg ? ` ${r.slope_deg}°` : ''}, overhang ${r.overhang_m} m, edge ${r.edge}${r.covering ? `, ${r.covering}` : ''}${r.colour ? ` ${r.colour}` : ''}.`);
  }
  return lines.join('\n');
}

const NEXT = 'Call read_building to read the result and scene_preview to look at it; the user reviews your changes at the end.';

// ── The tools ───────────────────────────────────────────────────────────────────────────────────

const COLOUR = 'a colour written #rrggbb';
const FACADES_DOC = 'The facades to change: ids like "f0", "f3" (read_building lists them: an outer wall of the ground floor, in the order of the building\'s walls), '
  + 'or ["dressed"] (every facade that carries openings today: the import leaves party walls blind) or ["all"] (every facade of 1.5 m and more).';

/** The tools that correct a building. `deps`: scenes(), change(scene, meta, apply), translate(en, fr) (optional: names the levels). */
export function makeBuildingTools(deps, { sceneOf, objectsOf }){
  const translate = deps.translate || ((en) => en);

  const findBuilding = (sceneId, buildingId) => {
    const scene = sceneOf(deps.scenes(), sceneId);
    const o = objectsOf(scene).find(x => x.id === buildingId);
    if (!o) throw new ToolError(`No object of this Scene has the id "${buildingId}". Call read_scene: building_list gives the buildings' ids.`);
    if (!estUnBatimentPlace(o)) throw new ToolError(`"${buildingId}" is not a building (it is: ${o.objType || o.type}). Call read_scene: building_list gives the buildings' ids.`);
    return { scene, o };
  };

  /** Checks the request on a copy (a refusal writes nothing and costs no image), then applies it through the journal. */
  async function correct(scene, o, request, labelOf, wording){
    let dry;
    try { dry = correctBuilding(copyOf(o.batiment), request, { translate }); } catch (e) {
      if (e instanceof CorrectionError) throw new ToolError(e.message);
      throw e;
    }
    const head = `Building ${o.id} « ${o.name || o.batiment.nom || ''} »`;
    if (!dry.changed) return toolText(`${head}: nothing changed (what was asked is already so, or no opening could be laid).\n${wording(dry.account)}`, { id: o.id, changed: false, account: dry.account });
    const group = o.name || o.batiment.nom || `Building ${o.id}`;
    return deps.change(scene, { label: labelOf(dry.account), group, ids: [o.id] }, (objects) => {
      const live = objects.find(x => x.id === o.id);
      if (!live || !estUnBatimentPlace(live)) throw new ToolError(`The building ${o.id} is gone. Call read_scene.`);
      let done;
      try { done = correctBuilding(live.batiment, request, { translate }); } catch (e) {
        if (e instanceof CorrectionError) throw new ToolError(e.message);
        throw e;
      }
      // The editor's own gesture: the element's 2D frame and real height follow the building.
      if (done.changed) appliquerBatiment(live, live.batiment, { w: scene.w, h: scene.h });
      return toolText(`${head} changed.\n${wording(done.account)}\n${NEXT}`, { id: live.id, changed: done.changed, account: done.account });
    });
  }

  return [
    {
      name: 'set_building',
      title: 'Correct a building: levels, facade finish, roof',
      description: 'Changes a building\'s levels, its facade finish and its roof, so that it matches street photos. One call, one change in the user\'s review; give any of levels, facade, roof (done in that order). '
        + 'LEVELS: `heights_m` = the height of each level above ground, ground floor first (the number of levels is its length; 2 to 10 m each); or `count` alone (the total height is then kept, the levels equal). '
        + '`keep_total_height` (default false with heights_m, true with count) scales the heights so that the walls rise as high as before. Removing a level removes its walls, openings and rooms; adding one copies the top level with its openings; '
        + 'the roof stays on the top level; basements are untouched. Do the levels FIRST: windows laid before are lost with a removed level. The answer says how many openings went or were copied. '
        + 'FACADE: `material` and/or `colour` (the tint) for the whole building: a bundled material word or id as read_building reports it (' + bundledTextures('mur-ext').map(t => t.short).join(', ') + '), "none" for a plain colour, or a texture of « My textures » (tex:…) whose usages include "mur-ext"; a texture that does not serve walls is refused. A grey texture takes a tint well; a multicolour one (brick) does not. '
        + 'ROOF (of the top level): `shape` (' + TYPES_TOIT.join(', ') + ' = flat, shed, gable, hipped), `slope_deg` (5 to 60), `overhang_m` (0 to 1.5), `edge` (' + BORDURES_TOIT.join(', ') + '), `ridge_turn` (0 to 3), `covering` (' + bundledTextures('toit').map(t => t.short).join(', ') + ', "none", or a tex: texture serving "toit") and `colour`. '
        + 'Whatever is invalid is refused before anything is written, with the valid choices. Get the building\'s id from read_scene (building_list); look with scene_preview afterwards.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['scene_id', 'building_id'],
        properties: {
          scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' },
          building_id: { type: 'string', description: 'The building\'s id, from read_scene (building_list).' },
          levels: {
            type: 'object', additionalProperties: false,
            description: 'The levels above ground: heights_m OR count.',
            properties: {
              heights_m: { type: 'array', items: { type: 'number' }, minItems: 1, maxItems: CORRECTION_LIMITS.levelCount[1], description: 'The height of each level, metres, ground floor first (2 to 10 each).' },
              count: { type: 'integer', minimum: 1, maximum: CORRECTION_LIMITS.levelCount[1], description: 'The number of levels, heights left to the application (total height kept).' },
              keep_total_height: { type: 'boolean', description: 'Scale the heights so that the walls rise as high as before (default false with heights_m, true with count).' },
            },
          },
          facade: {
            type: 'object', additionalProperties: false, description: 'The facade finish of the whole building (give material and/or colour).',
            properties: {
              material: { type: 'string', description: 'A material word or id (pierre, enduit, int:facade:pierre…), a tex:… texture serving exterior walls, or "none" for a plain colour.' },
              colour: { type: 'string', description: `The tint, ${COLOUR}, read on a lit wall.` },
            },
          },
          roof: {
            type: 'object', additionalProperties: false, description: 'The roof of the top level (give at least one field).',
            properties: {
              shape: { type: 'string', enum: [...TYPES_TOIT], description: 'plat flat, un-pan shed, deux-pans gable, quatre-pans hipped.' },
              slope_deg: { type: 'number', description: 'The slope, degrees (5 to 60).' },
              overhang_m: { type: 'number', description: 'The overhang past the walls, metres (0 to 1.5).' },
              edge: { type: 'string', enum: [...BORDURES_TOIT], description: 'aucune none, acrotere parapet, garde-corps railing (flat roofs).' },
              ridge_turn: { type: 'integer', description: 'A quarter turn of the ridge, 0 to 3.' },
              covering: { type: 'string', description: 'A roof material word or id (ardoise, int:toit:ardoise…), a tex:… texture serving roofs, or "none".' },
              colour: { type: 'string', description: `The covering's tint, ${COLOUR}.` },
            },
          },
        },
      },
      run: async ({ scene_id, building_id, levels, facade, roof }) => {
        const { scene, o } = findBuilding(scene_id, building_id);
        const request = { ...(levels ? { levels } : {}), ...(facade ? { facade } : {}), ...(roof ? { roof } : {}) };
        if (!Object.keys(request).length) throw new ToolError('Give levels, facade and/or roof: nothing to change.');
        return correct(scene, o, request, (account) => buildingLabel(request, account),
          (account) => [account.levels && describeLevels(account.levels), describeFinishes(account)].filter(Boolean).join('\n'));
      },
    },
    {
      name: 'set_openings',
      title: 'Correct a building\'s windows and doors',
      description: 'Lays windows or a door on a building\'s facades, or blinds them, to match street photos. Say ONE thing per call. '
        + 'Facades are the ids read_building gives (f0, f1…), levels are its level indexes (0 is the ground floor; omit `levels` for every level above ground); bay numbers count from 1 on the facade\'s LEFT as seen from outside, as read_building numbers them. Metres everywhere. '
        + 'WINDOWS: `windows` lays them on every named facade and level, REPLACING that wall\'s existing windows and bays (its doors stay): `bays` (how many per facade and level, evenly spaced) or `spacing_m` (metres between axes: bays = floor((wall length − 0.6) / spacing)), '
        + '`width_m`, `height_m`, `sill_m` (height of the sill; the opening is lowered to stay under the ceiling), `type` window or bay, `shutters` (a colour, windows only), `surround` (a colour), `balcony`/`railing` (upper levels only), `skip_bays` (bay numbers left blind). '
        + 'Windows that cannot be laid (overlapping a door, too wide for a short wall, sill too high for the level) are counted and named in the answer, not an error. Use up to three window sizes per facade (ground, upper, attic) in three calls. '
        + 'DOOR: `door` on exactly ONE facade, at `bay` or `from_left_m`, `width_m`, `height_m`, `glazed`, `leaves` (1 or 2), `surround`; what stands where it goes (a window, another door) gives way; the building\'s other doors are KEPT unless `replace_other_doors` is true. '
        + 'BLIND: `blind: true` removes every opening of the facades on the levels (a party wall, a gable). Windows, door and blind do not go in one call. Lay the windows after any change of levels (set_building) since a removed level takes its windows with it.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['scene_id', 'building_id', 'facades'],
        properties: {
          scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' },
          building_id: { type: 'string', description: 'The building\'s id, from read_scene (building_list).' },
          facades: { type: 'array', items: { type: 'string' }, minItems: 1, description: FACADES_DOC },
          levels: { type: 'array', items: { type: 'integer' }, minItems: 1, description: 'Level indexes for windows and blind (0 ground floor, 1 the next…). Omit: every level above ground. A door has its own `level` (0 by default).' },
          windows: {
            type: 'object', additionalProperties: false, description: 'Windows to lay (give bays or spacing_m).',
            properties: {
              bays: { type: 'integer', minimum: 1, maximum: CORRECTION_LIMITS.bays[1], description: 'How many windows on each facade and level, evenly spaced along the wall.' },
              spacing_m: { type: 'number', description: 'Metres between the axes of two windows (1 to 20); the count follows from each wall\'s length.' },
              width_m: { type: 'number', description: 'Width, metres (0.3 to 6; 1.2 for a window, 2.4 for a bay).' },
              height_m: { type: 'number', description: 'Height, metres (0.3 to 8; 1.2 for a window, 2.2 for a bay).' },
              sill_m: { type: 'number', description: 'Height of the bottom above the floor, metres (0 to 8; 0.9 for a window, 0 for a bay).' },
              type: { type: 'string', enum: ['window', 'bay'], description: 'window (default) or bay (a tall, glazed, sliding opening, usually down to the floor: shop fronts).' },
              shutters: { type: 'string', description: `Shutters' colour (${COLOUR}), windows only; "none" for none. Only if the photo shows hinged shutters.` },
              shutters_closed: { type: 'boolean', description: 'Shutters closed over the glass (default open).' },
              surround: { type: 'string', description: `A surround's colour (${COLOUR}), or "none".` },
              balcony: { type: 'string', enum: ['none', 'single', 'running'], description: 'A balcony under each window (upper levels only): single, or running along the wall.' },
              railing: { type: 'string', enum: ['bars', 'wall', 'glass'], description: 'The balcony\'s railing (bars by default).' },
              railing_colour: { type: 'string', description: `The railing's colour, ${COLOUR}.` },
              skip_bays: { type: 'array', items: { type: 'integer' }, description: 'Bay numbers left blind, counted from 1 on the facade\'s left, as seen from outside.' },
            },
          },
          door: {
            type: 'object', additionalProperties: false, description: 'A door on the ONE facade named (give bay or from_left_m).',
            properties: {
              bay: { type: 'integer', minimum: 1, description: 'The bay it takes, from 1 on the facade\'s left (as read_building numbers them before this call).' },
              from_left_m: { type: 'number', description: 'Or: metres from the facade\'s left end to the door\'s axis.' },
              level: { type: 'integer', description: 'The level (0, the ground floor, by default).' },
              width_m: { type: 'number', description: 'Width, metres (0.5 to 4; 0.9 by default).' },
              height_m: { type: 'number', description: 'Height, metres (1.8 to 6; 2.1 by default).' },
              glazed: { type: 'boolean', description: 'Glazed (default false).' },
              leaves: { type: 'integer', enum: [1, 2], description: '1 or 2 leaves (1 by default).' },
              surround: { type: 'string', description: `A surround's colour (${COLOUR}), or "none".` },
              replace_other_doors: { type: 'boolean', description: 'Remove the other doors of the building\'s facades (default false: they stay).' },
            },
          },
          blind: { type: 'boolean', description: 'true: remove every opening of the facades on the levels (a party wall, a gable).' },
        },
      },
      run: async ({ scene_id, building_id, facades, levels, windows, door, blind }) => {
        const { scene, o } = findBuilding(scene_id, building_id);
        const openings = { facades, ...(levels ? { levels } : {}), ...(windows ? { windows } : {}), ...(door ? { door } : {}), ...(blind ? { blind: true } : {}) };
        if (!windows && !door && !blind) throw new ToolError('Say what to do: windows (lay windows), door, or blind: true (remove every opening of the facades).');
        return correct(scene, o, { openings }, () => openingsLabel(openings), (account) => describeOpenings(account.openings, openings));
      },
    },
  ];
}
