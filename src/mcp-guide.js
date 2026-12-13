/**
 * @file mcp-guide.js
 * THE GUIDE an AI reads before it corrects an imported Scene (docs/en/correction-guide.md): the order of the
 * corrections, how to count, what to leave alone, when to look, when to stop, what the user will review.
 * PURE (no DOM, no application): text and the tool that gives it. The text is written for an AI reader and
 * names the tools and their arguments exactly; tests/mcp-guide.test.mjs checks every name against the real
 * tools, so a renamed argument cannot stay in the guide.
 *
 * The guide is built for the tools that EXIST (`available`: their names): a tool the application does not
 * offer is never cited, so the AI is never sent to a tool it cannot call.
 */

import { toolText, ToolError } from './mcp-protocol.js';

/** The tools that create what the import missed, with what each makes: cited only when the application has them. */
const CREATING = Object.freeze([
  ['add_building', 'a building (a rectangle or an outline, its levels, roof and finishes)'],
  ['add_path', 'a Path (a road, a wall, a fence, a hedge…)'],
  ['add_zone', 'a Zone (a ground area: a square, a lawn, a pond)'],
  ['add_object', 'an object (a tree, a bench, a street lamp, a model)'],
]);

/** The parts of the guide, in reading order. `text(available)` is the part's text. */
const SECTIONS = Object.freeze([
  {
    id: 'principles',
    title: 'How a correction session goes',
    text: () => [
      'You correct an imported Scene so that it looks more like the real place. The import is a good first draft made from map data: do not redo what is already right.',
      '- Every call to a tool that writes (set_building, set_openings, set_ground, edit_objects, add_object and the tools that create) is applied at once, so that you see its result, and it is ONE change in the review the user makes afterwards (see "review"). Make each call do ONE coherent thing.',
      '- Work building by building and surface by surface. For each: read it, look at the real place, correct, look again.',
      '- Say what you did and what you left, in the end, in a short list the user can check against the review.',
    ].join('\n'),
  },
  {
    id: 'order',
    title: 'The order of the corrections',
    text: () => [
      'Volumes, then openings, then finishes, then roofs, then ground, then trees, then furniture.',
      '1. Levels (set_building, `levels`). Changing the number of levels removes or copies walls with their windows: any window work done before is lost.',
      '2. Windows and doors (set_openings), after the levels.',
      '3. Facade finish and roof (set_building, `facade` and `roof`; a call that gives levels, facade and roof does them in that order).',
      '4. Ground: Zones and Paths (set_ground).',
      '5. Trees, then street furniture (edit_objects, add_object).',
      'Find the Scene with list_scenes. A place not yet imported: create_scene_from_place (with detail "realistic" the import already styles the facades by region and colours them from street photos; correct what it still gets wrong).',
      'Read the Scene once (read_scene, then read_building for each building you will touch), and read a building again after you changed its levels: the facade ids and the bay numbers are those of the walls as they stand.',
    ].join('\n'),
  },
  {
    id: 'looking',
    title: 'When and how to look',
    text: () => [
      'Look before you correct a building, and again after. Never correct from memory.',
      '- place_photos gives the street photos (Panoramax) of a real place: `building_id` (with `facade_id` for one facade) gives the photo that sees it best, cut to that facade; `near` (a point x, z) gives the photos taken around it. Four pictures at most per call. Each comes with its date, its credit and the `from` arguments of the same view.',
      '- scene_preview with `from` (standing at x, z, the eye at `eye_height`, looking toward `facing`, with a photo\'s `field`) draws the Scene as a photo taken from the same place. Give it the `from` the photo came with, so that the two images frame the same facade and can be compared side by side. Use the same `from` before and after a correction.',
      '- scene_preview with `view` looks at a point from a distance (its field is narrow, a telephoto lens, unless you give `field`): good for a whole square or a roof from above, poor in a narrow street, where a neighbour hides the facade; use `from` there. A point inside a building is refused: stand outside.',
      '- A Scene that is not from a real place, or a street nobody photographed, has no photo (the answer says so): then work from what read_building says and from the aerial view, and correct less.',
      '- The date of a photo matters, and so do works in progress (a scaffolding cloth can hide a facade). A photo that does not show a thing does not prove the thing is absent: do not remove or change what you cannot see.',
    ].join('\n'),
  },
  {
    id: 'counting',
    title: 'How to count',
    text: () => [
      'LEVELS. Count them on the photo, then keep the height the import measured: the import divides a height by the storey of a house, so a palace, a town hall or a market hall has 2 or 3 levels of 4 to 6 m, and a small pavilion (under about 4 m on a side) has one. Give `heights_m` that add up to about the building\'s height (read_building says it), for example a tall main floor and a low attic, or give `keep_total_height`. A level is 2 to 10 m.',
      'BAYS. Count the windows of one level on ONE wall seen head-on: that is the number of bays. Lay them with `bays`, or with `spacing_m` (the wall\'s length divided by the bays) and use the same spacing on the other walls of the same building. A wall the photo does not show keeps what the import laid.',
      'BLIND WALLS. read_building says what each facade looks at. A wall that looks at a `party_wall` is blind because another building stands against it: leave it blind. A wall that looks at a street or a square and has no opening, while the photo shows windows, is the one to open (set_openings).',
      'SIZES. At most three window sizes per facade: ground floor, upper floors, attic. Lay them in up to three calls, each with its `levels`. Read the width, the height and the sill in proportion to the height of the level, not in pixels.',
      'DOOR. Say which bay it takes (`door.bay`, counted from 1 on the facade\'s LEFT seen from outside, as read_building numbers them): it replaces the window of that bay. Only one door per call, on one facade.',
      'SHUTTERS, BALCONIES, SURROUNDS. Only when the photo shows them. A white roller blind is not a hinged shutter.',
    ].join('\n'),
  },
  {
    id: 'finishes',
    title: 'Materials and colours',
    text: (available) => [
      'Decide the material on the photo; read the colour on a lit part of the wall, not in a shadow. A guess by latitude is often wrong (blond stone far north).',
      '- Keep the texture the import chose and give it a tint (`colour`); take another texture only when the pattern is wrong (large slabs instead of cobbles, dressed stone instead of rubble).',
      '- A grey or monochrome texture takes a tint well. A multicolour one (brick) turns orange or violet when tinted: do not tint it.',
      '- A texture from the stores: search_textures (`query` in English, `use` for the place it is for), then use_texture (`for`, the same place). A texture is accepted only where its usages say; a refusal gives the usages: read them, do not retry blindly. Give the `tex:…` id it returns to set_ground or set_building.',
      '- A Scene takes 6 downloaded textures and 14 models at most. What you download and no kept change uses is deleted when the user validates the review: download only what you will lay.',
      '- One surface, one material: a square and the pedestrian streets that cross it must look the same. Give them one call (set_ground, `where` { name }) so that nothing stripes the square.',
      '- A Zone that gets another material loses its tint: give `colour` with it. Water takes no tint.',
      '- Iron railings, low walls, fences and hedges are Paths: set_ground with `height_m` and a dark `colour` makes a 3 m railing out of a wooden fence.',
      available.includes('search_models') ? '- Models: search_models looks in the bundled models, the user\'s models and, when their Sketchfab account is connected, Sketchfab. A bundled model or one of theirs goes straight into add_object or edit_objects (`model`); a Sketchfab one needs use_model first.' : '',
    ].filter(Boolean).join('\n'),
  },
  {
    id: 'objects',
    title: 'Trees and objects',
    text: (available) => {
      const make = CREATING.filter(([name]) => available.includes(name));
      return [
        'edit_objects moves, resizes, turns, re-species, re-models and removes; add_object adds.',
        '- Judge a tree by its height against the storeys of the buildings beside it: a tree in a tub is one and a half storeys, not four. Correct the HEIGHT first (`height_m`: the foot stays where it stands), the species after.',
        '- Remove an object only when it is wrong (a standing fountain where the photo shows jets in the ground), and only if a recent photo shows the place empty. An object of the right kind with another model stays: say it in the end.',
        '- Choose objects by `where` (type, species, model, name, near, box) to correct a whole group in one call; the call is refused if the filter matches nothing.',
        make.length ? `- What the import missed: ${make.map(([name, what]) => `${name} adds ${what}`).join('; ')}. A creation is refused when it does not fit (outside the Scene\'s zone, over another building): the answer says why.` : '',
      ].filter(Boolean).join('\n');
    },
  },
  {
    id: 'leave',
    title: 'What not to touch',
    text: () => [
      '- A wall, a facade or a street the photos do not show: keep what the import laid.',
      '- A party wall (blind because a building stands against it) and a courtyard: leave them.',
      '- Basements, rooms and furniture inside a building, the Panels and their cameras, the Scene\'s credits.',
      '- What the tools cannot make: arched windows, round windows, dormers, mansard roofs, cornices, arcades, relief. Do not imitate them with what the tools can do (a blind wall, a wrong roof): say in the end what you could not do, so that the user decides.',
      '- What is already right. A correction that makes the Scene no closer to the photo is not a correction; leave it.',
    ].join('\n'),
  },
  {
    id: 'stop',
    title: 'When to stop',
    text: () => [
      'A building is done when its levels, its bays, its door, its finish and its roof match the photo. A square is done when its ground, its trees and its main objects match.',
      '- About five to eight calls per building at most: read, set_building, one to three set_openings, one look at the end. If the same correction fails twice, or the picture does not get closer, stop on that point and tell the user.',
      '- Do not chase what the tools cannot make (see "leave"), nor the details no photo shows.',
      '- Prefer a few buildings well corrected, the ones the user\'s shots will frame, to every building a little.',
      '- Many writing calls make a long review: a call that changes nothing is not journaled, but each real one is a line the user has to read.',
    ].join('\n'),
  },
  {
    id: 'review',
    title: 'What the user will review',
    text: () => [
      '- Every writing call is one change in the review: a line with its words (in the user\'s language), the Scene before and after it, framed on what changed. The user can refuse any change; refusing one also refuses the later changes to the same building or object (they stood on it), and keeping one keeps the earlier ones. Nothing is undone until the user validates; validating undoes the refused changes and deletes the textures and models that nothing keeps.',
      '- So: one thing per call, and make a later call not depend on a change of ANOTHER object. Lay the windows of a building after its levels, in the same order the review will show them.',
      '- You cannot undo your own call: if one was wrong, correct it with another call; the user decides what to keep.',
      '- A writing call is refused while the user has the building editor or the terrain editor open: say it, and ask them to close it.',
      '- Close with a summary: what you corrected (building by building), what you deliberately left, what the tools cannot do, and which photos you relied on (their dates and the Panoramax credit place_photos gives).',
    ].join('\n'),
  },
]);

