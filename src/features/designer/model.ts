import { BpmnModdle } from 'bpmn-moddle'
import { TASK_APPLY_NODE, APPLICANT_ASSIGNEE_VARIABLE } from '../../api/workflowConstants'
import { assertXmlEnvelope } from './drafts'
export interface BpmnElement {
  $type: string; id: string; name?: string; isExecutable?: boolean; $attrs?: Record<string, string>
  rootElements?: BpmnElement[]; flowElements?: BpmnElement[]; diagrams?: BpmnElement[]; plane?: BpmnElement
  bpmnElement?: BpmnElement; planeElement?: BpmnElement[]; sourceRef?: BpmnElement; targetRef?: BpmnElement
  conditionExpression?: { body?: string }; loopCharacteristics?: BpmnElement; eventDefinitions?: BpmnElement[]
  isSequential?: boolean; completionCondition?: { body?: string }; loopCardinality?: BpmnElement; get(name: string): unknown
}
export interface Issue { id?: string; message: string }
export const activitiDescriptor = { name: 'TwinkleActiviti', uri: 'http://activiti.org/bpmn', prefix: 'activiti', xml: { tagAlias: 'lowerCase' }, types: [{
  name: 'UserTaskProperties', extends: ['bpmn:UserTask'], properties: ['assignee', 'candidateUsers', 'candidateGroups', 'formKey', 'skipExpression'].map(name => ({ name, isAttr: true, type: 'String' })),
}, { name: 'MultiInstanceProperties', extends: ['bpmn:MultiInstanceLoopCharacteristics'], properties: ['collection', 'elementVariable'].map(name => ({ name, isAttr: true, type: 'String' })) }] }
export type ApprovalMode = 'single' | 'all' | 'any' | 'business'
export function approvalCondition(nodeId: string, mode: ApprovalMode) {
  if (mode === 'any') return '${nrOfCompletedInstances >= 1}'
  if (mode === 'all') return '${nrOfCompletedInstances == nrOfInstances}'
  return '${' + nodeId + "_mode == 'any' || nrOfCompletedInstances == nrOfInstances}"
}
export function multiConfig(element: BpmnElement) {
  const loop = element.loopCharacteristics
  if (!loop) return { mode: 'single' as ApprovalMode, collection: '', member: '' }
  const condition = (loop.completionCondition?.body || '').replace(/\s+/g, '')
  const mode: ApprovalMode = condition === approvalCondition(element.id, 'any').replace(/\s+/g, '') ? 'any' : condition === approvalCondition(element.id, 'all').replace(/\s+/g, '') ? 'all' : 'business'
  return { mode, collection: String(loop.get('activiti:collection') || ''), member: String(loop.get('activiti:elementVariable') || '') }
}
export async function inspectXml(xml: string): Promise<{ root: BpmnElement; warnings: string[] }> {
  assertXmlEnvelope(xml)
  const parsed = await new BpmnModdle({ activiti: activitiDescriptor }).fromXML(xml)
  return { root: parsed.rootElement, warnings: parsed.warnings.map(warning => warning.message) }
}
export function validateProcess(root: BpmnElement): Issue[] {
  const issues: Issue[] = []
  const processes = (root.rootElements || []).filter(element => element.$type === 'bpmn:Process')
  if (processes.length !== 1 || root.rootElements?.length !== 1) return [{ message: '本阶段只部署单一、无池/协作的顺序审批流程。' }]
  const process = processes[0], elements = process.flowElements || []
  if (!/^[A-Za-z_][\w.-]{0,63}$/.test(process.id)) issues.push({ id: process.id, message: '流程 Key 必须以字母/下划线开头，最多 64 位。' })
  if (!process.isExecutable) issues.push({ id: process.id, message: '流程必须标记为可执行。' })
  const allowed = new Set(['bpmn:StartEvent', 'bpmn:EndEvent', 'bpmn:UserTask', 'bpmn:SequenceFlow'])
  for (const element of elements) {
    if (!allowed.has(element.$type)) issues.push({ id: element.id, message: '当前仅认证开始/结束/用户任务及顺序连线，不部署此节点类型。' })
    if (element.eventDefinitions?.length) issues.push({ id: element.id, message: '暂不部署带事件定义的节点。' })
    if (element.loopCharacteristics) {
      const config = multiConfig(element), loop = element.loopCharacteristics
      const condition = (loop.completionCondition?.body || '').replace(/\s+/g, '')
      if (element.$type !== 'bpmn:UserTask' || loop.isSequential || loop.loopCardinality || !/^[A-Za-z_]\w{0,63}$/.test(config.collection) || !/^[A-Za-z_]\w{0,63}$/.test(config.member)
        || condition !== approvalCondition(element.id, config.mode).replace(/\s+/g, '')) issues.push({ id: element.id, message: '仅支持有集合变量的并行会审/或审及标准完成条件；不接受串行/自定义循环。' })
      if (element.get('activiti:assignee') !== '${' + config.member + '}') issues.push({ id: element.id, message: '多人节点办理人必须引用该节点的集合元素变量。' })
    }
  }
  const starts = elements.filter(e => e.$type === 'bpmn:StartEvent'), ends = elements.filter(e => e.$type === 'bpmn:EndEvent'), tasks = elements.filter(e => e.$type === 'bpmn:UserTask'), flows = elements.filter(e => e.$type === 'bpmn:SequenceFlow')
  if (starts.length !== 1 || ends.length !== 1 || !tasks.length) issues.push({ message: '需要一个开始、一个结束和至少一个用户任务。' })
  if (!root.diagrams?.some(diagram => diagram.plane?.bpmnElement?.id === process.id && diagram.plane.planeElement?.length)) issues.push({ message: '缺少当前流程的 BPMN DI 布局。' })
  const sns = tasks.map(task => String(task.get('activiti:formKey') || ''))
  if (sns.some(sn => !/^\d{1,6}$/.test(sn) || Number(sn) < 1) || new Set(sns.map(Number)).size !== sns.length) issues.push({ message: '用户任务序号须为不重复正整数（兼容 formKey），不是节点 ID 或业务表单标识。' })
  if ([...sns].sort().join(',') !== [...sns].sort((a,b) => Number(a)-Number(b)).join(',')) issues.push({ message: '多位序号须补零以兼容现有排序，例如 01、02、10，不能混用 1、2、10。' })
  for (const task of tasks) {
    if (!task.name?.trim()) issues.push({ id: task.id, message: '请填写用户任务名称。' })
    if (!String(task.get('activiti:assignee') || '').trim()) issues.push({ id: task.id, message: '请填写办理人或后端提供的办理人变量。' })
  }
  for (const flow of flows) if (!flow.sourceRef || !flow.targetRef) issues.push({ id: flow.id, message: '连线缺少起点或终点。' })
  const nodes = elements.filter(e => e.$type !== 'bpmn:SequenceFlow')
  for (const node of nodes) {
    const incoming = flows.filter(f => f.targetRef?.id === node.id).length, outgoing = flows.filter(f => f.sourceRef?.id === node.id).length
    if (incoming !== (node.$type === 'bpmn:StartEvent' ? 0 : 1) || outgoing !== (node.$type === 'bpmn:EndEvent' ? 0 : 1)) issues.push({ id: node.id, message: '顺序流程节点必须接入完整、单入单出路径（开始/结束除外）。' })
  }
  const visited = new Set<string>(); let cursor = starts[0]
  while (cursor && !visited.has(cursor.id)) { visited.add(cursor.id); cursor = flows.find(f => f.sourceRef?.id === cursor.id)?.targetRef as BpmnElement }
  if (visited.size !== nodes.length || (cursor && visited.has(cursor.id))) issues.push({ message: '流程存在环路或与主路径断开的节点。' })
  if (['twinkleApplication', 'twinkleApplicationMulti'].includes(process.id)) {
    const first = flows.find(f => f.sourceRef?.id === starts[0]?.id)?.targetRef
    if (first?.id !== TASK_APPLY_NODE || first.get('activiti:assignee') !== '${' + APPLICANT_ASSIGNEE_VARIABLE + '}') issues.push({ message: '通用申请模板的首个任务必须为 task_applicant_node，办理人为 ${applicant}。' })
    for (const [id, legacy, member, collection] of [['task_review', 'reviewer', 'reviewMember', 'reviewers'], ['task_approval', 'approver', 'approvalMember', 'approvers']]) {
      const task = tasks.find(task => task.id === id)
      const variable = task?.loopCharacteristics ? member : legacy
      if (!task || task.get('activiti:assignee') !== '${' + variable + '}') issues.push({ message: `通用申请需保留 ${id} 及后端提供的 ${variable} 办理人。` })
      if (task?.loopCharacteristics && multiConfig(task).collection !== collection) issues.push({ id, message: `通用申请人员集合须使用 ${collection}。` })
    }
  }
  return issues
}
