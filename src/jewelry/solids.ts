import Init, { type Manifold, type ManifoldToplevel } from 'manifold-3d'
import { type Assembly, type Part, worldVertices, totalBox, overlaps } from './scene'
import { type Vec, mul, sub, add, cross, unit } from '../core/math'
import { point } from './geometry'

/** Load the bundled wasm in a browser worker, or the installed package in
 * native unit tests. Emscripten's portable instantiate hook avoids file URLs. */
export async function solidsEngine(module?: WebAssembly.Module) {
  const options = module
    ? {
        locateFile: () => 'manifold.wasm',
        instantiateWasm: (
          imports: WebAssembly.Imports,
          done: (i: WebAssembly.Instance, m: WebAssembly.Module) => void,
        ) => {
          const instance = new WebAssembly.Instance(module, imports)
          done(instance, module)
          return instance.exports
        },
      }
    : undefined
  const engine = await Init(options)
  engine.setup()
  return engine
}
export interface Solid {
  name: string
  positions: Float32Array
  indices: Uint32Array
  shells: number
  volume: number
}
export interface Contact {
  a: string
  b: string
  center: Vec
  volume: number
}
/** Inspect actual intersections in the shown pose. Sweep the body bounds,
 * then test the surviving pairs of closed solids. Keep a bounded number of
 * examples for navigation, even on an intentionally crowded design. */
export function checkJoints(
  engine: ManifoldToplevel,
  bodies: Solid[],
  progress?: (n: number) => void,
) {
  const contacts: Contact[] = []
  let count = 0,
    complete = true
  if (bodies.length < 2) return { contacts, count, complete }
  const ordered = bodies
    .map(({ positions }, index) => {
      const lo: Vec = [Infinity, Infinity, Infinity],
        hi: Vec = [-Infinity, -Infinity, -Infinity]
      for (let k = 0; k < positions.length; k++) {
        const j = k % 3
        lo[j] = Math.min(lo[j], positions[k])
        hi[j] = Math.max(hi[j], positions[k])
      }
      return { index, lo, hi }
    })
    .sort((a, b) => a.lo[0] - b.lo[0])
  const active = new Map<number, Manifold>()
  function solid(i: number) {
    const old = active.get(i)
    if (old) return old
    const b = bodies[i]
    const m = new engine.Manifold(
      new engine.Mesh({ numProp: 3, vertProperties: b.positions, triVerts: b.indices }),
    )
    active.set(i, m)
    return m
  }
  let trials = 0
  try {
    scan: for (const [i, a] of ordered.entries()) {
      for (let j = i + 1; j < ordered.length && ordered[j].lo[0] < a.hi[0]; j++) {
        const b = ordered[j]
        if (a.lo[1] >= b.hi[1] || a.hi[1] <= b.lo[1] || a.lo[2] >= b.hi[2] || a.hi[2] <= b.lo[2])
          continue
        if (++trials > 2400) {
          complete = false
          break scan
        }
        const intersection = solid(a.index).intersect(solid(b.index))
        try {
          const volume = intersection.volume()
          if (intersection.status() !== 'NoError' || !Number.isFinite(volume)) {
            complete = false
            continue
          }
          if (volume > 1e-5) {
            count++
            if (contacts.length < 32) {
              const box = intersection.boundingBox()
              const center = mul(add(box.min as Vec, box.max as Vec), 0.5)
              contacts.push({ a: bodies[a.index].name, b: bodies[b.index].name, center, volume })
            }
          }
        } finally {
          intersection.delete()
        }
      }
      active.get(a.index)?.delete()
      active.delete(a.index)
      progress?.((i + 1) / ordered.length)
    }
  } catch {
    complete = false
  } finally {
    for (const s of active.values()) s.delete()
  }
  contacts.sort((a, b) => b.volume - a.volume)
  return { contacts, count, complete }
}

export interface Casting {
  joints: ReturnType<typeof checkJoints>
  bodies: Solid[]
  volume: number
  shells: number
  messages: string[]
  triangles: number
  seatVolume: number
  grams: number
}
export interface SolidOptions {
  cutSeats: boolean
  allowance: number
}

function partMesh(engine: ManifoldToplevel, s: Assembly, o: Part, extra: number) {
  let vertices = worldVertices(s, o)
  if (extra > 0) {
    const k = 1 + (extra * 2) / s.forms[o.form].box.size[0]
    vertices = vertices.map((v) => add(o.frame.o, mul(sub(v, o.frame.o), k)))
  }
  return new engine.Mesh({
    numProp: 3,
    vertProperties: new Float32Array(vertices.flat()),
    triVerts: s.forms[o.form].indices,
  })
}

/** Fuse rigid subassemblies and remove faceted stone seats. Chain links,
 * ear backs and other moving components retain independent closed shells. */
