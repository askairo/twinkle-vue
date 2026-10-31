import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'
const folder = new URL('../.twinkle/system-tree-unit/', import.meta.url)
await fs.mkdir(folder, { recursive: true })
const source = await fs.readFile(new URL('../src/features/system/tree.ts', import.meta.url), 'utf8')
await fs.writeFile(
  new URL('tree.mjs', folder),
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText,
)
const { buildTree, matchTree, visibleTree, treeChoices, nestedChoices } = await import(
  new URL('tree.mjs', folder).href
)
const spec = { id: 'id', parent: 'parentId', order: 'orderNum' }
const records = [
  { id: '13', parentId: 11, name: '研发小组', orderNum: 1 },
  { id: 12, parentId: '10', name: '财务部', orderNum: '10' },
  { id: 10, parentId: 0, name: '总公司', orderNum: 1 },
  { id: 11, parentId: '10', name: '研发部', orderNum: 2 },
  { id: 20, parentId: 999, name: '可见独立部门', orderNum: 2 },
]
test('unordered mixed-ID records form an ordered authorized forest without mutating input', () => {
  const before = structuredClone(records),
    model = buildTree(records, spec)
  assert.deepEqual(
    model.roots.map(n => n.key),
    ['10', '20'],
  )
  assert.deepEqual(
    model.nodes.get('10').children.map(n => n.key),
    ['11', '12'],
  )
  assert.equal(model.nodes.get('13').parent.key, '11')
  assert.equal(model.nodes.get('20').parent, undefined)
  assert.deepEqual(records, before)
})
test('visible rows honor expansion, depth and whole-tree expand/collapse', () => {
  const model = buildTree(records, spec)
  assert.deepEqual(
    visibleTree(model, new Set()).map(n => n.key),
    ['10', '20'],
  )
  assert.deepEqual(
    visibleTree(model, new Set(['10'])).map(n => [n.key, n.depth]),
    [
      ['10', 0],
      ['11', 1],
      ['12', 1],
      ['20', 0],
    ],
  )
  assert.deepEqual(
    visibleTree(model, new Set(model.nodes.keys())).map(n => n.key),
    ['10', '11', '13', '12', '20'],
  )
})
test('search retains accessible ancestors and automatically identifies expansion paths', () => {
  const model = buildTree(records, spec),
    match = matchTree(model, ' 小组 ', 'name')
  assert.equal(match.matches, 1)
  assert.deepEqual([...match.ancestors], ['11', '10'])
  assert.deepEqual(
    visibleTree(model, match.ancestors, match.included).map(n => n.key),
    ['10', '11', '13'],
  )
  assert.equal(matchTree(model, 'not found', 'name').included.size, 0)
  assert.equal(matchTree(model, '', 'name').matches, 5)
})
test('missing visible parent is not invented and remains searchable', () => {
  const model = buildTree(records, spec),
    match = matchTree(model, '独立', 'name')
  assert.deepEqual(
    visibleTree(model, match.ancestors, match.included).map(n => n.key),
    ['20'],
  )
  assert.equal(model.nodes.has('999'), false)
})
test('flat hierarchical choices exclude current node and all descendants with mixed ID types', () => {
  const choices = treeChoices(buildTree(records, spec), 'id', 'name')
  assert.deepEqual(
    choices.map(x => x.value),
    [10, 11, '13', 12, 20],
  )
  assert.equal(choices.find(x => x.value === '13').label, '　　研发小组')
  const parentOptions = choices.filter(x => String(x.value) !== '11' && !x.ancestors.includes('11'))
  assert.deepEqual(
    parentOptions.map(x => x.value),
    [10, 12, 20],
  )
})
test('nested menu selection preserves IDs/independent options and parent ancestry', () => {
  const choices = nestedChoices([
    {
      id: '9007199254740993',
      label: '系统',
      children: [{ id: 2, label: '菜单', children: [{ id: '3', label: '编辑权限' }] }],
    },
  ])
  assert.equal(choices[0].value, '9007199254740993')
  assert.deepEqual(choices[2].ancestors, ['9007199254740993', '2'])
  assert.equal(choices[2].label, '　　编辑权限')
})
test('cycles, duplicate IDs and missing IDs fail explicitly instead of hanging or hiding rows', () => {
  assert.throws(
    () =>
      buildTree(
        [
          { id: 1, parentId: 2 },
          { id: 2, parentId: 1 },
        ],
        spec,
      ),
    /循环/,
  )
  assert.throws(() => buildTree([{ id: 1, parentId: 1 }], spec), /循环/)
  assert.throws(() => buildTree([{ id: 1 }, { id: '1' }], spec), /重复/)
  assert.throws(() => buildTree([{ name: 'no ID' }], spec), /ID/)
  assert.throws(
    () => nestedChoices([{ id: 1, label: 'one', children: [{ id: '1', label: 'duplicate' }] }]),
    /重复|循环/,
  )
})
test('deep forests are built and traversed without recursive stack overflow', () => {
  const rows = Array.from({ length: 2500 }, (_, i) => ({ id: i + 1, parentId: i, name: String(i) }))
  const model = buildTree(rows, spec)
  assert.equal(visibleTree(model, new Set(model.nodes.keys())).length, 2500)
})
