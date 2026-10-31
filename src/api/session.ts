import { request, type ApiResult } from './client'

export interface User {
  userId: number | string
  userName: string
  nickName: string
  avatar?: string
}
export interface Menu {
  path: string
  name?: string
  hidden?: boolean
  component?: string
  perms?: string
  meta?: { title?: string; shortTitle?: string; icon?: string }
  children?: Menu[]
}

export interface LoginResponse extends ApiResult<void> {
  token?: string
  pwd_expire?: boolean
}
export interface CaptchaResponse extends ApiResult<void> {
  captchaEnabled?: boolean
  uuid?: string
  img?: string
}
export interface PersonalWorkbenchCapabilities {
  enabled: boolean
  version: number
  mode?: string
  personalOnly?: boolean
  documentTotal?: boolean
}
export interface SessionInfoResponse extends ApiResult<void> {
  user: User
  roles: string[]
  posts: string[]
  permissions: string[]
  platformStores?: string[] | null
  columnPermissions?: string[] | null
  personalWorkbench?: PersonalWorkbenchCapabilities
}

export const sessionApi = {
  captcha: () => request<void, CaptchaResponse>('/captchaImage', { anonymous: true }),
  login: (body: { username: string; password: string; code: string; uuid: string }) =>
    request<void, LoginResponse>('/login', { method: 'POST', body, anonymous: true }),
  info: (signal?: AbortSignal) => request<void, SessionInfoResponse>('/getInfo', { signal }),
  menus: () => request<Menu[]>('/getRouters'),
  logout: () => request('/logout', { method: 'POST' }),
}
