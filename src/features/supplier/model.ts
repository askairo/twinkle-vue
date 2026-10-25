import type { Supplier, SupplierContact, SupplierInput } from '../../api/suppliers'

export const supplierStates = { draft: '草稿', in_review: '审批中', returned: '已退回', approved: '已通过' } as const
export function editable(row: Pick<Supplier, 'approvalStatus' | 'applicantId'>, userId?: string | number) {
  return userId !== undefined && row.applicantId === String(userId) && ['draft', 'returned'].includes(row.approvalStatus)
}
export function supplierInput(row?: Supplier): SupplierInput {
  return { createRequestKey: row ? undefined : crypto.randomUUID(), supplierName: row?.supplierName || '', shortName: row?.shortName || '', creditCode: row?.creditCode || '', address: row?.address || '', remark: row?.remark || '', revision: row?.revision,
    contacts: (row?.contacts || []).map(contact => ({ ...contact })), qualificationFileIds: (row?.qualifications || []).map(file => file.fileId) }
}
export function normalizeSupplier(input: SupplierInput): SupplierInput {
  const clean = (value?: string) => (value || '').trim()
  return { ...input, supplierName: clean(input.supplierName), shortName: clean(input.shortName), creditCode: clean(input.creditCode).toUpperCase(), address: clean(input.address), remark: clean(input.remark),
    contacts: input.contacts.map(contact => ({ ...contact, name: clean(contact.name), phone: clean(contact.phone), email: clean(contact.email), position: clean(contact.position) }))
      .filter(contact => contact.id || contact.name || contact.phone || contact.email || contact.position) }
}
export function validationMessage(input: SupplierInput, submitting: boolean): string {
  if (!input.supplierName) return '请填写供应商名称。'
  if (input.creditCode && !/^[0-9A-Z]{18}$/.test(input.creditCode)) return '统一社会信用代码须为18位字母或数字，没有此代码可留空。'
  if ((input.qualificationFileIds?.length || 0) > 10) return '资质附件最多10份。'
  if (input.contacts.length > 30) return '联系人最多30位。'
  if (input.contacts.filter(contact => contact.primaryContact).length > 1) return '只能选择一位主联系人。'
  if (submitting && (!input.contacts.length || input.contacts.some(contact => !contact.name || (!contact.phone && !contact.email)))) return '提交前请为每位联系人填写姓名及电话或邮箱，至少一位有效联系人。'
  return ''
}
// Compact the supplied wall-clock value only; never invent a timezone for engine history.
export function supplierTime(value?: string) { return value ? value.replace(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/, '$1 $2') : '—' }
export function newContact(): SupplierContact { return { name: '', phone: '', email: '', position: '', primaryContact: false } }
