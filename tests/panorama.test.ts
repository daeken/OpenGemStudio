import { expect, it } from 'vitest'
import { blank, brilliant } from '../src/core/designs'
import {
  packPanorama,
  unpackPanorama,
  panoramaLight,
  skyLength,
  skyWidth,
} from '../src/core/panorama'
import { parseDesign, deserialize, serialize } from '../src/core/project'
import { Renderer } from '../src/core/render'
import { build } from '../src/core/mesh'
import { studioView } from '../src/core/camera'

function strips() {
  const pixels = new Uint8ClampedArray(skyLength)
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i + ((i / 4) % skyWidth < skyWidth / 2 ? 0 : 2)] = 255
    pixels[i + 3] = 255
  }
  return pixels
}
it('interpolates at the seam, rotates the environment and doubles energy for one stop', () => {
  const source = strips()
  const map = packPanorama(source)
  expect(unpackPanorama(map)).toEqual(source)
  const light = panoramaLight(map)
  expect(light(-1, 0, 0, 0)).toBeCloseTo(2.5)
  expect(light(1, 0, 0, 2)).toBeCloseTo(2.5)
  expect(light(0, 0, 1, 2)).toBeCloseTo(1.25)
  expect(light(0, 0, -1, 0)).toBeCloseTo(1.25)
  const reversed = panoramaLight({ ...map, rotation: 180, exposure: 1 })
  expect(reversed(-1, 0, 0, 0)).toBe(0)
  expect(reversed(-1, 0, 0, 2)).toBeCloseTo(5)
})
it('saves portable panorama lighting, checks data length and rejects invalid channels', () => {
  const design = blank()
  const panorama = packPanorama(strips())
  design.render.lighting = 'Panorama'
  expect(() => parseDesign(design)).toThrow()
  design.render.panorama = panorama
  expect(deserialize(serialize(design))).toEqual(design)
  for (const change of [
    { rgb: 'bad' },
    { rgb: '!'.repeat(skyLength) },
    { rotation: 185 },
    { exposure: 5 },
  ]) {
    const render = { ...design.render, panorama: { ...panorama, ...change } }
    expect(() => parseDesign({ ...design, render })).toThrow()
  }
})
it('changes the actual rendered lighting when a map turns', () => {
  const design = brilliant()
  design.render.lighting = 'Panorama'
  design.render.panorama = packPanorama(strips())
  const scene = {
    mesh: build(design)!,
    view: studioView,
    render: design.render,
    material: design.material,
  }
  const first = new Renderer(scene).render(90)
  design.render.panorama.rotation = 180
  const second = new Renderer(scene).render(90)
  expect(first.filter((v, i) => Math.abs(v - second[i]) > 20).length).toBeGreaterThan(1000)
})
