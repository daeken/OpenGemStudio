import { sub, cross, dot, unit, type Vec } from '../core/math'
import type { Design } from '../core/types'
import { type Book } from './model'
import { band } from './bands'
import { drops } from './drops'
import { necklace } from './necklace'
import { Builder, overlaps, worldVertices, type Part } from './scene'

/** Test the planes of both convex stones. If a separating axis would be
 * edge/edge only, report a possible contact for inspection. */
function checkSeats(b: Builder) {
  const v = new Map<Part, Vec[]>()
  const get = (part: Part) => {
    const array = v.get(part) ?? worldVertices(b, part)
    v.set(part, array)
    return array
  }
  function separate(a: Part, bp: Part) {
    const p = get(a),
      q = get(bp)
    const ids = b.forms[a.form].indices
    for (let i = 0; i < ids.length; i += 3) {
      const o = p[ids[i]]
      const n = unit(cross(sub(p[ids[i + 1]], o), sub(p[ids[i + 2]], o)))
      const d = dot(o, n) - 0.0001
      if (dot(n, n) > 0.9 && q.every((x) => dot(x, n) >= d)) return true
    }
    return false
  }
  const gems = b.parts.filter((p) => p.gem).sort((a, c) => a.box.min[0] - c.box.min[0])
  const labels = new Map(b.stations.map((s) => [s.id, s.title]))
  let hits = 0
  for (const [i, a] of gems.entries()) {
    for (let j = i + 1; j < gems.length && gems[j].box.min[0] < a.box.max[0]; j++) {
      const c = gems[j]
      if (overlaps(a.box, c.box) && !separate(a, c) && !separate(c, a)) {
        const left = labels.get(a.station!),
          right = labels.get(c.station!)
        b.warn(
          'Possible gemstone overlap ' +
            (left === right ? 'in ' + left : 'between ' + left + ' and ' + right) +
            '. Check sizes, rotation and spacing.',
        )
        if (++hits === 5) return
      }
    }
  }
}
export function assemble(design: Design, book: Book) {
  const b = new Builder(design, book)
  const p = b.p
  if (p.kind === 'Ring' || p.kind === 'Bangle') band(b)
  else if (p.kind === 'Earrings' || p.kind === 'Pendant') drops(b)
  else necklace(b)
  checkSeats(b)
  return b.finish()
}
