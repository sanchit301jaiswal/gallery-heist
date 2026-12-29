export type QualityName = 'low' | 'medium' | 'high'

export interface Quality {
  name: QualityName
  shadows: boolean
  shadowMap: number
  pixelRatio: number
  anisotropy: number
  env: boolean
  post: boolean
  paintingLights: boolean
  dust: boolean
  dome: boolean
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { name: 'low', shadows: false, shadowMap: 512, pixelRatio: 0.85, anisotropy: 2, env: true, post: false, paintingLights: false, dust: false, dome: false },
  medium: { name: 'medium', shadows: true, shadowMap: 1024, pixelRatio: 1, anisotropy: 4, env: true, post: true, paintingLights: false, dust: true, dome: true },
  high: { name: 'high', shadows: true, shadowMap: 1536, pixelRatio: 1.35, anisotropy: 8, env: true, post: true, paintingLights: true, dust: true, dome: true }
}

export function loadQuality(): QualityName {
  const v = localStorage.getItem('ggh_quality')
  return (v === 'low' || v === 'medium' || v === 'high') ? v : 'high'
}
export function saveQuality(q: QualityName) { localStorage.setItem('ggh_quality', q) }
