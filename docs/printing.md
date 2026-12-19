# Print export

`src/print/export.ts` turns a `PrintModel` (`src/print/model.ts`) into printable files in the
browser. Geometry is built with [Manifold](https://github.com/elalish/manifold) (`manifold-3d`
4.x, WASM): 2D boolean/offset work on cross-sections, then extrusion into slabs, so every
output is a closed, outward-facing, 2-manifold mesh in millimetres.

```ts
exportPrint(model: PrintModel, format: 'stl' | '3mf' | 'parts'): Promise<Uint8Array>
printFileName(model, format)   // "jane-doe.3mf", "jane-doe-parts.zip"
PRINT_MIME[format]             // model/stl, model/3mf, application/zip
setManifoldWasmUrl(url)        // where manifold.wasm is served (call once, before exporting)
PrintExportError               // thrown for invalid input; message is user-presentable
```

| format  | single color          | multicolor                                                      |
| ------- | --------------------- | --------------------------------------------------------------- |
| `stl`   | one merged binary STL | merged solid for raised/engraved; inlay throws (would be blank) |
| `3mf`   | one mesh object       | one object made of `Base` / `Text` / `Accent` parts             |
| `parts` | ZIP with one STL      | ZIP: one STL per filament color + README, all in one frame      |

Inlay requires `mode: 'multi'`. Identical colors share a filament: in 3MF they share a material
and extruder; in `parts` their geometry is merged into one STL.

## Geometry

- Frame: card bottom on z = 0, front face +z, x/y from the model with y flipped so the print
  reads correctly from above. All formats and part files share this frame.
- Raised: base slab `thickness`, art `relief` on top. Engraved: pockets `relief` deep.
  Engraved multicolor: the pocket floor is a `min(0.6, (thickness − relief) / 2)` mm ink layer.
  Inlay: ink fills the top `relief`, flush with the front.
- Art is even-odd per shape, unioned within a layer, clipped to the rounded card. Text wins
  where text and accent overlap (accent is cut around the text).
- Noise tolerance (`SLIVER = 0.01` mm): gaps and features thinner than 0.02 mm are closed or
  dropped, art within 0.02 mm of the card edge snaps to it, shapes touching at a single point
  (diagonal QR modules) are separated by ~8 µm, convex art corners get a 10 µm radius. The card
  outline itself is never re-rounded, so stacked slabs share exact edge vertices.
- 3MF parts may have µm-wide voids between them where the cleanup separated regions; merging a
  filament's parts (`parts` ZIP, merged STL) closes them.

## 3MF and slicers

Core-spec 3MF: `<basematerials>` with display colors, mesh objects per part, and one build item
whose object is an assembly of `<components>`. `Metadata/model_settings.config` (Bambu
Studio / OrcaSlicer) names each part and sets `extruder = filament index` (base 1, then text,
accent, skipping shared colors).

Verified with OrcaSlicer 2.5.3 CLI: loads as one object with parts Base/Text/Accent on
extruders 1/2/3, `manifold = yes`, and slices with three filaments. Orca does not read
`basematerials` colors, and the 3MF deliberately carries no printer/filament presets, so the
actual colors come from the filaments loaded in slots 1–3. PrusaSlicer and Cura were not tested.

## Vite worker

```ts
// print.worker.ts
import wasmUrl from 'manifold-3d/manifold.wasm?url'
import { exportPrint, setManifoldWasmUrl } from '../print/export'

setManifoldWasmUrl(wasmUrl)
self.onmessage = async ({ data }) => {
  const bytes = await exportPrint(data.model, data.format)
  self.postMessage(bytes, [bytes.buffer])
}
```

- `vite.config`: `worker: { format: 'es' }`; `optimizeDeps: { exclude: ['manifold-3d'] }` keeps
  the dev server from pre-bundling the Emscripten loader.
- `vite build` (8.4) warns that `node:module` is externalized for the browser; that branch only
  runs under Node and the warning is harmless. Output: one ~600 KB `.wasm` asset (~230 KB gzip).
- The WASM build is single-threaded: no COOP/COEP headers needed.
- Every Manifold/CrossSection object is freed after each export; the module (≈16 MB heap) stays
  loaded in the worker for the next export. First export pays ~50 ms of WASM start-up; typical
  cards then take 30–150 ms.

## Tests

`npm test` runs `tests/print.test.ts`: real exports parsed back from bytes (STL weld, 3MF XML,
ZIP), checked for 2-manifold edges, zero-area triangles, per-triangle outward orientation
(winding numbers), volumes, part overlap, flush/inlay depths, QR corner contacts, sliver
removal, timing, and WASM heap growth across repeated exports.

`ORCA_SLICER=/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer npm test` also runs
`tests/printOrca.test.ts`, which loads exports in OrcaSlicer and checks parts, extruders and
manifoldness.
