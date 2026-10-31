import { inject, onBeforeUnmount, type ComputedRef, type InjectionKey, type Ref } from 'vue'
import { useRouter, type RouteLocationRaw, type Router } from 'vue-router'
import { workspace, type PageState } from './runtime'
export interface WorkspacePage {
  key: string
  active: ComputedRef<boolean>
  portal: Ref<HTMLElement | undefined>
  drawers: Ref<number>
  navigate: (to: RouteLocationRaw, replace: boolean) => ReturnType<Router['push']>
}
export const workspacePageKey: InjectionKey<WorkspacePage> = Symbol('workspace-page')
export function useWorkspacePage() {
  return inject(workspacePageKey, undefined)
}
export function useWorkspaceState(get: () => PageState) {
  const page = useWorkspacePage()
  if (page) {
    const dispose = workspace.register(page.key, get)
    onBeforeUnmount(dispose)
  }
}
export function useWorkspaceLeave() {
  const page = useWorkspacePage()
  return (to?: { path: string }) => !!page && workspace.allowLeave(page.key, to)
}
/** Async completion in a background tab must never steal foreground navigation. */
export function useWorkspaceRouter(): Router {
  const router = useRouter(),
    page = useWorkspacePage()
  if (!page) return router
  return new Proxy(router, {
    get(target, key) {
      if (key === 'push' || key === 'replace')
        return (to: RouteLocationRaw) => page.navigate(to, key === 'replace')
      return Reflect.get(target, key)
    },
  })
}
