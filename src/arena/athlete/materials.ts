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

/** Cute chibi face drawn procedurally (fallback when no AI face decal exists). */
export function proceduralFace(look: AthleteLook, walkOn: boolean): THREE.CanvasTexture {
  const key = `${look.skin}|${look.eyeBlack}|${walkOn}|${look.hair}`
  let t = faceCache.get(key)
  if (!t) {
    t = canvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = look.skin
      ctx.beginPath()
      ctx.ellipse(128, 132, 116, 108, 0, 0, Math.PI * 2)
      ctx.fill()
      // Cheeks.
      ctx.fillStyle = 'rgba(255,120,120,0.35)'
      for (const x of [62, 194]) {
        ctx.beginPath()
        ctx.ellipse(x, 168, 22, 13, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      if (look.eyeBlack) {
        ctx.fillStyle = '#111'
        ctx.fillRect(52, 150, 50, 10)
        ctx.fillRect(154, 150, 50, 10)
      }
      // Eyes: big, glossy.
      for (const x of [86, 170]) {
        ctx.fillStyle = '#1b1530'
        ctx.beginPath()
        ctx.ellipse(x, 116, walkOn ? 14 : 22, walkOn ? 16 : 28, 0, 0, Math.PI * 2)
        ctx.fill()
        if (!walkOn) {
          ctx.fillStyle = '#ffffff'
          ctx.beginPath()
          ctx.arc(x - 7, 104, 8, 0, Math.PI * 2)
          ctx.fill()
          ctx.beginPath()
          ctx.arc(x + 7, 126, 4, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      // Brows.
      ctx.strokeStyle = look.hair
      ctx.lineWidth = 9
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(62, 76)
      ctx.lineTo(104, 70)
      ctx.moveTo(152, 70)
      ctx.lineTo(194, 76)
      ctx.stroke()
      // Determined grin.
      ctx.strokeStyle = '#5a2620'
      ctx.lineWidth = 7
      ctx.beginPath()
      ctx.arc(128, 172, 24, 0.15 * Math.PI, 0.85 * Math.PI)
      ctx.stroke()
    })
    faceCache.set(key, t)
  }
  return t
}

const loader = new THREE.TextureLoader()
const decalCache = new Map<string, Promise<THREE.Texture | null>>()

/** AI face decal from the asset manifest, if present. */
export function loadFaceDecal(url: string): Promise<THREE.Texture | null> {
  let p = decalCache.get(url)
  if (!p) {
    p = new Promise((resolve) => {
      loader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace
          resolve(tex)
        },
        undefined,
        () => resolve(null),
      )
    })
    decalCache.set(url, p)
  }
  return p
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
