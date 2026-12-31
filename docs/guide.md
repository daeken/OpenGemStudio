# From a cube to a round brilliant

[Open the studio](https://opengemstudio.com/) · [How the model works](model.md) · [Exchange files](exchange.md)

This exercise produces a 73-face model, including 16 girdle facets. The same exercise is available offline in **Help → Studio guide → Cut a round**.

## Start with a blank

1. Choose **File → New design**. Name the project and leave the starting block at 8 × 8 × 8 mm. Choose a 96-tooth gear and press **Create design**.
2. Select **Pavilion**. Set the angle first, then click the large number in the gear to enter the index. Set **Symmetry** to repeat the cut around the stone and leave **Mirror** at zero.
3. Set **Depth** last. Watch the preview in **Solid**. If you see a warning, check the side and the previous tiers.
4. Press **Cut tier**. Choose **New cut** before each subsequent row. On a phone, use the **Cut** tab to return to the controls.

This exercise uses the default clockwise numbering. If you enabled **Edit → Preferences → GCS index numbering**, turn it off for this exercise or subtract each nonzero pavilion and girdle position from the gear size. The two sides face opposite directions. When looking straight at the pavilion, tooth 96 is at the top and indices increase clockwise. Tooth 0 is another name for 96.

| Tier | Side     | Angle | Index | Symmetry |  Depth | Check                                            |
| ---- | -------- | ----: | ----: | -------: | -----: | ------------------------------------------------ |
| P1   | Pavilion |   43° |     3 |       16 |    31% | The base closes at a point.                      |
| G1   | Pavilion |   90° |     3 |       16 |    18% | A belt of 16 vertical faces defines the outline. |
| P2   | Pavilion | 41.5° |    96 |        8 |   Jump | Eight mains meet at the tip.                     |
| C1   | Crown    | 39.5° |     3 |       16 | 37.68% | Leave a narrow band at the girdle.               |
| C2   | Crown    | 34.5° |    96 |        8 |   Jump | The crown mains alternate with the breaks.       |
| C3   | Crown    |   18° |     6 |        8 |   Jump | The stars sit between the mains.                 |
| T    | Crown    |    0° |     — |        — |   Jump | A horizontal table closes the crown.             |

Each **Jump** means a single click starting at zero depth. The slider measures travel from first contact with the current model. The percentages above apply to this exercise. Dimension and offset conventions are in the [geometry notes](model.md#coordinates).

## Inspect and edit

Select P2 in the sequence, then choose the **Pavilion** diagram. The highlighted positions in the ring match the gear. Choose **View → Render inset** to see a separate rendering while editing. Both models rotate independently. On a desktop, press **F** for an expanded view with **Cut controls** and **Add meet** beside the stone.

![The eight pavilion mains in Solid mode with the gear ring and rendering inset](pavilion.png)

- **See a junction up close.** Scroll toward it or spread two fingers. Pan with the hand tool, Alt-drag or a two-finger slide. **Fit to view** recenters the stone.
- **Keep a vertex fixed.** Choose **Add meet** and select a vertex. The depth follows that point when the angle changes. Two distinct points also determine the angle, if the current index allows it. Selecting an edge lets you choose a fraction or a distance from either end.
- **Try a small change.** Choose **Fine** next to the angle. The slider recenters after each drag. Use the arrow keys for individual steps. **Cancel changes** restores the original tier.
- **Join matching cuts.** A new cut with matching side, angle and offset can join an existing tier. Conflicting notes and finishes stay separate. Turn off **Edit → Preferences → Combine matching cuts** to keep repeated settings on separate rows.
- **Fine-tune the slopes.** Choose **Edit → Tangent ratio**. A reference tier lets you enter a target angle. Each **Fine** button narrows a slider to half a percentage point on either side of the current value with 0.001-point steps. Toggle the rainbow button in the render preview to see the change with Pleochroma.
- **Use the whole display.** Choose **View → Enter full screen** in a supported browser. Use **View → Exit full screen** or your browser’s exit command to return to the window. The **F** shortcut expands just the viewport, keeping the studio toolbar.
- **See the cut and render together.** Turn on **View → Split design and render**. Drag the divider, use arrow keys while it is focused, or double-click it to center the panels. Use the chain icon to move both cameras together. Unlink the views to keep the crown image steady while working on the pavilion.
- **Check the cutting order.** Open **Tools → Cutting assistant** and use **Next facet** or **Next tier**. Reordering changes which vertices are present at each step. Watch for an earlier cut that removes a meet you need later.

## Compare optical behavior

Choose **File → Make a copy** to try variations without changing your original. Open **Tools → Material and lighting**. Try changing the refractive index, then choose **Lighting → Highlight leakage** to see where light escapes through the pavilion. Apply the settings you want to compare.

Open **Tools → Tilt performance**. Drag across the plot or use the arrow keys to compare light return and windowing at nearby angles. Repeat along the other axis, especially for elongated cuts. Use the individual table curve switches to look for changes in the table alone. **Tilt GIF** can render one frame for each degree and play the finished images forward and back. Scrub the finished strip and use **Save frame PNG** at an interesting angle. The graph settings carry over to **Tools → Manual optimizer** for the current session.

Use the **Pleochroma** toggle below the tilt controls to measure the whole stone at 41 angles with your saved crystal settings. **Optics** shows brilliance, window, extinction and scintillation. **Angular zones** shows where light returns from. **Fire** and **Doubling** have independent scales. Toggle curves by selecting a value below the plot. Drag to scrub, then pause to see the spectral rendering. The chart and CSV are available when every angle has finished. **Tilt GIF** carries over the renderer, range and axis.

![Pleochroma tilt analysis of a brilliant in aquamarine](spectral-tilt.png)

Open **Tools → Manual optimizer**. The center of the default grid uses the current design. Columns change the tangent of the pavilion angles and rows change the tangent of the crown angles. A value of 110% multiplies the corresponding slope by 1.1. Pick a cell to inspect it, drag a rectangle to narrow the search and select **Apply ratios** to keep a variation. **Undo** restores the earlier design. The lighting and RI controls only affect previews unless you check **Also apply RI and lighting**.

![Manual optimizer showing a grid of crown and pavilion slopes and the selected stone’s tilt performance](optimizer.png)

Turn on the **Pleochroma** button above the grid to use the material and light saved in **Tools → Pleochroma optics**. Start with a 3 × 3 grid. Choose **Grid labels → Window** to find candidates with less light leakage, then compare brilliance and fire. Orbit the large preview to check for darkening at a tilt. The grid readings stay face-up. As soon as the measurements finish, use the chart button beside **Face-up estimates** to download a CSV. The thumbnails can continue rendering in the background. Each row includes the slope factors, crystal setup, six optical readings, angular zones when available and measurement status. Applying ratios leaves the optical setup alone.

Optical results are sampled estimates. Check the model at more than one tilt and inspect the new cutting sequence after changing ratios.

## Compare crystal orientations

1. Set the actual width or weight in **Tools → Size and yield**. A change in physical size changes how much light the stone absorbs.
2. Open **Tools → Pleochroma optics**. Choose **Tanzanite**, **Crown** and **Normal to table**. Leave the light fixed.
3. Wait for the preview or use **Render** at a larger width and sample count. Pin the result using the pin icon below the image. Choose **In table plane** and change **Axis roll**. Drag the divider to compare. The numbers beside the estimates are changes from the pinned view.
4. Use the comparison icon to download both sides of the divider in a single PNG. The ordinary PNG button saves the current view alone. The chart icon downloads a CSV with the pinned and current readings, axes and light settings.
5. Check **Preview in workspace**, then **Save settings** to use the material in the main view. Turn **View → Pleochroma preview** on or off whenever you want. The rainbow button on the split render does the same. Choose the renderer explicitly when exporting a PNG or GIF.

This setup is separate from the RI used by the fast renderer and cutting tools. The project stores the saved spectral settings. The pin and camera comparison last until the dialog closes. For a controlled experiment, keep the camera and lighting the same between runs. The image below compares two materials on one cut.

![Aquamarine beside tanzanite on a round brilliant](pleochroma.png)

Low sample counts can look grainy. Higher counts take longer. Start small, then render a larger image when you have an orientation you like. The image is a model of a representative material. An actual specimen can differ in trace elements, color zoning and inclusions.

## Inspect an existing design

Drop a cut, folder or ZIP on the studio. A triangle beside a design title means that the import left notes. Choose the title to read them. The notes record the original conversion and stay with the project after edits. **File → Browse folder** also lets you choose several files. Search by author, outline, index or diagram number. Choose a card to open an editable copy. **File → Design details** shows import notices and any additional preform. Verify the physical size, material and gear direction before using the measurements.

For a DataVue collection include the index, design stores and any drawing stores. A picture button opens the archived illustration beside its catalog information. Rotate a 3D thumbnail and choose **Open cut** for the actual instructions when available. **Drawings** lists archived pictures, including those without an associated cut.

## Mount the finished stone

Set the physical dimensions in **Tools → Size and yield**. Click **Jewelry** to place the cut in a setting and compare ring, pendant, earring and chain designs. **Collection → Try examples** previews seven options fitted to your stone. **Back to cut studio** returns to the facets. A linked stone updates when you apply a cut. Save the complete collection with **Save .ogs**.

See the [jewelry guide](jewelry.md) for independent accents, measurements, fitted metal and 3D exports.

## Keep and share the result

If you work from a collection, set **Edit → Preferences → Open shortcut** to **Browse folder**. Press **Ctrl+O** or **⌘O** to return to the collection. Where supported, **Remember a folder** stores a read-only shortcut. Select **Reopen** to load it on your next visit.

Choose **File → Save project** or **Export → Project · OGS** to keep an editable copy. Set credits and recommended ranges in **File → Design details**. In **File → Cutting instructions**, edit the notes on a tier and check **Starting block cuts** for a preparation list. Choose Illustrated, Classic or Compact and **Download PDF** for a vector sheet in A4 or Letter. You can also print directly or save the CSV. The sheet reports each plane’s signed offset from the block center in millimeters. Confirm the gear direction, angle precision and meets before using a design at a machine.

To work with Gem Cut Studio, GemCad or Pleochroma, see the [file exchange guide](exchange.md). The **Export** menu also offers a still image, animated GIF and 3D models in millimeters. A custom lighting panorama is embedded in the project at reduced resolution. Remove it in **Material and lighting → Lighting** before sharing if you want to keep the image private.

For other shapes, **File → Design library** opens editable examples. Opening one creates a fresh copy.

![Twelve example designs including a round, a pear, a marquise, a trilliant and a cushion](designs.png)
