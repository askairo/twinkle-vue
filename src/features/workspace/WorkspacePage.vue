<script setup lang="ts">
import {
  computed,
  provide,
  ref,
  shallowReactive,
  watch,
  onActivated,
  nextTick,
  type VNode,
} from 'vue'
import {
  matchedRouteKey,
  routeLocationKey,
  routerViewLocationKey,
  useRouter,
  loadRouteLocation,
  type RouteLocationNormalizedLoaded,
} from 'vue-router'
import { workspacePageKey } from './context'
import { menuKey, workspaceTabId, workspacePanelId } from './model'
import { workspace, type WorkspaceTab } from './runtime'
const props = defineProps<{ tab: WorkspaceTab; view: VNode }>(),
  router = useRouter(),
  portal = ref<HTMLElement>(),
  drawers = ref(0)
const ownerEpoch = workspace.epoch.value,
  ownerVersion = props.tab.version,
  ownerTab = props.tab
function validOwner() {
  return (
    workspace.epoch.value === ownerEpoch &&
    props.tab.version === ownerVersion &&
    workspace.tabs.value.includes(ownerTab)
  )
}
const active = computed(() => validOwner() && workspace.activeKey.value === props.tab.key)
const container = ref<HTMLElement>()
let scrolls: { element: HTMLElement; top: number; left: number }[] = []
watch(
  active,
  (value, previous) => {
    if (previous && !value && container.value)
      scrolls = Array.from(
        container.value.querySelectorAll<HTMLElement>(
          '.workspace-tab-content,.table-viewport,[data-supplier-table-scroll],.supplier-panel-scroll,.drawer-body',
        ),
      ).map(element => ({ element, top: element.scrollTop, left: element.scrollLeft }))
  },
  { flush: 'sync' },
)
function restoreScroll() {
  for (const item of scrolls)
    if (item.element.isConnected) {
      item.element.scrollTop = item.top
      item.element.scrollLeft = item.left
    }
}
onActivated(() => {
  restoreScroll()
  void nextTick(restoreScroll)
})
const frozen = {} as RouteLocationNormalizedLoaded
for (const key of Object.keys(router.currentRoute.value))
  Object.defineProperty(frozen, key, {
    enumerable: true,
    get: () => {
      const route = props.tab.route
      if (!route)
        return key === 'matched'
          ? []
          : router.currentRoute.value[key as keyof RouteLocationNormalizedLoaded]
      return route[key as keyof RouteLocationNormalizedLoaded]
    },
  })
provide(routeLocationKey, shallowReactive(frozen))
// Fall back during teardown if tab.route was cleared before host unmount (outlet gate).
provide(
  routerViewLocationKey,
  computed(() => props.tab.route || router.currentRoute.value),
)
provide(
  matchedRouteKey,
  computed(() => props.tab.route?.matched?.[1] ?? router.currentRoute.value.matched[1]),
)
provide(workspacePageKey, {
  key: props.tab.key,
  active,
  portal,
  drawers,
  navigate(to, replace) {
    if (!validOwner()) return Promise.resolve()
    if (active.value) return replace ? router.replace(to) : router.push(to)
    const resolved = router.resolve(to)
    if (menuKey(resolved.path) !== props.tab.key) return Promise.resolve()
    return loadRouteLocation(resolved).then(loaded => {
      if (!validOwner()) return
      if (active.value) return replace ? router.replace(to) : router.push(to)
      workspace.accept(loaded, false)
    })
  },
})
</script>
<template>
  <section
    ref="container"
    class="workspace-tab-panel"
    role="tabpanel"
    :id="workspacePanelId(tab.key)"
    :aria-labelledby="workspaceTabId(tab.key)"
    :data-workspace-page="tab.key"
  >
    <div class="workspace-tab-content" :inert="drawers > 0"><component :is="view" /></div>
    <div ref="portal" class="workspace-tab-overlay" />
  </section>
</template>
