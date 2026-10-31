import { defineStore } from 'pinia'
import { ref } from 'vue'
import { sessionApi, type User, type Menu } from '../api/session'
import { workspace } from '../features/workspace/runtime'
import { hydrateWorkspaceMenus } from '../features/workspace/model'
import { reportsApi } from '../api/reports'
import { workbenchApi } from '../api/workbench'
import {
  activateDraftContext,
  clearActiveDraft,
  confirmDraftLogout,
  draftContext,
} from '../features/designer/drafts'
import { getToken, setToken, clearToken } from '../features/auth/token'

export const useSession = defineStore('session', () => {
  const user = ref<User | null>(null)
  const permissions = ref<string[]>([])
  const menus = ref<Menu[]>([])
  const loaded = ref(false)
  const exportsEnabled = ref(false)
  const workbenchEnabled = ref(false)
  const workbenchError = ref('')
  const workbenchVersion = ref(0)
  const workbenchTotalEnabled = ref(false)
  function clear(broadcast = true) {
    workspace.reset()
    clearActiveDraft(broadcast)
    clearToken()
    user.value = null
    permissions.value = []
    menus.value = []
    loaded.value = false
    exportsEnabled.value = false
    workbenchEnabled.value = false
    workbenchError.value = ''
    workbenchVersion.value = 0
    workbenchTotalEnabled.value = false
  }
  async function load() {
    const token = getToken()
    const [info, routes, reports] = await Promise.all([
      sessionApi.info(),
      sessionApi.menus(),
      reportsApi.available().catch(() => false),
    ])
    const declaration = info.personalWorkbench
    workbenchVersion.value =
      token === getToken() && declaration?.enabled === true ? declaration.version || 0 : 0
    workbenchTotalEnabled.value =
      token === getToken() && declaration?.enabled === true && declaration.documentTotal === true
    const advertised = declaration?.enabled === true && workbenchVersion.value >= 2
    const workbench = advertised
      ? await workbenchApi
          .available()
          .then(enabled => ({ enabled, error: '' }))
          .catch(cause => ({
            enabled: false,
            error: cause instanceof Error ? cause.message : '工作台能力查询失败',
          }))
      : { enabled: false, error: '' }
    exportsEnabled.value = token === getToken() && reports
    workbenchEnabled.value = token === getToken() && workbench.enabled
    workbenchError.value = token === getToken() ? workbench.error : ''
    user.value = info.user
    activateDraftContext(
      draftContext(
        window.location.origin,
        import.meta.env.VITE_API_BASE || '/api',
        import.meta.env.VITE_DRAFT_SCOPE || '',
        user.value.userId,
      ),
    )
    permissions.value = Array.isArray(info.permissions) ? info.permissions : []
    menus.value = routes.data || []
    hydrateWorkspaceMenus(menus.value)
    workspace.refreshTitles()
    loaded.value = true
  }
  async function refreshWorkbench() {
    const token = getToken()
    try {
      const enabled = await workbenchApi.available()
      if (token !== getToken()) return
      workbenchEnabled.value = enabled
      workbenchError.value = ''
    } catch (cause) {
      if (token !== getToken()) return
      workbenchEnabled.value = false
      workbenchError.value = cause instanceof Error ? cause.message : '工作台能力查询失败'
    }
  }
  async function login(input: { username: string; password: string; code: string; uuid: string }) {
    const result = await sessionApi.login(input)
    if (typeof result.token !== 'string' || !result.token)
      throw new Error('服务未返回有效会话，请联系管理员。')
    setToken(result.token)
    try {
      await load()
    } catch (error) {
      clear()
      throw error
    }
  }
  async function refreshUser(signal?: AbortSignal) {
    const owner = user.value?.userId,
      token = getToken(),
      result = await sessionApi.info(signal),
      next = result.user
    if (
      token !== getToken() ||
      !next ||
      String(next.userId) !== String(owner) ||
      String(user.value?.userId) !== String(owner)
    )
      throw new Error('会话已变化，请重新登录。')
    user.value = next
  }
  async function logout() {
    if (!confirmDraftLogout()) return false
    try {
      await sessionApi.logout()
    } finally {
      clear()
    }
    return true
  }
  function can(permission: string) {
    return permissions.value.includes('*:*:*') || permissions.value.includes(permission)
  }
  return {
    user,
    menus,
    permissions,
    loaded,
    exportsEnabled,
    workbenchEnabled,
    workbenchError,
    workbenchVersion,
    workbenchTotalEnabled,
    refreshWorkbench,
    clear,
    load,
    login,
    logout,
    refreshUser,
    can,
  }
})
