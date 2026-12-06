# The Building editor

*[Version française](../fr/building-editor.md)*

## Role

The Building editor builds a building in top view, level by level: walls, openings, rooms, stairs,
roofs, finishes and fixed furniture, with a 3D preview. A building is a **Model**: it is saved in the
library (`<Projects folder>/Batiments/`) and placed in a Panel or a Scene, where it becomes an
**independent copy** embedded in the Element.

The editor opens from the header button, from "Create a building" in a Scene's context menu, or from
"Edit" on a placed building (which then edits its copy). It is a single central screen, like the
Reader: opening it closes the Model editor and the Reader.

## Files

Everything that decides is **pure** (no DOM, no three) and tested under Node; the screen and the
renderer only draw and relay gestures.

| File | What it holds |
|---|---|
| `src/batiment.js` | The format: create, read back (`normaliserBatiment`), write, name files. |
| `src/batiment-niveaux.js` | Levels: storeys, basements, derived elevations, duplication. |
| `src/batiment-trace.js` | Wall drawing: snapping, T-junctions, rectangles, moving vertices. |
| `src/batiment-geometrie.js` | Wall shapes including junctions (mitres), and their cutting at openings. |
| `src/batiment-pieces.js` | Rooms, derived from the walls (faces of the graph), islands, courtyards. |
| `src/batiment-ouvertures.js` | Doors, windows, bay windows, passages: placement and edits. |
| `src/opening-trim.js` | PURE. An opening's trim: surround, shutters (none, open, closed), « Apply » to a level or the building. |
| `src/balconies.js` | PURE. Balconies: single or running, where they run and join, their boxes; never on the ground floor. |
| `src/timber-framing.js` | PURE, A TRIAL. Timber framing on the facades of a building that carries `timber`; nothing sets it yet. |
| `src/batiment-escaliers.js` | Straight, L and U stairs: steps, stairwell, validity, snapping. |
| `src/batiment-toits.js` | Roofs per level: covered shape, slopes, edges. |
| `src/batiment-squelette.js` | The weighted straight skeleton, for roofs over L, T, U shapes. |
| `src/batiment-cours.js` | A courtyard (a room made void) extended to the levels above. |
| `src/batiment-revetements.js` | Finishes (texture, colour) of walls, floors, ceilings and facade. |
| `src/batiment-mobilier.js` | Fixed furniture placed in the editor. |
| `src/batiment-plan.js` | The top view: frame, grid, zoom, framing. |
| `src/batiment-3d.js` | The 3D builder, shared by the preview, the thumbnails and the Panels. |
| `src/batiment-element.js` | The placed building: the Element, its bounds, its hidden parts and cut. |
| `src/batiment-murs-devant.js` | The walls between the camera and the inside, hidden on demand. |
| `src/batiment-pose-ui.js` | "Place in this building" from a Character's or Object's sheet. |
| `src/batiment-store.js`, `src/batiment-bibliotheque.js`, `src/batiment-vignettes.js` | The library: read, write, rename, list with the models, thumbnails. |
| `src/batiment-icones.js` | The SVG pictograms of the settings. |
| `src/batiment-editeur-ui.js` | The screen: top view, 3D preview, menu, tools, undo. |
| `electron/main.js` (`batiments:*`) | Disk input and output, in `Batiments/`. |

## Data

**Units and frame**: **metres**, in the building's frame (x to the right, z downwards in top view,
y upwards in 3D, free origin). The placed Element converts to the Scene.

**The file** `*.batiment.json` (`VERSION_BATIMENT = 1`):

```
{ version, nom,
  niveaux:    [{ id, nom, elevation, hauteur, dalle, toit? }]
  murs:       [{ id, niveauId, a:{x,z}, b:{x,z}, epaisseur, hauteurPropre?, revetement? }]
  ouvertures: [{ id, murId, type, le, y, largeur, hauteur, battants, coulissant, vitre, sens,
                 charniere, dessus, encadrement?, volets?, voletsFermes?, couleurVolets?,
                 balcony?, balconyDepth?, railing?, railingColour? }]
  escaliers:  [{ id, niveauId, type, depart:{x,z}, angle, largeur, sens, contremarches, rampe }]
  pieces:     [{ id, niveauId, nom, repere, vide?, murs?, sol?, plafond? }]
  elements:   [{ id, niveauId, modelFile, nom, x, z, rotY, echelle, dims, base, colle?, y? }]
  facade?, toit }
```

