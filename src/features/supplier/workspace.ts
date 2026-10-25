import { inject, type InjectionKey } from 'vue'

export interface SupplierWorkspace { refresh: () => Promise<void> }
export const supplierWorkspaceKey: InjectionKey<SupplierWorkspace> = Symbol('supplier-workspace')
export function useSupplierWorkspace() {
  const workspace = inject(supplierWorkspaceKey)
  if (!workspace) throw new Error('Supplier panel must be opened inside its list workspace.')
  return workspace
}
