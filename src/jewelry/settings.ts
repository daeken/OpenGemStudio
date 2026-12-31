import { add, sub, mul, unit, dist, dot, lerp, RAD, type Vec } from '../core/math'
import {
  angles,
  at,
  loft,
  move,
  polar,
  rotate,
  rod,
  wire,
  Z,
  O,
  type Axis,
  type Form,
} from './geometry'
import { offset, perimeter, radiusAt, pathLength, type Jewel } from './cut'
import type { Piece, Stone } from './model'
import { Builder } from './scene'

export interface Head {
  id: number
  title: string
  stone: Stone
  jewel: Jewel
  mount: Piece['mount']
  /** Signed displacement along the underlying layout curve. */
  shift: number
  /** Width of one claw or of the rim. */
  g: number
  clearance: number
  angle: number
  count: number
  rotation: number
  /** Lower gallery, girdle rail and total depth relative to the belt. */
  bottom: number
  rail: number
  depth: number
  pad: number
  radius: number
  side: boolean
  halo?: { stone: Stone; jewel: Jewel; distance: number; pitch: number; depth: number }
}
export function head(b: Builder, id: number, title: string, initial: Stone, side = false): Head {
  const p = b.p
  const edit = p.edits[id]
  const stone = { ...initial, ...edit }
  const jewel = b.cut(stone)
  const { box } = jewel.mesh
  const short = Math.min(box.size[0], box.size[1])
  const mount =
    edit?.mount ??
    (side ? (p.mount === 'Bezel' || p.mount === 'Half bezel' ? 'Bezel' : 'Prong') : p.mount)
  const full = mount === 'Bezel' || mount === 'Half bezel'
  const g = Math.min(p.gauge * (side ? 0.78 : 1), short * (full ? 0.17 : 0.185))
  const clearance = Math.min(p.clearance, short * 0.12)
  if (!side && g < p.gauge - 0.001) b.warn('The setting gauge was reduced to suit a small stone.')
  if (!side && clearance < p.clearance - 0.001) b.warn('Clearance was limited on a small stone.')
  const rotation = stone.rotation * RAD
  const lower = -box.min[2]
  const bottom = -Math.max(jewel.halfBelt + g * 1.15, lower * 0.68)
  const rail = -jewel.halfBelt - g * 0.2
  const count = side ? 4 : p.prongs
  let depth = Math.max(lower, -bottom + 0.46 * g)
  const pad = clearance + g
  let radius = Math.max(...jewel.hull.map((v) => dist(O, v))) + pad
  let halo: Head['halo']
  if (mount === 'Halo') {
    const stone = p.halo,
      j = b.cut(stone)
    const r = Math.max(...j.hull.map((v) => dist(O, v)))
    halo = {
      stone,
      jewel: j,
      distance: pad + r + 0.09,
      pitch: 2 * r + Math.max(0.14, r * 0.22),
      depth: rail + j.mesh.box.min[2],
    }
    depth = Math.max(depth, -halo.depth + 0.18)
    radius += r * 2 + 0.35
  }
  return {
    id,
    title,
    stone,
    jewel,
    mount,
    shift: edit?.offset ?? 0,
    g,
    clearance,
    angle: p.angle * RAD,
    count,
    rotation,
    bottom,
    rail,
    depth,
    pad,
    radius,
    side,
    halo,
  }
}

/** Intersect the radial direction with the center of the gallery rail. */
export function edge(h: Head, theta: number) {
  const a = theta - h.rotation
  return radiusAt(h.jewel.hull, a) + h.clearance + h.g * 0.43
}
export function reach(h: Head, theta: number) {
  const d = polar(theta - h.rotation)
  return (
    Math.max(...h.jewel.hull.map((p) => dot(p, d))) + h.pad + (h.halo ? h.halo.pitch + 0.24 : 0)
  )
}
export function anchor(h: Head, f: Axis, a: number, lower = false) {
  const r = edge(h, a) * (lower ? 0.84 : 1)
  return at(f, r * Math.cos(a), r * Math.sin(a), lower ? h.bottom : h.rail)
}

