import { add, sub, mul, unit, dist, lerp, clamp, TAU, type Vec } from '../core/math'
import { Builder, millimeters } from './scene'
import {
  axis,
  at as locate,
  move,
  loft,
  oval,
  rod,
  sample,
  wire,
  angles,
  Z,
  type Axis,
} from './geometry'
import { pathLength } from './cut'

export type Curve = (distance: number) => Vec
export function trackFrame(at: Curve, s: number, halfPitch = 0) {
  const d = halfPitch || 0.01
  const a = at(s - d),
    c = at(s + d)
  const t = unit(sub(c, a))
  const y = unit([-t[1], t[0], 0])
  // A rigid link spans the chord between its two joints. A tangent placed
  // at mid-arc spreads the tips apart at the bottom of a deep drape.
  return axis(halfPitch ? lerp(a, c, 0.5) : at(s), t, y)
}

/** Parameterize by arc length, not by angle, so an oval doesn't crowd the
 * links on its narrow end. Size here is the laid-out path including clasp. */
export function chainTrack(b: Builder) {
  const p = b.p,
    r = p.aspect / 100
  const outline = sample(840, (t) => [r * Math.sin(TAU * t), -Math.cos(TAU * t), 0] as Vec, true)
  const k = p.length / pathLength(outline).length
  const track = pathLength(outline.map((v) => mul(v, k)))
  b.info('Chain path', millimeters(p.length))
  b.info('Layout', millimeters(2 * r * k) + ' × ' + millimeters(k * 2))
  return track
}
export function linkSize(b: Builder, scale = 1) {
  const len = b.p.link * scale
  const gauge = Math.min(b.p.wire * scale, len * 0.212)
  if (gauge < b.p.wire * scale - 0.0001)
    b.warn('Wire was thinned to leave a clear opening through each link.')
  return { len, gauge, pitch: len - 2.15 * gauge }
}
export function eye(
  b: Builder,
  f: Axis,
  radius: number,
  gauge: number,
  group: string,
  name = 'Jump ring',
  station: number | null = null,
) {
  const r = Math.min(radius * 0.4, gauge / 2)
  b.add(
    name,
    b.cached('eye' + [radius, r], () => oval(radius, radius, r, 24, 10)),
    f,
    group,
    station,
  )
}
/** Signed diameters of the end wires. Positive eyelets lie in the layout
 * plane. A negative end is a transverse bar or upright eyelet. End points
 * sit on the centerline of the wire which the last link must pass around. */
export interface Ends {
  first?: number
  last?: number
}

