# OpenGemStudio

[**Open the studio**](https://daeken.github.io/OpenGemStudio/) · [Cut your first brilliant](docs/guide.md) · [Design and optics notes](docs/model.md) · [MIT License](LICENSE)

Design, inspect and proof-cut faceted gemstones in a browser. All geometry, ray tracing and exports run on the device. There is no account, server-side computation, tracking script or paid service to set up.

[![An editable round brilliant rendered in aquamarine alongside the cutting sequence, gear and mast controls](docs/studio.png)](https://daeken.github.io/OpenGemStudio/)

## Try a design

1. Drag the stone to orbit, Shift-drag to roll, or double-click to reset. Pick a facet or a tier in the cutting sequence.
2. Change an angle, depth or index. The preview updates while you work. Choose **Apply changes** to keep it or press **Esc** to cancel.
3. Open **Tools → Cutting assistant** to replay the sequence from a block of rough, one facet or tier at a time.
4. Use **File → Save project** to download a portable `.ogs` file. Drop it on the studio or use **File → Open project** to continue.

For a fresh block choose **File → New design**. Choose from [12 editable examples](docs/designs.png) in **File → Design library**, including a pear, a marquise, a trilliant and a cushion. Open **Help → Studio guide → Cut a round** for a seven-tier exercise that builds a brilliant from a blank cube. In Solid mode, double-click the view for the active side’s gear positions. Enable **View → Render inset** to watch the optics change as you work. Zoom toward a facet with the mouse wheel or a pinch. Pan with the hand tool, Alt-drag or two fingers. On phones, use the bottom tabs to switch between the design, sequence and cut controls. The small model beside the gear rotates independently.

### Work offline

Choose **Help → Download offline app** on the [hosted site](https://daeken.github.io/OpenGemStudio/). Save `OpenGemStudio.html` and open it directly in your browser. The single file contains the studio, workers, fonts and license notices. No installation or network connection is required. Use **Save project** and **Open project** to transfer designs between the hosted and offline copies. Local storage is separate and may be unavailable for local files.

## Workbench

- **Faceting** — Rectangular starting stock, custom gears, symmetrical and arbitrary positions, mirroring, fractional indices, vertex and edge meetpoints, fine adjustment and jump-to-meet.
- **Editing** — Reorder tiers, hide cuts, mark preforms, check the surface area of a facet, frost or polish it, adjust notes and undo or redo applied changes. Rotate or reflect a design, resize the girdle, scale the outline or change tangent ratios independently.
- **Materials** — Choose from 16 presets or set the refractive index, dispersion, RGB or HSL color, clarity, density and specific gravity. Save custom presets. Inspect angle rings, highlight leakage or illuminate the model with a local panorama.
- **Analysis** — Trace a light path and inspect incidence angles, plot performance across two tilt axes, compare a grid of candidate cuts and calculate size, estimated weight and yield.
- **Outputs** — Printable cutting sheets with vector diagrams, CSV, PNG, animated GIF, OBJ, STL and DXF. Select **Print / PDF** and use your browser’s PDF destination for a PDF copy. On a phone, switch between illustrated views above the tier list.

## Project data

Use **File → Make a copy** to explore a variation. **Design library → Recent** holds up to 16 projects in this browser’s local storage when available. From there you can copy, download or remove individual designs. To remove the current one, open another first. If the studio detects that a different tab saved a conflicting edit, it keeps your changes in a separate copy.

Clearing site data or using a private window can remove recovery copies. Download important work as `.ogs` files. The format is [versioned JSON](docs/model.md#project-files). Projects include a reduced copy of any custom lighting panorama you load. To exclude it, choose **Remove panorama** before saving.

OpenGemStudio is an independent implementation informed by the [public Gem Cut Studio documentation](https://gemcutstudio.com/documentation/) and [screenshots](https://gemcutstudio.com/screenshots/). It uses original code and examples. It does not read or write Gem Cut Studio, GemCad or Datavue files. The renderer and analysis are idealized estimates. Verify the diagram, winding and meets before cutting valuable rough.

## Run locally

Use Node.js 22.12 or newer and npm.

```sh
npm ci
npm run dev
```

The development server prints the local URL. To test the generated static site, run `npm run build` and then `npm run preview`.

## Test

```sh
npm test
npm run build
npx playwright install chromium webkit firefox
npm run test:e2e
```

The build includes a strict TypeScript check. The browser suite runs against the compiled site and checks real project round-trips, downloads, optical tools, printing, phone layouts and offline use in Chromium, WebKit and Firefox. The two-finger zoom test uses Chromium’s multitouch driver. Set `STUDIO_URL` to a deployed site ending in a slash to run the browser suite there.

## Host it

Serve the contents of `dist/` over HTTP or HTTPS on a static host. Assets use relative URLs, so the same build can run at the root of a domain or in a subdirectory. The build also creates `dist/OpenGemStudio.html`, a standalone copy for offline use.

For a GitHub fork, `npm run deploy` builds the app and publishes the generated tree to the `gh-pages` branch of **origin**. It uses a temporary Git index and a normal push. Select that branch and the root directory in the repository's [Pages settings](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). Future deployments use the same command.

## License

[MIT](LICENSE). Bundled libraries, icons and fonts retain their [respective licenses](public/THIRD_PARTY_NOTICES.txt). After changing runtime dependencies, check the package list in `scripts/notices.sh` and run `npm run notices`.
