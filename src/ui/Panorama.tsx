import { useLayoutEffect, useRef, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { packPanorama, unpackPanorama, skyHeight, skyWidth } from '../core/panorama'
import type { RenderOptions } from '../core/types'
import { IconButton, Slider } from './controls'

const accepted = ['image/png', 'image/jpeg', 'image/webp']
async function readMap(file: File) {
  if (!accepted.includes(file.type) || file.size > 16_000_000)
    throw new Error('Choose a JPEG, PNG or WebP image up to 16 MB.')
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    try {
      await img.decode()
    } catch {
      throw new Error('Could not read this image. Try a JPEG, PNG or WebP panorama.')
    }
    const canvas = document.createElement('canvas')
    canvas.width = skyWidth
    canvas.height = skyHeight
    const context = canvas.getContext('2d', { alpha: false })!
    context.imageSmoothingQuality = 'high'
    context.drawImage(img, 0, 0, skyWidth, skyHeight)
    return packPanorama(context.getImageData(0, 0, skyWidth, skyHeight).data)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function PanoramaEditor({
  options,
  render,
  busy,
  setBusy,
}: {
  options: RenderOptions
  render: (patch: Partial<RenderOptions>) => void
  busy: boolean
  setBusy: (v: boolean) => void
}) {
  const map = options.panorama
  const input = useRef<HTMLInputElement>(null)
  const preview = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState('')
  useLayoutEffect(() => {
    if (!preview.current || !map) return
    const data = new ImageData(unpackPanorama(map), skyWidth, skyHeight)
    preview.current.getContext('2d')?.putImageData(data, 0, 0)
  }, [map?.rgb])
  async function load(file: File) {
    setError('')
    setBusy(true)
    try {
      const panorama = await readMap(file)
      render({ lighting: 'Panorama', panorama })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load panorama.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="panorama">
        <input
          type="file"
          aria-label="Panorama image"
          ref={input}
          hidden
          accept={accepted.join(',')}
          disabled={busy}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (file) void load(file)
          }}
        />
        <div className="row">
          {map && (
            <canvas
              ref={preview}
              width={skyWidth}
              height={skyHeight}
              role="img"
              aria-label="Lighting panorama"
            />
          )}
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            <ImagePlus />
            {busy ? 'Loading…' : map ? 'Replace image' : 'Load panorama'}
          </button>
          {map && (
            <IconButton
              title="Remove panorama"
              disabled={busy}
              onClick={() => {
                render({
                  panorama: undefined,
                  lighting: options.lighting === 'Panorama' ? 'Studio' : options.lighting,
                })
                setError('')
              }}
            >
              <Trash2 />
            </IconButton>
          )}
        </div>
        <p>
          {map
            ? 'A 256 × 128 copy is included in this project.'
            : 'Use a 2∶1 panorama for custom lighting. The project will include a small copy.'}
        </p>
        {error && (
          <p role="alert" className="warning">
            {error}
          </p>
        )}
      </div>
      {map && options.lighting === 'Panorama' && (
        <>
          <Slider
            label="Light rotation"
            value={map.rotation}
            min={-180}
            max={180}
            step={1}
            integer
            unit="°"
            onChange={(rotation) => render({ panorama: { ...map, rotation } })}
          />
          <Slider
            label="Exposure"
            value={map.exposure}
            min={-4}
            max={4}
            step={0.05}
            digits={2}
            unit="EV"
            onChange={(exposure) => render({ panorama: { ...map, exposure } })}
          />
        </>
      )}
    </>
  )
}
