import test, { beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => readFileSync(join(root, rel), 'utf8')

const compile = async rel =>
  ts.transpileModule(await readFile(new URL(rel, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText
const asUrl = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`

test('auth-tab-session contract: localStorage token helpers + storage logout sync', () => {
  const tokenSrc = read('src/features/auth/token.ts')
  const session = read('src/stores/session.ts')
  const client = read('src/api/client.ts')
  const files = read('src/api/files.ts')
  const router = read('src/router.ts')

  assert.match(tokenSrc, /export const TOKEN_KEY = 'twinkle\.token'/)
  assert.match(tokenSrc, /localStorage\.getItem\(TOKEN_KEY\)/)
  assert.match(tokenSrc, /localStorage\.setItem\(TOKEN_KEY/)
  assert.match(tokenSrc, /localStorage\.removeItem\(TOKEN_KEY\)/)
  assert.match(tokenSrc, /sessionStorage\.getItem\(TOKEN_KEY\)/) // legacy migrate
  assert.match(tokenSrc, /isTokenClearedEvent/)

  assert.match(session, /from '\.\.\/features\/auth\/token'/)
  assert.match(session, /setToken\(/)
  assert.match(session, /clearToken\(/)
  assert.match(session, /getToken\(/)
  assert.doesNotMatch(session, /sessionStorage\.(get|set|remove)Item\('twinkle\.token'\)/)

  assert.match(client, /getToken\(/)
  assert.match(client, /clearToken\(/)
  assert.doesNotMatch(client, /sessionStorage\.(get|set|remove)Item\('twinkle\.token'\)/)

  assert.match(files, /getToken\(/)
  assert.match(files, /clearToken\(/)

  assert.match(router, /getToken\(/)
  assert.match(router, /isTokenClearedEvent\(event\)/)
  assert.match(router, /addEventListener\('storage'/)
})

let localMap, sessionMap
beforeEach(() => {
  localMap = new Map()
  sessionMap = new Map()
  globalThis.localStorage = {
    getItem: key => localMap.get(key) ?? null,
    setItem: (key, value) => localMap.set(key, String(value)),
    removeItem: key => localMap.delete(key),
  }
  globalThis.sessionStorage = {
    getItem: key => sessionMap.get(key) ?? null,
    setItem: (key, value) => sessionMap.set(key, String(value)),
    removeItem: key => sessionMap.delete(key),
  }
})

const { getToken, setToken, clearToken, isTokenClearedEvent, TOKEN_KEY } = await import(
  asUrl(await compile('../src/features/auth/token.ts'))
)

test('getToken migrates legacy sessionStorage into localStorage once', () => {
  sessionMap.set(TOKEN_KEY, 'legacy-token')
  assert.equal(getToken(), 'legacy-token')
  assert.equal(localMap.get(TOKEN_KEY), 'legacy-token')
  assert.equal(sessionMap.has(TOKEN_KEY), false)
  assert.equal(getToken(), 'legacy-token')
})

test('setToken writes localStorage and clears legacy sessionStorage', () => {
  sessionMap.set(TOKEN_KEY, 'stale')
  setToken('fresh')
  assert.equal(localMap.get(TOKEN_KEY), 'fresh')
  assert.equal(sessionMap.has(TOKEN_KEY), false)
})

test('clearToken removes both storages', () => {
  setToken('x')
  sessionMap.set(TOKEN_KEY, 'y')
  clearToken()
  assert.equal(localMap.has(TOKEN_KEY), false)
  assert.equal(sessionMap.has(TOKEN_KEY), false)
})

test('isTokenClearedEvent detects cross-tab logout', () => {
  assert.equal(isTokenClearedEvent({ key: TOKEN_KEY, newValue: null }), true)
  assert.equal(isTokenClearedEvent({ key: TOKEN_KEY, newValue: 'other' }), false)
  assert.equal(isTokenClearedEvent({ key: 'other', newValue: null }), false)
})
