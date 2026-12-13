/**
 * tests/mcp-guide.test.mjs: the guide an AI reads before it corrects a Scene (src/mcp-guide.js,
 * docs/en/correction-guide.md). The text is checked against the REAL tools: every tool it cites exists, every
 * argument it cites belongs to a tool's schema, every tool of the application is cited somewhere, and the
 * server's own instructions stay short and point to it.
 *
 * The guide cites a tool only when the application has it: the checks take the tools that create
 * (`CREATING_TOOLS`) away from the list and read the guide again.
 */
import './helpers/dom-stub.mjs';
import './helpers/render-stub.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

const { makeTools, INSTRUCTIONS } = await import('../src/mcp-tools.js');
const { guideText, GUIDE_TOPICS, makeGuideTools } = await import('../src/mcp-guide.js');
const { handleMessage } = await import('../src/mcp-protocol.js');

/** The tools that create what the import missed: taken away to check that the guide then says nothing of them. */
const CREATING_TOOLS = ['add_building', 'add_path', 'add_zone'];
/** Words of the guide that look like a name in snake_case and are neither a tool nor an argument: values the tools answer with. */
const VALUES = ['party_wall'];

const tools = makeTools({ scenes: () => [] });
const names = tools.map(t => t.name);
const full = guideText(null, names);

/** Every property name of a JSON schema, at any depth. */
const argumentsOf = (schema, into = new Set()) => {
  if (!schema || typeof schema !== 'object') return into;
  for (const [k, v] of Object.entries(schema.properties || {})) { into.add(k); argumentsOf(v, into); }
  if (schema.items) argumentsOf(schema.items, into);
  return into;
};
const allArguments = new Set(tools.flatMap(t => [...argumentsOf(t.inputSchema)]));
const snake = (text) => [...new Set(text.match(/\b[a-z]+(?:_[a-z0-9]+)+\b/g) || [])];

describe('correction_guide, what it says against what exists', () => {
  test('it is a tool, with no required argument and a closed schema', () => {
    const t = tools.find(x => x.name === 'correction_guide');
    assert.ok(t, 'correction_guide is in makeTools');
    assert.equal(t.inputSchema.additionalProperties, false);
    assert.equal(t.inputSchema.required, undefined);
    assert.deepEqual(t.inputSchema.properties.topic.enum, GUIDE_TOPICS);
  });

  test('every snake_case word of the guide is a tool or an argument of a tool (or a listed value)', () => {
    const unknown = snake(full).filter(w => !names.includes(w) && !allArguments.has(w) && !VALUES.includes(w));
    assert.deepEqual(unknown, [], 'a name the tools do not have: renamed, or mistyped');
  });

  test('every tool of the application is cited at least once, but the guide itself', () => {
    const cited = new Set(snake(full));
    const missing = names.filter(n => n !== 'correction_guide' && !cited.has(n));
    assert.deepEqual(missing, [], 'a tool the guide never mentions');
  });

  test('a tool the application does not have is never cited (the guide is written for the tools there are)', () => {
    const without = names.filter(n => !CREATING_TOOLS.includes(n));
    const text = guideText(null, without);
    for (const n of CREATING_TOOLS) assert.ok(!text.includes(n), `${n} is cited though the application has no such tool`);
    for (const n of without.filter(x => x !== 'correction_guide')) assert.ok(text.includes(n), `${n} is not cited`);
  });

  test('the line on models is written only when the application can search them', () => {
    const without = names.filter(n => n !== 'search_models');
    assert.ok(!guideText(null, without).includes('search_models'));
    assert.ok(guideText(null, names).includes('search_models'));
  });

  test('a tool that creates is cited, with what it makes, when the application has it', () => {
    const text = guideText(null, [...names, 'add_building', 'add_path', 'add_zone']);
    for (const n of ['add_building', 'add_path', 'add_zone']) assert.match(text, new RegExp(`${n} adds`));
    assert.doesNotMatch(guideText(null, ['add_object']), /add_building|add_path|add_zone/);
  });

  test('the guide cites an argument only where its tool has it (the ones the corrections stand on)', () => {
    const arg = (tool, ...path) => {
      let s = tools.find(t => t.name === tool).inputSchema;
      for (const p of path) s = (s.properties || s.items.properties)[p] || (s.items && s.items.properties[p]);
      return s;
    };
    assert.ok(arg('set_building', 'levels', 'heights_m'));
    assert.ok(arg('set_building', 'levels', 'keep_total_height'));
    assert.ok(arg('set_openings', 'windows', 'spacing_m'));
    assert.ok(arg('set_openings', 'windows', 'bays'));
    assert.ok(arg('set_openings', 'door', 'bay'));
    assert.ok(arg('set_openings', 'levels'));
    assert.ok(arg('set_ground', 'where', 'name'));
    assert.ok(arg('set_ground', 'height_m'));
    assert.ok(arg('place_photos', 'near'));
    assert.ok(arg('scene_preview', 'from', 'eye_height'));
    assert.ok(arg('use_texture', 'for'));
    assert.ok(arg('search_textures', 'use'));
    for (const w of ['heights_m', 'keep_total_height', 'spacing_m', 'bays', 'door.bay', 'eye_height', '`for`', '`use`', '`where`']) assert.ok(full.includes(w), `the guide does not cite ${w}`);
  });
});

describe('correction_guide, its parts and its size', () => {
  test('every part can be read alone, with its title, and an unknown one is refused with the list', async () => {
    for (const id of GUIDE_TOPICS) {
      const text = guideText(id, names);
      assert.match(text, new RegExp(`^## .+ \\(${id}\\)\\n`));
      assert.ok(full.includes(text), `${id} is part of the whole guide`);
      assert.ok(text.length > 200, `${id} says something`);
    }
    await assert.rejects(async () => guideText('nope', names), /No such part.*principles/);
  });

  test('the parts, in order: the corrections first, the review last', () => {
    assert.deepEqual(GUIDE_TOPICS, ['principles', 'order', 'looking', 'counting', 'finishes', 'objects', 'leave', 'stop', 'review']);
  });

  test('the whole guide stays readable in one go: under 12,000 characters (measured about 10,000)', () => {
    assert.ok(full.length < 12000, `${full.length} characters`);
    assert.ok(full.length > 6000, 'and says enough');
  });

  test('over the protocol: the whole guide, then one part, with no argument needed', async () => {
    const guide = makeGuideTools(() => names);
    const ask = (args) => handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'correction_guide', arguments: args } }, { tools: guide, serverInfo: { name: 's', version: '1' } });
    const all = (await ask({})).result;
    assert.ok(!all.isError);
    assert.equal(all.content[0].text, full);
    const one = (await ask({ topic: 'stop' })).result;
    assert.equal(one.content[0].text, guideText('stop', names));
    const bad = (await ask({ topic: 'nope' })).result;
    assert.equal(bad.isError, true);
  });

  test('the order the guide teaches is the order its parts give: levels before windows before finishes before ground', () => {
    const order = guideText('order', names);
    const at = (s) => order.indexOf(s);
    assert.ok(at('Levels (set_building') < at('Windows and doors (set_openings') && at('Windows and doors') < at('Facade finish') && at('Facade finish') < at('Ground:') && at('Ground:') < at('Trees'));
  });
});

describe('the server\'s instructions', () => {
  test('stay short, and point to the guide', () => {
    assert.ok(INSTRUCTIONS.length < 1300, `${INSTRUCTIONS.length} characters`);
    assert.match(INSTRUCTIONS, /correction_guide/);
    assert.ok(INSTRUCTIONS.length < full.length / 5, 'the long text lives in the tool, not in every connection');
  });
});
