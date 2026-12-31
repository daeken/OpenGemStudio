# Geometry and optical model

The [jewelry guide](jewelry.md#how-the-model-works) covers setting geometry, the assembly renderer, the mounted Pleochroma pass and solid checks.

## Coordinates

The block of rough is centered on the origin. X is width, Y is length and positive Z points toward the crown. Each design stores a millimeter scale separately. The zero tooth is displayed as the number of teeth on the gear. Looking directly at the pavilion, zero is at twelve o'clock and indices increase clockwise. The crown view flips the vertical axis. **Edit → Preferences → GCS index numbering** reverses the displayed and entered index on pavilion and vertical girdle cuts. The indicated position is `−i mod G` on those tiers. The geometry and file conversions use the original internal indices.

Each indexed cut retains the half-space `n · p ≤ d`. For an angle `a` from horizontal, tooth position `i` and gear size `G`, let `φ = 2πi / G`. The unit normal is

```text
n = (sin(a) sin(φ), −sin(a) cos(φ), side cos(a))
```

The side factor is +1 for crown and −1 for pavilion. A horizontal table or culet has one plane at zero degrees. Vertical girdles have a 90° angle. A tier shares one angle and one signed perpendicular offset across its indices.

Clipping preserves convex polygons and constructs the cap from the plane intersections. This supports convex flat-facet cuts. Concave cutting, curved facets and scanning irregular rough are outside the model. Intermediate faces can be covered by later cuts. Mark a tier as a preform to preserve it on the sheet after all its faces disappear.

**Depth** runs from the first contact of the cutting pattern toward the opposite supporting plane along the primary normal. It is expressed as a percentage of that span. A meetpoint fixes the offset to `n · p`. A second point requires the normal to be perpendicular to the difference between those points. Some choices are impossible without changing sides or index. Jump candidates exclude vertices already removed by another plane in the same pattern.

Nonuniform scaling uses the inverse transpose of the linear transformation on the plane normals. Tiers split when differences in angle or offset require separate machine settings. Fractional indices preserve positions. Rounding may break meets. Tangent scaling is performed about the mean crown and pavilion junction heights independently. Irregular girdles require visual inspection.

## Size and yield

Volume is the sum of signed tetrahedron volumes from the triangulated boundary. For volume in mm³ and specific gravity SG, the estimated carat weight is `volume × SG / 200`. Yield compares the finished volume with the volume of the original rectangular block. It excludes kerf, inclusions, orientation and handling losses.

The cutting sheet ratios use width W as the denominator. L and H are length and height. T and U describe the table's width and length. P, G and C give pavilion depth, mean girdle thickness and crown height. V/W³ is volume normalized by the cube of width.

## Fast rendering and tilt analysis

For each pixel, the tracer finds the near and far intersections of the viewing ray with the convex solid. It applies Snell's law at the first face and follows the transmitted ray. Internal incidence above the critical angle `asin(1 / RI)` produces total internal reflection. At a transmitting interface the principal ray exits. The rendered image includes approximate surface reflection, Fresnel losses and distance-dependent tint. It does not recursively follow every weak reflected branch. The bounce limit bounds computation.

Still renders with nonzero dispersion trace three refractive indices around the nominal value. Moving previews use a single index and a lower resolution. Studio uses procedural nearby light panels above and below the stone. **Panorama** accepts a local 2∶1 equirectangular JPEG, PNG or WebP up to 16 MB. The viewer is on the positive Z axis of the camera frame. The middle of the image is behind the stone, the left and right edges wrap together at the viewer and the top of the map is up. The sampler uses bilinear interpolation in linear light. Increasing exposure by one stop doubles the incident light before tone mapping. Custom panoramas affect rendering only.

A GCS lighting disc supplies the forward hemisphere. The distance from the center of the 256 × 256 map is `128 sin(tilt)` pixels. The code treats 128 as unit white and samples each channel bilinearly. Directions behind the girdle are unlit. This projection approximates the behavior of the desktop angle rings.

The analytical modes deliberately ignore tint and dispersion. Frost and reduced clarity are approximations. Material presets are illustrative scalar values, with no birefringence or spectral calibration.

Tilt analysis uses parallel rays and counts equal projected areas. Return is the fraction of rays leaving above the horizon through the upper part of the stone outside the head shadow. Cosine weights those returns by the exit direction projected onto the viewing axis. Window counts exits below the horizon or through the pavilion. Head shadow counts rays inside the configured cone. Diffuse or unresolved rays are reported separately. All percentages use samples that hit the stone. The optional table curves restrict this denominator to rays entering through the table. Small facets and narrow peaks can be undersampled. Select higher sample density to check stability.

Representative material values may vary across specimens. Useful references include the International Gem Society's [faceting properties](https://www.gemsociety.org/article/faceting-made-easy-part-1-gemstone-properties/), [aquamarine](https://www.gemsociety.org/article/aquamarine-facet-faceting-information/), [spinel](https://www.gemsociety.org/article/spinel-facet-faceting-information/) and [dispersion](https://www.gemsociety.org/article/gemstone-dispersion/) guides. [Geosciences LibreTexts](https://geo.libretexts.org/Bookshelves/Geology/Gemology/07%3A_Optical_Properties_of_Gemstones/7.16%3A_Dispersion) explains the red and violet wavelengths used for B–G dispersion.

## Pleochroma optics

The [spectral renderer](../optics/src/tracer.rs) runs Pleochroma 0.12.4 in WebAssembly workers. [The adapter](../src/optics/scene.ts) recenters the convex body on the mean of its vertices and maps (x, y, z) to (x, z, −y). It passes each surviving plane and its finish, the camera and the physical scale. The longest span is normalized to two units. The ratio between physical width and model width sets the absorption scale. Each worker accumulates a separate group of rows with the same absolute sample numbering.

- **Project** uses the editing RI, B–G dispersion and three broad absorption values from the RGB color and density. A two-term Cauchy model converts B–G to F–C dispersion. This approximation assumes an isotropic material and omits the fast renderer's clarity effect.
- **Named presets** use the engine's optical data. A uniaxial material has an axis tilt from the table normal and an azimuth from studio −Y toward +X. A biaxial material also has a roll about the principal axis. The engine's default axes apply if orientation is unset. See [crystal axes](https://pleochroma.com/manual/25-crystal-axis.html) and the [model description](https://pleochroma.com/physics.html).
- **Measurements** use Pleochroma's finished-stone routines at the selected yaw and elevation. Brilliance, fire, scintillation, window, extinction, doubling and ASET describe different properties. Their values do not add up to a single percentage. The fast tilt graph uses the separate projected-area test above. Compare results under the same camera, lighting, size and material.

The **Pleochroma** switch in Tilt performance holds the material axes, light, width and geometry fixed and varies only the observer. Forty equal intervals span the negative and positive tilt limits with a face-up observation in the middle. The spectral graph uses whole-stone measurements. Angular zones use the ASET convention. Fire is an energy-weighted dispersion index, and doubling is in arcminutes. A missing measurement leaves a gap in a curve and an empty value in the CSV. Table-only curves belong to the fast projected-area analysis.

**Preview in workspace** requests a spectral pass when the view settles. The studio uses fast shading during movement. Still and animation exports have a separate renderer choice. The spectral environment is independent of the project's panorama. Neither the active camera nor a pinned comparison is stored in the design.

## Project files

An `.ogs` file is UTF-8 JSON with three top-level fields.

| Field     | Meaning                                                                                   |
| --------- | ----------------------------------------------------------------------------------------- |
| `format`  | The string `OpenGemStudio`                                                                |
| `version` | Integer `1`                                                                               |
| `design`  | A design with metadata, gear, rough, scale, ordered tiers, material and rendering options |

When present, `render.panorama` contains `rotation` in degrees, `exposure` in stops and `rgb` as Base64-encoded triplets in row order. An ordinary panorama uses 256 × 128 sRGB samples. A `dome` projection uses 256 × 256 RGB samples and retains its lighting model name. The image travels with the file even when another light is selected. Use **Remove panorama** to omit it. The project excludes local paths, handles and original image metadata.

Optional `details` hold additional headings, source credits and recommended ranges. Individual teeth can carry diagram labels in `named`. Imported designs can have `exchange` information such as the signed gear, reference tooth, preform and conversion notices. The optional `spectrum` stores material, crystal axes, lighting, exposure and absorption separately from the editing RI.

The typed fields live in [types.ts](../src/core/types.ts) and the file reader in [project.ts](../src/core/project.ts). Tier indices are sorted in the half-open interval [0, gear). Offsets are measured from the original origin in geometry units. The reader checks numeric ranges, identifiers and whether the planes enclose a solid. Undo history, uncommitted edits, view orientation and local preferences are outside the project file.

A project supports up to 512 tiers, 1,536 cutting planes and a 512-tooth gear. The 8 MB limit applies to the entire UTF-8 file, including notes, lighting and any embedded preform. The writer can omit indentation near the limit. The studio checks the size before accepting changes. High face counts, large images or long animations can take substantial time on mobile devices.
