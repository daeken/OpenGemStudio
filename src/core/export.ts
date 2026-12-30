import { triangles } from './mesh'
import { cross, mul, sub, unit, type Vec } from './math'
import type { Mesh } from './types'

export function filename(title: string) {
  return (
    title
      .replace(/[^\p{L}\p{N}._ -]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 96) || 'OpenGemStudio'
  )
}

export function exportMesh(mesh: Mesh, scale: number, format: 'obj' | 'stl' | 'dxf') {
  // Quantize shared vertices consistently so adjacent faces remain welded
  // after text serialization, including after long clipping sequences.
  const point = (p: Vec) =>
    mul(p, scale)
      .map((x) => Number(x.toFixed(9)))
      .join(' ')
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
      for (const [p, q, r] of triangles(face)) {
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
      for (const [p, q, r] of triangles(face)) {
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
export async function canvasToBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Image could not be encoded.'))
    }, 'image/png'),
  )
}
