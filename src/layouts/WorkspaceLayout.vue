<script setup lang="ts">
import {
  computed,
  defineComponent,
  h,
  markRaw,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type Component,
  type VNode,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Sparkles,
  LayoutDashboard,
  Users,
  ShieldCheck,
  Building2,
  BookOpen,
  Workflow,
  Menu as MenuIcon,
  ChevronRight,
  ChevronDown,
  SlidersHorizontal,
  ListTree,
  Briefcase,
  Paperclip,
  Download,
  X,
} from '@lucide/vue'
import { useSession } from '../stores/session'
import ThemeButton from '../features/theme/ThemeButton.vue'
import PersonalCenter from '../components/PersonalCenter.vue'
import UserAvatar from '../components/UserAvatar.vue'
import TodoReminder from '../components/TodoReminder.vue'
import WorkspacePage from '../features/workspace/WorkspacePage.vue'
import WorkspaceTabs from '../features/workspace/WorkspaceTabs.vue'
import WorkspaceOutletFallback from '../features/workspace/WorkspaceOutletFallback.vue'
import {
  hasExampleMenu,
  isMenuGroup,
  MAX_WORKSPACE_TABS,
  menuKey,
  workspaceMenus,
  type WorkspaceMenuLeaf,
} from '../features/workspace/model'
import { workspace, type WorkspaceTab } from '../features/workspace/runtime'

const SIDEBAR_OPENED_KEY = 'twinkle.sidebar.opened'
const session = useSession(),
  route = useRoute(),
  router = useRouter()
/** Mobile drawer open. */
const open = ref(false)
/** Desktop sidebar expanded (ERP-like sidebar.opened). Collapse = !sidebarOpened. */
const sidebarOpened = ref(ensureDesktopRailCollapsed())
/** Collapsed-rail flyout (teleported to body to escape nav overflow clip). */
const flyout = ref<{ title: string; x: number; y: number } | null>(null)
const flyoutHost = ref<HTMLElement | null>(null)
const personal = ref<InstanceType<typeof PersonalCenter>>()
const { tabs, notice, active: activeTab } = workspace
const icons = {
  home: LayoutDashboard,
  users: Users,
  shield: ShieldCheck,
  building: Building2,
  book: BookOpen,
  workflow: Workflow,
  tree: ListTree,
  settings: SlidersHorizontal,
  briefcase: Briefcase,
  file: Paperclip,
}

/** Isolate localStorage write; never name a write helper read*. */
function writeSidebarOpenedFlag(opened: boolean) {
  try {
    localStorage.setItem(SIDEBAR_OPENED_KEY, opened ? '1' : '0')
  } catch {
    /* private mode / ignore */
  }
}
/** Force permanent collapsed desktop rail: normalize storage to 0 and return false. */
function ensureDesktopRailCollapsed(): boolean {
  // Product policy: desktop rail stays collapsed across refresh; clear stale expanded=1.
  try {
    if (localStorage.getItem(SIDEBAR_OPENED_KEY) !== '0') {
      writeSidebarOpenedFlag(false)
    }
  } catch {
    /* private mode */
  }
  return false
}

