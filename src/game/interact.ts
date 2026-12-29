export type TargetKind =
  | 'photo' | 'cut' | 'tape' | 'forge' | 'throw' | 'arrest' | 'lockup' | 'charge' | 'examine'
  // the van: load a roll at the doors, or put one down
  | 'load' | 'drop' | 'pickup'
  // tools in the world
  | 'search' | 'take' | 'unlock'
  // the thing you are looking at needs an item you are not carrying
  | 'need'

export interface Target {
  kind: TargetKind
  label: string
  hint: string
  id?: string
  targetId?: string
}

export const interaction = {
  target: null as Target | null,
  progress: 0,
  active: false,
  note: ''
}

/**
 * The live aim preview for a charged throw. The client draws exactly what the
 * server will do with the same inputs, because both call throwPath.
 */
export const aim = {
  active: false,
  power: 0,
  banked: false,
  pts: [] as { x: number; y: number; z: number }[],
  land: { x: 0, z: 0 }
}

export function clearAim() {
  aim.active = false
  aim.power = 0
  aim.banked = false
  aim.pts = []
}

export function clearInteraction() {
  interaction.target = null
  interaction.progress = 0
  interaction.active = false
  interaction.note = ''
}
