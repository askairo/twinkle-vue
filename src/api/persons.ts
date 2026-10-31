import { request, ApiError } from './client'

/** 选人白名单字段；displayName ≡ nickName。不含手机/邮箱/角色。 */
export interface PersonCandidate {
  userId: number | string
  userName: string
  nickName: string
}

export interface PersonSearchQuery {
  keyword?: string
  limit?: number
}

function asCandidates(rows: PersonCandidate[] | undefined): PersonCandidate[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(
    (row): row is PersonCandidate =>
      row != null &&
      row.userId != null &&
      typeof row.userName === 'string' &&
      row.userName.length > 0 &&
      typeof row.nickName === 'string',
  )
}

function requiredData<T>(data: T | undefined): T {
  if (data === undefined) throw new ApiError('选人服务返回数据不完整，请刷新重试。', 502)
  return data
}

export const personsApi = {
  /** 搜索启用账号；登录即可，不要求用户管理权限。 */
  search: async (query: PersonSearchQuery = {}, signal?: AbortSignal) =>
    asCandidates(
      requiredData(
        (
          await request<PersonCandidate[]>('/system/person-picker/search', {
            query: { ...query },
            signal,
          })
        ).data,
      ),
    ),
  /** 回显已选账号；仅返回仍启用者，缺失由 UI 标失效。 */
  resolve: async (userNames: string[], signal?: AbortSignal) => {
    const names = [...new Set(userNames.map(name => name.trim()).filter(Boolean))].slice(0, 30)
    if (!names.length) return [] as PersonCandidate[]
    return asCandidates(
      requiredData(
        (
          await request<PersonCandidate[]>('/system/person-picker/resolve', {
            query: { userNames: names.join(',') },
            signal,
          })
        ).data,
      ),
    )
  },
}
