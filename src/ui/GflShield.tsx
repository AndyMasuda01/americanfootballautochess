import { GFL, STAR_PATHS } from '../brand/gflShield.ts'

/** League crest as inline SVG (menu, HUD). */
export function GflShield({ size = 96, className }: { size?: number; className?: string }) {
  const b = GFL.ball
  return (
    <svg className={className} width={(size * 100) / 120} height={size} viewBox="0 0 100 120" role="img" aria-label="GFL" data-testid="gfl-shield">
      <path d={GFL.outer} fill={GFL.white} stroke={GFL.navy} strokeWidth={2.2} />
      <path d={GFL.inner} fill={GFL.white} stroke={GFL.red} strokeWidth={2.4} />
      <path d={GFL.crown} fill={GFL.navy} />
      {STAR_PATHS.map((d, i) => (
        <path key={i} d={d} fill={GFL.white} />
      ))}
      <ellipse cx={b.cx} cy={b.cy} rx={b.rx} ry={b.ry} fill={GFL.white} />
      <path d={`M${b.cx - 4.5} ${b.cy}H${b.cx + 4.5}${[-2, -1, 0, 1, 2].map((i) => `M${b.cx + i * 1.8} ${b.cy - 1.6}V${b.cy + 1.6}`).join('')}`} stroke={GFL.navy} strokeWidth={1.2} />
      <text
        x={GFL.text.x}
        y={GFL.text.y}
        fontSize={GFL.text.size}
        fontWeight={900}
        fontFamily='"Arial Black", Impact, sans-serif'
        textAnchor="middle"
        dominantBaseline="central"
        fill={GFL.navy}
        stroke={GFL.red}
        strokeWidth={3}
        paintOrder="stroke"
        strokeLinejoin="round"
      >
        GFL
      </text>
    </svg>
  )
}
