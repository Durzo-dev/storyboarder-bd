# The terrain editor

*[Version française](../fr/terrain-editor.md)*

Shaping the ground of a Scene: relief, Zones, Paths, water.

## What lives where

| File | Role |
|---|---|
| `src/terrain-editeur-ui.js` | The editor: opening (a Scene only), tools, menus, plan, 3D preview, validation. |
| `src/terrain-plan.js` | PURE. The plan in metres (zones, paths, buildings, elements), framing, hit-testing, moving and turning a Zone. |
| `src/terrain-relief.js` | PURE. The height grid, the brush, rivers, raised or sloped Zones, the "bridging" profile of roads. |
| `src/terrain-zone-pinceau.js` | PURE. Painted Zones: a mask of 50 cm cells. |
| `src/scene3d.js` | Rendering: `reliefEffectif3D`, `poserRelief3D`, `draperSurLeRelief3D`, water, `rendreSceneVueLibre3D`. |

## Added data

Added fields: an old file reads as it is.

- **`panel.relief`** (the Scene canvas, and a Panel that loads it): `{ pas, x0, z0, nx, nz, h, v }`,
  heights in metres every metre, row by row in z, between `HAUTEUR_MIN` and `HAUTEUR_MAX` (±300 m;
  any older Project is within them). Absent: flat Ground. Optional
  `altitude`: the real altitude (metres above sea level) of the grid's level 0, for a relief taken
  from a real place (set by the import); heights stay relative to it, the real altitude of a
  point is `altitude` + height. Kept by every operation that rebuilds the grid.
- **Round Zone** (`terrain-plan.js`): saved by its centre and its two radii, with no grid. Its `world` is a
  rectangle's (`cx`, `cz`, `w` and `h`: the two diameters, `rotY`, the `corners` of the box around it) plus
  `shape: 'round'`, so whatever moves, turns or frames a rectangular Zone handles it unchanged; what draws it
  or asks whether a point is in it reads its outline (`outlineOfZone`: 48 points). The gesture (`roundZone`): a
  click for the centre, the mouse moved away (the circle and its radius are drawn as it goes), a second click
  to lay it, Esc to drop it; in the editor's Zone tool (« Round », between « Rectangle » and « Brush »). A
  Scene's right-click menu has no « Draw » nor « Zone » entry: Zones and Paths are made in this editor only.
  Selected in the editor, a Zone that is not painted has two
  sliders, width and length (`resizeZone`): a circle becomes an oval. On a ROUND Zone selected, the wheel changes
  its size, a tenth a notch, width and length together (`scaleZone`: a circle stays one, an oval keeps its
  proportions, held between the smallest and the largest side), and Ctrl + wheel zooms the plan; the notches of
  one turn of the wheel (no pause over `WHEEL_GESTURE_MS` between two, timed after the redraw) are one undo step. In 3D (`sheetOfZone3D`, scene3d.js) it is
  the rectangle's grid squeezed into the ellipse (at least 16 strips each way: 64 segments on the rim), draped
  on the relief like a rectangle; a raised or dug round Zone lifts its disc, not its box.
- **An imported Zone's exact outline** (`src/zone-outline.js`, pure): `world.outline` (`[[x, z]…]`, metres,
  not closed, cut to the zone imported), kept BESIDE the mask. The mask still answers « is this point in the
  Zone » (the aerial reading, the farm plots, the relief a Zone raises, a click on the plan); the outline is how
  the Zone is drawn: sharp, where the mask alone gave cells of 1 m with smoothed corners. It moves and turns with
  the Zone (`movedOutline`, `turnedOutline`); a Zone painted on, or cut by a farm plot, loses it (its mask alone
  says its shape from then on); a ground with holes never has one. In 3D (`trianglesOfOutlines`), the Zones of a
  Panel are shared out TOGETHER over the relief's grid (1 m cells, each cut along the relief's diagonal): a half
  cell wholly inside is one triangle, one the outline crosses holds the outline clipped to it; in every half
  cell the last Zone shows whole and an earlier one only what the later ones leave of it (its triangles less
  theirs, exactly), so no two Zones draw the same spot (two sheets in one plane flicker). An outlined Zone that
  a Zone without outline may overlap (their boxes meet) is drawn by its mask with the others
  (`trianglesDesZones`), for the same reason. On the plan it is drawn by its outline.
