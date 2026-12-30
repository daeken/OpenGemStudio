import { build, catalogRatio } from '../core/mesh'
import { creditLines, headings } from '../core/details'
import type { Design } from '../core/types'

/** Convert a validated schedule to a compact crown drawing in the reader
 * worker. Large projects, optics and embedded images stay out of the index. */
export function thumbnail(d: Design) {
  const m = build(d)!
  const scale = 94 / Math.max(m.size[0], m.size[1])
  const drawing = m.faces
    .filter((f) => f.normal[2] > 1e-8)
    .map(
      (f) =>
        'M' +
        f.points
          .map(
            ([x, y]) =>
              +((x - m.center[0]) * scale + 50).toFixed(1) +
              ' ' +
              ((m.center[1] - y) * scale + 50).toFixed(1),
          )
          .join('L') +
        'Z',
    )
    .join('')
  return {
    title: d.title,
    author: d.author,
    shape: d.details?.info.shape,
    faces: m.faces.length,
    gear: d.gear,
    ri: d.material.ri.toFixed(3),
    ratio: catalogRatio(m).toFixed(3),
    drawing,
    keywords: [...headings(d), ...creditLines(d)].join(' ').slice(0, 2000),
  }
}
export type Summary = ReturnType<typeof thumbnail>
