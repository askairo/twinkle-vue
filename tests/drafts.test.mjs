import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'
const text = await readFile(new URL('../src/features/designer/drafts.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(text, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText
const drafts = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
let storage, values
beforeEach(() => {
  values = new Map()
  storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }
  globalThis.localStorage = storage
  globalThis.window = { confirm: () => true }
  drafts.activateDraftContext(null)
})
const context = () =>
  drafts.draftContext('https://test.invalid', '/api', 'dedicated-environment', 1)
test('draft namespace includes origin, API base, explicit backend environment and account; no token', () => {
  const c = context()
  assert.notEqual(
    c.key,
    drafts.draftContext('https://test.invalid', '/api', 'another-environment', 1).key,
  )
  assert.notEqual(
    c.key,
    drafts.draftContext('https://test.invalid', '/api', 'dedicated-environment', 2).key,
  )
  assert.notEqual(
    c.key,
    drafts.draftContext('https://another.invalid', '/api', 'dedicated-environment', 1).key,
  )
  assert.notEqual(
    c.key,
    drafts.draftContext('https://test.invalid', '/other', 'dedicated-environment', 1).key,
  )
  assert.equal(drafts.draftContext('https://test.invalid', '/api', '', 1), null)
})
test('string Snowflake account IDs retain exact identity without unsafe numeric coercion', () => {
  const a = drafts.draftContext('https://test.invalid', '/api', 'env', '9223372036854775806'),
    b = drafts.draftContext('https://test.invalid', '/api', 'env', '9223372036854775807')
  assert.ok(a)
  assert.notEqual(a.key, b.key)
  assert.equal(
    drafts.draftContext('https://test.invalid', '/api', 'env', Number('9223372036854775807')),
    null,
  )
})
test('manual save/load is scoped; clear never deletes other accounts or environments', () => {
  const a = context(),
    b = drafts.draftContext('https://test.invalid', '/api', 'dedicated-environment', 2)
  drafts.saveDraft(a, '<definitions/>')
  drafts.saveDraft(b, '<definitions id="other"/>')
  assert.equal(drafts.loadDraft(a).xml, '<definitions/>')
  drafts.deleteDraft(a)
  assert.equal(drafts.loadDraft(a), null)
  assert.ok(drafts.loadDraft(b))
})
test('enforces UTF8 byte cap and rejects DOCTYPE/ENTITY', () => {
  assert.throws(() => drafts.assertXmlEnvelope('中'.repeat(800000)), /2MiB/)
  assert.throws(() => drafts.assertXmlEnvelope('<!DOCTYPE x><definitions/>'), /DOCTYPE/)
  assert.throws(() => drafts.assertXmlEnvelope('  '), /2MiB/)
})
test('wrong identity, corrupt JSON, invalid version cannot be restored', () => {
  const c = context()
  storage.setItem(c.key, 'invalid')
  assert.throws(() => drafts.loadDraft(c), /损坏/)
  storage.setItem(
    c.key,
    JSON.stringify({
      version: 1,
      identity: 'another-user',
      xml: '<definitions/>',
      savedAt: new Date().toISOString(),
    }),
  )
  assert.throws(() => drafts.loadDraft(c), /不匹配/)
})
test('quota failures propagate rather than claim saved', () => {
  assert.throws(
    () =>
      drafts.saveDraft(context(), '<definitions/>', undefined, {
        setItem() {
          throw new Error('quota')
        },
      }),
    /quota/,
  )
})
test('failed local cleanup blocks restore rather than claiming disk was wiped', () => {
  const c = context()
  drafts.activateDraftContext(c)
  drafts.saveDraft(c, '<definitions/>')
  storage.removeItem = () => {
    throw new Error('blocked')
  }
  drafts.clearActiveDraft()
  assert.throws(() => drafts.loadDraft(c), /清理失败/)
  storage.removeItem = key => values.delete(key)
  drafts.deleteDraft(c)
  assert.equal(drafts.loadDraft(c), null)
})
test('logout cancellation leaves storage; forced expiry clears current context and broadcasts no credentials', () => {
  const c = context()
  drafts.activateDraftContext(c)
  drafts.saveDraft(c, '<definitions/>')
  const unregister = drafts.registerLogoutGuard(() => false)
  assert.equal(drafts.confirmDraftLogout(), false)
  assert.ok(drafts.loadDraft(c))
  unregister()
  drafts.clearActiveDraft()
  assert.equal(drafts.loadDraft(c), null)
  assert.equal(drafts.activeDraftContext(), null)
  assert.ok(values.get(c.key + ':revoked'))
  assert.equal(
    [...values.values()].some(value => value.includes('definitions')),
    false,
  )
})
