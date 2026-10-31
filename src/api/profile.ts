import { request, ApiError } from './client'
import type { User } from './session'
import type { ApiResult } from './client'
export interface ProfileInput {
  nickName: string
  email: string
  phonenumber: string
  sex: string
}
export interface ProfileUser extends User {
  email?: string
  phonenumber?: string
  sex?: string
  dept?: { deptName?: string }
}
export interface Profile {
  user: ProfileUser
  roleGroup: string
  postGroup: string
}
export interface ProfileResponse extends ApiResult<ProfileUser> {
  roleGroup?: string
  postGroup?: string
}
export function profileInput(user?: Partial<ProfileInput>): ProfileInput {
  return {
    nickName: user?.nickName || '',
    email: user?.email || '',
    phonenumber: user?.phonenumber || '',
    sex: ['0', '1', '2'].includes(user?.sex || '') ? user!.sex! : '2',
  }
}
/** Only current-user editable fields are ever sent; identifiers and authorization fields are excluded. */
export function profilePayload(input: ProfileInput): ProfileInput {
  return {
    nickName: input.nickName.trim(),
    email: input.email.trim(),
    phonenumber: input.phonenumber.trim(),
    sex: ['0', '1', '2'].includes(input.sex) ? input.sex : '2',
  }
}
export const profileApi = {
  async get(signal?: AbortSignal): Promise<Profile> {
    const result = await request<ProfileUser, ProfileResponse>('/system/user/profile', { signal })
    if (!result.data || result.data.userId == null || typeof result.data.userName !== 'string')
      throw new ApiError('个人资料不完整，请重试。', 502)
    return {
      user: result.data,
      roleGroup: typeof result.roleGroup === 'string' ? result.roleGroup : '',
      postGroup: typeof result.postGroup === 'string' ? result.postGroup : '',
    }
  },
  async update(input: ProfileInput, signal?: AbortSignal) {
    const body = profilePayload(input)
    if (!body.nickName) throw new ApiError('请填写昵称，不能只包含空白。', 400)
    if (body.nickName.length > 30 || body.email.length > 50 || body.phonenumber.length > 11)
      throw new ApiError('昵称、邮箱或手机号超过允许长度。', 400)
    return request('/system/user/profile', { method: 'PUT', body, signal })
  },
}
/** Never request remote URLs or inject an authorization token into an image URL. */
export function avatarFileId(value?: string): string | undefined {
  if (!value?.startsWith('/') || value.startsWith('//')) return
  try {
    const url = new URL(value, 'https://avatar.invalid')
    if (
      !['/oss/getObject', '/api/oss/getObject'].includes(url.pathname) ||
      [...url.searchParams.keys()].some(key => key !== 'fileId')
    )
      return
    const id = url.searchParams.get('fileId')
    if (id && /^[\w-]{1,100}$/.test(id)) return id
  } catch {}
}
