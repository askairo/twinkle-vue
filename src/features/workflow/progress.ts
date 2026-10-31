import type { WorkflowStep } from '../../api/workflowProgress'
export type ProgressState = 'pending' | 'done' | 'current' | 'skipped' | 'unknown'
export function progressState(status: unknown): ProgressState {
  return (
    (
      { '0': 'pending', '1': 'done', '3': 'current', '9': 'skipped' } as Record<
        string,
        ProgressState
      >
    )[String(status)] || 'unknown'
  )
}
export function progressLabel(status: unknown): string {
  return {
    pending: '待办理',
    done: '已办理',
    current: '办理中',
    skipped: '已跳过',
    unknown: '状态未知',
  }[progressState(status)]
}
/** Only explicit, complete sequence metadata may reorder the API list. Never mutate or omit a node. */
export function orderedProgress(steps: readonly WorkflowStep[]): WorkflowStep[] {
  if (!steps.every(step => step.sn !== undefined && step.sn !== null && Number.isFinite(step.sn)))
    return [...steps]
  return steps
    .map((step, index) => ({ step, index }))
    .sort((a, b) => a.step.sn! - b.step.sn! || a.index - b.index)
    .map(item => item.step)
}
/** A fixed-template plan contains no completed state, assignee, task, time or history. */
export function plannedProgress(nodes: readonly { key: string; name: string }[]): WorkflowStep[] {
  return nodes.map(node => ({ taskDefKey: node.key, taskDefName: node.name, flowStatus: '0' }))
}
