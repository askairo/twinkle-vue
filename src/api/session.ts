import { request } from './client'

export interface User { userId: number | string; userName: string; nickName: string; avatar?: string }
export interface Menu { path: string; name?: string; hidden?: boolean; component?: string; meta?: { title?: string; icon?: string }; children?: Menu[] }

export const sessionApi = {
  captcha: () => request('/captchaImage', { anonymous: true }),
  login: (body: { username: string; password: string; code: string; uuid: string }) => request('/login', { method: 'POST', body, anonymous: true }),
  info: (signal?: AbortSignal) => request('/getInfo', { signal }),
  menus: () => request<Menu[]>('/getRouters'),
  logout: () => request('/logout', { method: 'POST' }),
}
