export interface ApprovalParticipant { taskId: string; roundId: string; nodeId: string; nodeName: string; mode: string; assignee: string; status: string; reason?: string; remark?: string; createdAt?: string; endedAt?: string }
export const approvalModeLabels: Record<string,string> = { single: '单人', all: '会审', any: '或审' }
export const participantStatusLabels: Record<string,string> = { pending: '待办理', approved: '已通过', rejected: '已驳回', cancelled: '已取消' }
