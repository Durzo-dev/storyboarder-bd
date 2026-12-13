# The AI connection (MCP)

*[Version française](../fr/mcp.md)*

Storyboarder does not ship an AI. The user connects their own (Claude Desktop, Gemini CLI…) through the
Model Context Protocol: the open application is an MCP server, and the AI calls its tools to read the
Scenes and their buildings, import a real place, see a Scene as an image (from above, or from a point in the
street), look at the street photos of the place, and correct a Scene (buildings, ground, objects, textures and
models of the stores). The user reviews every change afterwards. [The correction guide](correction-guide.md)
is the text the AI reads before it corrects.

## What lives where

| File | Role |
|---|---|
| `electron/mcp-server.js` | The transport: a local HTTP endpoint, `http://127.0.0.1:PORT/mcp`, and `mcp.json` (port, token, last tool list) in the user's data folder. Hands each message to the window and sends back its answer. |
| `electron/mcp-bridge.js` | The stdio bridge for clients that start their servers as programs (Claude Desktop). Node built-ins only. |
| `electron/mcp-bundle.js` | The Claude Desktop extension: a `.mcpb` (zip and `manifest.json`) made for this computer, holding the bridge. |
| `src/mcp-protocol.js` | PURE. JSON-RPC 2.0: `initialize`, `ping`, `tools/list`, `tools/call`. Stateless. |
| `src/mcp-schema.js` | PURE. Checks the arguments against the tool's input schema (a JSON Schema subset), mistakes in words. |
| `src/mcp-tools.js` | The tools: what the AI reads (name, description, schema) and what they do, through injected gestures. |
| `src/mcp-read-tools.js` | The reading tools (`read_building`), aggregated by `makeTools` right after `read_scene`. |
| `src/mcp-photo-tools.js` | The photo tool (`place_photos`), aggregated by `makeTools` right after the reading tools: the checks, the zone's photos (kept ten minutes), the pictures one after the other, the answer. |
| `src/street-photos.js` | PURE. Which street photos, in which order, how many, and the view each is cut to: the photos in the Scene's frame, the credit, the facades of a reading, the next photo for a facade (`bestView`) or around a point, the camera on a facade. |
| `src/street-photo-view.js` | PURE. A photo redrawn as a camera asks (360° or flat, its tilt undone) on plain RGBA arrays; a view brought inside a flat photo. |
| `src/street-photo-image.js` | The window's side of a picture: the photo's bytes, decoded on a canvas, redrawn, encoded as a JPEG. |
| `src/mcp-building-tools.js` | The tools that correct a building (`set_building`, `set_openings`): the journal's labels in both languages, the answers, `deps.change`. |
| `src/building-corrections.js` | PURE. The corrections of a building (levels, windows, a door, blind facades, facade finish, roof) built on the editor's own functions, each returning an account; nothing written when anything is invalid. |
| `src/building-reading.js` | PURE. A building read for the AI: its facades, what each looks at, its openings level by level, the text; the building a point stands in. |
| `src/scene-reading.js` | PURE. A Scene's Zones, Paths and objects as compact entries (id, kind, name, where, material, tint, height). |
| `src/mcp-link.js` | The window's side: receives the messages, binds the tools to the application, the AI tab of Settings. |
| `src/mcp-status.js` | PURE. What the AI tab says: the connection, and each client's state. |
| `src/ai-changes.js` | PURE. The journal of the AI's changes to a Scene (marks, cascade, what « Validate » does, kept true to undo) and the wrapper every writing tool goes through (`makeAiChangeRunner`). |
| `src/ai-store-rules.js` | PURE. What an AI may take from the stores and what becomes of it: the caps per Scene, whether a texture serves a place, the Sketchfab models offered, the credit line, and which downloads « Validate » may delete. |
| `src/mcp-store-tools.js` | The tools that fetch from the stores (`search_textures`, `use_texture`, `search_models`, `use_model`), through the stores' gestures in `deps.stores`. |
| `src/mcp-stores-link.js` | The window's side of them: the application's own searches and downloads, and what « Validate » deletes (`aiDownloads`). |
| `src/mcp-create-tools.js` | The tools that create (`add_building`, `add_path`, `add_zone`): a dry run on a copy, the journal's labels in both languages, `deps.change` framed on what is created, the answers. |
| `src/scene-creations.js` | PURE. A building, a Path and a Zone made as the import makes them, and the refusals (outside the zone, on another building, an outline crossing itself, too small). |
| `src/mcp-guide.js` | PURE. The correction guide (`correction_guide`): its text in parts, written for the tools the application has, and the tool; aggregated by `makeTools` right after `list_scenes`. See [correction-guide.md](correction-guide.md). |
| `electron/mcp-clients.js` | Gemini CLI's settings file: Storyboarder's entry added, the rest kept. |
| `tests/mcp.test.mjs` | Schema, protocol, the tools on a real Scene, the framing of a change's images, the wrapper of the writing tools (a stand-in application), the endpoint, the bridge. |
| `tests/building-reading.test.mjs` | The reading of a building (facades, compass, what they look at, bays, openings), of a Scene's lists, and the camera of a view from a standing point, on buildings made with the editor's own functions. |
| `tests/mcp-reading.test.mjs` | The reading tools and `scene_preview`'s `from` on a real Scene. |
| `tests/building-corrections.test.mjs` | The corrections of a building, on buildings made with the editor's own functions and read back with the reading. |
| `tests/street-photos.test.mjs` | The photo decisions and the redrawing, on synthetic photos whose pictures say where each pixel comes from. |
| `tests/mcp-photo-tools.test.mjs` | `place_photos` on a real Scene, through stand-ins for the zone's photos and a photo's picture. |
| `tests/mcp-building-tools.test.mjs` | `set_building` and `set_openings` on a real Scene, through a stand-in `deps.change`. |
| `tests/ai-changes.test.mjs` | The journal: the cascade both ways, what is restored and deleted, undo. |
| `tests/ai-store-rules.test.mjs` | The stores' decisions: caps, usages, offered models, credit line, what is cited. |
| `tests/mcp-store-tools.test.mjs` | The stores' tools on a real Scene with a stand-in for the stores, and what « Validate » deletes through the real journal. |
| `tests/scene-creations.test.mjs` | The creations on a real Scene: outlines, the rectangle's turn, overlaps and party walls, a building read back and corrected, Paths and Zones as the import makes them, every refusal writing nothing. |
| `tests/mcp-create-tools.test.mjs` | The tools that create: labels, group, the images' framing, refusals; one undo step a call and a creation refused then validated, through the real journal. |
| `tests/app/ai-stores.test.mjs` | The stores' tools in the real application with simulated stores, and the deletion on its own libraries. |
| `tests/mcp-guide.test.mjs` | The guide against the real tools: every name and argument it cites, every tool cited, its size, the server's instructions. |
| `tests/app/ai-correction-session.test.mjs` | A whole correction session through the tools on a replayed place: one change a call, labels in both languages, one undo, a refusal then « Validate ». |

## Turning it on

Settings > « AI » tab (`mcp-link.js`): one card per client, two per row; the whole card installs. There is
no switch: installing a client connects Storyboarder (`mcpEnabled` in `settings.json`, off by default);
« Disconnect », left of « Close » and shown on this tab only, turns it off; a click on a card connects again.
A client not on this computer (`installed: false`): its card opens its official download page
(`mcp:openDownload`, the addresses are in `main.js`).