function cable(rx: number, ry: number, r: number) {
  const side = rx - ry
  if (side < 0.001) return oval(rx, ry, r, 28, 10)
  // Straight flanks provide more inside clearance than an ellipse at the tips.
  const half = sample(
    12,
    (t) => [side + ry * Math.sin(t * Math.PI), -ry * Math.cos(t * Math.PI), 0] as Vec,
  )
  return wire([...half, ...half.map((p) => mul(p, -1))], r, true, Z, 10)
}
export function strand(
  b: Builder,
  at: Curve,
  start: number,
  end: number,
  name: string,
  scale = 1,
  ends: Ends = {},
) {
  const L = end - start
  const { len, gauge, pitch } = linkSize(b, scale)
  if (L < 0.05) return
  const { first = 0, last = 0 } = ends
  if (b.p.links === 'Rope' && L > 1.5 * len) {
    // A solid cord needs its own terminal loops. End the twist inside each
    // ferrule, leaving the adjacent soldered eye free to articulate.
    function terminal(s: number, dir: number, wire: number) {
      if (!wire) return 0
      const f = trackFrame(at, s)
      const r = gauge * 1.44,
        over = (gauge + Math.abs(wire)) * 0.6
      const loop = move(f, dir * (r - over))
      eye(b, wire > 0 ? axis(loop.o, f.x, f.z) : loop, r, gauge, name, 'Cord eye')
      const tip = locate(f, dir * 1.48 * gauge),
        base = locate(f, dir * 2.95 * gauge)
      b.add('Ferrule', rod(tip, base, 1.32 * gauge, 20, false), axis(), name)
      return 2.02 * gauge
    }
    const left = terminal(start, 1, first),
      right = terminal(end, -1, last)
    const closed = !first && !last && dist(at(start), at(end)) < 0.001
    const turns = Math.max(1, Math.round((L - left - right) / (len * 1.1)))
    const step = Math.min(4800, turns * 16)
    for (let j = 0; j < 3; j++) {
      const points = sample(
        step,
        (t) => {
          const angle = TAU * (t * turns + j / 3)
          const f = trackFrame(at, start + left + (L - left - right) * clamp(t, 0, 1))
          return add(
            f.o,
            add(mul(f.y, gauge * 0.65 * Math.sin(angle)), mul(f.z, gauge * 0.65 * Math.cos(angle))),
          )
        },
        closed,
      )
      b.add('Rope strand', wire(points, gauge * 0.59, closed, undefined, 9), axis(), name)
    }
    return
  }
  const g = Math.min(gauge, L * 0.76)
  const join = 1.2 * g
  const behind = (wire: number) => (wire ? (Math.abs(wire) + g) * 0.58 : join / 2)
  const a = behind(first),
    d = behind(last)
  const nominal = (L + a + d - join) / pitch
  let n = Math.max(1, Math.round(nominal))
  if (first && last) {
    // Alternate the two planes all the way into both eyes. A chain between
    // parallel eyes needs an odd number of links.
    const odd = first * last > 0
    n = odd
      ? Math.max(1, 2 * Math.round((nominal - 1) * 0.5) + 1)
      : Math.max(2, 2 * Math.round(nominal * 0.5))
  }
  if (!first && !last && dist(at(start), at(end)) < 0.001)
    n = Math.max(2, 2 * Math.round(nominal / 2))
  // Two links apart, both wires occupy the same plane. Preserve the end
  // orientations while reserving room for one wire between their tips.
  const run = L + a + d - join
  // The second link also shares a plane with the terminal eye, which
  // can be heavier than the chain itself.
  const minimumStep = Math.max(
    join + g * 1.12,
    a + (Math.abs(first) + g) * 0.55,
    d + (Math.abs(last) + g) * 0.55,
  )
  while (n > 2 && run / n < minimumStep) n -= 2
  const step = run / n
  const rx = (step + join) / 2
  const ry = Math.min(
    rx,
    Math.max(len * 0.226, g * 1.46, Math.max(Math.abs(first), Math.abs(last)) * 0.57 + g * 0.66),
  )
  if (step < g * 1.62 && n > 1)
    b.warn('A short section crowds the links. Increase spacing or reduce wire diameter.')
  const lastInPlane = last > 0
  const initial = first < 0 || (!first && !!last && lastInPlane === (n % 2 === 0)) ? 0 : 1
  const curb = b.p.links === 'Curb'
  // Curb links lie flat. Use an upright link to join each end, plus
  // a flat terminal link where the end eye is already upright.
  const incomingLinks = first < 0 ? 2 : first ? 1 : 0
  const outgoingLinks = last < 0 ? 2 : last ? 1 : 0
  const r = g / 2
  const shape = b.cached('link' + [rx, ry, r, curb], () => {
    if (!curb) return cable(rx, ry, r)
    const points = angles(32).map((a): Vec => [
      rx * Math.cos(a),
      ry * Math.sin(a),
      g * 0.73 * Math.sin(2 * a),
    ])
    return wire(points, r, true, Z, 10)
  })
  for (let i = 0; i < n; i++) {
    const mid = clamp(start - a + rx + i * step, start + 1e-5, end - 1e-5)
    // End links can extend through a heavier eye. Keep their chord on
    // this span and curve them with the adjacent links.
    const f = trackFrame(at, mid, Math.min(step / 2, mid - start, end - mid))
    const clasp = curb && (i < incomingLinks || i >= n - outgoingLinks)
    const straight = curb && !clasp
    const y = straight ? f.y : (initial + i) % 2 ? f.z : f.y
    // Untwist only the ends which mate with the upright terminal links.
    const incoming = straight && !!first && i === incomingLinks,
      outgoing = straight && !!last && i === n - outgoingLinks - 1
    const form = clasp
      ? b.cached('terminal' + [rx, ry, r], () => cable(rx, ry, r))
      : incoming || outgoing
        ? b.cached('transition' + [rx, ry, g, incoming, outgoing], () => {
            const path = angles(32).map((a): Vec => {
              const x = Math.cos(a)
              const flat = (incoming && x < 0) || (outgoing && x > 0)
              return [rx * x, ry * Math.sin(a), flat ? 0 : g * 0.73 * Math.sin(2 * a)]
            })
            return wire(path, r, true, Z, 10)
          })
        : shape
    b.add(straight ? 'Curb link' : 'Cable link', form, axis(f.o, f.x, y), name + ' · ' + (i + 1))
  }
}
/** A sagging or straight span between attachment points in a flat layout. */
export function span(
  b: Builder,
  a: Vec,
  c: Vec,
  drop: number,
  name: string,
  scale = 1,
  ends: Ends = {},
) {
  if (dist(a, c) < 0.001) return
  const dir = unit([c[1] - a[1], a[0] - c[0], 0])
  const path = pathLength(
    sample(70, (t) => {
      const q = lerp(a, c, t)
      return add(q, mul(dir, 4 * t * (1 - t) * drop))
    }),
    false,
  )
  strand(b, path.along, 0, path.length, name, scale, ends)
}

