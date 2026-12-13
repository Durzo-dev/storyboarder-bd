# The correction guide

*[Version française](../fr/correction-guide.md)*

## Role

An imported place is a good first draft made from map data, and the tools of the AI connection
([mcp.md](mcp.md)) can bring it closer to the real place: levels, windows, finishes, roofs, ground, trees,
furniture. Doing it well is a matter of method more than of tools: in what order, how to count what a photo
shows, what to leave alone, when to look, when to stop. `correction_guide` is the tool that gives an AI that
method as text, to read once before it corrects a Scene. The server's own instructions
(`INSTRUCTIONS`, `src/mcp-tools.js`) only say, in one sentence, to read it: they are sent at every connection
and stay short.

## Files

| File | Role |
|---|---|
| `src/mcp-guide.js` | PURE. The text, in parts (`SECTIONS`), `guideText(topic, available)` and the tool (`makeGuideTools`). Aggregated by `makeTools` right after `list_scenes`. |
| `tests/mcp-guide.test.mjs` | The text against the real tools: every name, every argument, every tool cited, the size, the instructions. |
| `tests/app/ai-correction-session.test.mjs` | A whole session replayed through the tools in the real application: the journal, one undo, a refusal then « Validate ». |

## The tool

`correction_guide({ topic? })`. Without `topic` it answers the whole guide (about 10,000 characters, a few
thousand tokens of the AI's context); with a `topic` (`principles`,
`order`, `looking`, `counting`, `finishes`, `objects`, `leave`, `stop`, `review`) one part, to read it again
later in a long session. The answer is text; its structured content says the topic, the list of topics and
the size. It writes nothing and journals nothing.

The guide is written for the tools the application has: `guideText` is given their names (read at each call)
and cites the tools that create (`add_building`, `add_path`, `add_zone`, `add_object`) and the models search
only when they are there. A tool added later is known to it with no change to the text of the other parts.

## What it says, and why

1. **How a session goes** (`principles`). Every call to a tool that writes is applied at once (the AI sees its
   result) and is ONE change in the review the user makes afterwards: so one coherent thing per call, building
   by building, with a short list of what was done at the end.
2. **The order** (`order`): levels, windows and doors, facade finish and roof, ground, trees, furniture.
   Changing the number of levels removes or copies the walls with their windows, so windows laid before are
   lost; a facade's id and a bay's number are those of the walls as they stand, so a building is read again
   after its levels changed.
3. **When and how to look** (`looking`). `place_photos` for the real photos (the best one of a facade, or those
   around a point), `scene_preview` with `from` for the Scene seen from the same place with the same field,
   `view` for a whole square or a roof from above. The photo's date matters, and a photo that does not show a
   thing does not prove it absent. Without photos the AI works from `read_building` and corrects less.
4. **How to count** (`counting`). Levels on the photo, the total height kept (the import divides a height by a
   house's storey: a palace, a town hall or a market hall has taller levels, a small pavilion has one).
   Bays on ONE wall seen head-on, then the same spacing on the other walls of the building; a wall the photo
   does not show keeps what the import laid; a wall that looks at a party wall stays blind, one that looks at
   a street or a square and shows windows on the photo is opened. At most three window sizes a facade
   (ground, upper, attic). A door takes a bay. Shutters, balconies and surrounds only when visible.
5. **Materials and colours** (`finishes`). The material from the photo, the tint read on a lit wall; keep the
   texture the import chose and tint it, change it only when the pattern is wrong; a multicolour texture
   (brick) turns orange or violet when tinted; the stores' `use` and `for` (a texture serves only the places
   its usages say); the caps and what « Validate » deletes; a square and the streets across it are one surface
   (`set_ground` with `where`); railings and low walls are Paths with a `height_m`.
6. **Trees and objects** (`objects`). A tree is judged by its height against the storeys, its height is
   corrected before its species (the foot stays); an object is removed only when it is wrong and a recent
   photo shows the place empty; a group is corrected by a filter in one call; what the import missed is added
   with the tools that create.
7. **What not to touch** (`leave`). What no photo shows, party walls and courtyards, the inside of buildings,
   Panels and cameras, credits; what the tools cannot make (arches, round windows, dormers, mansard roofs,
   cornices, arcades, relief) is said at the end rather than imitated with what the tools can do; what is
   already right.
8. **When to stop** (`stop`). A building is done when its levels, bays, door, finish and roof match; about
   five to eight calls a building at most; a correction that fails twice is reported, not repeated; a few
   buildings well done (the ones the shots frame) rather than all a little.
9. **What the user will review** (`review`). One line a call, the Scene before and after, refusals that
   cascade over the same building or object, nothing undone before « Validate », downloads nobody keeps
   deleted, no call allowed while an editor holds the Scene; and the closing summary: what was corrected,
   what was left, what the tools cannot do, the photos relied on with their dates and credit.

## Extending

A guideline is a line in a part of `SECTIONS` (`text(available)`). A new tool must be cited in the guide:
the test fails until it is. A tool that may be absent is cited through `available`, like the creating ones.

## Testing

`tests/mcp-guide.test.mjs` builds the real tool list and checks:

- every word of the guide in snake_case is a tool, an argument of some tool's schema, or a value listed in
  the test (`VALUES`): a renamed argument or a mistyped tool name fails;
- every tool of the application but the guide itself is cited at least once;
- the guide written for the tools without the creating ones never names them, and with them names each one;
- the arguments the corrections stand on exist where the guide puts them;
- each part can be read alone and is part of the whole; the order of `order`; the size (under 12,000
  characters); the server's instructions (under 1,300 characters) point to the guide.

`NOT_YET_REQUIRED` in that test lists the creating tools so that it passes whether or not they exist; it is
empty once they all do.

`tests/app/ai-correction-session.test.mjs` replays a session on a recorded place (the stores simulated):
the guide, the Scene, a building, three corrections of it, the ground, a tree, a bench, then the journal (one
change a call, labels in both languages), one Ctrl+Z, a refusal and « Validate » giving the building back
byte for byte.

## Pitfalls

- A name written in the guide that the tools do not have sends the AI to a call that fails: the test is the
  guard, not review.
- The guide is read as one text: a part that grows past what an AI will keep in mind should be cut, not
  lengthened (the whole is measured by the test).
- It states guidelines, not limits: the limits of each tool (bounds, caps, refusals) are in the tool's own
  description and in its answers, which the AI reads at the moment it needs them.
