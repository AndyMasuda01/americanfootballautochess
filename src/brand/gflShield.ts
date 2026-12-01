/**
 * The GFL shield (Gridiron Football League): a pro-league style crest with a starred navy crown, a football, and
 * "GFL" lettering on a white field. Geometry is in a 100×120 box so the SVG component, the favicon and the canvas
 * painters all draw the same mark.
 */
export const GFL = {
  navy: '#0f2a6b',
  red: '#c8102e',
  white: '#ffffff',
  /** Outer silhouette: curved crown dipping to a center notch, straight flanks, rounded point. */
  outer: 'M4 8 Q27 1 50 12 Q73 1 96 8 L96 62 Q96 98 50 118 Q4 98 4 62 Z',
  inner: 'M10 14 Q29 8 50 18 Q71 8 90 14 L90 61 Q90 92 50 110 Q10 92 10 61 Z',
  /** Navy crown band behind the stars and football. */
  crown: 'M10 14 Q29 8 50 18 Q71 8 90 14 L90 46 L10 46 Z',
  stars: [
    [19, 23],
    [30, 21],
    [19, 36],
    [30, 34],
    [70, 21],
    [81, 23],
    [70, 34],
    [81, 36],
  ] as [number, number][],
  ball: { cx: 50, cy: 31, rx: 10.5, ry: 6.2 },
} as const

/**
 * "GFL" as chamfered block letters (no font dependency, so every renderer centers it the same): 61 wide, centered on
 * x = 50, from y = 51 to 77, just under the crown band where the shield is widest.
 */
function letters(): string {
  const y = 51
  const h = 26
  const t = 7
  const c = 4
  const g = 19.5
  const f = g + 25
  const l = f + 20
  const poly = (pts: [number, number][]) => `M${pts.map(([x, yy]) => `${x} ${yy}`).join('L')}Z`
  return [
    poly([
      [g + c, y], [g + 22, y], [g + 22, y + 6], [g + t, y + 6], [g + t, y + h - 6], [g + 22 - t, y + h - 6], [g + 22 - t, y + 18],
      [g + 11, y + 18], [g + 11, y + 12], [g + 22, y + 12], [g + 22, y + h - c], [g + 22 - c, y + h], [g + c, y + h], [g, y + h - c], [g, y + c],
    ]),
    poly([[f + c, y], [f + 17, y], [f + 17, y + 6], [f + t, y + 6], [f + t, y + 10.5], [f + 14, y + 10.5], [f + 14, y + 16.5], [f + t, y + 16.5], [f + t, y + h], [f, y + h], [f, y + c]]),
    poly([[l, y], [l + t, y], [l + t, y + h - 6], [l + 16, y + h - 6], [l + 16, y + h], [l, y + h]]),
  ].join('')
}

export const LETTERS_PATH = letters()

function starPath(cx: number, cy: number, r: number): string {
  let d = ''
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const rr = i % 2 === 0 ? r : r * 0.42
    d += `${i === 0 ? 'M' : 'L'}${(cx + Math.cos(a) * rr).toFixed(2)} ${(cy + Math.sin(a) * rr).toFixed(2)}`
  }
  return `${d}Z`
}

export const STAR_PATHS = GFL.stars.map(([x, y]) => starPath(x, y, 4.2))

/** Paint the shield on a 2D canvas, centered at the current origin, `height` pixels tall. */
export function drawGflShield(ctx: CanvasRenderingContext2D, height: number): void {
  const s = height / 120
  ctx.save()
  ctx.scale(s, s)
  ctx.translate(-50, -60)
  ctx.fillStyle = GFL.white
  ctx.fill(new Path2D(GFL.outer))
  ctx.lineWidth = 2.2
  ctx.strokeStyle = GFL.navy
  ctx.stroke(new Path2D(GFL.outer))
  ctx.fillStyle = GFL.white
  ctx.fill(new Path2D(GFL.inner))
  ctx.lineWidth = 2.4
  ctx.strokeStyle = GFL.red
  ctx.stroke(new Path2D(GFL.inner))
  ctx.fillStyle = GFL.navy
  ctx.fill(new Path2D(GFL.crown))
  ctx.fillStyle = GFL.white
  for (const p of STAR_PATHS) ctx.fill(new Path2D(p))
  const b = GFL.ball
  ctx.beginPath()
  ctx.ellipse(b.cx, b.cy, b.rx, b.ry, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = GFL.navy
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(b.cx - 4.5, b.cy)
  ctx.lineTo(b.cx + 4.5, b.cy)
  for (let i = -2; i <= 2; i++) {
    ctx.moveTo(b.cx + i * 1.8, b.cy - 1.6)
    ctx.lineTo(b.cx + i * 1.8, b.cy + 1.6)
  }
  ctx.stroke()
  const text = new Path2D(LETTERS_PATH)
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3
  ctx.strokeStyle = GFL.red
  ctx.stroke(text)
  ctx.fillStyle = GFL.navy
  ctx.fill(text)
  ctx.restore()
}
