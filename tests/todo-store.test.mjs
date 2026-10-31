import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
const folder = new URL('../.twinkle/todo-store-unit/', import.meta.url)
await fs.mkdir(folder, { recursive: true })
{
  let code = ts.transpileModule(
    await fs.readFile(new URL('../src/features/auth/token.ts', import.meta.url), 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
  ).outputText
  await fs.writeFile(new URL('token.mjs', folder), code)
}
for (const [file, target] of [
  ['../src/stores/todos.ts', 'store.mjs'],
  ['../src/features/workbench/model.ts', 'model.mjs'],
  ['../src/api/workbench.ts', 'api.mjs'],
]) {
  let code = ts.transpileModule(await fs.readFile(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText
  for (const [from, to] of [
    ['./session', './session.mjs'],
    ['../api/workbench', './api.mjs'],
    ['../features/workspace/runtime', './runtime.mjs'],
    ['../features/workbench/model', './model.mjs'],
    ['./client', './client.mjs'],
    ['../features/auth/token', './token.mjs'],
  ])
    code = code.replace(`from '${from}'`, `from '${to}'`)
  await fs.writeFile(new URL(target, folder), code)
}
await fs.writeFile(
  new URL('client.mjs', folder),
  `export class ApiError extends Error{};export const request=(...args)=>globalThis.__storeRequest(...args)`,
)
await fs.writeFile(
  new URL('runtime.mjs', folder),
  `import{ref}from'vue';export const workspace={epoch:ref(1)}`,
)
await fs.writeFile(
  new URL('session.mjs', folder),
  `import{defineStore}from'pinia';import{ref}from'vue';export const useSession=defineStore('stub-session',()=>({user:ref({userId:'51'}),loaded:ref(true),workbenchVersion:ref(2),workbenchTotalEnabled:ref(true)}))`,
)
const { useTodos } = await import(new URL('store.mjs', folder)),
  { useSession } = await import(new URL('session.mjs', folder)),
  { todoHandoff, enqueueTodo } = await import(new URL('model.mjs', folder))
const group = count => [
    {
      businessType: 'bizExample',
      businessName: '业务功能示例',
      actions: [{ action: 'approve', count, label: '待我审批' }],
    },
  ],
  response = count => ({ data: count ? group(count) : [], todoTotal: count }),
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
function setup() {
  setActivePinia(createPinia())
  globalThis.window = new EventTarget()
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  let token = 'first'
  const storageApi = {
    getItem: () => token,
    setItem: (_k, value) => (token = value),
    removeItem: () => {
      token = null
    },
  }
  globalThis.localStorage = storageApi
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} }
  const calls = []
  globalThis.__storeRequest = (_url, options) =>
    new Promise((resolve, reject) => calls.push({ resolve, reject, signal: options.signal }))
  const session = useSession(),
    store = useTodos()
  return { session, store, calls, dispose: () => store.$dispose() }
}
async function settle() {
  await Promise.resolve()
  await Promise.resolve()
  await nextTick()
}
test('shared store coalesces group and total requests and reuses fresh results', async () => {
  const x = setup()
  try {
    assert.equal(x.calls.length, 1)
    const a = x.store.refresh(true),
      b = x.store.refresh(true)
    assert.equal(x.calls.length, 1)
    x.calls[0].resolve(response(3))
    await Promise.all([a, b])
    assert.equal(x.store.hasTodos, true)
    assert.equal(x.store.total, 3)
    await x.store.refresh()
    assert.equal(x.calls.length, 1)
  } finally {
    x.dispose()
  }
})
test('account change clears old total, aborts request and ignores response after abort', async () => {
  const x = setup()
  try {
    enqueueTodo('application', 'approve', '51', 1)
    x.session.user = { userId: '52' }
    await nextTick()
    assert.equal(x.calls[0].signal.aborted, true)
    assert.equal(todoHandoff.value, undefined)
    assert.equal(x.calls.length, 2)
    x.calls[0].resolve(response(51))
    await settle()
    assert.equal(x.store.data, undefined)
    assert.equal(x.store.total, undefined)
    x.calls[1].resolve(response(2))
    await settle()
    assert.equal(x.store.groups[0].actions[0].count, 2)
    assert.equal(x.store.total, 2)
  } finally {
    x.dispose()
  }
})
test('mutation during an existing query schedules one fresh follow-up and zero clears badge', async () => {
  const x = setup()
  try {
    window.dispatchEvent(new Event('twinkle:workbench-changed'))
    window.dispatchEvent(new Event('twinkle:workbench-changed'))
    await sleep(180)
    assert.equal(x.calls.length, 1)
    x.calls[0].resolve(response(3))
    await sleep(180)
    assert.equal(x.calls.length, 2)
    x.calls[1].resolve(response(0))
    await settle()
    assert.equal(x.store.hasTodos, false)
    assert.equal(x.store.total, 0)
    assert.deepEqual(x.store.data, [])
  } finally {
    x.dispose()
  }
})
test('hidden windows pause automatic and forced refresh until visibility returns', async () => {
  const x = setup()
  try {
    x.calls[0].resolve(response(1))
    await settle()
    document.visibilityState = 'hidden'
    await x.store.refresh(true)
    window.dispatchEvent(new Event('twinkle:workbench-changed'))
    await sleep(180)
    assert.equal(x.calls.length, 1)
    document.visibilityState = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await sleep(180)
    assert.equal(x.calls.length, 2)
    x.calls[1].resolve(response(2))
    await settle()
  } finally {
    x.dispose()
  }
})
test('failure clears old numbers into retry rather than successful zero', async () => {
  const x = setup()
  try {
    x.calls[0].resolve(response(2))
    await settle()
    const pending = x.store.refresh(true)
    x.calls[1].reject(Error('fixture unavailable'))
    await pending
    assert.equal(x.store.data, undefined)
    assert.equal(x.store.total, undefined)
    assert.match(x.store.error, /unavailable/)
    const retry = x.store.refresh(true)
    x.calls[2].resolve(response(0))
    await retry
    assert.equal(x.store.error, '')
    assert.equal(x.store.total, 0)
  } finally {
    x.dispose()
  }
})
test('advertised total missing fails both group and badge instead of fabricating a sum', async () => {
  const x = setup()
  try {
    x.calls[0].resolve({ data: group(2) })
    await settle()
    assert.equal(x.store.data, undefined)
    assert.equal(x.store.total, undefined)
    assert.match(x.store.error, /总数不完整/)
  } finally {
    x.dispose()
  }
})
