import type { SupplierQuery } from '../../api/suppliers'
/** Export the applied list filter, never unsaved search input, current page or client scope. */
export function appliedExportQuery(query:Record<string,unknown>):SupplierQuery {
  return {keyword:typeof query.q==='string'?query.q:undefined,status:typeof query.status==='string'&&['draft','in_review','returned','approved'].includes(query.status)?query.status:undefined}
}
