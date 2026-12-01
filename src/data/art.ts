import manifest from './artManifest.json'

type Manifest = { version: number; portraits: Record<string, string>; faces: Record<string, string> }
const M = manifest as Manifest

/** Manifest paths are root-absolute (`/art/...`). Prefix the Vite base so GitHub Pages (`/americanfootballautochess/`) resolves them. */
function assetUrl(rootPath: string | undefined): string | null {
  if (!rootPath) return null
  return `${import.meta.env.BASE_URL}${rootPath.replace(/^\//, '')}`
}

/** 96px portrait for UI cards (AI-generated, processed by scripts/process-sprites.mjs). */
export function portraitUrl(artId: string): string | null {
  return assetUrl(M.portraits[artId])
}

/** Face decal applied inside the 3D helmet. */
export function faceDecalUrl(artId: string): string | null {
  return assetUrl(M.faces[artId])
}
