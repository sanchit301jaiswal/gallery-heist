import { useSyncExternalStore } from 'react'
import { subscribe, getVersion } from './store'

export function useStore() {
  useSyncExternalStore(subscribe, getVersion, getVersion)
}