- **LM Studio** (`mcp:installLmStudio`) opens its « Add to LM Studio » link
  (`lmstudio://add_mcp?name=storyboarder&config=<base64>`, `lmStudioLink`), entry `url` and `headers`
  (Cursor's notation): LM Studio shows the server and asks to install it. Installed when
  `~/.lmstudio/mcp.json` holds Storyboarder; on this computer when `~/.lmstudio` exists.

- **Claude Desktop** (`mcp:installClaude`) writes `Storyboarder.mcpb` in the user's data folder and opens
  it: Claude Desktop shows its installation window, one click on « Install ». The manifest starts the
  bridge with Claude Desktop's own Node (`server.type: node`), with the path of this computer's
  `mcp.json` as argument; the tools are listed from `mcp.json`. Without Claude Desktop (no program opens
  `.mcpb`), the file is shown in its folder, to drag into Claude Desktop's window.
- **Google Antigravity** (`mcp:installAntigravity`) and **Gemini CLI** (`mcp:installGemini`),
  `electron/mcp-clients.js`: Storyboarder's entry is written under `mcpServers` in the client's file,
  every other setting kept, the previous file copied next to it (`.storyboarder-backup`). Antigravity (its
  app, CLI and IDE share it): `~/.gemini/config/mcp_config.json`, entry `serverUrl` (it does not read
  `httpUrl`), `headers`, `timeoutSeconds: 600` (its default, 3 minutes, is shorter than a large import).
  Gemini CLI (now for API keys and company accounts; personal accounts moved to Antigravity):
  `~/.gemini/settings.json`, entry `httpUrl`, `headers`, `timeout: 600000`. A file that is not plain JSON
  (comments) is not rewritten: the configuration is copied to the clipboard, to paste.

The cards show the clients' official logos (`assets/logos/`, their sources and rights in its
`LISEZMOI.md`), never recoloured; a client without one keeps a generic illustration (`.ia-illustration`).

No configuration file for the user to edit. `clientConfig('claude')` still gives the hand-written form
(`claude_desktop_config.json`: Storyboarder's executable with `ELECTRON_RUN_AS_NODE=1` running the
bridge), for a client that has no extensions.

### An action that needs an AI

Every action of Storyboarder that needs an AI first calls `demanderIA(reason)` (`mcp-link.js`). An AI ready
(`iaPrete`, `mcp-status.js`: connected, and a client connected or set up; an offered or outdated Claude
Desktop extension does not count): it goes on at once. Otherwise Settings opens on the AI tab, over whatever
was open (the modal stack keeps it), with the reason in a banner (`#mcpRaison`); `demanderIA` looks every
1.5 s, and once an AI is ready closes Settings, puts back the tab it had and resolves to true: the caller
goes on where it was. Settings closed without an AI: false.

### The state under each card

`src/mcp-status.js` (PURE) words it from `mcp:status`, read again every 3 s while the tab is shown:

- the endpoint records each client it hears in `mcp.json` (`clients`: `claude`, `gemini`, `other`, with
  its name and `lastSeen`): the bridge sends its client's name (`clientInfo.name` of its `initialize`) in
  `X-Mcp-Client`, and pings every 30 s while its client runs; a client over HTTP gives its name at
  `initialize` (`clientKind`: « claude », then « antigravity », then « gemini », else `other`);
- **connected**: heard within 75 s; **installed**: heard before, or the client's file holds Storyboarder;
  **outdated**: Claude Desktop heard through a bridge older than `BRIDGE_VERSION` (`X-Mcp-Bridge`, none for
  the first one): its card installs the extension again; **offered**: Claude Desktop's installation window was opened (`mcpClaudeOffered`) but Claude Desktop was
  never heard; **missing**: the client is not on this computer (no `~/.gemini/settings.json` for Gemini
  CLI; no `~/.gemini/antigravity*` folder nor `mcp_config.json` for Antigravity); **none** otherwise.

ChatGPT only reaches remote servers over HTTPS: not supported.

## Flow

1. The client sends a JSON-RPC message (POST to the endpoint, or a line on the bridge's stdin).
2. `mcp-server.js` checks it (below) and sends it to the window on `mcp:request` with a number.
3. `mcp-link.js` answers through `handleMessage` and returns the answer on `mcp:response`.
4. The endpoint sends it back (200 with JSON, 202 for a notification).

At start-up the window gives the tool list (`mcp:tools`), kept in `mcp.json`: with Storyboarder closed the
bridge answers `initialize`, `ping` and `tools/list` itself, so the client connects; a tool call then says
to open Storyboarder. The protocol keeps no session, so a client initialized by the bridge alone works once
the application opens.

## Security

- Bound to `127.0.0.1` only.
- The `Host` header must be `127.0.0.1:PORT` or `localhost:PORT` (no DNS rebinding), and any `Origin` is
  refused (a browser always sends one).
- A secret token (48 hex characters), made once and kept in `mcp.json`, required as `Authorization:
  Bearer`. The bridge reads it from the file; Gemini's configuration carries it.
- Messages of 1 MB at most; an answer waits 10 minutes at most (a large import).

## The tools

| Tool | Does |
|---|---|
| `list_scenes` | The Project's Scenes: id, name, counts, the real place. |
| `correction_guide` | The guidelines for correcting an imported Scene: the order, how to count, what not to touch, when to look and to stop, what the user reviews. No argument, or a `topic` for one part. READ ONCE BEFORE correcting. See « The correction guide ». |
| `read_scene` | A Scene's place, ground, relief, credits, paths and zones by kind, and each building, zone, path and object as an entry with its id (`building_list`, `zone_list`, `path_list`, `object_list`; see « Reading a building » below). Each list is cut at `max_items` entries (400); `near` (`x`, `z`, `radius_m`) keeps what lies within the radius; `omitted` says what was left out. |
| `read_building` | One building facade by facade: levels, finish, roof, and for each facade its id, length, compass direction, what it looks at and its openings level by level. |
| `place_photos` | For a Scene made from a real place: the street photos around a point (`near`) or of a building's facade (`building_id`, `facade_id`), as pictures with where each was taken from, its date and its Panoramax credit. Four pictures at most. See « Street photos ». |
| `set_building` | A building's levels (heights, the total kept on request), facade finish (material, tint) and roof (shape, slope, overhang, edge, covering, tint). See « Correcting a building ». |
| `set_openings` | Windows (by bays or spacing, size, sill, shutters, surround, balcony), a door (at a bay), or blind facades, on given facades and levels. See « Correcting a building ». |
| `set_ground` | The material, tint and height of Zones and Paths, chosen by ids or by a name/kind filter (a square and its roads in one call). See « Correcting the ground and the objects ». |
| `edit_objects` | Move, resize (the foot stays), turn, change the species or the model of, or remove objects (trees, street furniture, models), by ids or a filter. See « Correcting the ground and the objects ». |
| `add_object` | Adds a built-in object, a tree of a species, a model or copies of an object at given positions inside the Scene's zone. See « Correcting the ground and the objects ». |
| `add_building` | Adds a building on a rectangle or an outline, with its levels, roof, finish and openings, made as the import makes one; refused outside the zone, on another building, or on an outline that crosses itself. See « Creating ». |
| `add_path` | Adds a Path (road, path, pavement, wall, fence, hedge, barrier, river, rails, steps) along points, with its width or height, material and colour. See « Creating ». |
| `add_zone` | Adds a Zone (a ground) inside an outline, with its material and tint. See « Creating ». |
| `search_textures` | Searches Poly Haven and ambientCG for a texture that serves a place (`use`); those the user already has come first. See « The stores ». |
| `use_texture` | Downloads a texture (1k, at most 6 per Scene), credits it to the Scene and returns its `tex:…` id and usages; refuses one that does not serve the place. See « The stores ». |
| `search_models` | Searches the bundled models, the user's models and, with their Sketchfab account connected, Sketchfab's free, light, still models. See « The stores ». |
| `use_model` | Downloads a model `search_models` offered (at most 14 per Scene), credits it to the Scene and returns its file. See « The stores ». |
| `create_scene_from_place` | Imports a place (name or `lat`/`lon`, `size_m`, `detail`) through the « New scene » window, which the user sees and may cancel (`importerPourIA`). After 40 s it answers that the import goes on (`pending`: a client would time out), the Scene to be found with `list_scenes`. It does not wait for the review of the import (the monuments: the window stays open on it for the user); a new import is refused while that review waits. |
| `scene_preview` | Opens the Scene, waits until it is built (an import under way, `importEnCours`; not the « New scene » window, which may stay open on a review), returns a JPEG of its view, read from the board's canvas (`boardImage`: drawn even when the window is covered or minimised, the page never throttled, `backgroundThrottling: false`; each frame waited at most 120 ms; `mcp:capture`, a screenshot, only if the canvas cannot be read), at most 1280 px wide. With a `view` (`look_at_x`, `look_at_z`, `look_at_height`, `distance`, `facing` in compass degrees, `pitch` in degrees down, `field`), the Panel's camera is set to it for this image (`cameraOfView`: the orbit point, `camDist`, `camRotX` the pitch, `camRotY` = −facing) and put back after. With `from` (`x`, `z`, `facing`, `eye_height`, `pitch`, `field`), the framing of a photo taken in the street (see « A view from a standing point »). |

A Scene imported from a place keeps where it comes from on its Panel, `panel.lieu` = `{ lat, lon, size_m,
detail, country }`.

Every tool's arguments are checked before `run`; a mistake, an unknown id or a failed import comes back
as the tool's result with `isError: true` and a sentence the AI can act on, never as a crash.

### Reading a building

`read_building(scene_id, building_id)` answers in text and in structured content (`building-reading.js`, `readBuilding`). The structured content:

- `id`, `name`, `position` (`x`, `z`, `rotation_deg`), `size` (`width_m`, `depth_m`, `height_m`);
- `levels`: `[{ index, name, elevation_m, height_m }]`, ground first (0), the next ones 1, 2…, a basement −1;
- `facade_finish`: `{ material, texture, colour }` or null; `roof`: the top level's `{ level, shape, slope_deg, overhang_m, edge, ridge_turn, covering, covering_texture, colour }` (the application's own ids: `shape` is `plat`, `un-pan`, `deux-pans`, `quatre-pans`) and `lower_roofs` for a lower level's own sloped roof;
- `partitions`: how many ground walls are not facades; `notes`: what could not be placed;
- `facades`: one per outer wall of the ground level, each:
  `{ id, wall_id, length_m, faces, faces_degrees, centre, ends: { left, right }, minor?, looks_at, finish?, openings, bays, levels? }`.

