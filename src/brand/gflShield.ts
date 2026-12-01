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
  text: { x: 50, y: 80, size: 30 },
} as const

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
  ctx.font = `900 ${GFL.text.size}px "Arial Black", Impact, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3
  ctx.strokeStyle = GFL.red
  ctx.strokeText('GFL', GFL.text.x, GFL.text.y)
  ctx.fillStyle = GFL.navy
  ctx.fillText('GFL', GFL.text.x, GFL.text.y)
  ctx.restore()
}
