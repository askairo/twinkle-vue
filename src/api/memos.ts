import { request, ApiError } from './client'

export interface MemoRow {
  id: string
  title: string
  content?: string
  remark?: string
  ownerId?: string
  createBy?: string
  createName?: string
  createTime?: string
  updateTime?: string
}

export interface MemoInput {
  title: string
  content?: string
  remark?: string
}

export interface MemoQuery {
  keyword?: string
  pageNum?: number
  pageSize?: number
  createdFrom?: string
  createdTo?: string
}

const base = '/biz/memos'

function required<T>(data: T | undefined): T {
  if (data === undefined) throw new ApiError('备忘服务返回数据不完整，请刷新重试。', 502)
  return data
}

export const memosApi = {
  list: (query: MemoQuery, signal?: AbortSignal) =>
    request<MemoRow>(base, { query: { ...query }, signal }),
  detail: async (id: string, signal?: AbortSignal) =>
    required((await request<MemoRow>(`${base}/${encodeURIComponent(id)}`, { signal })).data),
  create: async (body: MemoInput, signal?: AbortSignal) =>
    required((await request<string>(base, { method: 'POST', body, signal })).data),
  update: (id: string, body: MemoInput, signal?: AbortSignal) =>
    request(`${base}/${encodeURIComponent(id)}`, { method: 'PUT', body, signal }),
  remove: (id: string, signal?: AbortSignal) =>
    request(`${base}/${encodeURIComponent(id)}`, { method: 'DELETE', signal }),
}