- **Levels**: `elevation` is the top of the floor, `hauteur` the ceiling height, `dalle` the floor
  thickness, below the elevation. Elevations are **derived** (`recalerNiveaux`); the ground floor
  stays at 0, basements have a negative elevation.
- **Walls**: one wall per level; two walls only touch at their ends.
- **Openings**: attached to a wall; `le` is the fraction of the wall's length where their centre falls,
  `y` the sill height. Types: `porte`, `fenetre`, `baie`, `passage`.
- **An opening's trim** (`src/opening-trim.js`, pure): what dresses it on the facade. A surround (windows and
  doors): `encadrement`, `true` or its colour. Shutters (windows): `volets` (it has some), `voletsFermes`
  (they are closed, the two leaves over the glass; else opened flat against the wall, beside the window, each leaf half the window or what its side has room for, `shutterLeaves`: two close windows share the gap),
  `couleurVolets`. `trimOf(o)` reads them (`{ surround, surroundColour, shutters: 'none' | 'open' | 'closed',
  shutterColour }`), `trimFields(trim, type)` writes them, every one, so that a trim taken off is taken off. A
  realistic real place sets them too. Drawn on the outside face, the side with no room (`outsideOf`: the same
  question for the drawing and for « Apply »). In the editor: the « Trim » sub-section, the last of an opening's
  form, at both moments (the opening to lay, the opening chosen; the panel scrolls to the form of an opening
  when one is chosen, once, `montrerLOuvertureChoisie`: it stands under the other sections, out of sight): a « Surround » box and its colour, « Shutters:
  None / Open / Closed » and their colour, then « Apply: To this level / To the whole building »
  (`applyTrim`): every window and door of the facades takes what its type can have (a door: the surround); a
  door between two rooms, a bay and a passage are left; one undo step, none when nothing would change.
- **Balconies** (`src/balconies.js`, pure): a balcony belongs to an opening (window, door or bay), set in its
  trim: `balcony` (`'single'` or `'running'`; absent: none), `balconyDepth` (0.9 m by default, 0.4 to 3),
  `railing` (`'bars'`, `'wall'`, `'glass'`), `railingColour`. `balconiesOf(batiment)` says which balconies the
  building has: a single one is its opening's width and 20 cm more on each side; NEIGHBOURING openings of the
  same wall and level that are all « running » share one balcony, from the first to the last (an opening between
  them that is not running cuts it in two; the run takes the depth and railing of its first opening) (so the editor writes them on ALL the openings that share the balcony, whichever is retouched, in one undo step: `runOf`, `setRunBalcony`; the form of any of them then shows what is drawn); when EVERY
  facade opening of the level is running, the balcony runs the whole length of each wall and round the corners
  (`joinCorners`: at an outer corner one of the two goes on by its depth and closes it, the other stops, open; at
  an inner corner one stops short: no two slabs share a spot). Never on the ground floor nor on a wall between
  two rooms (`balconyAllowed`; in the form the choices are greyed, the reason in their tooltip). The opening
  behind a balcony goes down to the floor (`withBalcony`: `y: 0`, its top kept) and goes back up to the sill it had (`sillBefore`) when the balcony is taken off. « Apply » takes the balcony
  with the trim (`applyBalcony`) and spares the ground floor. Drawn by `construireBalcons` (batiment-3d.js) from
  `balconyBoxes` (a slab 15 cm thick whose top is the floor, a railing 1 m high along the front and the closed
  ends: two rails and a bar every 11 cm at most, or a parapet, or panes under a rail), ⚠️ ONE MESH PER MATTER FOR
  THE WHOLE BUILDING (`boxesGeometry`): measured on a block of 4 levels with a balcony round each upper one,
  15 570 triangles more (19 510 against 3 940) and 5 ms more to build. Not drawn: loggias; a Character does not
  snap onto a balcony.
- **Timber framing, ⚠️ A TRIAL** (`src/timber-framing.js`, pure): made to measure what half-timbered facades
  cost before going on; NOTHING IN THE APPLICATION SETS IT (neither the editor nor an import, and `timber` is
  not in the persisted format yet). A building that carries `timber` (`{ colour?, pattern?, groundFloor? }`;
  patterns `'posts'`, `'braces'` by default, `'cross'`; the ground floor left bare unless asked) has each
  facade of each level framed (`timberBoxes`): a sill and a plate, a post at each end and beside each opening,
  a lintel over each opening and a rail under each window, posts so that no bay is wider than 1.5 m, and the
  pattern in each solid bay of 60 cm or more. The beams are boxes 16 cm wide, 3.5 cm proud of the wall (their
  back sunk 1.5 cm in: two sheets in one plane speckle), ⚠️ ONE MESH for the whole building
  (`orientedBoxesGeometry`, wound outwards whichever way a wall turns; `construireColombages`). Measured on
  Eguisheim replayed (82 buildings, all framed above the ground floor): 348 310 triangles bare, 487 414 with
  posts (+40 %), 530 998 with braces (+52 %), 574 582 with crosses (+65 %); building them all takes 2 to 9 %
  longer (about 400 ms bare, the measure moving by 15 % from one run to the next). Not treated: the gables.
