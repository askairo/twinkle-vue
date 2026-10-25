/** Server node summary; completion does not itself mean approval passed. */
export interface WorkflowStep {
  taskDefKey: string
  taskDefName: string
  flowStatus: string
  approveName?: string
  approveBy?: string
  approvedTime?: string
  sn?: number
}
