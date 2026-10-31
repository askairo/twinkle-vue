import { inject, type InjectionKey } from 'vue'

export interface ExampleWorkspace {
  refresh: () => Promise<void>
}
export const exampleWorkspaceKey: InjectionKey<ExampleWorkspace> = Symbol('example-workspace')
export function useExampleWorkspace() {
  const workspace = inject(exampleWorkspaceKey)
  if (!workspace) throw new Error('Example panel must be opened inside its list workspace.')
  return workspace
}
