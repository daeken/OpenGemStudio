# How faceting files describe a stone

[Read the paper](OpenGemStudio-interoperability.pdf) · [Measured results](results.json) · [Inputs and digests](samples.json) · [Format guide](../docs/exchange.md)

This directory records a file-level interoperability study for OpenGemStudio 0.2.1. The goal was to reconstruct the same convex body and understand which instructions and optical settings travel with it. The sources are published specifications, open implementations, data files and observations made using the normal controls of Gem Cut Studio 1.1.0 on macOS. We did not inspect the proprietary program's code. Downloaded archives were treated only as data.

The paper distinguishes three kinds of evidence.

- An independent Python reader measures byte boundaries, winding, normal and vertex conventions, catalog links, thumbnail encodings, WMF record lengths and the desktop GEM scale.
- The browser's own geometry and file adapters run under Vitest. A self-consistent writer and reader can share an error. Agreement measures geometry after conversion, without certifying the original interpretation.
- A desktop check compares an asymmetric pear in both directions. A separate comparison uses the displayed ratios and face counts of eleven DataVue records. Only the displayed precision is available for that check.

The Git repository contains code, summary measurements and [our own vector drawing](pear.json). It omits external cuts, collection data, desktop assets and executables. Rights to third-party designs remain with their owners. Use copies you are authorized to access. No external examples are needed to build or use the app.

## Rebuild the paper

Python 3.10+ and ReportLab are sufficient to reproduce the PDF from the recorded measurements. Run all commands here from the repository root. Keep any new inputs and outputs outside the checkout.

```sh
work="$(mktemp -d)"
python3 -m venv "$work/venv"
. "$work/venv/bin/activate"
python -m pip install reportlab==4.4.9
python research/paper.py
```

The script reads `research/results.json`, `research/pear.json` and `research/samples.json`. It writes `research/OpenGemStudio-interoperability.pdf`. The navigation links, diagrams and tables are generated locally. Compare numerical results before changing the accompanying text.

## Run the public sample checks

