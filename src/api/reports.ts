import { request, ApiError } from './client'
export interface ReportTask {
  id: string
  reportNum: string
  reportName: string
  bizModel: string
  status: string
  fileName?: string
  fileType?: string
  tc?: number | string
  createTime?: string
  createName?: string
  failureMessage?: string
}
export interface ReportDownload {
  url: string
  fileName: string
  expiresInSeconds: number
}
export const reportsApi = {
  available: async () =>
    (await request<{ enabled: boolean }>('/common/report/capabilities')).data?.enabled === true,
  list: (
    query: { pageNum: number; pageSize: number; fileName?: string; status?: string },
    signal?: AbortSignal,
  ) =>
    request<ReportTask>('/common/report/list', {
      method: 'POST',
      query: { pageNum: query.pageNum, pageSize: query.pageSize },
      body: { fileName: query.fileName, status: query.status ? [query.status] : [] },
      signal,
    }),
  link: async (id: string, signal?: AbortSignal) => {
    const data = (
      await request<ReportDownload>(`/common/report/${encodeURIComponent(id)}/download-link`, {
        method: 'POST',
        signal,
      })
    ).data
    if (!data) throw new ApiError('服务未返回下载链接。', 502)
    const url = new URL(data.url)
    if (!['http:', 'https:'].includes(url.protocol)) throw new ApiError('下载链接协议无效。', 502)
    return data
  },
}
