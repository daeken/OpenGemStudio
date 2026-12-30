import { useMemo, useState } from 'react'
import { BookmarkPlus, Calculator, Gem, RefreshCcw, Rotate3D } from 'lucide-react'
import { crownView, studioView } from '../core/camera'
import { defaultRender, lights, materials } from '../core/designs'
import { carats, widthRatios } from '../core/mesh'
import { criticalAngle } from '../core/optics'
import { parseMaterial } from '../core/project'
import type { Material, RenderOptions } from '../core/types'
import { Actions, Dialog, Field, Numeric, Select, Slider, Toggle } from './controls'
import type { ToolProps } from './Projects'
import { Drawing, Preview } from './Stone'

const savedKey = 'ogs.materials.v1'
function getSaved(): Material[] {
  try {
    return JSON.parse(localStorage.getItem(savedKey) || '[]').map(parseMaterial)
  } catch {
    return []
  }
}

export function ColorField({
  label,
  value,
  set,
}: {
  label: string
  value: string
  set: (s: string) => void
}) {
  const [text, setText] = useState<string | null>(null)
  return (
    <div className="row color-field">
      <span>{label}</span>
      <div className="color-input">
        <input
          type="color"
          aria-label={label}
          value={value}
          onChange={(e) => {
            setText(null)
            set(e.target.value)
          }}
        />
        <input
          aria-label={label + ' hex'}
          autoComplete="off"
          spellCheck={false}
          value={text ?? value.toUpperCase()}
          maxLength={7}
          onBlur={() => setText(null)}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            setText(e.target.value)
            const hex = e.target.value.replace('#', '')
            if (/^[a-f\d]{6}$/i.test(hex)) set('#' + hex)
          }}
        />
      </div>
    </div>
  )
}

