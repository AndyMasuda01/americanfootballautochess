import manifest from './artManifest.json'

type Manifest = { version: number; portraits: Record<string, string>; faces: Record<string, string> }
const M = manifest as Manifest

/** 96px portrait for UI cards (AI-generated, processed by scripts/process-sprites.mjs). */
export function portraitUrl(artId: string): string | null {
  return M.portraits[artId] ?? null
}

/** Face decal applied inside the 3D helmet. */
export function faceDecalUrl(artId: string): string | null {
  return M.faces[artId] ?? null
}
