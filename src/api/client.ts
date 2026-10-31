import { getToken, clearToken } from '../features/auth/token'
export interface ApiResult<T = unknown> {
  code: number
  msg?: string
  data?: T
  rows?: T[]
  total?: number
}
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly code: number,
  ) {
    super(message)
  }
}
interface Options {
  method?: string
  body?: unknown
  query?: Record<string, unknown>
  anonymous?: boolean
  signal?: AbortSignal
}
function unauthorized(code: number) {
  if (code === 401) {
    clearToken()
    window.dispatchEvent(new Event('twinkle:unauthorized'))
  }
}
async function transport(path: string, options: Options, accept: string) {
  const base = import.meta.env?.VITE_API_BASE || '/api'
  const url = new URL(
    `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`,
    window.location.origin,
  )
  for (const [key, value] of Object.entries(options.query || {})) {
    if (value !== undefined && value !== null && value !== '') {
      if (Array.isArray(value)) value.forEach(item => url.searchParams.append(key, String(item)))
      else url.searchParams.set(key, String(value))
    }
  }
  const token = getToken()
  const headers: Record<string, string> = { Accept: accept }
  const multipart = typeof FormData !== 'undefined' && options.body instanceof FormData
  if (options.body !== undefined && !multipart) headers['Content-Type'] = 'application/json'
  if (token && !options.anonymous) headers.Authorization = `Bearer ${token}`
  try {
    const response = await fetch(url, {
      method: options.method || 'GET',
      headers,
      body: multipart
        ? (options.body as FormData)
        : options.body === undefined
          ? undefined
          : JSON.stringify(options.body),
      signal: options.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(30_000)])
        : AbortSignal.timeout(30_000),
    })
    unauthorized(response.status)
    return response
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError('无法连接服务或请求超时，请确认后端已启动。', 0)
  }
}
/** JSON API; never logs request bodies or credentials. */
export async function request<T = unknown, R extends ApiResult<T> = ApiResult<T>>(
  path: string,
  options: Options = {},
): Promise<R> {
  const response = await transport(path, options, 'application/json')
  const payload = (await response.json().catch(() => null)) as ApiResult<T> | null
  const code = typeof payload?.code === 'number' ? payload.code : response.status
  if (response.status !== 401) unauthorized(code)
  if (!response.ok || !payload || code !== 200) {
    throw new ApiError(
      payload?.msg ||
        ([502, 503, 504].includes(response.status)
          ? '暂时无法连接后端，请确认服务已启动后重试。'
          : `请求失败（${response.status}），请稍后重试。`),
      code,
    )
  }
  return payload as R
}
/** Authenticated, streaming bounded XML. HTML/JSON errors never masquerade as BPMN. */
export async function requestXml(
  path: string,
  options: Options = {},
  maxBytes = 2 * 1024 * 1024,
): Promise<string> {
  const response = await transport(path, options, 'application/xml, text/xml')
  const reader = response.body?.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await reader?.cancel()
    throw new ApiError('流程 XML 超过 2MiB。', 413)
  }
  if (reader) {
    try {
      for (;;) {
        const part = await reader.read()
        if (part.done) break
        size += part.value.byteLength
        if (size > maxBytes) {
          await reader.cancel()
          throw new ApiError('流程 XML 超过 2MiB。', 413)
        }
        chunks.push(part.value)
      }
    } finally {
      reader.releaseLock()
    }
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  const text = new TextDecoder().decode(bytes)
  if (response.headers.get('content-type')?.includes('json') || text.trimStart().startsWith('{')) {
    const payload = JSON.parse(text) as ApiResult
    const code = typeof payload.code === 'number' ? payload.code : response.status
    if (response.status !== 401) unauthorized(code)
    throw new ApiError(payload.msg || '服务没有返回流程 XML。', code)
  }
  if (!response.ok) throw new ApiError(`读取流程失败（${response.status}）。`, response.status)
  if (!/^(application|text)\/xml\b/i.test(response.headers.get('content-type') || ''))
    throw new ApiError('服务没有返回 XML，已拒绝非流程内容。', 415)
  if (!text.trim()) throw new ApiError('流程 XML 为空。', 422)
  return text
}
