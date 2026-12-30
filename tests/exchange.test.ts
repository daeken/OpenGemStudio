import { describe, expect, it } from 'vitest'
import { headings, rangeIssue, sheetNotes } from '../src/core/details'
import { decode, roundtrip } from './optics-module'
import { examples, blank, brilliant } from '../src/core/designs'
import { build } from '../src/core/mesh'
import { mul, sub, dist, type Vec } from '../src/core/math'
import { allFormats } from '../src/exchange/read'
import { exchangeFile } from '../src/exchange/write'
import { deserialize, serialize } from '../src/core/project'
import type { Design } from '../src/core/types'
import { rotate } from '../src/core/transform'
import { initialSpectrum } from '../src/optics/scene'

function agreement(a: Design, b: Design) {
  const first = build(a)!,
    second = build(b)!
  const relative = (p: Vec, m: typeof first) => mul(sub(p, m.center), 1 / m.size[0])
  expect(first.faces.length).toBe(second.faces.length)
  expect(first.volume / first.size[0] ** 3).toBeCloseTo(second.volume / second.size[0] ** 3, 6)
  for (const [from, to] of [
    [first, second],
    [second, first],
  ]) {
    const other = to.vertices.map((v) => relative(v, to))
    for (const point of from.vertices)
      expect(Math.min(...other.map((v) => dist(v, relative(point, from))))).toBeLessThan(1e-6)
  }
}
const bytes = (s: string) => new TextEncoder().encode(s)
const asymmetric = () => {
  const d = rotate(examples[8], 1.75, 3.25)
  d.tiers[0] = { ...d.tiers[0], frosted: [d.tiers[0].indices[0]], note: 'First meet & "touch"' }
  return { ...d, title: 'Théa & Léon', author: 'by C. D.', notes: 'First line\nSecond line' }
}

for (const f of allFormats)
  describe('Exchange .' + f, () => {
    for (const d of examples)
      it('preserves geometry for ' + d.title, () => {
        const second = roundtrip(d, f).design
        agreement(d, second)
        expect(second.gear).toBe(d.gear)
        expect(second.material.ri).toBeCloseTo(d.material.ri)
        expect(second.title).toBe(d.title)
        expect(deserialize(serialize(second))).toEqual(second)
      })
    it('preserves an uncut block and a culet', () => {
      const d = blank(96, [0.7, 1.4, 1.02])
      const r = roundtrip(d, f).design
      agreement(d, r)
      if (f === 'psdd') expect(r.rough).toEqual(d.rough)
      else expect(r.tiers.some((t) => t.angle === 0 && t.side === 'Pavilion')).toBe(true)
    })
    it('does not mirror a chiral design or lose fractional teeth', () => {
      const d = asymmetric()
      const r = roundtrip(d, f).design
      agreement(d, r)
      expect(r.title).toBe(d.title)
      expect(r.notes).toBe(d.notes)
      expect(r.author).toBe(d.author)
      expect(r.tiers.some((t) => t.indices.some((i) => !Number.isInteger(i)))).toBe(true)
    })
    it('refuses arbitrary bytes', () => {
      expect(() => decode(f, new Uint8Array([23, 89, 0, 0, 11]))).toThrow()
    })
  })
