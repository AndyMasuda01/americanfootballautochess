import * as THREE from 'three'
import type { BoneName } from './rig.ts'

/**
 * Football clips authored in code. Axes (model faces +X): rotating a limb +Z swings it forward, -Z on the spine leans
 * forward, -Z on a shin bends the knee, X rotations spread limbs sideways (+Z side is the left).
 */
export const CLIP_NAMES = [
  'idle',
  'stance',
  'set',
  'jog',
  'run',
  'sprint',
  'backpedal',
  'dropback',
  'block',
  'rush',
  'throw',
  'catch',
  'juke',
  'spin',
  'spin_cw',
  'tackle',
  'dive',
  'fall',
  'celebrate',
  'kick',
  'spike',
  'dejected',
] as const
export type ClipName = (typeof CLIP_NAMES)[number]

export const LOOPING: Record<ClipName, boolean> = {
  idle: true,
  stance: true,
  set: true,
  jog: true,
  run: true,
  sprint: true,
  backpedal: true,
  dropback: true,
  block: true,
  rush: true,
  throw: false,
  catch: false,
  juke: false,
  spin: false,
  spin_cw: false,
  tackle: false,
  dive: false,
  fall: false,
  celebrate: true,
  kick: false,
  spike: false,
  dejected: true,
}

type Euler3 = [number, number, number]
type Pose = Partial<Record<BoneName, Euler3>> & { hipsY?: number }

const q = new THREE.Quaternion()
const e = new THREE.Euler()

function clip(name: ClipName, times: number[], poses: Pose[], baseHipsY: number): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = []
  const bones = new Set<BoneName>()
  for (const p of poses) for (const k of Object.keys(p)) if (k !== 'hipsY') bones.add(k as BoneName)
  for (const b of bones) {
    const values: number[] = []
    for (const p of poses) {
      const r = p[b] ?? [0, 0, 0]
      e.set(r[0], r[1], r[2])
      q.setFromEuler(e)
      values.push(q.x, q.y, q.z, q.w)
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times, values))
  }
  if (poses.some((p) => p.hipsY !== undefined)) {
    const values: number[] = []
    for (const p of poses) values.push(0, baseHipsY + (p.hipsY ?? 0), 0)
    tracks.push(new THREE.VectorKeyframeTrack('hips.position', times, values))
  }
  return new THREE.AnimationClip(name, times.at(-1)!, tracks)
}

/** Running cycle generator: amplitude and lean scale with speed. */
function gait(name: ClipName, period: number, legAmp: number, armAmp: number, lean: number, bob: number, base: number): THREE.AnimationClip {
  const times = [0, period * 0.25, period * 0.5, period * 0.75, period]
  const stride = (s: number): Pose => ({
    legL: [0, 0, legAmp * s],
    legR: [0, 0, -legAmp * s],
    shinL: [0, 0, s > 0 ? -0.35 : -legAmp * 1.6],
    shinR: [0, 0, s < 0 ? -0.35 : -legAmp * 1.6],
    armL: [-0.12, 0, -armAmp * s],
    armR: [0.12, 0, armAmp * s],
    forearmL: [0, 0, 1.2],
    forearmR: [0, 0, 1.2],
    spine: [0, 0, -lean],
    head: [0, 0, lean * 0.6],
  })
  const poses = [
    { ...stride(1), hipsY: 0 },
    { ...stride(0), hipsY: bob },
    { ...stride(-1), hipsY: 0 },
    { ...stride(0), hipsY: bob },
    { ...stride(1), hipsY: 0 },
  ]
  return clip(name, times, poses, base)
}

const cache = new Map<number, Map<ClipName, THREE.AnimationClip>>()

