import { useMemo, useState } from 'react'
import {
  Box,
  Check,
  ChevronRight,
  Cog,
  Copy,
  Download,
  FilePlus2,
  Gem,
  History,
  Library,
  FolderSearch,
  Pencil,
  Settings,
  Trash2,
} from 'lucide-react'
import { download, filename } from '../core/export'
import { serialize } from '../core/project'
import { blank, examples } from '../core/designs'
import { fractionalCount, gears, remap } from '../core/gear'
import { build } from '../core/mesh'
import { creditLabels, type Design, type DesignDetails } from '../core/types'
import { creditKeys, rangeIssue } from '../core/details'
import { Actions, Dialog, Field, IconButton, Numeric, Select, Toggle } from './controls'
import { Preview, Stone } from './Stone'
import { defaults, type Workspace } from './workspace'
import { crownView, studioView } from '../core/camera'

export interface ToolProps {
  ws: Workspace
}

function NameFields({ project, set }: { project: Design; set: (p: Design) => void }) {
  return (
    <>
      <Field label="Design name">
        <input
          autoFocus
          aria-label="Design name"
          maxLength={120}
          value={project.title}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => set({ ...project, title: e.target.value })}
        />
      </Field>
      <Field label="Designer">
        <input
          aria-label="Designer"
          value={project.author}
          placeholder="Optional"
          maxLength={180}
          onChange={(e) => set({ ...project, author: e.target.value })}
        />
      </Field>
    </>
  )
}

function Publication({ value, set }: { value: DesignDetails; set: (v: DesignDetails) => void }) {
  const { info, headers, credits } = value
  function input(key: keyof DesignDetails['info'], label: string, hint: string, decimal = false) {
    return (
      <Field label={label}>
        <input
          aria-label={label}
          placeholder={hint}
          maxLength={key === 'header1' ? 2000 : 256}
          inputMode={decimal ? 'decimal' : 'text'}
          value={info[key] || ''}
          onChange={(e) => set({ ...value, info: { ...info, [key]: e.target.value } })}
        />
      </Field>
    )
  }
  function updateHeader(i: number, text: string) {
    const next = headers.slice()
    while (next.length <= i) next.push('')
    next[i] = text
    set({ ...value, headers: next })
  }
  return (
    <>
      <div className="detail-pair">
        {input('shape', 'Outline', 'Round, pear, freeform…')}
        {input('date', 'Design date', 'Optional')}
      </div>
      <details className="detail-group">
        <summary>Suggested RI and size</summary>
        <div className="stack">
          <p>
            These recommendations appear on the sheet. They leave the material and dimensions
            unchanged.
          </p>
          <div className="detail-pair">
            {input('ri_min', 'Minimum RI', 'Optional', true)}
            {input('ri_max', 'Maximum RI', 'Optional', true)}
            {input('size_min', 'Minimum size (mm)', 'Optional', true)}
            {input('size_max', 'Maximum size (mm)', 'Optional', true)}
          </div>
        </div>
      </details>
      <details className="detail-group">
        <summary>Headings and credits</summary>
        <div className="stack">
          {input('header1', 'Heading 1', 'Optional')}
          {Array.from({ length: Math.max(2, headers.length) }, (_, i) => (
            <Field key={i} label={'Heading ' + (i + 2)}>
              <input
                aria-label={'Heading ' + (i + 2)}
                value={headers[i] || ''}
                placeholder="Optional"
                maxLength={2000}
                onChange={(e) => updateHeader(i, e.target.value)}
              />
            </Field>
          ))}
          <p>Credits appear below the cutting notes. GCS and GemCad include them as footnotes.</p>
          {creditKeys.map((key) => (
            <Field key={key} label={creditLabels[key]}>
              <input
                aria-label={creditLabels[key]}
                placeholder="Optional"
                maxLength={6000}
                value={credits?.[key] || ''}
                onChange={(e) => set({ ...value, credits: { ...credits, [key]: e.target.value } })}
              />
            </Field>
          ))}
        </div>
      </details>
    </>
  )
}

