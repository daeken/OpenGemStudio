import { triangles } from './mesh'
import { cross, mul, sub, unit, type Vec } from './math'
import type { Face, Mesh } from './types'

export function filename(title: string) {
  return (
    title
      .replace(/[^\p{L}\p{N}._ -]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 96) || 'OpenGemStudio'
  )
}

// A fan based at the first point can run through three almost coincident
// meets. Choose the fan whose smallest projected triangle is largest.
// Facet winding and shared boundary vertices are unchanged.
function facetTriangles(face: Face) {
  const p = face.points,
    n = p.length
  let best = 0,
    score = -Infinity
  for (let i = 0; i < n; i++) {
    const a = p[i],
      normal = face.normal
    let min = Infinity
    for (let j = 2; j < n; j++) {
      const b = p[(i + j - 1) % n],
        c = p[(i + j) % n]
      const v = cross(sub(b, a), sub(c, a))
      min = Math.min(min, v[0] * normal[0] + v[1] * normal[1] + v[2] * normal[2])
      if (min <= score) break
    }
    if (min > score) {
      score = min
      best = i
    }
  }
  return triangles(best ? { ...face, points: p.slice(best).concat(p.slice(0, best)) } : face)
}

export function exportMesh(mesh: Mesh, scale: number, format: 'obj' | 'stl' | 'dxf') {
  // Keep round-trip precision for tiny facets. Shared vertices are the same
  // objects in adjacent faces, so each copy uses the same decimal text.
  const point = (p: Vec) => mul(p, scale).join(' ')
  const out: string[] = []
  if (format === 'obj') {
    const vertices = new Map<string, number>()
    const faces: string[] = []
    for (const face of mesh.faces) {
      const ids = face.points.map((p) => {
        const key = point(p)
        if (!vertices.has(key)) vertices.set(key, vertices.size + 1)
        return vertices.get(key)
      })
      faces.push('f ' + ids.join(' '))
    }
    out.push(
      '# OpenGemStudio, units in mm',
      'o Gem',
      ...Array.from(vertices.keys(), (s) => 'v ' + s),
      ...faces,
    )
  } else if (format === 'stl') {
    out.push('solid Gem')
    for (const face of mesh.faces)
      for (const [p, q, r] of facetTriangles(face)) {
        const n = unit(cross(sub(q, p), sub(r, p)))
        out.push(
          '  facet normal ' + n.join(' '),
          '    outer loop',
          ...[p, q, r].map((v) => '      vertex ' + point(v)),
          '    endloop',
          '  endfacet',
        )
      }
    out.push('endsolid Gem')
  } else {
    out.push(
      '0',
      'SECTION',
      '2',
      'HEADER',
      '9',
      '$INSUNITS',
      '70',
      '4',
      '0',
      'ENDSEC',
      '0',
      'SECTION',
      '2',
      'ENTITIES',
    )
    for (const face of mesh.faces)
      for (const [p, q, r] of facetTriangles(face)) {
        out.push('0', '3DFACE', '8', 'Gem')
        ;[p, q, r, r].forEach((v, i) =>
          point(v)
            .split(' ')
            .forEach((s, j) => out.push(String(10 * (j + 1) + i), s)),
        )
      }
    out.push('0', 'ENDSEC', '0', 'EOF')
  }
  return out.join('\n') + '\n'
}

export function download(name: string, data: Blob | string, mime = 'text/plain') {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
export async function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: 'image/png' | 'image/jpeg' = 'image/png',
  quality?: number,
) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Image could not be encoded.'))
      },
      type,
      quality,
    ),
  )
}
