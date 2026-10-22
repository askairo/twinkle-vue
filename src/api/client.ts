export interface ApiResult<T = unknown> {
  code: number
  msg?: string
  data?: T
  rows?: T[]
  total?: number
  [key: string]: unknown
}

export class ApiError extends Error {
  constructor(message: string, public readonly code: number) { super(message) }
}

/** Calls the Twinkle JSON API. Never logs request bodies or credentials. */
export async function request<T = unknown>(path: string, options: {
  method?: string; body?: unknown; query?: Record<string, unknown>; anonymous?: boolean; signal?: AbortSignal
} = {}): Promise<ApiResult<T>> {
  const base = import.meta.env?.VITE_API_BASE || '/api'
  const url = new URL(`${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`, window.location.origin)
  for (const [key, value] of Object.entries(options.query || {})) {
    if (value !== undefined && value !== null && value !== '') {
      if (Array.isArray(value)) value.forEach(item => url.searchParams.append(key, String(item)))
      else url.searchParams.set(key, String(value))
    }
  }
  const token = sessionStorage.getItem('twinkle.token')
  const headers: Record<string, string> = { Accept: 'application/json' }
  const multipart = typeof FormData !== 'undefined' && options.body instanceof FormData
  if (options.body !== undefined && !multipart) headers['Content-Type'] = 'application/json'
  if (token && !options.anonymous) headers.Authorization = `Bearer ${token}`
  let response: Response
  try {
    response = await fetch(url, {
      method: options.method || 'GET', headers,
      body: multipart ? options.body as FormData : options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal || AbortSignal.timeout(30_000),
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError('无法连接服务或请求超时，请确认后端已启动。', 0)
  }
  const payload = await response.json().catch(() => null) as ApiResult<T> | null
  const code = typeof payload?.code === 'number' ? payload.code : response.status
  if (response.status === 401 || code === 401) {
    sessionStorage.removeItem('twinkle.token')
    window.dispatchEvent(new Event('twinkle:unauthorized'))
  }
  if (!response.ok || !payload || code !== 200) {
    const message = payload?.msg || ([502, 503, 504].includes(response.status)
      ? '暂时无法连接后端，请确认服务已启动后重试。'
      : `请求失败（${response.status}），请稍后重试。`)
    throw new ApiError(message, code)
  }
  return payload
}
