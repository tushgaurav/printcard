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

**For a manual color change**, choose different colors for the base and the linked
artwork. Add a filament change in your slicer immediately before the first raised layer.
With a 1.2 mm base and uniform 0.2 mm layers, including the first layer, the base occupies
layers 1–6. Change filament before layer 7. Check the layer preview if the first layer is
thicker or the slicer uses variable layer heights.

**For a multicolor 3MF**, import one assembly and check the part-to-spool mapping
against **Export → Filament slots**. The order is base, text, then accent. An unused
role takes no slot and matching colors share one slot. A flush inlay needs different
filaments in the same layers. Merging an inlay into one STL would produce a blank face.

**For separate STLs**, unzip the download, select the files together and import them
as parts of a single object. Keep their original positions. Each file represents a
different filament. The included `README.txt` lists the names, colors and slot numbers.

## Check before a batch

1. Put the smooth back on the bed with the artwork facing up. Check the dimensions
   and choose layer heights that land on the base and relief boundaries.
2. Under **Print → Check fine details**, enter the minimum line width your slicer can
   produce. The highlighted regions are an estimate for a constant-width line. A
   variable-width slicer can behave differently. For engraving, the check examines the
   plastic left between the cuts. For inlay, it checks each filament on the top surface.
3. Review letters, punctuation and logo cutouts in the sliced layers. Enlarge small
   text, shorten a line, or try **Outfit Bold** for the details. If strokes still vanish,
   try a finer nozzle and re-slice.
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
ORCA_SLICER=/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer npm test
```

The tests use temporary OrcaSlicer data directories. They check part assignments,
slice website and vCard samples with a 0.4 mm nozzle and 0.2 mm layers, then decode
the top-layer paths at three image sizes. These checks cover the digital files.
Physical results still depend on the printer, filament, settings and lighting.
