/**
 * @file mcp-create-tools.js
 * THE TOOLS THAT CREATE IN A SCENE, for the AI connected over MCP (docs/en/mcp.md): `add_building` (a rectangle or an outline,
 * its levels, roof, finish and openings), `add_path` (a road, a path, a wall, a fence… along points) and `add_zone` (a ground
 * inside an outline). The decisions are in scene-creations.js (the import's own functions); this file finds the Scene, makes the
 * object once on a copy (a refusal writes nothing and costs no image), words the journal's label in both languages, goes through
 * `deps.change` (ONE undo step and ONE journaled change per call, ai-changes.js; the images framed on what is created) and says
 * what happened. Aggregated by mcp-tools.js (`makeTools`).
 */

import { ToolError, toolText } from './mcp-protocol.js';
import { GROUND_TYPE_DEFS } from './constants.js';
import { TYPES_TOIT, BORDURES_TOIT } from './batiment-toits.js';
import { colourName } from './colour-name.js';
import { num, SHAPE, facadePhrase } from './mcp-building-tools.js';
import { pathNoun, materialName } from './mcp-scene-tools.js';
import { bundledTextures, CORRECTION_LIMITS } from './building-corrections.js';
import { SceneCorrectionError, PATH_KINDS, HEIGHT_KINDS, SCENE_LIMITS, zoneMaterials } from './scene-corrections.js';
import { createBuilding, createPath, createZone, CREATION_LIMITS, WIDTH_KINDS, OPENINGS_CHOICES } from './scene-creations.js';
import { RAIL_STYLES } from './rails.js';

const copyOf = (v) => JSON.parse(JSON.stringify(v));
const upper = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const asToolError = (e) => (e instanceof SceneCorrectionError ? new ToolError(e.message) : e);

// ── The journal's labels ────────────────────────────────────────────────────────────────────────

/**
 * « Building added, 2 levels, gable roof, pale beige facade » / « Bâtiment ajouté, 2 niveaux, toit à deux pans, façade beige clair »: the
 * facade as it was asked (`request.facade`: its material, then its colour), not the application's default finish.
 */
export function buildingAddedLabel(account, request = {}){
  const n = account.levels.length;
  const asked = request.facade || {};
  const out = {};
  for (const lang of ['en', 'fr']) {
    const parts = [lang === 'fr' ? 'Bâtiment ajouté' : 'Building added', lang === 'fr' ? `${n} niveau${n === 1 ? '' : 'x'}` : `${n} level${n === 1 ? '' : 's'}`];
    if (account.roof) parts.push(lang === 'fr' ? `toit ${SHAPE.fr[account.roof.shape]}` : `${SHAPE.en[account.roof.shape]} roof`);
    if (asked.material !== undefined || asked.colour !== undefined) {
      const texture = asked.material !== undefined ? account.facade.material : null, colour = asked.colour !== undefined ? account.facade.colour : null;
      parts.push(facadePhrase({ facade: { texture, colour } }, lang));
      if (texture && colour) parts.push(colourName(colour, lang, { fem: true, n: 1 }));
    }
    if (!account.openings.windows && !account.openings.doors) parts.push(lang === 'fr' ? 'murs aveugles' : 'blind walls');
    out[lang] = parts.join(', ');
  }
  return out;
}

/** « Fence added, 24 m, 1.8 m high, black » / « Clôture ajoutée, 24 m, 1,8 m de haut, noire ». */
export function pathAddedLabel(request, account){
  const noun = pathNoun(account.kind);
  const out = {};
  for (const lang of ['en', 'fr']) {
    const parts = [lang === 'fr' ? `${upper(noun.fr)} ajouté${noun.fem ? 'e' : ''}` : `${upper(noun.en)} added`, `${num(account.length_m, lang)} m`];
    if (request.height_m !== undefined) parts.push(lang === 'fr' ? `${num(request.height_m, lang)} m de haut` : `${num(request.height_m, lang)} m high`);
    if (request.width_m !== undefined) parts.push(lang === 'fr' ? `${num(request.width_m, lang)} m de large` : `${num(request.width_m, lang)} m wide`);
    if (request.material !== undefined) parts.push(lower(materialName(account.kind, account.material === 'original' ? null : account.material, lang)));
    if (request.colour !== undefined && request.colour !== 'natural') parts.push(colourName(request.colour, lang, { fem: noun.fem, n: 1 }));
    out[lang] = parts.join(', ');
  }
  return out;
}

