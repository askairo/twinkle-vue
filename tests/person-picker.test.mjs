import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'

const folder = new URL('../.twinkle/person-picker-unit/', import.meta.url)
await fs.mkdir(folder, { recursive: true })
const source = await fs.readFile(
  new URL('../src/components/personPicker.ts', import.meta.url),
  'utf8',
)
// Strip type-only import for transpile; keep runtime free of Vue.
const stripped = source.replace(/import type \{ PersonCandidate \} from '\.\.\/api\/persons'\n/, '')
await fs.writeFile(
  new URL('personPicker.mjs', folder),
  ts.transpileModule(stripped, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText,
)
const {
  PERSON_PICKER_MAX,
  applyPick,
  canAddMore,
  displayLabel,
  mergeResolved,
  normalizeAccounts,
  removeAccount,
} = await import(new URL('personPicker.mjs', folder).href)

test('normalizeAccounts trims, dedupes, preserves order, and caps at max', () => {
  assert.deepEqual(normalizeAccounts([' alice ', 'bob', 'alice', '', 'carol'], 2), ['alice', 'bob'])
  assert.equal(PERSON_PICKER_MAX, 30)
})

test('applyPick replaces in single mode and appends until limit in multi mode', () => {
  assert.deepEqual(applyPick(['a'], { userName: 'b' }, false).next, ['b'])
  const mid = applyPick(['a'], { userName: 'b' }, true)
  assert.deepEqual(mid.next, ['a', 'b'])
  assert.equal(mid.limited, false)
  const full = Array.from({ length: 30 }, (_, i) => `u${i}`)
  const blocked = applyPick(full, { userName: 'extra' }, true)
  assert.equal(blocked.limited, true)
  assert.equal(blocked.next.length, 30)
  assert.ok(!canAddMore(30))
  assert.ok(canAddMore(29))
})

test('mergeResolved marks missing accounts inactive without inventing sensitive fields', () => {
  const rows = mergeResolved(
    ['alice', 'ghost'],
    [{ userId: 1, userName: 'alice', nickName: 'Alice' }],
  )
  assert.deepEqual(rows, [
    { userName: 'alice', nickName: 'Alice', userId: 1, inactive: false },
    { userName: 'ghost', nickName: 'ghost', inactive: true },
  ])
  assert.equal(displayLabel(rows[1]), 'ghost·失效')
  assert.equal(displayLabel(rows[0]), 'Alice（alice）')
  for (const row of rows) {
    assert.equal('phonenumber' in row, false)
    assert.equal('email' in row, false)
    assert.equal('roles' in row, false)
  }
})

test('removeAccount drops one name and keeps the rest ordered', () => {
  assert.deepEqual(removeAccount(['a', 'b', 'c'], 'b'), ['a', 'c'])
})