export function closure(b: Builder, at: Curve, s: number) {
  const p = b.p
  if (p.clasp === 'None') return 0
  const g = p.style === 'Tennis' ? p.wire : linkSize(b).gauge,
    r = Math.max(1.45, g * 1.75)
  const f = trackFrame(at, s)
  if (p.clasp === 'Barrel') {
    const half = r * 1.95,
      rc = Math.max(1.32 * g, r * 0.65),
      length = half + 2 * rc
    for (const sign of [-1, 1]) {
      const step = [
        [0.014, 0.84],
        [0.05, 1],
        [0.16, 1],
        [0.22, 0.94],
        [0.72, 0.94],
        [0.85, 0.9],
        [1, 0.5],
      ]
      const rows = step.map(([t, w]) =>
        angles(28).map((a) => [t * sign * half, w * r * Math.cos(a), r * w * Math.sin(a)] as Vec),
      )
      const group = 'Barrel ' + sign
      b.add('Barrel clasp', loft(rows, false), f, group)
      for (const t of [0.36, 0.61]) {
        const ring = axis(locate(f, sign * t * half), f.y, f.z)
        eye(b, ring, r * 0.936, r * 0.135, group, 'Collar')
      }
      if (p.style === 'Tennis') continue
      const stop = trackFrame(at, s + sign * (length - rc))
      eye(b, stop, rc, g * 0.83, group)
      b.add(
        'Clasp lug',
        rod(locate(f, sign * half), locate(stop, -sign * rc), g * 0.44),
        axis(),
        group,
      )
    }
    return p.style === 'Tennis' ? half : length
  }
  // A hinge joins the toggle directly. Omit end eyes on a tennis
  // setting so that the knuckles can rotate clear of the terminal lug.
  const outer = r * 2.35,
    rc = p.style === 'Tennis' ? 0 : 1.36 * g,
    end = outer + (rc ? 1.75 * g + 2 * rc : 2.35 * g)
  const ring = 'Toggle ring',
    bar = 'Toggle bar'
  eye(b, f, outer, g * 1.52, ring, ring)
  const h = outer * 1.45
  b.add(bar, rod([0, -h, g * 1.78], [0, h, g * 1.78], g * 0.72, 16), f, bar)
  // The bar passes above the ring. Its shank comes back through the opening
  // to a second eye on the opposite side of the closure.
  const left = trackFrame(at, s - end + rc),
    right = trackFrame(at, s + end - rc)
  if (rc) {
    eye(b, left, rc, g * 0.83, ring)
    eye(b, right, rc, g * 0.83, bar)
  }
  b.add('Toggle lug', rod(locate(f, -outer), locate(left, rc), g * 0.46, 12, !!rc), axis(), ring)
  b.add(
    'Toggle shank',
    wire(
      [
        locate(f, 0, 0, g * 1.78),
        locate(f, 0, 0, -1.62 * g),
        locate(f, outer + (rc ? 1.65 : 0.85) * g, 0, -1.62 * g),
        // Approach the hinge perpendicularly so the shank cap stays
        // clear of the middle knuckle on the adjacent setting.
        ...(rc ? [] : [locate(right, -0.64 * g)]),
        locate(right, -rc),
      ],
      g * 0.46,
      false,
      undefined,
      12,
    ),
    axis(),
    bar,
  )
  return end
}
