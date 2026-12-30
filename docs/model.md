# Geometry and optical model

## Coordinates

The block of rough is centered on the origin. X is width, Y is length and positive Z points toward the crown. Each design stores a millimeter scale separately. The zero tooth is displayed as the number of teeth on the gear. Looking directly at the pavilion, zero is at twelve o'clock and indices increase clockwise. The crown view flips the vertical axis.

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

## Rays

For each pixel, the tracer finds the near and far intersections of the viewing ray with the convex solid. It applies Snell's law at the first face and follows the transmitted ray. Internal incidence above the critical angle `asin(1 / RI)` produces total internal reflection. At a transmitting interface the principal ray exits. The rendered image includes approximate surface reflection, Fresnel losses and distance-dependent tint. It does not recursively follow every weak reflected branch. The bounce limit bounds computation.

Still renders with nonzero dispersion trace three refractive indices around the nominal value. Moving previews use a single index and a lower resolution. Studio uses procedural nearby light panels above and below the stone. **Panorama** accepts a local 2∶1 equirectangular JPEG, PNG or WebP up to 16 MB. The viewer is on the positive Z axis of the camera frame. The middle of the image is behind the stone, the left and right edges wrap together at the viewer and the top of the map is up. The sampler uses bilinear interpolation in linear light. Increasing exposure by one stop doubles the incident light before tone mapping. Custom panoramas affect rendering only.

The analytical modes deliberately ignore tint and dispersion. Frost and reduced clarity are approximations. Material presets are illustrative scalar values, with no birefringence or spectral calibration.

Tilt analysis uses parallel rays and counts equal projected areas. Return is the fraction of rays leaving above the horizon through the upper part of the stone outside the head shadow. Cosine weights those returns by the exit direction projected onto the viewing axis. Window counts exits below the horizon or through the pavilion. Head shadow counts rays inside the configured cone. Diffuse or unresolved rays are reported separately. All percentages use samples that hit the stone. The optional table curves restrict this denominator to rays entering through the table. Small facets and narrow peaks can be undersampled. Select higher sample density to check stability.

Representative material values may vary across specimens. Useful references include the International Gem Society's [faceting properties](https://www.gemsociety.org/article/faceting-made-easy-part-1-gemstone-properties/), [aquamarine](https://www.gemsociety.org/article/aquamarine-facet-faceting-information/) and [spinel](https://www.gemsociety.org/article/spinel-facet-faceting-information/) guides and the [GemSelect dispersion chart](https://www.gemselect.com/gem-info/dispersion-chart.php).

## Project files

An `.ogs` file is UTF-8 JSON with three top-level fields.

| Field     | Meaning                                                                                   |
| --------- | ----------------------------------------------------------------------------------------- |
| `format`  | The string `OpenGemStudio`                                                                |
| `version` | Integer `1`                                                                               |
| `design`  | A design with metadata, gear, rough, scale, ordered tiers, material and rendering options |

When present, `render.panorama` contains `rotation` in degrees, `exposure` in stops and `rgb` as Base64-encoded 256 × 128 sRGB triplets in row order. The fixed-size image travels with the file even when another lighting model is selected. Use **Remove panorama** to omit it. Source filenames, file paths and original image metadata are excluded.

The typed fields live in [types.ts](../src/core/types.ts) and the file reader in [project.ts](../src/core/project.ts). Tier indices are sorted in the half-open interval [0, gear). Offsets are measured from the original origin in geometry units. The reader checks numeric ranges, identifiers and whether the planes enclose a solid. Undo history, uncommitted edits, view orientation and local preferences are outside the project file.

A project supports up to 512 tiers, 1,536 cutting planes and a 512-tooth gear. The input size limit is 8 MB. This allows even the maximum note lengths to round-trip with escaped or non-ASCII text. High face counts, large images or long animations can take substantial time on mobile devices.
