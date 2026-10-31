import { request, ApiError, type ApiResult } from './client'
export type BusinessType = 'bizExample'
export type TodoAction = 'approve' | 'resubmit'
export interface TodoItem {
  action: TodoAction
  label: string
  count: number
}
export interface TodoGroup {
  businessType: BusinessType
  businessName: string
  actions: TodoItem[]
}
/** Reject partial/unknown/zero entries rather than misrepresenting them as a successful empty inbox. */
function validate(data: TodoGroup[] | undefined): TodoGroup[] {
  const bad = () => new ApiError('待办数据不完整，请重新读取。', 502)
  if (!Array.isArray(data)) throw bad()
  const businesses = new Set<string>()
  for (const group of data) {
    if (
      !group ||
      group.businessType !== 'bizExample' ||
      businesses.has(group.businessType) ||
      !Array.isArray(group.actions) ||
      !group.actions.length
    )
      throw bad()
    businesses.add(group.businessType)
    const actions = new Set<string>()
    for (const item of group.actions) {
      if (
        !item ||
        !['approve', 'resubmit'].includes(item.action) ||
        actions.has(item.action) ||
        !Number.isSafeInteger(item.count) ||
        item.count <= 0
      )
        throw bad()
      actions.add(item.action)
    }
  }
  return data
}
export interface TodoResponse extends ApiResult<TodoGroup[]> {
  todoTotal?: number
}
export interface TodoSnapshot {
  groups: TodoGroup[]
  total?: number
}
/** Distinct documents must lie between per-business largest action and the sum of all actions. */
function validateTotal(groups: TodoGroup[], total: unknown, required: boolean): number | undefined {
  if (total === undefined && !required) return undefined
  let minimum = 0,
    maximum = 0
  for (const group of groups) {
    minimum += Math.max(...group.actions.map(item => item.count))
    maximum += group.actions.reduce((sum, item) => sum + item.count, 0)
  }
  if (
    typeof total !== 'number' ||
    !Number.isSafeInteger(total) ||
    total < 0 ||
    !Number.isSafeInteger(maximum) ||
    total < minimum ||
    total > maximum
  )
    throw new ApiError('待办总数不完整，请重新读取。', 502)
  return total
}
export const workbenchApi = {
  async available(signal?: AbortSignal) {
    const data = (
      await request<{ enabled: boolean; version: number }>('/workbench/capabilities', { signal })
    ).data
    return data?.enabled === true && Number.isInteger(data.version) && data.version >= 2
  },
  async summary(signal?: AbortSignal, requireTotal = false): Promise<TodoSnapshot> {
    const response = await request<TodoGroup[], TodoResponse>('/workbench/todos', { signal }),
      groups = validate(response.data)
    return { groups, total: validateTotal(groups, response.todoTotal, requireTotal) }
  },
}
