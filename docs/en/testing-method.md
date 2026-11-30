# Testing method

*[Version française](../fr/testing-method.md)*

The whole suite runs on every commit (`pre-commit` hook, see [versioning.md](versioning.md)). This
note says how the tests are organised and how to write them.

## Tooling

Node's built-in test runner, no dependency:

```bash
npm test                              # the whole suite
node --test tests/scene3d.test.mjs    # a single file
```

- **One file per module**: `tests/<module>.test.mjs`.
- **`tests/helpers/dom-stub.mjs`** imports the real `three` and stubs the DOM: tests work on real
  Three.js geometry. `render-stub.mjs` replaces rendering, `source.mjs` reads source code (comments
  stripped) for tests that inspect it.
- The **header** of each test file says what it covers and what it excludes; keep it up to date.

## Making code testable: pure functions

Every **decision** (computation, rule, validation) lives in an exported pure function, with no DOM and
no three; the screen only calls it and draws. That is what makes it testable under Node. Logic locked
in an event listener or a render loop cannot be tested: extract it.

## Mutation testing

A passing test proves nothing. After a fix:
1. deliberately break the fixed code, in several ways;
2. check the suite fails **every time**;
3. if a mutation passes, the test is decorative: strengthen it or extract the logic.

Two precautions: check the mutation was applied **in the right place** (a textual substitution can hit
an identical line elsewhere); and when a fix has several layers (a cause and a safety net), write
**one test per layer**, or each one hides the other's removal.

## Thresholds are measured

A threshold is chosen between the measured real value and what plausible regressions would produce,
and the three figures are written in the test:

```js
// Real value 0.0100; plausible regressions 0.0147 and 0.0200: threshold 0.012.
assert.ok(debord <= 0.012, …);
```

## Invariant tests

`tests/scene3d.test.mjs` checks **relations between functions**: that the hole, the rig, the render
box and the camera designate the same place, over the whole parameter range. A unit test never sees
two correct functions that are not talking about the same thing.

## Guard tests

Tests aimed not at a module, but at a rule of the repository:

| Test | What it guards |
|---|---|
| `tests/persisted-format.test.mjs` | Saved names and values (see [persisted-data.md](persisted-data.md)). |
| `tests/dom-ids.test.mjs` | A `getElementById` targets a real id in `index.html`. |
| `tests/html.test.mjs`, `tests/style.test.mjs` | HTML nesting, interacting CSS rules. |
| `tests/design-system.test.mjs` | The interface follows the design system. |
| `tests/modal-stack.test.mjs` | Every modal registers in the stack (Esc, click outside). |
| `tests/code-mort.test.mjs` | An export nobody calls must be justified in the file. |
| `tests/docs.test.mjs` | `docs/`: language parity, index, links, references from the code. |
| `tests/electron-bridge.test.mjs` | The Electron bridge and its type declaration agree. |
| `tests/packaging.test.mjs` | What the application loads is in the installer. |
| `tests/events.test.mjs` | Hot paths go through the scheduler. |

## Static analysis

```bash
npm i -D eslint     # once
npm run lint
```

ESLint covers grammar (variable never read or undeclared, duplicate key, unreachable code). The hook
runs it before the tests, and skips it with a message if it is not installed. What is specific to the
project (HTML, CSS, Markdown, domain rules) stays in `tests/`.

## Driving the application

What Node cannot reach (WebGL, event wiring, how a screen looks) is checked in the **real application,
started unseen**, while the computer stays in use:

```bash
npm run test:app                                         # tests/app/: the application started and driven
node tools/app-driver.mjs shot shot.png --project tests/fixtures/driven-project.json
node tools/app-driver.mjs shot after.png --eval "document.querySelector('#settingsBtn').click()"
node tools/app-driver.mjs tools                          # the AI tools (MCP) offered
node tools/app-driver.mjs mcp scene_preview '{"scene_id":"sc4"}' --project tests/fixtures/driven-project.json --out view.jpg
node tools/png-diff.mjs before.png after.png --out diff.png   # pixels changed, where, an image of it
npm run test:low                                         # the unit suite, lowest priority, two at a time
```

