export type TargetKind = 'photo' | 'cut' | 'tape' | 'forge' | 'throw' | 'arrest' | 'lockup' | 'charge'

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

export function clearInteraction() {
  interaction.target = null
  interaction.progress = 0
  interaction.active = false
  interaction.note = ''
}
