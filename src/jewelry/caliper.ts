import { type Vec, dot, cross, add, mul, sub, unit } from '../core/math'
import { point, local, at, type Box } from './geometry'
import type { Assembly } from './scene'
import { screen, type Lens, type Studio } from './camera'

function reaches(p: Vec, d: Vec, box: Box, far: number) {
  let start = 0,
    end = far
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-12) {
      if (p[k] < box.min[k] || p[k] > box.max[k]) return false
      continue
    }
    const t0 = (box.min[k] - p[k]) / d[k],
      t1 = (box.max[k] - p[k]) / d[k]
    start = Math.max(start, Math.min(t0, t1))
    end = Math.min(end, Math.max(t0, t1))
  }
  return end >= start
}

/** Exact surface point for a click. This independent, double-precision picker
 * works at CSS resolution even while the preview is using a coarser image. */
export function contact(s: Assembly, view: Studio, f: Lens, x: number, y: number, snap = false) {
  const q = add(mul(f.right, (x - f.x) * f.step), mul(f.up, (f.y - y) * f.step))
  const origin = add(add(f.center, mul(f.eye, f.focal || f.depth)), f.focal ? [0, 0, 0] : q)
  const ray = f.focal ? unit(sub(q, mul(f.eye, f.focal))) : mul(f.eye, -1)
  let distance = Infinity
  let hit: Vec | undefined
  for (const o of s.parts) {
    if ((view.display === 'Metal' && o.gem) || (view.display === 'Stones' && !o.gem)) continue
    if (!reaches(origin, ray, o.box, distance)) continue
    const g = s.forms[o.form],
      t = g.indices,
      v = g.positions
    const p = local(o.frame, origin)
    const d: Vec = [dot(ray, o.frame.x), dot(ray, o.frame.y), dot(ray, o.frame.z)]
    for (let i = 0; i < t.length; i += 3) {
      const a = point(v, t[i]),
        b = point(v, t[i + 1]),
        c = point(v, t[i + 2])
      const p1 = sub(b, a),
        p2 = sub(c, a),
        h = cross(d, p2)
      const determinant = dot(p1, h)
      if (Math.abs(determinant) < 1e-13) continue
      const side = sub(p, a)
      const u = dot(side, h) / determinant
      if (u < -1e-8 || u > 1 + 1e-8) continue
      const k = cross(side, p1)
      const l = dot(d, k) / determinant
      if (l < -1e-8 || u + l > 1 + 1e-8) continue
      const tHit = dot(p2, k) / determinant
      if (tHit < 0 || tHit >= distance) continue
      distance = tHit
      hit = add(origin, mul(ray, distance))
      if (snap) {
        let best = 12
        for (const pt of [a, b, c]) {
          const world = at(o.frame, ...pt)
          const [cx, cy] = screen(world, f)
          const error = Math.hypot(x - cx, y - cy)
          if (error <= best) {
            hit = world
            best = error
          }
        }
      }
    }
  }
  return hit
}
