import * as THREE from 'three'
import type { AthleteLook } from '../../data/athleteLooks.ts'

let gradient: THREE.DataTexture | null = null

/** Three-band toon ramp shared by every athlete material. */
export function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient
  const data = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255])
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat)
  gradient.minFilter = THREE.NearestFilter
  gradient.magFilter = THREE.NearestFilter
  gradient.generateMipmaps = false
  gradient.needsUpdate = true
  return gradient
}

const toonCache = new Map<string, THREE.MeshToonMaterial>()

export function toon(color: string, emissive = '#000000'): THREE.MeshToonMaterial {
  const key = `${color}|${emissive}`
  let m = toonCache.get(key)
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), emissive })
    toonCache.set(key, m)
  }
  return m
}

let outlineMat: THREE.MeshBasicMaterial | null = null
export function outlineMaterial(): THREE.MeshBasicMaterial {
  if (!outlineMat) outlineMat = new THREE.MeshBasicMaterial({ color: '#15121f', side: THREE.BackSide })
  return outlineMat
}

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  draw(ctx)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

const numberCache = new Map<string, THREE.CanvasTexture>()

export function numberTexture(n: number, fill: string, stroke: string): THREE.CanvasTexture {
  const key = `${n}|${fill}|${stroke}`
  let t = numberCache.get(key)
  if (!t) {
    t = canvasTexture(128, 128, (ctx) => {
      ctx.font = '900 92px "Arial Black", Impact, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineWidth = 12
      ctx.strokeStyle = stroke
      ctx.lineJoin = 'round'
      ctx.strokeText(String(n), 64, 70)
      ctx.fillStyle = fill
      ctx.fillText(String(n), 64, 70)
    })
    numberCache.set(key, t)
  }
  return t
}

const faceCache = new Map<string, THREE.CanvasTexture>()

/** Face layout: the head sphere's equirectangular UVs, so front-center is x = 512 and 1° is ~2.84 px either way. */
const FACE_W = 1024
const FACE_H = 512
const FX = FACE_W / 2
/** Eye line, just under the helmet brow (theta ≈ 0.52π). */
const EYE_Y = 266

