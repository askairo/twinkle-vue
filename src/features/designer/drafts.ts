export const MAX_XML_BYTES = 2 * 1024 * 1024
const prefix = 'twinkle.bpmn.draft.v1:'
export interface DraftContext {
  key: string
  identity: string
}
export interface LocalDraft {
  version: 1
  identity: string
  xml: string
  savedAt: string
  source?: { id: string; key: string; version: number }
}
let active: DraftContext | null = null
let logoutGuard: (() => boolean) | undefined
const pendingKey = 'twinkle.bpmn.cleanup-required'
const pendingCleanup = new Set<string>()
function cleanupPending(key: string) {
  if (pendingCleanup.has(key)) return true
  try {
    return JSON.parse(sessionStorage.getItem(pendingKey) || '[]').includes(key)
  } catch {
    return false
  }
}
function setPending(key: string, pending: boolean) {
  if (pending) pendingCleanup.add(key)
  else pendingCleanup.delete(key)
  try {
    const keys: string[] = JSON.parse(sessionStorage.getItem(pendingKey) || '[]')
    const next = new Set(keys)
    if (pending) next.add(key)
    else next.delete(key)
    sessionStorage.setItem(pendingKey, JSON.stringify([...next]))
  } catch {
    /* Keep the in-memory tombstone if session storage is blocked. */
  }
}
export function draftContext(
  origin: string,
  apiBase: string,
  scope: string,
  userId: number | string,
): DraftContext | null {
  const id = String(userId)
  if (
    !scope.trim() ||
    !/^\d{1,20}$/.test(id) ||
    BigInt(id) < 1n ||
    (typeof userId === 'number' && !Number.isSafeInteger(userId))
  )
    return null
  const identity = JSON.stringify([origin, apiBase, scope.trim(), BigInt(id).toString()])
  return { identity, key: prefix + encodeURIComponent(identity) }
}
export function activateDraftContext(context: DraftContext | null) {
  active = context
}
export function activeDraftContext() {
  return active
}
export function registerLogoutGuard(guard: () => boolean) {
  logoutGuard = guard
  return () => {
    if (logoutGuard === guard) logoutGuard = undefined
  }
}
export function assertXmlEnvelope(xml: string) {
  if (!xml.trim() || new TextEncoder().encode(xml).byteLength > MAX_XML_BYTES)
    throw new Error('请选择非空且不超过 2MiB 的 BPMN XML。')
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('不接受包含 DOCTYPE 或 ENTITY 的 XML。')
}
export function loadDraft(
  context: DraftContext,
  storage: Storage = localStorage,
): LocalDraft | null {
  if (cleanupPending(context.key))
    throw new Error('此前本机草稿清理失败，已禁止恢复。请先清除草稿或浏览器站点存储。')
  const raw = storage.getItem(context.key)
  if (!raw) return null
  if (raw.length > MAX_XML_BYTES * 2 + 4096) throw new Error('本地草稿异常，请清除后重新导入。')
  let draft: LocalDraft
  try {
    draft = JSON.parse(raw)
  } catch {
    throw new Error('本地草稿损坏，请清除或重新导入 XML。')
  }
  if (
    !draft ||
    draft.version !== 1 ||
    draft.identity !== context.identity ||
    typeof draft.xml !== 'string' ||
    !Number.isFinite(Date.parse(draft.savedAt))
  )
    throw new Error('草稿版本或账号/环境不匹配，不能恢复。')
  assertXmlEnvelope(draft.xml)
  return draft
}
export function saveDraft(
  context: DraftContext,
  xml: string,
  source?: LocalDraft['source'],
  storage: Storage = localStorage,
) {
  if (cleanupPending(context.key)) throw new Error('请先清除此前未成功清理的本地草稿。')
  assertXmlEnvelope(xml)
  const draft: LocalDraft = {
    version: 1,
    identity: context.identity,
    xml,
    savedAt: new Date().toISOString(),
    source,
  }
  storage.setItem(context.key, JSON.stringify(draft)) // Quota/security errors intentionally propagate; never report fake success.
  return draft
}
export function deleteDraft(context: DraftContext, storage: Storage = localStorage) {
  storage.removeItem(context.key)
  setPending(context.key, false)
}
export function confirmDraftLogout(): boolean {
  if (logoutGuard) return logoutGuard()
  if (active) {
    try {
      if (localStorage.getItem(active.key))
        return window.confirm('退出将清除此账号当前环境的本地流程草稿。请先导出 XML；确认退出？')
    } catch {
      return window.confirm('无法检查本地草稿。退出将清理会话，请确认已导出需要保留的流程。')
    }
  }
  return true
}
export function clearActiveDraft(broadcast = true) {
  if (active) {
    try {
      deleteDraft(active)
      if (broadcast)
        localStorage.setItem(
          active.key + ':revoked',
          String(Date.now()) + Math.random().toString(36),
        )
    } catch {
      setPending(active.key, true)
      try {
        window.dispatchEvent(new Event('twinkle:draft-cleanup-failed'))
      } catch {
        /* Never block clearing authentication. */
      }
    }
  }
  active = null
}
export function isDraftRevocation(event: StorageEvent) {
  return !!active && event.key === active.key + ':revoked' && !!event.newValue
}