Use Node and npm as described in [the build instructions](../README.md#run-locally). The checked-in WebAssembly modules let the tests exercise the same readers and solver that ship in the browser. The Python scanner uses only the standard library.

```sh
npm ci
npm test
mkdir -p "$work/samples" "$work/desktop"
python research/audit.py "$work/samples" --fetch > "$work/structure.json"
OGS_SAMPLES="$work/samples" OGS_PROBES="$work/desktop" \
  OGS_SAMPLE_REPORT="$work/sample-results.json" \
  node_modules/.bin/vitest run tests/corpus.test.ts tests/mounts.study.test.ts
```

The optional `--fetch` switch retrieves the 17 individual examples listed at pinned repository commits. Each file's SHA-256 must match. You can instead place those files directly in the sample folder under the listed base names and omit `--fetch`. A different input, a renamed file or additional design files can change the study. Use a fresh directory for each run. `OGS_PROBES` writes twelve **original** design files and can replace existing files of the same name.

[The sample test](../tests/corpus.test.ts) compares four independent GEM and ASC pairs and converts all 17 inputs to GCS, ASC, GEM and PSDD. It recenters each mesh at its bounding box center and divides by its X width. It measures nearest-vertex distance in both directions and relative volume change. It requires distance below 10⁻⁴ widths and relative volume change below 10⁻⁵. This allows rounding in older text exports. There is no search over rotations or reflections.

[The jewelry test](../tests/mounts.study.test.ts) saves and reopens a project for each of the 17 cuts in each of the 27 styles. It compares every vertex of the central stone to the source in local millimeters. After accounting for the shift to the girdle origin, the largest displacement must be below 10⁻⁵ mm. The 459 comparisons check that the cut survives the round trip. Mechanical fit needs separate review.

## Optional desktop checks

1. Open `Arrow.gcs`, `Arrow.asc` and `Arrow.gem` separately in the normal desktop interface. In the crown view, check the pointed end, 61 facets, 18 tiers, 96 teeth, RI 1.67 and L/W 1.163. This is the supplied pear rotated by eight teeth.
2. With `Arrow.gem` open, save a GCS copy and export GEM and ASC files as `StudioRef.gcs`, `StudioRef.gem` and `StudioRef.asc` in `$work/desktop`. Also export OBJ, STL and DXF files named `StudioRef.obj`, `StudioRef.stl` and `StudioRef.dxf` from the same input. Keep the original inputs there.
3. Compare the new files to the source design. The Python scanner also compares every binary plane and vertex loop to the corresponding XML data.

```sh
OGS_SAMPLES="$work/samples" OGS_DESKTOP="$work/desktop" OGS_MESH_DESKTOP=1 \
  OGS_SAMPLE_REPORT="$work/sample-results.json" \
  node_modules/.bin/vitest run tests/corpus.test.ts
python research/audit.py "$work/samples" --desktop "$work/desktop" \
  --illustration "$work/pear.json" --sample-results "$work/sample-results.json" \
  > "$work/desktop-results.json"
```

Omit `OGS_MESH_DESKTOP` to run just the three cutting formats. If present, the three desktop surface exports are also read by the independent Python scanner, which compares the raw points to StudioRef.gcs before normalization. In the TypeScript test, reconstructed surfaces must agree with the original pear to within 10⁻⁴ in normalized vertex distance and relative normalized volume. This checks recovery without supplying the desktop XML to the fitter.

### Material and lighting check

Point `library` to a local directory containing `materials.xml` and the matching `LightingModels` directory. We used the defaults generated by the trial in a clean environment. The browser script uses the compiled offline app, imports the presets and maps through the visible controls and saves to a **new** directory. ElementTree compares the material attributes and Pillow decodes each image independently. No browser network connection is required after building and installing Chromium.

```sh
npm run build
npx playwright install chromium
python -m pip install Pillow==13.0.0
library="/path/to/Gem Cut Studio"
node research/libraries.mjs "$library" "$work/copies"
python research/libraries.py "$library" "$work/copies" > "$work/library-values.json"
```

## Optional collection study

Use a local copy of the exact DataVue II ZIP identified in [the manifest](samples.json). The scanner verifies its digest. The browser tests handle the archive in memory, reading the database, cutting schedules and illustrations. The project does not install anything from it. If you only want to test a collection in the app, use **File → Browse folder**.

```sh
collection="/path/to/Datavue.zip"
python research/audit.py "$work/samples" --datavue "$collection" > "$work/directory-results.json"
OGS_DATAVUE="$collection" OGS_DV_REPORT="$work/dv-result.json" OGS_DV_ROUNDTRIP=1 \
  node_modules/.bin/vitest run tests/datavue.test.ts
OGS_DATAVUE="$collection" OGS_DRAWINGS_REPORT="$work/drawings.json" \
  node_modules/.bin/vitest run tests/drawings.study.test.ts
OGS_DATAVUE="$collection" OGS_SURFACES=1 OGS_SURFACE_REPORT="$work/surfaces.json" \
  node_modules/.bin/vitest run tests/models.study.test.ts
OGS_DATAVUE="$collection" node_modules/.bin/vitest run tests/mounts.study.test.ts
```

The jewelry test cycles through the 27 styles in order, using one style per stored schedule. Across 4,090 schedules the largest measured displacement from the source was below 0.000002 mm. The test also checks that each assembly has finite dimensions and positive stone and metal weight. The archive and all third-party sample files stay outside the app and repository.

The complete run can take tens of minutes. Omit `OGS_DV_ROUNDTRIP` entirely for an import-only check. [The test](../tests/datavue.test.ts) retains each stored schedule including duplicate and update records, collapses duplicate references to a single stored file and records catalog-only entries. For each comparison, every vertex of each normalized body is checked against all of the other body's face planes. Both maximum outward excess and relative volume error must be below 10⁻⁵. Matching vertices along a subdivided edge are unnecessary.

### Two unusual instruction records

`PC15015A.ASC` ends in 35 NUL bytes. The reader counts and discards only a run of NULs at the end of the file. In `PC30105.ASC`, line 8 ends with an empty instruction marker `G` and line 9 contains the words “Temporary centerpoint”. The open ASC reader flagged that line as free text. We interpret it as a continuation of the first tier's instructions. The import warning identifies the line for review.

We decoded all 4,090 raw ASC payloads with the [0.2.0 adapter](https://github.com/daeken/OpenGemStudio/tree/be7f8270c975ccc0178e7a4aa0b585327d18264c/src/optics/bindings) and this revision. The only differences were the two diagnostics and that single tier note. We compared every other field directly, including the original angles, indices and offsets, before building solids. The [adapter](../optics/src/exchange.rs) tries the joined text separately and only copies a note onto an empty slot when the text matches exactly. [Synthetic tests](../tests/exchange.test.ts) cover the repair and a valid record immediately after the marker.

To reproduce the comparison, point `stores` to an uncompressed directory containing the six `GA*.STO` files from the same collection. Use a Git checkout that includes the 0.2.0 commit. The [control](compare-notes.mjs) verifies the old adapter’s digest and runs both readers locally. Its output contains counts and digests.

```sh
node --experimental-strip-types research/compare-notes.mjs "$stores" > "$work/notes.json"
```

### Drawing and surface checks

The browser and the Python audit track the [WMF object table](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-wmf/ea7c8077-111a-451e-8b99-181705f97cf4) independently. Both counted 41,086 solid fills, 20,434 strokes and 744 labels across 192 metafiles. The [viewer](../src/exchange/metafile.ts) maintains drawing order, reuses freed object numbers, treats null pens as invisible, keeps grouped polygons together and ignores the brush for polylines. It reads font size, weight and alignment and uses a local substitute. The counts check [drawing operations](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-wmf/cb1d4bfe-bfeb-4348-9e51-ba7f06096808), leaving font metrics and subpixel differences untested. Coverage extends only to the observed records.

[The drawing study](../tests/drawings.study.test.ts) reads every THB and WMF. For each thumbnail, it finds an ASC with the same stem and packed timestamp. All 4,005 pairs met both conditions. The test checks that the file browser links each THB to a schedule from that revision. Of 192 WMF records, 170 link to a cut. Two of those links rely on a single candidate filename alone and the interface labels them as inferred. A drawing is insufficient evidence for a cut when the name points to more than one file. The fallback for a different collection is the newest same-stem schedule. The comparison uses the largest nearest-neighbor distance in both directions on the integer grid. It compares the complete multiset of undirected edge lists per face, then repeats after removing edges that collapse to one point. The browser's 4,112 previews and 112 inferred links count entries, including variants. The database count of 108 inferred links counts distinct catalog rows.

The octant test in `audit.py` estimates outward orientation relative to the mean of the stored points, excluding slot zero. Its area vector is the sum of consecutive cross products. The component and area thresholds reduce the influence of quantization. The same collection was used to infer and check the rules, so the scores describe this distribution only. The WMF reader covers [selected drawing commands](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-wmf/cb1d4bfe-bfeb-4348-9e51-ba7f06096808). It does not invoke a system metafile viewer.

[The surface study](../tests/models.study.test.ts) exports each reconstructed cut from OpenGemStudio as OBJ, STL and DXF, then reads each mesh as a new design. This test counts refused fits separately and uses the maximum plane excess in X widths and relative physical volume error. The archived schedules are the starting designs for this experiment. The only desktop meshes used are the three pear controls above.

To repeat the visual catalog comparison, open the same `DLIST.DBF` in the desktop DataVue browser. Record the displayed length/width and facet count for outline 43, records 002 through 012. `check_outline` in [audit.py](audit.py) includes the eleven transcribed readings and the corresponding calculated values. Our folder browser uses the longer horizontal extent divided by the shorter one. The studio's cutting sheet preserves the original X and Y directions.

## Assemble the complete measurements

Run this after all optional stages. Inspect differences against the published result. All stored paths in this example are local to the study directory.

```sh
python research/audit.py "$work/samples" --desktop "$work/desktop" \
  --illustration "$work/pear.json" --sample-results "$work/sample-results.json" \
  --datavue "$collection" --collection-results "$work/dv-result.json" \
  --note-control "$work/notes.json" \
  --drawing-results "$work/drawings.json" --surface-results "$work/surfaces.json" \
  --library-results "$work/library-values.json" > "$work/results.json"
diff -u research/results.json "$work/results.json"
```

The scan implements the structures observed in this sample. It deliberately fails on unexpected boundaries, such as a second body following the eighth GEM text field. The product's [full reader](../optics/src/exchange.rs) separately handles embedded preforms. The paper reports observations from one desktop release and one historical collection. Neither result establishes universal format coverage or guarantees that a design is suitable for cutting.
