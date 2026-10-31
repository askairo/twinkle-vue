import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'
const folder = new URL('../.twinkle/todo-unit/', import.meta.url)
await fs.mkdir(folder, { recursive: true })
for (const [source, target] of [
  ['../src/api/workbench.ts', 'api.mjs'],
  ['../src/features/workbench/model.ts', 'model.mjs'],
]) {
  let code = ts.transpileModule(await fs.readFile(new URL(source, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText
  code = code.replace("from './client'", "from './client.mjs'")
  await fs.writeFile(new URL(target, folder), code)
}
await fs.writeFile(
  new URL('client.mjs', folder),
  `export class ApiError extends Error{constructor(m,c){super(m);this.code=c}};export const request=(...args)=>globalThis.__todoRequest(...args)`,
)
const { workbenchApi } = await import(new URL('api.mjs', folder)),
  { todoDestination, enqueueTodo, consumeTodo, todoHandoff, positiveGroups, todoBadge } =
    await import(new URL('model.mjs', folder))
const group = (count = 2) => ({
  businessType: 'bizExample',
  businessName: '业务功能示例',
  actions: [{ action: 'approve', count, label: '待我审批' }],
})
test('version1 three-view contract is not mistaken for the new action summary', async () => {
  globalThis.__todoRequest = async () => ({ code: 200, data: { enabled: true, version: 1 } })
  assert.equal(await workbenchApi.available(), false)
  globalThis.__todoRequest = async () => ({ code: 200, data: { enabled: true, version: 2 } })
  assert.equal(await workbenchApi.available(), true)
})
test('summary cannot send a client identity, history view or SQL', async () => {
  let captured
  globalThis.__todoRequest = async (...args) => {
    captured = args
    return { code: 200, data: [group()] }
  }
  assert.equal((await workbenchApi.summary()).groups.length, 1)
  assert.equal(captured[0], '/workbench/todos')
  assert.equal(captured[1].query, undefined)
})
test('zero, negative, imprecise or unknown actions cannot render as successful summary', async () => {
  for (const data of [
    [null],
    [{ ...group(), actions: [null] }],
    [group(0)],
    [group(-1)],
    [group(1.2)],
    [{ ...group(), businessType: 'external' }],
    [{ ...group(), actions: [{ action: 'other', count: 2 }] }],
  ]) {
    globalThis.__todoRequest = async () => ({ code: 200, data })
    await assert.rejects(workbenchApi.summary(), /不完整/)
  }
})
test('empty groups and duplicate identities are explicit protocol errors', async () => {
  for (const data of [[{ ...group(), actions: [] }], [group(), group()]]) {
    globalThis.__todoRequest = async () => ({ code: 200, data })
    await assert.rejects(workbenchApi.summary())
  }
})
test('empty successful summary is distinct from transport failure', async () => {
  globalThis.__todoRequest = async () => ({ code: 200, data: [] })
  assert.deepEqual(await workbenchApi.summary(), { groups: [], total: undefined })
  globalThis.__todoRequest = async () => {
    throw Error('failure')
  }
  await assert.rejects(workbenchApi.summary(), /failure/)
})
test('numeric badge uses only a validated positive document total and caps at99+', () => {
  for (const value of [undefined, 0, -1, 1.5, NaN]) assert.equal(todoBadge(value), '')
  assert.equal(todoBadge(1), '1')
  assert.equal(todoBadge(99), '99')
  assert.equal(todoBadge(100), '99+')
})
test('same document in overlapping actions does not require total to equal action sum', async () => {
  const groups = [
    {
      ...group(1),
      actions: [
        { action: 'approve', count: 1 },
        { action: 'resubmit', count: 1 },
      ],
    },
  ]
  globalThis.__todoRequest = async () => ({ data: groups, todoTotal: 1 })
  assert.equal((await workbenchApi.summary(undefined, true)).total, 1)
})
test('declared totals must be present, safe and consistent with groups', async () => {
  for (const total of [undefined, null, '2', -1, 1.5, 0, 3, Number.MAX_SAFE_INTEGER + 1]) {
    globalThis.__todoRequest = async () => ({ data: [group(2)], todoTotal: total })
    await assert.rejects(workbenchApi.summary(undefined, true), /总数不完整/)
  }
  globalThis.__todoRequest = async () => ({ data: [], todoTotal: 1 })
  await assert.rejects(workbenchApi.summary(undefined, true))
  globalThis.__todoRequest = async () => ({ data: [], todoTotal: 0 })
  assert.equal((await workbenchApi.summary(undefined, true)).total, 0)
})
test('unknown business types cannot reduce total below per-business bounds', async () => {
  globalThis.__todoRequest = async () => ({
    data: [group(1), { ...group(1), businessType: 'application' }],
    todoTotal: 1,
  })
  await assert.rejects(workbenchApi.summary(undefined, true))
  globalThis.__todoRequest = async () => ({
    data: [group(1), { ...group(1), businessType: 'external' }],
    todoTotal: 2,
  })
  await assert.rejects(workbenchApi.summary(undefined, true))
})
test('old v2 response without total keeps unknown total, never sums actions', async () => {
  globalThis.__todoRequest = async () => ({ data: [group(2)] })
  assert.equal((await workbenchApi.summary()).total, undefined)
})
test('navigation chooses business list plus action, not a unified document page', () => {
  assert.deepEqual(todoDestination('bizExample', 'approve'), {
    path: '/biz-examples',
    query: { from: 'workbench', todo: 'approve' },
  })
  assert.throws(() => todoDestination('application', 'resubmit'))
  assert.throws(() => todoDestination('unknown', 'approve'))
})
test('one-shot handoff retains exact person ID and is consumed once', () => {
  enqueueTodo('bizExample', 'approve', '9007199254740993', 4)
  assert.deepEqual(consumeTodo('bizExample', '9007199254740993', 4).personParam, [
    '9007199254740993',
  ])
  assert.equal(todoHandoff.value, undefined)
  assert.equal(consumeTodo('bizExample', '9007199254740993', 4), undefined)
})
test('handoff cannot cross account or workspace epoch', () => {
  enqueueTodo('bizExample', 'approve', '51', 4)
  assert.equal(consumeTodo('bizExample', '52', 4), undefined)
  enqueueTodo('bizExample', 'approve', '51', 4)
  assert.equal(consumeTodo('bizExample', '51', 5), undefined)
  assert.throws(() => enqueueTodo('bizExample', 'approve', '1.5', 1))
})
test('positive display filter removes empty businesses and keeps only bizExample', () => {
  assert.deepEqual(
    positiveGroups([group(0)]).map(g => g.businessType),
    [],
  )
  assert.deepEqual(
    positiveGroups([group(2)]).map(g => g.businessType),
    ['bizExample'],
  )
})
test('theme reminder avatar order is exact and reminders are gated on new server contract', async () => {
  const text = await fs.readFile(
    new URL('../src/layouts/WorkspaceLayout.vue', import.meta.url),
    'utf8',
  )
  const theme = text.indexOf('<ThemeButton/>'),
    bell = text.indexOf('<TodoReminder v-if'),
    avatar = text.indexOf('class="account-trigger"')
  assert.ok(theme > 0 && theme < bell && bell < avatar)
  assert.match(text, /workbenchVersion>=2/)
})
test('reminder is keyboard/outside/route-dismissable and opening never consumes tasks', async () => {
  const text = await fs.readFile(
    new URL('../src/components/TodoReminder.vue', import.meta.url),
    'utf8',
  )
  for (const pattern of [
    /aria-haspopup="dialog"/,
    /aria-expanded/,
    /pointerdown/,
    /Escape/,
    /focusin/,
    /onBeforeUnmount/,
    /route\.fullPath/,
    /展开提醒不会清除待办/,
  ])
    assert.match(text, pattern)
  assert.doesNotMatch(text, /localStorage|sessionStorage|markRead/)
})
test('homepage and bell share the same store with dedupe, identity reset and background pause', async () => {
  const source = await fs.readFile(new URL('../src/stores/todos.ts', import.meta.url), 'utf8')
  for (const pattern of [
    /if\(inflight\)return inflight/,
    /owner!==version/,
    /visibilityState==='visible'/,
    /controller\?\.abort/,
    /onScopeDispose/,
    /60000/,
  ])
    assert.match(source, pattern)
  for (const file of [
    '../src/views/PersonalWorkbenchView.vue',
    '../src/components/TodoReminder.vue',
  ])
    assert.match(await fs.readFile(new URL(file, import.meta.url), 'utf8'), /useTodos/)
})
test('business lists retain personal action scope on paging and use server-bound people', async () => {
  const text = await fs.readFile(
    new URL('../src/views/BizExamplesView.vue', import.meta.url),
    'utf8',
  )
  assert.match(text, /personParam/)
  assert.match(text, /consumeTodo/)
  assert.match(text, /route\.query\.todo/)
  const source = await fs.readFile(
    new URL('../src/features/workbench/navigation.ts', import.meta.url),
    'utf8',
  )
  assert.match(source, /workspace\.authorize/)
  assert.match(source, /session\.user\?\.userId/)
})
test('accepted navigation is published only after route commitment and biz-example consumes handoff once', async () => {
  const nav = await fs.readFile(
    new URL('../src/features/workbench/navigation.ts', import.meta.url),
    'utf8',
  )
  assert.ok(nav.indexOf('await router.push') < nav.lastIndexOf('enqueueTodo('))
  const view = await fs.readFile(
    new URL('../src/views/BizExamplesView.vue', import.meta.url),
    'utf8',
  )
  assert.match(view, /consumeTodo\('bizExample'/)
  assert.match(view, /todoHandoff/)
  assert.doesNotMatch(view, /\/applications/)
})
test('removed three-view interface is not kept behind a new homepage skin', async () => {
  const source = await fs.readFile(
    new URL('../src/views/PersonalWorkbenchView.vue', import.meta.url),
    'utf8',
  )
  assert.doesNotMatch(source, /我发起|我已处理|PaginationBar|data-table/)
  assert.match(source, /TodoActions/)
})
