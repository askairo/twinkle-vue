<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onActivated,
  onBeforeUnmount,
  reactive,
  ref,
  shallowRef,
} from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import Modeler from 'bpmn-js/lib/Modeler'
import Viewer from 'bpmn-js/lib/NavigatedViewer'
import 'bpmn-js/dist/assets/diagram-js.css'
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn.css'
import { request, requestXml } from '../../api/client'
import {
  activeDraftContext,
  assertXmlEnvelope,
  deleteDraft,
  loadDraft,
  registerLogoutGuard,
  saveDraft,
} from './drafts'
import {
  activitiDescriptor,
  inspectXml,
  validateProcess,
  multiConfig,
  approvalCondition,
  type ApprovalMode,
  type BpmnElement,
  type Issue,
} from './model'
import { designerTools } from './tools'
import { useWorkspaceState, useWorkspaceLeave } from '../workspace/context'
import blankXml from './blank.bpmn?raw'
import type { Definition } from '../../api/definitions'
import { getToken } from '../auth/token'
const props = defineProps<{ definition?: Definition; readOnly?: boolean; restore?: boolean }>()
const emit = defineEmits<{ close: []; deployed: [] }>()
const canvas = ref<HTMLDivElement>()
const busy = ref(true),
  dirty = ref(false),
  blocked = ref(false),
  error = ref(''),
  notice = ref('')
const warnings = ref<string[]>([]),
  issues = ref<Issue[]>([])
const selected = shallowRef<BpmnElement>(),
  process = shallowRef<BpmnElement>()
const fields = reactive({
  id: '',
  name: '',
  assignee: '',
  sn: '',
  skip: '',
  condition: '',
  mode: 'single' as ApprovalMode,
  collection: '',
  member: '',
})
const processFields = reactive({ id: '', name: '' })
const context = activeDraftContext()
const editable = computed(() => !props.readOnly && !blocked.value && !busy.value)
let instance: Modeler | Viewer | undefined,
  originalXml = '',
  importing = false,
  alive = true
