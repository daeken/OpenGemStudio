import { expect, it } from 'vitest'
import { hslHex, readHsl, rgbHex } from '../src/core/color'
import { materials } from '../src/core/designs'

it('preserves RGB values, including primaries and neutrals, through HSL', () => {
  for (const color of [
    '#000000',
    '#ffffff',
    '#808080',
    '#ffff00',
    '#ff0000',
    '#00ff00',
    '#0000ff',
    ...materials.map((m) => m.color),
  ]) {
    expect(hslHex(readHsl(color))).toBe(color)
  }
  expect(rgbHex([1, 2, 3])).toBe('#010203')
  expect(hslHex([240, 100, 50])).toBe('#0000ff')
  expect(hslHex([360, 100, 50])).toBe('#ff0000')
  expect(hslHex([135, 0, 50])).toBe('#808080')
})
