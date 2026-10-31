import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { workbenchApi, type TodoGroup } from '../api/workbench'
import { useSession } from './session'
import { workspace } from '../features/workspace/runtime'
import { positiveGroups, todoHandoff } from '../features/workbench/model'
import { getToken } from '../features/auth/token'
export const useTodos = defineStore('personal-todos', () => {
  const session = useSession(),
    data = ref<TodoGroup[]>(),
    total = ref<number>(),
    busy = ref(false),
    error = ref(''),
    checkedAt = ref(0),
    groups = computed(() => positiveGroups(data.value || [])),
    hasTodos = computed(() => groups.value.length > 0)
  let controller: AbortController | undefined,
    inflight: Promise<void> | undefined,
    version = 0,
    dirty = false,
    timer: ReturnType<typeof setTimeout> | undefined
  const supported = computed(() => session.loaded && session.workbenchVersion >= 2)
  function reset() {
    version++
    controller?.abort()
    inflight = undefined
    data.value = undefined
    total.value = undefined
    busy.value = false
    error.value = ''
    checkedAt.value = 0
    dirty = false
    todoHandoff.value = undefined
  }
  function refresh(force = false): Promise<void> {
    if (!supported.value || document.visibilityState !== 'visible') return Promise.resolve()
    if (inflight) return inflight
    if (!force && Date.now() - checkedAt.value < 10000) return Promise.resolve()
    const owner = version,
      credential = getToken(),
      actor = String(session.user?.userId),
      request = new AbortController()
    controller = request
    busy.value = true
    error.value = ''
    dirty = false
    const promise = (async () => {
      try {
        const value = await workbenchApi.summary(request.signal, session.workbenchTotalEnabled)
        if (
          request.signal.aborted ||
          owner !== version ||
          credential !== getToken() ||
          actor !== String(session.user?.userId)
        )
          return
        data.value = value.groups
        total.value = value.total
        checkedAt.value = Date.now()
      } catch (cause) {
        if (!request.signal.aborted && owner === version) {
          data.value = undefined
          total.value = undefined
          error.value = cause instanceof Error ? cause.message : '待办读取失败'
        }
      } finally {
        if (owner === version && controller === request) {
          busy.value = false
          inflight = undefined
          if (dirty) schedule(true)
        }
      }
    })()
    inflight = promise
    return promise
  }
  function schedule(force = false) {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      if (document.visibilityState === 'visible') void refresh(force)
    }, 150)
  }
  const changed = () => {
      dirty = true
      checkedAt.value = 0
      schedule(true)
    },
    visible = () => {
      if (document.visibilityState === 'visible') schedule()
    },
    focused = () => schedule()
  window.addEventListener('twinkle:workbench-changed', changed)
  window.addEventListener('focus', focused)
  document.addEventListener('visibilitychange', visible)
  const poll = setInterval(() => {
    if (document.visibilityState === 'visible' && supported.value) void refresh()
  }, 60000)
  watch(
    () => [session.user?.userId, supported.value, workspace.epoch.value].join('|'),
    () => {
      reset()
      if (supported.value) void refresh(true)
    },
    { immediate: true },
  )
  onScopeDispose(() => {
    reset()
    if (timer) clearTimeout(timer)
    clearInterval(poll)
    window.removeEventListener('twinkle:workbench-changed', changed)
    window.removeEventListener('focus', focused)
    document.removeEventListener('visibilitychange', visible)
  })
  return { groups, data, total, busy, error, checkedAt, hasTodos, refresh }
})
