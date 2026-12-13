/**
 * @file mcp-read-tools.js
 * THE READING TOOLS an AI's client calls to know a Scene's buildings before it corrects them (docs/en/mcp.md):
 * what each one is, as the AI reads it, and what it does. The decisions are in building-reading.js; this file only
 * finds the building and says the answer. Aggregated by mcp-tools.js (`makeTools`), which gives the Scene finders.
 */

import { ToolError, toolText } from './mcp-protocol.js';
import { estUnBatimentPlace } from './batiment-element.js';
import { readBuilding, surroundingsOf, describeBuilding } from './building-reading.js';

/** The reading tools. `finders`: { sceneOf(scenes, id), objectsOf(scene) } (mcp-tools.js); `deps.scenes()`: the Scenes. */
export function makeReadTools(deps, { sceneOf, objectsOf }){
  return [
    {
      name: 'read_building',
      title: 'Read a building',
      description: 'A building of a Scene, facade by facade: its levels (ground first, with heights), the material, tint and roof, and each facade '
        + '(an outer wall of the ground floor) with a stable id (f0, f1…, the handle the editing tools take), its length, the compass direction it faces, '
        + 'what it looks at (a named street, square or zone with the distance, a courtyard, a party wall against another building, open ground), '
        + 'and its openings level by level: the windows\' typical size, sill, shutters and balconies, the doors with their bay, the exceptions. '
        + 'Roof shapes and materials are the application\'s own ids (roof: plat, un-pan, deux-pans, quatre-pans). Get the building\'s id from read_scene (building_list).',
      inputSchema: {
        type: 'object',
        properties: {
          scene_id: { type: 'string', description: 'The Scene\'s id, from list_scenes.' },
          building_id: { type: 'string', description: 'The building\'s id, from read_scene (building_list).' },
        },
        required: ['scene_id', 'building_id'], additionalProperties: false,
      },
      run: async ({ scene_id, building_id }) => {
        const objects = objectsOf(sceneOf(deps.scenes(), scene_id));
        const o = objects.find(x => x.id === building_id);
        if (!o) throw new ToolError(`No object of this Scene has the id "${building_id}". Call read_scene: building_list gives the buildings' ids.`);
        if (!estUnBatimentPlace(o)) throw new ToolError(`"${building_id}" is not a building (it is: ${o.objType || o.type}). Call read_scene: building_list gives the buildings' ids.`);
        const reading = readBuilding(o, surroundingsOf(objects, o.id, estUnBatimentPlace));
        return toolText(describeBuilding(o.id, reading), { id: o.id, ...reading });
      },
    },
  ];
}