function halo(
  b: Builder,
  h: Head,
  f: Axis,
  group: string,
  addMetal: (name: string, g: Form, t?: Axis) => void,
) {
  if (!h.halo) return
  const { distance, pitch, jewel, stone } = h.halo
  const outline = perimeter(h.jewel.hull, 0.14)
  const path = pathLength(outline.map((n) => offset(n, distance)))
  const room = Math.floor(path.length / pitch)
  const count = Math.min(room, 64)
  if (count < 3 || b.quantity + count > 420)
    throw Error(
      'This halo needs too many stones or cannot fit three. Adjust the halo size or use fewer halos.',
    )
  if (room > count) b.warn('A halo was spaced out to stay within 64 stones per setting.')
  const r = pitch * 0.43,
    d = h.rail
  const g = Math.min(r * 0.32, 0.27)
  const z = d + Math.max(jewel.mesh.box.min[2] * 0.55, -r * 0.76)
  const width = Math.min(distance - 0.05, r * 0.86)
  const profile = [
    [width, z + g * 0.26],
    [width, z - g * 0.48],
    [width - g * 0.4, z - g],
    [-width + g * 0.4, z - g],
    [-width, z - g * 0.48],
    [-width, z + g * 0.26],
    [-width + g * 0.5, z + g * 0.58],
    [width - g * 0.5, z + g * 0.58],
  ]
  const bed = b.cached(
    'bed' + [h.jewel.name, h.stone.cut, h.jewel.mesh.box.size, distance, width, z],
    () => loft(outline.map((n) => profile.map(([dx, y]) => offset(n, distance + dx, y)))),
  )
  addMetal('Halo gallery', bed)
  const pitchReal = path.length / count
  for (let i = 0; i < count; i++) {
    const t = pitchReal * i,
      q = path.along(t)
    const dir = unit(sub(path.along(t + 0.01), path.along(t - 0.01)))
    const a = Math.atan2(dir[1], dir[0])
    const base = move(f, q[0], q[1], d)
    b.stone(jewel, rotate(base, a + stone.rotation * RAD), group, h.id, 'Halo accent')
    const middle = path.along(t + pitchReal * 0.5)
    const out = unit(
      sub(path.along(t + pitchReal * 0.5 + 0.01), path.along(t + pitchReal * 0.5 - 0.01)),
    )
    const tip = Math.min(g * 0.38, jewel.mesh.box.max[2] * 0.38)
    const claw = b.cached('bead' + [g, z, d, tip], () =>
      rod([0, 0, z - d], [0, 0, tip], g * 0.78, 10),
    )
    for (const sign of [-1, 1]) {
      const at = add(middle, mul([out[1], -out[0], 0], sign * width * 0.62))
      addMetal('Halo bead', claw, move(f, at[0], at[1], d))
    }
    if (i % Math.max(1, Math.floor(count / 6)) === 0) {
      const angle = Math.atan2(q[1], q[0])
      const rim = radiusAt(h.jewel.hull, angle) + h.clearance + h.g * 0.38
      addMetal(
        'Halo bridge',
        rod(polar(angle, rim, d), [q[0], q[1], z], Math.min(h.g * 0.35, r * 0.33)),
      )
    }
  }
}

