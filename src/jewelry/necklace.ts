import { add, mul, clamp, clean, type Vec } from '../core/math'
import { axis, move, at, angles, loft, rod, type Axis } from './geometry'
import { Builder, millimeters } from './scene'
import { setStone, reach, anchor, head, type Head } from './settings'
import { trackFrame, chainTrack, closure, strand, linkSize, span, eye, type Curve } from './chains'
import { north, tab, tabExtent, dropLength } from './drops'

interface Stop {
  h: Head
  f: Axis
  center: number
  from: number
  to: number
  group: string
}

export function necklace(b: Builder) {
  const p = b.p
  const tennis = p.style === 'Tennis',
    riviere = p.style === 'Rivière',
    swag = p.style === 'Festoon'
  const charms = p.style === 'Charms',
    tail = p.style === 'Lariat' || swag
  const track = chainTrack(b)
  const { along } = track
  const half = track.length / 2
  const c = closure(b, along, half)
  const gauge = tennis ? p.wire : linkSize(b).gauge
  const ringRadius = (charms ? 2.04 : 1.39) * gauge,
    ringWire = 0.79 * gauge
  const margin = 2 * ringRadius + 0.05
  const center = head(b, 0, 'Center', p.main)
  const pairs = p.pairs
  const stops: Stop[] = []
  const front = tail ? head(b, 40, 'Drop anchor', p.accent, true) : center
  const step =
    p.spacing || (riviere || tail || tennis ? 0 : (track.length - 2 * c) / (2 * pairs + 1))
  function station(h: Head, s: number) {
    const f = trackFrame(along, s)
    const lf = reach(h, Math.PI),
      rt = reach(h, 0)
    const a = charms ? ringRadius : lf + (tennis ? 0 : margin)
    const d = charms ? ringRadius : rt + (tennis ? 0 : margin)
    const group = 'Station · ' + h.title
    const t = move(f, 0, 0, -h.rail)
    if (charms) {
      const launch = move(f, 0, -ringRadius)
      const child = move(launch, 0, -dropLength(b) - tabExtent(h, north, p.wire), -h.rail)
      setStone(b, h, child, group)
      const attach = tab(b, h, child, north, group)
      eye(b, f, ringRadius, ringWire, 'Eye · ' + h.title)
      span(b, launch.o, attach, 0, 'Dangle · ' + h.title, 0.73, {
        first: ringWire,
        last: p.wire * 0.83,
      })
    } else {
      setStone(b, h, t, group)
      if (!tennis)
        for (const sign of [-1, 1]) {
          const start = anchor(h, t, sign > 0 ? 0 : Math.PI)
          const r = Math.min(gauge, h.g)
          const loop = trackFrame(along, s + (sign > 0 ? d - ringRadius : -a + ringRadius))
          eye(b, loop, ringRadius, ringWire, group, 'Setting eye', h.id)
          b.add(
            'Link lug',
            rod(start, move(loop, -sign * ringRadius).o, r * 0.4),
            axis(),
            group,
            h.id,
          )
        }
    }
    stops.push({ h, f: t, center: s, from: s - a, to: s + d, group })
  }
  station(front, front.shift)
  const n = tail ? Math.min(18, pairs) : pairs
  for (const sign of [-1, 1]) {
    let cursor = reach(front, sign < 0 ? Math.PI : 0)
    const sides = Array.from({ length: n }, (_, j) => {
      const i = j + 1
      const accent = riviere
        ? {
            ...p.accent,
            size: Math.max(
              0.5,
              center.jewel.mesh.box.size[0] * (1 - ((1 - p.graduate / 100) * i) / n),
            ),
          }
        : p.accent
      return head(b, i * sign, (sign < 0 ? 'Left ' : 'Right ') + i, accent, true)
    })
    const gap = tennis
      ? (half - c - cursor - sides.reduce((sum, h) => sum + reach(h, 0) + reach(h, Math.PI), 0)) /
        (n + (c ? 1 : 0.5))
      : 0
    for (const [j, h] of sides.entries()) {
      const radius = reach(h, sign < 0 ? 0 : Math.PI)
      const s = step
        ? step * (j + 1)
        : cursor + radius + (tennis ? gap : tail ? 12 : 2 * margin + p.link * 0.54)
      station(h, sign * s + h.shift)
      cursor = s + reach(h, sign < 0 ? Math.PI : 0)
    }
  }
  stops.sort((a, b) => a.center - b.center)
  let prev = -half + c
  let pitch = 0
  const pins: number[] = []
  function hinge(end: number, i: number, before?: Stop, after?: Stop) {
    const diameter = articulate(b, along, prev, end, i, before, after)
    if (diameter) pins.push(diameter)
  }
  for (const [i, stop] of stops.entries()) {
    const length = stop.from - prev
    if (length < -0.001)
      b.warn('Settings overlap along the chain. Try fewer pairs, more spacing or smaller stones.')
    if (stop.to > half - c || stop.from < -half + c)
      b.warn('A station reaches the clasp. Increase the chain length or shorten the layout.')
    if (i) pitch += stop.center - stops[i - 1].center
    if (tennis) {
      const before = i ? stops[i - 1] : undefined
      if (before || c) hinge(stop.from, i, before, stop)
    } else if (i || c)
      strand(
        b,
        along,
        clamp(prev, -half + c, half - c),
        clamp(stop.from, -half + c, half - c),
        'Span ' + i,
        1,
        { first: i ? ringWire : c ? gauge * 0.83 : 0, last: ringWire },
      )
    prev = Math.max(prev, stop.to)
  }
  if (tennis) {
    hinge(
      c ? half - c : stops[0].from + track.length,
      stops.length,
      stops.at(-1),
      c ? undefined : stops[0],
    )
    if (pins.length) {
      const low = clean(Math.min(...pins), 3)
      const high = clean(Math.max(...pins), 3)
      b.info('Hinges', String(pins.length))
      b.info('Pin diameter', (low === high ? high : low + '–' + high) + ' mm')
    }
  } else
    strand(b, along, prev, c ? half - c : stops[0].from + track.length, 'Chain', 1, {
      first: ringWire,
      last: c ? gauge * 0.83 : ringWire,
    })
  if (tail) {
    const top = stops.find((s) => s.h.id === 40)!
    const attach = tab(b, top.h, top.f, -north, top.group)
    const bottom = axis(
      add(attach, [center.shift, -dropLength(b) - tabExtent(center, north, p.wire), -center.rail]),
    )
    setStone(b, center, bottom, 'Center drop')
    const terminal = tab(b, center, bottom, north, 'Center drop')
    span(b, attach, terminal, 0, 'Lariat', 1, { first: p.wire * 0.83, last: p.wire * 0.83 })
    if (swag && stops.length > 1) {
      const size = Math.min(0.55, 1.18 / p.swags)
      const { gauge } = linkSize(b, size)
      // Keep at least 22.5° at either edge of the quadrant clear for
      // the heavier main chain and the central drop.
      const inset = north / Math.min(4, p.swags + 1)
      const pitchAngle = (north - 2 * inset) / Math.max(1, p.swags - 1)
      for (let i = 1; i < stops.length; i++) {
        const l = stops[i - 1],
          r = stops[i]
        // Each drape gets separate eyes on the lower rim. Sharing a single
        // anchor would put the end links of several rows in the same place.
        for (let tier = 1; tier <= p.swags; tier++) {
          const angle = north - inset - pitchAngle * (tier - 1)
          const a = tab(b, l.h, l.f, -north + angle, l.group, gauge)
          const c = tab(b, r.h, r.f, -north - angle, r.group, gauge)
          span(b, a, c, (p.depth * tier) / p.swags, 'Swag ' + i + ' · ' + tier, size, {
            first: gauge * 0.83,
            last: gauge * 0.83,
          })
        }
      }
      b.info('Swags', p.swags + ' × ' + (stops.length - 1) + ' spans')
      b.info('Drape wire', millimeters(gauge))
    }
  }
  b.info('Stations', String(stops.length))
  if (n) b.info('Mean pitch', millimeters(pitch / (n * 2)))
  if (riviere && n)
    b.info(
      'Graduation',
      clean(center.jewel.mesh.box.size[0], 2) +
        ' → ' +
        millimeters(stops[0].h.jewel.mesh.box.size[0]),
    )
  if (tennis && step > p.accent.size + 2 * p.gauge + 3)
    b.warn('Tennis settings are far apart. Add pairs for a closer fit.')
}