- **`terrain` path** (Zone): `world.masque` `{ pas, x0, z0, nx, nz, plein }` for a painted Zone (the
  bounding rectangle stays in `world`); `hauteurZone`, `penteZone` (degrees), `sensPente` (degrees);
  `niveauEau` when `terrainType === 'eau'`. A Panel's painted Zones are drawn TOGETHER (`trianglesDesZones`):
  one grid of labels, each cell corner the label most of its four cells have (a tie to a Zone), each cell shared out
  by its corners' labels with its edges cut at their middles (marching squares; three labels or more, a quarter
  each), so edges are smoothed, Zones meeting leave no gap, and a Zone reaches half a cell into bare ground; each
  triangle cut by the relief's cell diagonal so that, draped, it lies on the relief; vertices shared (smooth
  normals). Its texture has the Ground's density (`repetitionDuSol3D`: `repeat` tiles over `GROUND_PLANE_SIZE_3D`), as
  a room's floor, and its relief when it has one.
- **`escalier` path** (a flight of steps, `src/stairs.js`, pure): `world.pts`, `world.width` (1.5 m unless set),
  `stepCount` when its number of steps is known (an import). Drawn as FLAT TREADS going up the relief under its
  line (`stairTreads`): the height to climb gives the number of steps (`stepsFor`: one every `STEP_RISE_M`, 17 cm, or
  `stepCount`, and in both cases enough of them for none to be higher than `STEP_RISE_MAX_M`, 18 cm: steps are for
  people), the steps share the line in equal goings, and each tread stands at the highest ground under
  it, read all across the flight and a little beyond its ends, so the ground never comes through a step; a tread
  never stands lower than the one before. One mesh (`stairsGeometry`, `buildStairsMesh3D` in scene3d.js), in
  the Path's colour, built at the relief's heights and NEVER draped (draped, its treads would slope). On a flat
  ground there is nothing to climb: the flight is one slab. A flight steeper than about 35° has steps shorter than
  `STEP_GOING_MIN_M` (25 cm): its line is too short for the height it climbs. It is drawn all the same, and the
  editor says so under « Selection » (`stairsProfile`, `tooSteep`: « Too steep for steps… draw it longer, or across
  the slope »); a flight with nothing to climb (`flat`) is said too, as a plain hint (« The ground is flat under
  these steps… »). Made from the editor's Paths tool (« Steps »,
  between « Pavement » and « Railway »), with a width.
