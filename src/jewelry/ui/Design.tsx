import { alloys, choices, lines, metals, restyle, type Piece } from '../model'
import { profile } from '../bands'
import { millimeters } from '../scene'
import { Select } from '../../ui/controls'
import { type Fields, fields, Choice, Section, Amount, Field } from './Fields'

function Metal({ p, update }: Fields) {
  const { choice } = fields({ p, update })
  return (
    <Section title="Metal" aside={alloys[p.metal].label}>
      <div className="j-swatches" role="group" aria-label="Metal">
        {metals.map((k) => (
          <button
            key={k}
            aria-label={alloys[k].label}
            title={alloys[k].label}
            aria-pressed={k === p.metal}
            onClick={() => update({ metal: k, density: alloys[k].sg })}
          >
            <i style={{ backgroundColor: alloys[k].color }} />
          </button>
        ))}
      </div>
      {choice('finish', 'Finish', choices.finish, true)}
    </Section>
  )
}

const shapes = (shape: Piece['shape']) => (
  <svg viewBox="0 0 48 22" aria-hidden="true">
    <polygon
      points={profile(shape)
        .map(([x, z]) => 24 + x * 38 + ',' + (19 - z * 15))
        .join(' ')}
    />
  </svg>
)
function chainStyle(p: Piece) {
  return (
    p.kind === 'Necklace' ||
    p.kind === 'Anklet' ||
    p.kind === 'Bracelet' ||
    (p.kind === 'Pendant' && p.chain)
  )
}
export function hasSides(p: Piece) {
  return (
    p.kind === 'Bangle' ||
    p.kind === 'Bracelet' ||
    p.kind === 'Anklet' ||
    p.kind === 'Necklace' ||
    ['Three stone', 'Pavé', 'Eternity', 'Drop', 'Chandelier'].includes(p.style)
  )
}

