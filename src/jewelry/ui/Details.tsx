import type { Inspection } from './useInspection'
import { TriangleAlert } from 'lucide-react'
import { clean } from '../../core/math'
import { dimensions, type Assembly } from '../scene'
import { Section, Amount, type Fields } from './Fields'

export function Details({
  scene,
  p,
  update,
  inspection,
  toggleMetal,
  checking,
  collection,
  rename,
}: {
  collection?: string
  rename: (value: string) => void
  scene?: Assembly
  inspection?: Inspection
  toggleMetal: () => void
  checking: boolean
} & Fields) {
  return (
    <>
      <Section title="Piece">
        <label className="j-input">
          Name
          <input
            aria-label="Piece name"
            value={p.name}
            maxLength={80}
            onChange={(e) => update({ name: e.target.value }, 'name')}
          />
        </label>
        <label className="j-input">
          Collection name
          <input
            aria-label="Collection name"
            placeholder="Use the project title"
            value={collection ?? ''}
            maxLength={100}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
        <label className="j-input">
          Notes
          <textarea
            aria-label="Piece notes"
            value={p.notes}
            maxLength={4000}
            onChange={(e) => update({ notes: e.target.value }, 'notes')}
          />
        </label>
      </Section>
      {scene && (
        <>
          <Section title="Dimensions">
            <dl>
              <dt>Overall XYZ</dt>
              <dd>{dimensions(scene.box.size)}</dd>
              {scene.details.map(([title, v]) => (
                <div key={title}>
                  <dt>{title}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </Section>
          <Section title="Metal and stone seats">
            <button className="btn" onClick={toggleMetal}>
              {checking ? 'Show assembled piece' : 'Inspect fitted metal'}
            </button>
            {checking && !inspection && (
              <p role="status">Joining the metal and cutting the seats…</p>
            )}
            {inspection?.error && <p className="j-warning">{inspection.error}</p>}
            {inspection?.report && (
              <>
                <dl>
                  <dt>Rigid groups</dt>
                  <dd>{inspection.report.bodies.length}</dd>
                  <dt>Solid shells</dt>
                  <dd>{inspection.report.shells}</dd>
                  <dt>Metal volume</dt>
                  <dd>{clean(inspection.report.volume, 2)} mm³</dd>
                  <dt>Seat removal</dt>
                  <dd>{clean(inspection.report.seatVolume, 3)} mm³</dd>
                  <dt>Net metal</dt>
                  <dd>~{clean(inspection.report.grams, 3)} g</dd>
                </dl>
                {inspection.report.bodies.length > 1 && (
                  <p>
                    {!inspection.report.joints.complete
                      ? 'Partial check. '
                      : !inspection.report.joints.count
                        ? 'No overlap found between separate metal parts in this pose. '
                        : ''}
                    This checks the displayed position only. Test how each joint moves before use.
                  </p>
                )}
                {inspection.report.messages.map((t) => (
                  <p key={t} className="j-warning">
                    {t}
                  </p>
                ))}
                {!!inspection.report.joints.contacts.length && (
                  <details>
                    <summary>Overlapping parts</summary>
                    {inspection.report.joints.contacts.map(({ a, b, volume }, i) => (
                      <p key={i}>
                        {i + 1}. {a} and {b} · {volume < 0.0001 ? '<0.0001' : clean(volume, 4)} mm³
                      </p>
                    ))}
                    {inspection.report.joints.count > 32 && <p>Showing the first 32 overlaps.</p>}
                  </details>
                )}
                <p>
                  Net weight uses the joined model with zero extra seat allowance. Mixed-metal
                  joints count toward the setting. Moving parts remain separate.
                </p>
              </>
            )}
          </Section>
          <Section title="Estimated weight">
            <Amount
              label="Metal density"
              dimension="density"
              value={p.density}
              unit="g/cm³"
              digits={2}
              onChange={(density) => update({ density }, 'density')}
            />
            <dl>
              <dt>Metal</dt>
              <dd>~{clean(scene.metal, 2)} g</dd>
              <dt>Stones</dt>
              <dd>{clean(scene.carats, 3)} ct</dd>
              <dt>Combined</dt>
              <dd>~{clean(scene.metal + scene.carats / 5, 2)} g</dd>
            </dl>
            <p>
              Metal is the sum of untrimmed parts. Shared volumes count twice. Adjust the alloy
              density to match your stock.
            </p>
          </Section>
          <Section title="Stone list" aside={scene.quantity + ' total'}>
            {scene.gems.map((g, i) => (
              <div className="j-inventory" key={i}>
                <div>
                  {g.count} × {g.material}
                  <span>{clean(g.ct * g.count, 3)} ct</span>
                </div>
                <p>
                  {g.name} · {g.mount}
                </p>
                <p>{dimensions(g.size)}</p>
              </div>
            ))}
          </Section>
          <Section title="Review">
            {scene.checks.map((v) => (
              <p key={v} className="j-warning">
                <TriangleAlert />
                {v}
              </p>
            ))}
            {!scene.checks.length && <p>No stone spacing issues flagged.</p>}
            <p>
              This is a concept model. A jeweler should check clearances, seating, strength, joints
              and closures before fabrication.
            </p>
          </Section>
        </>
      )}
    </>
  )
}
