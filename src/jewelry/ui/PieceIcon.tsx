import type { Kind } from '../model'

const art = {
  Ring: (
    <>
      <path d="M12.2 8.5a10.5 10.5 0 1 0 7.6 0M10 13a8 8 0 1 0 12 0M8.2 6 12 2.5h8L23.8 6 16 13Z M8.2 6h15.6M13 6l3-3.5L19 6 16 13Z" />
    </>
  ),
  Pendant: (
    <>
      <path d="m6 2 10 7L26 2M13.5 7v4h5V7M16 11Q4 20 10 26a8 8 0 0 0 12 0q6-6-6-15Z M16 15.5q-8 7-2.6 10a5.4 5.4 0 0 0 5.2 0q5.4-3-2.6-10Z" />
    </>
  ),
  Earrings: (
    <>
      {[9, 23].map((x) => (
        <g key={x} transform={'translate(' + x + ' 0)'}>
          <path d="M0 12V7a3.5 3.5 0 1 1 7 0 M0 12l5 9-5 7-5-7Z M-5 21h10L0 12v16" />
        </g>
      ))}
    </>
  ),
  Bracelet: (
    <>
      <g transform="rotate(-23 16 16)">
        <path
          d="M4 18c-4-8 11-14 20-9 7 3 6 10 0 13-3 2-5 2-7 2"
          strokeDasharray="2 3"
          strokeWidth="3.5"
        />
        <circle cx="10" cy="22" r="4.6" />
        <path d="m7 22 3-3 3 3-3 3z" />
      </g>
    </>
  ),
  Anklet: (
    <>
      <ellipse cx="16" cy="12" rx="13" ry="7" strokeDasharray="2 3" strokeWidth="2.6" />
      <path d="M16 19v3l3 3-3 4-3-4 3-3M6 17v5m20-5v5" />
      <circle cx="6" cy="23" r="1.4" />
      <circle cx="26" cy="23" r="1.4" />
    </>
  ),
  Bangle: (
    <g transform="rotate(-24 16 16)">
      <ellipse cx="16" cy="15" rx="13" ry="7.5" />
      <path d="M3 15v3c0 10 26 10 26 0v-3M4 18c4-9 20-9 24 0" />
      <path fill="currentColor" stroke="none" d="m16 19 3 4-3 4-3-4Z" />
    </g>
  ),
  Necklace: (
    <>
      <path d="M5 3Q5 19 16 23 27 19 27 3 M2 3q1 16 9 20M30 3q-1 16-9 20M16 21l-4 4 4 5 4-5ZM12 25h8" />
      <circle cx="9" cy="19" r="1.5" />
      <circle cx="23" cy="19" r="1.5" />
    </>
  ),
}
export function PieceIcon({ kind }: { kind: Kind }) {
  return (
    <svg
      className="piece-icon"
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {art[kind]}
    </svg>
  )
}
