import { request, ApiError } from './client'

/** Matches @EnableOperateLog.bizModel stored on biz_operation_log rows. */
export const BIZ_EXAMPLE_OPERATE_LOG_MODEL = '业务功能示例'

export interface BizOperationLog {
  operator?: string
  operatorId?: number | string
  operatorName?: string
  operateTime?: string
  operateType?: number
  content?: string
}

function required<T>(data: T | undefined): T {
  if (data === undefined) throw new ApiError('操作日志返回数据不完整，请刷新重试。', 502)
  return data
}

/** Query existing OperateLog by bizModel + business primary key; does not rewrite the shell. */
export const operationLogApi = {
  list: async (bizModel: string, id: string, signal?: AbortSignal) =>
    required(
      (
        await request<BizOperationLog[]>(
          `/system/operationLog/${encodeURIComponent(bizModel)}/${encodeURIComponent(id)}`,
          { signal },
        )
      ).data,
    ),
}