function leafAllowed(menu: WorkspaceMenuLeaf) {
  return (
    (!menu.permission || session.can(menu.permission)) &&
    (!menu.example || hasExampleMenu(session.menus)) &&
    (!menu.reports || session.exportsEnabled)
  )
}
type IconComp = (typeof icons)[keyof typeof icons]
type NavLeaf = Omit<WorkspaceMenuLeaf, 'icon'> & { kind: 'leaf'; icon: IconComp }
type NavChild = Omit<WorkspaceMenuLeaf, 'icon'> & { icon: IconComp }
type NavGroup = {
  kind: 'group'
  title: string
  shortTitle?: string
  icon: IconComp
  children: NavChild[]
}
type NavItem = NavLeaf | NavGroup
function toLeaf(menu: WorkspaceMenuLeaf): NavLeaf {
  const { icon: iconKey, ...rest } = menu
  return { kind: 'leaf', ...rest, icon: icons[iconKey as keyof typeof icons] }
}
function toChild(menu: WorkspaceMenuLeaf): NavChild {
  const { icon: iconKey, ...rest } = menu
  return { ...rest, icon: icons[iconKey as keyof typeof icons] }
}
const nav = computed((): NavItem[] => {
  const items: NavItem[] = []
  for (const node of workspaceMenus) {
    if (!isMenuGroup(node)) {
      if (leafAllowed(node)) items.push(toLeaf(node))
      continue
    }
    const children = node.children.filter(leafAllowed).map(toChild)
    if (children.length)
      items.push({
        kind: 'group',
        title: node.title,
        shortTitle: node.shortTitle,
        icon: icons[node.icon as keyof typeof icons],
        children,
      })
  }
  return items
})
/** Desktop rail mode flag (CSS gates actual rail under lg). */
const collapsed = computed(() => !sidebarOpened.value)
const flyoutGroup = computed((): NavGroup | null => {
  const open = flyout.value
  if (!open) return null
  const item = nav.value.find(entry => entry.kind === 'group' && entry.title === open.title)
  return item && item.kind === 'group' ? item : null
})
const expanded = ref<Record<string, boolean>>({})

