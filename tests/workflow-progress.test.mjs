import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'
const folder = new URL('../.twinkle/workflow-progress-unit/', import.meta.url)
await fs.mkdir(folder, { recursive: true })
const source = await fs.readFile(
  new URL('../src/features/workflow/progress.ts', import.meta.url),
  'utf8',
)
await fs.writeFile(
  new URL('progress.mjs', folder),
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText,
)
const { progressState, progressLabel, orderedProgress, plannedProgress } = await import(
  new URL('progress.mjs', folder).href
)
test('progress uses explicit server state, not approval outcome, position or old-round timestamp', () => {
  for (const [value, state, label] of [
    ['0', 'pending', '待办理'],
    ['1', 'done', '已办理'],
    ['3', 'current', '办理中'],
    ['9', 'skipped', '已跳过'],
  ]) {
    assert.equal(progressState(value), state)
    assert.equal(progressState(Number(value)), state)
    assert.equal(progressLabel(value), label)
  }
  for (const value of [null, undefined, '', true, 'other']) {
    assert.equal(progressState(value), 'unknown')
    assert.equal(progressLabel(value), '状态未知')
  }
  const row = { flowStatus: '0', approvedTime: '2026-10-25 10:00:00' }
  assert.equal(progressState(row.flowStatus), 'pending')
  assert.notEqual(progressLabel('1'), '已通过')
})
test('complete explicit sequence sorts stably without mutating input or dropping future/repeated nodes', () => {
  const rows = Object.freeze([
    Object.freeze({ taskDefKey: 'future', flowStatus: '0', sn: 3 }),
    Object.freeze({ taskDefKey: 'repeat', flowStatus: '1', sn: 1 }),
    Object.freeze({ taskDefKey: 'repeat', flowStatus: '3', sn: 2 }),
    Object.freeze({ taskDefKey: 'other', flowStatus: '9', sn: 2 }),
  ])
  assert.deepEqual(
    orderedProgress(rows).map(row => row.taskDefKey),
    ['repeat', 'repeat', 'other', 'future'],
  )
  assert.deepEqual(
    rows.map(row => row.sn),
    [3, 1, 2, 2],
  )
  assert.equal(orderedProgress(rows).length, 4)
})
test('missing or invalid sequence metadata preserves server order and every unknown/pending node', () => {
  for (const sn of [undefined, null, NaN, Infinity, '2']) {
    const rows = [
      { taskDefKey: 'a', flowStatus: '0', sn: 3 },
      { taskDefKey: 'b', flowStatus: 'unknown', sn },
    ]
    assert.deepEqual(orderedProgress(rows), rows)
    assert.notEqual(orderedProgress(rows), rows)
  }
  assert.deepEqual(orderedProgress([]), [])
})
test('fixed-template plan never invents a task, assignee, completion, time or history', () => {
  const plan = plannedProgress([
    { key: 'a', name: 'Apply' },
    { key: 'b', name: 'Review' },
    { key: 'c', name: 'Approve' },
  ])
  assert.equal(plan.length, 3)
  assert.ok(plan.every(row => row.flowStatus === '0'))
  assert.deepEqual(Object.keys(plan[0]).sort(), ['flowStatus', 'taskDefKey', 'taskDefName'])
  assert.equal(new Set(plan).size, 3)
})
test('supplier/query share one progress skin and render every node plus only intervening arrows', async () => {
  const read = file => fs.readFile(new URL('../' + file, import.meta.url), 'utf8')
  for (const file of [
    'src/features/bizexample/BizExampleWorkflowStrip.vue',
    'src/views/WorkflowView.vue',
  ])
    assert.match(await read(file), /<WorkflowProgress/)
  const component = await read('src/features/workflow/WorkflowProgress.vue')
  assert.match(component, /v-for="\(step,index\) in nodes"/)
  assert.match(component, /v-if="index<nodes.length-1"/)
  assert.match(component, /aria-current/)
  assert.doesNotMatch(component, /v-html|\.filter\(/)
  assert.match(component, /progressState\(step.flowStatus\)==='done' && step.approvedTime/)
  const css = await read('src/ui.css')
  assert.match(css, /data-state="done"\] \{ color:var\(--ink\)/)
  assert.match(css, /data-state="current"\] \{ color:var\(--accent-ink\)/)
  assert.match(css, /workflow-progress-item[^}]+color:var\(--ink-muted\)/)
})
