import type { Piece, Override } from './model'
import type { Assembly } from './scene'

export function mirrorId(p: Piece, id: number) {
  if (p.kind === 'Earrings') {
    if (id === 0 || id === 1) return 1 - id
    return (Math.abs(id) > 10 ? Math.abs(id) - 10 : Math.abs(id) + 10) * -Math.sign(id)
  }
  return -id
}
export function mirrored(p: Piece, s: Assembly | undefined, id: number) {
  const mate = mirrorId(p, id)
  return !!(mate !== 0 && id !== 0 && mate !== id && s?.stations.some((q) => q.id === mate))
}
/** Preserve differences between the two settings except for the attribute
 * being edited. Position and rotation have opposite signs across the axis. */
export function adjust(
  p: Piece,
  s: Assembly | undefined,
  id: number,
  change: Override | null,
): Piece {
  if (!id) {
    if (!change) return p
    const {
      size = p.main.size,
      rotation = p.main.rotation,
      cut = p.main.cut,
      material = p.main.material,
    } = change
    return { ...p, main: { cut, material, rotation, size } }
  }
  const edits = { ...p.edits }
  for (const k of p.mirror && mirrored(p, s, id) ? [id, mirrorId(p, id)] : [id]) {
    if (!change) delete edits[k]
    else {
      const next = { ...change }
      if (k !== id) {
        if (change.offset !== undefined) next.offset = -change.offset
        if (change.rotation !== undefined) next.rotation = -change.rotation
      }
      edits[k] = { ...edits[k], ...next }
    }
  }
  return { ...p, edits }
}
export const canShift = (p: Piece, id: number) => id !== 0 && !(p.kind === 'Earrings' && id === 1)