- **`riviere` path**: `world.pts`, `world.width`, `profondeur`.
- **`trottoir` path**: `world.pts`, `world.width` (2 m by default); drawn as a slab `TROTTOIR_BORDURE_M` (0.14 m) high, its kerb on both sides, in the Ground's concrete grain, lighter.
- **`rails` path** (a railway or tramway track, `src/rails.js`, pure): `world.pts`, `railStyle`, and
  `world.width`, which is its style's bed (not a setting). One track per Path, at the standard gauge
  (`RAIL_GAUGE_M`, 1.435 m, fixed). Three styles (`railStyle(id)` throws on an unknown one; `railStyleOf(o)`
  falls back to ballast): `ballast`, a 3 m bed 25 cm high, a sleeper every 60 cm at most (`sleeperLayout`: a
  whole number, the same half gap at both ends), the rails standing on them; `noye`, the rails nearly flush in a
  2.6 m paved strip; `gazon`, the same in a strip of grass. Drawn by `buildRailsGroup3D` (scene3d.js): the
  centre line is smoothed once and the two rails offset from that same curve (`railLines`), all the sleepers
  are ONE mesh (`sleepersGeometry`: a kilometre is 1 667 sleepers, 20 004 triangles, built in a few
  milliseconds), then the whole is laid on the relief AS A ROAD IS: the relief is cut under it, it bridges the
  hollows with the same profile, and a path that crosses it stops at its edge (laid like a plain Path, a path
  bridging a hollow lay over the rails and cut them). It passes OVER the roads it crosses
  (`hauteurSurLesRoutes`, terrain-relief.js: never lower than the road within its footprint, eased back to its
  own height over 4 m, so no step). Its centre line (`railCentreLine3D`) is the line AS DRAWN, smoothed by the
  rails' own spline (`smoothRailLine`, rails.js: centripetal, so points a metre apart between long legs make no
  loop, where the plain spline knotted the rails), then walked in EQUAL steps (`evenLine`: 50 cm on a relief, 1 m
  on the flat; each rail is smoothed again where it is built, and uneven steps made it jog sideways). The flat
  strip gets points every 50 cm across and lies 3 cm up, so the ground does not come through it. The Path's colour, when it is not the
  kind's default, tints the bed. Made from the terrain editor's Paths tool (two entries, « Railway » and « Tramway »,
  `SORTES_DE_RAILS`, one kind of Path; a click per bend, then a held click, Enter or a right-click); its window has a « Style » list in the width's place. Not drawn:
  overhead lines, platforms, points, level-crossing gates, narrow gauge.

## The rules that matter

- **Nothing is applied before "Validate".** The editor works on the Scene (the preview and the
  settings need it) but keeps its starting state; leaving without validating restores it; validating
  makes ONE application undo step. While editing, `snapshot()` feeds the editor's own history, and
  autosave waits.
- **Rendered relief = painted relief, raised by Zones, dug by rivers, flattened under buildings, cut
  under roads and paths** (`reliefEffectif3D`), recomputed at each render. A road is draped by its axis
  (`profilFranchissant`: a dip between two higher points of the line is filled; a point within a real place's edge band,
  `raccord` (20 m brought down to 0 to meet the flat Ground), or off the grid, never holds a dip up), so it stays
  level across its width: `cutUnderRoads` brings every grid point
  within half its width (plus 0.5 m and a cell and a half) down to 10 cm under the road, then eases the ground over a 3 m verge from the road's height to its own
  (lowered fully, raised by 0.6 m at most), and the drape reuses the same profile. A path within a road's width (plus 0.5 m) is brought 8 cm under that road
  (`hauteurSousLesRoutes`), and a path's ribbon on a relief has points every 50 cm across: each line reads its
  height on its own axis, so a path running beside a road on a slope would otherwise cross through it and be
  cut in its middle; this way the road's edge cuts it. A tree stands on the lowest ground around its trunk
  (`hauteurSousLeTronc`, 60 cm around), so on a slope it sinks into the upper side rather than floating. The cut is kept per Panel while neither the relief nor the lines change, and the whole effective relief
  is kept per Panel while the relief, the Zones, rivers, roads and buildings are unchanged (`_reliefsEffectifs3D`,
  keyed by their settings and their `world` / `batiment` by identity, never by the camera): flattening
  under hundreds of buildings again on every frame took about 1 s per frame on a city centre. It uses the Ground's very material; the flat Ground
  is pierced under it by a stencil mask without depth test (with it, the mask would fight the near-flat
  relief: moiré).
- **Relief and draped drawings never cast shadows**: `marquerProjectionDOmbre3D` recognises them by
  `userData.relief` / `userData.dessinAuSol`, not by their height (otherwise shadow acne).
- **A point's height follows the mesh triangles** (diagonal (i+1, j)–(i, j+1)), not a bilinear
  interpolation: otherwise what stands on it goes under it.
- **Performance**: during a brush stroke, Paths are frozen (`figerLesTraces3D`) and the preview is
  capped at 8 frames/s.
- **Menu buttons and lists are built once and only updated**: the menu is refreshed at every draw,
  and a button replaced between press and release loses the click.