export function Info({ ws }: ToolProps) {
  const [project, set] = useState(ws.design)
  const details = project.details ?? { headers: [], info: {} }
  const issue = rangeIssue(details.info, ws.design.details?.info)
  return (
    <Dialog
      title="Design details"
      icon={<Pencil />}
      onClose={ws.close}
      footer={
        <Actions
          cancel={ws.close}
          apply={() => {
            if (ws.change({ ...project, title: project.title.trim() })) ws.close()
          }}
          disabled={!project.title.trim() || !!issue}
        />
      }
    >
      <div className="stack">
        <NameFields project={project} set={set} />
        {project.exchange && (
          <div className="import-report">
            <h3>{ws.report?.name || 'Imported design'}</h3>
            <p>
              {project.exchange.surface
                ? 'Reconstructed from ' + project.exchange.surface.toUpperCase() + ' geometry.'
                : project.exchange.diameter
                  ? 'Imported girdle diameter ' + project.exchange.diameter + ' mm.'
                  : 'The initial width was set to 8 mm.'}{' '}
              Verify size and specific gravity in Size and yield.
            </p>
            {(ws.report?.warnings ?? project.exchange.warnings)?.map((w, i) => (
              <p className="warning" key={i}>
                {w}
              </p>
            ))}
            {project.exchange.preform && (
              <div className="row">
                <button className="btn" onClick={() => ws.replace(project.exchange!.preform!)}>
                  Open embedded preform
                </button>
                <button
                  className="btn"
                  onClick={() =>
                    set({ ...project, exchange: { ...project.exchange!, preform: undefined } })
                  }
                >
                  Detach
                </button>
              </div>
            )}
          </div>
        )}
        <Publication value={details} set={(next) => set({ ...project, details: next })} />
        {issue && (
          <p className="warning" role="alert">
            {issue}
          </p>
        )}
        <Field label="Notes for the cutting sheet">
          <textarea
            aria-label="Design notes"
            value={project.notes}
            rows={5}
            maxLength={12000}
            onChange={(e) => set({ ...project, notes: e.target.value })}
            placeholder="Material, cutting tips, attribution…"
          />
        </Field>
      </div>
    </Dialog>
  )
}

function GearSelector({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="gear-selector">
      <Numeric
        label="Gear teeth"
        min={3}
        max={512}
        integer
        unit="teeth"
        value={value}
        onChange={onChange}
      />
      <div className="quick-gears">
        {[64, 72, 80, 96, 120].map((i) => (
          <button key={i} className="btn" aria-pressed={value === i} onClick={() => onChange(i)}>
            {i}
          </button>
        ))}
      </div>
    </div>
  )
}

export function Rough({ ws }: ToolProps) {
  const isNew = ws.tool === 'new'
  const [d, set] = useState<Design>(() => (isNew ? blank(ws.prefs.gear) : ws.design))
  const mesh = useMemo(() => build(d), [d])
  const [x, y, z] = d.rough
  const apply = () => {
    if (isNew) ws.replace({ ...d, title: d.title.trim() })
    else if (ws.change(d)) ws.close()
  }
  return (
    <Dialog
      title={isNew ? 'New design' : 'Starting rough'}
      icon={isNew ? <FilePlus2 /> : <Box />}
      onClose={ws.close}
      footer={
        <Actions
          label={isNew ? 'Create design' : 'Apply'}
          apply={apply}
          disabled={!mesh || !d.title.trim()}
          cancel={ws.close}
        />
      }
    >
      <div className="stack">
        {isNew && (
          <>
            <NameFields project={d} set={set} />
            <Field label="Index gear">
              <GearSelector value={d.gear} onChange={(gear) => set({ ...d, gear })} />
            </Field>
          </>
        )}
        <div className="rough-preview">
          {mesh ? (
            <Preview
              scene={{ mesh, view: studioView, material: d.material, render: d.render }}
              mode="Solid"
              size={150}
            />
          ) : (
            <p className="warning">The block does not intersect this cut.</p>
          )}
          <div className="stack">
            {['Width', 'Length', 'Height'].map((name, i) => (
              <div key={name} className="row">
                <span>{name}</span>
                <Numeric
                  label={name}
                  value={d.rough[i] * d.scale}
                  min={0.01}
                  max={Math.min(10000, d.scale * 1000)}
                  unit="mm"
                  onChange={(v) => {
                    const rough: Design['rough'] = [x, y, z]
                    rough[i] = v / d.scale
                    set({ ...d, rough })
                  }}
                />
              </div>
            ))}
          </div>
        </div>
        <p>
          {isNew
            ? 'Begin with a rectangular block. You can change the rough dimensions at any time.'
            : 'This changes the original block while keeping the cutting planes in place. Use Size and yield to resize the entire stone.'}
        </p>
      </div>
    </Dialog>
  )
}

