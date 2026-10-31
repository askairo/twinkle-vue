import { nextTick } from 'vue'
import { useRouter, isNavigationFailure, NavigationFailureType } from 'vue-router'
import { useSession } from '../../stores/session'
import { workspace } from '../workspace/runtime'
import { todoDestination, enqueueTodo } from './model'
import type { BusinessType, TodoAction } from '../../api/workbench'
/** One navigation contract for home and reminder; publish transient context only after route commitment. */
export function useTodoNavigation() {
  const router = useRouter(),
    session = useSession()
  return async (type: BusinessType, action: TodoAction) => {
    const destination = todoDestination(type, action),
      key = destination.path,
      person = String(session.user?.userId || ''),
      existing = workspace.tabs.value.some(tab => tab.key === key)
    if (!/^[1-9]\d{0,18}$/.test(person)) throw new Error('当前用户身份无效')
    if (existing && !workspace.authorize([key], '切换待办')) return false
    const epoch = workspace.epoch.value
    workspace.approved.add(key)
    try {
      const result = await router.push(destination)
      if (
        isNavigationFailure(result) &&
        !isNavigationFailure(result, NavigationFailureType.duplicated)
      )
        return false
      await nextTick()
      if (epoch !== workspace.epoch.value || String(session.user?.userId) !== person) return false
      enqueueTodo(type, action, person, epoch)
      return true
    } finally {
      workspace.approved.delete(key)
    }
  }
}
