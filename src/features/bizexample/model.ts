import { randomId } from '../../components/randomId'
import type { BizExample, BizExampleContact, BizExampleInput } from '../../api/bizExamples'

export const bizExampleStates = {
  draft: '草稿',
  in_review: '审批中',
  returned: '已退回',
  approved: '已通过',
} as const
export function editable(
  row: Pick<BizExample, 'approvalStatus' | 'applicantId'>,
  userId?: string | number,
) {
  return (
    userId !== undefined &&
    row.applicantId === String(userId) &&
    ['draft', 'returned'].includes(row.approvalStatus)
  )
}
export function bizExampleInput(row?: BizExample): BizExampleInput {
  return {
    createRequestKey: row ? undefined : randomId(),
    bizExampleName: row?.bizExampleName || '',
    shortName: row?.shortName || '',
    creditCode: row?.creditCode || '',
    address: row?.address || '',
    remark: row?.remark || '',
    revision: row?.revision,
    contacts: (row?.contacts || []).map(contact => ({ ...contact })),
    qualificationFileIds: (row?.qualifications || []).map(file => file.fileId),
  }
}
export function normalizeBizExample(input: BizExampleInput): BizExampleInput {
  const clean = (value?: string) => (value || '').trim()
  return {
    ...input,
    bizExampleName: clean(input.bizExampleName),
    shortName: clean(input.shortName),
    creditCode: clean(input.creditCode).toUpperCase(),
    address: clean(input.address),
    remark: clean(input.remark),
    contacts: input.contacts
      .map(contact => ({
        ...contact,
        name: clean(contact.name),
        phone: clean(contact.phone),
        email: clean(contact.email),
        position: clean(contact.position),
      }))
      .filter(
        contact => contact.id || contact.name || contact.phone || contact.email || contact.position,
      ),
  }
}
export function validationMessage(input: BizExampleInput, submitting: boolean): string {
  if (!input.bizExampleName) return '请填写名称。'
  if (input.creditCode && !/^[0-9A-Z]{18}$/.test(input.creditCode))
    return '外部识别码须为18位字母或数字，没有此代码可留空。'
  if ((input.qualificationFileIds?.length || 0) > 10) return '附件最多10份。'
  if (input.contacts.length > 30) return '联系人最多30位。'
  if (input.contacts.filter(contact => contact.primaryContact).length > 1)
    return '只能选择一位主联系人。'
  if (
    submitting &&
    (!input.contacts.length ||
      input.contacts.some(contact => !contact.name || (!contact.phone && !contact.email)))
  )
    return '提交前请为每位联系人填写姓名及电话或邮箱，至少一位有效联系人。'
  return ''
}
// Compact the supplied wall-clock value only; never invent a timezone for engine history.
export function bizExampleTime(value?: string) {
  return value
    ? value.replace(
        /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/,
        '$1 $2',
      )
    : '—'
}
export function newContact(): BizExampleContact {
  return { name: '', phone: '', email: '', position: '', primaryContact: false }
}
