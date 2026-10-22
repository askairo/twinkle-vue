import { defineStore } from 'pinia'
import { ref } from 'vue'
import { sessionApi, type User, type Menu } from '../api/session'

export const useSession = defineStore('session', () => {
  const user = ref<User | null>(null)
  const permissions = ref<string[]>([])
  const menus = ref<Menu[]>([])
  const loaded = ref(false)
  function clear() {
    sessionStorage.removeItem('twinkle.token')
    user.value = null; permissions.value = []; menus.value = []; loaded.value = false
  }
  async function load() {
    const [info, routes] = await Promise.all([sessionApi.info(), sessionApi.menus()])
    user.value = info.user as User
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
  async function logout() {
    try { await sessionApi.logout() } finally { clear() }
  }
  function can(permission: string) {
    return permissions.value.includes('*:*:*') || permissions.value.includes(permission)
  }
  return { user, menus, permissions, loaded, clear, load, login, logout, can }
})
