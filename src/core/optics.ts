import { camera, localPlane, world, type Frame } from './camera'
import { clamp, RAD, type Vec } from './math'
import type { Mesh, Plane, View } from './types'

export const criticalAngle = (ri: number) => Math.asin(1 / ri) / RAD

export type RayEvent = 'Enter' | 'Reflect' | 'Exit' | 'Limit' | 'Diffuse'
export interface Interaction {
  point: Vec
  face: number
  incidence: number
  event: RayEvent
  direction: Vec
}
type Hit = {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
  face: number
  cos: number
  rx: number
  ry: number
  rz: number
}
interface Trace {
  px: number
  py: number
  pz: number
  x: number
  y: number
  z: number
  distance: number
  loss: number
  face: number
  end: RayEvent
  steps: number
}

/** Unpolarized Fresnel reflectance. Dot products are both positive. */
export function fresnel(n1: number, n2: number, cosI: number, cosT: number) {
  const rs = (n1 * cosI - n2 * cosT) / (n1 * cosI + n2 * cosT)
  const rp = (n2 * cosI - n1 * cosT) / (n2 * cosI + n1 * cosT)
  return (rs * rs + rp * rp) * 0.5
}

/** At any one face, its incident edges bound the entire convex polygon.
 * These edge neighbors provide a much cheaper containment test than scanning
 * every plane. If the shell is incomplete, keep the full interval test. */
function neighbors(mesh: Mesh): number[][] | null {
  const ids = new Map(mesh.vertices.map((v, i) => [v, i]))
  const n = ids.size
  const pending = new Map<number, number>()
  const result = mesh.faces.map(() => [] as number[])
  for (let i = 0; i < mesh.faces.length; i++) {
    const vs = mesh.faces[i].points
    for (let j = 0; j < vs.length; j++) {
      const a = ids.get(vs[j]),
        b = ids.get(vs[(j + 1) % vs.length])
      if (a === undefined || b === undefined || a === b || pending.has(a * n + b)) return null
      const opposite = b * n + a
      const f = pending.get(opposite)
      if (f === undefined) pending.set(a * n + b, i)
      else {
        result[f].push(i * 4)
        result[i].push(f * 4)
        pending.delete(opposite)
      }
    }
  }
  return pending.size === 0 ? result : null
}

/** Convex polyhedra admit a simple interval test. The entry is at the
 * nearest visible plane, then each internal segment ends at the first
 * positive plane intersection. All ray coordinates are in camera space.
 * Reuse scratch records to avoid allocating objects in the pixel loop. */
export class Tracer {
  readonly frame: Frame
  readonly data: Float64Array
  readonly faces: Plane[]
  readonly widthFactor: number
  readonly hit: Hit = {
    x: 0,
    y: 0,
    z: 0,
    dx: 0,
    dy: 0,
    dz: 0,
    face: 0,
    cos: 0,
    rx: 0,
    ry: 0,
    rz: 0,
  }
  readonly ray: Trace = {
    px: 0,
    py: 0,
    pz: 0,
    x: 0,
    y: 0,
    z: 0,
    distance: 0,
    loss: 0,
    face: -1,
    end: 'Limit',
    steps: 0,
  }

  private readonly adjacent: number[][] | null
  private readonly hints = new Int32Array(65).fill(-1)

  constructor(mesh: Mesh, view: View, coherent = true) {
    this.adjacent = coherent && mesh.faces.length >= 20 ? neighbors(mesh) : null
    this.frame = camera(mesh, view)
    this.faces = mesh.faces.map(({ normal, offset, index, tier, frosted }) => ({
      normal,
      offset,
      index,
      tier,
      frosted,
    }))
    this.data = new Float64Array(this.faces.length * 4)
    this.widthFactor = this.frame.span / mesh.size[0]
    this.faces.forEach((face, i) => {
      const p = localPlane(face, this.frame)
      this.data.set([...p.normal, p.offset], i * 4)
    })
  }

  /** Consecutive pixels often traverse the same facets. Accept the last
   * ray's candidate only inside the open polygon. Edge hits and misses
   * always use the ordered full search, so scan order cannot break ties. */
  private inside(face: number, x: number, y: number, z: number) {
    const data = this.data
    const neighbors = this.adjacent![face / 4]
    for (let i = 0; i < neighbors.length; i++) {
      const k = neighbors[i]
      if (x * data[k] + y * data[k + 1] + z * data[k + 2] >= data[k + 3] - 1e-9) return false
    }
    return true
  }