- **`tools/app-driver.mjs`** starts Electron through Playwright (`playwright-core`, no browser
  downloaded) with a **data folder of its own** in the temp folder: settings, Projects and the AI
  connection of the user are never touched, and a copy the user has open keeps running beside it. Its
  `launchApp()` gives the page (Playwright), the main process, `mcp(tool, args)` and `screenshot()`.
- **Nothing shows on the desktop**: the window is never shown (focus never taken, no mouse used); a link,
  a folder or a native dialog the application opens is recorded (`calls()`) and answered « cancelled ».
- **Lowest priority**: the driver and `tools/run-low.mjs` lower their priority; Electron and its
  processes inherit it, and the driver sets it back on each of them once loaded (Chromium raises some
  threads itself where allowed). `tests/app/` checks it.
- **On Windows, without the computer**: `.github/workflows/app-windows.yml` runs `npm run test:app` on
  a Windows machine at each push of a `claude/**` branch. No screenshot is uploaded (the repository is
  public): the tests measure the images. Locally, `APP_SHOTS_DIR` keeps the screenshots `tests/app/`
  takes, to look at.
- **The AI connection is on**, on a free port: a tool is called as an AI would, with no client to restart.
- **No error in the page**: `tests/app/` checks none is thrown, from the start to the last test. On the
  command line they are always listed ("page errors"); `--strict` makes them a failure.
- **Linux without a display** (a server): a virtual one (Xvfb) is started, and WebGL is drawn by the
  processor (SwiftShader). `--software` asks for SwiftShader elsewhere too.
- **`tools/png-diff.mjs`** measures a visual change with a witness (pixels changed, bounding box), Node
  built-ins only.
- **A real place, offline**: every request of an import goes through one function (`request`,
  `electron/bibliotheque/real-place.js`), and the driven mode can put a **tape** on it
  (`electron/bibliotheque/request-tape.js`). `node tools/record-place.mjs <id>` imports a place for real
  and writes each answer (gzipped, with an `index.json`) to `tests/fixtures/places/<id>/`;
  `tests/app/place.test.mjs` replays it: the network is never asked, a request the folder does not hold
  fails the test, and the Scene must come out populated and drawn. The places are listed in
  `tests/fixtures/places/places.mjs`, their sources and licences in `LICENSES.md` beside it. The Overpass
  mirrors count as one address, and the window's map tiles are left out. A change to what the import asks
  (a new source, another Overpass query) needs the places recorded again. « Detailed » level only: no
  street photo and no store model is kept in the repository; the store's searches are simulated
  (`STORYBOARD_SIMULER_STORE`).

The four environment variables behind it (`electron/dev-harness.js`, ignored by an installed
application): `STORYBOARD_USER_DATA` (data folder), `STORYBOARD_HIDDEN=1` (window never shown),
`STORYBOARD_SIZE=1280x860` (window size, for screenshots that compare), `STORYBOARD_TAPE=record:<folder>`
or `replay:<folder>` (a real place's requests recorded or replayed).

## Out of reach

Out of reach of Node, that is; the driven application above reaches the first and the last.

- **Anything that builds a `THREE.WebGLRenderer`**: fails under Node (everything going through
  `ensurePersonaScene3D()`, `renderPanelScene3D`, `panelDragRayOnPlane`…).
- **Event wiring**: only the extracted logic is tested.
- **What a drawing looks like**: a test checks a path is closed or a geometry is right, not that text
  fits in its bubble. When the output is an image, **produce the image and look at it**.

## Pitfalls

- **A threshold set "by feel"** gives a test that does not bite, or breaks for nothing.
- **An outdated exclusion in a header** suggests coverage that does not exist.
- **`git commit --no-verify`** skips the tests: only for a work-in-progress commit.
- **A folder checked out in CRLF** fails the tests by the dozen: they read the sources as text and
  match `\n`. `.gitattributes` asks for LF on every system (`* text=auto eol=lf`), and
  `tests/line-endings.test.mjs` states the cause plainly. A folder checked out before the rule is set
  back to LF, on a clean tree, by deleting the tracked files then `git checkout -- .`.