let source: { id: string; key: string; version: number } | undefined = props.definition
let unregister: (() => void) | undefined
const controller = new AbortController()
// The library owns its DI services; typed casts are confined to this adapter boundary.
function service<T = any>(name: string): T {
  if (!instance) throw new Error('画布尚未就绪。')
  return instance.get<T>(name)
}
function createInstance(viewOnly: boolean) {
  instance?.destroy()
  const options = { container: canvas.value!, moddleExtensions: { activiti: activitiDescriptor } }
  instance = viewOnly
    ? new Viewer(options)
    : new Modeler({ ...options, additionalModules: [designerTools] })
  instance.on('selection.changed', (event: any) => select(event.newSelection?.[0]?.businessObject))
  instance.on('commandStack.changed', () => {
    if (!importing) {
      dirty.value = true
      if (selected.value) select(selected.value)
      const root = service('canvas').getRootElement().businessObject
      process.value = root
      processFields.id = root.id
      processFields.name = root.name || ''
    }
  })
}
function select(element?: BpmnElement) {
  selected.value = element
  fields.id = element?.id || ''
  fields.name = element?.name || ''
  fields.assignee = String(element?.get('activiti:assignee') || '')
  fields.sn = String(element?.get('activiti:formKey') || '')
  fields.skip = String(element?.get('activiti:skipExpression') || '')
  fields.condition = element?.conditionExpression?.body || ''
  const config = element
    ? multiConfig(element)
    : { mode: 'single' as ApprovalMode, collection: '', member: '' }
  fields.mode = config.mode
  fields.collection = config.collection
  fields.member = config.member
}
function authenticated() {
  return !!getToken()
}
function pendingFields() {
  if (
    process.value &&
    (processFields.id !== process.value.id || processFields.name !== (process.value.name || ''))
  )
    return true
  const element = selected.value
  if (!element) return false
  if (fields.id !== element.id || fields.name !== (element.name || '')) return true
  if (element.$type === 'bpmn:UserTask') {
    const config = multiConfig(element)
    return (
      fields.assignee !== String(element.get('activiti:assignee') || '') ||
      fields.sn !== String(element.get('activiti:formKey') || '') ||
      fields.skip !== String(element.get('activiti:skipExpression') || '') ||
      fields.mode !== config.mode ||
      fields.collection !== config.collection ||
      fields.member !== config.member
    )
  }
  return (
    element.$type === 'bpmn:SequenceFlow' &&
    fields.condition !== (element.conditionExpression?.body || '')
  )
}
function assertSession() {
  if (
    !alive ||
    !authenticated() ||
    (context && activeDraftContext()?.identity !== context.identity)
  )
    throw new Error('会话已变化，不能保存原账号的草稿。')
}
const workspaceLeave = useWorkspaceLeave()
useWorkspaceState(() => ({
  dirty: authenticated() && (dirty.value || pendingFields()),
  busy: busy.value,
  logoutSensitive: true,
}))
function confirmLeave() {
  return (
    workspaceLeave() ||
    !authenticated() ||
    !(dirty.value || pendingFields()) ||
    window.confirm('流程尚未保存或导出，离开会丢失当前修改。确认离开？')
  )
}
onBeforeRouteLeave(to => workspaceLeave(to) || confirmLeave())
function close() {
  if (confirmLeave()) emit('close')
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (authenticated() && (dirty.value || pendingFields())) {
    event.preventDefault()
    event.returnValue = ''
  }
}
function lostSession() {
  dirty.value = false
  originalXml = ''
  instance?.clear()
  blocked.value = true
}
function focusIssue(issue: Issue) {
  if (!issue.id) return
  const element = service('elementRegistry').get(issue.id)
  if (element) {
    service('canvas').scrollToElement(element)
    service('selection').select(element)
  }
}
async function load(xml: string) {
  busy.value = true
  error.value = ''
  notice.value = ''
  issues.value = []
  warnings.value = []
  blocked.value = false
  importing = true
  originalXml = xml // Always preserve the original, including unsupported content.
  try {
    const parsed = await inspectXml(xml)
    if (!alive) return
    createInstance(!!props.readOnly || !!parsed.warnings.length)
    const imported = await instance!.importXML(xml)
    if (!alive) return
    warnings.value = [...new Set([...parsed.warnings, ...imported.warnings.map(w => String(w))])]
    blocked.value = !!warnings.value.length
    process.value = parsed.root.rootElements?.find(e => e.$type === 'bpmn:Process')
    const liveProcess = service('canvas').getRootElement().businessObject as BpmnElement
    process.value = liveProcess
    processFields.id = liveProcess.id
    processFields.name = liveProcess.name || ''
    if (blocked.value)
      notice.value =
        '包含未支持结构，已阻止保存和部署。显示内容可能不完整；请下载原始 XML，不能将解析后内容当作修复。'
    service('canvas').zoom('fit-viewport')
    select()
    dirty.value = false
  } catch (cause) {
    if (!alive) return
    createInstance(true)
    blocked.value = true
    error.value = cause instanceof Error ? cause.message : '无法读取流程 XML。'
  } finally {
    if (alive) {
      importing = false
      busy.value = false
    }
  }
}
async function fresh() {
  if (!confirmLeave()) return
  source = undefined
  const key = 'workflow_' + Date.now().toString(36)
  await load(blankXml.replaceAll('__BLANK_PROCESS_KEY__', key))
  if (!blocked.value) dirty.value = true
}
function applyProcess() {
  if (!editable.value || !process.value) return
  try {
    service('modeling').updateProperties(service('canvas').getRootElement(), {
      id: processFields.id.trim(),
      name: processFields.name.trim(),
      isExecutable: true,
    })
    dirty.value = true
    error.value = ''
  } catch {
    error.value = '流程 Key 重复或格式无效，请修正。'
  }
}
function applySelection() {
  if (!editable.value || !selected.value) return
  try {
    const element = service('elementRegistry').get(selected.value.id)
    const changes: Record<string, unknown> = { id: fields.id.trim(), name: fields.name.trim() }
    let loop: BpmnElement | undefined, loopProperties: Record<string, unknown> | undefined
    if (selected.value.$type === 'bpmn:UserTask') {
      Object.assign(changes, {
        'activiti:assignee': fields.assignee.trim(),
        'activiti:formKey': fields.sn.trim(),
        'activiti:skipExpression': fields.skip.trim() || undefined,
      })
      if (fields.mode === 'single') {
        changes.loopCharacteristics = undefined
        const old = multiConfig(selected.value)
        if (old.mode !== 'single' && fields.assignee === '${' + old.member + '}')
          changes['activiti:assignee'] =
            selected.value.id === 'task_review'
              ? '${reviewer}'
              : selected.value.id === 'task_approval'
                ? '${approver}'
                : ''
      } else {
        const collection = fields.collection.trim() || fields.id.trim() + '_users',
          member = fields.member.trim() || fields.id.trim() + '_member'
        changes['activiti:assignee'] = '${' + member + '}'
        loopProperties = {
          isSequential: false,
          'activiti:collection': collection,
          'activiti:elementVariable': member,
          completionCondition: service('moddle').create('bpmn:FormalExpression', {
            body: approvalCondition(fields.id.trim(), fields.mode),
          }),
        }
        loop = selected.value.loopCharacteristics
        changes.loopCharacteristics =
          loop || service('moddle').create('bpmn:MultiInstanceLoopCharacteristics', loopProperties)
      }
    }
    if (selected.value.$type === 'bpmn:SequenceFlow')
      changes.conditionExpression = fields.condition.trim()
        ? service('moddle').create('bpmn:FormalExpression', { body: fields.condition.trim() })
        : undefined
    service('commandStack').execute('twinkle.updateTask', {
      element,
      properties: changes,
      loop,
      loopProperties,
    })
    error.value = ''
  } catch {
    error.value = '属性无效或 ID 已存在，请修正。'
  }
}
async function currentXml() {
  assertSession()
  if (pendingFields()) throw new Error('属性尚未成功应用，请先修正并应用属性后再保存或导出。')
  const result = await instance!.saveXML({ format: true })
  const xml = result.xml || ''
  assertXmlEnvelope(xml)
  return xml
}
async function check(xml: string) {
  const parsed = await inspectXml(xml)
  if (parsed.warnings.length) {
    warnings.value = parsed.warnings
    blocked.value = true
    throw new Error('存在不支持的 XML 结构，不能保存或部署。')
  }
  issues.value = validateProcess(parsed.root)
  return parsed.root.rootElements?.find(e => e.$type === 'bpmn:Process')
}
async function validate() {
  try {
    await check(await currentXml())
    notice.value = issues.value.length ? '请处理以下校验问题。' : '前端校验通过；部署仍由后端验证。'
  } catch (cause) {
    error.value = String((cause as Error).message)
  }
}
async function save() {
  if (!context || !editable.value) return
  try {
    const xml = await currentXml()
    const parsed = await inspectXml(xml)
    if (parsed.warnings.length) throw new Error('不支持的 XML 不能保存。')
    assertSession()
    const saved = saveDraft(context, xml, source)
    dirty.value = false
    notice.value = '本机草稿已保存：' + new Date(saved.savedAt).toLocaleString()
    error.value = ''
  } catch {
    error.value = '草稿保存失败（可能存储被禁用或配额已满），请导出 XML。未报告保存成功。'
  }
}
async function runRestore() {
  if (!context || !confirmLeave()) return
  try {
    const draft = loadDraft(context)
    if (!draft) {
      notice.value = '当前账号/环境没有本地草稿。'
      return
    }
    if (
      !window.confirm(
        `恢复 ${new Date(draft.savedAt).toLocaleString()} 的本地草稿？来源：${draft.source ? draft.source.key + ' v' + draft.source.version : '本地新建'}。恢复将替换当前画布。`,
      )
    )
      return
    source = draft.source
    await load(draft.xml)
    if (!blocked.value) notice.value = '本地草稿已恢复，尚未部署。'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '无法恢复本地草稿。'
  }
}
function clearSaved() {
  if (!context || !window.confirm('仅清除此账号当前环境的本地草稿？不会删除已部署流程。')) return
  try {
    deleteDraft(context)
    notice.value = '已清除本地草稿。当前画布仍可导出。'
  } catch {
    error.value = '本地存储不可用，未能清除草稿。'
  }
}
function download(xml: string, original = false) {
  const filename = (processFields.id || 'workflow').replace(/[^\w.-]/g, '_').slice(0, 64)
  const url = URL.createObjectURL(new Blob([xml], { type: 'application/xml;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename + (original ? '-original' : '') + '.bpmn20.xml'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
async function exportXml() {
  try {
    if (blocked.value) download(originalXml, true)
    else {
      download(await currentXml())
      dirty.value = false
      notice.value = '已生成 XML 下载，请确认浏览器保存成功。本地草稿未被删除。'
    }
  } catch {
    error.value = '导出失败，请勿关闭当前页面。'
  }
}
async function importFile(event: Event) {
  const input = event.target as HTMLInputElement,
    file = input.files?.[0]
  input.value = ''
  if (!file || !confirmLeave()) return
  if (file.size > 2 * 1024 * 1024 || !/\.(bpmn|xml)$/i.test(file.name)) {
    error.value = '只接受不超过 2MiB 的 BPMN/XML 文件。'
    return
  }
  source = undefined
  await load(await file.text())
  if (!blocked.value) dirty.value = true
}
async function deploy() {
  if (!editable.value) return
  error.value = ''
  notice.value = ''
  try {
    const xml = await currentXml(),
      root = await check(xml)
    if (issues.value.length || !root) return
    if (
      !window.confirm(
        `部署流程 ${root.id}（${root.name || '未命名'}）？${source ? `来源 ${source.key} v${source.version}。` : ''}同 Key 将产生新版本，旧实例保留旧定义。仅部署可信表达式。`,
      )
    )
      return
    assertSession()
    busy.value = true
    const body = new FormData()
    body.append('file', new File([xml], root.id + '.bpmn20.xml', { type: 'application/xml' }))
    await request('/processDefinition/uploadStreamAndDeployment', {
      method: 'POST',
      body,
      signal: controller.signal,
    })
    if (context) {
      try {
        deleteDraft(context)
      } catch {
        /* Deployment succeeded; do not misreport it as a failure. */
      }
    }
    dirty.value = false
    emit('deployed')
  } catch (cause) {
    if (alive) error.value = cause instanceof Error ? cause.message : '部署失败，修改已保留。'
  } finally {
    if (alive) busy.value = false
  }
}
onMounted(async () => {
  await nextTick()
  createInstance(!!props.readOnly)
  unregister = registerLogoutGuard(
    () =>
      workspaceLeave() ||
      window.confirm('退出会清除当前账号/环境的本地流程草稿和编辑内容。请先导出 XML；确认退出？'),
  )
  window.addEventListener('beforeunload', beforeUnload)
  window.addEventListener('twinkle:unauthorized', lostSession)
  if (props.definition) {
    busy.value = true
    try {
      const xml = await requestXml('/processDefinition/getDefinitionXML', {
        query: {
          deploymentId: props.definition.deploymentId,
          resourceName: props.definition.resourceName,
        },
        signal: controller.signal,
      })
      if (alive) await load(xml)
    } catch (cause) {
      if (alive) {
        error.value = cause instanceof Error ? cause.message : '读取失败。'
        blocked.value = true
      }
    } finally {
      if (alive) busy.value = false
    }
  } else {
    await fresh()
    if (props.restore && alive) {
      dirty.value = false
      await runRestore()
    }
  }
})
onActivated(async () => {
  await nextTick()
  if (instance && alive) service('canvas').resized()
})
onBeforeUnmount(() => {
  alive = false
  controller.abort()
  unregister?.()
  window.removeEventListener('beforeunload', beforeUnload)
  window.removeEventListener('twinkle:unauthorized', lostSession)
  instance?.destroy()
})
</script>
<template>
  <section class="designer-shell panel mt-6 overflow-hidden" aria-label="BPMN 设计器">
    <div
      class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 p-5"
    >
      <div>
        <p class="eyebrow">TWINKLE / BPMN STUDIO</p>
        <h2 class="mt-2 text-xl font-semibold">
          {{ readOnly ? '查看已部署版本' : '可视化流程设计' }}
          <span v-if="dirty" class="text-sm text-amber-600">· 未保存</span>
        </h2>
        <p class="mt-2 text-xs text-slate-500">
          {{
            definition ? `${definition.key} · v${definition.version}` : '编辑草稿不改变已部署定义'
          }}
        </p>
      </div>
      <button class="button-secondary" @click="close">关闭设计器</button>
    </div>
    <div class="flex flex-wrap gap-2 border-b border-slate-100 p-4">
      <template v-if="!readOnly"
        ><button class="button-secondary" :disabled="!editable" @click="fresh()">新建流程</button
        ><label class="button-secondary" :class="!editable ? 'pointer-events-none opacity-50' : ''"
          >导入 XML<input
            aria-label="导入 BPMN XML"
            type="file"
            accept=".bpmn,.xml"
            class="sr-only"
            :disabled="!editable"
            @change="importFile" /></label
        ><button
          class="button-secondary"
          :disabled="!editable"
          @click="service('commandStack').undo()"
        >
          撤销</button
        ><button
          class="button-secondary"
          :disabled="!editable"
          @click="service('commandStack').redo()"
        >
          重做
        </button></template
      >
      <button
        class="button-secondary"
        :disabled="busy"
        @click="service('canvas').zoom('fit-viewport')"
      >
        适配画布</button
      ><button class="button-secondary" :disabled="busy" @click="service('zoomScroll').stepZoom(1)">
        放大</button
      ><button
        class="button-secondary"
        :disabled="busy"
        @click="service('zoomScroll').stepZoom(-1)"
      >
        缩小
      </button>
      <button class="button-secondary" :disabled="busy || !originalXml" @click="exportXml">
        {{ blocked ? '下载原始 XML' : '导出 XML' }}
      </button>
      <template v-if="!readOnly"
        ><button class="button-secondary" :disabled="!editable || !context" @click="save">
          保存本机草稿</button
        ><button class="button-secondary" :disabled="busy || !context" @click="runRestore">
          恢复草稿</button
        ><button class="button-secondary" :disabled="busy || !context" @click="clearSaved">
          清除草稿</button
        ><button class="button-secondary" :disabled="!editable" @click="validate">校验流程</button
        ><button class="button" :disabled="!editable" @click="deploy">部署新版本</button></template
      >
    </div>
    <div class="space-y-2 px-5 py-3 text-xs leading-6 text-slate-500">
      <p v-if="!readOnly">
        本机草稿仅手动保存，为明文且不跨设备；不要包含密钥/敏感资料。退出或会话过期会清理，请导出需要保留的
        XML。拖拽左侧节点到画布，选中节点配置属性。画布保留浅色纸面与原始图元配色，不随主题重建。
      </p>
      <p v-if="!context && !readOnly" class="text-amber-700">
        未配置 VITE_DRAFT_SCOPE，已禁用持久化；仍可编辑/导出。切换后端环境必须更换此非秘密标识。
      </p>
      <p v-if="processFields.id">新流程 Key 只创建定义；部署后可在流程定义列表中查看和管理。</p>
      <p v-if="busy" role="status">正在处理…</p>
      <p v-if="error" role="alert" class="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
        {{ error }}
      </p>
      <p v-if="notice" role="status" class="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-700">
        {{ notice }}
      </p>
      <ul v-if="warnings.length" class="rounded-lg bg-amber-50 p-3 text-amber-800">
        <li v-for="(warning, i) in warnings" :key="i">不支持的结构：{{ warning.slice(0, 280) }}</li>
      </ul>
      <ul
        v-if="issues.length"
        aria-label="流程校验问题"
        class="rounded-lg bg-rose-50 p-3 text-rose-700"
      >
        <li v-for="(issue, i) in issues" :key="i">
          <button class="text-left underline" @click="focusIssue(issue)">
            {{ issue.id ? issue.id + '：' : '' }}{{ issue.message }}
          </button>
        </li>
      </ul>
    </div>
    <div class="grid border-t border-slate-100 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div ref="canvas" class="bpmn-canvas min-w-0" aria-label="流程画布" />
      <aside
        class="space-y-6 border-t border-slate-200 bg-slate-50 p-5 lg:border-l lg:border-t-0"
        aria-label="流程属性"
      >
        <form class="space-y-3" @submit.prevent="applyProcess">
          <h3 class="font-semibold">流程属性</h3>
          <label class="block text-xs"
            >流程 Key<input
              v-model="processFields.id"
              class="field mt-1"
              @change="applyProcess"
              :disabled="!editable" /></label
          ><label class="block text-xs"
            >流程名称<input
              v-model="processFields.name"
              class="field mt-1"
              @change="applyProcess"
              :disabled="!editable" /></label
          ><button v-if="!readOnly" class="button-secondary w-full" :disabled="!editable">
            应用流程属性
          </button>
        </form>
        <form v-if="selected" class="space-y-3" @submit.prevent="applySelection">
          <h3 class="font-semibold">节点 / 连线属性</h3>
          <p class="text-xs text-slate-400">{{ selected.$type }}</p>
          <label class="block text-xs"
            >元素 ID<input
              v-model="fields.id"
              class="field mt-1"
              @change="applySelection"
              :disabled="!editable" /></label
          ><label class="block text-xs"
            >显示名称<input
              v-model="fields.name"
              class="field mt-1"
              @change="applySelection"
              :disabled="!editable" /></label
          ><template v-if="selected.$type === 'bpmn:UserTask'"
            ><label class="block text-xs"
              >审批方式<select
                aria-label="审批方式"
                v-model="fields.mode"
                class="field mt-1"
                :disabled="!editable"
                @change="applySelection"
              >
                <option value="single">单人审批</option>
                <option value="all">会审：全员通过</option>
                <option value="any">或审：任一通过</option>
                <option value="business">业务表单指定方式</option>
              </select></label
            ><template v-if="fields.mode !== 'single'"
              ><label class="block text-xs"
                >人员集合变量<input
                  v-model="fields.collection"
                  class="field mt-1"
                  :disabled="!editable"
                  @change="applySelection" /></label
              ><label class="block text-xs"
                >单人元素变量<input
                  v-model="fields.member"
                  class="field mt-1"
                  :disabled="!editable"
                  @change="applySelection"
              /></label>
              <p class="text-xs text-slate-400">
                名单和业务方式须由后端校验提供，不能由审批请求伪造。任一驳回退回整轮。
              </p></template
            ><label class="block text-xs"
              >办理人 / 变量<input
                v-model="fields.assignee"
                class="field mt-1"
                @change="applySelection"
                :disabled="!editable"
                placeholder="${reviewer}" /></label
            ><label class="block text-xs"
              >节点序号（兼容 formKey）<input
                v-model="fields.sn"
                class="field mt-1"
                @change="applySelection"
                :disabled="!editable"
            /></label>
            <p class="text-xs text-slate-400">不是表单 ID。多位数字请统一补零，如 01、02、10。</p>
            <label class="block text-xs"
              >跳过表达式<input
                v-model="fields.skip"
                class="field mt-1"
                @change="applySelection"
                :disabled="!editable"
                placeholder="${skipReview == true}" /></label></template
          ><label v-if="selected.$type === 'bpmn:SequenceFlow'" class="block text-xs"
            >连线条件<textarea
              v-model="fields.condition"
              class="field mt-1"
              @change="applySelection"
              :disabled="!editable"
            /></label
          ><button v-if="!readOnly" class="button-secondary w-full" :disabled="!editable">
            应用元素属性
          </button>
        </form>
        <p v-else class="text-xs leading-6 text-slate-400">
          选择节点或连线查看属性。当前支持单人及有界并行会审/或审，不包含复杂并行网关或任意跳转。
        </p>
      </aside>
    </div>
  </section>
</template>
<style scoped>
.bpmn-canvas {
  height: 590px;
  color: #172033;
  color-scheme: light;
  background: white radial-gradient(#dbe1ef 1px, transparent 1px);
  background-size: 18px 18px;
}
.bpmn-canvas :deep(.djs-palette) {
  border-radius: 12px;
  border-color: #e2e8f0;
  background: white;
}
.bpmn-canvas :deep(.bjs-powered-by) {
  z-index: 5;
} /* Required upstream attribution: do not remove, cover, or change. */
@media (max-width: 700px) {
  .bpmn-canvas {
    height: 420px;
  }
}
</style>
