export interface Definition {
  id: string
  name: string
  key: string
  version: number
  deploymentId: string
  resourceName: string
  deploymentTime?: string
  suspendState?: number
}
