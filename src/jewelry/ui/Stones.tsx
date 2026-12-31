import { useLayoutEffect, useRef, useState } from 'react'
import { Gem, FolderOpen, Focus, Link2, RotateCcw, Unlink, ChevronDown } from 'lucide-react'
import { parseDesign } from '../../core/project'
import { editCutCopy } from '../collection'
import { openOne } from '../../exchange/files'
import { projectTypes } from '../../exchange/read'
import { materials, preset } from '../../core/designs'
import type { Design } from '../../core/types'
import type { Workspace } from '../../ui/workspace'
import { Select } from '../../ui/controls'
import { adjust, mirrored, canShift } from '../edit'
import { source } from '../cut'
import {
  type Piece,
  type Stone,
  type Book,
  type Override,
  catalog,
  capacity,
  sourceCut,
  sourceColor,
  colors,
  snapshot,
  snapshotId,
  snapshotKey,
  choices,
} from '../model'
import { type Assembly, millimeters, dimensions } from '../scene'
import { hasSides } from './Design'
import { Section, Field, Toggle, Amount, type Fields } from './Fields'

export type Target = 'main' | 'accent' | 'halo' | number
export const labelFor = (s: string, b: Book) =>
  s.startsWith('@') ? b.cuts[Number(s.slice(1))].title : s