it('retains XML-safe material, hidden guides, notes and mixed frosting', () => {
  const d = brilliant()
  const tier = d.tiers[1]
  tier.frosted = [tier.indices[1]]
  tier.note = '你好 «bird» <a>\nA & B'
  d.tiers.push({ ...d.tiers[2], id: 'preserve', hidden: true, preform: true })
  const b = roundtrip(d, 'gcs').design
  expect(b.tiers.at(-1)).toMatchObject({ hidden: true, preform: true })
  expect(b.tiers[1].note).toEqual(tier.note)
  expect(b.tiers[1].frosted).toEqual(tier.frosted)
  expect(b.material.color).toBe(d.material.color)
})
it('reads GCS with just an index angle, or vertices instead of a depth', () => {
  const d = decode(
    'gcs',
    bytes(
      '<GemCutStudio version="1000"><index gear="96"/><tier angle="125" depth="0.5"><facet index_angle="90"/></tier><tier angle="0"><facet nx="0" ny="0" nz="1"><vertex x="0" y="0" z="0.4"/></facet></tier></GemCutStudio>',
    ),
  ).design
  expect(d.tiers[0]).toMatchObject({ indices: [72], side: 'Pavilion', angle: 55 })
  expect(d.tiers[1].offset).toBeCloseTo(0.4)
})
it('keeps negative gears, per-tooth labels and wrapped index lists', () => {
  const raw =
    'GemCad 5.0\r\ng -96 48.0\r\ny 4 y\r\nI 1.65\r\nH Test\r\na -45 0.4 96 n A 24\r\n48 n B 72 G Close point\r\na 0 0.3 0 n T\r\n'
  const d = decode('asc', bytes(raw)).design
  expect(d.tiers[0].named).toEqual([
    [0, 'A'],
    [48, 'B'],
  ])
  for (const format of ['asc', 'gem'] as const) {
    const r = roundtrip(d, format).design
    expect(r.exchange).toMatchObject({ gear: -96, reference: 48 })
    expect(r.tiers[0].named).toEqual(d.tiers[0].named)
    agreement(d, r)
  }
})
it('reads and writes an embedded GemCad preform as an independent cut', () => {
  const d = brilliant()
  d.tiers[1].preform = true
  const r = roundtrip(d, 'gem')
  agreement(d, r.design)
  expect(r.preform).toBeDefined()
  agreement({ ...d, tiers: d.tiers.slice(0, 2) }, r.preform!)
})
it('warns on unsupported text and frosting in legacy formats', () => {
  const d = asymmetric()
  d.title = 'Tourmaline 💚'
  expect(exchangeFile(d, 'gem').warnings.join(' ')).toMatch(/Windows-1252/)
  expect(exchangeFile(d, 'asc').warnings.join(' ')).toMatch(/frosting/)
})
it('retains a binary companion after project recovery and a second export', () => {
  const d = brilliant()
  d.tiers[2].preform = true
  const r = roundtrip(d, 'gem')
  const saved = deserialize(serialize(r.design))
  expect(saved.exchange?.preform).toEqual(r.preform)
  const exported = roundtrip(saved, 'gem')
  agreement(r.preform!, exported.preform!)
  agreement(saved, exported.design)
  expect(() =>
    deserialize(serialize({ ...saved, exchange: { ...saved.exchange!, preform: saved } })),
  ).toThrow(/nested preform/)
})

it('preserves index settings and distinguishes absent color from explicit black', () => {
  const source = (extra: string) =>
    '<GemCutStudio version="1000"><index gear="96" base="3.5" symmetry="4" mirror="1"/><tier angle="123" depth="0.5"><facet index_angle="90"/></tier><render refractive_index="1.58" lighting_model="New Sun" ' +
    extra +
    '</GemCutStudio>'
  const a = decode('gcs', bytes(source('/>')))
  expect(a.design.material).toMatchObject({ color: '#ffffff', density: 1, clarity: 100 })
  const b = roundtrip(a.design, 'gcs')
  expect(b.design.exchange).toMatchObject({ gcsIndex: [3.5, 4, 1], lightingModel: 'New Sun' })
  expect(b.warnings.join(' ')).toMatch(/Custom light/)
  const c = decode(
    'gcs',
    bytes(source('clarity="0" density="0"><color r="0" g="0" b="0"/></render>')),
  )
  expect(c.design.material).toMatchObject({ color: '#000000', density: 0, clarity: 0 })
})
it('flags unusable DataVue indices of refraction while preserving angles', () => {
  const { design, warnings } = decode(
    'asc',
    bytes('GemCad 4.51\r\ng 96 0\r\ny 4 y\r\nI 1.00\r\na -45 0.4 96 24 48 72\r\na 0 0.3 0\r\n'),
  )
  expect(design.material).toMatchObject({ ri: 1.54, name: 'Preview · assumed RI' })
  expect(warnings.join(' ')).toMatch(/Preview RI/)
  expect(design.tiers[0].angle).toBe(45)
})

