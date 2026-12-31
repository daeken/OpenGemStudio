import { add, lerp, clamp, TAU, type Vec } from '../core/math'
import { Builder, millimeters } from './scene'
import {
  axis,
  at,
  move,
  oval,
  wire,
  rod,
  bead,
  sample,
  bend,
  X,
  Y,
  Z,
  O,
  type Axis,
} from './geometry'
import { setStone, head, anchor, reach, type Head } from './settings'
import { strand, span, eye, chainTrack, closure, linkSize } from './chains'

export const north = Math.PI / 2
// Scale fine drape eyes to the wire, even on a heavier mounting.
const eyeRadius = (h: Head, size: number) => Math.max(size * 1.27, Math.min(h.g, 0.83, size * 1.44))
export const tabExtent = (h: Head, angle: number, size: number) =>
  reach(h, angle) + 2 * eyeRadius(h, size)
export function dropLength(b: Builder, minWires = 1.6) {
  const length = Math.max(b.p.drop, minWires * b.p.wire)
  if (length > b.p.drop)
    b.warn('A drop was extended to fit the end links. Check the connection in Metal view.')
  return length
}
export function tab(b: Builder, h: Head, f: Axis, a: number, group: string, size = b.p.wire) {
  const g = Math.min(size, h.g * 1.24)
  const start = anchor(h, f, a)
  const distance = reach(h, a)
  const rc = eyeRadius(h, size)
  const dx = Math.cos(a),
    dy = Math.sin(a)
  const tip = move(f, dx * (distance + rc), dy * (distance + rc), h.rail)
  const foot = at(tip, -dx * rc, -dy * rc)
  if (h.halo) {
    const behind = anchor(h, f, a, true)
    const r = distance + 0.15 * g
    const mount = at(f, dx * r, dy * r, h.halo.depth)
    b.add('Under-halo lug', rod(behind, mount, g * 0.46, 12), axis(), group, h.id, 1)
    b.add('Lug', rod(mount, foot, g * 0.46, 12), axis(), group, h.id, 1)
  } else b.add('Lug', rod(start, foot, g * 0.5, 10), axis(), group, h.id, 1)
  eye(b, tip, rc, g * 0.83, group, 'Setting eye', h.id)
  return at(tip, dx * rc, dy * rc)
}
function bail(b: Builder, end: Vec, group: string) {
  const p = b.p,
    r = p.bail * 0.5 + p.wire * 0.5
  const center = add(end, [0, r * 1.52 - p.wire * 1.07, 0])
  const f = axis(center, Y, Z)
  b.add('Bail', oval(r * 1.52, r, p.wire / 2, 44, 14), f, group)
  if (p.chain) {
    const { len } = linkSize(b)
    if (len * 0.65 > p.bail) b.warn('The chain may be too thick for the bail.')
  }
  return center
}
function stud(b: Builder, h: Head, f: Axis, group: string) {
  const p = b.p,
    g = p.wire
  const back = move(f, 0, 0, -h.depth - p.rise - g * 0.65)
  const end = move(back, 0, 0, -p.post)
  for (const sign of [-1, 1]) {
    const a = anchor(h, f, sign === 1 ? 0 : Math.PI, true)
    const t = lerp(a, back.o, 0.35)
    t[2] = back.o[2]
    b.add('Back bridge', wire(bend(a, t, t, back.o), Math.min(h.g * 0.42, g / 2)), axis(), group)
  }
  b.add('Post', rod(back.o, end.o, g * 0.5, 18), axis(), group)
  b.add('Post foot', bead(g, g, g * 0.51), back, group)
  if (!p.backs) return
  const stop = move(back, 0, 0, -p.post * 0.67)
  const clasp = 'Clutch · ' + group
  b.add('Clutch collar', oval(g * 1.23, g * 1.23, g * 0.47), stop, clasp)
  for (const s of [-1, 1]) {
    const points = sample(52, (t) => {
      const a = Math.PI + t * TAU * 1.11
      const r = (2.15 - t * 1.05) * g
      return at(stop, s * (3.34 * g + Math.cos(a) * r), 0, -g * 1.22 * t + r * Math.sin(a))
    })
    b.add('Clutch scroll', wire(points, g * 0.43, false, Y), axis(), clasp)
  }
}
function fitting(b: Builder, end: Vec, group: string, side: number) {
  const p = b.p,
    g = p.wire
  const linked = p.style !== 'Chandelier' && p.drop > 0
  if (!linked) end = add(end, [0, -g * 0.86, 0])
  if (p.style === 'Hoop') {
    const rc = g * 1.33,
      loop = add(end, [0, rc, 0])
    eye(b, linked ? axis(loop) : axis(loop, Y, Z), rc, g * 0.8, group, 'Hoop eye')
    const r = p.hoop * 0.5
    const center = add(end, [0, r + 2 * rc + g * 0.33, 0])
    const theta = side * 0.87
    const plane = axis(center, [Math.cos(theta), 0, Math.sin(theta)], Y)
    const path = sample(94, (t) => {
      const a = north + 0.098 + (TAU - 0.196) * t
      return at(plane, r * Math.cos(a), r * Math.sin(a))
    })
    b.add('Hoop', wire(path, g * 0.87), axis(), group)
    b.add('Hinge pin', rod(path[0], path.at(-1)!, g * 0.42), axis(), group)
  } else {
    const t = axis(end, Z, Y)
    eye(b, move(t, 0, g * 1.13), g * 1.13, g, group, 'Hook eye')
    const a = at(t, 0, g * 2),
      c = at(t, -7, 11)
    const path = [
      ...bend(a, at(t, 2.3, 8), at(t, 2, 16), c, 18),
      ...bend(c, at(t, -9, 10), at(t, -9, 5), at(t, -13, 1), 13).slice(1),
    ]
    b.add('Ear hook', wire(path, g / 2, false, X), axis(), group)
    b.add('Hook bead', bead(g, g * 1.32, g), axis(at(t, 0, g * 2.8)), group)
  }
}

