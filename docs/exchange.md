# Moving designs between programs

[Open the studio](https://opengemstudio.com/) · [First cut](guide.md) · [How geometry works](model.md) · [Interoperability study](../research/README.md)

## Bring in a cut

1. Use **File → Open project** or drop an individual file on the studio. For a folder, several designs, a DataVue collection or a ZIP, choose **File → Browse folder**. The browser reads the files locally.
2. Open **File → Design details**. Review conversion notes and the original headings. Edit the outline, design date, recommended RI and size ranges or source credits here. These fields appear on the cutting sheet. Suggested ranges are informational.
3. Check **Tools → Size and yield** and **Tools → Material and lighting**. Cutting schedules without physical dimensions start at an 8 mm X width. Meshes without units assume one millimeter per file unit. A valid PSDD girdle diameter sets the shorter horizontal span. When specific gravity is missing, the studio tries a matching material and otherwise uses 2.65. Check the value for your specimen. A missing or unusable RI produces a warning and a preview value.
4. Inspect an asymmetric facet in the crown and pavilion views. **Preferences → GCS index numbering** changes how you read and enter teeth on the pavilion and girdle. The crown teeth stay the same. The setting affects controls, assistant, CSV and cutting sheets. It leaves the solid and the conventions of each export format intact.
5. Check the cutting order with **Tools → Cutting assistant**. Watch for remaining stock faces, extra construction cuts, fractional indices and guide tiers. Keep the source and save the editable project as `.ogs`.

Use **File → Export design** to choose a destination format. The dialog shows conversions that apply to this design. In browsers with local file access you can also use **Save GCS as**.

## Keep the jewelry with the cut

Use **Jewelry → Save .ogs** to preserve the collection and its embedded cuts. Older versions of OpenGemStudio can discard jewelry when resaving. All cutting formats carry the loose stone alone. For an assembled GLB or a metal STL or 3MF, open [Jewelry → Export](jewelry.md#send-a-design). The loose-stone mesh importer expects one convex gemstone. Use the original `.ogs` for editable jewelry.

## What travels with the cut

| File                                               | Read                 | Write | What to expect                                                                                                                                                                            |
| -------------------------------------------------- | -------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenGemStudio `.ogs`                               | Yes                  | Yes   | Versioned JSON with editable tiers, rough, scale, optical settings, embedded lighting, project details, credits and import notices.                                                       |
| Gem Cut Studio `.gcs`                              | Yes                  | Yes   | XML tiers, normals, polygons, instructions, visibility, guides, frosting, index setup, author, headings, date, outline, suggested ranges and basic rendering. Lighting maps are separate. |
| GemCad `.asc`                                      | Yes                  | Yes   | Text schedules with gear sign, reference tooth, symmetry, angle, mast distance, labels, notes, headers, footnotes and RI. Hidden cuts are omitted. Spaces in labels become underscores.   |
| GemCad `.gem`                                      | Yes                  | Yes   | Binary face planes, polygon loops, gear, labels, headers, RI, notes and an optional separate preform. Only surviving faces appear in the finished body.                                   |
| Pleochroma `.psdd`                                 | Yes                  | Yes   | Solved flat cuts, block, girdle diameter, material reference, RI, SG, frosting, notes, outline, attribution and supported crystal axes. The writer uses fixed distances.                  |
| DataVue II `DLIST.DBF` and design `.STO` stores    | Yes                  | —     | A read-only catalog and its embedded GemCad designs. Open any matched record and export the cut individually.                                                                             |
| DataVue `.thb` and `.wmf`, standalone or in `.STO` | Yes                  | —     | Reference views. THB supports rotation. WMF supports solid colors, outlines and simple labels. Neither supplies an editable schedule.                                                     |
| `materials.xml`                                    | Yes                  | Yes   | One material, a personal library or an imported library. The density field controls color strength.                                                                                       |
| `LightingModels/*.png`                             | Yes                  | Yes   | 256 × 256 color lighting discs. Indexed PNG is decoded to RGB. Export uses 8-bit RGB.                                                                                                     |
| ZIP                                                | Yes                  | Yes   | Browse stored or Deflate-compressed collections. Write one GCS design with its custom PNG in a `LightingModels` directory.                                                                |
| OBJ, STL, DXF                                      | Yes                  | Yes   | Closed convex polygonal surfaces can become editable tiers. Export uses millimeters and the original stone axes. Surface files lack cutting instructions and material properties.         |
| PDF, CSV                                           | —                    | Yes   | Vector cutting sheets and tabular instructions. The optical tools also export readings.                                                                                                   |
| PNG, GIF                                           | Lighting images only | Yes   | Rendered images, animations, graph images, spectral comparisons and individual frames.                                                                                                    |

### GCS

A tier angle is polar. A horizontal table is 0°, a girdle is 90° and a flat culet is 180°. The editor instead shows both sides as positive cutting angles from horizontal. When recorded normals disagree with an index angle, the reader favors the geometry and reports the discrepancy. A saved file regenerates the polygon loops. Starting block faces which remain on the stone are made explicit.

Guide and hidden flags survive. Frosting is represented as a finish on each facet, so arbitrary strengths can change. Individual GemCad face names share a tier name here. Source credits are included with the footnotes. XML extensions, physical scale, specific gravity and Pleochroma-only settings can be lost on export. Studio and Daylight have no exact desktop lighting match and become Random. Keep an `.ogs` copy as well.

### GemCad

ASC and GEM use Windows-1252 for legacy text. The export dialog flags unrepresentable characters and overlong GEM fields. GEM output uses at most 127 bytes per text field. The writers join excess lines into the available four header and four footer slots. A GCS heading that coexists with an author can consume another slot. Review credit and license text after a conversion. Never rely on a truncated attribution.

Check **File → Design details** after opening old ASC files. The reader reports trailing NUL bytes and flags text it recovered from a line break immediately after an empty `G` instruction marker. Confirm any recovered note against the original. See the [two observed cases](../research/README.md#two-unusual-instruction-records).

GemCad lacks the studio's visibility and finish controls. Export omits hidden tiers and drops frosting. Repositioning the origin to keep all distances positive may split an asymmetric tier. The signed gear and reference tooth are retained when the gear is unchanged. For an imported GEM with a second body, **Design details → Open embedded preform** opens it independently. Editing the finish cut leaves that original preform alone. **Detach** removes it from this project. Without an embedded body, marking a preform tier lets the GEM writer capture the model through the last marked cut.

### Pleochroma

The open Pleochroma solver resolves supported constraints and relationships before the cut enters the editor. A shaped or shifted starting solid becomes initial cuts when representable. Changes to a solved tier do not recalculate its former dependents. Curved-tool designs are rejected. Keep the original PSDD for relationships, custom spectra, attachments and native settings that are outside the studio model.

Save the preset and axes in **Tools → Pleochroma optics** before exporting if you want them in PSDD. The file carries project RI and specific gravity alongside the material name. Spectral absorption multipliers and environment changes stay in `.ogs`. The studio does not change the cutting RI when you try a crystal.

### Recovering tiers from a surface

Open an [OBJ](https://www.loc.gov/preservation/digital/formats/fdd/fdd000507.shtml), [ASCII STL](https://www.loc.gov/preservation/digital/formats/fdd/fdd000506.shtml), [binary STL](https://www.loc.gov/preservation/digital/formats/fdd/fdd000505.shtml) or ASCII DXF with [3DFACE](https://help.autodesk.com/cloudhelp/2020/ENU/AutoCAD-DXF/files/GUID-747865D5-51F0-45F2-BEFE-9572DBC5B151.htm) or [polyface mesh](https://help.autodesk.com/cloudhelp/2017/ENU/AutoCAD-DXF/files/GUID-96B6288E-F413-46C0-968A-A314171C0AAE.htm) entities. Use one closed convex solid with flat facets and positive Z toward the table. OBJ supports polygon faces, negative references and position/texture/normal indices. The reader ignores shading normals and external materials. A missing face causes the import to stop.

1. Inspect **File → Design details**. It lists the polygon and fitted facet counts, unit assumption, estimated plane discrepancy and any change of origin.
2. Set an actual width or weight in **Tools → Size and yield**. Unknown units are treated as millimeters. DXF drawing units are converted when supported. The desktop test models used a normalized span, so their numeric coordinates alone cannot determine carats.
3. Set the material and gear. A mesh starts at 96 teeth and can contain fractional positions. If a different gear fits, use the gear control and keep fractional positions until the geometry is verified.
4. Check the proposed order in **Tools → Cutting assistant**. Coplanar polygons become a facet and similar plane settings can share a tier. The proposal cannot recover the original order, preform, designer, polish or attribution. Record these separately, check the meets and save a new `.ogs` copy.

The browser rejects open, disconnected or concave models, unsupported geometry and fits that change the surface beyond its numerical tolerance. For scanned or heavily rounded data, export the original solid at higher precision. Keep the source if the exact reference frame or fine subdivisions matter.

## Collections

**Choose folder** scans the selected directory tree. You can also drop a directory in browsers that support folder drops. Hidden subfolders are skipped during a drop. **Select files** also works when a browser lacks directory selection. The first page appears while thumbnails are still being calculated. Search by name, author, diagram number, RI, gear or outline. Change folders, filter by outline or move through pages as the scan runs. The current collection and search survive closing the dialog within this tab. Clearing the collection releases it. The studio only saves opened designs to its recent projects.

On browsers that provide directory handles, **Remember a folder** saves one read-only shortcut in IndexedDB. Only use this on a device you trust. The browser may ask for access each time you click **Reopen**. **Refresh** reads the current files again. **Clear collection** clears the list for this session. **Forget** removes the saved shortcut without changing your files or deleting any opened project copies. Ordinary folder selection and drag-and-drop never save a shortcut.

- For DataVue select the folder or ZIP containing `DLIST.DBF` and matching design stores, such as `GASC*.STO` and `GAUPDATE.STO`. Selecting only the database gives headings with no geometry. Individual design stores work without the index. The **Designs** view draws a new thumbnail from each schedule.
- The reader checks the observed version 1001 directory and can recognize plain GemCad schedules in other uncompressed stores. It looks for the catalog number first. The browser flags inferred links as **Matched by image name**. It carries the catalog source and remarks into the credits, and uses the catalog designer on direct matches while preserving distinct free headings. Check the title and diagram number. Duplicate records and update variants can point to distinct designs.
- Include the `GT*.STO` and `GWMF.STO` stores to see the original illustrations. Choose **Drawings** for the full list or use the picture icon beside a matched design. You can also open a single `.thb` or `.wmf`. Drag a THB to rotate it, or choose **Top**, **Side** or **Bottom**. Integer rounding and different coordinate conventions can make a thumbnail look different from the cut. WMF previews omit pen styles, fills and font selection.
- For WMF drawings, **Stored colors** follows the pen, brush and text selections. Switch to **Outlines** to reveal underlying shapes. Choose **2×** or **4×** and scroll to inspect detail. Font substitution can change label spacing. The viewer only supports the [records observed in the sample](../research/README.md#drawing-and-surface-checks).
- **Open cut** loads the associated schedule. THB links prefer the same filename stem and packed revision time. A WMF can also link through the catalog. If its name alone suggests a single cut the match is marked as inferred. When only a picture is available, the card says **Drawing only**. A shared or placeholder illustration can cover more than one reference. Verify the cut number and attribution independently before using it.
- Folder ratios display the longer horizontal extent divided by the shorter one. The editor and cutting sheet keep the original X and Y axes. A wide freeform's displayed L/W can therefore be the reciprocal of its sheet ratio.
- ZIP import handles standard single-volume archives without encryption. Only relevant entries are read. Nested archives and ZIP64 are outside the reader. If the archive is larger than 128 MB or uses another compression method, extract the files locally and choose the containing folder. The combined expanded entries from selected ZIPs are limited to 128 MB.

## Materials and lights

Open **Tools → Material and lighting → Library → Open materials.xml**. Inspect an entry, add the list to personal presets or export a selected group. Existing presets are kept. Name collisions receive a suffix and identical repeated imports are skipped. Preset storage is local to the browser.

In **Lighting**, use **GCS light** to choose a square RGB or indexed PNG. A custom GCS model is stored by name. Browse a directory containing the designs and a matching `LightingModels` folder, or select the design and its PNG together. An ambiguous or missing match leaves a notice and uses fallback lighting. To share a pair, select **Download design and light ZIP** on the GCS export panel. Unpack it to use the two files separately or browse the ZIP in OpenGemStudio. A panorama exported this way is resampled to a forward hemisphere. Exposure and rotation are baked into the new image. The original panorama stays in `.ogs`.

## Saving and limits

Ordinary open and drop operations create editable copies. With **File → Link local file**, browsers that support writable handles can keep a connection to a chosen `.ogs` or `.gcs` file for this tab. **Save project** then writes the linked format. A linked GCS save shows a conversion review before replacement and offers a full `.ogs` download. If the original bytes have changed on disk, the studio stops the save. Reopen the updated file or use **Save as** for a new copy. Handles are not embedded in projects.

Design inputs are limited to 8 MB, 512 tiers, 1,536 planes and gears from 3 to 512 teeth. Very large notes, embedded images or an additional preform may exceed a destination's limits. Local conversion does not grant redistribution rights. Check a design's terms and included images before sharing.

## Evidence and references

The [study and reproduction steps](../research/README.md) cover the desktop return test, public sample pairs, DataVue directory structure and the difference between a successful read and agreement on geometry. The implementation draws on the [Gem Cut Studio manual](https://www.gemcutstudio.com/app_download/UserManual_v110.pdf#page=58), [GemCad manual](https://gemcad.com/downloads/gemcadman.pdf#page=21), [open Pleochroma formats library](https://github.com/suitable-name/pleochroma/tree/a63830b36430692dd994e10de636cb887f6132b1/crates/pleochroma-formats), [PSDD documentation](https://pleochroma.com/manual/11-saving-and-file-formats.html), [dBASE layout](https://www.promotic.eu/en/pmdoc/Subsystems/Db/dBase/DbfFormat.htm), [Windows Metafile drawing records](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-wmf/cb1d4bfe-bfeb-4348-9e51-ba7f06096808), [PNG standard](https://www.w3.org/TR/2025/REC-png-3-20250624/) and [ZIP specification](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT).
