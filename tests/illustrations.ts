// Original examples for the artwork readers. There is no dependence on an
// installed application or a particular archive.
export function octahedron({ extended = false, empty = false } = {}) {
  const points = [
    [0, 0, 0],
    [90, 0, 0],
    [-90, 0, 0],
    [0, 70, 0],
    [0, -70, 0],
    [0, 0, 80],
    [0, 0, -80],
  ]
  const high = extended ? 256 : 1
  if (extended) {
    while (points.length < high) points.push([0, 0, 0])
    points.push(points[1])
  }
  const masks = [0, 1, 2, 3, 4, 5, 6, 7]
  const loops = masks.flatMap((m) => {
    const x = m & 1 ? 2 : high,
      y = m & 2 ? 4 : 3,
      z = m & 4 ? 6 : 5
    return [x, y, z, x].flatMap((i) => (i < 255 ? [i] : [255, i & 255, i >> 8]))
  })
  if (empty) {
    masks.push(0)
    loops.push(0, 0)
  }
  return Uint8Array.from([
    masks.length,
    0,
    points.length & 255,
    points.length >> 8,
    ...points.flat(),
    ...masks,
    ...loops,
    255,
  ])
}

export function lineArt(placed: boolean, styled = false) {
  const rec = (op: number, ...words: number[]) => [words.length + 3, 0, op, ...words]
  const body = [
    ...rec(0x020b, 0, 0),
    ...rec(0x020c, -120, 100),
    ...(styled
      ? [
          ...rec(0x02fc, 0, 0x9145, 0x00cc, 0),
          ...rec(0x012d, 0),
          ...rec(0x02fa, 5, 0, 0, 0, 0),
          ...rec(0x012d, 1),
        ]
      : []),
    ...rec(0x0324, 3, 50, -3, 94, -62, 6, -62),
    ...(styled
      ? [
          ...rec(0x02fa, 0, 2, 0, 0x2114, 0x0035),
          ...rec(0x012d, 2),
          ...rec(0x01f0, 1),
          ...rec(0x02fc, 0, 0x83dc, 0x0028, 0),
          ...rec(0x012d, 1),
          ...rec(0x01f0, 0),
          ...rec(0x0106, 2),
        ]
      : []),
    ...rec(0x0325, 3, 6, -62, 50, -104, 94, -62),
    ...rec(0x0538, 2, 3, 3, 10, -60, 50, -8, 40, -60, 90, -60, 50, -8, 60, -60),
    ...rec(
      0x02fb,
      -9,
      0,
      0,
      0,
      styled ? 700 : 400,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
    ),
    ...rec(0x012d, 0),
    ...rec(0x012e, styled ? 30 : 24),
    ...rec(0x0521, 3, 0x423c, 0x3e, -117, 42),
    ...rec(0),
  ]
  const prefix = placed ? [0xcdd7, 0x9ac6, 0, 0, 0, 100, 120, 1440, 0, 0] : []
  if (placed) prefix.push(prefix.reduce((x, y) => x ^ y))
  const header = [1, 9, 0x300, 9 + body.length, 0, styled ? 3 : 1, 28, 0, 0]
  return Uint8Array.from([...prefix, ...header, ...body].flatMap((n) => [n & 255, n >> 8]))
}