export function drops(b: Builder) {
  const p = b.p,
    ear = p.kind === 'Earrings',
    fan = p.style === 'Chandelier'
  const tabWire = p.wire * 0.83
  const center = head(b, 0, ear ? 'Left earring' : 'Center', p.main)
  const right = ear ? head(b, 1, 'Right earring', p.main) : center
  const pairCount = fan ? clamp(p.pairs, 1, 5) : 0
  // The second stone may have independent dimensions. Leave room for both
  // settings, the hoop or clutch and the outer drops of a chandelier.
  function reachX(h: Head) {
    if (fan)
      return (
        h.radius +
        (p.spacing || p.accent.size + 1.8) * (pairCount - 0.4) +
        p.accent.size / 2 +
        p.gauge
      )
    if (p.style === 'Hoop') return Math.max(h.radius, (p.hoop / 2) * Math.cos(0.87) + p.wire * 0.87)
    if (p.style === 'Stud' && p.backs) return Math.max(h.radius, p.wire * 5.7)
    return h.radius
  }
  const distance = ear ? (reachX(center) + reachX(right) + p.separation) / 2 : 0
  let through = O
  for (const s of ear ? [-1, 1] : [0]) {
    const group = ear ? (s < 0 ? 'Left earring' : 'Right earring') : 'Pendant'
    const h = s === 1 ? right : center
    const f = axis([s * distance, 0, 0])
    setStone(b, h, f, group)
    if (p.style === 'Stud') {
      stud(b, h, f, group)
      continue
    }
    let attach = p.style === 'Slide' ? O : tab(b, h, f, north, group)
    if (fan) {
      const r = p.spacing || p.accent.size + 1.8
      const wide = h.radius + r * (pairCount - 0.4)
      const y = attach[1] + p.drop + p.depth + 1 + 3 * p.wire
      const top: Vec = [attach[0], y, attach[2]]
      const yoke = (t: number): Vec => add(top, [t * wide, -p.depth * 0.48 * t * t, 0])
      const frame = 'Yoke · ' + group
      b.add(
        'Yoke',
        wire(
          sample(42, (t) => yoke(t * 2 - 1)),
          p.wire * 0.68,
        ),
        axis(),
        frame,
      )
      const hanger = (o: Vec) => {
        const r = p.wire * 1.29
        const hook = axis(add(o, [0, -r - 0.5 * p.wire, 0]))
        eye(b, hook, r, p.wire * 0.73, frame, 'Suspension eye')
        return at(hook, 0, -r)
      }
      span(b, attach, hanger(top), 0, group + ' center drop', 0.76, {
        first: tabWire,
        last: p.wire * 0.73,
      })
      for (const sign of [-1, 1])
        for (let i = 1; i <= pairCount; i++) {
          const id = (ear ? (s < 0 ? 1 : 11) : 0) + i
          const label =
            (ear ? (s < 0 ? 'L · ' : 'R · ') : '') + (sign === 1 ? 'Right ' : 'Left ') + i
          const side = head(b, id * sign, label, p.accent, true)
          const t = (sign * (wide - r * (pairCount - i))) / wide
          const parent = hanger(yoke(t))
          const o: Vec = [parent[0] + side.shift, (p.depth * i) / pairCount, h.rail - side.rail]
          const child = axis(o),
            name = group + ' · ' + label
          setStone(b, side, child, name)
          const start = tab(b, side, child, north, name)
          if (start[1] > parent[1]) b.warn('A drop reaches the yoke. Increase the drop length.')
          span(b, start, parent, 0, 'Drop · ' + name, 0.68, { first: tabWire, last: p.wire * 0.73 })
        }
      eye(b, move(axis(top), 0, p.wire * 1.87), p.wire * 1.46, p.wire * 0.76, frame)
      attach = add(top, [0, p.wire * 3.33, 0])
    } else if (p.style === 'Drop') {
      const extra = head(b, 1, 'Upper stone', p.accent, true)
      const f = axis(
        add(attach, [extra.shift, dropLength(b) + tabExtent(extra, -north, p.wire), -extra.rail]),
      )
      setStone(b, extra, f, 'Upper setting')
      const lower = tab(b, extra, f, -north, 'Upper setting')
      span(b, attach, lower, 0, 'Drop chain', 0.78, { first: tabWire, last: tabWire })
      attach = tab(b, extra, f, north, 'Upper setting')
    } else if (ear && p.drop > 0) {
      const top = add(attach, [0, dropLength(b, p.style === 'Hoop' ? 1.6 : 3.5), 0])
      span(b, attach, top, 0, group + ' drop', 0.78, {
        first: tabWire,
        last: p.style === 'Hoop' ? 0.8 * p.wire : -p.wire,
      })
      attach = top
    }
    if (ear) fitting(b, attach, 'Finding · ' + group, s)
    else if (p.style === 'Slide') {
      const r = p.bail / 2 + p.wire / 2
      through = at(f, 0, reach(h, north) * 0.45, -h.depth - r)
      for (const sign of [-1, 1]) {
        const o = add(through, [sign * h.radius * 0.43, 0, 0])
        b.add('Slide channel', oval(r, r, p.wire * 0.5), axis(o, Y, Z), group)
        const a = anchor(h, f, sign > 0 ? 0.6 : Math.PI - 0.6, true)
        b.add('Slide bridge', rod(a, add(o, [0, 0, r]), p.wire * 0.58), axis(), group)
      }
    } else through = bail(b, attach, 'Bail')
  }
  if (!ear && p.chain) {
    const path = chainTrack(b),
      d = path.along(0)
    const along = (s: number) => add(through, [path.along(s)[0], path.along(s)[1] - d[1], 0])
    const half = path.length / 2
    const c = closure(b, along, half)
    strand(
      b,
      along,
      -half + c,
      half - c,
      'Chain',
      1,
      c ? { first: linkSize(b).gauge * 0.83, last: linkSize(b).gauge * 0.83 } : {},
    )
  }
  if (ear) b.info('Pair centers', millimeters(2 * distance))
  if (p.style === 'Stud') b.info('Post', millimeters(p.post) + ' × ' + millimeters(p.wire))
  if (p.style === 'Hoop') b.info('Hoop', millimeters(p.hoop) + ' Ø')
}
