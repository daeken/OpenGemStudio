# From a cube to a round brilliant

[Open the studio](https://daeken.github.io/OpenGemStudio/) · [How the model works](model.md)

This exercise produces a 73-face model, including 16 girdle facets. The same exercise is available offline in **Help → Studio guide → Cut a round**.

## Start with a blank

1. Choose **File → New design**. Name the project and leave the starting block at 8 × 8 × 8 mm. Choose a 96-tooth gear and press **Create design**.
2. Select **Pavilion**. Set the angle first, then click the large number in the gear to enter the index. Set **Symmetry** to repeat the cut around the stone and leave **Mirror** at zero.
3. Set **Depth** last. Watch the preview in **Solid**. If you see a warning, check the side and the previous tiers.
4. Press **Cut tier**. Choose **New cut** before each subsequent row. On a phone, use the **Cut** tab to return to the controls.

The two sides face opposite directions. When looking straight at the pavilion, tooth 96 is at the top and indices increase clockwise. Tooth 0 is another name for 96.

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
- **Check the cutting order.** Open **Tools → Cutting assistant** and use **Next facet** or **Next tier**. Reordering changes which vertices are present at each step. Watch for an earlier cut that removes a meet you need later.

## Compare optical behavior

Choose **File → Make a copy** to try variations without changing your original. Open **Tools → Material and lighting**. Try changing the refractive index, then choose **Lighting → Highlight leakage** to see where light escapes through the pavilion. Apply the settings you want to compare.

Open **Tools → Tilt performance**. Drag across the plot or use the arrow keys to compare light return and windowing at nearby angles. Repeat along the other axis, especially for elongated cuts. The graph settings carry over to **Tools → Manual optimizer** for the current session.

![Manual optimizer showing a grid of crown and pavilion slopes and the selected stone’s tilt performance](optimizer.png)

The center of the default grid uses the current design. Columns change the tangent of the pavilion angles and rows change the tangent of the crown angles. A value of 110% multiplies the corresponding slope by 1.1. Pick a cell to inspect it, drag a rectangle to narrow the search and select **Apply ratios** to keep a variation. **Undo** restores the earlier design. The lighting and RI controls only affect previews unless you check **Also apply RI and lighting**.

Optical results are sampled estimates. Check the model at more than one tilt and inspect the new cutting sequence after changing ratios.

## Keep and share the result

Choose **File → Save project** or **Export → Project · OGS** to keep an editable copy. Use **File → Cutting instructions** for diagrams, a printable sheet and CSV. The sheet reports each plane’s signed offset from the block center in millimeters. Confirm the gear direction, angle precision and meets before using a design at a machine.

The **Export** menu also offers a still image, animated GIF and 3D models in millimeters. A custom lighting panorama is embedded in the project at reduced resolution. Remove it in **Material and lighting → Lighting** before sharing if you want to keep the image private.

For other shapes, **File → Design library** opens editable examples. Opening one creates a fresh copy.

![Twelve example designs including a round, a pear, a marquise, a trilliant and a cushion](designs.png)
