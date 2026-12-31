import { type Vec, add, sub, mul, clamp, lerp, unit, TAU, clean } from '../core/math'
import { axis, at, move, loft, wire, rod, sample, angles, bend, Y, type Axis } from './geometry'
import { head, anchor, reach, setStone, beadSet, edge, type Head } from './settings'
import { Builder, millimeters } from './scene'
import { pathLength } from './cut'
import type { Piece } from './model'

/** Centered lateral coordinate and height measured from the inside surface. */
export function profile(shape: Piece['shape']): [number, number][] {
  if (shape === 'Round') return angles(28).map((a) => [Math.cos(a) / 2, 0.5 + Math.sin(a) / 2])
  const side: [number, number][] =
    shape === 'Flat'
      ? [
          [0, 0],
          [0.41, 0],
          [0.46, 0.01],
          [0.49, 0.05],
          [0.5, 0.1],
          [0.5, 0.89],
          [0.492, 0.95],
          [0.46, 0.99],
          [0.41, 1],
          [0, 1],
        ]
      : shape === 'Court'
        ? [
            [0, 0],
            [0.2, 0.014],
            [0.34, 0.052],
            [0.43, 0.11],
            [0.484, 0.2],
            [0.5, 0.34],
            [0.492, 0.51],
            [0.462, 0.65],
            [0.415, 0.759],
            [0.332, 0.873],
            [0.236, 0.943],
            [0.11, 0.99],
            [0, 1],
          ]
        : [
            [0, 0],
            [0.34, 0.025],
            [0.452, 0.09],
            [0.498, 0.21],
            [0.5, 0.42],
            [0.467, 0.54],
            [0.1, 0.956],
            [0.045, 0.989],
            [0, 1],
          ]
  return [
    ...side,
    ...side
      .slice(1, -1)
      .reverse()
      .map(([x, y]): [number, number] => [-x, y]),
  ]
}

