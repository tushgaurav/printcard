<div align="center">

<img src="public/cardform.svg" width="64" height="64" alt="" />

# Cardform

**Design a business card in the browser. Print it in plastic.**

Cardform turns your name, contact details and logo into a raised, engraved or inlaid
3D-printable card. You get print-ready STL and multicolor 3MF files straight from the page:
no account, no upload, no server.

<img src="docs/images/editor.png" alt="The Cardform editor showing a dark card with raised cream lettering and an orange contour pattern, rendered in 3D" width="100%" />

</div>

---

## Highlights

|                                |                                                                                                                         |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| 🎨 **28 original templates**   | Four collections (Minimal, Geometric, Organic, Bold) across seven layouts. Switch freely; your details carry over.      |
| 🧊 **Live 3D preview**         | Rotate, pinch and zoom a lit, tactile render of the actual relief, or switch to flat view and drag elements into place. |
| 🖨️ **Three finishes**          | **Raised** artwork, **engraved** pockets, or flush **inlay**, in one color or up to three filaments.                    |
| 📦 **Slicer-ready exports**    | Watertight STL, multicolor 3MF with named parts and extruders, or a ZIP with one STL per filament.                      |
| 🔍 **Fine-detail check**       | Highlights strokes on the printable top layer that are thinner than your nozzle's line width before you print.          |
| ✒️ **Real type, not textures** | Text is built from font outlines in ten typefaces, with multilingual shaping for Latin, Greek, Cyrillic and Vietnamese. |
| 🖼️ **Bring your own logo**     | Import PNG, JPEG, WebP or SVG. It's traced into a single printable silhouette, or pick one of 15 built-in marks.        |
| 🔳 **QR codes**                | Link to your website, a vCard or any text, sized in millimetres and kept scannable.                                     |
| 💾 **Projects stay local**     | Cards autosave to your browser with undo/redo, and copies stay separate across tabs.                                    |

## How it works

```
 your details ─▶  template layout  ─▶  font outlines + marks + QR  ─▶  2D shapes (mm)
                                                                          │
       STL · 3MF · parts.zip  ◀──  Manifold (WASM, in a Web Worker)  ◀────┘
```

1. **Compose:** a template places your text, logo, pattern and QR on the card. Everything is
   converted to vector shapes in millimetres using real glyph outlines.
2. **Preview:** the same shapes drive the 3D renderer, so what you see is what gets printed.
3. **Build:** [Manifold](https://github.com/elalish/manifold) runs in a worker, unions and clips
   the artwork, then extrudes it into closed, 2-manifold slabs.
4. **Export:** the meshes are packed into STL, 3MF or a ZIP of per-filament parts, all in one
   shared coordinate frame.

## Getting started

You'll need **Node.js 20.19+ or 22.12+**.

```bash
npm install
npm run dev
```

Then open <http://localhost:5173>. To reach it from another device on your network, run
`npm run dev -- --host 0.0.0.0` and use the **Network** address Vite prints.

### Build for production

```bash
npm run build     # type-check, then bundle to dist/
npm run preview   # serve the production build locally
```

The build uses relative paths, so you can host `dist/` from any static host, including a
subdirectory.

## Printing your card

| Setting       | Default | Notes                                                         |
| ------------- | ------- | ------------------------------------------------------------- |
| Card size     | 85 × 55 | European, US & Canada, Japanese, credit card or square        |
| Corner radius | 3 mm    |                                                               |
| Base          | 1.2 mm  | Thickness of the card itself                                  |
| Relief        | 0.4 mm  | Height above (raised) or depth into (engraved/inlay) the face |

**Which file should I export?**

- **3MF** for multicolor printers. It loads as one object with `Base`, `Text` and `Accent`
  parts already assigned to filament slots 1–3. Load your filaments in that order.
- **STL** for single-color prints, or when your slicer prefers one merged mesh.
- **Parts (ZIP)** when you want to assign colors by hand. You get one STL per filament, all
  aligned to the same origin.

Exports are verified with OrcaSlicer (one object, separate parts per extruder, manifold, slices
with three filaments). Bambu Studio reads the same part and extruder settings. PrusaSlicer and
Cura haven't been tested yet.

> **Tip:** run **Check fine details** in the Print panel before exporting. Anything highlighted is
> thinner than your line width and may disappear or print poorly.

See [docs/printing.md](docs/printing.md) for how the geometry is built and what each format
contains.

## Project structure

```
src/
├── card/         Templates, layout, type shaping, marks, patterns, QR and logo tracing
├── print/        Print model, Manifold geometry, STL/3MF writers and validation
├── viewer/       3D stage, projection, rendering and touch gestures
├── editor/       Editor state, undo history, local projects and the export worker
└── components/   Panels, template browser, export dialog and detail check
public/type/      Bundled fonts (with their licenses)
tests/            Unit, geometry and Playwright end-to-end tests
```

## Testing

```bash
npm test             # unit and geometry tests
npm run typecheck    # TypeScript only
npm run e2e          # Playwright browser tests, including accessibility checks
```

The geometry tests parse real exports back from bytes and check for 2-manifold edges,
outward-facing triangles, volumes, part overlap and inlay depths.

Longer suites are opt-in:

```bash
npm run test:catalog   # every template, rendered and validated
npm run test:layouts   # layout matrix across sizes, content and options

# Also slice exports in OrcaSlicer
ORCA_SLICER=/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer npm test
```

## Built with

[React](https://react.dev) ·
[Vite](https://vite.dev) ·
[Manifold](https://github.com/elalish/manifold) ·
[opentype.js](https://github.com/opentypejs/opentype.js) ·
[qrcode](https://github.com/soldair/node-qrcode) ·
[fflate](https://github.com/101arrowz/fflate) ·
[Radix UI](https://www.radix-ui.com) ·
[Lucide](https://lucide.dev)

Typefaces: DM Sans, Space Grotesk, Fraunces, IBM Plex Mono, Archivo Black, Bodoni Moda, Syne,
Oswald, Lora, Outfit and Noto Sans, under the licenses in [`public/type`](public/type).
