import { it, expect } from 'vitest'
import { navigate, studioView, type ScreenPoint } from '../src/core/camera'

it('anchors zoom, clamps extreme panning and resets to center', () => {
  const size: ScreenPoint = [250, 175]
  const point: ScreenPoint = [123, -85]
  const a = navigate(studioView, size, 2, point)
  expect(a.pan).toEqual([-123, 85])
  const b = navigate(a, size, 3, point)
  expect(b.pan).toEqual([-246, 170])
  const c = navigate(b, size, 1.5, point, [10, -40])
  expect(c.pan).toEqual([-51.5, 2.5])
  expect(navigate(c, size, 1.5, [0, 0], [400, 400]).pan).toEqual([125, 87.5])
  expect(navigate(c, size, 1).pan).toBeUndefined()
  expect(navigate(c, size, 0).zoom).toBe(0.4)
  expect(navigate(c, size, 50).zoom).toBe(5)
})
