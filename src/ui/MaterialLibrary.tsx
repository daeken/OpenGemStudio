import { useRef, useState } from 'react'
import { Download, FolderInput, LibraryBig } from 'lucide-react'
import { download } from '../core/export'
import type { Material } from '../core/types'
import { mergeMaterials, readMaterials, writeMaterials } from '../exchange/materials'
import { Select } from './controls'

interface Props {
  material: Material
  saved: Material[]
  browse: (m: Material) => void
  save: (items: Material[]) => void
}

export function MaterialLibrary({ material, saved, browse, save }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [list, setList] = useState<Material[]>([])
  const [active, select] = useState(0)
  const [message, show] = useState('')
  const [source, choose] = useState('Current material')
  const labels = list.map((v, i) => i + 1 + ' · ' + v.name)
  const write =
    source === 'Imported library'
      ? list
      : source === 'My presets' && saved.length
        ? saved
        : [material]
  async function load(file: File) {
    try {
      if (file.size > 1_000_000) throw Error('The materials file exceeds 1 MB.')
      const items = readMaterials(await file.text())
      setList(items)
      select(0)
      browse(items[0])
      choose('Imported library')
      show(items.length + ' materials. Check specific gravity before estimating weight.')
    } catch (e) {
      show(e instanceof Error ? e.message : 'Could not load this materials file.')
    }
  }
  return (
    <div className="material-xml">
      <h3>
        <LibraryBig />
        GCS materials
      </h3>
      <input
        hidden
        type="file"
        accept=".xml,application/xml,text/xml"
        ref={input}
        aria-label="Import materials XML"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (f) void load(f)
        }}
      />
      <button className="btn" onClick={() => input.current?.click()}>
        <FolderInput />
        Open materials.xml
      </button>
      {list.length > 0 && (
        <>
          <Select
            label="Imported material"
            options={labels}
            value={labels[active]}
            onChange={(v) => {
              const i = labels.indexOf(v)
              select(i)
              browse(list[i])
            }}
          />
          <button
            className="btn"
            onClick={() => {
              try {
                const next = mergeMaterials(saved, list)
                if (next.length !== saved.length) save(next)
                show(
                  next.length === saved.length
                    ? 'These presets are already available.'
                    : next.length -
                        saved.length +
                        ' presets added to this browser. Existing presets were kept.',
                )
              } catch {
                show('Could not save the library in this browser.')
              }
            }}
          >
            Add library to my presets
          </button>
        </>
      )}
      <div className="row">
        <Select
          label="Materials to export"
          options={[
            'Current material',
            ...(saved.length ? ['My presets'] : []),
            ...(list.length ? ['Imported library'] : []),
          ]}
          onChange={choose}
          value={source === 'My presets' && !saved.length ? 'Current material' : source}
        />
        <button
          className="btn"
          aria-label="Download materials XML"
          onClick={() => download('materials.xml', writeMaterials(write), 'application/xml')}
        >
          <Download />
          XML
        </button>
      </div>
      <p role="status">
        {message ||
          'Material files carry tint, density, clarity, dispersion and RI. Specific gravity is estimated separately.'}
      </p>
    </div>
  )
}
