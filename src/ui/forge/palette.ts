import type { RGB } from './likeness'

export interface PaintColor {
  id: string
  name: string
  rgb: RGB
}

/**
 * Twenty-four dabs: a full hue spread plus the values a forgery needs (white
 * through black). Ordered into three columns of eight on screen.
 */
export const PALETTE: PaintColor[] = [
  { id: 'titanium', name: 'Titanium White', rgb: [245, 242, 233] },
  { id: 'bone', name: 'Bone', rgb: [216, 205, 182] },
  { id: 'ochre', name: 'Yellow Ochre', rgb: [203, 152, 61] },
  { id: 'gold', name: 'Old Gold', rgb: [172, 122, 44] },
  { id: 'vermilion', name: 'Vermilion', rgb: [196, 62, 41] },
  { id: 'crimson', name: 'Alizarin', rgb: [124, 26, 34] },
  { id: 'umber', name: 'Burnt Umber', rgb: [92, 56, 34] },
  { id: 'black', name: 'Ivory Black', rgb: [26, 24, 26] },
  { id: 'skin', name: 'Flesh', rgb: [226, 178, 145] },
  { id: 'rose', name: 'Rose', rgb: [186, 118, 112] },
  { id: 'mauve', name: 'Mauve', rgb: [120, 92, 120] },
  { id: 'indigo', name: 'Indigo', rgb: [46, 48, 92] },
  { id: 'ultramarine', name: 'Ultramarine', rgb: [40, 74, 148] },
  { id: 'teal', name: 'Viridian', rgb: [40, 116, 108] },
  { id: 'moss', name: 'Olive', rgb: [86, 96, 54] },
  { id: 'slate', name: 'Slate Grey', rgb: [108, 112, 116] },
  { id: 'yellow', name: 'Cadmium Yellow', rgb: [238, 205, 72] },
  { id: 'green', name: 'Sap Green', rgb: [76, 142, 74] },
  { id: 'cyan', name: 'Cerulean', rgb: [86, 176, 198] },
  { id: 'forest', name: 'Forest Green', rgb: [40, 84, 58] },
  { id: 'dusk', name: 'Dusk Violet', rgb: [86, 74, 104] },
  { id: 'sand', name: 'Raw Sienna', rgb: [168, 132, 88] },
  { id: 'mist', name: 'Mist Grey', rgb: [176, 178, 172] },
  { id: 'wine', name: 'Oxblood', rgb: [86, 34, 44] },
]

export type BrushId = 'thin' | 'normal' | 'thick' | 'eraser'

export interface BrushSpec {
  id: BrushId
  label: string
  /** Stamp radius in canvas units. */
  radius: number
  /** Softness of the stamp edge, 0 hard .. 1 very soft. */
  softness: number
}

/**
 * Radii are in canvas pixels on a 1000px-wide canvas and scale with it.
 * The eraser has its own fixed width so the three brush sizes stay honest.
 */
export const BRUSHES: BrushSpec[] = [
  { id: 'thin', label: 'THIN', radius: 5, softness: 0.35 },
  { id: 'normal', label: 'NORMAL', radius: 13, softness: 0.45 },
  { id: 'thick', label: 'THICK', radius: 30, softness: 0.5 },
  { id: 'eraser', label: 'ERASER', radius: 34, softness: 0.55 },
]

export function brushById(id: BrushId): BrushSpec {
  return BRUSHES.find(b => b.id === id) || BRUSHES[1]
}