function isDesktop() {
  return typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
}
/** Collapsed desktop rail uses shortTitle; expanded / mobile drawer keep full title. */
function railTitle(item: { title: string; shortTitle?: string }) {
  return collapsed.value && isDesktop() ? (item.shortTitle ?? item.title) : item.title
}
/** ERP-like SubMenu hideTimeout (~300ms); keep 250ms to bridge rail→flyout gap. */
const FLYOUT_HIDE_MS = 250
let flyoutHideTimer: ReturnType<typeof setTimeout> | null = null
function clearFlyoutHide() {
  if (flyoutHideTimer != null) {
    clearTimeout(flyoutHideTimer)
    flyoutHideTimer = null
  }
}
function scheduleFlyoutHide() {
  clearFlyoutHide()
  flyoutHideTimer = setTimeout(() => {
    flyout.value = null
    flyoutHideTimer = null
  }, FLYOUT_HIDE_MS)
}
function flyoutAnchor(title: string, event?: Event) {
  const el =
    event?.currentTarget instanceof HTMLElement
      ? event.currentTarget.matches('.sidebar-link')
        ? event.currentTarget
        : event.currentTarget.querySelector('.sidebar-link')
      : document.querySelector(
          `.sidebar-group[data-nav-group="${CSS.escape(title)}"] > .sidebar-link`,
        )
  return el instanceof HTMLElement ? el.getBoundingClientRect() : null
}
function openFlyout(title: string, event?: Event) {
  clearFlyoutHide()
  const box = flyoutAnchor(title, event)
  const pad = 8
  const width = 200
  // 4px gap + hide delay bridges rail→panel; avoid large dead zone flicker
  const x = Math.min((box?.right ?? 72) + 4, Math.max(pad, window.innerWidth - width - pad))
  const y = Math.min(Math.max(pad, box?.top ?? pad), Math.max(pad, window.innerHeight - 240))
  flyout.value = { title, x, y }
}
function onGroupPointerEnter(title: string, event: PointerEvent) {
  if (collapsed.value && isDesktop()) openFlyout(title, event)
}
function onGroupPointerLeave() {
  if (collapsed.value && isDesktop()) scheduleFlyoutHide()
}
function onFlyoutPointerEnter() {
  clearFlyoutHide()
}
function onFlyoutPointerLeave() {
  scheduleFlyoutHide()
}
function onNavScroll() {
  if (!flyout.value) return
  clearFlyoutHide()
  flyout.value = null
}
function toggleGroup(title: string) {
  // Collapsed desktop uses hover flyout; click only toggles expanded inline children.
  if (collapsed.value && isDesktop()) return
  expanded.value = { ...expanded.value, [title]: !expanded.value[title] }
}
function toggleNav() {
  // Desktop rail is permanently collapsed (no expand control). <lg: mobile drawer only.
  if (isDesktop()) return
  open.value = !open.value
}
function closeMobile() {
  open.value = false
  clearFlyoutHide()
  flyout.value = null
}
function onDocPointerDown(event: PointerEvent) {
  if (!flyout.value) return
  const el = event.target
  if (!(el instanceof Node)) return
  if (flyoutHost.value?.contains(el)) return
  const group = document.querySelector(
    `.sidebar-group[data-nav-group="${CSS.escape(flyout.value.title)}"]`,
  )
  if (group && group.contains(el)) return
  clearFlyoutHide()
  flyout.value = null
}
watch(
  nav,
  items => {
    const next = { ...expanded.value }
    for (const item of items) {
      if (item.kind !== 'group') continue
      if (next[item.title] === undefined)
        next[item.title] = item.children.some(child => menuKey(route.path) === child.path)
    }
    expanded.value = next
  },
  { immediate: true },
)
watch(
  () => route.path,
  path => {
    const key = menuKey(path)
    clearFlyoutHide()
    flyout.value = null
    for (const item of nav.value) {
      if (item.kind === 'group' && item.children.some(child => child.path === key))
        expanded.value = { ...expanded.value, [item.title]: true }
    }
  },
)
const factories = new Map<string, Component>()
function hostName(tab: WorkspaceTab) {
  return (
    'WorkspacePage_' +
    workspace.epoch.value +
    '_' +
    tab.key.replace(/[^a-z0-9]/gi, '_') +
    '_' +
    tab.version
  )
}
const included = computed(() => tabs.value.map(hostName))
function hostFor(tab: WorkspaceTab) {
  const name = hostName(tab)
  if (!factories.has(name))
    factories.set(
      name,
      markRaw(
        defineComponent({
          name,
          inheritAttrs: false,
          setup(_props, { attrs }) {
            return () =>
              h(WorkspacePage, { tab: attrs.tab as WorkspaceTab, view: attrs.view as VNode })
          },
        }),
      ),
    )
  return factories.get(name)!
}
watch(included, names => {
  for (const name of factories.keys()) if (!names.includes(name)) factories.delete(name)
})
function menuTarget(path: string) {
  return tabs.value.find(tab => tab.key === path)?.fullPath || path
}
function isActiveLeaf(path: string) {
  return menuKey(route.path) === path
}
/** Topbar export-center chrome: reuse tab if open (same as sidebar menuTarget). */
function openExports() {
  void router.push(menuTarget('/exports'))
}
function groupActive(item: NavGroup) {
  return item.children.some(child => isActiveLeaf(child.path))
}
async function logout() {
  if (personal.value && !personal.value.canLeave()) return
  const keys = tabs.value.map(tab => tab.key)
  if (!workspace.authorize(keys, '退出')) return
  keys.forEach(key => workspace.approved.add(key))
  try {
    try {
      if (!(await session.logout())) return
    } catch {
      /* Session clear still runs on server failure. */
    }
    await router.replace('/login')
  } finally {
    keys.forEach(key => workspace.approved.delete(key))
  }
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (
    personal.value?.isDirty ||
    personal.value?.isBusy ||
    tabs.value.some(tab => {
      const value = workspace.state(tab.key)
      return value.dirty || value.busy
    })
  ) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload)
  document.addEventListener('pointerdown', onDocPointerDown, true)
})
onBeforeUnmount(() => {
  clearFlyoutHide()
  window.removeEventListener('beforeunload', beforeUnload)
  document.removeEventListener('pointerdown', onDocPointerDown, true)
})
</script>
<template>
  <div class="workspace-shell" :data-sidebar-collapsed="collapsed || undefined">
    <button
      v-if="open"
      aria-label="关闭导航"
      class="fixed inset-0 z-60 bg-slate-950/40 lg:hidden"
      @click="closeMobile"
    />
    <aside
      :class="open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'"
      class="workspace-sidebar fixed inset-y-0 left-0 z-70 flex flex-col border-r border-slate-200 bg-white transition-[width,transform,padding] duration-200"
    >
      <RouterLink to="/" class="sidebar-brand" title="Twinkle" @click="closeMobile">
        <span class="sidebar-brand-mark" aria-hidden="true"><Sparkles :size="20" /></span>
        <span class="sidebar-label">Twinkle</span>
      </RouterLink>
      <nav
        aria-label="主导航"
        class="min-h-0 flex-1 space-y-1.5 overflow-y-auto overflow-x-visible"
        @scroll.passive="onNavScroll"
      >
        <template v-for="item in nav" :key="item.kind === 'leaf' ? item.path : item.title">
          <RouterLink
            v-if="item.kind === 'leaf'"
            :to="menuTarget(item.path)"
            :title="item.title"
            :aria-label="item.title"
            :class="isActiveLeaf(item.path) ? 'is-active' : ''"
            class="sidebar-link"
            @click="closeMobile"
          >
            <component :is="item.icon" :size="18" class="sidebar-icon shrink-0" />
            <span class="sidebar-primary-label truncate">{{ railTitle(item) }}</span>
            <ChevronRight
              v-if="isActiveLeaf(item.path)"
              :size="14"
              class="sidebar-chevron ml-auto shrink-0"
            />
          </RouterLink>
          <div
            v-else
            class="sidebar-group relative space-y-1"
            :data-nav-group="item.title"
            :data-active="groupActive(item) || undefined"
            @pointerenter="onGroupPointerEnter(item.title, $event)"
            @pointerleave="onGroupPointerLeave"
          >
            <button
              type="button"
              class="sidebar-link sidebar-group-trigger"
              :class="groupActive(item) ? 'is-active-group' : ''"
              :aria-expanded="
                collapsed && isDesktop() ? flyout?.title === item.title : !!expanded[item.title]
              "
              :aria-haspopup="collapsed ? 'menu' : undefined"
              :title="item.title"
              :aria-label="item.title"
              @click="toggleGroup(item.title)"
            >
              <component :is="item.icon" :size="18" class="sidebar-icon shrink-0" />
              <span class="sidebar-primary-label flex-1 truncate">{{ railTitle(item) }}</span>
              <ChevronDown
                :size="14"
                class="sidebar-chevron shrink-0 transition-transform"
                :class="expanded[item.title] ? 'rotate-0' : '-rotate-90'"
              />
            </button>
            <div
              v-show="expanded[item.title]"
              class="sidebar-inline-children space-y-1 border-l border-slate-100 ml-5 pl-2"
            >
              <RouterLink
                v-for="child in item.children"
                :key="child.path"
                :to="menuTarget(child.path)"
                :title="child.title"
                :class="isActiveLeaf(child.path) ? 'is-active' : ''"
                class="sidebar-link sidebar-child-link"
                @click="closeMobile"
              >
                <component :is="child.icon" :size="16" class="sidebar-icon shrink-0" />
                <span class="sidebar-label truncate">{{ child.title }}</span>
              </RouterLink>
            </div>
          </div>
        </template>
      </nav>
      <p class="sidebar-footer sidebar-version eyebrow">v0.1</p>
    </aside>
    <header class="workspace-topbar">
      <button
        type="button"
        class="icon-button icon-button-ghost icon-button-chrome workspace-navigation-toggle lg:hidden"
        :aria-label="open ? '关闭导航' : '打开导航'"
        :aria-expanded="open"
        title="导航"
        @click="toggleNav"
      >
        <MenuIcon :size="18" />
      </button>
      <WorkspaceTabs />
      <div class="workspace-account">
        <ThemeButton />
        <button
          v-if="session.exportsEnabled"
          type="button"
          class="icon-button icon-button-ghost icon-button-chrome"
          aria-label="导出中心"
          title="导出中心"
          :aria-current="isActiveLeaf('/exports') ? 'page' : undefined"
          @click="openExports"
        >
          <Download :size="16" />
        </button>
        <TodoReminder v-if="session.workbenchVersion >= 2" />
        <button
          type="button"
          class="account-trigger"
          aria-label="打开个人中心"
          title="个人中心"
          @click="personal?.open()"
        >
          <UserAvatar :avatar="session.user?.avatar" />
        </button>
      </div>
    </header>
    <div v-if="notice" role="alert" class="workspace-notice">
      <span>{{ notice }}</span>
      <button
        type="button"
        class="icon-button icon-button-ghost"
        aria-label="关闭提示"
        @click="notice = ''"
      >
        <X :size="14" />
      </button>
    </div>
    <main id="main" class="workspace-content">
      <RouterView v-slot="{ Component }">
        <KeepAlive :include="included" :max="MAX_WORKSPACE_TABS">
          <component
            :is="hostFor(activeTab)"
            v-if="Component && activeTab?.route"
            :key="hostName(activeTab)"
            :tab="activeTab"
            :view="Component"
          />
        </KeepAlive>
        <WorkspaceOutletFallback
          v-if="activeTab && !(Component && activeTab.route)"
          :key="'outlet-fallback-' + activeTab.key + '-' + activeTab.version"
          :title="activeTab.title"
          :full-path="activeTab.fullPath"
        />
      </RouterView>
    </main>
    <Teleport to="body">
      <div
        v-if="collapsed && flyout && flyoutGroup"
        ref="flyoutHost"
        role="menu"
        :aria-label="flyoutGroup.title"
        class="sidebar-flyout"
        :style="{ left: flyout.x + 'px', top: flyout.y + 'px' }"
        @pointerenter="onFlyoutPointerEnter"
        @pointerleave="onFlyoutPointerLeave"
      >
        <p class="sidebar-flyout-title">{{ flyoutGroup.title }}</p>
        <RouterLink
          v-for="child in flyoutGroup.children"
          :key="child.path"
          role="menuitem"
          :to="menuTarget(child.path)"
          :class="isActiveLeaf(child.path) ? 'is-active' : ''"
          class="sidebar-flyout-item"
          @click="closeMobile"
          >{{ child.title }}</RouterLink
        >
      </div>
    </Teleport>
    <PersonalCenter ref="personal" @logout="logout" />
  </div>