it('solves an authored meet in the Pleochroma editor core and retains scale', () => {
  const source = brilliant()
  source.scale = 11.75
  source.tiers[2].frosted = [source.tiers[2].indices[2]]
  const file = new TextDecoder().decode(exchangeFile(source, 'psdd').bytes)
  const pieces = file.split('[[tiers]]')
  // Compare two input masts to prove the solver actually places a cut.
  const modify = (mast: number) => {
    const input = [...pieces]
    input[1] = input[1].replace(/mast = [^},\s]+/, 'mast = ' + mast)
    input[3] = input[3].replace(
      /kind = "scale_reference"\s+mast = [^},\s]+/,
      'kind = "meet_existing"',
    )
    const parsed = decode('psdd', bytes(input.join('[[tiers]]')))
    return parsed
  }
  const a = modify(source.tiers[0].offset)
  const b = modify(source.tiers[0].offset + 0.01)
  expect(a.warnings.join(' ')).toMatch(/solved into fixed planes/)
  expect(a.design.tiers[2].frosted).toEqual(source.tiers[2].frosted)
  expect(Math.abs(a.design.tiers[2].offset - b.design.tiers[2].offset)).toBeGreaterThan(0.0001)
  const saved = roundtrip(source, 'psdd').design
  expect(saved.scale).toBeCloseTo(source.scale, 7)
  expect(saved.rough).toEqual(source.rough)
  expect(saved.material.sg).toBeCloseTo(source.material.sg, 6)
  expect(deserialize(serialize(a.design)).exchange!.warnings).toEqual(a.warnings)
})
it('keeps the sign of the zero-degree culet and azimuth offsets in PSDD', () => {
  const d = blank(96, [1, 1.2, 1.4])
  const t = brilliant().tiers[0]
  d.tiers = [
    { ...t, indices: [36], frosted: [36], offset: 0.3 },
    { ...t, id: 'bottom', angle: 0, indices: [0], frosted: [], offset: 0.51 },
  ]
  const text = new TextDecoder().decode(exchangeFile(d, 'psdd').bytes)
  const shifted = text.replace('[[tiers]]', '[[tiers]]\ncheater_offset_deg = 1.875')
  const cut = decode('psdd', bytes(shifted)).design
  expect(cut.tiers[0].indices[0]).toBeCloseTo(36.5)
  expect(cut.tiers[0].frosted[0]).toBeCloseTo(36.5)
  expect(cut.tiers[1].side).toBe('Pavilion')
})
it('retains source warnings in recovery files without the original filename', () => {
  const decoded = decode(
    'asc',
    bytes('GemCad 4.51\ng 96 0\ny 4 n\nI 48.00\nH Test\na -45 0.32 96 24 48 72\na 0 0.3 0\n'),
  )
  expect(deserialize(serialize(decoded.design)).exchange?.warnings?.join(' ')).toMatch(/Preview RI/)
})

it('prefers the plane normal when an XML writer used the pavilion rule on the crown', () => {
  const doc =
    '<GemCutStudio version="1000"><index gear="96"/><tier angle="45" depth=".45"><facet nx=".70710678118655" ny="0" nz=".70710678118655" index_angle="270"/></tier></GemCutStudio>'
  const cut = decode('gcs', bytes(doc))
  expect(cut.design.tiers[0].indices).toEqual([24])
  expect(cut.warnings.some((x) => x.includes('disagree with their normals'))).toBe(true)
})

