import { JewelryGuide } from '../jewelry/ui/Guide'
import { useState } from 'react'
import { BookOpen, ExternalLink, Code2, Keyboard } from 'lucide-react'
import { Dialog } from './controls'
import type { ToolProps } from './Projects'

const repository = 'https://github.com/daeken/OpenGemStudio'
const sections = [
  [
    'Your first cut',
    <>
      <p>
        Open a design in <b>File → Design library</b> or choose <b>New design</b> to start from a
        block of rough.
      </p>
      <ol>
        <li>
          Select <b>New cut</b> if a tier is selected. Set the side to <b>Pavilion</b>.
        </li>
        <li>
          On a 96-tooth gear, choose index <b>3</b>, symmetry <b>16</b>, mirror <b>0</b> and angle{' '}
          <b>43°</b>.
        </li>
        <li>
          On a fresh cube, try <b>31% depth</b> and watch the flat base disappear. Inspect the tip
          by dragging the stone or selecting the pavilion diagram.
        </li>
        <li>
          Choose <b>Cut tier</b>. Add a second cut at <b>90°</b> with the same indices to form a
          girdle. Set depth to <b>18%</b>. See <b>Cut a round</b> to finish the stone.
        </li>
      </ol>
      <p>
        Adjusting a control previews your change. Apply changes to keep it, or press the reset arrow
        to cancel. Select <b>Fine</b> for a narrow range that recenters after you drag. Scroll over
        a slider to step up or down. A hidden or fully cut-away tier appears dimmed.
      </p>
    </>,
  ],
  [
    'Cut a round',
    <>
      <p>
        Choose <b>New design</b> with a cubic block and a 96-tooth gear. Set mirror to zero. Click
        the gear’s center to enter an index. For each row, enter the angle and pattern, set depth
        last, then press <b>Cut tier</b>.
      </p>
      <table className="recipe">
        <thead>
          <tr>
            <th>Tier</th>
            <th>Index</th>
            <th>Symmetry</th>
            <th>Angle</th>
            <th>Depth</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>P1</td>
            <td>3</td>
            <td>16</td>
            <td>43°</td>
            <td>31%</td>
          </tr>
          <tr>
            <td>G1</td>
            <td>3</td>
            <td>16</td>
            <td>90°</td>
            <td>18%</td>
          </tr>
          <tr>
            <td>P2</td>
            <td>96</td>
            <td>8</td>
            <td>41.5°</td>
            <td>Jump</td>
          </tr>
          <tr>
            <td>C1</td>
            <td>3</td>
            <td>16</td>
            <td>39.5°</td>
            <td>37.68%</td>
          </tr>
          <tr>
            <td>C2</td>
            <td>96</td>
            <td>8</td>
            <td>34.5°</td>
            <td>Jump</td>
          </tr>
          <tr>
            <td>C3</td>
            <td>6</td>
            <td>8</td>
            <td>18°</td>
            <td>Jump</td>
          </tr>
          <tr>
            <td>T</td>
            <td>—</td>
            <td>—</td>
            <td>0°</td>
            <td>Jump</td>
          </tr>
        </tbody>
      </table>
      <p>
        Choose <b>New cut</b> between rows. Keep <b>Pavilion</b> selected through P2 and switch to{' '}
        <b>Crown</b> for C1 through T. Each <b>Jump</b> means one click from zero depth.
      </p>
      <p>
        The finished brilliant has 73 faces, including 16 girdle facets. Open{' '}
        <b>Cutting assistant</b> to replay the sequence. These depths are specific to this model in
        OpenGemStudio.
      </p>
    </>,
  ],
  [
    'Indices and meets',
    <>
      <p>
        <b>Index</b> selects the first position. Drag the gear or click its center number to type.
        Symmetry repeats the position around the gear. A mirror of 2 puts a pair two teeth on either
        side of every position.
      </p>
      <p>
        Use the keyboard icon for custom positions. The top tooth on the pavilion is the last number
        of the gear, equivalent to zero. The standard pavilion numbers increase clockwise. Enable
        <b> GCS index numbering</b> in Preferences to reverse the pavilion and girdle teeth on the
        dial, in typed lists and on the sheet. Check your machine’s winding.
      </p>
      <p>
        <b>Depth</b> measures travel inward from first contact as a percentage of the stock span
        projected on the primary cut normal. This percentage changes with the surrounding geometry.
        The stored plane offset is absolute.
      </p>
      <p>
        <b>Jump</b> advances to the next surviving vertex. Use <b>Lock meet</b> there, or{' '}
        <b>Add meet</b> to pick a visible vertex or a point on an edge. Switch <b>Front only</b> to{' '}
        <b>All sides</b> to reach the back. Drag the edge dialog by its title. Enter a percentage
        from A to B or a distance from either end. One point locks depth, two lock angle as well.
        Change the index if a symmetric cut would remove the meet.
      </p>
      <p>
        The primary plane follows the base index, plus the mirror offset if used. For a custom list,
        it follows the first entry.
      </p>
    </>,
  ],
  [
    'Working in 3D',
    <>
      <p>
        Drag to orbit, Shift-drag to roll and scroll or pinch to zoom toward a facet. When zoomed
        in, choose <b>Pan view</b>, Alt-drag or move two fingers together to pan. <b>Fit to view</b>{' '}
        recenters the stone. Double-click to reset the render, or to look straight at the active
        cutting side in Solid and Wireframe modes. Select a diagram to inspect it in Solid mode.
      </p>
      <p>
        Face-on views show gear positions around the stone. The highlighted ticks track the current
        tier. Use <b>View → Render inset</b> to keep a second, independently rotatable rendering
        visible while you cut. Choose <b>View → Split design and render</b> for a larger comparison.
        Drag the divider to resize. Rotate each view separately or use <b>Link cameras</b>.
      </p>
      <p>
        Pick a facet to select its tier. Its surface area and individual polish, frost and delete
        tools appear beside the cut actions, or over the stone in expanded view. The tier menu lets
        you move or hide a whole tier and mark preforms.
      </p>
      <p>
        Use <b>Cutting assistant</b> to replay the sequence from the original block. Moving tiers
        affects the sequence of available meets. The final shape uses the intersection of all
        enabled cutting planes. With <b>Combine matching cuts</b> on, a new cut at an existing angle
        and plane offset can join that tier. Conflicting notes or finishes stay separate.
      </p>
    </>,
  ],
  [
    'Optics and sizing',
    <>
      <p>
        Select the material name to adjust refractive index, dispersion, clarity, density and
        lighting. Choose <b>HSL</b> or <b>RGB</b> to adjust each color channel. Save a named preset
        with the bookmark button. <b>Studio</b> uses light panels around the gem. Use the window
        highlight or analytical lighting to find leakage.
      </p>
      <p>
        In <b>Lighting</b>, choose <b>Load panorama</b> for a 2∶1 equirectangular JPEG, PNG or WebP.
        Turn the environment with <b>Light rotation</b> and adjust exposure. A small copy stays in
        the project even if you change lighting. Choose <b>Remove panorama</b> before sharing to
        exclude it.
      </p>
      <p>
        <b>Light paths</b> follows a ray from the viewer. <b>Tilt performance</b> samples an
        orthographic view over a range of angles. <b>Manual optimizer</b> previews new combinations
        of crown and pavilion slopes. Drag across the grid to refine a region. The graph follows
        your tilt settings. Drag it or use arrow keys to inspect the selected stone from different
        angles.
      </p>
      <p>
        In <b>Tilt performance</b>, toggle <b>Pleochroma</b> to measure 41 views with the current
        crystal settings. Compare <b>Optics</b>, <b>Angular zones</b>, <b>Fire</b> and
        <b> Doubling</b>. Drag the graph to inspect an angle. The CSV includes every view.
      </p>
      <p>
        Turn on <b>Pleochroma</b> above the grid to compare cuts in the same crystal and light. Pick
        a measurement under <b>Grid labels</b>. The chart button can export the readings while the
        images finish rendering. For a smaller change, use <b>Edit → Tangent ratio</b>, choose{' '}
        <b>Fine</b> and toggle the rainbow button on the preview.
      </p>
      <p>
        <b>Size and yield</b> scales the whole design using any dimension or weight. Estimates
        assume a homogeneous material and rectangular starting block. The fast viewport treats the
        material as isotropic. Use <b>Pleochroma optics</b> to study birefringence.
      </p>
    </>,
  ],
  [
    'Pleochroma optics',
    <>
      <p>
        Open <b>Tools → Pleochroma optics</b> and choose <b>Tanzanite</b>. Set the axis
        <b> Normal to table</b>. After the first render, pin it, choose <b>In table plane</b> and
        drag the divider. Tilt, azimuth and axis roll control a biaxial crystal’s orientation. The
        camera moves independently.
      </p>
      <p>
        Enter the real size in <b>Size and yield</b> to compare absorption. The <b>Project</b>
        material approximates your scalar refractive index, dispersion and RGB color. The named
        materials use Pleochroma’s own optical data. Choose a light, change exposure, or orbit the
        stone. The numbers are sampled estimates.
      </p>
      <p>
        Increase output width and samples, then choose <b>Render</b>. Large images can take several
        minutes on a CPU. Stop and try a smaller size if needed. Download the current image or the
        split comparison as PNG. With a pin, the CSV includes both sets of measurements.
      </p>
      <p>
        Check <b>Preview in workspace</b> and choose <b>Save settings</b> to render with Pleochroma
        in the main view, split view or inset. During movement the studio uses fast shading. Toggle{' '}
        <b>View → Pleochroma preview</b> at any time. Your editing material stays unchanged. Pick
        the renderer separately when exporting PNG or GIF.
      </p>
    </>,
  ],
  ['Jewelry design', <JewelryGuide />],
  [
    'Design exchange',
    <>
      <p>
        Open or drop a <b>.gcs</b>, <b>.asc</b>, <b>.gem</b> or <b>.psdd</b> file to edit a copy.
        Check <b>File → Design details</b> for conversion notes, credits or an embedded GEM preform.
        Most cutting schedules open at 8 mm width. Check size, specific gravity, refractive index,
        winding and meets before cutting.
      </p>
      <p>
        You can also open a closed, convex <b>OBJ</b>, <b>STL</b> or <b>DXF</b> model. The studio
        groups flat faces and proposes a sequence on a 96-tooth gear. It treats unmarked units as
        millimeters. Verify the size, gear and material, then review the order with{' '}
        <b>Cutting assistant</b> before using a recovered design.
      </p>
      <p>
        <b>File → Browse folder</b> indexes local designs and ZIPs. For DataVue II, choose the
        collection folder or ZIP containing DLIST.DBF and the design stores. Search by diagram
        number or author, or filter by outline. You can also drop a folder on the studio.
      </p>
      <p>
        If <b>Remember a folder</b> is available, it saves a read-only shortcut in this browser.
        Select <b>Reopen</b> to read the folder again. <b>Forget</b> removes the shortcut and leaves
        your files on disk.
      </p>
      <p>
        Choose <b>Drawings</b> or the picture button for an archived THB or WMF illustration. Drag a
        3D thumbnail to rotate it. For a WMF, switch between <b>Stored colors</b> and{' '}
        <b>Outlines</b>. Zoom and drag to inspect details. Use <b>Open cut</b> for the associated
        instructions. Drawing-only entries have no matching cuts. Check the designer and diagram
        number when a match was inferred from a picture name.
      </p>
      <p>
        In <b>Material and lighting</b>, use <b>Library</b> for a materials.xml file and
        <b> Lighting → GCS light</b> for a 256 × 256 PNG. A custom model travels with its GCS design
        if you choose the ZIP option during export. Browse that ZIP to load both.
      </p>
      <p>
        Use <b>File → Export design</b> to see what each format carries. PSDD relationships become
        fixed distances. A conversion can lose markings, comments or rendering settings. Keep your
        original and a full .ogs project.
      </p>
    </>,
  ],
  [
    'Saving and sharing',
    <>
      <p>
        Applied changes are saved on this browser when local storage is available. Find up to 16
        projects under <b>Design library → Recent</b>. You can copy or download any entry. To remove
        a local copy, open a different design first. Clearing browser data can remove all entries.
      </p>
      <p>
        <b>File → Make a copy</b> starts a variation without changing the original.
        <b> Save project</b> normally downloads an editable .ogs file. Open it through File or drop
        it on the studio. Browsers with local file access also offer <b>Link local file</b>
        for .ogs and .gcs. Saving a linked GCS file opens a review before replacement.
      </p>
      <p>
        <b>Export</b> offers PNG images, animated GIFs, OBJ, STL and DXF models. Use{' '}
        <b>Cutting instructions</b> to edit notes, include starting stock and pick a layout.
        <b> Download PDF</b> creates an A4 or Letter sheet. CSV includes hidden tiers and their
        status.
      </p>
    </>,
  ],
  [
    'Shortcuts',
    <>
      <p>
        Choose what Ctrl / ⌘ O opens in <b>Edit → Preferences → Open shortcut</b>. Where supported,
        choose <b>View → Enter full screen</b> to use the whole display.
      </p>
      <div className="key-table">
        {[
          ['Open project or browse folder', 'Ctrl / ⌘ O'],
          ['Save project', 'Ctrl / ⌘ S'],
          ['Undo', 'Ctrl / ⌘ Z'],
          ['Redo', 'Ctrl / ⌘ Shift Z'],
          ['Cutting sheet', 'Ctrl / ⌘ P'],
          ['Apply preview', 'Enter'],
          ['Cancel preview or exit expanded view', 'Esc'],
          ['Expand viewport', 'F'],
          ['Increment a number', '↑ / ↓'],
          ['Larger step', 'Shift ↑ / ↓'],
          ['Roll the stone', 'Shift + drag'],
          ['Pan when zoomed in', 'Alt + drag'],
          ['Trace a ray in Light paths', 'Ctrl / ⌘ + click'],
          ['Clear rays', 'Ctrl / ⌘ D'],
          ['Open this guide', '?'],
        ].map(([label, keys]) => (
          <div className="row" key={label}>
            <span>{label}</span>
            <kbd>{keys}</kbd>
          </div>
        ))}
      </div>
    </>,
  ],
] as const

