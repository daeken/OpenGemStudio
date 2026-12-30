import { sweep } from '../core/performance'
self.onmessage = ({ data }) => {
  const { scene, range, axis, n, steps } = data
  self.postMessage(sweep(scene, range, axis, n, steps))
}