it('accepts the bare gear and the scaled GEM points written by GCS 1.1.0', () => {
  const d = rotate(examples[8], 8)
  const asc = new TextDecoder().decode(exchangeFile(d, 'asc').bytes).replace('g 96 0', '96 0.0')
  agreement(d, decode('asc', bytes(asc)).design)
  const raw = exchangeFile(d, 'gem').bytes,
    view = new DataView(raw.buffer)
  let i = 0
  // Model the observed desktop writer, which scales both p and v by .9.
  const scale = () => {
    for (let j = 0; j < 3; j++, i += 8) view.setFloat64(i, view.getFloat64(i, true) * 0.9, true)
  }
  while (view.getFloat64(i, true) !== -99999) {
    scale()
    i += 5 + raw[i + 4]
    while (view.getInt32(i, true) === 1) {
      i += 4
      scale()
    }
    i += 4
  }
  const result = decode('gem', raw)
  agreement(d, result.design)
  expect(result.warnings.join(' ')).toMatch(/vertices use a different scale/)
})

it('preserves the additional desktop header without inferring authorship', () => {
  const xml =
    '<GemCutStudio version="1000"><index gear="96"/><tier angle="90" depth="0.4"><facet index_angle="30"/></tier><render material="clarity=0" refractive_index="1.54"/><info title="Stone" header1="A &amp; B &#176;" header2="2nd"/></GemCutStudio>'
  const { design: d, warnings } = decode('gcs', bytes(xml))
  expect(d.material.clarity).toBe(100)
  expect(warnings.join(' ')).not.toContain('header1')
  expect(d.author).toBe('')
  const copy = deserialize(serialize(d))
  expect(roundtrip(copy, 'gcs').design.details?.info.header1).toBe('A & B °')
  expect(roundtrip(copy, 'gem').design.author).toBe('A & B °')
  expect(roundtrip({ ...copy, author: 'C' }, 'asc').design.details?.headers[0]).toBe('A & B °')
})

function frame([t, a, r]: Vec) {
  const tilt = (t * Math.PI) / 180,
    az = (a * Math.PI) / 180,
    turn = (r * Math.PI) / 180
  const gamma = [Math.sin(tilt) * Math.sin(az), Math.cos(tilt), Math.sin(tilt) * Math.cos(az)]
  const up = [Math.cos(az), 0, -Math.sin(az)]
  const normal = [-Math.cos(tilt) * Math.sin(az), Math.sin(tilt), -Math.cos(tilt) * Math.cos(az)]
  return [gamma, up.map((v, i) => v * Math.cos(turn) + normal[i] * Math.sin(turn))]
}
it('transfers the principal lines through the PSDD editor basis, including canonicalized tilts', () => {
  const d = brilliant()
  for (const preset of ['Tanzanite', 'Tourmaline']) {
    for (const orientation of [
      [0, 0, 37],
      [47, 28, 93],
      [90, 142, 135],
      [131, 287, 263],
      [180, 323, 0],
    ] as Vec[]) {
      d.spectrum = { ...initialSpectrum(), preset, orientation }
      const copy = roundtrip(d, 'psdd').design
      expect(copy.spectrum?.preset).toEqual(preset)
      const out = frame(copy.spectrum!.orientation!)
      const wanted = frame(orientation)
      for (let i = 0; i < (preset === 'Tourmaline' ? 1 : 2); i++)
        expect(Math.abs(wanted[i].reduce((n, v, k) => n + v * out[i][k], 0))).toBeCloseTo(1, 7)
    }
  }
})
it('retains the zero-tooth direction as +X in a PSDD and +Z in the spectral view', () => {
  const d = brilliant()
  d.spectrum = { ...initialSpectrum(), preset: 'Tourmaline', orientation: [90, 0, 0] }
  const xml = new TextDecoder().decode(exchangeFile(d, 'psdd').bytes)
  expect(xml).toContain('c_axis_override_enabled = true')
  expect(Number(xml.match(/c_axis_azimuth_deg = ([\d.+-]+)/)?.[1])).toBeCloseTo(0, 7)
  expect(Number(xml.match(/c_axis_tilt_deg = ([\d.+-]+)/)?.[1])).toBeCloseTo(90, 7)
})

