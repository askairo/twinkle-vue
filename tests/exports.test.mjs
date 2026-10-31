import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'
const folder = new URL('../.twinkle/export-unit/', import.meta.url)
await fs.mkdir(folder, { recursive: true })
for (const [source, target] of [
  ['../src/features/bizexample/export.ts', 'filter.mjs'],
  ['../src/api/reports.ts', 'reports.mjs'],
]) {
  let code = ts.transpileModule(await fs.readFile(new URL(source, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText
  code = code.replace("from './client'", "from './client.mjs'")
  await fs.writeFile(new URL(target, folder), code)
}
await fs.writeFile(
  new URL('client.mjs', folder),
  'export class ApiError extends Error{constructor(message,code){super(message);this.code=code}};export const request=(...args)=>globalThis.__reportRequest(...args)',
)
const { appliedExportQuery } = await import(new URL('filter.mjs', folder).href),
  { reportsApi } = await import(new URL('reports.mjs', folder).href)
test('export uses applied route filters, not current page, edited input or client actor scope', () => {
  assert.deepEqual(
    appliedExportQuery({
      q: 'applied',
      status: 'approved',
      page: '7',
      size: '10',
      createId: '1',
      userId: '1',
      keyword: 'unsaved',
    }),
    { keyword: 'applied', status: 'approved' },
  )
  assert.deepEqual(appliedExportQuery({ q: ['bad'], status: 'unknown' }), {
    keyword: undefined,
    status: undefined,
  })
})
test('export center request has real pagination and cannot send a client creator identity', async () => {
  let captured
  globalThis.__reportRequest = async (...args) => {
    captured = args
    return { code: 200, rows: [], total: 0 }
  }
  await reportsApi.list({
    pageNum: 3,
    pageSize: 50,
    status: 'SUCCESS',
    fileName: 'applied',
    createId: 'another-user',
  })
  assert.deepEqual(captured[1].query, { pageNum: 3, pageSize: 50 })
  assert.deepEqual(captured[1].body, { fileName: 'applied', status: ['SUCCESS'] })
})
test('download link uses exact text task ID and authenticates via shared API, not URL token', async () => {
  let path
  globalThis.__reportRequest = async value => {
    path = value
    return {
      code: 200,
      data: {
        url: 'http://localhost/generated.xlsx',
        fileName: 'fixture.xlsx',
        expiresInSeconds: 60,
      },
    }
  }
  assert.equal((await reportsApi.link('9007199254740993')).expiresInSeconds, 60)
  assert.equal(path, '/common/report/9007199254740993/download-link')
  assert.ok(!path.includes('token'))
})
test('non-HTTP download links are never rendered as clickable capabilities', async () => {
  globalThis.__reportRequest = async () => ({
    code: 200,
    data: { url: 'javascript:alert(1)', fileName: 'fixture.xlsx', expiresInSeconds: 60 },
  })
  await assert.rejects(reportsApi.link('1'), /协议无效/)
})
test('export view pauses pending-only polls with tab scope and destroys requests and links on disposal', async () => {
  const source = await fs.readFile(new URL('../src/views/ExportsView.vue', import.meta.url), 'utf8')
  assert.match(source, /workspacePage\?\.active/)
  assert.match(source, /\['WAITING','RUNNING'\]/)
  assert.match(source, /onBeforeUnmount/)
  assert.match(source, /linkController\?\.abort/)
  assert.doesNotMatch(source, /localStorage|sessionStorage\.setItem|setInterval/)
  assert.match(source, /rel="noreferrer noopener"/)
})