export function joinMetal(
  engine: ManifoldToplevel,
  s: Assembly,
  options: SolidOptions,
  progress?: (n: number) => void,
): Casting {
  const bodies: Solid[] = []
  const groups = new Map<string, Part[]>()
  const stones: Part[] = []
  for (const o of s.parts) {
    if (o.gem) {
      stones.push(o)
      continue
    }
    const parts = groups.get(o.group) ?? []
    parts.push(o)
    groups.set(o.group, parts)
  }
  const result: Casting = {
    joints: { contacts: [], count: 0, complete: false },
    bodies,
    volume: 0,
    shells: 0,
    triangles: 0,
    seatVolume: 0,
    grams: 0,
    messages: [],
  }
  const { Manifold } = engine
  for (const [name, parts] of groups) {
    const cleanup = new Set<Manifold>()
    function keep(m: Manifold) {
      cleanup.add(m)
      return m
    }
    function part(o: Part, extra = 0) {
      return keep(new Manifold(partMesh(engine, s, o, extra)))
    }
    function unite(array: Manifold[]) {
      return array.length === 1 ? array[0] : keep(Manifold.union(array))
    }
    try {
      const box = totalBox(parts)
      const tools = options.cutSeats
        ? stones.filter((g) => overlaps(box, g.box, 2 * options.allowance))
        : []
      const inputs = parts.map((p) => part(p))
      let solid = unite(inputs)
      let cutter: Manifold | undefined
      if (tools.length) {
        const volume = solid.volume()
        cutter = unite(tools.map((g) => part(g, options.allowance)))
        solid = keep(solid.subtract(cutter))
        result.seatVolume += volume - solid.volume()
      }
      if (parts.length > 1 || tools.length) solid = keep(solid.removeDegenerates())
      const volume = solid.volume()
      if (solid.status() !== 'NoError' || solid.isEmpty() || !(volume > 0))
        throw Error('Empty or invalid solid')
      const shells =
        parts.length === 1 && !tools.length
          ? 1
          : solid
              .decompose()
              .map(keep)
              .filter((b) => b.volume() > 0.00001).length
      if (shells > 1 && result.messages.length < 8)
        result.messages.push(name + ' has ' + shells + ' separate solids. Inspect its connections.')
      const [base, head] = s.surfaces
      let headVolume = 0
      if (head.density !== base.density) {
        // Assign any overlap to the setting, avoiding two charges for a joint.
        const settings = inputs.filter((_, i) => parts[i].surface === 1)
        if (settings.length === parts.length) headVolume = volume
        else if (settings.length) {
          const region = unite(settings)
          headVolume = Math.min(volume, (cutter ? keep(region.subtract(cutter)) : region).volume())
        }
      }
      result.grams += ((volume - headVolume) * base.density + headVolume * head.density) / 1000
      const mesh = solid.getMesh()
      const positions = mesh.vertProperties,
        indices = mesh.triVerts
      bodies.push({ name, positions, indices, shells, volume })
      result.volume += volume
      result.shells += shells
      result.triangles += indices.length / 3
      if (result.triangles > 2_000_000)
        throw Error('This model exceeds two million metal triangles. Reduce the number of parts.')
      progress?.((0.72 * bodies.length) / groups.size)
    } catch (e) {
      throw Error(
        'Could not build ' +
          name +
          '. ' +
          (e instanceof Error ? e.message : 'Inspect clearances and adjust the spacing.'),
      )
    } finally {
      for (const m of cleanup) m.delete()
    }
  }
  const joints = checkJoints(engine, bodies, (n) => progress?.(0.72 + 0.28 * n))
  if (joints.count) {
    const { a, b } = joints.contacts[0]
    const label =
      joints.count === 1 ? ' pair of metal parts overlaps' : ' pairs of metal parts overlap'
    result.messages.push(joints.count + label + ' in this pose. Check ' + a + ' and ' + b + '.')
  }
  if (!joints.complete)
    result.messages.push('The moving-part check is incomplete. Inspect all connections.')
  result.joints = joints
  progress?.(1)
  return result
}

/** Standard binary STL in millimeters. Moving bodies share the same layout. */
export function stl(c: Casting): ArrayBuffer {
  const data = new ArrayBuffer(84 + c.triangles * 50)
  const view = new DataView(data)
  new Uint8Array(data).set(
    new TextEncoder().encode('OpenGemStudio | jewelry concept | metal | mm | check joints and fit'),
  )
  view.setUint32(80, c.triangles, true)
  let i = 84
  const put = (v: Vec) => {
    for (const k of v) {
      view.setFloat32(i, k, true)
      i += 4
    }
  }
  for (const mesh of c.bodies) {
    const a = mesh.positions,
      t = mesh.indices
    for (let j = 0; j < t.length; j += 3) {
      const x = point(a, t[j]),
        y = point(a, t[j + 1]),
        z = point(a, t[j + 2])
      put(unit(cross(sub(y, x), sub(z, x))))
      put(x)
      put(y)
      put(z)
      i += 2
    }
  }
  return data
}
