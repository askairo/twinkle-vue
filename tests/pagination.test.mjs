import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'
const folder = new URL('../.twinkle/pagination-unit/', import.meta.url)
await fs.mkdir(folder, { recursive: true })
const source = await fs.readFile(
  new URL('../src/components/pagination.ts', import.meta.url),
  'utf8',
)
await fs.writeFile(
  new URL('pagination.mjs', folder),
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText,
)
const { pageSizes, isPageSize, pageChange } = await import(new URL('pagination.mjs', folder).href)
test('shared sizes support existing 10/30 defaults and bounded enterprise choices', () => {
  assert.deepEqual(pageSizes, [10, 20, 30, 50, 100])
  for (const size of pageSizes) assert.ok(isPageSize(size))
  for (const size of [0, -1, 11, 200, NaN, Infinity]) assert.equal(isPageSize(size), false)
})
test('size changes return first page including empty lists', () => {
  assert.deepEqual(pageChange(5, 10, 100, 5, 50), { page: 1, pageSize: 50 })
  assert.deepEqual(pageChange(1, 30, 0, 1, 10), { page: 1, pageSize: 10 })
  assert.equal(pageChange(1, 10, 100, 1, 999), undefined)
})
test('previous/next boundaries use actual page size and partial last page', () => {
  assert.equal(pageChange(1, 20, 41, 0), undefined)
  assert.deepEqual(pageChange(1, 20, 41, 2), { page: 2, pageSize: 20 })
  assert.deepEqual(pageChange(2, 20, 41, 3), { page: 3, pageSize: 20 })
  assert.equal(pageChange(3, 20, 41, 4), undefined)
  assert.equal(pageChange(2, 20, 40, 3), undefined)
})
test('empty, unchanged and forged page values do not request invalid data', () => {
  assert.equal(pageChange(1, 10, 0, 2), undefined)
  assert.equal(pageChange(1, 10, 20, 1), undefined)
  assert.equal(pageChange(1, 10, 20, 1.5), undefined)
  assert.equal(pageChange(1, 10, 20, NaN), undefined)
  assert.deepEqual(pageChange(2, 10, 0, 1), { page: 1, pageSize: 10 })
})
