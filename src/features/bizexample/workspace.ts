import { inject, type InjectionKey } from 'vue'

export interface BizExampleWorkspace {
  refresh: () => Promise<void>
}
export const bizExampleWorkspaceKey: InjectionKey<BizExampleWorkspace> =
  Symbol('bizexample-workspace')
export function useBizExampleWorkspace() {
  const workspace = inject(bizExampleWorkspaceKey)
  if (!workspace) throw new Error('BizExample panel must be opened inside its list workspace.')
  return workspace
}
