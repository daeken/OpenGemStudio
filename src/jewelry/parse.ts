import type { Design } from '../core/types'
import {
  capacity,
  catalog,
  choices,
  colors,
  kinds,
  lines,
  ranges,
  snapshot,
  snapshotId,
  sourceColor,
  sourceCut,
  type Book,
  type Dimension,
  type Piece,
  type Stone,
  type Override,
} from './model'

function check(test: unknown, what: string): asserts test {
  if (!test) throw Error('Invalid jewelry ' + what + '.')
}
function obj(value: unknown) {
  check(value && typeof value === 'object' && !Array.isArray(value), 'record')
  return value as Record<string, unknown>
}
function list(value: unknown, max: number) {
  check(Array.isArray(value) && value.length <= max, 'list')
  return value as unknown[]
}
function one<T extends string>(v: unknown, options: readonly T[], key: string): T {
  check(typeof v === 'string' && options.includes(v as T), key)
  return v as T
}
function quantity(key: Dimension, v: unknown) {
  const [low, high, step] = ranges[key]
  check(typeof v === 'number' && v >= low && v <= high && (step !== 1 || Number.isInteger(v)), key)
  if (key === 'size') check(v === 0 || v >= 0.1, key)
  return v
}
export function parseBook(value: unknown, parseCut: (x: unknown) => Design): Book {
  const root = obj(value)
  check(root.version === 1, 'version')
  const cuts = list(root.cuts, capacity.cuts).map((x) => snapshot(parseCut(x)))
  const sources = [sourceCut, ...catalog, ...cuts.map((_, i) => snapshotId(i))]
  const tints = [sourceColor, ...colors]
  function stone(input: unknown, key: 'size' | 'accentSize' | 'haloSize'): Stone {
    const s = obj(input)
    return {
      cut: one(s.cut, sources, 'cut'),
      material: one(s.material, tints, 'gem material'),
      rotation: quantity('rotation', s.rotation),
      size: quantity(key, s.size),
    }
  }
  function overrides(input: unknown) {
    const edits: Record<string, Override> = {}
    const entries = Object.entries(obj(input))
    check(entries.length <= 81, 'stone count')
    for (const [key, v] of entries) {
      check(/^(?:0|-?[1-9]\d?)$/.test(key) && Math.abs(Number(key)) <= 40, 'stone position')
      const s = obj(v)
      edits[key] = {
        ...(s.cut !== undefined && { cut: one(s.cut, sources, 'cut') }),
        ...(s.material !== undefined && { material: one(s.material, tints, 'gem material') }),
        ...(s.mount !== undefined && { mount: one(s.mount, choices.mount, 'setting') }),
        ...(s.size !== undefined && { size: quantity('size', s.size) }),
        ...(s.rotation !== undefined && { rotation: quantity('rotation', s.rotation) }),
        ...(s.offset !== undefined && { offset: quantity('offset', s.offset) }),
      }
    }
    return edits
  }
  const pieces = list(root.pieces, capacity.pieces).map((x): Piece => {
    const p = obj(x)
    const kind = one(p.kind, kinds, 'type')
    check(typeof p.name === 'string' && p.name.length <= 80, 'name')
    check(typeof p.notes === 'string' && p.notes.length <= 4000, 'notes')
    const params = {} as Pick<Piece, Extract<keyof Piece, Dimension>>
    for (const k of Object.keys(ranges) as Dimension[]) {
      if (
        k !== 'size' &&
        k !== 'rotation' &&
        k !== 'offset' &&
        k !== 'accentSize' &&
        k !== 'haloSize'
      )
        params[k] = quantity(k, p[k])
    }
    const styles = Object.fromEntries(
      Object.entries(choices).map(([k, opts]) => [k, one(p[k], opts, k)]),
    ) as Pick<Piece, keyof typeof choices>
    const flag = (k: string) => {
      const v = p[k]
      check(typeof v === 'boolean', k)
      return v
    }
    return {
      ...params,
      ...styles,
      kind,
      style: one(p.style, lines[kind], 'style'),
      name: p.name,
      notes: p.notes,
      mirror: flag('mirror'),
      chain: flag('chain'),
      backs: flag('backs'),
      main: stone(p.main, 'size'),
      accent: stone(p.accent, 'accentSize'),
      halo: stone(p.halo, 'haloSize'),
      edits: overrides(p.edits),
    }
  })
  const active = root.active
  check(
    typeof active === 'number' && Number.isInteger(active) && active >= 0 && active < pieces.length,
    'selection',
  )
  const name = root.name
  check(name === undefined || (typeof name === 'string' && name.length <= 100), 'collection name')
  return { version: 1, pieces, active, cuts, ...(name !== undefined && { name }) }
}
