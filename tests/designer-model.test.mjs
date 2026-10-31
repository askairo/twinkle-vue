import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import ts from 'typescript'
const folder = new URL('../.twinkle/designer-unit/', import.meta.url)
await mkdir(folder, { recursive: true })
const constants = await readFile(
  new URL('../src/api/workflowConstants.ts', import.meta.url),
  'utf8',
)
await writeFile(
  new URL('workflowConstants.mjs', folder),
  ts.transpileModule(constants, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText,
)
for (const name of ['drafts', 'model']) {
  const source = await readFile(
    new URL('../src/features/designer/' + name + '.ts', import.meta.url),
    'utf8',
  )
  const js = ts
    .transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    })
    .outputText.replace("'./drafts'", "'./drafts.mjs'")
    .replace("'../../api/workflowConstants'", "'./workflowConstants.mjs'")
  await writeFile(new URL(name + '.mjs', folder), js)
}
const { inspectXml, validateProcess } = await import(new URL('model.mjs', folder).href)
const xml = await readFile(new URL('../src/features/designer/blank.bpmn', import.meta.url), 'utf8')
test('blank template includes shared applicant node constant', async () => {
  const contract = await import(new URL('workflowConstants.mjs', folder).href)
  assert.ok(xml.includes('id="' + contract.TASK_APPLY_NODE + '"'))
  assert.ok(xml.includes('activiti:assignee="${' + contract.APPLICANT_ASSIGNEE_VARIABLE + '}"'))
})
test('blank template parses with typed Activiti attributes and validates', async () => {
  const { root, warnings } = await inspectXml(xml)
  assert.deepEqual(warnings, [])
  assert.deepEqual(validateProcess(root), [])
  assert.equal(root.rootElements[0].id, '__BLANK_PROCESS_KEY__')
})
test('unsupported known Activiti extension is detected and must never silently save', async () => {
  const unsupported = xml.replace(
    '<userTask id="task_approval" name="审批" activiti:assignee="${approver}" activiti:formKey="3" />',
    '<userTask id="task_approval" name="审批" activiti:assignee="${approver}" activiti:formKey="3"><extensionElements><activiti:taskListener event="create" class="org.example.Probe" /></extensionElements></userTask>',
  )
  assert.ok((await inspectXml(unsupported)).warnings.length)
})
test('rejects invalid SN, unsupported gateway and disconnected paths', async () => {
  for (const source of [
    xml.replace('activiti:formKey="2"', 'activiti:formKey="other"'),
    xml.replace('<endEvent id="end" name="结束" />', '<parallelGateway id="end"/>'),
    xml.replace(
      '<startEvent id="start" name="开始" />',
      '<startEvent id="start" name="开始"><timerEventDefinition id="timer" /></startEvent>',
    ),
    xml.replace(
      '<sequenceFlow id="flow_review" sourceRef="task_review" targetRef="task_approval" />',
      '',
    ),
  ]) {
    assert.ok(validateProcess((await inspectXml(source)).root).length)
  }
})
test('unknown namespaced attrs and generic nested extension tree survive XML roundtrip', async () => {
  const { BpmnModdle } = await import('bpmn-moddle')
  const { activitiDescriptor } = await import(new URL('model.mjs', folder).href)
  const m = new BpmnModdle({ activiti: activitiDescriptor })
  const source = xml
    .replace('<definitions ', '<definitions xmlns:future="urn:twinkle:probe" ')
    .replace('id="task_review"', 'id="task_review" future:note="keep-attribute"')
    .replace(
      '<endEvent id="end" name="结束" />',
      '<endEvent id="end" name="结束"><extensionElements><future:settings><future:entry name="sample">keep-nested-extension</future:entry></future:settings></extensionElements></endEvent>',
    )
  const parsed = await m.fromXML(source)
  const result = await m.toXML(parsed.rootElement)
  assert.equal(parsed.warnings.length, 0)
  assert.ok(result.xml.includes('keep-attribute'))
  assert.ok(result.xml.includes('keep-nested-extension'))
  assert.ok(result.xml.includes('waypoint'))
})