export function MaterialDialog({ ws }: ToolProps) {
  const { design, mesh } = ws
  const [m, setM] = useState(design.material)
  const [r, setR] = useState(design.render)
  const [saved, setSaved] = useState(getSaved)
  const [tab, setTab] = useState('Material')
  const [top, setTop] = useState(false)
  const [saving, setSaving] = useState(false)
  const [name, setName] = useState('')
  const [report, setReport] = useState('')
  const presets = [...materials, ...saved]
  const scene = useMemo(
    () => ({ mesh, view: top ? crownView : studioView, render: r, material: m }),
    [mesh, m, r, top],
  )
  const adjust = (patch: Partial<Material>) => setM({ ...m, ...patch })
  const render = (patch: Partial<RenderOptions>) => setR({ ...r, ...patch })
  function saveMaterial() {
    const label = name.trim()
    if (!label || materials.some((x) => x.name === label)) {
      setReport('Give your preset a unique name.')
      return
    }
    const material = { ...m, name: label }
    const list = [...saved.filter((v) => v.name !== label), material]
    try {
      localStorage.setItem(savedKey, JSON.stringify(list))
      setSaved(list)
      setM(material)
      setSaving(false)
      setReport('Stored in this browser.')
    } catch {
      setReport('Browser storage is unavailable. The material will still save with this project.')
    }
  }
  return (
    <Dialog
      title="Material and lighting"
      icon={<Gem />}
      className="lab-dialog"
      onClose={ws.close}
      footer={
        <>
          <button
            className="btn subtle push"
            onClick={() => {
              setM(design.material)
              setR(design.render)
            }}
          >
            <RefreshCcw />
            Revert
          </button>
          <Actions
            apply={() => {
              if (ws.change({ ...design, material: m, render: r })) ws.close()
            }}
            cancel={ws.close}
          />
        </>
      }
    >
      <div className="lab-grid">
        <div className="stack lab-preview">
          <div className="preview-stage" style={{ backgroundColor: r.background }}>
            <Preview key={String(top)} scene={scene} size={320} />
            <button className="overlay-control" onClick={() => setTop(!top)}>
              <Rotate3D />
              {top ? '3D view' : 'Face up'}
            </button>
          </div>
          <div className="stats-grid">
            <div>
              <span>Critical angle</span>
              <strong>{criticalAngle(m.ri).toFixed(2)}°</strong>
            </div>
            <div>
              <span>Est. weight</span>
              <strong>{carats(mesh, { ...design, material: m }).toFixed(2)} ct</strong>
            </div>
          </div>
          <p>
            Drag to rotate. The material changes the optical preview and weight. Cut angles stay
            fixed.
          </p>
        </div>
        <div className="stack">
          <div className="segmented">
            {['Material', 'Lighting', 'Quality'].map((x) => (
              <button key={x} onClick={() => setTab(x)} aria-pressed={tab === x}>
                {x}
              </button>
            ))}
          </div>
          {tab === 'Material' ? (
            <>
              <div className="row material-presets">
                <Select
                  label="Material preset"
                  value={m.name}
                  options={Array.from(new Set([...presets.map((x) => x.name), m.name]))}
                  onChange={(n) => {
                    setM(presets.find((x) => x.name === n) ?? m)
                    setReport('')
                  }}
                />
                <button
                  className="btn"
                  title="Save material preset"
                  aria-label="Save material preset"
                  onClick={() => {
                    setSaving(!saving)
                    setName('')
                    setReport('')
                  }}
                >
                  <BookmarkPlus />
                </button>
              </div>
              {saving && (
                <div className="row">
                  <input
                    aria-label="Preset name"
                    maxLength={80}
                    placeholder="Preset name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <button className="btn" onClick={saveMaterial}>
                    Save
                  </button>
                </div>
              )}
              {report && <p>{report}</p>}
              <ColorField label="Stone color" value={m.color} set={(color) => adjust({ color })} />
              <div className="two-fields">
                <Field label="Refractive index">
                  <Numeric
                    label="Refractive index"
                    min={1.001}
                    max={4}
                    digits={4}
                    step={0.001}
                    value={m.ri}
                    onChange={(ri) => adjust({ ri })}
                  />
                </Field>
                <Field label="Specific gravity">
                  <Numeric
                    label="Specific gravity"
                    min={0.01}
                    max={30}
                    digits={3}
                    value={m.sg}
                    onChange={(sg) => adjust({ sg })}
                  />
                </Field>
              </div>
              <Slider
                label="Dispersion"
                min={0}
                max={0.2}
                step={0.001}
                digits={3}
                value={m.dispersion}
                onChange={(dispersion) => adjust({ dispersion })}
              />
              <Slider
                label="Clarity"
                min={0}
                max={100}
                unit="%"
                step={1}
                digits={0}
                value={m.clarity}
                onChange={(clarity) => adjust({ clarity })}
              />
              <Slider
                label="Color density"
                min={0}
                max={5}
                value={m.density}
                onChange={(density) => adjust({ density })}
              />
            </>
          ) : tab === 'Lighting' ? (
            <>
              <Field label="Lighting model">
                <Select
                  label="Lighting model"
                  options={lights}
                  value={r.lighting}
                  onChange={(x) => render({ lighting: x as RenderOptions['lighting'] })}
                />
              </Field>
              <p>
                {
                  {
                    Studio: 'Nearby light panels surround the stone, including below the girdle.',
                    Daylight: 'A broad sky gradient and a single sun above the horizon.',
                    Random: 'A repeatable pattern of irregular lights above the horizon.',
                    'Angle rings':
                      'Red, cyan, yellow and magenta represent exit angles of 0–15°, 15–30°, 30–50° and 50–90° from the viewer.',
                    Isometric:
                      'Equal brightness from all upper directions. White indicates return.',
                    Cosine: 'Returns fade from white at normal incidence to black at the horizon.',
                  }[r.lighting]
                }
              </p>
              <ColorField
                label="Background"
                value={r.background}
                set={(background) => render({ background })}
              />
              <div className="row">
                Highlight leakage
                <Toggle
                  label="Highlight leakage"
                  checked={r.showWindow}
                  onChange={(showWindow) => render({ showWindow })}
                />
              </div>
              {r.showWindow && (
                <ColorField
                  label="Window color"
                  value={r.window}
                  set={(window) => render({ window })}
                />
              )}
              <Slider
                label="Head shadow half-angle"
                value={r.headAngle}
                unit="°"
                min={0}
                max={90}
                step={0.1}
                digits={1}
                onChange={(headAngle) => render({ headAngle })}
              />
              <ColorField
                label="Head shadow"
                value={r.headColor}
                set={(headColor) => render({ headColor })}
              />
            </>
          ) : (
            <>
              <Slider
                label="Draft resolution"
                min={64}
                max={480}
                step={1}
                integer
                unit="px"
                value={r.draft}
                onChange={(draft) => render({ draft })}
              />
              <Slider
                label="Still resolution"
                min={128}
                max={2400}
                step={1}
                integer
                unit="px"
                value={r.resolution}
                onChange={(resolution) => render({ resolution })}
              />
              <Slider
                label="Maximum bounces"
                min={1}
                max={64}
                step={1}
                integer
                value={r.bounces}
                onChange={(bounces) => render({ bounces })}
              />
              <p>
                Draft resolution applies while moving the stone. Higher resolution, dispersion and
                longer ray paths use more CPU time.
              </p>
              <button
                className="btn"
                onClick={() =>
                  setR({
                    ...r,
                    bounces: defaultRender.bounces,
                    draft: defaultRender.draft,
                    resolution: defaultRender.resolution,
                  })
                }
              >
                Reset quality
              </button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  )
}

export function YieldDialog({ ws }: ToolProps) {
  const { design, mesh } = ws
  const [scale, setScale] = useState(design.scale)
  const [sg, setSg] = useState(design.material.sg)
  const [densityPreset, setDensityPreset] = useState(
    () =>
      materials.find((m) => m.name === design.material.name && m.sg === design.material.sg)?.name ??
      'Custom',
  )
  const [w, l, h] = mesh.size
  const [p, g, c] = mesh.sections
  const dimensions: [string, number][] = [
    ['Width', w],
    ['Length', l],
    ['Height', h],
    ['Table width', mesh.table[0]],
    ['Pavilion depth', p],
    ['Crown height', c],
    ['Girdle', g],
  ]
  const weight = (mesh.volume * scale ** 3 * sg) / 200
  const roughVolume = design.rough.reduce((a, b) => a * b, 1)
  const roughCt = (roughVolume * scale ** 3 * sg) / 200
  const update = (v: number) => {
    if (v >= 1e-5 && v <= 1e6) setScale(v)
  }
  return (
    <Dialog
      title="Size and yield"
      icon={<Calculator />}
      className="lab-dialog"
      onClose={ws.close}
      footer={
        <Actions
          label="Apply size"
          cancel={ws.close}
          apply={() => {
            ws.change({ ...design, scale, material: { ...design.material, sg } })
            ws.close()
          }}
        />
      }
    >
      <div className="lab-grid">
        <div className="stack">
          <div className="yield-drawings">
            <Drawing mesh={mesh} view={crownView} />
            <Drawing mesh={mesh} view={{ tilt: 90, yaw: 0, zoom: 1 }} />
          </div>
          <div className="stats-grid compact-stats">
            {Object.entries(widthRatios(mesh)).map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value.toFixed(4)}</strong>
              </div>
            ))}
          </div>
          <div className="stats-grid">
            <div>
              <span>Block weight</span>
              <strong>{roughCt.toFixed(3)} ct</strong>
            </div>
            <div>
              <span>Block yield</span>
              <strong>{((100 * mesh.volume) / roughVolume).toFixed(2)}%</strong>
            </div>
            <div>
              <span>Volume</span>
              <strong>{(mesh.volume * scale ** 3).toFixed(2)} mm³</strong>
            </div>
            <div>
              <span>Surface area</span>
              <strong>{(mesh.area * scale ** 2).toFixed(2)} mm²</strong>
            </div>
          </div>
          <p>
            Yield uses the rectangular starting block. Girdle thickness is the mean distance between
            crown and pavilion junctions.
          </p>
        </div>
        <div className="stack">
          <p>Change any dimension or target weight to scale the entire design proportionally.</p>
          <div className="two-fields">
            <Field label="Density preset">
              <Select
                label="Density preset"
                value={densityPreset}
                options={['Custom', ...materials.map((m) => m.name)]}
                onChange={(name) => {
                  setDensityPreset(name)
                  setSg(materials.find((m) => m.name === name)?.sg ?? sg)
                }}
              />
            </Field>
            <Field label="Specific gravity">
              <Numeric
                label="Specific gravity"
                min={0.01}
                max={30}
                value={sg}
                digits={3}
                onChange={(value) => {
                  setSg(value)
                  setDensityPreset('Custom')
                }}
              />
            </Field>
          </div>
          <div className="measure-fields">
            {dimensions.map(([name, value]) => (
              <Field key={name} label={name}>
                <Numeric
                  label={name}
                  value={value * scale}
                  min={0.001}
                  max={1e6}
                  disabled={value < 1e-8}
                  digits={3}
                  unit="mm"
                  onChange={(n) => update(n / value)}
                />
              </Field>
            ))}
            <Field label="Weight">
              <Numeric
                label="Weight"
                min={0.0001}
                max={1e6}
                value={weight}
                unit="ct"
                digits={3}
                onChange={(v) => update(Math.cbrt((200 * v) / (sg * mesh.volume)))}
              />
            </Field>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