/** The athlete's face, painted around the head sphere inside the helmet opening. */
export function faceTexture(look: AthleteLook, walkOn: boolean): THREE.CanvasTexture {
  const key = `${look.skin}|${look.hair}|${look.eyeBlack}|${look.facial}|${look.expression}|${look.mustache}|${look.freckles}|${walkOn}`
  let t = faceCache.get(key)
  if (!t) {
    t = canvasTexture(FACE_W, FACE_H, (ctx) => {
      ctx.fillStyle = look.skin
      ctx.fillRect(0, 0, FACE_W, FACE_H)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      const ink = '#1b1530'
      const mouthY = 326

      // Cheek blush.
      ctx.fillStyle = 'rgba(255,110,110,0.22)'
      for (const s of [-1, 1]) {
        ctx.beginPath()
        ctx.ellipse(FX + s * 66, 304, 16, 9, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      if (look.facial > 0) {
        // Jaw-line beard or stubble, leaving the upper lip clear for the mouth.
        ctx.fillStyle = look.hair
        ctx.globalAlpha = look.facial === 2 ? 0.92 : 0.22
        ctx.beginPath()
        ctx.moveTo(FX - 96, 292)
        ctx.quadraticCurveTo(FX - 92, 420, FX, 430)
        ctx.quadraticCurveTo(FX + 92, 420, FX + 96, 292)
        ctx.quadraticCurveTo(FX + 70, 330, FX + 30, 326)
        ctx.quadraticCurveTo(FX, 316, FX - 30, 326)
        ctx.quadraticCurveTo(FX - 70, 330, FX - 96, 292)
        ctx.fill()
        ctx.globalAlpha = 1
      }
      if (look.eyeBlack && !walkOn) {
        ctx.fillStyle = '#151018'
        for (const s of [-1, 1]) {
          if (look.eyeBlack === 'wing') {
            ctx.beginPath()
            ctx.moveTo(FX + s * 28, EYE_Y + 16)
            ctx.quadraticCurveTo(FX + s * 58, EYE_Y + 6, FX + s * 82, EYE_Y - 10)
            ctx.quadraticCurveTo(FX + s * 52, EYE_Y + 22, FX + s * 28, EYE_Y + 26)
            ctx.fill()
          } else {
            ctx.fillRect(FX + s * 42 - 18, EYE_Y + 25, 36, 8)
          }
        }
      }
      // Eyes: solid chibi ovals with a lash line and two catchlights.
      for (const s of [-1, 1]) {
        const x = FX + s * 42
        ctx.fillStyle = ink
        ctx.beginPath()
        ctx.ellipse(x, EYE_Y, walkOn ? 9 : 15, walkOn ? 11 : 20, 0, 0, Math.PI * 2)
        ctx.fill()
        if (walkOn) continue
        ctx.strokeStyle = ink
        ctx.lineWidth = 6
        ctx.beginPath()
        ctx.ellipse(x, EYE_Y + 3, 20, 21, 0, Math.PI * 1.15, Math.PI * 1.85)
        ctx.stroke()
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(x - 5, EYE_Y - 7, 5.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.beginPath()
        ctx.arc(x + 5, EYE_Y + 8, 2.6, 0, Math.PI * 2)
        ctx.fill()
      }
      // Brows set the mood: fierce angles in, a grin lifts them.
      ctx.strokeStyle = look.hair
      ctx.lineWidth = 8
      for (const s of [-1, 1]) {
        const inner = FX + s * 26
        const outer = FX + s * 62
        const [iy, oy] = look.expression === 1 ? [EYE_Y - 24, EYE_Y - 38] : look.expression === 2 ? [EYE_Y - 38, EYE_Y - 34] : [EYE_Y - 32, EYE_Y - 34]
        ctx.beginPath()
        ctx.moveTo(inner, iy)
        ctx.quadraticCurveTo((inner + outer) / 2, Math.min(iy, oy) - 4, outer, oy)
        ctx.stroke()
      }
      // Nose: a soft shadow, not a shape.
      ctx.strokeStyle = 'rgba(60,20,10,0.22)'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.arc(FX, 296, 7, 0.15 * Math.PI, 0.85 * Math.PI)
      ctx.stroke()
      if (look.freckles && !walkOn) {
        ctx.fillStyle = 'rgba(150, 72, 36, 0.55)'
        for (const [dx, dy] of [
          [-22, 6],
          [-14, 14],
          [-30, 16],
          [20, 8],
          [28, 16],
          [10, 18],
          [0, 10],
        ]) {
          ctx.beginPath()
          ctx.arc(FX + dx, 300 + dy, 1.7, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      if (look.mustache && !walkOn) {
        ctx.fillStyle = look.hair
        ctx.beginPath()
        ctx.ellipse(FX, mouthY - 18, 24, 8, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      // Mouth.
      const lip = look.facial === 2 ? '#3a1a14' : '#5a2620'
      if (look.expression === 1) {
        ctx.fillStyle = lip
        ctx.beginPath()
        ctx.roundRect(FX - 21, mouthY - 10, 42, 19, 8)
        ctx.fill()
        ctx.fillStyle = '#f4f1ea'
        ctx.fillRect(FX - 16, mouthY - 6, 32, 6)
      } else if (look.expression === 2) {
        ctx.fillStyle = lip
        ctx.beginPath()
        ctx.arc(FX, mouthY - 10, 20, 0.1 * Math.PI, 0.9 * Math.PI)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = '#f4f1ea'
        ctx.fillRect(FX - 15, mouthY - 6, 30, 5)
      } else {
        ctx.strokeStyle = lip
        ctx.lineWidth = 6
        ctx.beginPath()
        ctx.moveTo(FX - 16, mouthY)
        ctx.quadraticCurveTo(FX, mouthY + 3, FX + 16, mouthY - 2)
        ctx.stroke()
      }
      // The helmet shades the face toward the edges of the opening.
      const g = ctx.createRadialGradient(FX, 300, 90, FX, 300, 260)
      g.addColorStop(0, 'rgba(20,10,30,0)')
      g.addColorStop(1, 'rgba(20,10,30,0.45)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, FACE_W, FACE_H)
    })
    faceCache.set(key, t)
  }
  return t
}

const logoCache = new Map<string, THREE.CanvasTexture>()

/** Team star for the helmet sides. */
export function helmetLogoTexture(fill: string, edge: string): THREE.CanvasTexture {
  const key = `${fill}|${edge}`
  let t = logoCache.get(key)
  if (!t) {
    t = canvasTexture(128, 128, (ctx) => {
      ctx.beginPath()
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5
        const r = i % 2 === 0 ? 54 : 23
        ctx.lineTo(64 + Math.cos(a) * r, 68 + Math.sin(a) * r)
      }
      ctx.closePath()
      ctx.lineJoin = 'round'
      ctx.lineWidth = 10
      ctx.strokeStyle = edge
      ctx.stroke()
      ctx.fillStyle = fill
      ctx.fill()
    })
    logoCache.set(key, t)
  }
  return t
}

let blob: THREE.CanvasTexture | null = null
export function blobShadowTexture(): THREE.CanvasTexture {
  if (!blob) {
    blob = canvasTexture(128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62)
      g.addColorStop(0, 'rgba(0,0,0,0.55)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 128, 128)
    })
  }
  return blob
}

const labelCache = new Map<string, THREE.CanvasTexture>()

/** Nameplate with star pips and a tier-colored bar. */
export function nameplateTexture(name: string, stars: number, tierColor: string): THREE.CanvasTexture {
  const key = `${name}|${stars}|${tierColor}`
  let t = labelCache.get(key)
  if (!t) {
    t = canvasTexture(256, 96, (ctx) => {
      ctx.fillStyle = 'rgba(14,12,28,0.82)'
      ctx.beginPath()
      ctx.roundRect(4, 34, 248, 54, 14)
      ctx.fill()
      ctx.fillStyle = tierColor
      ctx.fillRect(16, 80, 224, 5)
      ctx.font = '800 30px "Trebuchet MS", sans-serif'
      ctx.textAlign = 'center'
      ctx.fillStyle = '#fff'
      ctx.fillText(name, 128, 70, 230)
      ctx.font = '900 34px sans-serif'
      ctx.fillStyle = stars >= 3 ? '#ffd84a' : stars === 2 ? '#e8ecf5' : '#d39a5c'
      ctx.strokeStyle = '#1a1424'
      ctx.lineWidth = 6
      const s = '★'.repeat(stars)
      ctx.strokeText(s, 128, 30)
      ctx.fillText(s, 128, 30)
    })
    labelCache.set(key, t)
  }
  return t
}
