import { cross, hexToRgb, sub, unit, type Vec } from '../core/math'
import { point, type Form } from './geometry'
import type { Assembly, Surface } from './scene'

function material(m: Surface, thickness: number) {
  const rgb = hexToRgb(m.color).map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  )
  if (m.finish === 'Gem')
    return {
      name: m.name,
      pbrMetallicRoughness: {
        baseColorFactor: [...rgb.map((x) => 0.58 + 0.42 * x), 1],
        metallicFactor: 0,
        roughnessFactor: 0.025 + (100 - m.clarity) * 0.002,
      },
      extensions: {
        KHR_materials_transmission: { transmissionFactor: 0.96 },
        KHR_materials_ior: { ior: m.ri },
        KHR_materials_volume: {
          thicknessFactor: thickness,
          attenuationColor: rgb.map((x) => Math.max(x, 0.002)),
          ...(m.density > 0 ? { attenuationDistance: 0.009 / m.density } : {}),
        },
      },
    }
  return {
    name: m.name + ' · ' + m.finish,
    pbrMetallicRoughness: {
      baseColorFactor: [...rgb, 1],
      metallicFactor: 1,
      roughnessFactor: m.finish === 'Satin' ? 0.39 : m.finish === 'Hammered' ? 0.27 : 0.15,
    },
  }
}

function geometry(g: Form) {
  if (g.normals) return { positions: g.positions, normals: g.normals, indices: g.indices }
  // A gem has sharp face normals. Duplicate only in the visual GLB. The
  // constructive mesh used to cut its seat retains its shared vertices.
  const t = g.indices
  const positions = new Float32Array(3 * t.length)
  const normals = new Float32Array(3 * t.length)
  for (let i = 0; i < t.length; i += 3) {
    const a = point(g.positions, t[i]),
      b = point(g.positions, t[i + 1]),
      c = point(g.positions, t[i + 2])
    const n = unit(cross(sub(b, a), sub(c, a)))
    positions.set([...a, ...b, ...c], i * 3)
    normals.set([...n, ...n, ...n], i * 3)
  }
  return { positions, normals }
}

type JsonObject = Record<string, unknown>
const aligned = (n: number) => 4 * Math.ceil(n / 4)
export function glb(scene: Assembly, name: string, author = '') {
  const chunks: Uint8Array[] = []
  const bufferViews: JsonObject[] = [],
    accessors: JsonObject[] = [],
    materials: JsonObject[] = [],
    meshes: JsonObject[] = []
  let size = 0
  function accessor(a: Float32Array | Uint32Array, bounds?: { min: Vec; max: Vec }) {
    const index = a instanceof Uint32Array
    const bufferView =
      bufferViews.push({
        buffer: 0,
        byteOffset: size,
        byteLength: a.byteLength,
        target: index ? 34963 : 34962,
      }) - 1
    chunks.push(new Uint8Array(a.buffer, a.byteOffset, a.byteLength))
    size += a.byteLength
    return (
      accessors.push({
        bufferView,
        count: a.length / (index ? 1 : 3),
        type: index ? 'SCALAR' : 'VEC3',
        componentType: index ? 5125 : 5126,
        ...(bounds ? { min: bounds.min.map(Math.fround), max: bounds.max.map(Math.fround) } : {}),
      }) - 1
    )
  }
  const shape = scene.forms.map((g) => {
    const { positions, normals, indices } = geometry(g)
    return {
      attributes: { POSITION: accessor(positions, g.box), NORMAL: accessor(normals) },
      ...(indices ? { indices: accessor(indices) } : {}),
    }
  })
  const primitive = new Map<string, number>(),
    paint = new Map<string, number>()
  const children: number[] = []
  const nodes: JsonObject[] = [
    // Z up, mm in OpenGemStudio. Y up, meters in glTF.
    { name, children, scale: [0.001, 0.001, 0.001], rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2] },
  ]
  const groups = new Map<string, number[]>()
  for (const p of scene.parts) {
    let target = groups.get(p.group)
    if (!target) {
      target = []
      children.push(nodes.push({ name: p.group, children: target }) - 1)
      groups.set(p.group, target)
    }
    const key = p.surface + '-' + p.form
    let mesh = primitive.get(key)
    if (mesh === undefined) {
      const thickness = p.gem ? scene.forms[p.form].box.size[2] : 0
      const id = p.surface + '-' + thickness
      let mat = paint.get(id)
      if (mat === undefined) {
        mat = materials.push(material(scene.surfaces[p.surface], thickness)) - 1
        paint.set(id, mat)
      }
      mesh = meshes.push({ name: p.name, primitives: [{ ...shape[p.form], material: mat }] }) - 1
      primitive.set(key, mesh)
    }
    const f = p.frame
    const matrix = [...f.x, 0, ...f.y, 0, ...f.z, 0, ...f.o, 1]
    const identity = matrix.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-12)
    target.push(
      nodes.push({
        name: p.name,
        mesh,
        ...(!identity && { matrix }),
        ...(p.station !== null && { extras: { position: p.station, gem: p.gem } }),
      }) - 1,
    )
  }
  const model = {
    asset: { version: '2.0', generator: 'OpenGemStudio', ...(author && { extras: { author } }) },
    scene: 0,
    scenes: [{ name, nodes: [0] }],
    extensionsUsed: ['KHR_materials_ior', 'KHR_materials_transmission', 'KHR_materials_volume'],
    nodes,
    materials,
    meshes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: size }],
  }
  const json = new TextEncoder().encode(JSON.stringify(model))
  const length = aligned(json.length)
  const binary = new ArrayBuffer(28 + length + size)
  const bytes = new Uint8Array(binary)
  const v = new DataView(binary)
  const u = (at: number, x: number) => v.setUint32(at, x, true)
  u(0, 0x46546c67)
  u(4, 2)
  u(8, binary.byteLength)
  u(12, length)
  u(16, 0x4e4f534a)
  bytes.fill(32, 20, 20 + length)
  bytes.set(json, 20)
  u(20 + length, size)
  u(24 + length, 0x004e4942)
  let pos = 28 + length
  for (const data of chunks) {
    bytes.set(data, pos)
    pos += data.byteLength
  }
  return binary
}
