import { request, ApiError } from './client'

export interface ExampleAttachment {
  id?: string
  fileId: string
  fileName: string
  contentType?: string
}
export interface ExampleContact {
  id?: string
  name?: string
  phone?: string
  email?: string
  position?: string
  primaryContact: boolean
}
export interface Example {
  id: string
  bizExampleCode: string
  bizExampleName: string
  shortName?: string
  creditCode?: string
  address?: string
  remark?: string
  approvalStatus: string
  applicantId: string
  applicantName: string
  revision: number
  createTime?: string
  updateTime?: string
  contacts: ExampleContact[]
  qualifications?: ExampleAttachment[]
}
export interface ExampleInput {
  createRequestKey?: string
  bizExampleName: string
  shortName: string
  creditCode: string
  address: string
  remark: string
  revision?: number
  contacts: ExampleContact[]
  qualificationFileIds?: string[]
}
export interface ExampleQuery {
  todo?: string
  personParam?: string[]
  keyword?: string
  status?: string
  pageNum?: number
  pageSize?: number
  createdFrom?: string
  createdTo?: string
}
const base = '/examples'
function required<T>(data: T | undefined): T {
  if (data === undefined) throw new ApiError('业务服务返回数据不完整，请刷新重试。', 502)
  return data
}
async function mutation<T>(operation: Promise<T>): Promise<T> {
  const result = await operation
  window.dispatchEvent(new Event('twinkle:workbench-changed'))
  return result
}
export const examplesApi = {
  export: async (query: ExampleQuery, signal?: AbortSignal) =>
    required(
      (
        await request<string>(`${base}/export`, {
          method: 'POST',
          query: {
            keyword: query.keyword,
            status: query.status,
            createdFrom: query.createdFrom,
            createdTo: query.createdTo,
            ...(query.todo ? { todo: query.todo, personParam: query.personParam } : {}),
          },
          signal,
        })
      ).data,
    ),
  list: (query: ExampleQuery, signal?: AbortSignal) =>
    request<Example>(base, { query: { ...query }, signal }),
  counts: async (query: ExampleQuery, signal?: AbortSignal) =>
    required(
      (
        await request<{ status: string; count: number }[]>(`${base}/tabs`, {
          query: { ...query },
          signal,
        })
      ).data,
    ),
  detail: async (id: string, signal?: AbortSignal) =>
    required((await request<Example>(`${base}/${encodeURIComponent(id)}`, { signal })).data),
  create: async (body: ExampleInput, submit: boolean, signal?: AbortSignal) =>
    required(
      (await mutation(request<string>(base, { method: 'POST', query: { submit }, body, signal })))
        .data,
    ),
  update: (id: string, body: ExampleInput, submit: boolean, signal?: AbortSignal) =>
    mutation(
      request(`${base}/${encodeURIComponent(id)}`, {
        method: 'PUT',
        query: { submit },
        body,
        signal,
      }),
    ),
  submit: (id: string, signal?: AbortSignal) =>
    mutation(request(`${base}/${encodeURIComponent(id)}/submit`, { method: 'POST', signal })),
  remove: (id: string) =>
    mutation(request(`${base}/${encodeURIComponent(id)}`, { method: 'DELETE' })),
  duplicate: async (name: string, id?: string, signal?: AbortSignal) =>
    required(
      (await request<boolean>(`${base}/duplicate-name`, { query: { name, id }, signal })).data,
    ),
}
