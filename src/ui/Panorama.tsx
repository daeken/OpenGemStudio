import { useLayoutEffect, useRef, useState } from 'react'
import { Download, ImagePlus, Sun, Trash2 } from 'lucide-react'
import { unpackPanorama, skyHeight, skyWidth } from '../core/panorama'
import { download } from '../core/export'
import { lightName, lightPng, readMap } from '../exchange/lighting'
import type { RenderOptions } from '../core/types'
import { IconButton, Slider } from './controls'

const accepted = ['image/png', 'image/jpeg', 'image/webp']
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
  const light = useRef<HTMLInputElement>(null)
  const height = map?.projection === 'dome' ? skyWidth : skyHeight
  const preview = useRef<HTMLCanvasElement>(null)
  const [error, setError] = useState('')
  useLayoutEffect(() => {
    if (!preview.current || !map) return
    const data = new ImageData(unpackPanorama(map), skyWidth, height)
    preview.current.getContext('2d')?.putImageData(data, 0, 0)
  }, [map?.rgb])
  async function load(file: File, dome = false) {
    setError('')
    setBusy(true)
    try {
      const panorama = await readMap(file, dome)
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
              height={height}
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
        <input
          type="file"
          hidden
          ref={light}
          aria-label="Load GCS light PNG"
          accept="image/png,.png"
          disabled={busy}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (file) void load(file, true)
          }}
        />
        <div className="row">
          <button className="btn" disabled={busy} onClick={() => light.current?.click()}>
            <Sun />
            GCS light
          </button>
          {map && (
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                void lightPng(map)
                  .then((blob) => download(lightName(map) + '.png', blob))
                  .catch(() => setError('The browser could not encode a lighting model.'))
              }
            >
              <Download />
              RGB PNG
            </button>
          )}
        </div>
        <p>
          {map?.projection === 'dome'
            ? map.name + ' · 256 × 256. RGB PNG includes rotation and exposure.'
            : map
              ? 'A 256 × 128 copy is included in the project. RGB PNG exports the front hemisphere as a GCS light.'
              : 'Choose a 2∶1 panorama or a 256 × 256 PNG from LightingModels. A copy is saved in this project.'}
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
