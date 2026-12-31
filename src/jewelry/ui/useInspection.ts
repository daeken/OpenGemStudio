import { useEffect, useState } from 'react'
import { opticsModule } from '../../optics/module'
import type { Assembly } from '../scene'
import { buildMetal, inspectModel } from '../metal'
import type { Casting } from '../solids'

export interface Inspection {
  source: Assembly
  metal?: Assembly
  report?: Casting
  error?: string
}
export function useInspection(scene: Assembly | undefined, enabled: boolean) {
  const [current, done] = useState<Inspection>()
  const [progress, at] = useState(0)
  const relevant = current?.source === scene ? current : undefined
  useEffect(() => {
    if (!enabled || !scene || relevant) return
    const job = new AbortController()
    at(0)
    const timer = setTimeout(async () => {
      try {
        const module = await opticsModule('manifold')
        const result = await buildMetal(
          { module, scene, cutSeats: true, allowance: 0, title: 'Metal', format: 'Inspect' },
          job.signal,
          (n) => at(Math.round(n * 100)),
        )
        if (!result.casting) throw Error('No solid returned.')
        if (!job.signal.aborted)
          done({
            source: scene,
            report: result.casting,
            metal: inspectModel(scene, result.casting),
          })
      } catch (e) {
        if (!job.signal.aborted)
          done({
            source: scene,
            error: e instanceof Error ? e.message : 'Could not prepare the seats.',
          })
      }
    }, 260)
    return () => {
      clearTimeout(timer)
      job.abort()
    }
  }, [scene, enabled, relevant])
  return { inspection: relevant, progress }
}
