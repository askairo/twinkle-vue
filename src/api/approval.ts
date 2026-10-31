import { request, ApiError } from './client'
import type { WorkflowStep } from './workflowProgress'
import { TASK_APPLY_NODE } from './workflowConstants'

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

export interface ApprovalRecord {
  taskDefName?: string
  approvedName?: string
  approvedBy?: string
  approvedTime?: string
  remark?: string
  state?: number
}

/** 详情页流程快照；由通用 progress/tasks/record 拼装，不再走业务专用 approval 端点。 */
export interface ApprovalSnapshot {
  progress: WorkflowStep[]
  tasks: ApprovalParticipant[]
  records: { records?: ApprovalRecord[] }[]
  currentTaskId?: string
  canApprove: boolean
}

/** 通用批量通过/驳回；部分失败其余仍成功。 */
export function batchApproval(items: BatchApprovalItem[], signal?: AbortSignal) {
  return request<BatchApprovalResult>('/activiti/workflow/approval/batch', {
    method: 'POST',
    body: { items },
    signal,
  })
}

/** 通用单条审批（通过/驳回）。 */
export async function approve(
  body: {
    bizModel: string
    bizId: string | number
    taskId: string
    state: number
    remark?: string
    toTaskDefinitionKey?: string
  },
  signal?: AbortSignal,
) {
  const result = await request('/activiti/workflow/approval', {
    method: 'POST',
    body,
    signal,
  })
  window.dispatchEvent(new Event('twinkle:workbench-changed'))
  return result
}

/**
 * 拼装与旧 ExampleApproval 同形的快照；草稿返回空。
 * canApprove 仅当审批中、有 example:approve、且本人有非申请人 pending 任务。
 */
export async function loadApprovalSnapshot(input: {
  bizModel: string
  bizId: string
  approvalStatus?: string
  username?: string
  canApprovePerm: boolean
  signal?: AbortSignal
}): Promise<ApprovalSnapshot> {
  if (!input.approvalStatus || input.approvalStatus === 'draft') {
    return { progress: [], tasks: [], records: [], canApprove: false }
  }
  const query = { bizModel: input.bizModel, bizId: input.bizId }
  const [steps, history, taskPage] = await Promise.all([
    request<WorkflowStep>('/activiti/workflow/approval/progress', { query, signal: input.signal }),
    request('/activiti/workflow/approval/record', { query, signal: input.signal }),
    request<ApprovalParticipant>('/activiti/workflow/approval/tasks', {
      query,
      signal: input.signal,
    }).catch(cause => {
      if (cause instanceof ApiError && cause.code === 404) return { rows: [] as ApprovalParticipant[] }
      throw cause
    }),
  ])
  const progress = steps.rows || []
  const records = (history.rows ||
    (Array.isArray(history.data) ? history.data : [])) as {
    records?: ApprovalRecord[]
  }[]
  const tasks = taskPage.rows || []
  const currentTaskId =
    input.approvalStatus === 'in_review' && input.canApprovePerm && input.username
      ? tasks.find(
          task =>
            task.status === 'pending' &&
            task.assignee === input.username &&
            task.nodeId !== TASK_APPLY_NODE,
        )?.taskId
      : undefined
  return {
    progress,
    tasks,
    records,
    currentTaskId,
    canApprove: !!currentTaskId,
  }
}
