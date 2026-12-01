import { writeFileSync } from 'node:fs'
import { GFL, STAR_PATHS } from '../src/brand/gflShield.ts'

// Regenerates public/favicon.svg from the shared GFL shield geometry.
const b = GFL.ball
const laces = [-2, -1, 0, 1, 2].map((i) => `M${b.cx + i * 1.8} ${b.cy - 1.6}V${b.cy + 1.6}`).join('')
const svg = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120">',
  `<path d="${GFL.outer}" fill="${GFL.white}" stroke="${GFL.navy}" stroke-width="2.2"/>`,
  `<path d="${GFL.inner}" fill="${GFL.white}" stroke="${GFL.red}" stroke-width="2.4"/>`,
  `<path d="${GFL.crown}" fill="${GFL.navy}"/>`,
  ...STAR_PATHS.map((d) => `<path d="${d}" fill="${GFL.white}"/>`),
  `<ellipse cx="${b.cx}" cy="${b.cy}" rx="${b.rx}" ry="${b.ry}" fill="${GFL.white}"/>`,
  `<path d="M${b.cx - 4.5} ${b.cy}H${b.cx + 4.5}${laces}" stroke="${GFL.navy}" stroke-width="1.2"/>`,
  `<text x="${GFL.text.x}" y="${GFL.text.y}" font-size="${GFL.text.size}" font-weight="900" font-family="Arial Black, Impact, sans-serif" text-anchor="middle" dominant-baseline="central" fill="${GFL.navy}" stroke="${GFL.red}" stroke-width="3" paint-order="stroke" stroke-linejoin="round">GFL</text>`,
  '</svg>',
].join('')
writeFileSync('public/favicon.svg', `${svg}\n`)
