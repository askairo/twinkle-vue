import { ApiError, request } from './client'
import { getToken, clearToken } from '../features/auth/token'

export async function upload(file: File) {
  const body = new FormData()
  body.append('file', file)
  return request<string>('/oss/upload', { method: 'POST', body })
}

/** Downloads through the authenticated API, never placing the token in a URL. */
export async function download(fileId: string, signal?: AbortSignal) {
  const base = import.meta.env.VITE_API_BASE || '/api'
  const response = await fetch(`${base}/oss/download?fileId=${encodeURIComponent(fileId)}`, {
    headers: { Authorization: `Bearer ${getToken() || ''}` },
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(30_000)])
      : AbortSignal.timeout(30_000),
  })
  if (response.headers.get('content-type')?.includes('application/json')) {
    const result = await response.json()
    if (result.code === 401) {
      clearToken()
      window.dispatchEvent(new Event('twinkle:unauthorized'))
    }
    throw new ApiError(result.msg || '下载失败', result.code || response.status)
  }
  if (!response.ok) throw new ApiError('下载失败，请稍后重试。', response.status)
  return response.blob()
}
