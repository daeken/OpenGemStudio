import ExchangeWorker from '../workers/exchange.worker?worker&inline'
import { opticsModule } from '../optics/module'
import type { Design } from '../core/types'
import type { Summary } from './thumbnail'
import { limits } from '../core/project'
import { isSurface } from './surface'
import { fileKind, type Opened } from './read'

// Serial by design. A folder scan reuses one worker rather than allocating a
// new WebAssembly instance per stone. Terminating it also cancels expensive clips.
export class ProjectReader {
  private worker?: Worker
  private stop?: () => void
  private ready = new Set<string>()
  private closed = false
  close() {
    this.closed = true
    this.stop?.()
    this.worker?.terminate()
  }
  read(file: File): Promise<Opened>
  read(file: File, summary: true): Promise<Summary>
  async read(file: File, summary = false): Promise<Opened | Summary> {
    if (file.size > limits.bytes) throw new Error('This file exceeds the 8 MB project limit.')
    const kind =
      fileKind(file.name) ?? (file.name.toLowerCase().endsWith('.json') ? 'ogs' : undefined)
    if (!kind)
      throw new Error('Choose an OGS, GCS, ASC, GEM or PSDD design, or an OBJ, STL or DXF mesh.')
    const engine = kind === 'psdd' ? 'psdd' : 'optics'
    const [bytes, module] = await Promise.all([
      file.arrayBuffer(),
      !this.ready.has(engine) && kind !== 'ogs' && !isSurface(kind)
        ? opticsModule(engine)
        : undefined,
    ])
    if (this.closed) throw new DOMException('Closed', 'AbortError')
    const worker = (this.worker ??= new ExchangeWorker())
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        window.clearTimeout(timer)
        this.stop = undefined
        worker.onmessage = worker.onerror = null
      }
      const fail = (reason: string) => {
        cleanup()
        worker.terminate()
        this.worker = undefined
        this.ready.clear()
        reject(new Error(reason))
      }
      const timer = window.setTimeout(() => fail('The design took too long to read.'), 20000)
      this.stop = () => fail('File reading was canceled.')
      worker.onerror = (e) => fail(e.message || 'The file reader could not start.')
      worker.onmessage = ({ data }) => {
        if (data.error) {
          fail(data.error)
          return
        }
        if (module) this.ready.add(engine)
        cleanup()
        resolve(data.result)
      }
      try {
        worker.postMessage({ kind, module, bytes, name: file.name, summary }, [bytes])
      } catch {
        fail('This browser could not start the design reader.')
      }
    })
  }
}
export async function openOne(file: File) {
  const reader = new ProjectReader()
  try {
    return await reader.read(file)
  } finally {
    reader.close()
  }
}

interface LocalPicker {
  showSaveFilePicker?: (options: {
    suggestedName: string
    types: FileFilter[]
  }) => Promise<FileSystemFileHandle>
  showOpenFilePicker?: (options: { types: FileFilter[] }) => Promise<FileSystemFileHandle[]>
}
interface FileFilter {
  description: string
  accept: Record<string, string[]>
}
export const picker = window as Window & LocalPicker
export const projectFilter = [
  { description: 'OpenGemStudio project', accept: { 'application/json': ['.ogs'] } },
]
export const gcsFilter = [
  { description: 'Gem Cut Studio design', accept: { 'application/xml': ['.gcs'] } },
]
export interface DocumentLink {
  id: string
  handle: FileSystemFileHandle
  baseline: Uint8Array
  saved: Design
}
export async function writeLinked(
  handle: FileSystemFileHandle,
  data: string,
  baseline?: Uint8Array,
) {
  if (baseline !== undefined) {
    const current = await handle.getFile()
    const bytes =
      current.size === baseline.length && current.size <= limits.bytes
        ? new Uint8Array(await current.arrayBuffer())
        : null
    if (!bytes || !bytes.every((x, i) => x === baseline[i]))
      throw new Error('The disk file changed. Save a separate copy to keep both versions.')
  }
  const stream = await handle.createWritable()
  try {
    await stream.write(data)
    await stream.close()
  } catch (e) {
    await stream.abort().catch(() => {})
    throw e
  }
}