- **Rooms**: only the name, the `repere` (an inside point) and the finishes are kept; the shape is
  recomputed. `vide: true` makes a courtyard.
- **Roofs**: one per level (`niveau.toit`, absent = flat): `{ type, pente, debord, sens, bordure,
  revetement }`. The building-level `toit` field is read back and kept, but not drawn. A gable 2.2 m high or
  more and 2.5 m wide or more gets a window under its peak (`fenetreDuPignon`, `GABLE_WINDOW`: 0.7 × 1 m, with
  0.25 m of room under the slopes), drawn, not stored.
- **Finishes**: `{ texture: 'int:<id>' | 'tex:<folder>' | null, couleur: '#rrggbb' | null }`.

An unreadable value takes its default, an unreadable wall is dropped, an unknown field is kept as is.
The rules common to all files are in [persisted-data.md](persisted-data.md).

**The placed building**: an Element `type: 'objet3d'`, `objType: 'batiment'`, which embeds the whole
building in `batiment`, and `batimentSource` (the source file, informative). Its display settings
(cut level, hidden parts, front walls) are in `affichage`.

## Flow

1. **Draw**: the screen converts the pointer to metres (`batiment-plan.js`), `aimanter` proposes the
   retained point (vertices, guides, angle in 15° steps, length to the centimetre; Alt turns it all
   off), then `ajouterMur` inserts it. A wall ending in the middle of another splits it in two
   (`couperMur`); a wall crossing another is refused (`croiseUnMur`).
2. **Rooms**: after each change, `actualiserPieces` walks the closed faces of the network of axes and
   reassigns names and finishes through the `repere`.
3. **Every change** goes through `modifier(b => …)` in the screen: one undo step (200 at most), then
   room update, redraw of the top view and of the preview.
4. **3D**: `construireBatiment3D` extrudes the polygons from `polygonesDesMurs`, cuts them at the
   openings, adds floors, joinery, stairs, roofs and furniture. The same builder serves the preview,
   the thumbnails and the Panels.
5. **Save**: `ecrireBatiment` then the `batiments:write` bridge. **Place**: `creerElementBatiment`
   copies the building into a new Element.

## Extending

- **An opening type**: add it to `TYPES_D_OUVERTURE` and `DEFAUTS_OUVERTURE` (`batiment.js`), its
  drawing in `batiment-3d.js` and the top view, its icon in `batiment-icones.js`.
- **A roof type**: `TYPES_TOIT` and `geometrieDuToit` (`batiment-toits.js`), then the icon.
- **A field**: add it, never rename one; read it back in `normaliserBatiment` with a default.

## Testing

`tests/batiment*.test.mjs` cover the format, drawing, rooms, openings, levels and basements, stairs,
roofs, courtyards, finishes, furniture, front walls, placement and the library. On screen: draw a
rectangle and a partition, check the two rooms, add a door, add a storey and a staircase, change the
roof, save, place in a Scene.

## Pitfalls

- **Do not let two walls touch anywhere but their ends**: rooms can no longer be derived. Go through
  `ajouterMur`, which splits the wall it touches.
- **Do not set an elevation by hand**: `recalerNiveaux` overwrites it.
- **Do not draw a building with any builder other than `construireBatiment3D`**: the placed building
  would no longer be the one in the preview.
- **Do not tie a placed building to its file**: it is a copy, editing the file must not change it.
- **Do not create one renderer per thumbnail**: WebGL contexts run out; `batiment-vignettes.js` keeps
  a single one.
- **Do not draw two faces through the same line**: they flicker into a dotted line from a distance. The top
  of a wall is not built under a wall of the level above (`coveredBy`), a face between two pieces of a wall cut by
  an opening is built as the jamb alone, and a pitched roof is drawn
  `ROOF_CLEARANCE` above the walls' top edge, which its plane passes through.
- **Do not extrude a shape without `extrusionUV`**: three.js lays the side of an extrusion by its x or its y
  alone, and the texture is stretched on every side that runs askew.