  enter(u: number, v: number) {
    const x = u + this.frame.shift[0],
      y = v + this.frame.shift[1],
      k = this.frame.inverseDistance
    const data = this.data
    let near = Infinity,
      far = -Infinity,
      face = -1
    const hint = this.hints[0]
    if (this.adjacent && hint >= 0) {
      const r = data[hint] * x + data[hint + 1] * y
      const den = data[hint + 2] - r * k
      if (den > 1e-10) {
        const z = (data[hint + 3] - r) / den
        if (this.inside(hint, x * (1 - k * z), y * (1 - k * z), z)) {
          near = z
          face = hint
        }
      }
    }
    if (face < 0)
      for (let j = 0; j < data.length; j += 4) {
        const r = data[j] * x + data[j + 1] * y
        const den = data[j + 2] - r * k
        const d = data[j + 3] - r
        if (den > 1e-10) {
          const z = d / den
          if (z < near) {
            near = z
            face = j
          }
        } else if (den < -1e-10) {
          far = Math.max(far, d / den)
        } else if (d < 0) return false
        if (near < far) return false
      }
    if (face < 0 || near - far < 1e-10) return false
    this.hints[0] = face
    const h = this.hit
    h.x = x * (1 - k * near)
    h.y = y * (1 - k * near)
    h.z = near
    h.face = face / 4
    const a = 1 / Math.sqrt(1 + k * k * (x * x + y * y))
    h.dx = x * k * a
    h.dy = y * k * a
    h.dz = -a
    h.cos = clamp(-(h.dx * data[face] + h.dy * data[face + 1] + h.dz * data[face + 2]), 0, 1)
    h.rx = h.dx + 2 * h.cos * data[face]
    h.ry = h.dy + 2 * h.cos * data[face + 1]
    h.rz = h.dz + 2 * h.cos * data[face + 2]
    return true
  }

  follow(ri: number, limit: number, path?: Interaction[]): Trace {
    const h = this.hit,
      data = this.data,
      result = this.ray
    const eta = 1 / ri
    const transmitted = Math.sqrt(1 - eta * eta * (1 - h.cos * h.cos))
    const scale = eta * h.cos - transmitted
    let last = h.face * 4
    let dx = eta * h.dx + scale * data[last],
      dy = eta * h.dy + scale * data[last + 1],
      dz = eta * h.dz + scale * data[last + 2]
    let x = h.x,
      y = h.y,
      z = h.z
    result.distance = 0
    result.loss = fresnel(1, ri, h.cos, transmitted)
    result.end = 'Limit'
    result.steps = 0
    if (path)
      path.push({
        point: world([x, y, z], this.frame),
        face: h.face,
        incidence: Math.acos(h.cos) / RAD,
        event: 'Enter',
        direction: [dx, dy, dz],
      })
    for (let step = 0; step < limit; step++) {
      let distance = Infinity,
        next = -1,
        cosI = 0
      const hint = this.hints[step + 1]
      if (this.adjacent && hint >= 0 && hint !== last) {
        const den = dx * data[hint] + dy * data[hint + 1] + dz * data[hint + 2]
        if (den > 1e-10) {
          const d =
            (data[hint + 3] - x * data[hint] - y * data[hint + 1] - z * data[hint + 2]) / den
          if (d > 1e-9 && this.inside(hint, x + dx * d, y + dy * d, z + dz * d)) {
            distance = d
            next = hint
            cosI = den
          }
        }
      }
      if (next < 0)
        for (let j = 0; j < data.length; j += 4) {
          if (j === last) continue
          const den = dx * data[j] + dy * data[j + 1] + dz * data[j + 2]
          if (den <= 1e-10) continue
          const d = data[j + 3] - x * data[j] - y * data[j + 1] - z * data[j + 2]
          if (d < -1e-8 || d >= distance * den) continue
          distance = Math.max(0, d) / den
          next = j
          cosI = den
        }
      if (next < 0) break
      this.hints[step + 1] = next
      x += dx * distance
      y += dy * distance
      z += dz * distance
      result.distance += distance * this.widthFactor
      result.steps++
      last = next
      const delta = 1 - ri * ri * (1 - cosI * cosI)
      if (this.faces[next / 4].frosted) {
        result.end = 'Diffuse'
      } else if (delta < 0) {
        dx -= 2 * cosI * data[next]
        dy -= 2 * cosI * data[next + 1]
        dz -= 2 * cosI * data[next + 2]
      } else {
        const cosT = Math.sqrt(delta)
        const r = cosT - ri * cosI
        dx = ri * dx + r * data[next]
        dy = ri * dy + r * data[next + 1]
        dz = ri * dz + r * data[next + 2]
        result.end = 'Exit'
        result.loss += fresnel(ri, 1, cosI, cosT) * (1 - result.loss)
      }
      if (path)
        path.push({
          point: world([x, y, z], this.frame),
          face: next / 4,
          incidence: Math.acos(clamp(cosI, 0, 1)) / RAD,
          event: result.end === 'Limit' && step + 1 < limit ? 'Reflect' : result.end,
          direction: [dx, dy, dz],
        })
      if (result.end !== 'Limit') break
    }
    result.px = x
    result.py = y
    result.pz = z
    result.face = last / 4
    result.x = dx
    result.y = dy
    result.z = dz
    return result
  }

  get leakage() {
    return (
      this.ray.end === 'Exit' && (this.ray.z <= 0 || this.faces[this.ray.face].normal[2] < -1e-8)
    )
  }

  path(u: number, v: number, ri: number, limit: number) {
    const interactions: Interaction[] = []
    if (this.enter(u, v)) this.follow(ri, limit, interactions)
    return interactions
  }
}