**What a facade is.** An OUTER wall of the ground level: one with no room on one side, the application's own rule
(`outsideOf`, `opening-trim.js`, which the 3D drawing and the balconies use too). A wall between two rooms is a
partition and is not listed. A courtyard (a `vide` room) is outside: its walls are facades. A ground level with no closed room has no
facade (nothing says which side is out) and `notes` says so. A wall under 1.5 m has no room for a door: `minor: true`.

**The id.** `f<k>`, `k` the rank of the wall among the outer walls of the ground level, in the order of the building's walls (`wall_id` is
that wall's own id). It is the handle the editing tools take for a facade: stable while the ground floor's walls are not changed. An opening of
an upper level belongs to the facade whose line it stands on and whose outward side it shares, so a level cut differently from the ground floor
still reads right; an opening on no facade (a level set back, a basement) is counted in `notes`.

**Where.** `faces` is the eight-point compass word of the OUTWARD normal and `faces_degrees` its bearing (0 north, 90 east; x east, z south;
the building's turn `rotY` is applied, its walls' box centred on its position as the drawing does). `centre` and `ends` are in the Scene's metres;
`left` and `right` are the facade's ends as a person standing outside, facing it, sees them. Every `from_left_m` is the distance from `left`.

**What it looks at** (`lookAtFacade`), `looks_at.kind`:
`courtyard` (the facade stands inside the building's own outline); `party_wall` (other buildings' footprints stand within 0.6 m of
it, `PARTY_REACH`, along 60 % of its length or more: `against` lists them with their height, so that the part of the wall above them can be told);
otherwise rays leave the wall straight out from five points, every 0.5 m up to 60 m, and the NEAREST named Path or Zone met is the answer
(`zone` or `path`, with `name`, `id`, `ground` or `path_kind`, `distance_m` from the wall's face; a Path is drawn over a Zone, so it wins where both cover a point),
the other named ones met in `also`, and what lies right in front of the wall, named or not, in `adjacent`; none named but a building closing the view: `building`
(`id`, `distance_m`); else `open_ground`. A name is a name of its own: the default one the application gives a new Path or Zone (`nomDuTrace`) does not count.

**Openings.** `openings` counts them, `bays` the columns (openings of every level within 0.6 m of the one before are one bay; numbered from 1 on the left). `levels`
lists the levels that have some, ground first: `{ level, windows, bays, window, doors, exceptions?, exceptions_more? }`. `window` is the typical window (the
most common look) `{ width_m, height_m, sill_m, leaves?, shutters?, shutter_colour?, surround?, balcony?, railing?, count }`; `doors` and
`exceptions` (the windows that differ from it, bays and passages) are `{ id, type, bay, from_left_m, …the look }`, `exceptions` capped at 8 a level. A level
not listed has no opening on that facade. Trim and balcony are read with the application's own readers (`trimOf`, `balconyOf`).

`read_scene` gives the other things (`scene-reading.js`): a Zone `{ id, name, ground, tint, area_m2, bounds }` (`area_m2`: the painted cells), a Path (road, pavement, wall, fence,
hedge…) `{ id, kind, name, texture, colour, width_m, height_m?, from, to, length_m, bounds }`, an object `{ id, type, name, x, z, height_m, rotation_deg?, species?, model?, colour?, group? }`.
Dijon (139 objects) is 26 KB; the Palais des Ducs (about 970 openings, 160 facades) is 96 KB.

### A view from a standing point

`scene_preview` with `from: { x, z, facing, eye_height?, pitch?, field? }` (`cameraOfFrom`, `mcp-tools.js`) is the framing of a street photo: the eye at `x`,
`z`, `eye_height` metres (1.6 by default) above the ground of the Scene at that spot (the world's ground plus the relief there), looking toward `facing` (compass degrees),
`pitch` degrees down (0 level; negative looks up; −80 to 80). The Panel's camera orbits a point: the camera is at orbit + backward · `camDist`, so the orbit point
is put 10 m ahead of the eye on the line of sight, `camDist` is 10, `camRotX` the pitch, `camRotY` = −facing, and the camera is exactly at the eye (a test rebuilds it
with `framePanelCamera3D` from the fields). A point inside a building (its ground footprint, and the thickness of its walls) is refused with a way out (`buildingAt`),
unless the eye is above the building. `view` and `from` are exclusive.

THE FIELD OF VIEW. The Scene's own camera has a narrow one, which `framePanelCamera3D` derives from the Scene's height: 2·atan(h / 40 / 2 / 30), 17° vertical by 23°
horizontal for a default Scene (480 × 360), a telephoto lens (`cameraFieldOf`); `view` keeps it unless it gives its own `field` (horizontal degrees, 15 to 110). A `from` view takes a photo's field instead: `field`, horizontal
degrees (15 to 110; 65 by default, a phone's photo), turned into the camera's vertical field through the Scene's aspect and carried as `_previewFovY`, which
`framePanelCamera3D` uses in place of its own when it is set. `sceneImage` (`mcp-link.js`) sets it on the Panel for the image and takes it away after: it is never a
Panel's own field, and is not saved.

A `view`'s `look_at_height` and a `from`'s `eye_height` are both above the GROUND at their point (`groundYAt`: the world's ground plus the relief there).

### Street photos

`place_photos(scene_id, { building_id?, facade_id?, near?, max_photos? })` (`src/mcp-photo-tools.js`) shows the AI the photos taken in the streets of a Scene made from a real place, to compare the Scene with. They are Panoramax's, the same the import reads to colour the facades.

**Where they come from.** The Scene's `panel.lieu` gives its centre and size; the photos of the whole zone are asked with the box the import asks its sources for (`zoneBbox`, `geo-local.js`) through `deps.streetPhotos` (the main process's `streetPhotos`: place, bearing of the centre, field, tilt, picture address, licence, instance, date; the main process only fetches pictures from the hosts that list named). The list is kept ten minutes for the next call. A Scene with no `lieu`, a zone with no photo, a point or a facade nobody photographed: a sentence (no `isError`) that says so and what to call next (`reason`: `not_a_real_place`, `no_photo_in_zone`, `no_photo_near`, `facade_not_photographed`, `no_facade`, `pictures_unavailable`). Panoramax unreachable, a wrong id, both or neither of `building_id` and `near`, a `facade_id` without its building: a `ToolError`.

**Which photos.**

- `near: { x, z, radius_m?, facing? }` (metres from the Scene's centre, x east, z south; radius 40 by default, 150 at most): the nearest photo first (the more recent when two are as near), then the next ones, never within 12 m of a photo already given (a car's photos follow each other every few metres). Each looks at the point; a 360° photo under 6 m from it keeps its own direction, and `facing` (compass degrees) overrides the direction of a 360° photo. 3 pictures by default.
- `building_id` (and `facade_id`, as `read_building` gives it): `bestView` (`facade-colour.js`) over the building's facades, with the outlines of the neighbours within 60 m as what may stand in between: the photo 4 to 35 m from the wall, in front of it (within 75° of square), with the wall in its field, nearest and squarest first, with no building across the sight line. Without `facade_id`, the facades a street can see: 3 m or more, neither a party wall nor a courtyard's (`read_building`'s `looks_at`). The next picture is the next best photo at least 12 m from the first. 1 picture by default.
- `max_photos`: 1 to 4, the answer's cap. A photo whose picture does not download (`deps.photoView` gives null) is passed over for the next one, 12 tries at most; fewer pictures than asked is said with why.

**The picture.** `deps.photoView(photo, camera)` (`street-photo-image.js`) fetches the photo (`realPlaceStreetPhoto`), decodes it on a canvas and redraws it (`renderView`, `street-photo-view.js`) as a flat picture of 768 × 512 for a camera `{ yaw, pitch, field }` standing where the photo was taken: yaw is compass degrees, pitch degrees UP, field horizontal degrees (30 to 110). A 360° photo (equirectangular, its centre at its `yaw`) is redrawn whatever the direction; its tilt (`pers:pitch`, `pers:roll`: the camera's centre above the horizon, rolled clockwise) is undone, so that verticals are vertical. A flat photo (a pinhole, level, along its `yaw`) is redrawn inside its own field: the view is turned toward the photo's direction, levelled and narrowed until every pixel is the photo's (`fitToPhoto`), and the camera really used comes back with the picture. A JPEG at quality 0.8: 60 to 80 KB, so four pictures with their words are about 0.3 MB.

On a facade (`cameraOnFacade`) the camera is centred on what is seen of the wall, from its foot to one metre above its eaves, with a margin; the field is what that needs, 30° at least and 110° (a flat photo: its own field) at most. A wall wider than that is cut to its middle (`whole_facade: false`). A point (`cameraToward`): 80° wide, level.

**What comes back.** For each picture an image and a text, then one closing text; the structured content is `{ photos: [...] }`, each `{ photo_id, kind ('360' or 'flat'), taken_at: { x, z }, distance_m, date (the day, null when unknown), licence, instance, credit, compare_with: { scene_preview: { from } }, building_id?, facade_id?, seen_from_degrees_off_square?, whole_facade? }`. `credit` is the Scene's own line (`photoCredit`: « Street photos: Panoramax (instance, licence) »), written in the text under each picture too. `from` is exactly what `scene_preview` takes (`x`, `z`, `eye_height` 2.5 m, the camera of a street photo, `facing`, `pitch` DOWN, `field`), to see the Scene from the same place and compare. The application keeps no author for a photo (a contributor's account can be an e-mail address): the credit is the instance and the licence.

**Testing.** `tests/street-photos.test.mjs` (the decisions and the redrawing, on photos whose pixels say where they come from: the middle, a quarter turn, up and down, the seam, the pinhole's edges, the tilt and the roll both ways, black outside a flat photo), `tests/mcp-photo-tools.test.mjs` (the tool on a real Scene: the orders, the cap, the spacing, the sentences, the cache, a neighbour across the sight line).

## A change by the AI

A tool that writes applies its change at once (the AI sees its result) and the user reviews the AI's changes
afterwards, refusing any of them. Every writing tool goes through `deps.change(scene, meta, apply)`
(`makeAiChangeRunner`, `src/ai-changes.js`, bound to the application in `mcp-link.js`):

- `meta`: `label` (`{ en, fr }`, the review's line), `group` (the name it shows under; by default the name of
  the one object touched, else the Scene's), `ids` (the objects the call is about to change) and `area`
  (`{ minX, maxX, minZ, maxZ }`, metres, where it will create something) and `created` (the states of the objects the call
  will create, as a dry run made them): these only frame the images.
- `apply(objects)`: mutates the Scene's live objects array IN PLACE (push, splice, an object's fields),
  synchronously when it can, and returns the tool's result, which `change` returns. It refuses with a
  `ToolError`. It does not say what it touched: the wrapper finds it.

The order, one call after the other (concurrent calls wait their turn): refused at once if an editor holds the
Scene (terrain editor, building editor: `busy`, the sentence tells the AI what to ask the user); the Scene
opened and built; the image BEFORE; each object serialised; `snapshot()` (ONE undo step per call);
`apply`; each object compared with its copy: changed, created (no copy) or removed (no longer there), the
Scene's Panel apart (camera, credits: not journaled); nothing changed: the step is dropped
(`undoLastNoOpSnapshot`) and nothing journaled; else `renderAll()` (page and 3D set: their caches are keyed
on the objects' content), the image AFTER, the change recorded. If `apply` throws, every object is put back
(those untouched keep their identity), the step dropped, the Scene drawn again, nothing journaled, and the
`ToolError` reaches the AI as `isError`.

The images (`boardImage` with a size: 360 × 220 JPEG cut out of the middle of the board's canvas, from a view
set on the Panel for that image only, as `scene_preview` does) are framed by `framingView` (PURE,
`mcp-tools.js`) on `boundsOfObjects` of the objects in `ids` and the `area`, with a field of 50° (`FRAMING`), so that what
changed is seen from near:

- one building: from three-quarters (facing north-east, 30° down) at the distance from which the cylinder around it (the circle
  around its foot, ground to top) is whole in the image (`fitDistance`: the exact distance for a set of points);
- one building too large for that (a circle of more than 22 m around its foot): 32 m of one facade, ground to top, from that
  facade's open side, 25° off its axis and 35° down. `facadesToShow` orders the facades of its reading (`readBuilding`): those
  that look at a square, a street or open ground first, by length. The first one with no tree and no other building between
  the camera and the wall is shown, else the least hidden (`changeView`, `mcp-link.js`, gives the reading and the obstacles);
- what stands (trees, objects, fences, several buildings): tilted 40°, north up, all of it inside;
- the ground alone (Zones, roads): from straight above, north up, over its bounds.

Both images use the same view. They stay in memory, in
the journal, and are never sent to the AI. Without `ids` nor `area`, the Scene's own camera.

### The journal

One per Scene (`createAiChanges`), for the session only: a Project opened (the undo stack replaced) empties
them. A change: `id`, `label`, `group`, `objects` (`{ [id]: { before, after } }`, deep copies; `null` before:
created, `null` after: removed), `downloads` (`{ kind: 'texture' | 'model', id }` it put to use: used after,
not before), `images`, `depth`, `refused`. Invalid data is refused before anything is written.

- **Marks.** Refusing is a mark: nothing moves in the Scene. Refusing a change refuses every LATER change
  sharing an object with it, transitively (they were made on top of it); keeping it again keeps every EARLIER
  change sharing an object with it, transitively. So a kept change never stands on a refused one.
  `markAll`: all refused, or all kept.
- **« Validate ».** For each object a refused change touched, the state BEFORE its EARLIEST refused change is
  put back (`null`: removed; an object a refused change removed comes back, at the end of the list). An
  object edited by hand since is restored all the same: that is what refusing means. The restoring is ONE undo
  step: Ctrl+Z gives the Scene back as it was before « Validate », and the review with its marks. Then the
  downloads (every texture or model noted for the Scene, `noteDownload` or a change's) that no object will use
  once restored (`uses(state, download)`), and that `keep(download, objectIds)` lets go (used in the Project outside the journal's objects; one the user owned before is never noted), are removed (`remove`). These three come from
  `AI_DOWNLOADS` in `mcp-link.js` (`aiDownloads`, `mcp-stores-link.js`: see « The stores »). The review's count
  (`counts`: kept, refused, downloads to delete) uses the same plan, so it says what « Validate » will do.
- **True to undo.** Ctrl+Z after an AI call undoes the whole call. Each change remembers the undo stack's depth
  after its step, counted from the session's start (`undoDepth` in `events.js`: a step shifted out by
  `MAX_UNDO` still counts, so a depth is never reused). `undo()` then calls `reconcileAiChanges()`: every
  change deeper than the stack now is leaves the journal; a validation that pushed a step and is undone
  brings its changes back. The journal never lists a change that is no longer in the Scene.

For the review (`aiReview`, `mcp-link.js`, on the Scene being edited unless an id is given): `changes()` in
call order, `counts()`, `mark(changeId, refused)` and `markAll(refused)` (they return the ids whose mark
changed: more than one means the cascade went on), `validate()`, `onChange(fn)` (a change recorded, a mark,
a validation, an undo).

### The review, on screen

`src/ai-review-ui.js` shows it, its decisions in `src/ai-review.js` (PURE, `tests/ai-review.test.mjs`); wired
once by `wireAiReview()` (`events.js`) and refreshed by `refreshAiReview()` on every `onChange`, whenever the
Scene list is drawn again (a Scene opened or left) and on a language change.

- **The banner** (`#aiReviewBanner`, in `main`): over the top of the Scene being edited when its journal holds
  at least one change (`bannerShown`), « Your AI changed this Scene: N changes to review » and « Review ». It
  floats (the layout does not move) and a click on it does not deselect.
- **The window** (`#aiReviewModal`): the rows grouped under their `group` in call order (`reviewGroups`), each
  label in the interface's language with « Refuse » / « Keep » (struck through when refused). The rows are
  keyed by the change's id: a refresh adds, removes and reorders them, so a change the AI makes while the
  window is open appears, and Ctrl+Z removes its row (the last one gone closes the window). The images before
  and after are the hovered or keyboard-focused row's, the first row's on opening; a change without an image
  shows a placeholder. After a mark, the sentence under the images says whether the cascade went on
  (`markNote`: « the same building » for one building, else « the same object(s) »).
- **The footer**: the counts (`countsText`: kept, refused, the downloads to delete when there are some,
  « nothing is undone before « Validate » » when something is refused), « Refuse all », which becomes
  « Keep all » once every change is refused, and « Validate », which calls `validate()` then closes; a refusal
  (an editor holds the Scene) is said in the window. Esc, the cross or a click outside close it, the marks stay.

## Correcting a building

`set_building` and `set_openings` (`src/mcp-building-tools.js`) correct a building. Each goes through `deps.change` (above): ONE undo
step and ONE journaled change per call. The decisions are in `src/building-corrections.js` (PURE): the building editor's own functions
(`supprimerNiveau`, `dupliquerNiveau`, `modifierNiveau`, `ajouterOuverture`, `modifierOuverture`, `fixerToit`, `trimFields`, `withBalcony`), and the reading's own
`locateFacades` / `bayNumbering` (`building-reading.js`), so that the facade id and the bay number `read_building` gives are the handles a correction takes.

**The flow of a call.** The tool finds the building, runs the whole request on a COPY of its `batiment` (`correctBuilding`): a request that is invalid anywhere is
refused with a sentence (`CorrectionError`, a `ToolError` for the AI) before anything is written, costing no image and no undo step; one that changes
nothing says so and is not journaled. Otherwise the label is made from the request and the account, and `deps.change` runs `correctBuilding` on the live
building (the copy is swapped in place), then `appliquerBatiment` (the editor's own gesture: the element's 2D frame and real height follow the building).
The answer is text and structured content: the account (what was laid, refused with its reason, replaced, removed, the new levels), and a reminder to call
`read_building` and `scene_preview`.

**`set_building(scene_id, building_id, { levels?, facade?, roof? })`**, done in that order (volumes, finishes, roof: the order that loses no work):

- `levels`: `{ heights_m: [..] }` (one height per level above ground, ground floor first; the count is its length) or `{ count }`, and `keep_total_height`
  (default false with `heights_m`: the numbers are what you get; true with `count`: the levels are made equal and the walls rise as high as before). Kept
  total: the heights are scaled so that the top of the walls stays where it was, the slabs counted. Each height must lie within the editor's bounds (2 to 10 m):
  refused, with the bounds, before anything is written. Levels above ground only; basements stay. Removing a level removes its walls, openings, rooms and stairs;
  adding one duplicates the top level with its openings; THE ROOF STAYS ON THE TOP LEVEL (the former top keeps none). The account gives the openings removed or copied.
- `facade`: `{ material?, colour? }` for the whole building (`b.facade`). `material` is a word as `read_building` reports it (`pierre`), a bundled id
  (`int:facade:pierre`), a texture of « My textures » (`tex:…`), or `"none"` for the plain colour. A wall with a finish of its own on its outside face loses it (counted).
- `roof`: `{ shape?, slope_deg?, overhang_m?, edge?, ridge_turn?, covering?, colour? }` on the top level, the editor's own ids and bounds (slope 5 to 60°, overhang
  0 to 1.5 m: refused, not clamped, as `fixerToit` would silently do). What is not given stays.
- `textureFor` decides every material: the choices are those the editor offers for the place (`texturesIntegrees()` whose usages include `mur-ext` or `toit`, the
  registry of « My textures » for `tex:…`). An unknown material is refused with the list of valid ones; a texture that exists but does not serve the place (a ground
  texture on a wall gives a flat colour) is refused with the sentence that says so and its usages.

**`set_openings(scene_id, building_id, { facades, levels?, windows?, door?, blind? })`**, one thing per call:

- `facades`: ids `f0`… from `read_building`, or `["dressed"]` (the facades that carry openings today: the import leaves party walls blind), or `["all"]`. The last two leave out
  walls under 1.5 m (counted). `levels`: indexes, 0 the ground floor (a basement −1); omitted, every level above ground. On a level above the ground, a facade's wall is the one with the same
  two ends; a level cut differently has none there (the account says `no_wall`).
- `windows`: `bays` (how many per wall) or `spacing_m` (`floor((length − 0.6) / spacing)` windows, evenly spread: the real spacing is in the account), `width_m`, `height_m`, `sill_m`
  (the editor's defaults for the type), `type` `window` or `bay`, `shutters` (colour; `shutters_closed`), `surround` (colour), `balcony` (`single`/`running`, upper levels only: the
  opening then goes down to the floor, `withBalcony`), `railing`, `railing_colour`, `skip_bays` (numbers counted from the left). They REPLACE the wall's windows and bays;
  its doors stay. A window that cannot be laid is counted, not an error: `overlap` (another opening, a door), `too_wide`, `too_tall` (the sill is too high for the level); one
  too tall for the ceiling is lowered by the editor (`clamped`). A bay takes neither shutters nor surround (refused).
- `door`: on exactly ONE facade, at `bay` (its number from 1 on the facade's LEFT as seen from outside, as `read_building` numbered the facade BEFORE the call; the door takes
  the ground-level opening of that bay) or `from_left_m`; `level` (0), `width_m`, `height_m`, `glazed`, `leaves`, `surround`. What stands where it goes (windows, bays, doors) gives way.
  The building's other doors on its facades are KEPT unless `replace_other_doors`; doors in partitions are never touched. With `windows`, the windows are laid first, then the door.
- `blind: true`: every opening of the facades on the levels is removed (doors too). It does not go with `windows` or `door`.

**Left and right.** `locateFacades` measures every position from the facade's LEFT end as a person standing outside sees it (`rightward`: whether the wall runs left to right); the
writing tools convert to the wall's own direction (`runsRight`), so a bay number, `skip_bays` and `from_left_m` mean the same on every wall whichever way it was drawn.

**The label** (`buildingLabel`, `openingsLabel`): English and French, short, numbers written as the language writes them (4,3 in French): « 3 levels → 2 levels (4.3 and 5 m) », « Windows 1.3 × 3 m
every 3.4 m (level 1) », « Door 1.2 × 2.8 m », « Pale beige facade » (a colour is named, `colourName`, `colour-name.js`; a facade's id is the AI's word and is not in a label), « Dressed stone facade, slate roof ». `group` is the building's name, else « Building <id> »; `ids` is the building.

**Testing.** `tests/building-corrections.test.mjs` (the pure module, on buildings made with the editor's own functions and read back with `read_building`'s reading),
`tests/mcp-building-tools.test.mjs` (the tools on a real Scene, through a stand-in `deps.change`: labels, group, refusals journal nothing, a call that changes nothing).

## Correcting the ground and the objects

`set_ground`, `edit_objects` and `add_object` (`src/mcp-scene-tools.js`) correct what lies around the buildings. Each goes through `deps.change` (above): ONE undo
step and ONE journaled change per call. The decisions are in `src/scene-corrections.js` (PURE), which reuses the application's own: the ground kinds are
`GROUND_TYPE_DEFS` (the terrain window's list), the materials of a Path are what the store offers for its kind (`texturesIntegrees`, `USAGE_DU_TRACE`, `valeurChoisie`), a
Zone's tint is `teinteDuSol3D`'s, the species are `SPECIES`', the built-in objects are the « Add » menu's (`OBJECT_REAL_HEIGHT_M`, made by `newBuiltInObject`,
`src/new-object.js`, the factory `layRealPlace` is given as `newObject`), an object stands on the Ground through `placeOnGround`, a model is the bank's (`MODEL_BANK`)
or one of « My models » (`deps.ownedModels`, the Project folder's list without the bank's files).

**The flow of a call.** The tool runs the whole request on a COPY of what it may touch (the Zones and Paths, or the objects; the buildings are shared and never written): a request
invalid anywhere is refused with a sentence (`SceneCorrectionError`, a `ToolError` for the AI) before anything is written, costing no image and no undo step; one that changes
nothing says so and is not journaled. Otherwise the label is made from the request and the account, and `deps.change` runs the same function on the live objects (in place;
a removed object is spliced out, a created one pushed). The answer is text and structured content (the account) and a reminder to look with `scene_preview`.

**`set_ground(scene_id, { ids | where, material?, colour?, height_m? })`**

- Choosing: `ids` (Zones and Paths from `read_scene`: `zone_list`, `path_list`) OR `where` `{ name?, kind? }`: `name` as `read_scene` reports it (whole, case and accents ignored),
  `kind` `zone` or a Path kind (`route`, `chemin`, `trottoir`, `muret`, `cloture`, `haie`, `barriere`, `riviere`, `rails`, `escalier`). A square is one surface: its Zone and the roads that cross it
  take one call (`where: { name }`). Both given, none given, an empty filter (it would match everything), a filter matching nothing, or an id that is not a Zone or a Path
  (a building is sent to `set_building`, an object to `edit_objects`) are refused.
- `material`: for a Zone, a ground kind (`herbe`… `paves`, `pierre`, `eau`: the id, the English or the French name, accents ignored) or a `tex:…` texture of « My textures » whose usages
  include `sol`; for a Path, a texture the Path window offers for its kind (`USAGE_DU_TRACE`: `route`, `chemin`, `muret`, `cloture`, `haie`; today a road takes `paves`, a path `paves` and
  `gravier`, a low wall `pierre` and `enduit`), `original` for the kind's own texture, or a `tex:…` texture whose usages include the kind. A pavement, a river, rails, steps and a barrier take none
  (the window offers none). An unknown material is refused with the list for that kind; a `tex:…` texture whose usages do not serve the place is refused with the sentence that says so
  and its usages (`usagesDeLaTexture`, `textures-utilisateur.js`).
- `colour`: `#rrggbb`, or `natural`. A Zone: `terrainColor` through `teinteDuSol3D` (the material's own colour stores none; water takes none: refused). A Path: `color`
  (`natural`: the kind's default, which shows the texture as it is). A Zone given another material loses its tint, as in the terrain window (the account says it); a Path keeps its colour (it tints the
  new texture: the account says so).
- `height_m`: `wallHeight`, for `muret`, `cloture`, `haie`, `barriere` only (the Path window's), 0.1 to 10 m; any other selected thing refuses the whole call.
- The account: Zones and Paths changed (by kind), the ids, the ones that already had it, the notes. The label: « Light slabs on Place de la Libération » (material, tint, `on` the common name or the count and kind),
  « Fences 3.4 m, black » (height first: the kind plural, the height, the material and the tint's name, `colourName`). `group`: the common name, else the Scene's.

**`edit_objects(scene_id, { edits: [{ ids | where, move_to?, height_m?, rotation_deg?, species?, model?, remove? }] })`**

- An edit names its objects by `ids` or `where` `{ type?, species?, model?, name?, near: { x, z, radius_m }?, box: { min_x, max_x, min_z, max_z }? }`: every given criterion must hold, at least one,
  a filter matching nothing is refused. `type` is what `read_scene` reports or a model's use (`fontaine`). Buildings, Zones, Paths and the Panel are not objects here: refused with the tool to use instead.
- `move_to` `{ x, z }` (ONE object per edit; inside the Scene's zone: `panel.lieu.size_m` a side centred on the origin, else ±1000 m): `placeOnGround`, so it stands on the Ground (an object that is not magnetised keeps its height).
  `height_m` (0.05 to 200): THE FOOT STAYS (`resizeKeepingFoot`): the 2D box scales about its bottom centre, so the world position, the box's bottom and its centre do not move, the proportions are kept, `realHeightFloor` follows.
  The size slider's base is left alone while the height is within the editor's 10 to 400 % of it, else the base becomes the new size. A light has no height to set. `rotation_deg`: the turn about the vertical (`rotY`), as `read_scene` reports it.
  `species`: among those of the object's type (`speciesOfType`), refused with the list. `model`: for a model object only, a bundled file (`bank--banc-1.glb`) or one of « My models »; the 2D box follows a bundled model's width over height.
  `remove: true` stands alone.
- The edits run in order on the Scene as the earlier ones left it (a removed object cannot be edited again). Label: one segment per (action, value, type), counts summed: « 17 trees brought to 4.5 m; 2 fountains removed »,
  French participles agreeing (« 2 fontaines retirées »); more than four segments: « 9 objects edited ». `group`: the object's name when one, else the Scene's.

**`add_object(scene_id, { type | species | model | copy_of, at: [{ x, z, height_m?, rotation_deg? }], height_m?, rotation_deg?, name? })`**

- Exactly one of: `type` (`builtInObjectTypes()`: the « Add » menu's, without walls, openings, lights, models and buildings), `species` (a tree: the species gives its type, its `essence`, a variant, its usual height), `model` (a bundled or owned
  file; a bundled one brings its use and its ratio), `copy_of` (an object's id: a copy keeps its height, turn, species and model, and leaves its group). `at`: 1 to 200 positions inside the zone (refused outside, naming the zone); each object is made by
  `newBuiltInObject` / `createModelElement`, put on the Ground at its position, then brought to the height asked (the foot stays), named without clashing. `meta.area` frames the journal's images on the new objects. A built-in `type` is the
  generic shape (tinted `#3E5FA8`): a bundled model looks better.

**What the stores' tools plug into.** A texture or a model downloaded for a Scene is used by `set_ground` through its `tex:…` id once `installerTexturesUtilisateur` has registered it (its `usages` decide where it is accepted), and by
`add_object` / `edit_objects` through its file name, once it is in `deps.ownedModels()`. See « The stores ».

**Testing.** `tests/scene-corrections.test.mjs` (the pure module on a real Scene: foot, filters, usages, bounds, refusals), `tests/mcp-scene-tools.test.mjs` (the tools through a stand-in `deps.change`: labels in both languages, groups,
`area`, a refusal writes nothing and journals nothing); the Scene is `tests/helpers/ground-scene.mjs`.

## Creating

`add_building`, `add_path` and `add_zone` (`src/mcp-create-tools.js`) make what a Scene lacks. Each goes through `deps.change` (above): ONE undo step and ONE
journaled change per call. The decisions are in `src/scene-creations.js` (PURE), made of the import's own functions, so that what the AI creates is what the import
of a real place would have made.

**The flow of a call.** The tool makes the object on a COPY of the Scene's objects (every check, its id, its state): a request invalid anywhere is refused with a
sentence (`SceneCorrectionError`, a `ToolError` for the AI), costing no image and no undo step. Then `deps.change` gets `ids` (the new object's) and `created`
(its state, which frames the images as `framingView` does any change: a building from three-quarters, a Zone or a road from above, a wall or a hedge tilted) and makes it again on the live objects with the same id. The
answer is text and structured content (the account).

**Where.** Metres from the Scene's centre, x east, z south, as `read_scene` gives them. Every point must lie inside the Scene's zone (`inZone`, `zoneText`,
`scene-corrections.js`: `panel.lieu.size_m` a side, else ±1000 m). What is created stands on the ground: a building is laid by `placeOnGround` with the Ground's
magnet, as an imported one, and the relief under it is flattened by the drawing; a Path and a Zone follow the relief as any other.

**`add_building(scene_id, { outline | centre, width_m, depth_m, rotation_deg?, levels?, roof?, facade?, openings?, name? })`**

- The ground: `outline` (3 to 200 points in order, a closing repeat dropped) or a rectangle (`footprintOf`): `centre`, `width_m` along x and `depth_m` along z
  (1.5 to 300 m), `rotation_deg` turning it clockwise seen from above (0: the width runs east; 90: south). The rectangle is turned in its corners, not by the
  element's `rotY` (0, as an imported building), so `read_building` reads its facades' directions straight.
- Refused, before anything: a point outside the zone; two points in a row the same; an outline that crosses itself (`selfCrossing`: two sides that are not
  neighbours meet, touch or overlap, the sentence names them); ground under 4 m² or under `BUILDING_MIN_WIDTH` (1.5 m) wide on average (`meanWidth`), the
  import's own limits; an outline that `cleanFootprint` reduces to nothing; ground ON another building (`overlappingBuildings`).
- **On another building.** A building covers the rooms of its ground level that are not courtyards (`groundShapesOf`, `building-reading.js`: each room's ring
  and its holes, so the courtyard of a block is free ground). The new outline is sampled every 0.2 m over each room's box (at most 250,000 points, the step
  widened beyond); a point inside both counts by its distance to the NEW outline. Deeper than `PARTY_REACH` (0.6 m) is refused, naming the building and how
  deep. So a building may stand AGAINST another (the outlines of two buildings of an import meet within that), never on it: 0.5 m into a neighbour is
  accepted, 1 m refused (tested).
- **Made as the import makes one.** `buildingOf` (`osm-scene.js`) with OSM-like tags (`building=yes`, `building:levels`, `height`, `roof:shape`, `name`):
  walls along the cleaned outline on every level, the roof of its shape at the region's slope (`rulesFor(panel.lieu.country)`), a door in the middle of the
  ground wall nearest a road or path of the Scene, windows at the import's step, and in a realistic Scene the region's facade style. Its windows standing
  against a neighbour are taken off (`closePartyWindows`, the neighbours' footprints given, never written: only the new building changes). Then
  `correctBuilding` (`building-corrections.js`, what `set_building` runs) gives the exact `levels.heights_m`, the `facade` and the other `roof` fields; the
  building is laid at the middle of its outline's box (`creerElementBatiment`, `placeOnGround`).
- `levels`: `heights_m` (2 to 10 m each, ground floor first) or `count` (at the import's height); without it, the import's levels for an ordinary building.
  With `heights_m` the building is first made at its LOWEST height (so that the import fits every window under its ceiling), then each level set to its height.
- `roof` and `facade` as `set_building` takes them; `roof.shape` is given to the import as its OSM `roof:shape` (so a flat roof gets the import's grey
  covering). `openings`: `import` (default) or `none` (blind walls and no door, to lay with `set_openings`).
- The account: id, name, where, size, levels, roof, facade, openings (windows, doors), `party_windows_closed`. The label: « Building added, 2 levels, gable
  roof, pale beige facade » (the facade only when asked, its colour named, `colourName`); `group`: its name.

**`add_path(scene_id, { kind, points, width_m?, height_m?, material?, colour?, rail_style?, name? })`**: `pathObject` (`real-place-import.js`), as the import lays
a Path. `points`: 2 to 500, inside the zone, no two in a row the same, 1 m long at least. `width_m` for the kinds that have a width in the terrain window
(`WIDTH_KINDS`: route, chemin, trottoir, riviere, escalier; `LARGEUR_TRACE_M`, 0.2 to 30 m; by default `LARGEUR_PAR_DEFAUT_M`); a track's width is its style's
(`rail_style`, `RAIL_STYLES`). `material`, `colour` and `height_m` are set by `correctGround` on the new Path alone: what `set_ground` accepts and refuses. Its name by
default is the application's (`nomDuTrace`). Label: « Fence added, 24 m, 1.8 m high, black ».

**`add_zone(scene_id, { outline, material, colour?, name? })`**: `zoneObject` with the import's ground: the mask of 1 m cells inside the outline (`maskOfPolygon`,
`mondeDuMasque`) and its exact outline (`outlineOfRing`). `outline`: 3 to 500 points, inside the zone, not crossing itself, covering one cell at least. `material`
(required) by `resolveZoneMaterial`, `colour` by `correctGround` (water takes none). It is put right after the Scene's last Zone (over the other Zones, under the Paths),
else before its first Path. Label: « Cobbles zone added, 320 m², pale grey tint » / « Zone de pavés ajoutée… ».

**Testing.** `tests/scene-creations.test.mjs` (the pure module on Eguisheim: the outline's checks, the rectangle's turn, a building read back by `read_building` and
corrected by `set_building`'s and `set_openings`' functions, against a neighbour at 0.5 m and refused at 1 m with its windows left out, in a courtyard, Paths and
Zones as the import's objects, each refusal leaving the objects as they were), `tests/mcp-create-tools.test.mjs` (labels, group, `ids` and `created`, refusals that
call no change; through the real journal: one undo step a call, a building and a Zone refused then validated are gone and the rest is as before).

## The stores

`search_textures`, `use_texture`, `search_models` and `use_model` (`src/mcp-store-tools.js`) fetch what a correction needs from the stores
the user's own libraries use: Poly Haven and ambientCG for textures (CC0, 1k), the bundled bank, « My models » and Sketchfab for models. They do what
the user's store windows do, through the application's own functions, bound in `src/mcp-stores-link.js` (`storeGestures`, handed to the tools as `deps.stores`):
the texture store's search, options and download (`texturesChercher`, `texturesOptions`, `texturesTelecharger`: 1k, else the smallest offered; then
`chargerTexturesUtilisateur` registers it with the Ground, the Paths and the buildings), and for models the Sketchfab session (`sketchfabConnecte`),
`storeChercher('sketchfab', { texte, facesMax })`, `dejaPossede` and `telechargerEnSilence` (the Realistic import's download: textures shrunk, filed with
« My models », the attribution noted), then `preloadModels`. What is decided is PURE and in `src/ai-store-rules.js`.

**The tools.** They lay nothing in the Scene: `set_ground`, `set_building`, `add_object` and `edit_objects` do, with the `tex:…` id or the model file these return.

- `search_textures({ query, use?, source? })`: `query` in English; `use` one of `sol`, `route`, `chemin`, `muret`, `cloture`, `haie`, `mur-ext`, `toit` keeps the
  textures whose `usages` serve that place (passed to the store); `source` `polyhaven` or `ambientcg` (both by default). The textures of « My textures » that match come first, marked
  owned with their `tex:…` id (laid with no download); the others give their source, id, usages, materials, licence. At most 12 a store; no paging (refine the query). A store that
  does not answer is said, the other still serves.
- `use_texture({ scene_id, source, id, for? })`: downloads (unless owned), declares, credits, and answers with `texture_id`, `usages`, `downloaded`, `credit` and the tools that
  lay it. `for` is the place: a texture whose usages do not serve it is refused with its usages and why (`textureRefusal`) BEFORE the download when the search of this connection showed them
  (or the texture is owned), AFTER it otherwise (the download is then declared, and deleted at « Validate » if nothing keeps it). A texture without a relief image (its grain) serves walls and roofs only, refused for the ground and the Paths.
- `search_models({ query })`: the bundled bank and the user's models whose name says every word (a plural's « s » dropped), no download; then Sketchfab if the account is connected (`connected`), else a sentence says only the first two were
  searched. Sketchfab results are those the Realistic import takes (`fitsRules`, `realistic-models.js`, shared with it): CC0 or CC BY, not animated, 300 to 30,000 faces, 8 MB at most, no pack, scene or cartoon, and a name that says the query.
- `use_model({ scene_id, id })`: `id` must be one `search_models` offered in this connection (the result, with its author and licence, is kept for the attribution); the rules are checked again; the account must still be connected. Answers the file to give `add_object` / `edit_objects`.

**The caps.** For one Scene, 6 textures and 14 models (`STORE_CAPS`; the models' is the Realistic import's `MAX_DOWNLOADS`), counted from the downloads the journal holds for the Scene
(`downloadsOf`): a texture or a model already in the user's library costs none, and the count starts again after « Validate ». A call over the cap is refused BEFORE the download, with the list of what the Scene holds.

**What is declared, what is credited.** Each download made for a call is declared at once (`deps.noteDownload`): the journal's change that lays it holds it (`uses`), and a download laid nowhere is still on the list. One the user
already had is NEVER declared, so it can never be deleted. The Scene's credit line (`"Name" by Author, licence, Source`, the line the Realistic import writes) is added to the Panel's `creditsDuLieu` through `deps.change`, once: the Panel is not journaled, so it is neither a change to
review nor an undo step.

**At « Validate »** (`aiDownloads`, `mcp-stores-link.js`; `AI_DOWNLOADS` in `mcp-link.js`). A download is deleted when no object state left after the restoring cites it (`holds`: any value `tex:…` or `….glb`, wherever it is in the object: a facade, a Path, a model)
AND nothing outside the review does (`citedElsewhere`: every object of every Scene and Volume except the journal's own objects of this Scene, in ONE pass per plan, not one per download). So a texture laid by a single change that is refused is deleted; laid by two changes of which one is kept, it stays; one used by another Scene,
a Volume or an object nobody journaled stays. Deleting does what the user's own « Delete » does: a texture by `texturesSupprimer` and the registry read again (it leaves the Ground's menu); a model by `deleteModelFile`,
the model cache, its skeleton mapping and its thumbnail forgotten; and its credit line leaves the Scene, in whichever language it was written. The review's count (`aiReview.counts().downloads`) is that plan.

**Limits.** Other Projects cannot be checked (as the user's own deletion says); a deleted download is not brought back by Ctrl+Z (the objects then restored point to something no longer there); in the application's recorded-answers mode (`STORYBOARD_SIMULER_STORE`)
searches answer from recordings and a download answers « simulation », nothing downloaded.

**Testing.** `tests/ai-store-rules.test.mjs` (the decisions: caps at and under the threshold, usages, offered models, credit, what is cited), `tests/mcp-store-tools.test.mjs` (the tools on a real Scene with a stand-in for the stores that serves the recorded answers
normalised by the stores' own code, and the real journal wrapper around `set_ground` and `add_object`: what « Validate » deletes and never deletes), `tests/app/ai-stores.test.mjs` (the real application with simulated stores: the searches through the real IPC, an owned
texture laid and refused, and the deletion on the application's own libraries).

## The correction guide

`correction_guide({ topic? })` (`src/mcp-guide.js`, PURE) answers the guidelines an AI follows to bring an imported Scene closer to the real place: how a session goes, the order of the corrections, when and how to look, how to count, materials and colours, trees and objects, what not to touch, when to stop, what the user will review. The whole guide is about 10,000 characters; `topic` (`principles`, `order`, `looking`, `counting`, `finishes`, `objects`, `leave`, `stop`, `review`) gives one part. The server's `INSTRUCTIONS` only say to read it before correcting a Scene, so that what is sent at every connection stays short. The text is written for the tools the application has: it is given their names at each call, and cites a tool that may be absent (the creating ones) only when it is there. Its text, why each guideline is there and its tests: [correction-guide.md](correction-guide.md).

## Extending

Add a tool in `makeTools` (`src/mcp-tools.js`): a name in snake_case, a description that says what it
returns and when to use it, a closed `inputSchema` (`additionalProperties: false`), and a `run` that
throws `ToolError` for what the AI must correct. Anything that needs the window goes through `deps`, given
by `mcp-link.js`. Cite it in the correction guide (`src/mcp-guide.js`): `tests/mcp-guide.test.mjs` fails for a tool the guide never mentions. Test it in `tests/mcp.test.mjs` with stand-in `deps`; the reading tools are in `src/mcp-read-tools.js` and their decisions in `src/building-reading.js`. A tool that writes goes through `deps.change` (above), never around it.

## Pitfalls

- stdout is the protocol's in the bridge: logs go to stderr.
- The extension embeds the absolute path of `mcp.json`: it is made on the computer that uses it, never
  shipped as a file.
- The extension is not signed: Claude Desktop says so in its installation window.
- `snapshot()` serialises the whole Project at every writing call, and the wrapper serialises the Scene's
  objects twice more (before and after): on a large realistic Scene this is the cost of a call.
- `apply` mutates the array it is given: replacing `page.objects` would escape the comparison and the
  rollback. It should not wait (no `await` between its first change and its return): the user may act meanwhile.
- The undo stack keeps its identity (a model or image renamed rewrites it in place): only opening a Project
  replaces it, and that is how the journals know the Project changed.
- A download deleted at « Validate » is not brought back by Ctrl+Z: the objects then restored point to a
  texture or a model no longer there.
- A street photo's tilt is the camera's own (`pers:pitch`, `pers:roll`, read by the main process's `streetPhotos`); a photo without it is taken as level. The import's colour reading (`samplePoints`) takes every photo as level.
- A building's facade ids are the ranks of its OUTER ground walls: changing the ground floor's walls renumbers them. A bay number is read before the call, not after the windows it lays.
- An id freed by a removed opening is given again to the next one laid (the editor's own numbering): a test or a review that follows an opening by id must look at its wall.
- The Panel is not journaled: a change of the Scene's credits or camera stays when the change that made it is
  refused.
