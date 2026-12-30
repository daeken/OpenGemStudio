import optics from './bindings/pleochroma_bg.wasm?url'
import psdd from './bindings/psdd_bg.wasm?url'

// Compile lazily. File and render workers share immutable compiled modules,
// while every instance owns private memory. PSDD alone needs the editor solver.
const urls = { optics, psdd }
export type Engine = keyof typeof urls
const compiled: Partial<Record<Engine, Promise<WebAssembly.Module>>> = {}
export function opticsModule(engine: Engine = 'optics') {
  return (compiled[engine] ??= loadModule(engine).catch((e) => {
    delete compiled[engine]
    throw e
  }))
}
async function loadModule(engine: Engine) {
  if (typeof WebAssembly === 'undefined')
    throw new Error('This browser needs WebAssembly to use Pleochroma.')
  const offline = document.getElementById('ogs-' + engine)?.textContent
  if (offline) {
    const data = atob(offline)
    const bytes = new Uint8Array(data.length)
    for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i)
    return WebAssembly.compile(bytes)
  }
  const res = await fetch(urls[engine])
  if (!res.ok)
    throw new Error(
      'Could not load the Pleochroma module. Check the connection or use the offline app.',
    )
  return WebAssembly.compile(await res.arrayBuffer())
}