/** « Cobbles zone added, 320 m², pale grey tint » / « Zone de pavés ajoutée, 320 m², teinte gris clair ». */
export function zoneAddedLabel(account){
  const d = GROUND_TYPE_DEFS.find(x => x.id === account.material);
  const en = d ? d.labelEn || d.label : String(account.material).replace(/^tex:/, ''), fr = lower(d ? d.label : String(account.material).replace(/^tex:/, ''));
  const of = /^[aeiouyhéèêàâîôû]/i.test(fr) ? `d'${fr}` : `de ${fr}`;
  const tint = account.colour ? { en: `, ${colourName(account.colour, 'en')} tint`, fr: `, teinte ${colourName(account.colour, 'fr', { fem: true, n: 1 })}` } : { en: '', fr: '' };
  return { en: `${en} zone added, ${num(account.area_m2, 'en')} m²${tint.en}`, fr: `Zone ${of} ajoutée, ${num(account.area_m2, 'fr')} m²${tint.fr}` };
}

// ── What the AI is told ─────────────────────────────────────────────────────────────────────────

function describeBuilding(a){
  const roof = a.roof ? `${a.roof.shape}${a.roof.slope_deg ? ` ${a.roof.slope_deg}°` : ''}${a.roof.covering ? `, ${a.roof.covering}` : ''}${a.roof.colour ? ` ${a.roof.colour}` : ''}` : 'none';
  const lines = [`Building ${a.id} « ${a.name} » added at (${a.x}, ${a.z}): ${a.width_m} × ${a.depth_m} m, ${a.height_m} m high, ${a.levels.length} level${a.levels.length === 1 ? '' : 's'} (${a.levels.join(', ')} m, ground floor first), roof ${roof}.`,
    `Facade: ${a.facade ? [a.facade.material, a.facade.colour].filter(Boolean).join(' ') || 'plain' : 'plain'}. Openings: ${a.openings.windows} windows, ${a.openings.doors} door${a.openings.doors === 1 ? '' : 's'}${a.party_windows_closed ? ` (${a.party_windows_closed} left out against a neighbour)` : ''}.`,
    'Call read_building to read its facades (ids f0…) and set_building / set_openings to correct it; scene_preview to look at it; the user reviews your changes at the end.'];
  return lines.join('\n');
}

const NEXT = 'Call scene_preview to look at it, set_ground to change its material or tint; the user reviews your changes at the end.';

// ── The tools ───────────────────────────────────────────────────────────────────────────────────

const COLOUR = 'a colour written #rrggbb';
const POINT = { type: 'object', additionalProperties: false, required: ['x', 'z'], properties: { x: { type: 'number', description: 'Metres east of the Scene\'s centre.' }, z: { type: 'number', description: 'Metres south of the Scene\'s centre.' } } };

