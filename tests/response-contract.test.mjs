import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'

// Real transport/adapters against synthetic JSON only; never visits running previews.
const compile = async file =>
  ts.transpileModule(await fs.readFile(new URL(file, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText
const asUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
const token = asUrl(await compile('../src/features/auth/token.ts'))
const client = asUrl(
  (await compile('../src/api/client.ts')).replaceAll(
    "from '../features/auth/token'",
    `from '${token}'`,
  ),
)
async function adapter(file) {
  const source = (await compile(file)).replaceAll("from './client'", `from '${client}'`)
  return import(asUrl(source))
}
const { sessionApi } = await adapter('../src/api/session.ts')
const { profileApi } = await adapter('../src/api/profile.ts')
const { workbenchApi } = await adapter('../src/api/workbench.ts')
let fixture, events, calls
beforeEach(() => {
  fixture = {}
  events = []
  calls = []
  const storage = new Map([['twinkle.token', 'synthetic-token']])
  const api = {
    getItem: key => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  }
  globalThis.localStorage = api
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} }
  globalThis.window = {
    location: { origin: 'http://localhost' },
    dispatchEvent: event => events.push(event.type),
  }
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options })
    return Response.json(fixture)
  }
})

test('login keeps top-level token and historical pwd_expire without adding data or auth headers', async () => {
  fixture = { code: 200, msg: '操作成功', token: 'synthetic-new-token', pwd_expire: false }
  const value = await sessionApi.login({
    username: 'fixture',
    password: 'synthetic-password',
    code: '',
    uuid: '',
  })
  assert.deepEqual(value, fixture)
  assert.equal(value.data, undefined)
  assert.equal(value.pwdExpire, undefined)
  assert.equal(calls[0].options.headers.Authorization, undefined)
  assert.equal(calls[0].url.searchParams.has('token'), false)
})

test('captcha enabled, disabled and failed variants retain their exact envelopes', async () => {
  for (const response of [
    { code: 200, msg: '操作成功', captchaEnabled: false },
    { code: 200, msg: '操作成功', captchaEnabled: true, uuid: 'fixture-id', img: 'fixture-image' },
  ]) {
    fixture = response
    assert.deepEqual(await sessionApi.captcha(), response)
  }
  assert.equal(calls[0].options.headers.Authorization, undefined)
  fixture = { code: 500, msg: 'fixture-captcha-failure' }
  await assert.rejects(sessionApi.captcha(), /fixture-captcha-failure/)
})

test('getInfo preserves optional capability declaration and top-level user rather than auto-unwrapping', async () => {
  fixture = {
    code: 200,
    msg: '操作成功',
    user: { userId: '9007199254740993', userName: 'fixture', nickName: 'Fixture' },
    roles: [],
    posts: [],
    permissions: ['fixture:read'],
    platformStores: null,
    columnPermissions: null,
  }
  assert.deepEqual(await sessionApi.info(), fixture)
  assert.equal((await sessionApi.info()).personalWorkbench, undefined)
  fixture.personalWorkbench = {
    enabled: true,
    version: 2,
    mode: 'personal-actions',
    personalOnly: true,
    documentTotal: true,
  }
  const enabled = await sessionApi.info()
  assert.equal(enabled.user.userId, '9007199254740993')
  assert.equal(enabled.personalWorkbench.documentTotal, true)
  assert.equal(enabled.data, undefined)
})

test('profile adapter consumes data plus top-level roleGroup/postGroup and rejects missing user data', async () => {
  fixture = {
    code: 200,
    data: { userId: '52', userName: 'fixture', nickName: 'Fixture' },
    roleGroup: 'Role',
    postGroup: 'Post',
  }
  assert.deepEqual(await profileApi.get(), {
    user: fixture.data,
    roleGroup: 'Role',
    postGroup: 'Post',
  })
  fixture = { code: 200, user: fixture.data, roleGroup: 'Role' }
  await assert.rejects(profileApi.get(), /个人资料不完整/)
})

test('todo adapter keeps v2 array and overlapping action total, never replacing total with the action sum', async () => {
  fixture = {
    code: 200,
    msg: '成功',
    data: [
      {
        businessType: 'bizExample',
        businessName: '业务功能示例',
        actions: [
          { action: 'approve', label: '待我审批', count: 1 },
          { action: 'resubmit', label: '退回待修改', count: 1 },
        ],
      },
    ],
    todoTotal: 1,
  }
  const value = await workbenchApi.summary(undefined, true)
  assert.deepEqual(value.groups, fixture.data)
  assert.equal(value.total, 1)
  fixture = { code: 200, msg: '成功', data: [], todoTotal: 0 }
  assert.deepEqual(await workbenchApi.summary(undefined, true), { groups: [], total: 0 })
  fixture = { code: 200, data: [] }
  assert.deepEqual(await workbenchApi.summary(), { groups: [], total: undefined })
  await assert.rejects(workbenchApi.summary(undefined, true), /总数不完整/)
})

test('new explicit response types do not bypass existing business 401 handling', async () => {
  fixture = { code: 401, msg: 'fixture-expired' }
  await assert.rejects(sessionApi.info(), /fixture-expired/)
  assert.equal(localStorage.getItem('twinkle.token'), null)
  assert.deepEqual(events, ['twinkle:unauthorized'])
})
