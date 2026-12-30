import { expect, it } from 'vitest'
import { brilliant, preset } from '../src/core/designs'
import { domePixels, packPanorama, panoramaLight, unpackPanorama } from '../src/core/panorama'
import { deserialize, serialize } from '../src/core/project'
import { checkLightHeader, lightPng } from '../src/exchange/lighting'
import { crc32 } from '../src/exchange/crc'
import { mergeMaterials, writeMaterials } from '../src/exchange/materials'
import { inflateSync } from 'node:zlib'

const make = () => {
  const rgba = new Uint8ClampedArray(256 * 256 * 4)
  for (let i = 0; i < rgba.length / 4; i++) rgba.set([128, i % 256, i >> 8, 255], 4 * i)
  return { rgba, map: packPanorama(rgba, 'Test light') }
}
it('preserves dome pixels in a project and samples in a forward disc', () => {
  const { rgba, map } = make()
  const d = brilliant()
  d.render = { ...d.render, panorama: map, lighting: 'Panorama' }
  expect(deserialize(serialize(d))).toEqual(d)
  expect(Buffer.compare(Buffer.from(unpackPanorama(map)), Buffer.from(rgba))).toBe(0)
  const sample = panoramaLight(map)
  expect(sample(0, 0, 1, 0)).toBe(1)
  expect(sample(0, 0, -1, 0)).toBe(0)
  expect(sample(1, 0, 0, 1)).toBeCloseTo(255 / 128)
  expect(sample(0, 1, 0, 2)).toBeCloseTo(0)
  expect(panoramaLight({ ...map, exposure: 1 })(0, 0, 1, 0)).toBe(2)
  expect(panoramaLight({ ...map, rotation: 90 })(1, 0, 0, 2)).toBeCloseTo(0)
})
it('writes three-channel, 8-bit PNGs with intact pixels and checksums', async () => {
  const { map } = make()
  const expected = Buffer.from(domePixels(map))
  const bytes = new Uint8Array(await (await lightPng(map)).arrayBuffer())
  checkLightHeader(bytes)
  expect([bytes[24], bytes[25]]).toEqual([8, 2])
  const v = new DataView(bytes.buffer)
  const size = v.getUint32(33)
  expect(crc32(bytes.subarray(37, 41 + size))).toBe(v.getUint32(41 + size))
  const expanded = inflateSync(bytes.subarray(41, 41 + size))
  expect(expanded.length).toBe(769 * 256)
  for (let y = 0; y < 256; y++) {
    expect(expanded[769 * y]).toBe(0)
    expect(
      Buffer.compare(
        expanded.subarray(y * 769 + 1, (y + 1) * 769),
        expected.subarray(y * 768, (y + 1) * 768),
      ),
    ).toBe(0)
  }
  bytes[25] = 0
  expect(() => checkLightHeader(bytes)).toThrow()
})
it('merges materials idempotently and preserves names and color density', () => {
  const old = preset('Aquamarine')
  const list = [old, { ...old, density: 2.7 }, { ...old, name: 'A<&"B' }]
  const merged = mergeMaterials([], list)
  expect(merged.map((m) => m.name)).toEqual(['Aquamarine (GCS)', 'A<&"B'])
  expect(mergeMaterials(merged, list)).toEqual(merged)
  const xml = writeMaterials(list)
  expect(xml).toContain('name="A&#60;&#38;&#34;B"')
  expect(xml).toContain('density="2.7"')
  expect(xml).not.toContain('sg=')
})
