# OpenGemStudio

[**Open the studio**](https://opengemstudio.com/) · [Jewelry](https://opengemstudio.com/#jewelry) · [First cut](docs/guide.md) · [Supported files](docs/exchange.md) · [Gem Cut Studio comparison](docs/comparison.md) · [Optics and geometry](docs/model.md) · [Interoperability paper](https://opengemstudio.com/interoperability.pdf) · [MIT](LICENSE)

Design faceted gemstones, compare their optical behavior and build jewelry around your cuts in a browser. All geometry, rendering and file conversion run on your device. The app works without an account, server-side processing or a paid service.

[![The OpenGemStudio workbench with cutting sequence, 3D gemstone, diagrams and mast controls](docs/studio.png)](https://opengemstudio.com/)

## Try a design

1. Drag the stone to orbit. Shift-drag to roll, pinch or scroll to zoom, and double-click to reset. Pick a facet or select a tier in the cutting sequence.
2. Change an angle, depth or index. Choose **Apply changes** to keep the preview, or **Cancel changes** to restore the tier. **View → Split design and render** shows the cutting model and its optical preview together.
3. Open **Tools → Cutting assistant** to replay the sequence from the starting block, one facet or tier at a time.
4. Choose **File → Cutting instructions** to add cutting notes, download an A4 or Letter PDF, print a sheet or export CSV.
5. Choose **File → Save project** to keep an editable `.ogs` copy. Drop it on the app or use **File → Open project** to resume.

Start a blank in **File → New design**. **File → Design library** includes [12 examples](docs/designs.png) such as a pear, marquise, trilliant and cushion. **Help → Studio guide → Cut a round** walks through seven tiers from a blank cube. On a phone, use the bottom tabs to switch between the view, sequence and controls.

## Design jewelry

Choose [**Jewelry**](https://opengemstudio.com/#jewelry) to mount the current cut at its physical size. Try a three-stone ring, a pair of hoops or a necklace with several rows of draped chain. The studio includes **27 styles** across rings, pendants, earrings, bracelets, anklets, bangles and necklaces.

[![Tidepool, a three-stone ring with an octagonal emerald and two cushion accents, in the jewelry editor](docs/jewelry.png)](https://opengemstudio.com/#jewelry)

Open **Collection → Try examples** to see the same stone in seven pieces. Pick one to change its size, metal, setting, layout or individual stones. Use **Details → Inspect fitted metal** to examine seats and connections. Save the complete project as `.ogs`. Export images, design sheets, stone lists, a GLB scene or metal geometry. These are concept designs that need a jeweler’s review before fabrication.

[Jewelry guide](docs/jewelry.md) · [See the Lagoon collection (PDF)](https://opengemstudio.com/Lagoon.pdf) · [Download the editable set (OGS)](https://opengemstudio.com/Lagoon.ogs)

## Explore pleochroism

**Tools → Pleochroma optics** runs [Pleochroma](https://github.com/suitable-name/pleochroma) in WebAssembly. Choose from 40 materials and 13 lighting environments, vary absorption and orient the crystal axes. Pin a rendering, change one setting, then slide the divider across the stone. Save the comparison PNG or download both sets of optical estimates as CSV.

[![A pinned aquamarine on the left and tanzanite on the right, rendered at 384 pixels and 96 samples per pixel](docs/pleochroma.png)](docs/guide.md#compare-crystal-orientations)

Try **Tools → Tilt performance → Pleochroma** to see how the same stone performs at 41 angles. Drag across the [graph](docs/spectral-tilt.png) to inspect a view, compare angular zones, or download the readings as CSV.

In **Tools → Manual optimizer**, switch on **Pleochroma** to compare up to 81 sets of angles under the same crystal orientation and lighting. Label the stones by brilliance, windowing, extinction, fire, scintillation or doubling. The chart button exports the full grid as CSV.

**Preview in workspace** uses the saved setup in the main render, split view and inset. The live preview switches to fast shading during movement. The image and GIF exporters let you choose the renderer. Spectral rendering uses CPU workers and can take minutes at high sample counts. These tools give sampled estimates. Inspect the actual rough and verify the winding and meets before cutting.

## Open and share files

| Task                                                           | Where to start                                                         |
| -------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Read or write GCS, GemCad ASC, GemCad GEM or Pleochroma PSDD   | **File → Open project** and **File → Export design**                   |
| Reconstruct a closed convex OBJ, STL or DXF as editable facets | **File → Open project**, then **Design details** to review assumptions |
| Search a local folder, ZIP or DataVue II collection            | **File → Browse folder**                                               |
| View a DataVue thumbnail or line drawing                       | **File → Browse folder → Drawings** or drop a `.thb` or `.wmf` file    |
| Import or export `materials.xml` and lighting PNGs             | **Tools → Material and lighting**                                      |
| Save a GCS design with its custom light                        | **File → Export design → .gcs → Download design and light ZIP**        |
| Export models, images and animations                           | **Export** offers OBJ, STL, DXF, PNG and GIF                           |
| Export jewelry PNG, PDF, CSV, GLB, STL or 3MF                  | **Jewelry → Export**                                                   |
| Transfer every editable project setting                        | **Export → Project · OGS**                                             |

Keep the original when converting. A mesh has no cutting order, so reconstructed tiers are estimates. DataVue is read-only. PSDD relationships become fixed cuts. GemCad omits some finish and visibility information. Read the [format guide and loss table](docs/exchange.md) before exchanging a working design.

The [interoperability study](research/README.md) covers public samples, a desktop return test and a DataVue II collection. It includes an independent file scanner, the STO directory and THB polygon layouts, measurements of the GEM scale convention and an independent comparison of six desktop exports. The repository excludes external designs and proprietary software.

## Work offline

On the [hosted site](https://opengemstudio.com/), choose **Help → Download offline app**. Open the saved `OpenGemStudio.html` directly in your browser. The single file includes both studios, all four WebAssembly modules, workers, fonts, the research paper and license notices. The offline copy can open a design, render a crystal, browse a collection, fit metal around a cut and generate a PDF with no network connection.

Use **Export → Project · OGS** to move work between the hosted and offline copies. Each has separate local storage. If you used the former GitHub Pages address, export projects from an open tab there before refreshing and open the `.ogs` files on opengemstudio.com. Some browsers disable storage for local files. **Design library → Recent** keeps up to 16 recovery copies when storage is available. If another tab saves a conflicting edit, the studio keeps your changes in a separate copy. Download important projects before clearing site data or leaving a private session.

## Workbench

- **Faceting.** Rectangular stock, custom gears, repeating or arbitrary indices, mirroring, fractional teeth, meetpoints on vertices and edges, fine adjustment and jump-to-meet.
- **Editing.** Combine compatible cuts, reorder and hide tiers, mark preforms, inspect facet area, frost individual faces and undo or redo edits. Rotate, reflect, resize the girdle, scale the outline or adjust crown and pavilion tangent ratios independently.
- **Lighting and analysis.** Use 16 editable studio presets, personal materials, custom panoramas and lighting discs. Trace light paths, inspect incidence angles, plot tilt on both axes, compare a grid of candidate cuts and calculate weight and yield.
- **Instructions.** Use clockwise or GCS pavilion numbering, include starting stock, add attribution and recommendations and choose an Illustrated, Classic or Compact layout with labeled vector diagrams.

## Run locally

Use Node.js 22.12 or newer and npm.

```sh
npm ci
npm run dev
```

The server prints the local URL. For a production build use `npm run build` followed by `npm run preview`.

## Test

```sh
npm test
npm run build
npx playwright install chromium webkit firefox
npm run test:e2e
```

The build runs a strict TypeScript check. The browser suite exercises editing, file round trips, downloads, optical tools, printing, phone layouts and offline use in Chromium, WebKit and Firefox. The multitouch test uses Chromium's input driver. Local file handles use an in-memory stand-in so tests never overwrite personal files. Set `STUDIO_URL` to a deployed site ending in a slash to test it. [Optional larger studies](research/README.md) run separately.

### Rebuild the jewelry renderer

The [jewelry preview engine](jewelry-renderer/lib.rs) uses the Rust standard library. The compiled [WebAssembly module](src/jewelry/jewelry_bg.wasm) is checked in. To rebuild it after changing Rust code, use the same toolchain and target as the optical modules.

```sh
rustup toolchain install 1.100.1 --profile minimal --target wasm32-unknown-unknown
RUSTUP_TOOLCHAIN=1.100.1 npm run jewelry
npm test
```

[Manifold](https://manifoldcad.org/) provides solid operations in a separate worker. The tests include all default styles, checks for open mesh edges, static interference tests, print layouts and offline downloads.

### Rebuild the optical modules

The two modules in [src/optics/bindings](src/optics/bindings) are checked in, so Rust is optional for a normal web build. The main module contains the spectral engine and legacy readers. The second includes the PSDD solver and loads on demand. To rebuild from [the Rust adapter](optics/src) we used Rust 1.100.1, the locked dependencies and wasm-bindgen 0.2.131.

```sh
rustup toolchain install 1.100.1 --profile minimal --target wasm32-unknown-unknown
export RUSTUP_TOOLCHAIN=1.100.1
cargo install wasm-bindgen-cli --version 0.2.131 --locked
npm run optics
npm test
npm run build
```

The module build also updates third-party notices. Rebuild and commit the generated bindings with any changes to the adapter or lockfile.

## Host it

Serve `dist/` over HTTPS using any static host. Relative asset URLs work at a domain root or in a subdirectory. The build includes the standalone HTML and the [research paper](research/OpenGemStudio-interoperability.pdf).

The hosted build includes a home-screen icon and a web app manifest. Look for **Add to Home Screen** or **Install** in supported browsers. Opening the installed site still needs a connection. For disconnected use, [save the offline app](#work-offline). To regenerate the icons after changing `public/gem.svg`, run `npm run icons` with Playwright Chromium installed.

For a share preview and a canonical link, set `OGS_SITE_URL` to the full public HTTPS directory, including its trailing slash. The production site uses `OGS_SITE_URL=https://opengemstudio.com/ npm run deploy`. Leave it unset to build without a fixed public URL.

For a GitHub fork, `npm run deploy` builds the app and pushes the generated tree to the `gh-pages` branch of **origin**. Select that branch and the root directory in [Pages settings](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). Future deployments use the same command. The publisher preserves the `CNAME` created by Pages settings on that branch. A fork can use its own domain without editing the app.

## License and acknowledgments

OpenGemStudio is an independent MIT-licensed project informed by [Gem Cut Studio's public documentation](https://gemcutstudio.com/documentation/), [screenshots](https://gemcutstudio.com/screenshots/), open implementations and file-level experiments. It has no affiliation with the original application. [Pleochroma](https://github.com/suitable-name/pleochroma) supplies the spectral renderer, format readers and PSDD solver. The studio includes original examples and conversion code.

[MIT license](LICENSE). Libraries, icons and fonts retain their [respective licenses](public/THIRD_PARTY_NOTICES.txt). When changing runtime dependencies, check the list in `scripts/notices.sh` and run `npm run notices`.
