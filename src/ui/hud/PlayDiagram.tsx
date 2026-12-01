import { buildPlayDiagram, type PlayDiagramData } from '../../sim/diagram.ts'
import type { CoachState, Side } from '../../sim/types.ts'

const FIELD_W = 53.3
const BEHIND = 13
const AHEAD = 22
const S = 4

/** Playbook view: offense attacks up the page; x = sideline to sideline, y = depth. */
function toSvg(losX: number, p: { x: number; y: number }): [number, number] {
  return [p.y * S, (losX + AHEAD - p.x) * S]
}

const ZONE_COLORS = { deep: '#5ab0ff', hook: '#ffcf4a', flat: '#b47cff' } as const

export function PlayDiagramSvg({ data, side }: { data: PlayDiagramData; side: Side }) {
  const W = FIELD_W * S
  const H = (BEHIND + AHEAD) * S
  const pt = (p: { x: number; y: number }) => toSvg(data.losX, p)
  const byUid = new Map(data.players.map((p) => [p.uid, p]))
  const path = (pts: { x: number; y: number }[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${pt(p).join(',')}`).join(' ')
  const [, losY] = pt({ x: data.losX, y: 0 })
  const ownColor = side === 'offense' ? '#cfe2ff' : '#ffd0cc'
  return (
    <svg className="diagram" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Play diagram">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#fff" />
        </marker>
        <marker id="arrowRun" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#ffb347" />
        </marker>
        <marker id="arrowRush" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#ff6b6b" />
        </marker>
      </defs>
      {Array.from({ length: 8 }, (_, i) => (
        <line key={i} x1={0} x2={W} y1={losY - (i - 2) * 5 * S} y2={losY - (i - 2) * 5 * S} stroke="rgba(255,255,255,0.12)" strokeWidth={1} />
      ))}
      <line x1={0} x2={W} y1={losY} y2={losY} stroke="#7fd3ff" strokeWidth={1.6} strokeDasharray="5 3" />
      {data.marks.map((m, i) => {
        if (m.kind === 'zone') {
          const [cx, cy] = pt(m.center)
          return <ellipse key={i} cx={cx} cy={cy} rx={m.radius * S} ry={m.radius * S * 0.7} fill={ZONE_COLORS[m.zone]} fillOpacity={0.2} stroke={ZONE_COLORS[m.zone]} strokeOpacity={0.7} />
        }
        return null
      })}
      {data.marks.map((m, i) => {
        switch (m.kind) {
          case 'route':
            return <path key={i} d={path(m.points)} fill="none" stroke="#fff" strokeWidth={1.8} markerEnd="url(#arrow)" />
          case 'run':
            return <path key={i} d={path(m.points)} fill="none" stroke="#ffb347" strokeWidth={2.6} markerEnd="url(#arrowRun)" />
          case 'block': {
            const a = m.points[m.points.length - 1]!
            const [x, y] = pt(a)
            return (
              <g key={i}>
                <path d={path(m.points)} fill="none" stroke="#e8e8e8" strokeWidth={1.6} />
                <line x1={x - 4} x2={x + 4} y1={y} y2={y} stroke="#e8e8e8" strokeWidth={2} />
              </g>
            )
          }
          case 'rush':
            return <path key={i} d={path(m.points)} fill="none" stroke="#ff6b6b" strokeWidth={m.blitz ? 2.4 : 1.6} strokeDasharray={m.blitz ? undefined : '4 3'} markerEnd="url(#arrowRush)" />
          case 'man': {
            const d = byUid.get(m.uid)
            if (!d) return null
            const [x1, y1] = pt(d.at)
            const [x2, y2] = pt(m.at)
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={m.press ? '#ff9f43' : '#ffd36a'} strokeWidth={1.4} strokeDasharray="3 3" />
          }
          default:
            return null
        }
      })}
      {data.players.map((p) => {
        const [x, y] = pt(p.at)
        const mine = p.side === side
        const fill = p.side === 'offense' ? '#2a66e0' : '#e0483c'
        return (
          <g key={p.uid} opacity={p.walkOn ? 0.55 : 1}>
            {p.side === 'offense' ? (
              <circle cx={x} cy={y} r={5.5} fill={fill} stroke={mine ? ownColor : '#fff'} strokeWidth={1.4} strokeDasharray={p.walkOn ? '2 2' : undefined} />
            ) : (
              <text x={x} y={y + 4.5} textAnchor="middle" fontSize={14} fontWeight={900} fill={fill} stroke="#fff" strokeWidth={0.6}>
                ✕
              </text>
            )}
            <text x={x} y={y - 8} textAnchor="middle" fontSize={7} fill="#fff" fontWeight={700}>
              {p.position}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

export function AdaptiveDiagram({ coach, side, callId }: { coach: CoachState; side: Side; callId: string }) {
  return <PlayDiagramSvg data={buildPlayDiagram(coach, side, callId)} side={side} />
}
