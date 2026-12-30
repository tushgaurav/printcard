# Printing with PrintCard

A card has a flat back and one artwork face. All dimensions are in millimetres.
The default base is 85 × 55 × 1.2 mm with 3 mm corner radii. The default 0.4 mm
raised design brings the total thickness to 1.6 mm.

## Choose the file

| Printer or workflow                            | Editor settings                                 | Download            |
| ---------------------------------------------- | ----------------------------------------------- | ------------------- |
| One filament                                   | Single color, Raised or Engraved                | STL                 |
| One extruder with a manual change              | Multicolor, Raised, link text and accent colors | STL                 |
| Multiple filaments in the same layer           | Multicolor, Raised or Flush inlay               | 3MF                 |
| Slicer that does not preserve the 3MF assembly | Multicolor, Raised or Flush inlay               | Separate STLs (ZIP) |

**For one filament**, the STL merges the base and artwork into one solid. Use millimetres
when importing. STL files do not specify units. The single-color 3MF also records the
dimensions and base color.

**For a multicolor 3MF**, import one assembly and check the part-to-spool mapping
against **Export → Filament slots**. The order is base, text, then accent. An unused
role takes no slot and matching colors share one slot. A flush inlay needs different
filaments in the same layers. Merging an inlay into one STL would produce a blank face.

**For separate STLs**, unzip the download, select the files together and import them
as parts of a single object. Keep their original positions. Each file represents a
different filament. The included `README.txt` lists the names, colors and slot numbers.

## One nozzle and two colors

1. Choose **Raised**. Link the text and accent colors in **Design** to preview a single
   filament change. The name, contact details, pattern, logo and QR all print in the
   same second color.
2. Under **Print → Single-nozzle print**, copy both layer heights from your slicer.
   The first layer can be thicker than the rest. Use fixed layers, no raft, and the flat
   back on the bed. **Fit to layers** adjusts the base and relief to whole layers when
   needed. Check the proposed dimensions before applying them.
3. Export **STL** and slice it as a single object. In the slicer preview, find the first
   layer with the raised artwork. In OrcaSlicer, right-click that layer on the vertical
   slider and add a pause. Re-slice and verify the pause before printing. The STL
   itself stores only the shape.

With a 1.2 mm base, 0.4 mm relief and 0.20 mm for both layer heights,
layers 1–6 form the base. **Pause after layer 6 and before layer 7**. The last solid
layer finishes at Z 1.2 mm, and the raised artwork prints at Z 1.4 and 1.6 mm.
If the base ends between layers, PrintCard marks the pause as an estimate. Use the
actual sliced paths to settle the layer number.

## If letters break or disappear

