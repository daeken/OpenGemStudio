import { materials } from '../core/designs'
import { parseMaterial } from '../core/project'
import type { Material } from '../core/types'

// The materials.xml attribute named "density" is colour strength. Inferring
// density as specific gravity changes the reported carat weight substantially.
export function materialHint(name: string) {
  const key = name
    .trim()
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*$/, '')
  if (key === 'sapphire') return materials.find((m) => m.name === 'Blue sapphire')
  if (key === 'pyrope') return materials.find((m) => m.name === 'Garnet · pyrope')
  return materials.find((m) => m.name.toLowerCase() === key)
}

export function readMaterials(raw: string) {
  if (raw.length > 1_000_000 || /<!DOCTYPE|<!ENTITY/i.test(raw))
    throw Error('Unsupported material document.')
  const doc = new DOMParser().parseFromString(raw, 'application/xml')
  const root = doc.documentElement
  if (doc.querySelector('parsererror') || root?.tagName !== 'GemCutStudio_materials')
    throw Error('Choose a Gem Cut Studio materials.xml file.')
  const entries = Array.from(root.children)
  if (!entries.length || entries.length > 1000)
    throw Error('Expected between 1 and 1,000 materials.')
  return entries.map((el, i) => {
    const value = (field: string) => el.getAttribute(field)?.trim() || ''
    const numeric = (field: string, otherwise: number) =>
      value(field) ? Number(value(field)) : otherwise
    const name = value('name')
    if (el.tagName !== 'material' || !name || !value('ri'))
      throw Error('Missing name or RI on material ' + (i + 1) + '.')
    try {
      return parseMaterial({
        name,
        ri: numeric('ri', NaN),
        sg: materialHint(name)?.sg ?? 2.65,
        color: value('color') || '#ffffff',
        dispersion: numeric('dispersion', 0),
        clarity: numeric('clarity', 100),
        density: numeric('density', 1),
      })
    } catch (e) {
      throw Error(
        'Material ' + (i + 1) + ' · ' + (e instanceof Error ? e.message : 'Invalid entry.'),
      )
    }
  })
}

export function writeMaterials(entries: Material[]) {
  const quote = (s: string) =>
    s
      .replace(/[\u0000-\u001f]/g, ' ')
      .replace(/[&"<>\u007f-\u{10ffff}]/gu, (c) => '&#' + c.codePointAt(0) + ';')
  return [
    '<GemCutStudio_materials>',
    ...entries.map(
      (m) =>
        '  <material name="' +
        quote(m.name) +
        '" ri="' +
        m.ri +
        '" dispersion="' +
        m.dispersion +
        '" color="' +
        m.color.toUpperCase() +
        '" clarity="' +
        m.clarity +
        '" density="' +
        m.density +
        '"/>',
    ),
    '</GemCutStudio_materials>',
    '',
  ].join('\r\n')
}

// Never overwrite another preset during a library import. The same file
// imported twice should not keep creating numbered copies.
export function mergeMaterials(saved: Material[], imported: Material[]) {
  const existing = new Map([...materials, ...saved].map((m) => [m.name, m]))
  const result = saved.slice()
  for (const m of imported) {
    for (let i = 0; i < 10000; i++) {
      const suffix = i === 0 ? '' : i === 1 ? ' (GCS)' : ' (GCS ' + i + ')'
      const name = m.name.slice(0, 100 - suffix.length) + suffix
      const prev = existing.get(name)
      if (prev) {
        if (
          prev.ri === m.ri &&
          prev.dispersion === m.dispersion &&
          prev.clarity === m.clarity &&
          prev.density === m.density &&
          prev.color.toLowerCase() === m.color.toLowerCase()
        )
          break
        continue
      }
      existing.set(name, { ...m, name })
      result.push({ ...m, name })
      break
    }
  }
  return result
}
