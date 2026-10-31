import { request, ApiError } from './client'
import type { ApprovalParticipant } from './approval'
import type { WorkflowStep } from './workflowProgress'

export interface BizExampleAttachment {
  id?: string
  fileId: string
  fileName: string
  contentType?: string
}
export interface BizExampleContact {
  id?: string
  name?: string
  phone?: string
  email?: string
  position?: string
  primaryContact: boolean
}
export interface BizExample {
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
  contacts: BizExampleContact[]
  qualifications?: BizExampleAttachment[]
}
export interface BizExampleInput {
  createRequestKey?: string
  bizExampleName: string
  shortName: string
  creditCode: string
  address: string
  remark: string
  revision?: number
  contacts: BizExampleContact[]
  qualificationFileIds?: string[]
}
export interface BizExampleQuery {
  todo?: string
  personParam?: string[]
  keyword?: string
  status?: string
  pageNum?: number
  pageSize?: number
  createdFrom?: string
  createdTo?: string
}
export type BizExampleStep = WorkflowStep
export interface BizExampleRecord {
  taskDefName?: string
  approvedName?: string
  approvedBy?: string
  approvedTime?: string
  remark?: string
  state?: number
}
export interface BizExampleApproval {
  progress: BizExampleStep[]
  tasks: ApprovalParticipant[]
  records: { records?: BizExampleRecord[] }[]
  currentTaskId?: string
  canApprove: boolean
}
const base = '/biz/biz-examples'
function required<T>(data: T | undefined): T {
  if (data === undefined) throw new ApiError('业务服务返回数据不完整，请刷新重试。', 502)
  return data
}
async function mutation<T>(operation: Promise<T>): Promise<T> {
  const result = await operation
  window.dispatchEvent(new Event('twinkle:workbench-changed'))
  return result
}
export const bizExamplesApi = {
  export: async (query: BizExampleQuery, signal?: AbortSignal) =>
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
  list: (query: BizExampleQuery, signal?: AbortSignal) =>
    request<BizExample>(base, { query: { ...query }, signal }),
  counts: async (query: BizExampleQuery, signal?: AbortSignal) =>
    required(
      (
        await request<{ status: string; count: number }[]>(`${base}/tabs`, {
          query: { ...query },
          signal,
        })
      ).data,
    ),
  detail: async (id: string, signal?: AbortSignal) =>
    required((await request<BizExample>(`${base}/${encodeURIComponent(id)}`, { signal })).data),
  approval: async (id: string, signal?: AbortSignal) =>
    required(
      (await request<BizExampleApproval>(`${base}/${encodeURIComponent(id)}/approval`, { signal }))
        .data,
    ),
  create: async (body: BizExampleInput, submit: boolean, signal?: AbortSignal) =>
    required(
      (await mutation(request<string>(base, { method: 'POST', query: { submit }, body, signal })))
        .data,
    ),
  update: (id: string, body: BizExampleInput, submit: boolean, signal?: AbortSignal) =>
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
  approve: (
    id: string,
    body: { taskId: string; state: number; remark: string },
    signal?: AbortSignal,
  ) =>
    mutation(
      request(`${base}/${encodeURIComponent(id)}/approval`, { method: 'POST', body, signal }),
    ),
}