/** A pin passes through three separate knuckles. The two outer ones belong
 * to one setting and the middle one to the next. Size the bearing to the gap. */
function articulate(
  b: Builder,
  along: Curve,
  start: number,
  end: number,
  index: number,
  before?: Stop,
  after?: Stop,
) {
  const span = end - start
  if (span < 0.18) {
    b.warn('There is no space for a hinge. Reduce the pair count.')
    return
  }
  const g = Math.min(
    b.p.wire,
    span * 0.59,
    before?.h.g ? 1.6 * before.h.g : 1,
    after?.h.g ? 1.6 * after.h.g : 1,
  )
  if (g < 0.34) b.warn('Some hinges are very narrow. Try fewer pairs or a longer chain.')
  if (span > Math.max(3, b.p.accent.size + 2 * b.p.gauge + 1))
    b.warn('Tennis settings are far apart. Add pairs for a closer fit.')
  const f = trackFrame(along, (start + end) / 2)
  const pin = 'Pin · ' + (index + 1)
  const sleeve = (y: number, half: number, side: 1 | -1, stop?: Stop) => {
    const group =
      stop?.group ??
      (b.p.clasp === 'Toggle' ? (side < 0 ? 'Toggle bar' : 'Toggle ring') : 'Barrel ' + -side)
    const seat = stop
      ? anchor(stop.h, stop.f, side < 0 ? 0 : Math.PI)
      : along(side < 0 ? start : end)
    const tip = at(f, g * side * 0.51, y * g)
    const root = add(seat, mul(f.y, y * g * 0.49))
    const diameter = half * 0.76
    const profile = [
      [0.3, -1],
      [0.48, -1],
      [0.54, -0.78],
      [0.54, 0.78],
      [0.48, 1],
      [0.3, 1],
      [0.28, 0.87],
      [0.28, -0.87],
    ]
    const loop = b.cached('hinge' + [half, g], () =>
      loft(
        angles(24).map((t) =>
          profile.map(([r, z]): Vec => [Math.cos(t) * r * g, half * z * g, Math.sin(t) * r * g]),
        ),
      ),
    )
    b.add('Knuckle', loop, move(f, 0, y * g), group, stop?.h.id)
    b.add('Hinge arm', rod(root, tip, Math.min(0.205, diameter) * g, 12), axis(), group, stop?.h.id)
  }
  sleeve(-0.94, 0.34, -1, before)
  sleeve(0, 0.48, 1, after)
  sleeve(0.94, 0.34, -1, before)
  b.add('Hinge pin', rod(at(f, 0, -1.49 * g), at(f, 0, 1.49 * g), g * 0.21, 16, false), axis(), pin)
  for (const sign of [-1, 1]) {
    b.add(
      'Pin head',
      rod(at(f, 0, sign * 1.38 * g), at(f, 0, sign * 1.57 * g), g * 0.41, 16, false),
      axis(),
      pin,
    )
  }
  return g * 0.42
}
