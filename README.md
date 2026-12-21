<div align="center">

<img src="public/printcard.svg" width="64" height="64" alt="" />

# PrintCard

**Design a business card in the browser. Print it in plastic.**

PrintCard turns your name, contact details and logo into a raised, engraved or inlaid
3D-printable card. It creates STL and multicolor 3MF files locally. Your details and
artwork stay in the browser.

<img src="docs/images/editor.png" alt="The PrintCard editor showing a dark card with raised cream lettering and an orange contour pattern, rendered in 3D" width="100%" />

</div>

---

## Highlights

|                           |                                                                                                                         |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **28 original templates** | Four collections (Minimal, Geometric, Organic, Bold) across seven layouts. Your details carry over when you switch.     |
| **Live 3D preview**       | Rotate, pinch and zoom a lit, tactile render of the actual relief, or switch to flat view and drag elements into place. |
| **Three finishes**        | Use raised artwork in either color mode, engraving in single color or flush inlay in multicolor.                        |
| **Slicer-ready exports**  | Watertight STL, multicolor 3MF with named parts and extruders, or a ZIP with one STL per filament.                      |
| **Fine-detail check**     | Highlight narrow areas on the top layer using your slicer’s minimum line width.                                         |
| **Filament estimate**     | Plan a batch by weight and length per spool, with adjustable filament diameter and density.                             |
| **Outlined type**         | Choose from ten name fonts and four fonts for your title and contact details.                                           |
| **Bring your own logo**   | Import PNG, JPEG, WebP or SVG. It's traced into a single printable silhouette, or pick one of 15 built-in marks.        |
| **QR codes**              | Link to your website, a vCard or custom text. Adjust the code size and check contrast and cell size.                    |
| **Projects stay local**   | Cards autosave to your browser with undo/redo, and copies stay separate across tabs.                                    |

## How it works

```
 your details ─▶  template layout  ─▶  font outlines + marks + QR  ─▶  2D shapes (mm)
                                                                          │
       STL · 3MF · parts.zip  ◀──  Manifold (WASM, in a Web Worker)  ◀────┘
```

1. A template places the text, logo, pattern and QR code as vector shapes in millimetres.
2. The same shapes drive the 3D renderer and the flat positioning view.
3. [Manifold](https://github.com/elalish/manifold) combines and clips the artwork in a worker,
   then extrudes it into closed solids.
4. PrintCard packages the meshes into STL, 3MF or a ZIP of aligned parts.

## Getting started

Use **Node.js 20.19 or later in the 20.x line, or 22.12 and above**.

```bash
npm ci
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
subdirectory. Serve the files over HTTP or HTTPS so the browser can load fonts and the print worker.

### Portable and hosted packages

Run `npm run package` to create both versions in `release/`.

- Open `PrintCard.html` in a desktop browser to work offline. This file includes the fonts, renderer and print engine. Save a project backup before moving or renaming it, since local file storage varies between browsers.
- Extract `printcard-site.zip` on a static web host. Keep the assets and type folders beside `index.html`.

### Try a print workflow

Use **Open project file** in the project menu to open a card from [examples](examples/).
Try Contour for three colors, Monogram for engraving, Grove for flush inlay, Signal for
a manual filament change, or Contact for a vCard QR code.

To build the sample pack, install Chromium with `npx playwright install chromium`, then run
`npm run package:samples`. This builds both editor packages and uses the offline editor to
export `release/printcard-samples.zip` with editable projects, previews and print files.
The script checks the exported meshes and decodes the contact QR from the flat PNG.

## Editing a card

- **Content** holds your contact details, logo and QR code. Use **Add field** for a company, location, social handle or custom line.
- **Design** controls the type, artwork and filament colors. Turn on **Keep colors** in the template browser to preserve your palette while trying other layouts.
- **Flat view** lets you drag the name, title, company, logo, contact block and QR code. Align to the guides or hold **Alt / Option** to move freely. Arrow keys nudge by 1 mm, **Alt** by 0.1 mm and **Shift** by 5 mm. Double-click an item or press **Home** to reset its position.
- **3D view** lets you rotate the card. Pinch to zoom or use the zoom controls. Hold **Shift** while dragging to pan.

Open the project menu beside the PrintCard logo to rename, duplicate or switch cards.
Autosave is local to this browser and site. Choose **Save project file** to keep an editable
`.printcard.json` backup. **Open project file** also accepts earlier Cardform backups.
If a line uses a device font, its appearance can change on a different computer. Export a
3MF, STL or outlined SVG to preserve the shapes.

## Printing your card

| Setting       | Default    | Notes                                                          |
| ------------- | ---------- | -------------------------------------------------------------- |
| Card size     | 85 × 55 mm | European, US & Canada, Japanese, credit card, square or custom |
| Corner radius | 3 mm       | Set to 0 for square corners or round them up to 12 mm          |
| Base          | 1.2 mm     | Thickness of the card itself                                   |
| Relief        | 0.4 mm     | Height above (raised) or depth into (engraved/inlay) the face  |

**Which file should I export?**

- **3MF** for multicolor printers. Check the slot list in **Export** against the spools in your slicer. Identical colors share a slot.
- **STL** for a single solid. For a two-color print on a single extruder, link the text and accent colors in **Design**, select **Raised** and switch filament after the base. Flush inlay requires separate parts.
- **Parts (ZIP)** when you want to assign colors by hand. You get one STL per filament, all
  aligned to the same origin.

For images, **Export → Image** offers a studio PNG, a straight-on PNG with transparent corners
and an SVG with lettering converted to paths.

> In **Print**, use **Check fine details** to find strokes and gaps that may disappear. Use
> **Estimate filament** to plan material for a batch. Confirm the layer preview and spool
> assignments in your slicer, then print and scan one sample before making copies.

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
npx playwright install chromium webkit firefox
npm run e2e          # production build in three browser engines, including accessibility checks
```

The geometry tests parse real exports back from bytes and check for 2-manifold edges,
outward-facing triangles, volumes, part overlap and inlay depths.

For the full template and slicer checks, run the optional suites below.

```bash
npm run test:catalog   # every template, rendered and validated
npm run test:layouts   # layout matrix across sizes, content and options

# Verify the assembly and decode QR codes from OrcaSlicer toolpaths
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

The card typefaces include DM Sans, Space Grotesk, Fraunces, IBM Plex Mono, Archivo Black, Bodoni Moda, Syne,
Oswald, Lora, Outfit and Noto Sans, under the licenses in [`public/type`](public/type).