function ProjectThumb({
  project,
  onOpen,
  sub,
}: {
  project: Design
  onOpen: () => void
  sub: string
}) {
  const scene = useMemo(
    () => ({
      mesh: build(project)!,
      view: crownView,
      render: project.render,
      material: project.material,
    }),
    [project],
  )
  return (
    <button className="design-card" onClick={onOpen} title={project.title}>
      <div className="design-image">
        <Stone
          scene={scene}
          small={164}
          mode={project.tiers.length ? 'Render' : 'Solid'}
          lines={false}
        />
      </div>
      <strong>{project.title}</strong>
      <span>{sub}</span>
    </button>
  )
}

export function LibraryDialog({ ws }: ToolProps) {
  const [recent, setRecent] = useState(false)
  return (
    <Dialog
      title="Design library"
      icon={<Library />}
      onClose={ws.close}
      className="library-dialog"
      footer={
        <>
          <button className="btn push" onClick={() => ws.browseFiles()}>
            <FolderSearch />
            Browse folder
          </button>
          <button className="btn" onClick={ws.close}>
            Close
          </button>
          <button className="btn primary" onClick={() => ws.open('new')}>
            <FilePlus2 />
            New design
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="row library-tabs">
          <div className="segmented">
            <button aria-pressed={!recent} onClick={() => setRecent(false)}>
              <Gem />
              Examples
            </button>
            <button aria-pressed={recent} onClick={() => setRecent(true)}>
              <History />
              Recent
            </button>
          </div>
          <p>{recent ? 'Up to 16 projects on this browser' : 'Open a fully editable copy'}</p>
        </div>
        <div className="design-grid">
          {recent
            ? ws.library.map((item) => (
                <div className="recent-project" key={item.id}>
                  <ProjectThumb
                    project={item.design}
                    onOpen={() => ws.replace(item.design, item.id)}
                    sub={new Date(item.time).toLocaleString(undefined, {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  />
                  {item.id === ws.currentId && <span className="project-current">Current</span>}
                  <div className="recent-actions">
                    <IconButton
                      title={'Copy ' + item.design.title}
                      onClick={() => ws.duplicate(item.design)}
                    >
                      <Copy />
                    </IconButton>
                    <IconButton
                      title={'Download ' + item.design.title}
                      onClick={() =>
                        download(
                          filename(item.design.title) + '.ogs',
                          serialize(item.design),
                          'application/json',
                        )
                      }
                    >
                      <Download />
                    </IconButton>
                    <IconButton
                      title={
                        item.id === ws.currentId
                          ? 'Open another project before removing this one'
                          : 'Remove ' + item.design.title + ' from Recent'
                      }
                      disabled={item.id === ws.currentId}
                      onClick={() => ws.removeRecent(item)}
                    >
                      <Trash2 />
                    </IconButton>
                  </div>
                </div>
              ))
            : examples.map((project) => (
                <ProjectThumb
                  key={project.title}
                  project={project}
                  onOpen={() => ws.replace(project)}
                  sub={project.material.name + ' · ' + project.tiers.length + ' tiers'}
                />
              ))}
        </div>
      </div>
    </Dialog>
  )
}

export function Preferences({ ws }: ToolProps) {
  const [prefs, set] = useState(ws.prefs)
  return (
    <Dialog
      title="Preferences"
      icon={<Settings />}
      onClose={ws.close}
      footer={
        <>
          <button
            className="btn subtle push"
            onClick={() => set(ws.cut.dirty ? { ...defaults, gcs: prefs.gcs } : defaults)}
          >
            Restore defaults
          </button>
          <Actions
            cancel={ws.close}
            apply={() => {
              ws.setPrefs(prefs)
              ws.close()
            }}
          />
        </>
      }
    >
      <div className="stack">
        <div className="row">
          <span>Theme</span>
          <div className="segmented">
            {(['Dark', 'Light'] as const).map((theme) => (
              <button
                key={theme}
                aria-pressed={theme === prefs.theme}
                onClick={() => set({ ...prefs, theme })}
              >
                {theme}
              </button>
            ))}
          </div>
        </div>
        <div className="row">
          <span>Accent</span>
          <div className="accents">
            {['#64e0c2', '#77bcff', '#bdabff', '#f5b0bf', '#f7c676'].map((accent) => (
              <button
                key={accent}
                style={{ backgroundColor: accent }}
                aria-label={'Accent ' + accent}
                onClick={() => set({ ...prefs, accent })}
              >
                {prefs.accent === accent && <Check />}
              </button>
            ))}
          </div>
        </div>
        <div className="row">
          <span>Angle precision</span>
          <Select
            label="Angle precision"
            value={String(prefs.precision)}
            options={['0', '1', '2', '3', '4']}
            onChange={(v) => set({ ...prefs, precision: Number(v) })}
          />
        </div>
        <div className="row">
          <span>Print layout</span>
          <Select
            label="Print layout"
            value={prefs.print}
            options={['Illustrated', 'Compact', 'Classic']}
            onChange={(v) =>
              set({ ...prefs, print: v === 'Classic' || v === 'Compact' ? v : 'Illustrated' })
            }
          />
        </div>
        <div className="row">
          <span>GCS index numbering</span>
          <Toggle
            label="GCS index numbering"
            checked={prefs.gcs}
            disabled={ws.cut.dirty}
            onChange={(gcs) => set({ ...prefs, gcs })}
          />
        </div>
        <p>
          {ws.cut.dirty
            ? 'Apply or cancel your preview to change index numbering.'
            : 'Reverse the pavilion and girdle numbers to match Gem Cut Studio. This changes the dial and instructions. The stone stays in place.'}
        </p>
        <div className="row">
          <span>Combine matching cuts</span>
          <Toggle
            label="Combine matching cuts"
            checked={prefs.merge}
            onChange={(merge) => set({ ...prefs, merge })}
          />
        </div>
        <div className="row">
          <span>Open shortcut</span>
          <Select
            label="Open shortcut"
            value={prefs.openCollection ? 'Browse folder' : 'System picker'}
            options={['System picker', 'Browse folder']}
            onChange={(v) => set({ ...prefs, openCollection: v === 'Browse folder' })}
          />
        </div>
        <Field label="Gear for new designs">
          <GearSelector value={prefs.gear} onChange={(gear) => set({ ...prefs, gear })} />
        </Field>
        <p>
          These settings stay in this browser. Changing display precision leaves the stored angles
          intact.
        </p>
      </div>
    </Dialog>
  )
}

export function GearDialog({ ws }: ToolProps) {
  const [gear, setGear] = useState(ws.design.gear)
  const [round, setRound] = useState(false)
  const [remember, setRemember] = useState(false)
  const count = fractionalCount(ws.design, gear)
  const previewCount = ws.cut.dirty
    ? fractionalCount({ ...ws.design, tiers: [ws.result.tier] }, gear)
    : 0
  const next = useMemo(() => remap(ws.design, gear, round), [ws.design, gear, round])
  const possible = useMemo(() => !!build(next), [next])
  return (
    <Dialog
      title="Index gear"
      icon={<Cog />}
      onClose={ws.close}
      footer={
        <Actions
          cancel={ws.close}
          disabled={!possible}
          apply={() => {
            if (!ws.changeGear(next, round)) return
            if (remember) ws.setPrefs({ ...ws.prefs, gear })
            ws.close()
          }}
        />
      }
    >
      <div className="stack">
        <div className="row">
          <span>Current gear</span>
          <strong>{ws.design.gear} teeth</strong>
        </div>
        <Field label="New gear">
          <GearSelector value={gear} onChange={setGear} />
        </Field>
        <Field label="Standard gears">
          <div className="gear-list">
            {gears.map((i) => (
              <button
                className={'btn ' + (fractionalCount(ws.design, i) ? 'fractional' : '')}
                aria-pressed={i === gear}
                key={i}
                onClick={() => setGear(i)}
              >
                {i}
              </button>
            ))}
          </div>
        </Field>
        {ws.cut.dirty && <p>The active cut will stay in preview after this change.</p>}
        {count || previewCount ? (
          <>
            <p className="warning">
              {count > 0 && (
                <>
                  The design has {count} {count === 1 ? 'position' : 'positions'} with a fractional
                  index.{' '}
                </>
              )}
              {previewCount > 0 && (
                <>
                  The preview has {previewCount} {previewCount === 1 ? 'position' : 'positions'}{' '}
                  with a fractional index.{' '}
                </>
              )}
              Rounding changes the shape and can break meets.
            </p>
            <label>
              <input type="checkbox" checked={round} onChange={() => setRound(!round)} />
              Round to whole teeth
            </label>
          </>
        ) : (
          <p>All index positions fit this gear exactly. Amber gears require fractional indices.</p>
        )}
        <label>
          <input type="checkbox" checked={remember} onChange={() => setRemember(!remember)} />
          Use for new designs
        </label>
      </div>
    </Dialog>
  )
}

export function TierDialog({ ws }: ToolProps) {
  const { original, cut, close } = ws
  const [label, setLabel] = useState(ws.result.tier.label)
  const [note, setNote] = useState(cut.note)
  const [preform, setPreform] = useState(cut.preform)
  const [frost, setFrost] = useState(cut.frost)
  const apply = () => {
    const patch = { label: label.trim(), preform, note }
    if (!original || cut.dirty) ws.update({ ...patch, frost })
    else
      ws.patchTier(original.id, {
        ...patch,
        frosted: frost ? original.indices : cut.frost ? [] : original.frosted,
      })
    close()
  }
  return (
    <Dialog
      title="Tier details"
      icon={<Pencil />}
      onClose={close}
      footer={
        <>
          {original && (
            <button className="btn subtle danger-text push" onClick={() => ws.open('delete')}>
              <Trash2 />
              Delete
            </button>
          )}
          <Actions
            label={cut.dirty || !original ? 'Update preview' : 'Apply'}
            apply={apply}
            cancel={close}
            disabled={!label.trim()}
          />
        </>
      }
    >
      <div className="stack">
        <Field label="Tier name">
          <input
            aria-label="Tier name"
            autoFocus
            value={label}
            maxLength={24}
            onChange={(e) => setLabel(e.target.value)}
          />
        </Field>
        <Field label="Cutting instruction">
          <textarea
            aria-label="Cutting instruction"
            rows={3}
            value={note}
            maxLength={2000}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        <div className="row">
          Frost all facets
          <Toggle label="Frost all facets" checked={frost} onChange={setFrost} />
        </div>
        <div className="row">
          Keep as a preform
          <Toggle label="Keep as a preform" checked={preform} onChange={setPreform} />
        </div>
        <p>Preform tiers stay on the cutting sheet even after later cuts remove their faces.</p>
      </div>
    </Dialog>
  )
}

export function DeleteDialog({ ws }: ToolProps) {
  const t = ws.original
  if (!t) return null
  return (
    <Dialog
      title={'Delete ' + t.label + '?'}
      icon={<Trash2 />}
      onClose={ws.close}
      footer={
        <>
          <button className="btn" onClick={ws.close}>
            Cancel
          </button>
          <button className="btn danger" onClick={() => ws.remove(t.id)}>
            Delete tier
            <ChevronRight />
          </button>
        </>
      }
    >
      <p>
        This removes the tier and its {t.indices.length}{' '}
        {t.indices.length === 1 ? 'facet' : 'facets'} from the cutting sequence. You can undo this
        change.
      </p>
    </Dialog>
  )
}
