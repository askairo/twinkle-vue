import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const compile = async rel =>
  ts.transpileModule(await readFile(new URL(rel, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText
const asUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
const tokenUrl = asUrl(await compile('../src/features/auth/token.ts'))
const { request, requestXml, ApiError } = await import(
  asUrl(
    (await compile('../src/api/client.ts')).replaceAll(
      "from '../features/auth/token'",
      `from '${tokenUrl}'`,
    ),
  )
)
let events
beforeEach(() => {
  const storage = new Map()
  const api = {
    getItem: key => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  }
  globalThis.localStorage = api
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} }
  events = []
  globalThis.window = {
    location: { origin: 'http://localhost' },
    dispatchEvent: event => events.push(event.type),
  }
})

test('sends bearer token and encodes queries without putting tokens in URL', async () => {
  localStorage.setItem('twinkle.token', 'test-token')
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer test-token')
    assert.equal(url.searchParams.get('name'), 'A & B')
    assert.deepEqual(url.searchParams.getAll('ids'), ['1', '2'])
    assert.equal(url.searchParams.has('token'), false)
    return Response.json({ code: 200, rows: [], total: 0 })
  }
  assert.equal(
    (await request('/system/user/list', { query: { name: 'A & B', ids: [1, 2] } })).total,
    0,
  )
})

test('anonymous login never sends stored credentials', async () => {
  localStorage.setItem('twinkle.token', 'stale')
  globalThis.fetch = async (_, options) => {
    assert.equal(options.headers.Authorization, undefined)
    return Response.json({ code: 200, token: 'new-session' })
  }
  await request('/login', { anonymous: true, method: 'POST', body: { username: 'test' } })
})

test('business 401 clears the token and notifies the session', async () => {
  localStorage.setItem('twinkle.token', 'expired')
  globalThis.fetch = async () => Response.json({ code: 401, msg: 'Session expired' })
  await assert.rejects(
    request('/getInfo'),
    error => error instanceof ApiError && error.code === 401,
  )
  assert.equal(localStorage.getItem('twinkle.token'), null)
  assert.deepEqual(events, ['twinkle:unauthorized'])
})

test('HTTP 401 with a non-JSON response still clears credentials', async () => {
  localStorage.setItem('twinkle.token', 'expired')
  globalThis.fetch = async () => new Response('Unauthorized', { status: 401 })
  await assert.rejects(request('/getInfo'))
  assert.equal(localStorage.getItem('twinkle.token'), null)
})

test('multipart upload preserves FormData and lets the browser set its boundary', async () => {
  const form = new FormData()
  form.append('file', new Blob(['Twinkle']), 'sample.txt')
  globalThis.fetch = async (_, options) => {
    assert.equal(options.body, form)
    assert.equal(options.headers['Content-Type'], undefined)
    return Response.json({ code: 200, data: 'sample-file-id' })
  }
  assert.equal(
    (await request('/oss/upload', { method: 'POST', body: form })).data,
    'sample-file-id',
  )
})

test('XML transport shares header auth, escapes resource names and returns raw XML', async () => {
  localStorage.setItem('twinkle.token', 'test-token')
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer test-token')
    assert.equal(url.searchParams.get('resourceName'), 'a & b.bpmn')
    return new Response('<definitions/>', {
      headers: { 'Content-Type': 'application/xml;charset=UTF-8' },
    })
  }
  assert.equal(
    await requestXml('/processDefinition/getDefinitionXML', {
      query: { resourceName: 'a & b.bpmn' },
    }),
    '<definitions/>',
  )
})
test('XML rejects JSON business errors and clears HTTP/business expired credentials', async () => {
  localStorage.setItem('twinkle.token', 'test-token')
  globalThis.fetch = async () => Response.json({ code: 401, msg: 'expired' })
  await assert.rejects(requestXml('/xml'), /expired/)
  assert.equal(localStorage.getItem('twinkle.token'), null)
  globalThis.fetch = async () => new Response('not xml', { status: 401 })
  await assert.rejects(requestXml('/xml'))
})
test('XML rejects HTML and streaming overflow, even without Content-Length', async () => {
  globalThis.fetch = async () =>
    new Response('<html/>', { headers: { 'Content-Type': 'text/html' } })
  await assert.rejects(requestXml('/xml'), /XML/)
  globalThis.fetch = async () =>
    new Response('abcdef', { headers: { 'Content-Type': 'application/xml' } })
  await assert.rejects(requestXml('/xml', {}, 5), /2MiB/)
})
test('server validation failures and network errors never become fake success', async () => {
  globalThis.fetch = async () => Response.json({ code: 500, msg: 'Validation failed' })
  await assert.rejects(request('/system/user/list'), /Validation failed/)
  globalThis.fetch = async () => {
    throw new TypeError('fetch failed')
  }
  await assert.rejects(
    request('/system/user/list'),
    error => error instanceof ApiError && error.code === 0,
  )
})
