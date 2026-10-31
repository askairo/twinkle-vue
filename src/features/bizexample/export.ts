import type { BizExampleQuery } from '../../api/bizExamples'
/** Export the applied list filter, never unsaved search input, current page or client scope. */
export function appliedExportQuery(
  query: Record<string, unknown>,
  people?: string[],
): BizExampleQuery {
  const filter: BizExampleQuery = {
    keyword: typeof query.q === 'string' ? query.q : undefined,
    status:
      typeof query.status === 'string' &&
      ['draft', 'in_review', 'returned', 'approved'].includes(query.status)
        ? query.status
        : undefined,
  }
  if (query.todo != null) {
    if (
      typeof query.todo !== 'string' ||
      !['approve', 'resubmit'].includes(query.todo) ||
      !people?.length
    )
      throw new Error('待办人员筛选无效')
    filter.todo = query.todo
    filter.personParam = [...people]
  }
  return filter
}
