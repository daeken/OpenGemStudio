import { clamp, dot, length, mod, RAD, TAU, type Vec } from './math'
import { direction, mapIndices, uniqueIndices } from './gear'
import { build, ROUGH } from './mesh'
import type { Design, Mesh, Tier } from './types'

function growIfFinished(original: Mesh | null, candidate: Design) {
  // A centered rectangular stock is only a limit while some original faces remain.
  // Enlarge it if an affine transformation would clip a fully faceted stone.
  if (!original || original.faces.some((f) => f.tier === ROUGH))
    return { design: candidate, mesh: build(candidate) }
  const expanded = build({ ...candidate, rough: candidate.rough.map((x) => x * 4) as Vec })
  if (!expanded || expanded.faces.some((f) => f.tier === ROUGH))
    return { design: candidate, mesh: build(candidate) }
  const rough = candidate.rough.map((x, i) =>
    Math.max(x, 2.001 * Math.max(Math.abs(expanded.min[i]), Math.abs(expanded.max[i]))),
  ) as Vec
  return { design: { ...candidate, rough }, mesh: expanded }
}

export function rotate(design: Design, pavilion: number, crown = pavilion): Design {
  return growIfFinished(build(design), {
    ...design,
    tiers: design.tiers.map((t) =>
      mapIndices(t, design.gear, (x) => x + (t.side === 'Crown' ? crown : pavilion)),
    ),
  }).design
}

export function reverse(design: Design): Design {
  return { ...design, tiers: design.tiers.map((t) => mapIndices(t, design.gear, (x) => -x)) }
}

export function flip(design: Design): Design {
  return {
    ...design,
    tiers: design.tiers.map((t) => ({ ...t, side: t.side === 'Crown' ? 'Pavilion' : 'Crown' })),
  }
}

/** z' = pivot + k (z - pivot) + dz. Normals transform by the inverse transpose. */
function stretchTier(t: Tier, k: number, pivot: number, dz: number): Tier {
  if (t.angle === 90) return t
  const sine = Math.sin(t.angle * RAD)
  const nz = ((t.side === 'Crown' ? 1 : -1) * Math.cos(t.angle * RAD)) / k
  return {
    ...t,
    angle: Math.atan2(sine, Math.abs(nz)) / RAD,
    offset: (t.offset + nz * (pivot * (1 - k) + dz)) / Math.hypot(sine, nz),
  }
}

export function tangentVariant(
  design: Design,
  mesh: Mesh,
  pavilion: number,
  crown: number,
  deltaGirdle = 0,
) {
  return growIfFinished(mesh, {
    ...design,
    tiers: design.tiers.map((t) =>
      t.side === 'Crown'
        ? stretchTier(t, crown, mesh.belt[1], deltaGirdle / 2)
        : stretchTier(t, pavilion, mesh.belt[0], -deltaGirdle / 2),
    ),
  })
}

export function tangentRatio(
  design: Design,
  mesh: Mesh,
  pavilion: number,
  crown: number,
  deltaGirdle = 0,
): Design {
  return tangentVariant(design, mesh, pavilion, crown, deltaGirdle).design
}

export function scaleOutline(
  design: Design,
  scaleX: number,
  scaleY: number,
  round = false,
): Design {
  const { gear } = design
  const tiers: Tier[] = []
  const used = new Set(design.tiers.map((t) => t.id))
  for (const t of design.tiers) {
    if (t.angle === 0) {
      tiers.push(t)
      continue
    }
    const groups = new Map<string, Tier>()
    for (const i of t.indices) {
      const [x, y, z] = direction(i, gear, t.angle, t.side)
      const n: Vec = [x / scaleX, y / scaleY, z]
      const magnitude = length(n)
      const angle = Math.acos(clamp(Math.abs(n[2]) / magnitude, 0, 1)) / RAD
      const offset = t.offset / magnitude
      const key = angle.toFixed(8) + '/' + offset.toFixed(8)
      if (!groups.has(key)) {
        let id = t.id
        if (groups.size) {
          let k = 1
          while (used.has(id)) id = t.id.slice(0, 44) + '_' + k++
          used.add(id)
        }
        const label = groups.size ? t.label.slice(0, 10) + '.' + (groups.size + 1) : t.label
        groups.set(key, {
          ...t,
          id,
          label,
          angle: t.angle === 90 ? 90 : angle,
          offset,
          indices: [],
          ...(t.named && { named: [] }),
          frosted: [],
        })
      }
      const group = groups.get(key)!
      const index = mod((Math.atan2(n[0], -n[1]) * gear) / TAU, gear)
      group.indices.push(round ? Math.round(index) : index)
      const name = t.named?.find(([tooth]) => Math.abs(tooth - i) < 1e-8)?.[1]
      if (name) group.named?.push([mod(round ? Math.round(index) : index, gear), name])
      if (t.frosted.includes(i)) group.frosted.push(round ? Math.round(index) : index)
    }
    for (const g of groups.values()) {
      tiers.push({
        ...g,
        indices: uniqueIndices(g.indices, gear),
        frosted: uniqueIndices(g.frosted, gear),
      })
    }
  }
  return {
    ...design,
    rough: [design.rough[0] * scaleX, design.rough[1] * scaleY, design.rough[2]],
    tiers,
  }
}

export function support(points: Vec[], n: Vec) {
  let max = -Infinity
  for (const p of points) max = Math.max(max, dot(p, n))
  return max
}