export function band(b: Builder) {
  const p = b.p,
    ring = p.kind === 'Ring',
    cuff = p.style === 'Cuff'
  const width = p.width,
    t = p.thickness,
    split = p.style === 'Split' || p.style === 'Split shank'
  const rx = (ring ? p.diameter : p.innerX) / 2,
    rz = (ring ? p.diameter : p.innerY) / 2
  const center = head(b, 0, 'Center', p.main)
  const mainRadius = reach(center, 0)
  const group = ring ? 'Ring' : 'Bangle'
  const track = pathLength(
    sample(400, (t) => [rx * Math.sin(t * TAU), 0, rz * Math.cos(t * TAU)] as Vec, true),
  )
  function along(s: number) {
    const o = track.along(s)
    const right = unit(sub(track.along(s + 0.01), track.along(s - 0.01)))
    return axis(o, right, Y)
  }
  const L = track.length
  b.info('Inside', ring ? millimeters(p.diameter) + ' Ø' : p.innerX + ' × ' + p.innerY + ' mm')
  b.info('Inner perimeter', millimeters(L))
  const gapArc = cuff
    ? L / 2 -
      pathLength(
        sample(80, (u) => {
          const a = u * Math.acos(-1) + (1 - u) * Math.asin(Math.min(0.96, p.gap / (2 * rx)))
          return [rx * Math.sin(a), 0, rz * Math.cos(a)] as Vec
        }),
        false,
      ).length
    : 0
  if (cuff) {
    b.info('Cuff opening', millimeters(Math.min(rx * 1.92, p.gap)))
    if (p.gap > rx * 1.92) b.warn('The cuff opening was limited to the inside width.')
  }
  const splitHalf = Math.min(mainRadius * 0.82, p.split / 2)
  if (split && splitHalf < p.split / 2)
    b.warn('Shoulders narrowed at the gallery to stay under the setting.')
  const seat = move(along(center.shift), 0, 0, center.depth + p.rise)
  const span = Math.min(L * 0.235, Math.max(2, mainRadius * 1.8, ring ? 0.17 * L : 0.1 * L))
  const end = L / 2 - gapArc
  if (mainRadius > 0.87 * rx)
    b.warn('The setting is wide relative to the inside opening. Inspect the shoulder joints.')
  const cross = profile(p.shape)
  const ease = (t: number) => {
    const x = clamp(t, 0, 1)
    return x * x * (3 - 2 * x)
  }
  // End each shoulder at its own intersection with the lower gallery. A pear
  // or rotated triangular cut can have very different left and right seats.
  function shoulder(sign: number, k: number) {
    const angle = sign === 1 ? 0 : Math.PI
    const a = angle + sign * k * Math.asin(clamp(splitHalf / (0.84 * edge(center, angle)), 0, 0.87))
    const r = edge(center, a) * 0.84,
      y = r * Math.sin(a)
    const x = Math.abs(r * Math.cos(a)),
      z = rz + center.depth + p.rise + center.bottom
    const s = clamp(Math.atan2(x, z) * rx - 0.19, 0.16, span * 0.86)
    const height = Math.max(t * 0.78, Math.hypot(x, z) - rx + 0.12)
    return { a, s, height, y }
  }
  const joins = Array.from({ length: 3 }, (_, i) => [shoulder(-1, i - 1), shoulder(1, i - 1)])
  function shoulderHeight(s: number, join = joins[1][s < 0 ? 0 : 1]) {
    const q = ease((span - Math.abs(s)) / (span - join.s))
    return ring ? t + (join.height - t) * q * q : t
  }
  function row(s: number, branch = 0) {
    const f = along(s + center.shift)
    const join = joins[branch + 1][s < 0 ? 0 : 1]
    const q = ease((span - Math.abs(s)) / (span - (ring ? join.s : 0)))
    const w = width * (1 + q * (p.taper / 100 - 1))
    const shift = branch ? (ring ? join.y : branch * splitHalf) * q : 0
    const y = shift + branch * width * 0.213 * (1 - q)
    const height = shoulderHeight(s, join)
    return cross.map(([x, z]) => at(f, 0, y + x * w * (branch ? 0.56 : 1), z * height))
  }
  const right = split ? span : ring ? joins[1][1].s : 0
  const left = split ? span : ring ? joins[1][0].s : 0
  if (cuff) {
    b.add(
      'Cuff',
      loft(
        sample(162, (t) => row((2 * t - 1) * end)),
        false,
      ),
      axis(),
      group,
    )
  } else {
    const rows = sample(
      184,
      (t) => {
        const a = right + t * (L - left - right)
        return row(a > L / 2 ? a - L : a)
      },
      !ring && !split,
    )
    b.add(ring ? 'Shank' : 'Band', loft(rows, !ring && !split), axis(), group)
  }
  if (split)
    for (const branch of [-1, 1]) {
      const joint = span + 0.34
      if (ring) {
        for (const sign of [-1, 1]) {
          const { s } = joins[branch + 1][sign < 0 ? 0 : 1]
          const rows = sample(46, (u) => row(sign * (s + (joint - s) * u), branch))
          b.add('Split shoulder', loft(rows, false), axis(), group)
        }
      } else
        b.add(
          'Split band',
          loft(
            sample(80, (t) => row((2 * t - 1) * joint, branch)),
            false,
          ),
          axis(),
          group,
        )
    }
  if (ring && p.bridge !== 'Open') {
    const spanWidth = (width * p.taper) / 100
    const g = Math.min(0.37 * t, spanWidth * 0.195, 0.41)
    const dx = split ? Math.max(...joins.flat().map((j) => j.s)) : Math.max(left, right)
    const sweep = dx + Math.min(0.76, span * 0.09)
    if (p.bridge === 'Pierced') {
      for (const sign of [-1, 1]) {
        const path = sample(56, (u) => {
          const s = (2 * u - 1) * sweep
          const offset = sign * spanWidth * 0.286
          const joint = joins[sign + 1][s < 0 ? 0 : 1]
          const distance = split
            ? offset + (joint.y - offset) * ease(Math.abs(s) / joint.s)
            : offset
          return at(along(center.shift + s), 0, distance, g + 0.035)
        })
        b.add('Pierced bridge', wire(path, g, false, Y, 16), axis(), group)
      }
    } else {
      const rows = sample(52, (u) => {
        const f = along(center.shift + (2 * u - 1) * sweep)
        const spread = split ? 2 * splitHalf * ease(1.3 * Math.abs(2 * u - 1)) : 0
        return profile('Court').map(([x, z]) =>
          at(f, 0, x * (spanWidth * 0.97 + spread), z * t * 0.63 + 0.014),
        )
      })
      b.add('Solid bridge', loft(rows, false), axis(), group)
    }
  }
  function supports(h: Head, f: Axis, s: number, primary: boolean) {
    const pillar = Math.min(h.g * 0.58, width * 0.3, t * 0.38)
    for (const side of [-1, 1]) {
      for (const k of primary && split ? [-1, 1] : [0]) {
        const joint = joins[k + 1][side < 0 ? 0 : 1]
        const a = k ? joint.a : side === -1 ? Math.PI : 0
        const foot = anchor(h, f, a, true)
        if (primary && ring) {
          const upper = at(
            along(s + side * (joint.s + 0.24)),
            0,
            k ? joint.y : 0,
            joint.height - 0.17,
          )
          b.add('Gallery joint', rod(upper, foot, pillar * 0.64, 14), axis(), group, h.id)
          if (p.style === 'Cathedral' || split) {
            const target = anchor(h, f, a)
            const base = along(s + side * (joint.s + 0.56 * (span - joint.s)))
            const start = at(base, 0, k ? joint.y * 0.5 : 0, t * 0.7)
            const bone = lerp(start, target, 0.65)
            const bow = add(bone, mul(f.z, 0.64 * t))
            b.add(
              'Cathedral sweep',
              wire(
                bend(start, lerp(start, bow, 0.8), bow, target),
                (u) => pillar * (1.32 - 0.63 * u),
                false,
                Y,
                16,
              ),
              axis(),
              group,
              h.id,
            )
          }
        } else {
          const dx = Math.min(h.radius * 0.56, L * 0.08)
          const attach = along(s + side * dx)
          const y = k * splitHalf * ease(1 - dx / span)
          const from = at(attach, 0, y, 0.68 * t)
          b.add('Shoulder', rod(from, foot, pillar, 14), axis(), group, h.id)
        }
      }
    }
    setStone(b, h, f, group)
  }
  supports(center, seat, center.shift, true)
  const pairs = !ring
    ? Math.min(16, p.pairs)
    : p.style === 'Three stone'
      ? 1
      : p.style === 'Pavé' || p.style === 'Eternity'
        ? Math.min(16, p.pairs)
        : 0
  if (pairs) {
    b.info('Side stones', String(pairs * 2))
    for (const sign of [-1, 1]) {
      let cursor = reach(center, sign < 0 ? Math.PI : 0)
      const eternity = p.style === 'Eternity'
      const bead = eternity || p.style === 'Pavé'
      const extra = eternity
        ? (Math.max(0, cursor - p.accent.size * 0.5 - 0.14) * rx) / (rx + t)
        : 0
      const auto = eternity ? (L - 2 * extra) / (2 * pairs + 1) : 0
      for (let i = 1; i <= pairs; i++) {
        const h = head(b, i * sign, (sign < 0 ? 'Left ' : 'Right ') + i, p.accent, true)
        const inset = bead && h.mount === 'Prong' && !p.edits[h.id]?.mount
        const margin = inset ? Math.min(h.g * 0.7, h.pad - 0.04) : 0
        const left = reach(h, sign < 0 ? 0 : Math.PI) - margin
        let sideHeight = Math.max(t * 0.86, h.depth + 0.12) + p.rise * 0.35
        if (bead) sideHeight = Math.max(t - 0.045, h.depth + 0.1)
        if (p.style === 'Three stone')
          sideHeight = Math.max(sideHeight, center.depth * 0.84 + p.rise)
        const correction = (rx + rz) / (rx + rz + sideHeight * 2)
        const pitch = p.spacing || auto
        const arc = pitch
          ? i * pitch + (p.spacing ? 0 : extra)
          : (cursor + left + (inset ? 0.025 : 0.12)) * correction
        const s = sign * arc + h.shift
        if (Math.abs(s) + left > end + 0.12 && p.style !== 'Eternity')
          b.warn('Side settings cross the available band. Reduce the spacing or count.')
        cursor = arc / correction + reach(h, sign < 0 ? Math.PI : 0) - margin
        let f = move(along(s), 0, 0, sideHeight)
        if (inset) {
          // Follow the changing slope and actual height of each shoulder.
          // Otherwise the first accent can disappear inside a rising shank.
          const z = Math.max(sideHeight, shoulderHeight(s) - 0.03)
          const t = along(s)
          const slope =
            (shoulderHeight(s + 0.025) - shoulderHeight(s - 0.025)) / 0.05 / (1 + z / rx)
          f = axis(at(t, 0, 0, z), unit(add(t.x, mul(t.z, slope))), t.y)
        }
        if (inset) beadSet(b, h, f, group)
        else supports(h, f, s, false)
      }
    }
  }
  if (p.style === 'Pavé' && p.accent.size > width)
    b.warn('Pavé stones extend beyond the shank width.')
  b.info('Band', clean(width, 2) + ' × ' + millimeters(t))
  b.info('Head height', millimeters(center.depth + p.rise + center.jewel.mesh.box.max[2]))
}