/** The tools that create. `deps`: scenes(), change(scene, meta, apply), translate(en, fr) (optional: names a new building as the application does). */
export function makeCreateTools(deps, { sceneOf, objectsOf }){
  const translate = deps.translate || ((en) => en);
  const panelOf = (scene) => objectsOf(scene).find(o => o.type === 'panel') || null;

  /**
   * Makes the object once on a copy of the Scene's objects (the checks, its id, its state for the images), then through the journal on
   * the live ones, with the same id. A refusal on the copy writes nothing and costs no image nor undo step.
   */
  async function create(scene, make, labelOf, groupOf, describe){
    const panel = panelOf(scene);
    if (!panel) throw new ToolError('This Scene has no Panel to build on. Call read_scene.');
    const ctx = { panel, scene, translate };
    const copy = copyOf(objectsOf(scene));
    let dry;
    try { dry = make(copy, ctx); } catch (e) { throw asToolError(e); }
    const made = copy.find(o => o.id === dry.id);
    return deps.change(scene, { label: labelOf(dry), group: groupOf(dry), ids: [dry.id], created: [made] }, (objects) => {
      let done;
      try { done = make(objects, { ...ctx, panel: objects.find(o => o.type === 'panel') || panel, newId: () => dry.id }); } catch (e) { throw asToolError(e); }
      return toolText(`Scene ${scene.id}: ${describe(done)}`, { created: true, account: done });
    });
  }

  return [
    {
      name: 'add_building',
      title: 'Add a building',
      description: 'Adds a building to the Scene, made as the import of a real place makes one: walls on every level along its ground, its roof, a door on the wall nearest a road, windows at the import\'s spacing (the region\'s facades in a realistic Scene), no window against a neighbour. One call, one change in the user\'s review. '
        + 'ITS GROUND: a rectangle (`centre` { x, z }, `width_m` along x before turning, `depth_m` along z, `rotation_deg` the turn clockwise seen from above: 0 the width runs east, 90 it runs south) OR an `outline` (its corners in order, 3 to ' + CREATION_LIMITS.outlinePoints[1] + ' points, the first not repeated). Metres from the Scene\'s centre, x east, z south, as read_scene gives them. '
        + 'REFUSED with a sentence: a point outside the Scene\'s zone; ground standing ON another building (more than 0.6 m into it: standing AGAINST one is right, as terraced houses do); an outline that crosses itself; ground under 4 m² or under 1.5 m wide on average. Check with read_scene (building_list, near) where the others stand. '
        + 'LEVELS: `heights_m` (each level\'s height, ground floor first, 2 to 10 m) or `count`; by default the import\'s for an ordinary building. ROOF: as set_building takes it (`shape` ' + TYPES_TOIT.join(', ') + ' = flat, shed, gable, hipped; `slope_deg`, `overhang_m`, `edge`, `ridge_turn`, `covering` ' + bundledTextures('toit').map(t => t.short).join(', ') + ', `colour`); by default a gable roof at the region\'s slope. '
        + 'FACADE: `material` (' + bundledTextures('mur-ext').map(t => t.short).join(', ') + ', "none", or a tex:… texture serving "mur-ext") and/or `colour`. OPENINGS: "import" (default) or "none" (blind walls, to lay with set_openings). '
        + 'The building stands on the ground (its relief). It is read by read_building and corrected by set_building and set_openings as any other.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['scene_id'],
        properties: {
          scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' },
          centre: { ...POINT, description: 'The middle of a rectangular building. With width_m and depth_m.' },
          width_m: { type: 'number', minimum: CREATION_LIMITS.side[0], maximum: CREATION_LIMITS.side[1], description: 'The rectangle\'s side along x (east) before turning, metres.' },
          depth_m: { type: 'number', minimum: CREATION_LIMITS.side[0], maximum: CREATION_LIMITS.side[1], description: 'The rectangle\'s side along z (south) before turning, metres.' },
          rotation_deg: { type: 'number', description: 'The rectangle\'s turn, degrees clockwise seen from above (0: its width runs east).' },
          outline: { type: 'array', minItems: CREATION_LIMITS.outlinePoints[0], maxItems: CREATION_LIMITS.outlinePoints[1], items: POINT, description: 'Or: the corners of its ground in order around it.' },
          levels: {
            type: 'object', additionalProperties: false, description: 'The levels above ground: heights_m OR count.',
            properties: {
              heights_m: { type: 'array', items: { type: 'number' }, minItems: 1, maxItems: CORRECTION_LIMITS.levelCount[1], description: 'Each level\'s height, metres, ground floor first (2 to 10 each).' },
              count: { type: 'integer', minimum: 1, maximum: CORRECTION_LIMITS.levelCount[1], description: 'The number of levels, at the import\'s height.' },
            },
          },
          roof: {
            type: 'object', additionalProperties: false, description: 'The roof, as set_building takes it.',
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
          facade: {
            type: 'object', additionalProperties: false, description: 'The facade finish (material and/or colour).',
            properties: {
              material: { type: 'string', description: 'A material word or id (pierre, enduit…), a tex:… texture serving exterior walls, or "none".' },
              colour: { type: 'string', description: `The tint, ${COLOUR}.` },
            },
          },
          openings: { type: 'string', enum: [...OPENINGS_CHOICES], description: '"import" (default): windows and a door as the import lays them; "none": blind walls.' },
          name: { type: 'string', description: 'Its name (by default the application\'s « Building »).' },
        },
      },
      run: async ({ scene_id, ...request }) => {
        const scene = sceneOf(deps.scenes(), scene_id);
        return create(scene, (objects, ctx) => createBuilding(objects, ctx, request), (a) => buildingAddedLabel(a, request), (a) => a.name, describeBuilding);
      },
    },
    {
      name: 'add_path',
      title: 'Add a Path: road, path, pavement, wall, fence, hedge…',
      description: 'Adds a Path along points, as the terrain window lays one: `kind` ' + PATH_KINDS.join(', ') + ' (road, path, pavement, low wall, fence, hedge, barrier, river, railway, steps). One call, one change in the user\'s review. '
        + '`points`: 2 to ' + CREATION_LIMITS.pathPoints[1] + ' points { x, z } along its middle line, in order (metres from the Scene\'s centre, x east, z south), inside the Scene\'s zone. '
        + '`width_m` (' + WIDTH_KINDS.join(', ') + ' only; 0.2 to 30; by default the kind\'s); `height_m` (' + HEIGHT_KINDS.join(', ') + ' only; ' + SCENE_LIMITS.wallHeight.join(' to ') + ' m); `rail_style` for rails (' + RAIL_STYLES.join(', ') + '). '
        + '`material` and `colour` as set_ground takes them for that kind (a texture word the Path window offers, "original", a tex:… texture serving the kind; #rrggbb or "natural"). `name` (a street\'s name: read_building then says a facade looks at it). '
        + 'It lies on the ground (its relief). Anything invalid is refused before anything is written. Check with read_scene (path_list) what already runs there.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['scene_id', 'kind', 'points'],
        properties: {
          scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' },
          kind: { type: 'string', enum: [...PATH_KINDS], description: 'route road, chemin path, trottoir pavement, muret low wall, cloture fence, haie hedge, barriere barrier, riviere river, rails railway, escalier steps.' },
          points: { type: 'array', minItems: CREATION_LIMITS.pathPoints[0], maxItems: CREATION_LIMITS.pathPoints[1], items: POINT, description: 'Its middle line, in order.' },
          width_m: { type: 'number', description: `Its width, metres (${WIDTH_KINDS.join(', ')}).` },
          height_m: { type: 'number', description: `Its height, metres (${HEIGHT_KINDS.join(', ')}).` },
          material: { type: 'string', description: 'A texture word the Path window offers for the kind, "original", or a tex:… texture serving it.' },
          colour: { type: 'string', description: `Its colour, ${COLOUR}, or "natural".` },
          rail_style: { type: 'string', enum: [...RAIL_STYLES], description: 'For rails: ballast (railway), noye (tramway in the street), gazon (tramway on grass).' },
          name: { type: 'string', description: 'Its name (a street\'s, a wall\'s).' },
        },
      },
      run: async ({ scene_id, ...request }) => {
        const scene = sceneOf(deps.scenes(), scene_id);
        return create(scene, (objects, ctx) => createPath(objects, ctx, request), (a) => pathAddedLabel(request, a), (a) => a.name, (a) => `${pathNoun(a.kind).en} ${a.id} « ${a.name} » added: ${a.length_m} m along ${a.points} points${a.width_m !== undefined ? `, ${a.width_m} m wide` : ''}${a.height_m !== undefined ? `, ${a.height_m} m high` : ''}, material ${a.material}, colour ${a.colour}.${a.notes ? `\n${a.notes.join('\n')}` : ''}\n${NEXT}`);
      },
    },
    {
      name: 'add_zone',
      title: 'Add a Zone: a ground inside an outline',
      description: 'Adds a Zone, a ground (grass, lawn, paving, gravel, water…) inside an outline, as the import lays one: its exact outline, and the ground under it in cells of 1 m. It lies over the Scene\'s other Zones and under its Paths. One call, one change in the user\'s review. '
        + '`outline`: 3 to ' + CREATION_LIMITS.zonePoints[1] + ' points { x, z } in order around it (metres from the Scene\'s centre, x east, z south), inside the Scene\'s zone, not crossing itself, 1 m² at least. '
        + '`material` (required): a ground kind (' + zoneMaterials().map(m => m.id).join(', ') + ') or a tex:… texture of « My textures » whose usages include "sol". `colour`: the tint, #rrggbb (water takes none). `name`: a square\'s or a garden\'s (read_building then says a facade looks at it). '
        + 'Anything invalid is refused before anything is written.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['scene_id', 'outline', 'material'],
        properties: {
          scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' },
          outline: { type: 'array', minItems: CREATION_LIMITS.zonePoints[0], maxItems: CREATION_LIMITS.zonePoints[1], items: POINT, description: 'Its outline, in order around it.' },
          material: { type: 'string', description: 'A ground kind (herbe, gazon, paves, pierre, eau…) or a tex:… texture serving "sol".' },
          colour: { type: 'string', description: `Its tint, ${COLOUR}.` },
          name: { type: 'string', description: 'Its name (a square\'s, a garden\'s).' },
        },
      },
      run: async ({ scene_id, ...request }) => {
        const scene = sceneOf(deps.scenes(), scene_id);
        return create(scene, (objects, ctx) => createZone(objects, ctx, request), zoneAddedLabel, (a) => a.name, (a) => `Zone ${a.id} « ${a.name} » added: ${a.material}${a.colour ? `, tint ${a.colour}` : ''}, ${a.area_m2} m² of ground (cells of 1 m) inside ${a.points} points.\n${NEXT}`);
      },
    },
  ];
}
