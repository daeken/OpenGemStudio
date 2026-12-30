import { describe, expect, it } from 'vitest'
import { camera, crownView, localVector, project, studioView, world } from '../src/core/camera'
import { blank, brilliant, examples } from '../src/core/designs'
import { dist, dot, mul, sub } from '../src/core/math'
import { build } from '../src/core/mesh'
import { criticalAngle, fresnel, Tracer } from '../src/core/optics'
import { performanceAt, sweep } from '../src/core/performance'
import { Renderer } from '../src/core/render'

const d = brilliant()
const mesh = build(d)!
const scene = { mesh, material: d.material, render: d.render, view: studioView }

describe('camera and refraction', () => {
  it('projects a ray to its exact entry point', () => {
    const frame = camera(mesh, studioView)
    const tracer = new Tracer(mesh, studioView)
    for (const [x, y] of [
      [0, 0],
      [-0.2, 0.03],
      [0.05, 0.21],
      [0.25, 0.1],
    ]) {
      const path = tracer.path(x, y, d.material.ri, 20)
      const uv = project(path[0].point, frame)
      expect(uv[0]).toBeCloseTo(x, 8)
      expect(uv[1]).toBeCloseTo(y, 8)
      for (const step of path) {
        const f = mesh.faces[step.face]
        expect(dot(step.point, f.normal)).toBeCloseTo(f.offset, 8)
        const p = mul(localVector(sub(step.point, frame.center), frame), 1 / frame.span)
        expect(dist(world(p, frame), step.point)).toBeLessThan(1e-7)
      }
    }
  })
  it('obeys Snell’s law and the critical angle', () => {
    const ri = 1.5
    expect(fresnel(1, ri, 1, 1)).toBeCloseTo(0.04)
    expect(criticalAngle(ri)).toBeCloseTo(41.8103, 4)
    const tracer = new Tracer(build(blank())!, { ...crownView, tilt: 30 })
    const path = tracer.path(0, 0, ri, 6)
    expect(path.map((h) => h.event)).toEqual(['Enter', 'Exit'])
    expect(path[0].incidence).toBeCloseTo(30, 7)
    expect(path[1].incidence).toBeCloseTo((Math.asin(0.5 / ri) * 180) / Math.PI, 7)
    expect(path[1].direction[2]).toBeCloseTo(-1, 7)
  })
  it('respects total internal reflection', () => {
    const tracer = new Tracer(mesh, crownView)
    const path = tracer.path(0.051, 0.029, d.material.ri, 12)
    expect(path.some((h) => h.event === 'Reflect')).toBe(true)
    for (const h of path) {
      if (h.event === 'Reflect') expect(h.incidence).toBeGreaterThan(criticalAngle(d.material.ri))
      if (h.event === 'Exit') expect(h.incidence).toBeLessThanOrEqual(criticalAngle(d.material.ri))
    }
    expect(tracer.path(0.6, 0.6, d.material.ri, 12)).toHaveLength(0)
  })
  it('uses one coordinate system for diagrams and rendering', () => {
    const rendered = new Renderer(scene)
    const image = rendered.render(64)
    expect(image[3]).toBe(0)
    expect(image[4 * (32 * 64 + 32) + 3]).toBe(255)
    expect(rendered.render(64, 2, 5)).toEqual(image.slice(2 * 64 * 4, 5 * 64 * 4))
  })
  it('accounts for every projected ray and measures full leakage on parallel plates', () => {
    const metric = performanceAt({ ...scene, mesh: build(blank())!, view: crownView }, 32)
    expect(metric.all.window).toBeCloseTo(100)
    for (const row of sweep(scene, 25, 'Y', 30, 7)) {
      for (const m of [row.all, row.table]) {
        expect(m.iso + m.head + m.window + m.other).toBeCloseTo(100)
        expect(m.cos).toBeLessThanOrEqual(m.iso)
      }
    }
  })
})
it('matches exhaustive ray tracing across examples, tilts and wavelength changes', () => {
  // Traverse adjacent samples back and forth, including misses and edge hits,
  // to exercise the facet hints in both directions.
  for (const design of examples) {
    const stone = build(design)!
    for (const view of [
      crownView,
      studioView,
      { ...studioView, tilt: 144, yaw: -42, perspective: false },
    ]) {
      const fast = new Tracer(stone, view)
      const full = new Tracer(stone, view, false)
      for (let y = -12; y <= 12; y++) {
        for (let j = -14; j <= 14; j++) {
          const u = (y % 2 === 0 ? j : -j) / 24,
            v = y / 24
          const hit = fast.enter(u, v)
          if (hit !== full.enter(u, v) || (hit && fast.hit.face !== full.hit.face))
            throw Error('Entry mismatch in ' + design.title + ' at ' + [u, v])
          if (!hit) continue
          for (const ri of [design.material.ri, design.material.ri + 0.008]) {
            const a = fast.follow(ri, 18),
              b = full.follow(ri, 18)
            if (
              a.face !== b.face ||
              a.end !== b.end ||
              a.steps !== b.steps ||
              a.x !== b.x ||
              a.y !== b.y ||
              a.z !== b.z ||
              a.distance !== b.distance ||
              a.loss !== b.loss
            ) {
              expect(a, design.title + ' at ' + [u, v]).toEqual(b)
            }
          }
        }
      }
    }
  }
})
