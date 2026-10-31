import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'
const folder = new URL('../.twinkle/bizexample-unit/', import.meta.url)
await fs.mkdir(folder, { recursive: true })
const compile = src =>
  ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText
await fs.writeFile(
  new URL('randomId.mjs', folder),
  compile(await fs.readFile(new URL('../src/components/randomId.ts', import.meta.url), 'utf8')),
)
let model = compile(
  await fs.readFile(new URL('../src/features/bizexample/model.ts', import.meta.url), 'utf8'),
)
model = model.replace("from '../../components/randomId'", "from './randomId.mjs'")
await fs.writeFile(new URL('model.mjs', folder), model)
const { editable, bizExampleInput, normalizeBizExample, validationMessage, bizExampleTime } =
  await import(new URL('model.mjs', folder).href)
test('exact long applicant ID controls editing, not rounded numeric coercion', () => {
  const row = { applicantId: '9007199254740993', approvalStatus: 'draft' }
  assert.equal(editable(row, '9007199254740993'), true)
  assert.equal(editable(row, '9007199254740992'), false)
  assert.equal(editable({ ...row, approvalStatus: 'in_review' }, row.applicantId), false)
  assert.equal(editable({ ...row, approvalStatus: 'approved' }, row.applicantId), false)
  assert.equal(editable({ ...row, approvalStatus: 'returned' }, row.applicantId), true)
})
test('normalization keeps IDs and does not mutate selected supplier', () => {
  const row = {
    bizExampleName: ' Synthetic ',
    contacts: [{ id: '9007199254740993', name: ' Person ', phone: ' 555 ', primaryContact: true }],
    revision: 3,
  }
  const before = structuredClone(row),
    form = bizExampleInput(row)
  form.creditCode = ' 12345678901234567x '
  const normalized = normalizeBizExample(form)
  assert.equal(normalized.contacts[0].id, '9007199254740993')
  assert.equal(normalized.contacts[0].name, 'Person')
  assert.equal(normalized.creditCode, '12345678901234567X')
  assert.deepEqual(row, before)
})
test('empty new rows do not prevent a minimal draft; submitting still requires a contact', () => {
  const input = bizExampleInput()
  input.bizExampleName = 'Synthetic'
  input.contacts = [{ name: ' ', phone: '', email: '', position: '', primaryContact: false }]
  const normalized = normalizeBizExample(input)
  assert.equal(normalized.contacts.length, 0)
  assert.equal(validationMessage(normalized, false), '')
  assert.ok(validationMessage(normalized, true))
  normalized.contacts.push({
    name: 'Person',
    email: 'person@example.invalid',
    primaryContact: false,
  })
  assert.equal(validationMessage(normalized, true), '')
})
test('create retry keeps one UUID and does not reuse it for a new editor', () => {
  const first = bizExampleInput(),
    second = bizExampleInput()
  assert.match(first.createRequestKey, /^[a-f0-9-]{36}$/)
  assert.notEqual(first.createRequestKey, second.createRequestKey)
  assert.equal(normalizeBizExample(first).createRequestKey, first.createRequestKey)
})
test('compact supplier timestamps preserve supplied wall clock and do not invent engine-history timezone', () => {
  assert.equal(bizExampleTime('2026-10-25T12:59:02.855+08:00'), '2026-10-25 12:59:02')
  assert.equal(bizExampleTime('2026-10-25 04:59:05'), '2026-10-25 04:59:05')
  assert.equal(bizExampleTime('2026-10-25T04:59:05Z'), '2026-10-25 04:59:05')
  assert.equal(bizExampleTime(undefined), '—')
  assert.equal(bizExampleTime('Unknown time'), 'Unknown time')
})
test('submission rejects incomplete contacts and malformed credit without relaxing backend validation', () => {
  const input = bizExampleInput()
  assert.ok(validationMessage(input, false))
  input.bizExampleName = 'Synthetic'
  input.creditCode = 'bad'
  assert.ok(validationMessage(input, false))
  input.creditCode = ''
  input.contacts = [{ name: 'Person', primaryContact: false }]
  assert.ok(validationMessage(input, true))
  input.contacts = [
    { name: 'Person', phone: '555', primaryContact: true },
    { name: 'Other', email: 'other@example.invalid', primaryContact: true },
  ]
  assert.ok(validationMessage(input, true))
})
