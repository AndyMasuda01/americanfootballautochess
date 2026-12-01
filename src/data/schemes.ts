import type { SchemeDefinition } from '../sim/types.ts'

export const SCHEMES: SchemeDefinition[] = [
  {
    id: 'scheme_air_raid',
    name: 'Air Raid',
    side: 'offense',
    tag: 'air_raid',
    description: 'Spread the field and throw on rhythm.',
    breakpoints: [
      { count: 2, bonus: { pass: 8, vision: 6, passBias: 0.15 } },
      { count: 4, bonus: { pass: 14, hands: 8, passBias: 0.25, deepThreat: 0.2 } },
    ],
  },
  {
    id: 'scheme_power_run',
    name: 'Power Run',
    side: 'offense',
    tag: 'power_run',
    description: 'Downhill runs behind double teams.',
    breakpoints: [
      { count: 2, bonus: { power: 10, block: 8, runBias: 0.2 } },
      { count: 4, bonus: { power: 16, block: 12, runBias: 0.35 } },
    ],
  },
  {
    id: 'scheme_play_action',
    name: 'Play Action',
    side: 'offense',
    tag: 'play_action',
    description: 'Sell the run, hit seams over the top.',
    breakpoints: [
      { count: 2, bonus: { pass: 6, vision: 8, playAction: 0.15 } },
      { count: 3, bonus: { pass: 10, deepThreat: 0.15, passBias: 0.12 } },
    ],
  },
  {
    id: 'scheme_short_game',
    name: 'Short Game',
    side: 'offense',
    tag: 'short_game',
    description: 'Quick throws and yards after catch.',
    breakpoints: [
      { count: 2, bonus: { hands: 10, speed: 6, passBias: 0.1 } },
      { count: 4, bonus: { hands: 16, vision: 8, passBias: 0.18 } },
    ],
  },
  {
    id: 'scheme_cover2',
    name: 'Cover 2',
    side: 'defense',
    tag: 'cover2',
    description: 'Two deep safeties, force throws underneath.',
    breakpoints: [
      { count: 2, bonus: { cover: 8, vision: 6, coverage: 0.15 } },
      { count: 4, bonus: { cover: 14, speed: 8, coverage: 0.22 } },
    ],
  },
  {
    id: 'scheme_man_press',
    name: 'Man Press',
    side: 'defense',
    tag: 'man_press',
    description: 'Jam at the line and trail in man.',
    breakpoints: [
      { count: 2, bonus: { cover: 10, speed: 6, coverage: 0.12 } },
      { count: 3, bonus: { cover: 16, pressure: 0.1 } },
    ],
  },
  {
    id: 'scheme_pressure',
    name: 'Pressure',
    side: 'defense',
    tag: 'pressure',
    description: 'Blitz lanes and collapse the pocket.',
    breakpoints: [
      { count: 2, bonus: { power: 8, speed: 6, pressure: 0.2 } },
      { count: 4, bonus: { power: 14, block: -6, pressure: 0.32 } },
    ],
  },
  {
    id: 'scheme_zone_soft',
    name: 'Soft Zone',
    side: 'defense',
    tag: 'zone_soft',
    description: 'Sit in zones and rally to the ball.',
    breakpoints: [
      { count: 2, bonus: { cover: 6, vision: 10, coverage: 0.25 } },
      { count: 4, bonus: { cover: 12, vision: 14, coverage: 0.35 } },
    ],
  },
]

export const SCHEME_BY_ID = Object.fromEntries(SCHEMES.map((s) => [s.id, s])) as Record<string, SchemeDefinition>