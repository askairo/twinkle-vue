import { computed, markRaw, ref } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { fifoVictim, menuKey, recentFallback, restoreMenuKeys, workspaceLeaves } from './model'
export interface PageState {
  dirty?: boolean
  busy?: boolean
  logoutSensitive?: boolean
}
export interface WorkspaceTab {
  key: string
  title: string
  fullPath: string
  route?: RouteLocationNormalizedLoaded
  version: number
}
const tabs = ref<WorkspaceTab[]>([]),
  activeKey = ref('/'),
  notice = ref(''),
  revision = ref(0),
  epoch = ref(0)
const states = new Map<string, Map<symbol, () => PageState>>(),
  approved = new Set<string>()
let scope = '',
  history: string[] = [],
  storageKey = ''
function newTab(key: string): WorkspaceTab {
  return {
    key,
    title: workspaceLeaves().find(menu => menu.path === key)?.title || '尚未接入',
    fullPath: key === 'unavailable' ? '/' : key,
    version: 0,
  }
}
function persist() {
  if (!storageKey) return
  try {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify(tabs.value.map(tab => tab.key).filter(key => key !== 'unavailable')),
    )
  } catch {
    /* Memory workspace remains usable. */
  }
}
function reset() {
  epoch.value++
  if (storageKey)
    try {
      sessionStorage.removeItem(storageKey)
    } catch {}
  tabs.value = []
  activeKey.value = '/'
  states.clear()
  approved.clear()
  history = []
  scope = ''
  storageKey = ''
  notice.value = ''
  revision.value++
}
function ensure(userId: string | number, allowed: string[], currentPath: string) {
  const next = JSON.stringify([
    location.origin,
    import.meta.env.VITE_API_BASE || '/api',
    import.meta.env.VITE_DRAFT_SCOPE || '',
    String(userId),
  ])
  if (scope === next) return
  reset()
  scope = next
  storageKey = 'twinkle.workspace.menus.v1:' + encodeURIComponent(next)
  let raw: unknown
  try {
    raw = JSON.parse(sessionStorage.getItem(storageKey) || 'null')
  } catch {}
  tabs.value = restoreMenuKeys(raw, allowed, menuKey(currentPath)).map(newTab)
  if (!tabs.value.some(tab => tab.key === '/')) tabs.value.unshift(newTab('/'))
}
function accept(route: RouteLocationNormalizedLoaded, activate = true) {
  const key = menuKey(route.path)
  let tab = tabs.value.find(item => item.key === key)
  // Commit-time FIFO is intentionally unconditional; cancelled navigation never discards a tab.
  if (!tab) {
    const victim = fifoVictim(
      tabs.value.map(item => item.key),
      key,
    )
    if (victim) remove(victim)
    tab = newTab(key)
    tabs.value.push(tab)
    tab = tabs.value.at(-1)!
  }
  tab.route = markRaw({ ...route, matched: [...route.matched] })
  tab.fullPath = route.fullPath
  if (activate) {
    activeKey.value = key
    history = history.filter(item => item !== key)
    history.push(key)
    notice.value = ''
  }
  persist()
}
function register(key: string, get: () => PageState) {
  const token = Symbol()
  if (!states.has(key)) states.set(key, new Map())
  states.get(key)!.set(token, get)
  revision.value++
  return () => {
    states.get(key)?.delete(token)
    revision.value++
  }
}
function state(key: string): PageState {
  void revision.value
  let dirty = false,
    busy = false,
    logoutSensitive = false
  for (const get of states.get(key)?.values() || []) {
    const value = get()
    dirty ||= !!value.dirty
    busy ||= !!value.busy
    logoutSensitive ||= !!value.logoutSensitive
  }
  return { dirty, busy, logoutSensitive }
}
function authorize(keys: string[], action = '关闭') {
  if (keys.some(key => state(key).busy)) {
    notice.value = '页面正在处理，请完成后再' + action + '。'
    return false
  }
  const dirty = keys.filter(
    key => state(key).dirty || (action === '退出' && state(key).logoutSensitive),
  )
  const names = dirty
    .map(key => tabs.value.find(tab => tab.key === key)?.title || '页面')
    .join('、')
  const question =
    action === '退出'
      ? `${names}的当前编辑状态将关闭，未保存内容将丢失，本机流程草稿也会清理。确认退出？`
      : `${names}有未保存内容，确认${action}并放弃？`
  if (dirty.length && !window.confirm(question)) return false
  return true
}
function remove(key: string) {
  tabs.value = tabs.value.filter(tab => tab.key !== key)
  states.delete(key)
  history = history.filter(item => item !== key)
  approved.delete(key)
  persist()
  revision.value++
}
function allowLeave(key: string, to?: { path: string }) {
  return (
    approved.has(key) ||
    (!!to &&
      to.path !== '/login' &&
      menuKey(to.path) !== key &&
      tabs.value.some(tab => tab.key === key))
  )
}
function refreshTitles() {
  for (const tab of tabs.value) {
    const title = workspaceLeaves().find(menu => menu.path === tab.key)?.title
    if (title) tab.title = title
  }
}
export const workspace = {
  tabs,
  activeKey,
  notice,
  epoch,
  ensure,
  accept,
  reset,
  register,
  state,
  authorize,
  remove,
  approved,
  allowLeave,
  persist,
  refreshTitles,
  fallback: (key: string) =>
    recentFallback(
      tabs.value.map(tab => tab.key),
      history,
      key,
    ),
  active: computed(() => tabs.value.find(tab => tab.key === activeKey.value)),
}