</template>
<style scoped>
.workspace-shell {
  height: 100dvh;
  min-height: 0;
}
.workspace-topbar {
  position: relative;
  z-index: 50;
  display: flex;
  align-items: center;
  gap: 8px;
  height: var(--workspace-header);
  padding-inline: 12px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
}
/* Desktop: permanent collapsed rail — hide Codex ghost expand/collapse; keep mobile hamburger. */
@media (min-width: 1024px) {
  .workspace-navigation-toggle {
    display: none !important;
  }
}
/* chrome sizing/skin: shared .icon-button-ghost + .icon-button-chrome */
.workspace-account {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 6px;
}
.workspace-content {
  width: 100%;
  max-width: none;
  height: calc(100dvh - var(--workspace-header));
  margin: 0;
  padding: var(--workspace-padding);
  overflow: hidden;
}
.workspace-sidebar {
  width: var(--workspace-sidebar);
  padding: 28px 20px;
}
/* Brand: ERP-like ~48–50 row; mark ≤32; title 14–16 semibold */
.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 48px;
  margin-bottom: 16px;
  padding: 0 8px;
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.01em;
  text-decoration: none;
}
.sidebar-brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: var(--control-radius);
  background: var(--ink);
  color: var(--surface);
}
/* Links: control-radius (~6), 14px type, 48–56 row, 12–16 icon gap */
.sidebar-link {
  display: flex;
  align-items: center;
  gap: 14px;
  min-height: 48px;
  padding: 12px 12px;
  border-radius: var(--control-radius);
  color: var(--ink-muted);
  font-size: 14px;
  line-height: 20px;
  text-decoration: none;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}