export function setStone(b: Builder, h: Head, base: Axis, group: string) {
  const f = rotate(base, h.rotation)
  const { jewel: j, mount, id, g, clearance: c, bottom, rail } = h
  const part = b.stone(j, f, group, id, mount)
  b.stations.push({
    id,
    part,
    title: h.title,
    origin: base.o,
    radius: h.radius,
    mount,
    stone: h.stone,
  })
  const metal = (name: string, form: Form, t = f) => {
    b.add(name, form, t, group, id, 1)
  }
  const rim = perimeter(j.hull, h.side ? 0.27 : 0.14)
  const key = JSON.stringify([h.stone.cut, j.mesh.box.size, g, c, h.side])
  const band = (z: number, k: number, r: number, name: string, thick: number) => {
    const shape = b.cached('rail' + key + [z, k, r, thick], () =>
      wire(
        rim.map((n) => offset(n, r, z, k)),
        thick,
        true,
        Z,
        h.side ? 8 : 12,
      ),
    )
    metal(name, shape)
  }
  const bezel = mount === 'Bezel' || mount === 'Half bezel'
  if (bezel) {
    const top = j.halfBelt + Math.min(g * 0.5, Math.max(g * 0.16, j.mesh.box.max[2] * 0.35))
    const minWidth = Math.min(j.mesh.box.size[0], j.mesh.box.size[1])
    // A turned inner lip, rounded outer arrises, tapered lower gallery.
    const profile = [
      [0.05, top - g * 0.26, 1 - (2 * (c + g * 0.37)) / minWidth],
      [0.15, top, 1 - (2 * (c + g * 0.3)) / minWidth],
      [0.72, top, 1],
      [0.94, top - g * 0.1, 1],
      [1, top - g * 0.32, 1],
      [1, rail, 1],
      [0.94, bottom, 0.84],
      [0.82, bottom - g * 0.15, 0.84],
      [0.18, bottom - g * 0.15, 0.84],
      [0.04, bottom, 0.84],
      [0.07, rail - g * 0.32, 1 - (2 * (c + 0.48 * g)) / minWidth],
      [0.03, rail + g * 0.09, 1 - (2 * (c + 0.44 * g)) / minWidth],
      [0.03, rail + g * 0.16, 1],
      [0.03, j.halfBelt, 1],
    ]
    const rows = rim.map((n) => profile.map(([r, z, k]) => offset(n, c + g * r, z, k)))
    if (mount === 'Bezel') {
      metal(
        'Bezel',
        b.cached('rim' + key, () => loft(rows)),
      )
    } else {
      band(rail, 1, c + g * 0.4, 'Girdle rail', g * 0.33)
      band(bottom, 0.84, c + g * 0.41, 'Lower gallery', g * 0.31)
      for (const a of [h.angle, h.angle + Math.PI]) {
        const center = polar(a)
        const active = rim.map((n) => dot(unit(n.p), center) > 0.47)
        const start = active.findIndex(
          (v, i) => v && !active[(i + active.length - 1) % active.length],
        )
        const run: Vec[][] = []
        if (start !== -1)
          for (let i = 0; i < rows.length && active[(i + start) % rows.length]; i++)
            run.push(rows[(i + start) % rows.length])
        if (run.length > 1) metal('Partial bezel', loft(run, false))
        else b.warn('A half bezel is too short. Adjust its angle or choose a full bezel.')
      }
    }
  } else {
    band(rail, 1, c + g * 0.43, 'Girdle rail', g * 0.35)
    band(bottom, 0.84, c + g * 0.41, 'Lower gallery', g * 0.33)
    for (const a of angles(h.count, h.angle)) {
      const r = radiusAt(j.hull, a)
      const toe = Math.min(r * 0.23, g * 0.41)
      const [x, y] = polar(a, r - toe)
      const z = j.heights(x, y)[1] + g * 0.055
      const [u, v] = polar(a, r - g * 0.1)
      const [low, high] = j.heights(u, v)
      const form = b.cached('claw' + key + [r, z, low, high], () => {
        const base = r * 0.84 + c + g * 0.42,
          outer = r + g * 0.28
        const from: Vec = [outer, 0, Math.max((low + high) * 0.5, z - g * 0.64, bottom + 0.48 * g)]
        const end: Vec = [r - toe, 0, z]
        const path: Vec[] = [
          [base, 0, bottom - g * 0.16],
          [base, 0, bottom],
          [outer, 0, Math.min(rail, from[2] - g * 0.14)],
          from,
          ...[0.3, 0.56, 0.78, 0.95, 1].map((t) =>
            lerp(lerp(from, [outer, 0, z], t), lerp([outer, 0, z], end, t), t),
          ),
        ]
        return wire(
          path,
          (t) => g * (t < 0.1 ? 0.37 : t < 0.5 ? 0.5 : t < 0.83 ? 0.43 : t < 1 ? 0.32 : 0.13),
          false,
          [0, 1, 0],
          h.side ? 10 : 16,
        )
      })
      metal('Claw', form, rotate(f, a))
    }
    halo(b, h, f, group, metal)
  }
}

/** Close-set accents use small beads and a low bearing let into the band.
 * The stone solid removes the rest of its seat during metal export. */
export function beadSet(b: Builder, h: Head, base: Axis, group: string) {
  const f = rotate(base, h.rotation)
  const { jewel: j, id, g } = h
  const part = b.stone(j, f, group, id, 'Bead')
  b.stations.push({
    id,
    part,
    title: h.title,
    origin: f.o,
    radius: h.radius,
    mount: 'Prong',
    stone: h.stone,
  })
  const nodes = perimeter(j.hull, 0.38)
  const key = JSON.stringify([h.stone.cut, j.mesh.box.size, g])
  const metal = (name: string, geometry: Form, t: Axis) => b.add(name, geometry, t, group, id, 1)
  const bearing = b.cached('bead seat' + key, () =>
    wire(
      nodes.map((n) => offset(n, g * 0.27, h.rail)),
      g * 0.37,
      true,
      Z,
      8,
    ),
  )
  metal('Bead seat', bearing, f)
  for (const angle of angles(4, Math.PI / 4)) {
    const r = radiusAt(j.hull, angle)
    const x = polar(angle, r - g * 0.27)
    const z = j.heights(x[0], x[1])[1]
    const post = b.cached('grain' + key + [r, z], () =>
      rod([r + g * 0.1, 0, h.rail - g * 1.3], [r + g * 0.14, 0, z], g * 0.56, 10),
    )
    metal('Bead', post, rotate(f, angle))
  }
}