Open the project, enable **Print → Strengthen text** and match **Outer wall width**
to the value in your slicer. The tested [Creality K1 process](https://github.com/OrcaSlicer/OrcaSlicer/blob/main/resources/profiles/Creality/process/0.20mm%20Standard%20%40Creality%20K1%20%280.4%20nozzle%29.json)
used a 0.4 mm nozzle and 0.42 mm outer walls. Check your own profile, especially if
you use a fork of OrcaSlicer.

Contact details are set near 5 mm and job titles at 5.5 mm, so lowercase letters are
about 2.5 mm tall. Every line shares the height of the card. Five contact rows, a company
and a long name all make the text smaller. If PrintCard warns that text may be too small
to read, remove a contact line, hide the logo or shorten the longest entry. **Design →
Details size** makes the text larger where the card has room.

A finer layer height makes the raised edges smoother but does not make small letters
sharper. Their detail across the card depends on the nozzle and line width. For smaller
text, use a 0.2 mm nozzle and set **Outer wall width** to match.

PrintCard gives fine strokes more material and keeps detached dots and accents apart.
Long titles, company names and contact lines can wrap when they have room. A crowded
layout can reduce the logo to preserve the type size. In IBM Plex Mono, very small
zeros lose their center dot if it would close the opening. Check the preview and
export a fresh STL or 3MF. Previously downloaded models keep their original geometry.

![First raised layer in Classic mode. The original email, job title and contact icons have gaps. The larger, strengthened version has continuous paths.](images/sliced-lettering.png)

These are the toolpaths for layer 7 of the Contour sample, rendered from OrcaSlicer
2.5.3 G-code using the K1 settings above and Classic walls. Both views use the same
scale. The preview shows the width reported by the slicer. It cannot predict how
filament will bond to the previous layer.

- **If Preview shows missing strokes**, try **Quality → Wall generator → Arachne**
  and slice again. If needed, enlarge the details, shorten the line or choose a heavier
  font. Check the openings in letters like “a” and “e” as well as small dots.
- **If Preview looks complete**, use **Print → Export test strip** to try just the
  trouble spot. Pick the name, job title, company or contact block. It keeps the exact
  outlines, base thickness and relief of your card. Print at 100% scale with the same
  filament and settings. If strokes fail only on the printer, check flow and adhesion
  before running a batch.

### Check a sliced file

Slice one raised STL or test strip face up, with no supports or raft. Export plain
`.gcode` from OrcaSlicer, keep the matching project open, then use **Print → Check
sliced G-code**. The reader runs locally and never edits the file or sends commands.
It accepts files up to 16 MB with layer height comments such as `;Z:` or `;Z_HEIGHT:`.

The reader finds the first layer above the continuous base and looks for a pause
before the next extrusion. If the file differs from the editor estimate, use the
layer shown for that file. Move a misplaced pause in your slicer, re-slice and check
the new G-code. Your project settings stay unchanged.

The reader recognizes `PAUSE`, `M600`, `M601`, `M0`, `M1` and `M25`.
Custom macros may go unrecognized. Check that your slicer and printer support the
chosen pause. For a matching card or strip, step through the raised layers to check
for lost strokes. If the lettering no longer matches, you can still zoom in on the
actual paths. Always check the final preview in your slicer.

## Check before a batch

1. Put the smooth back on the bed with the artwork facing up. Check the dimensions
   and choose layer heights that land on the base and relief boundaries.
2. Under **Print → Check fine details**, enter the minimum line width your slicer can
   produce. The highlighted regions are an estimate for a constant-width line. A
   variable-width slicer can behave differently. For engraving, the check examines the
   plastic left between the cuts. For inlay, it checks each filament on the top surface.
3. Review letters, punctuation and logo cutouts in the sliced layers. Verify the filament
   slots or the manual pause.
4. For QR codes, keep the four-cell clear border free of other artwork. Use a dark
   foreground and a light background. On dark stock, PrintCard builds the light field
   around the dark cells. Enlarge a dense code or replace a long vCard with a short URL.
5. Print one sample and check it under real lighting. Scan the QR code and verify the
   destination before printing the rest.

## Estimating material

**Print → Estimate filament** shows length and mass for each spool. Enter the number
of cards, filament diameter and density. The default inputs are 1.75 mm and 1.24 g/cm³.
Use the values for your filament. All colors use the same diameter and density.

PrintCard measures each solid from the cross sections used to write the 3MF. It sums
area × layer thickness by slot, multiplies by quantity and converts the volume into
weight and length. This assumes solid parts. The slicer accounts for infill, brims,
purge volume, prime towers and other process settings.

## Geometry and compatibility

The origin is on the back at z = 0. The front faces +z. The exporter flips the artwork’s
y axis so the text reads correctly from above. The formats share the same coordinates.

- **Raised** adds the relief height to the base wherever artwork is present.
- **Engraved** cuts pockets into the base. The editor offers engraving in single color.
  The lower-level exporter can also color a pocket floor with a layer up to 0.6 mm thick.
- **Flush inlay** fills the top part of the base with the artwork colors. The overall
  thickness stays equal to the base thickness.

The geometry engine applies an even-odd fill to each shape, joins the shapes in each
layer and clips them to the rounded perimeter. Text takes priority where it overlaps
the accent. A 0.01 mm cleanup radius removes features and closes gaps narrower than
about 0.02 mm. Point contacts, such as diagonally touching QR modules, are separated
by a few micrometres. Very small gaps can remain between separate parts.

The 3MF stores core material colors and a Bambu Studio / OrcaSlicer
`Metadata/model_settings.config` with named parts and extruder numbers. Printer and
filament presets stay in your slicer. In OrcaSlicer 2.5.3 the actual colors come from
the loaded spools. We verified assembly import, solid geometry and slicing in this
version. Bambu Studio, PrusaSlicer and Cura have not been verified.

## Developer notes

[The export worker](../src/editor/export.worker.ts) loads the single-threaded
[Manifold](https://github.com/elalish/manifold) WebAssembly module. Vite prebundles
the JavaScript loader and emits a separate WASM asset. Set its URL before the first
geometry request.

```ts
import wasmUrl from 'manifold-3d/manifold.wasm?url'
import { exportPrint, setManifoldWasmUrl } from '../print/export'

setManifoldWasmUrl(wasmUrl)
const bytes = await exportPrint(model, '3mf')
self.postMessage({ bytes }, { transfer: [bytes.buffer] })
```

The app releases native geometry objects after each operation and terminates the
worker after a result or cancellation. Serve the build over HTTP or HTTPS, with
`.wasm` files served as `application/wasm`. Cross-origin isolation is unnecessary.
The Vite warning about `node:module` comes from a Node-only branch in Manifold.

`npm test` checks real file bytes, edge counts, face orientation, material volumes,
relief, inlay, QR contacts and memory cleanup. To run the optional integration tests,
set `ORCA_SLICER` to the executable. For example, on macOS run

```sh
TEST_CATALOG=1 ORCA_SLICER=/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer npm test
```

The tests use temporary OrcaSlicer data directories. They check part assignments and
decode website and vCard QR codes from top-layer paths at three image sizes. With
`TEST_CATALOG=1` they slice all 38 presets, two dense layouts and a test strip in Classic
and Arachne. They also check the Relay template at 0.40, 0.45 and 0.48 mm outer wall
widths. The tests compare the pause calculation with the first raised layer and check
the lettering on every raised layer. Physical results depend on the printer, filament,
settings and lighting.