.sidebar-group-trigger {
  width: 100%;
  text-align: left;
  font-weight: 500;
  border: 0;
  background: transparent;
  cursor: pointer;
  color: var(--ink-secondary);
}
.sidebar-child-link {
  min-height: 44px;
  padding-top: 10px;
  padding-bottom: 10px;
}
.sidebar-link:hover {
  background: var(--surface-hover);
  color: var(--ink);
}
.sidebar-link.is-active {
  background: var(--accent-bg);
  color: var(--accent-ink);
  font-weight: 600;
}
.sidebar-group[data-active='true'] > .sidebar-link,
.sidebar-link.is-active-group {
  background: color-mix(in srgb, var(--accent-bg) 55%, transparent);
  color: var(--accent-ink);
}
.sidebar-flyout {
  position: fixed;
  z-index: 90;
  min-width: 176px;
  max-width: 240px;
  padding: 6px;
  border: 1px solid var(--line);
  border-radius: var(--panel-radius);
  background: var(--surface);
  box-shadow: var(--floating-shadow);
}
.sidebar-flyout-title {
  margin: 0;
  padding: 6px 8px;
  color: var(--ink-muted);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.sidebar-flyout-item {
  display: block;
  padding: 8px;
  border-radius: var(--control-radius);
  color: var(--ink);
  font-size: 13px;
  text-decoration: none;
}
.sidebar-flyout-item:hover {
  background: var(--surface-hover);
}
.sidebar-flyout-item.is-active {
  background: color-mix(in srgb, var(--accent-bg) 80%, transparent);
  color: var(--accent-ink);
  font-weight: 600;
}
@media (max-width: 1023px) {
  .sidebar-flyout {
    display: none !important;
  }
}
@media (min-width: 1024px) {
  .workspace-shell {
    padding-left: var(--workspace-sidebar);
    transition: padding-left 0.2s ease;
  }
  .workspace-shell[data-sidebar-collapsed='true'] {
    padding-left: var(--workspace-sidebar-collapsed);
  }
  .workspace-shell > aside.workspace-sidebar {
    width: var(--workspace-sidebar);
    padding: 12px 10px;
  }
  .workspace-shell[data-sidebar-collapsed='true'] > aside.workspace-sidebar {
    width: var(--workspace-sidebar-collapsed);
    padding: 12px 5px;
    overflow: visible;
  }
  .workspace-shell[data-sidebar-collapsed='true'] .sidebar-brand {
    justify-content: center;
    margin-bottom: 12px;
    padding-inline: 0;
    gap: 0;
  }
  .workspace-shell[data-sidebar-collapsed='true'] .sidebar-label,
  .workspace-shell[data-sidebar-collapsed='true'] .sidebar-chevron,
  .workspace-shell[data-sidebar-collapsed='true'] .sidebar-footer,
  .workspace-shell[data-sidebar-collapsed='true'] .sidebar-inline-children {
    display: none !important;
  }
  /* Collapsed primary: icon above + short label below, centered (ERP rail look; Twinkle tokens) */
  .workspace-shell[data-sidebar-collapsed='true'] .sidebar-link {
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 4px;
    min-height: 56px;
    padding: 8px 2px;
  }
  .workspace-shell[data-sidebar-collapsed='true'] .sidebar-primary-label {
    display: block;
    width: 100%;
    max-width: 100%;
    margin: 0;
    padding: 0 1px;
    flex: none;
    font-size: var(--workspace-sidebar-collapsed-label);
    line-height: 1.2;
    font-weight: 500;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .workspace-shell[data-sidebar-collapsed='true'] .sidebar-link.is-active {
    background: color-mix(in srgb, var(--accent-bg) 80%, transparent);
  }
  .workspace-shell > aside.workspace-sidebar > a.sidebar-brand {
    margin-bottom: 12px;
  }
}
</style>