// Approximate US scale. Keep the entered metric diameter authoritative.
const usSizes = Array.from({ length: 61 }, (_, i) => (1 + i * 0.25).toString())
export function DesignFields({ p, update }: Fields) {
  const { kind: k, style: s } = p
  const { number, choice, select, toggle } = fields({ p, update })
  const us = (Math.round(((p.diameter - 11.63) / 0.8128) * 4) / 4).toString()
  const ring = k === 'Ring',
    band = ring || k === 'Bangle',
    ear = k === 'Earrings',
    pendant = k === 'Pendant'
  const chain = chainStyle(p),
    tennis = s === 'Tennis',
    dropLinks =
      !chain && (s === 'Chandelier' || s === 'Drop' || (ear && s !== 'Stud' && p.drop > 0)),
    layout = hasSides(p) && s !== 'Drop'
  const maxPairs = s === 'Chandelier' ? 5 : band ? 16 : s === 'Festoon' || s === 'Lariat' ? 18 : 40
  return (
    <>
      <Section title={k + ' style'}>
        <Choice
          label={k + ' style'}
          value={s}
          options={lines[k]}
          onChange={(style) => {
            if (s === style) return
            const v = restyle(p, style)
            v.pairs = Math.min(
              style === 'Chandelier' ? 5 : style === 'Lariat' || style === 'Festoon' ? 18 : 40,
              v.pairs,
            )
            update(v)
          }}
        />
      </Section>
      <Metal p={p} update={update} />
      {band && (
        <Section
          title={ring ? 'Ring size' : 'Bangle size'}
          aside={ring ? millimeters(Math.PI * p.diameter) + ' around' : undefined}
        >
          {ring ? (
            <>
              <Field label="US size (approx.)">
                <Select
                  label="US ring size"
                  value={usSizes.includes(us) ? us : 'Custom'}
                  options={usSizes.includes(us) ? usSizes : ['Custom', ...usSizes]}
                  onChange={(v) => {
                    if (v !== 'Custom') update({ diameter: 11.63 + 0.8128 * Number(v) })
                  }}
                />
              </Field>
              {number('diameter', 'Inside diameter', { digits: 2 })}
              <Amount
                dimension="diameter"
                min={10 * Math.PI}
                max={32 * Math.PI}
                step={0.1}
                digits={2}
                label="Circumference"
                value={Math.PI * p.diameter}
                onChange={(n) =>
                  update({ diameter: Math.max(10, Math.min(32, n / Math.PI)) }, 'diameter')
                }
              />
            </>
          ) : (
            <>
              {number('innerX', 'Inside width')}
              {number('innerY', 'Inside height')}
              {s === 'Cuff' && number('gap', 'Cuff gap')}
            </>
          )}
        </Section>
      )}
      {band && (
        <Section title={ring ? 'Shank' : 'Band'}>
          <Choice
            label="Profile"
            value={p.shape}
            options={choices.shape}
            icon={shapes}
            onChange={(shape) => update({ shape })}
          />
          {number('width', 'Band width', { digits: 2 })}
          {number('thickness', 'Thickness', { digits: 2 })}
          {ring && select('bridge', 'Under the stone', choices.bridge)}
          {number('taper', 'Top width', { unit: '%' })}
          {(s === 'Split' || s === 'Split shank') && number('split', 'Shoulder split')}
        </Section>
      )}
      {(ear || pendant) && (
        <Section title={ear ? 'Findings' : 'Suspension'}>
          {pendant && (
            <>
              {number('bail', 'Bail opening')}
              {toggle('chain', 'Include chain')}
            </>
          )}
          {ear && (
            <>
              {number('separation', 'Pair spacing')}
              {s === 'Stud' && (
                <>
                  {number('post', 'Post length')}
                  {toggle('backs', 'Show clutches')}
                </>
              )}
              {s === 'Hoop' && number('hoop', 'Hoop diameter')}
            </>
          )}
          {!chain && number('wire', 'Wire diameter')}
          {(s === 'Chandelier' || s === 'Drop' || (ear && s !== 'Stud')) &&
            number('drop', 'Drop length')}
        </Section>
      )}
      {(chain || dropLinks) && (
        <Section title={tennis ? 'Hinged settings' : chain ? 'Chain' : 'Drop links'}>
          {chain && (
            <>
              {number('length', 'Length', { digits: 1 })}
              {number('aspect', 'Oval ratio', { unit: '%' })}
            </>
          )}
          {!tennis && (
            <>
              {choice('links', 'Link style', choices.links, true)}
              {number('link', 'Link length')}
            </>
          )}
          {chain && number('wire', tennis ? 'Joint gauge' : 'Wire diameter')}
          {tennis && (
            <p>
              The gap between settings limits the pin diameter. Check Details for the fitted size.
            </p>
          )}
          {chain && select('clasp', 'Clasp', choices.clasp)}
        </Section>
      )}
      {layout && (
        <Section title="Layout">
          {s !== 'Three stone' &&
            number('pairs', s === 'Chandelier' ? 'Drops per side' : 'Pairs', {
              unit: '',
              min: s === 'Chandelier' ? 1 : 0,
              max: maxPairs,
            })}
          {number('spacing', 'Spacing')}
          <p>Set spacing to 0 for automatic placement.</p>
          {s === 'Rivière' && number('graduate', 'End width', { unit: '%' })}
          {(s === 'Lariat' || s === 'Festoon' || s === 'Charms') && number('drop', 'Drop length')}
          {s === 'Festoon' && number('swags', 'Swag rows', { unit: '' })}
          {(s === 'Festoon' || s === 'Chandelier') &&
            number('depth', s === 'Festoon' ? 'Drape depth' : 'Fan height')}
        </Section>
      )}
    </>
  )
}

export function SettingFields({ p, update }: Fields) {
  const { number, select } = fields({ p, update })
  const prongs = p.mount === 'Prong' || p.mount === 'Halo'
  return (
    <>
      <Section title="Setting">
        <Choice
          label="Setting"
          value={p.mount}
          options={choices.mount}
          onChange={(mount) => update({ mount })}
        />
        <p>
          {p.mount === 'Halo'
            ? 'A claw basket with a second row of individually cut stones. Choose the halo cut under Stones.'
            : p.mount === 'Half bezel'
              ? 'Two opposing lips on open gallery rails. Rotate the lips around the girdle.'
              : p.mount === 'Bezel'
                ? 'A tapered wall with a turned rim following the full outline.'
                : 'Claws around the girdle rise from an open basket. Side stones use four claws.'}
        </p>
        {select('head', 'Setting metal', choices.head)}
      </Section>
      <Section title="Dimensions">
        {prongs && number('prongs', 'Prongs', { unit: '' })}
        {p.mount !== 'Bezel' &&
          number('angle', prongs ? 'Prong angle' : 'Bezel angle', { unit: '°' })}
        {number('gauge', prongs ? 'Claw gauge' : 'Wall gauge', { digits: 2 })}
        {number('clearance', 'Side clearance')}
        {(p.kind === 'Ring' || p.kind === 'Bangle' || p.style === 'Stud') &&
          number('rise', p.style === 'Stud' ? 'Post stand-off' : 'Culet lift')}
        <p>
          Gauge and clearance adapt to small stones. Inspect the supports in Metal view before
          exporting.
        </p>
      </Section>
      <Metal p={p} update={update} />
    </>
  )
}
