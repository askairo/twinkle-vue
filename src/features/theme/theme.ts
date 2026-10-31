import { onScopeDispose, shallowRef } from 'vue'
export type ThemePreference = 'light' | 'dark' | 'system'
export interface ThemeState {
  preference: ThemePreference
  effective: 'light' | 'dark'
  storageUnavailable: boolean
}
interface ThemeController {
  getSnapshot(): ThemeState
  setPreference(value: ThemePreference): void
  subscribe(listener: (state: ThemeState) => void): () => void
}
declare global {
  interface Window {
    TwinkleTheme?: ThemeController
  }
}

/** The external pre-paint script is the single theme owner; components only subscribe to non-secret state. */
export function useTheme() {
  const controller = window.TwinkleTheme
  const state = shallowRef<ThemeState>(
    controller?.getSnapshot() || {
      preference: 'system',
      effective: 'light',
      storageUnavailable: true,
    },
  )
  if (controller)
    onScopeDispose(
      controller.subscribe(value => {
        state.value = value
      }),
    )
  return {
    state,
    available: !!controller,
    select: (preference: ThemePreference) => controller?.setPreference(preference),
  }
}
