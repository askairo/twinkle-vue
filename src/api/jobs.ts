import { request } from './client'

export interface JobRow {
  jobId: number | string
  jobName: string
  jobGroup?: string
  invokeTarget: string
  cronExpression: string
  misfirePolicy?: string
  concurrent?: string
  status: string
  remark?: string
  nextValidTime?: string
  createTime?: string
}

export interface JobInput {
  jobId?: number | string
  jobName: string
  jobGroup: string
  invokeTarget: string
  cronExpression: string
  misfirePolicy: string
  concurrent: string
  status: string
  remark?: string
}

export interface JobQuery {
  jobName?: string
  jobGroup?: string
  status?: string
  pageNum?: number
  pageSize?: number
}

export interface JobLogRow {
  jobLogId: number | string
  jobName?: string
  jobGroup?: string
  invokeTarget?: string
  jobMessage?: string
  status?: string
  exceptionInfo?: string
  startTime?: string
  stopTime?: string
  createTime?: string
}

export interface JobLogQuery {
  jobName?: string
  jobGroup?: string
  status?: string
  pageNum?: number
  pageSize?: number
}

const jobBase = '/monitor/job'
const logBase = '/monitor/jobLog'

export const jobsApi = {
  list: (query: JobQuery, signal?: AbortSignal) =>
    request<JobRow>(`${jobBase}/list`, { query: { ...query }, signal }),
  detail: async (jobId: number | string, signal?: AbortSignal) =>
    (await request<JobRow>(`${jobBase}/${encodeURIComponent(String(jobId))}`, { signal })).data,
  create: (body: JobInput, signal?: AbortSignal) =>
    request(jobBase, { method: 'POST', body, signal }),
  update: (body: JobInput, signal?: AbortSignal) =>
    request(jobBase, { method: 'PUT', body, signal }),
  changeStatus: (jobId: number | string, status: string, signal?: AbortSignal) =>
    request(`${jobBase}/changeStatus`, { method: 'PUT', body: { jobId, status }, signal }),
  run: (jobId: number | string, signal?: AbortSignal) =>
    request(`${jobBase}/run`, { method: 'PUT', body: { jobId }, signal }),
  remove: (jobIds: Array<number | string>, signal?: AbortSignal) =>
    request(`${jobBase}/${jobIds.map(id => encodeURIComponent(String(id))).join(',')}`, {
      method: 'DELETE',
      signal,
    }),
  logs: (query: JobLogQuery, signal?: AbortSignal) =>
    request<JobLogRow>(`${logBase}/list`, { query: { ...query }, signal }),
  cleanLogs: (signal?: AbortSignal) => request(`${logBase}/clean`, { method: 'DELETE', signal }),
}

export const jobStatusLabel = (status?: string) =>
  status === '0' ? '正常' : status === '1' ? '暂停' : status || '—'
export const jobLogStatusLabel = (status?: string) =>
  status === '0' ? '成功' : status === '1' ? '失败' : status || '—'
