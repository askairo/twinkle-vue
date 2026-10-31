export const pageSizes = [10, 20, 30, 50, 100] as const
export interface PageChange {
  page: number
  pageSize: number
}
export function isPageSize(value: number) {
  return pageSizes.some(size => size === value)
}
/** Return only a valid navigation; changing size always restarts at page one. */
export function pageChange(
  page: number,
  pageSize: number,
  total: number,
  nextPage: number,
  nextSize = pageSize,
): PageChange | undefined {
  if (!isPageSize(nextSize)) return undefined
  if (nextSize !== pageSize) return { page: 1, pageSize: nextSize }
  if (
    !Number.isSafeInteger(nextPage) ||
    nextPage < 1 ||
    nextPage > Math.max(1, Math.ceil(total / pageSize)) ||
    nextPage === page
  )
    return undefined
  return { page: nextPage, pageSize }
}