interface StoneProps extends Fields {
  book: Book
  ws: Workspace
  scene?: Assembly
  target: Target
  choose: (s: Target) => void
  inspect: (id: number) => void
  focused?: number
}
export function Stones({
  p,
  update,
  book,
  ws,
  scene,
  target,
  choose,
  inspect,
  focused,
}: StoneProps) {
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const pending = useRef<File | null>(null)
  useLayoutEffect(() => {
    setBusy(false)
    return () => {
      pending.current = null
    }
  }, [book, target])
  const recent = ws.library.filter((o) => o.id !== ws.currentId)
  const place = scene?.stations.find((t) => t.id === target)
  const key =
    typeof target === 'number' && place
      ? target
      : target === 'accent' || target === 'halo'
        ? target
        : 'main'
  const id = typeof key === 'number' ? key : 0
  const override = typeof key === 'number'
  const master = !override && key === 'main'
  const stone: Stone = override ? place!.stone : p[key]
  const parallel = override && mirrored(p, scene, id)
  const shift = p.edits[id]?.offset ?? 0
  const { design: d, mesh } = source(ws.design, book.cuts, stone.cut)
  const original = d.scale * mesh.size[0]
  const w = stone.size || original
  const material = stone.material === sourceColor ? d.material : preset(stone.material)
  const marked = typeof key === 'number' ? key : key === 'main' ? 0 : undefined
  const halo = p.mount === 'Halo' || scene?.stations.some((s) => s.mount === 'Halo')
  const canLink = master || override
  function apply(v: Override | null, tag?: string, added?: Design) {
    let next: Piece
    if (override) next = adjust(p, scene, id, v)
    else next = { ...p, [key]: { ...stone, ...v } }
    if (added) {
      const pieces = book.pieces.map((item, i) => (i === book.active ? next : item))
      ws.editJewelry({ ...book, pieces, cuts: [...book.cuts, snapshot(added)] })
    } else update(next, tag ? 'stone-' + key + '-' + tag : undefined)
  }
  function useCut(design: Design) {
    const cut = snapshot(design)
    const key = snapshotKey(cut)
    const equivalent = book.cuts.findIndex((c) => snapshotKey(c) === key)
    if (equivalent >= 0) apply({ cut: snapshotId(equivalent) })
    else if (book.cuts.length < capacity.cuts)
      apply({ cut: snapshotId(book.cuts.length) }, undefined, cut)
    else ws.setMessage('This project already has 16 embedded cuts.')
  }
  function editFacets() {
    if (stone.cut === sourceCut) {
      ws.close()
      return
    }
    try {
      const next = parseDesign(editCutCopy(ws.design, book, stone.cut))
      if (ws.replace(next)) {
        ws.close()
        ws.setMessage('Opened a new project. Choose Jewelry to see your changes in the collection.')
      }
    } catch (e) {
      ws.setMessage(e instanceof Error ? e.message : 'Could not copy the project.')
    }
  }
  async function load(f: File) {
    pending.current = f
    setBusy(true)
    try {
      const result = await openOne(f)
      if (pending.current !== f) return
      if (
        result.warnings.length &&
        !window.confirm(result.warnings.slice(0, 3).join('\n') + '\nUse this stone?')
      )
        return
      useCut(result.design)
    } catch (e) {
      if (pending.current === f)
        ws.setMessage(e instanceof Error ? e.message : 'Could not read that stone.')
    } finally {
      if (pending.current === f) {
        pending.current = null
        setBusy(false)
      }
    }
  }
  const list = [...(scene?.stations ?? [])].sort((a, b) => a.id - b.id)
  return (
    <>
      <Section
        title="Edit stones"
        aside={scene?.quantity ? scene.quantity + ' mounted' : undefined}
      >
        <div className="j-stone-targets">
          <button aria-pressed={master} onClick={() => choose('main')}>
            Main
          </button>
          {hasSides(p) && (
            <button aria-pressed={key === 'accent'} onClick={() => choose('accent')}>
              Accents
            </button>
          )}
          {halo && (
            <button aria-pressed={key === 'halo'} onClick={() => choose('halo')}>
              Halo
            </button>
          )}
        </div>
        {list.length > 1 && (
          <div className="select">
            <select
              aria-label="Individual stone"
              value={override ? key : ''}
              onChange={(e) => choose(e.target.value === '' ? 'main' : Number(e.target.value))}
            >
              <option value="">Choose an individual stone…</option>
              {list
                .filter((s) => s.id !== 0)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} · {labelFor(s.stone.cut, book)}
                    {p.edits[s.id] ? ' •' : ''}
                  </option>
                ))}
            </select>
            <ChevronDown />
          </div>
        )}
        {override && parallel && (
          <Toggle
            label="Mirror opposite stone"
            value={p.mirror}
            onChange={(mirror) => update({ mirror })}
          />
        )}
        {override && p.kind === 'Earrings' && id === 1 && (
          <p>Edits here override the right earring. Reset to match the left.</p>
        )}
        {override && (
          <button className="j-inline" disabled={!p.edits[id]} onClick={() => apply(null)}>
            <RotateCcw />
            Reset override
          </button>
        )}
        {marked !== undefined && scene && (
          <button className="j-inline" onClick={() => inspect(marked)}>
            <Focus />
            {focused === marked ? 'Show whole piece' : 'Inspect setting'}
          </button>
        )}
      </Section>
      <Section
        title={
          override
            ? place!.title
            : key === 'main'
              ? 'Main stone'
              : key === 'halo'
                ? 'Halo accents'
                : 'Accent stones'
        }
      >
        <div className="j-source">
          <div className="select">
            <select
              aria-label="Stone cut"
              value={stone.cut}
              disabled={busy}
              onChange={(e) => {
                const v = e.target.value
                if (v.startsWith('recent:')) useCut(recent[Number(v.slice(7))].design)
                else apply({ cut: v })
              }}
            >
              <option value={sourceCut}>Current cut · {ws.design.title}</option>
              {book.cuts.length > 0 && (
                <optgroup label="Embedded cuts">
                  {book.cuts.map((d, i) => (
                    <option key={i} value={snapshotId(i)}>
                      {d.title} · {i + 1}
                    </option>
                  ))}
                </optgroup>
              )}
              {recent.length > 0 && (
                <optgroup label="Copy from recent projects">
                  {recent.map((d, i) => (
                    <option key={d.id} value={'recent:' + i}>
                      {d.design.title}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Example cuts">
                {catalog.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </optgroup>
            </select>
            <ChevronDown />
          </div>
          <button
            className="btn"
            disabled={busy}
            onClick={() => file.current?.click()}
            title="Embed cut from a file"
            aria-label="Embed cut from a file"
          >
            <FolderOpen />
          </button>
          <input
            ref={file}
            type="file"
            aria-label="Import stone file"
            hidden
            accept={projectTypes + ',.json'}
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void load(f)
            }}
          />
        </div>
        {busy && <p role="status">Reading cut…</p>}
        <div className="j-gem-color">
          <i style={{ backgroundColor: material.color }} />
          <Select
            label="Stone material"
            value={stone.material}
            options={[sourceColor, ...colors]}
            onChange={(v) => apply({ material: v })}
          />
        </div>
        <div className="j-tints">
          {materials.map((m) => (
            <button
              key={m.name}
              aria-label={m.name}
              title={m.name}
              aria-pressed={stone.material === m.name}
              onClick={() => apply({ material: m.name })}
            >
              <i style={{ backgroundColor: m.color }} />
            </button>
          ))}
        </div>
        {canLink && (
          <button
            className="j-linked"
            aria-pressed={!stone.size}
            onClick={() => apply({ size: stone.size ? 0 : Math.max(0.1, Math.min(60, original)) })}
          >
            {stone.size ? <Unlink /> : <Link2 />}Follow source width{' '}
            <span>{millimeters(original)}</span>
          </button>
        )}
        {key === 'accent' && p.style === 'Rivière' ? (
          <p>Width follows the graduation in Design. Individual stones can override it.</p>
        ) : (
          <Amount
            label="Stone width"
            dimension={key === 'halo' ? 'haloSize' : key === 'accent' ? 'accentSize' : 'size'}
            value={w}
            min={key === 'halo' ? 0.6 : key === 'accent' ? 0.5 : 0.1}
            digits={2}
            onChange={(size) => apply({ size }, 'size')}
          />
        )}
        <Amount
          label="Rotation"
          dimension="rotation"
          unit="°"
          sliding
          value={stone.rotation}
          onChange={(rotation) => apply({ rotation }, 'rotation')}
        />
        {override && (
          <>
            <Field label="Local setting">
              <Select
                label="Local setting"
                value={place!.mount}
                options={choices.mount}
                onChange={(v) => apply({ mount: v as Piece['mount'] })}
              />
            </Field>
            {canShift(p, id) && (
              <Amount
                label="Position shift"
                dimension="offset"
                value={shift}
                onChange={(offset) => apply({ offset }, 'offset')}
              />
            )}
          </>
        )}
        <p>
          {material.name} ·{' '}
          {dimensions([w, (w * mesh.size[1]) / mesh.size[0], (w * mesh.size[2]) / mesh.size[0]])}
        </p>
        <button className="j-inline" onClick={editFacets}>
          <Gem />
          {stone.cut === sourceCut ? 'Edit linked facets' : 'Edit facets in a new project'}
        </button>
        {stone.cut === sourceCut ? (
          <p>Linked to the cut studio. Changes to the facets update this setting.</p>
        ) : (
          <p>
            The new project links every use of this cut to the editor. Each setting keeps its size
            and material overrides.
          </p>
        )}
      </Section>
    </>
  )
}
