import { request } from './client'

export interface ApprovalParticipant {
  taskId: string
  roundId: string
  nodeId: string
  nodeName: string
  mode: string
  assignee: string
  status: string
  reason?: string
  remark?: string
  createdAt?: string
  endedAt?: string
}
export const approvalModeLabels: Record<string, string> = {
  single: '单人',
  all: '会审',
  any: '或审',
}
export const participantStatusLabels: Record<string, string> = {
  pending: '待办理',
  approved: '已通过',
  rejected: '已驳回',
  cancelled: '已取消',
}

/** 单条批量审批入参（对齐 BE ApprovalInfo2DTO 最小字段）。 */
export interface BatchApprovalItem {
  bizModel: string
  bizId: string | number
  state: number
  taskId?: string
  remark?: string
  toTaskDefinitionKey?: string
}

export interface BatchApprovalResultItem {
  bizModel?: string
  bizId?: number
  success: boolean
  message?: string
}

export interface BatchApprovalResult {
  successCount: number
  failCount: number
  details?: BatchApprovalResultItem[]
}

/** 通用批量通过/驳回；部分失败其余仍成功。 */
export function batchApproval(items: BatchApprovalItem[], signal?: AbortSignal) {
  return request<BatchApprovalResult>('/activiti/workflow/approval/batch', {
    method: 'POST',
    body: { items },
    signal,
  })
}