/** The names of the parts, for the tool's `topic`. */
export const GUIDE_TOPICS = Object.freeze(SECTIONS.map(s => s.id));

/**
 * The guide's text. `topic`: one part (GUIDE_TOPICS), else the whole guide. `available`: the names of the
 * tools the application offers; a part is written for those.
 */
export function guideText(topic = null, available = []){
  const parts = topic ? SECTIONS.filter(s => s.id === topic) : SECTIONS;
  if (topic && !parts.length) throw new ToolError(`No such part of the guide: "${topic}". The parts are: ${GUIDE_TOPICS.join(', ')}. Leave topic out to read the whole guide.`);
  const body = parts.map(s => `## ${s.title} (${s.id})\n${s.text(available)}`).join('\n\n');
  return topic ? body : `# Correcting an imported Scene\n\n${body}`;
}

/**
 * The tool. `names()`: the names of every tool the application offers, read at each call, so that a tool
 * added after this one is known to it.
 */
export function makeGuideTools(names){
  return [
    {
      name: 'correction_guide',
      title: 'How to correct an imported Scene',
      description: 'The guidelines for bringing an imported Scene closer to the real place with the tools: the order of the corrections (levels, openings, finishes, roofs, ground, trees, furniture), how to count levels and bays from the photos, what not to touch, when to look and with which tool, when to stop, and what the user will review afterwards. '
        + 'READ IT ONCE BEFORE you correct a Scene (about 10,000 characters). Give `topic` to read one part again: ' + GUIDE_TOPICS.join(', ') + '.',
      inputSchema: {
        type: 'object',
        properties: { topic: { type: 'string', enum: [...GUIDE_TOPICS], description: 'One part of the guide; without it, the whole guide.' } },
        additionalProperties: false,
      },
      run: async ({ topic } = {}) => {
        const text = guideText(topic || null, names());
        return toolText(text, { topic: topic || null, topics: [...GUIDE_TOPICS], characters: text.length });
      },
    },
  ];
}