/** Build (or reuse) all clips for a hips height. Clips bind by bone name so they are shared across athletes. */
export function getClips(baseHipsY: number): Map<ClipName, THREE.AnimationClip> {
  const key = Math.round(baseHipsY * 100)
  const hit = cache.get(key)
  if (hit) return hit
  const B = baseHipsY
  const m = new Map<ClipName, THREE.AnimationClip>()
  m.set(
    'idle',
    clip(
      'idle',
      [0, 1, 2],
      [
        { hipsY: 0, armL: [-0.12, 0, 0.05], armR: [0.12, 0, 0.05], spine: [0, 0, -0.02], head: [0, 0, 0] },
        { hipsY: -0.03, armL: [-0.16, 0, 0.12], armR: [0.16, 0, 0.12], spine: [0, 0, -0.06], head: [0, 0.08, 0.04] },
        { hipsY: 0, armL: [-0.12, 0, 0.05], armR: [0.12, 0, 0.05], spine: [0, 0, -0.02], head: [0, 0, 0] },
      ],
      B,
    ),
  )
  const stance: Pose = {
    hipsY: -0.42,
    spine: [0, 0, -1.0],
    head: [0, 0, 0.85],
    legL: [0, 0, 1.1],
    shinL: [0, 0, -1.6],
    legR: [0.05, 0, 0.5],
    shinR: [0, 0, -1.2],
    armR: [0.1, 0, 1.35],
    forearmR: [0, 0, 0.1],
    armL: [-0.25, 0, 0.5],
    forearmL: [0, 0, 0.9],
  }
  m.set('stance', clip('stance', [0, 0.8, 1.6], [stance, { ...stance, hipsY: -0.45 }, stance], B))
  const set: Pose = { hipsY: -0.18, spine: [0, 0, -0.35], head: [0, 0, 0.25], legL: [0, 0, 0.55], shinL: [0, 0, -0.9], legR: [0, 0, 0.35], shinR: [0, 0, -0.7], armL: [-0.2, 0, 0.6], armR: [0.2, 0, 0.6], forearmL: [0, 0, 0.8], forearmR: [0, 0, 0.8] }
  m.set('set', clip('set', [0, 0.6, 1.2], [set, { ...set, hipsY: -0.2 }, set], B))
  m.set('jog', gait('jog', 0.62, 0.55, 0.5, 0.12, 0.08, B))
  m.set('run', gait('run', 0.48, 0.85, 0.85, 0.25, 0.14, B))
  m.set('sprint', gait('sprint', 0.38, 1.1, 1.1, 0.42, 0.18, B))
  m.set('backpedal', clip('backpedal', [0, 0.18, 0.36], [
    { hipsY: -0.15, spine: [0, 0, 0.05], legL: [0, 0, -0.4], legR: [0, 0, 0.3], shinL: [0, 0, -0.6], shinR: [0, 0, -0.8], armL: [-0.3, 0, 0.4], armR: [0.3, 0, -0.3], forearmL: [0, 0, 1], forearmR: [0, 0, 1] },
    { hipsY: -0.1, spine: [0, 0, 0.05], legL: [0, 0, 0.3], legR: [0, 0, -0.4], shinL: [0, 0, -0.8], shinR: [0, 0, -0.6], armL: [-0.3, 0, -0.3], armR: [0.3, 0, 0.4], forearmL: [0, 0, 1], forearmR: [0, 0, 1] },
    { hipsY: -0.15, spine: [0, 0, 0.05], legL: [0, 0, -0.4], legR: [0, 0, 0.3], shinL: [0, 0, -0.6], shinR: [0, 0, -0.8], armL: [-0.3, 0, 0.4], armR: [0.3, 0, -0.3], forearmL: [0, 0, 1], forearmR: [0, 0, 1] },
  ], B))
  // Quarterback drop: eyes downfield, ball held high in both hands, quick backward steps.
  const hold: Pose = { armR: [-0.45, 0, 1.05], forearmR: [0, 0, 1.25], armL: [0.45, 0, 1.05], forearmL: [0, 0, 1.25], head: [0, 0, 0.05] }
  m.set('dropback', clip('dropback', [0, 0.17, 0.34], [
    { ...hold, hipsY: -0.12, spine: [0, 0.06, -0.08], legL: [0, 0, -0.5], shinL: [0, 0, -0.25], legR: [0, 0, 0.3], shinR: [0, 0, -0.6] },
    { ...hold, hipsY: -0.07, spine: [0, -0.06, -0.08], legL: [0, 0, 0.3], shinL: [0, 0, -0.6], legR: [0, 0, -0.5], shinR: [0, 0, -0.25] },
    { ...hold, hipsY: -0.12, spine: [0, 0.06, -0.08], legL: [0, 0, -0.5], shinL: [0, 0, -0.25], legR: [0, 0, 0.3], shinR: [0, 0, -0.6] },
  ], B))
  const blockA: Pose = { hipsY: -0.3, spine: [0, 0, -0.55], head: [0, 0, 0.4], armL: [-0.1, 0, 1.45], armR: [0.1, 0, 1.2], forearmL: [0, 0, 0.35], forearmR: [0, 0, 0.7], legL: [0, 0, 0.7], shinL: [0, 0, -1.0], legR: [0, 0, -0.2], shinR: [0, 0, -0.6] }
  const blockB: Pose = { ...blockA, hipsY: -0.26, armL: [-0.1, 0, 1.2], armR: [0.1, 0, 1.45], forearmL: [0, 0, 0.7], forearmR: [0, 0, 0.35], legL: [0, 0, -0.2], shinL: [0, 0, -0.6], legR: [0, 0, 0.7], shinR: [0, 0, -1.0] }
  m.set('block', clip('block', [0, 0.3, 0.6], [blockA, blockB, blockA], B))
  const rushA: Pose = { ...blockA, spine: [0.15, 0, -0.7], armL: [-0.2, 0, 2.8], forearmL: [0, 0, 0.4] }
  const rushB: Pose = { ...blockB, spine: [-0.15, 0, -0.7], armR: [0.2, 0, 2.8], forearmR: [0, 0, 0.4] }
  m.set('rush', clip('rush', [0, 0.35, 0.7], [rushA, rushB, rushA], B))
  m.set('throw', clip('throw', [0, 0.22, 0.34, 0.7], [
    { hipsY: -0.05, spine: [0, 0.3, 0.1], armR: [0.6, 0, -1.6], forearmR: [0, 0, 1.8], armL: [-0.3, 0, 1.0], forearmL: [0, 0, 0.8], legL: [0, 0, 0.4], legR: [0, 0, -0.3] },
    { hipsY: -0.08, spine: [0, 0.5, 0.2], armR: [0.9, 0, -2.4], forearmR: [0, 0, 1.9], armL: [-0.3, 0, 1.2], forearmL: [0, 0, 0.8], legL: [0, 0, 0.5], legR: [0, 0, -0.35] },
    { hipsY: -0.1, spine: [0, -0.35, -0.35], armR: [0.3, 0, 2.3], forearmR: [0, 0, 0.3], armL: [-0.4, 0, -0.4], forearmL: [0, 0, 0.9], legL: [0, 0, 0.6], legR: [0, 0, -0.5] },
    { hipsY: -0.05, spine: [0, -0.2, -0.2], armR: [0.2, 0, 0.9], forearmR: [0, 0, 0.6], armL: [-0.2, 0, 0.1], forearmL: [0, 0, 0.6], legL: [0, 0, 0.2], legR: [0, 0, -0.1] },
  ], B))
  m.set('catch', clip('catch', [0, 0.15, 0.32, 0.5], [
    { hipsY: 0, armL: [-0.2, 0, 1.4], armR: [0.2, 0, 1.4], forearmL: [0, 0, 0.6], forearmR: [0, 0, 0.6], spine: [0, 0, -0.1] },
    { hipsY: 0.25, armL: [-0.15, 0, 2.7], armR: [0.15, 0, 2.7], forearmL: [0, 0, 0.2], forearmR: [0, 0, 0.2], spine: [0, 0, 0.15], head: [0, 0, -0.3], legL: [0, 0, 0.5], shinL: [0, 0, -0.9] },
    { hipsY: 0.05, armL: [-0.1, 0, 1.0], armR: [0.1, 0, 1.0], forearmL: [0, 0, 1.6], forearmR: [0, 0, 1.6], spine: [0, 0, -0.2] },
    { hipsY: 0, armL: [-0.1, 0, 0.6], armR: [0.1, 0, 0.6], forearmL: [0, 0, 1.6], forearmR: [0, 0, 1.6], spine: [0, 0, -0.25] },
  ], B))
  m.set('juke', clip('juke', [0, 0.15, 0.45], [
    { hipsY: -0.1, spine: [0.5, 0, -0.3], legL: [-0.6, 0, 0.3], legR: [0.3, 0, -0.2], shinL: [0, 0, -0.5], armL: [-1.0, 0, 0.2], armR: [0.3, 0, 0.8], forearmR: [0, 0, 1] },
    { hipsY: -0.25, spine: [-0.55, 0, -0.35], legL: [-0.2, 0, 0.1], legR: [0.7, 0, 0.4], shinR: [0, 0, -0.7], armL: [-0.3, 0, 0.6], armR: [1.1, 0, 0.3], forearmL: [0, 0, 1] },
    { hipsY: 0, spine: [0, 0, -0.3], legL: [0, 0, 0.6], legR: [0, 0, -0.6], armL: [-0.1, 0, -0.6], armR: [0.1, 0, 0.6], forearmL: [0, 0, 1.2], forearmR: [0, 0, 1.2] },
  ], B))
  // Full 360° hips yaw in steps under π so quaternion slerp keeps spinning the same way.
  // +Y reads clockwise from the sideline camera, so `spin` is the left dodge and `spin_cw` the right dodge.
  const spinTimes = [0, 0.12, 0.28, 0.44, 0.6]
  const spinCcw: Pose[] = [
    { hipsY: -0.12, hips: [0, 0, 0], spine: [0, 0, -0.35], head: [0, 0, 0.15], legL: [0, 0, 0.55], shinL: [0, 0, -0.7], legR: [0, 0, -0.35], shinR: [0, 0, -0.5], armL: [-0.5, 0, 0.9], armR: [0.35, 0, 1.1], forearmL: [0, 0, 1.1], forearmR: [0, 0, 0.9] },
    { hipsY: -0.2, hips: [0, 1.4, 0], spine: [0, 0.15, -0.4], head: [0, -0.1, 0.2], legL: [0.15, 0, 0.25], shinL: [0, 0, -0.55], legR: [-0.1, 0, 0.65], shinR: [0, 0, -0.85], armL: [-0.7, 0, 1.2], armR: [0.55, 0, 0.6], forearmL: [0, 0, 1.0], forearmR: [0, 0, 1.1] },
    { hipsY: -0.22, hips: [0, 2.9, 0], spine: [0, 0, -0.45], head: [0, 0.1, 0.25], legL: [-0.1, 0, 0.7], shinL: [0, 0, -0.9], legR: [0.15, 0, 0.2], shinR: [0, 0, -0.5], armL: [-0.4, 0, 0.7], armR: [0.75, 0, 1.15], forearmL: [0, 0, 1.15], forearmR: [0, 0, 0.85] },
    { hipsY: -0.16, hips: [0, 4.5, 0], spine: [0, -0.12, -0.35], head: [0, 0.05, 0.15], legL: [0.1, 0, 0.2], shinL: [0, 0, -0.45], legR: [-0.05, 0, 0.55], shinR: [0, 0, -0.7], armL: [-0.55, 0, 1.0], armR: [0.4, 0, 0.85], forearmL: [0, 0, 1.05], forearmR: [0, 0, 1.0] },
    { hipsY: 0, hips: [0, Math.PI * 2, 0], spine: [0, 0, -0.3], legL: [0, 0, 0.55], legR: [0, 0, -0.55], armL: [-0.1, 0, -0.5], armR: [0.1, 0, 0.55], forearmL: [0, 0, 1.2], forearmR: [0, 0, 1.2] },
  ]
  const flipYaw = (e: Euler3 | undefined): Euler3 | undefined => (e ? [e[0], -e[1], e[2]] : undefined)
  const spinCw: Pose[] = spinCcw.map((p) => ({
    ...p,
    hips: flipYaw(p.hips),
    spine: flipYaw(p.spine),
    head: flipYaw(p.head),
    legL: p.legR,
    legR: p.legL,
    shinL: p.shinR,
    shinR: p.shinL,
    armL: p.armR ? ([-p.armR[0], p.armR[1], p.armR[2]] as Euler3) : undefined,
    armR: p.armL ? ([-p.armL[0], p.armL[1], p.armL[2]] as Euler3) : undefined,
    forearmL: p.forearmR,
    forearmR: p.forearmL,
  }))
  m.set('spin', clip('spin', spinTimes, spinCcw, B))
  m.set('spin_cw', clip('spin_cw', spinTimes, spinCw, B))
  m.set('tackle', clip('tackle', [0, 0.18, 0.4, 0.6], [
    { hipsY: -0.2, spine: [0, 0, -0.6], armL: [-0.2, 0, 1.6], armR: [0.2, 0, 1.6], legL: [0, 0, 0.7], legR: [0, 0, -0.5], shinL: [0, 0, -0.8] },
    { hipsY: -0.35, spine: [0, 0, -1.35], head: [0, 0, 1.0], armL: [-0.5, 0, 2.6], armR: [0.5, 0, 2.6], forearmL: [0.6, 0, 0.3], forearmR: [-0.6, 0, 0.3], legL: [0, 0, -0.4], legR: [0, 0, -0.9] },
    { hipsY: -1.0, spine: [0, 0, -1.55], head: [0, 0, 1.2], armL: [-0.6, 0, 2.9], armR: [0.6, 0, 2.9], forearmL: [0.9, 0, 0.6], forearmR: [-0.9, 0, 0.6], legL: [0, 0, -1.0], legR: [0, 0, -1.2] },
    { hipsY: -1.15, spine: [0, 0, -1.55], head: [0, 0, 1.2], armL: [-0.6, 0, 2.9], armR: [0.6, 0, 2.9], forearmL: [0.9, 0, 0.6], forearmR: [-0.9, 0, 0.6], legL: [0, 0, -1.1], legR: [0, 0, -1.3] },
  ], B))
  // Gather, launch, fly flat with arms out at the carrier's legs (0.32 s = contact), then belly-flop and stay down.
  m.set('dive', clip('dive', [0, 0.14, 0.32, 0.55, 0.9], [
    { hipsY: -0.2, spine: [0, 0, -0.7], head: [0, 0, 0.5], armL: [-0.2, 0, 1.2], armR: [0.2, 0, 1.2], legL: [0, 0, 0.6], shinL: [0, 0, -1.0], legR: [0, 0, -0.3], shinR: [0, 0, -0.5] },
    { hipsY: -0.15, spine: [0, 0, -1.15], head: [0, 0, 0.9], armL: [-0.3, 0, 2.6], armR: [0.3, 0, 2.6], forearmL: [0, 0, 0.1], forearmR: [0, 0, 0.1], legL: [0, 0, -0.2], shinL: [0, 0, -0.3], legR: [0, 0, -0.8], shinR: [0, 0, -0.2] },
    { hipsY: -0.75, spine: [0, 0, -1.5], head: [0, 0, 1.15], armL: [-0.35, 0, 2.95], armR: [0.35, 0, 2.95], forearmL: [0, 0, 0.05], forearmR: [0, 0, 0.05], legL: [0, 0, -1.1], shinL: [0, 0, -0.2], legR: [0, 0, -1.25], shinR: [0, 0, -0.35] },
    { hipsY: -1.2, spine: [0, 0, -1.55], head: [0, 0, 1.25], armL: [-0.4, 0, 2.9], armR: [0.4, 0, 2.9], forearmL: [0, 0, 0.3], forearmR: [0, 0, 0.3], legL: [0, 0, -1.35], shinL: [0, 0, -0.2], legR: [0, 0, -1.45], shinR: [0, 0, -0.2] },
    { hipsY: -1.25, spine: [0, 0, -1.55], head: [0, 0.3, 1.2], armL: [-0.5, 0, 2.8], armR: [0.5, 0, 2.8], forearmL: [0, 0, 0.5], forearmR: [0, 0, 0.5], legL: [0, 0, -1.4], shinL: [0, 0, -0.3], legR: [0, 0, -1.45], shinR: [0, 0, -0.15] },
  ], B))
  m.set('fall', clip('fall', [0, 0.25, 0.55, 0.8], [
    { hipsY: 0, spine: [0, 0, 0.2], armL: [-0.8, 0, 0.6], armR: [0.8, 0, 0.6] },
    { hipsY: -0.5, spine: [0, 0, 0.7], head: [0, 0, -0.4], armL: [-1.2, 0, 1.4], armR: [1.2, 0, 1.4], legL: [0, 0, 1.0], legR: [0, 0, 0.6], shinL: [0, 0, -0.6] },
    { hipsY: -1.2, spine: [0, 0, 1.45], head: [0, 0, -0.2], armL: [-1.4, 0, 2.0], armR: [1.4, 0, 2.0], legL: [0, 0, 1.5], legR: [0, 0, 1.2], shinL: [0, 0, -0.8], shinR: [0, 0, -0.4] },
    { hipsY: -1.3, spine: [0, 0, 1.5], head: [0, 0, -0.1], armL: [-1.4, 0, 2.1], armR: [1.4, 0, 2.1], legL: [0, 0, 1.55], legR: [0, 0, 1.3], shinL: [0, 0, -0.7], shinR: [0, 0, -0.3] },
  ], B))
  m.set('celebrate', clip('celebrate', [0, 0.2, 0.4, 0.6, 0.8], [
    { hipsY: 0, armL: [-0.4, 0, 2.9], armR: [0.4, 0, 2.9], forearmL: [0, 0, 0.2], forearmR: [0, 0, 0.2], legL: [0, 0, 0.1], legR: [0, 0, -0.1] },
    { hipsY: 0.55, armL: [-0.7, 0, 3.0], armR: [0.7, 0, 3.0], spine: [0, 0, 0.15], legL: [0, 0, 0.6], shinL: [0, 0, -1.2], legR: [0, 0, 0.2], shinR: [0, 0, -1.0] },
    { hipsY: 0, armL: [-0.4, 0, 2.6], armR: [0.4, 0, 2.6], forearmL: [0, 0, 0.8], forearmR: [0, 0, 0.8], spine: [0, 0, -0.05] },
    { hipsY: 0.45, armL: [-0.9, 0, 2.9], armR: [0.9, 0, 2.9], spine: [0, 0, 0.2], legR: [0, 0, 0.6], shinR: [0, 0, -1.2], legL: [0, 0, 0.2], shinL: [0, 0, -1.0] },
    { hipsY: 0, armL: [-0.4, 0, 2.9], armR: [0.4, 0, 2.9], forearmL: [0, 0, 0.2], forearmR: [0, 0, 0.2], legL: [0, 0, 0.1], legR: [0, 0, -0.1] },
  ], B))
  m.set('kick', clip('kick', [0, 0.25, 0.42, 0.8], [
    { hipsY: 0, legR: [0, 0, -0.9], shinR: [0, 0, -1.4], armL: [-0.9, 0, 0.3], armR: [0.6, 0, -0.4], spine: [0, 0, 0.1] },
    { hipsY: -0.05, legR: [0, 0, -1.1], shinR: [0, 0, -1.7], armL: [-1.1, 0, 0.6], armR: [0.9, 0, -0.6], spine: [0, 0, 0.15] },
    { hipsY: 0.1, legR: [0, 0, 2.0], shinR: [0, 0, -0.1], armL: [-1.2, 0, -0.4], armR: [1.2, 0, 0.6], spine: [0, 0, 0.35] },
    { hipsY: 0.02, legR: [0, 0, 1.2], shinR: [0, 0, -0.3], armL: [-0.8, 0, -0.2], armR: [0.8, 0, 0.3], spine: [0, 0, 0.2] },
  ], B))
  m.set('spike', clip('spike', [0, 0.3, 0.5, 1.0], [
    { hipsY: 0.1, armR: [0.3, 0, 3.0], forearmR: [0, 0, 0.1], armL: [-0.6, 0, 0.6], spine: [0, 0, 0.2] },
    { hipsY: 0.35, armR: [0.3, 0, 3.1], forearmR: [0, 0, -0.1], armL: [-0.8, 0, 1.2], spine: [0, 0, 0.3], legL: [0, 0, 0.7], shinL: [0, 0, -1.1] },
    { hipsY: -0.2, armR: [0.2, 0, 0.3], forearmR: [0, 0, 0.6], armL: [-0.6, 0, 0.9], spine: [0, 0, -0.6], legL: [0, 0, 0.5] },
    { hipsY: 0, armR: [0.4, 0, 2.6], armL: [-0.4, 0, 2.6], spine: [0, 0, 0.1] },
  ], B))
  m.set('dejected', clip('dejected', [0, 1, 2], [
    { hipsY: -0.05, spine: [0, 0, -0.35], head: [0, 0, -0.5], armL: [-0.05, 0, -0.05], armR: [0.05, 0, -0.05] },
    { hipsY: -0.08, spine: [0, 0, -0.4], head: [0, 0.2, -0.55], armL: [-0.05, 0, -0.08], armR: [0.05, 0, -0.08] },
    { hipsY: -0.05, spine: [0, 0, -0.35], head: [0, 0, -0.5], armL: [-0.05, 0, -0.05], armR: [0.05, 0, -0.05] },
  ], B))
  cache.set(key, m)
  return m
}