it('carries cutting recommendations and authorship separately from the material', () => {
  const cut = asymmetric()
  const info = {
    date: 'Oct 2026',
    shape: 'Pear',
    header1: 'Revision B',
    ri_min: '1.48',
    ri_max: '1.89',
    size_min: '5',
    size_max: '14',
  }
  const credits = {
    copyright: '© E. P.',
    license: 'CC BY 4.0',
    source_url: 'https://example.org/design',
    designer_info: 'Workshop 1',
    source_citation: 'Volume 3',
  }
  const d = { ...cut, details: { info, headers: ['Line 2', 'Line 3'], credits } }
  expect(deserialize(serialize(d))).toEqual(d)
  expect(headings(d)).toEqual([
    'Revision B',
    'Line 2',
    'Line 3',
    'Oct 2026 · Pear',
    'Suggested RI 1.48–1.89 · Suggested size 5–14 mm',
  ])
  expect(sheetNotes(d)).toContain('© E. P.\nCC BY 4.0')
  const g = roundtrip(d, 'gcs').design
  expect(g.details?.info).toEqual(info)
  expect(g.details?.headers).toEqual(d.details.headers)
  expect(g.notes).toContain(credits.source_url)
  expect(g.material.ri).toBeCloseTo(cut.material.ri)
  const p = roundtrip(d, 'psdd').design
  expect(p.details?.info.shape).toEqual('Pear')
  expect(p.details?.credits).toEqual(credits)
  expect(p.notes).toEqual(d.notes)
  expect(p.details?.headers).toEqual(['Revision B', 'Line 2', 'Line 3'])
  for (const f of ['asc', 'gem'] as const) {
    const copy = roundtrip(d, f)
    expect(copy.design.notes).toContain('© E. P.')
    expect(copy.design.author).toBe(d.author)
    expect(exchangeFile(d, f).warnings.join(' ')).toContain('recommended ranges')
  }
})

it('validates new ranges without blocking unchanged legacy text', () => {
  expect(rangeIssue({ ri_min: '1.89', ri_max: '1.4' })).toContain('exceeds')
  expect(rangeIssue({ size_max: '0' })).toContain('positive')
  expect(rangeIssue({ size_max: '8mm' })).toContain('positive')
  expect(rangeIssue({ size_min: '.3', size_max: '0.7' })).toEqual('')
  expect(rangeIssue({ ri_min: 'Quartz' }, { ri_min: 'Quartz' })).toEqual('')
  expect(rangeIssue({ ri_max: '1.68' })).toEqual('')
})

it('recovers a wrapped ASC tier note and trailing padding without changing the schedule', () => {
  const raw = 'GemCad 4.51\r\ng 96 0\r\ny 4 y\r\nI 1.54\r\na -45 0.4 96 24 48 72 G '
  const end = '\r\na 0 0.3 0\r\n'
  const full = decode('asc', bytes(raw + 'Align corner' + end))
  const { design, warnings } = decode(
    'asc',
    bytes(raw + '\r\nAlign corner' + end + '\0'.repeat(35)),
  )
  expect(design.tiers[0].note).toBe('Align corner')
  expect(design.tiers.map((t) => [t.angle, t.offset, t.indices, t.note])).toEqual(
    full.design.tiers.map((t) => [t.angle, t.offset, t.indices, t.note]),
  )
  expect(warnings.join(' ')).toContain('wrapped tier note')
  expect(warnings.join(' ')).toContain('35 bytes of trailing NUL padding')
  expect(warnings.join(' ')).not.toContain('\0')
  expect(roundtrip(design, 'asc').design.tiers[0].note).toEqual('Align corner')
  const extra = decode('asc', bytes(raw + 'First instruction\r\nDesigner attribution' + end))
  expect(extra.design.tiers[0].note).toEqual('First instruction')
  expect(extra.warnings.join(' ')).toContain('ignored free text')
  const following = decode('asc', bytes(raw + end))
  expect(following.design.tiers).toHaveLength(2)
  expect(following.design.tiers[0].note).toBe('')
})