export function HelpDialog({ ws }: ToolProps) {
  const [tab, setTab] = useState(0)
  if (ws.tool === 'about')
    return (
      <Dialog
        title="About OpenGemStudio"
        onClose={ws.close}
        footer={
          <button className="btn primary" onClick={ws.close}>
            Done
          </button>
        }
      >
        <div className="stack about">
          <img src="./gem.svg" alt="" width="58" height="58" />
          <h2>OpenGemStudio 0.3.0</h2>
          <p>
            An independent, open-source workbench for gemstone and jewelry design. All modeling, ray
            tracing and export run in your browser.
          </p>
          <p>
            Released under the MIT License. Independent of Gem Cut Studio. Spectral rendering and
            design exchange use Pleochroma 0.12.4.
          </p>
          <a href={repository} target="_blank" rel="noreferrer">
            <Code2 />
            Source code
            <ExternalLink />
          </a>
          <a
            href={
              import.meta.env.DEV
                ? './research/OpenGemStudio-interoperability.pdf'
                : './interoperability.pdf'
            }
            download="OpenGemStudio-interoperability.pdf"
          >
            <BookOpen /> Download research paper · PDF
          </a>
          <a href={repository + '/tree/main/research'} target="_blank" rel="noreferrer">
            Methods and measurements <ExternalLink />
          </a>
          <a href="./THIRD_PARTY_NOTICES.txt" download="OpenGemStudio-notices.txt">
            Third-party notices
            <ExternalLink />
          </a>
        </div>
      </Dialog>
    )
  return (
    <Dialog
      title="Studio guide"
      icon={<BookOpen />}
      onClose={ws.close}
      className="guide-dialog"
      footer={
        <>
          <button className="btn subtle push" onClick={() => ws.open('about')}>
            About
          </button>
          <button className="btn primary" onClick={ws.close}>
            Done
          </button>
        </>
      }
    >
      <div className="guide-grid">
        <div>
          {sections.map(([name], i) => (
            <button key={name} aria-pressed={tab === i} onClick={() => setTab(i)}>
              {name === 'Shortcuts' && <Keyboard />}
              {name}
            </button>
          ))}
        </div>
        <section className="stack">
          <h2>{sections[tab][0]}</h2>
          {sections[tab][1]}
        </section>
      </div>
    </Dialog>
  )
}
