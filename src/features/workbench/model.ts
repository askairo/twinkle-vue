import { shallowRef } from 'vue'
import type { TodoGroup, TodoAction, BusinessType } from '../../api/workbench'
/** Only a validated server distinct-document total may become a numeric badge. */
export function todoBadge(total: number | undefined) {
  return total !== undefined && Number.isSafeInteger(total) && total > 0
    ? total > 99
      ? '99+'
      : String(total)
    : ''
}
export const businessLabels = { bizExample: '业务功能示例' } as Record<BusinessType, string>
export const actionLabels = { approve: '待我审批', resubmit: '退回待修改' }
export const todoHandoff = shallowRef<{
  businessType: BusinessType
  action: TodoAction
  personParam: string[]
  epoch: number
  nonce: number
}>()
let nonce = 0
export function todoDestination(type: BusinessType, action: TodoAction) {
  if (type !== 'bizExample' || !['approve', 'resubmit'].includes(action))
    throw new Error('待办入口无效')
  return { path: '/biz-examples', query: { from: 'workbench', todo: action } }
}
export function enqueueTodo(type: BusinessType, action: TodoAction, person: string, epoch: number) {
  if (!/^[1-9]\d{0,18}$/.test(person)) throw new Error('当前用户身份无效')
  todoHandoff.value = { businessType: type, action, personParam: [person], epoch, nonce: ++nonce }
}
export function consumeTodo(type: BusinessType, person: string, epoch: number) {
  const value = todoHandoff.value
  if (!value || value.businessType !== type) return
  if (value.epoch !== epoch || value.personParam[0] !== person) {
    todoHandoff.value = undefined
    return
  }
  todoHandoff.value = undefined
  return value
}
/** Keep only positive bizExample actions; defensively drop any retired application sample still returned by older backends. */
export function positiveGroups(groups: TodoGroup[]) {
  return groups
    .filter(group => group.businessType === 'bizExample')
    .map(group => ({
      ...group,
      actions: group.actions.filter(item => Number.isSafeInteger(item.count) && item.count > 0),
    }))
    .filter(group => group.actions.length)
}
