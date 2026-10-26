import { defineStore } from 'pinia'
import { ref } from 'vue'
import { sessionApi, type User, type Menu } from '../api/session'
import { workspace } from '../features/workspace/runtime'
import { reportsApi } from '../api/reports'
import { activateDraftContext, clearActiveDraft, confirmDraftLogout, draftContext } from '../features/designer/drafts'

export const useSession = defineStore('session', () => {
  const user = ref<User | null>(null)
  const permissions = ref<string[]>([])
  const menus = ref<Menu[]>([])
  const loaded = ref(false)
  const exportsEnabled = ref(false)
  function clear(broadcast = true) {
    workspace.reset()
    clearActiveDraft(broadcast)
    sessionStorage.removeItem('twinkle.token')
    user.value = null; permissions.value = []; menus.value = []; loaded.value = false; exportsEnabled.value=false
  }
  async function load() {
    const token=sessionStorage.getItem('twinkle.token')
    const [info, routes, reports] = await Promise.all([sessionApi.info(), sessionApi.menus(), reportsApi.available().catch(()=>false)])
    exportsEnabled.value=token===sessionStorage.getItem('twinkle.token')&&reports
    user.value = info.user as User
    activateDraftContext(draftContext(window.location.origin, import.meta.env.VITE_API_BASE || '/api', import.meta.env.VITE_DRAFT_SCOPE || '', user.value.userId))
    permissions.value = Array.isArray(info.permissions) ? info.permissions as string[] : []
    menus.value = routes.data || []
    loaded.value = true
  }
  async function login(input: { username: string; password: string; code: string; uuid: string }) {
    const result = await sessionApi.login(input)
    if (typeof result.token !== 'string' || !result.token) throw new Error('服务未返回有效会话，请联系管理员。')
    sessionStorage.setItem('twinkle.token', result.token)
    try { await load() } catch (error) { clear(); throw error }
  }
  async function refreshUser(signal?:AbortSignal) {
    const owner=user.value?.userId,token=sessionStorage.getItem('twinkle.token'),result=await sessionApi.info(signal),next=result.user as User
    if(token!==sessionStorage.getItem('twinkle.token')||!next||String(next.userId)!==String(owner)||String(user.value?.userId)!==String(owner))throw new Error('会话已变化，请重新登录。')
    user.value=next
  }
  async function logout() {
    if (!confirmDraftLogout()) return false
    try { await sessionApi.logout() } finally { clear() }
    return true
  }
  function can(permission: string) {
    return permissions.value.includes('*:*:*') || permissions.value.includes(permission)
  }
  return { user, menus, permissions, loaded, exportsEnabled, clear, load, login, logout, refreshUser, can }
})
