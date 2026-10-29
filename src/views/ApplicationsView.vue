<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, onBeforeRouteUpdate } from 'vue-router'
import { workspace } from '../features/workspace/runtime'
import WorkbenchReturn from '../components/WorkbenchReturn.vue'
import {todoHandoff,consumeTodo} from '../features/workbench/model'
import { Plus, RefreshCw, X, Send, Check, CornerUpLeft, Pencil, Trash2 } from '@lucide/vue'
import { request, ApiError } from '../api/client'
import { useSession } from '../stores/session'
import { approvalModeLabels as modeLabels, batchApproval, type ApprovalParticipant as Participant } from '../api/approval'
import ApprovalParticipants from '../features/workflow/ApprovalParticipants.vue'
import PaginationBar from '../components/PaginationBar.vue'
import PageHeader from '../components/PageHeader.vue'
import DrawerPanel from '../components/DrawerPanel.vue'
import PersonPicker from '../components/PersonPicker.vue'
import { useWorkspaceState, useWorkspacePage, useWorkspaceRouter } from '../features/workspace/context'
import type { PageChange } from '../components/pagination'
interface Application { id: string | number; title: string; content: string; status: string; applicantId: string | number; reviewer: string; approver: string; skipReview: boolean; reviewMode?: string; approvalMode?: string; reviewers?: string[]; approvers?: string[] }
import WorkflowProgress from '../features/workflow/WorkflowProgress.vue'
import { plannedProgress } from '../features/workflow/progress'
import { TASK_APPLY_NODE } from '../api/workflowConstants'
import type { WorkflowStep as Progress } from '../api/workflowProgress'
interface RecordItem { approvedName?: string; approvedBy?: string; approvedTime?: string; taskDefName?: string; remark?: string; state?: number }
const session = useSession(), route=useRoute(), scopedRouter=useWorkspaceRouter(), workspacePage=useWorkspacePage()
const details=ref<InstanceType<typeof DrawerPanel>>()
let linkController:AbortController|undefined,locatedKey='',clearingLocator=false
const rows = ref<Application[]>([]), page = ref(1), pageSize = ref(10), total = ref(0)
const status = ref('')
const counts = ref<Record<string, number>>({})
let listController: AbortController | undefined
const busy = ref(false)
const error = ref('')
const notice = ref('')
const checkedIds = ref<(string|number)[]>([])
const batchRemark = ref('')
const batchBusy = ref(false)
const modal = ref<InstanceType<typeof DrawerPanel>>()
const editingId = ref<string | number>()
const editingStatus = ref('')
const formError = ref('')
const saving = ref(false)
const form = ref({ title: '', content: '', skipReview: false, reviewMode: 'single', approvalMode: 'single', reviewers: [] as string[], approvers: [] as string[] })
const participants = ref<Participant[]>([]), currentTaskId = ref<string>()
const selected = ref<Application>()
const progress = ref<Progress[]>([]), progressBusy = ref(false)
let progressController: AbortController | undefined
const displayProgress=computed(()=>{
  if(selected.value?.status!=='draft')return progress.value
  const multi=[selected.value.reviewMode,selected.value.approvalMode].some(mode=>mode && mode!=='single')
  return plannedProgress([{key:TASK_APPLY_NODE,name:'填写申请'},{key:'task_review',name:multi?'多人初审':'初审'},{key:'task_approval',name:multi?'多人审批':'审批'}])
})
const records = ref<RecordItem[]>([])
const targets = ref<string[]>([])
const canAct = ref(false)
const target = ref('')
const remark = ref('')
const statusLabels: Record<string, string> = { draft: '草稿', in_review: '审批中', returned: '已退回', approved: '已通过', invalid: '已作废' }
status.value = typeof route.query.status === 'string' && Object.hasOwn(statusLabels, route.query.status) ? route.query.status : ''
const formBaseline=ref('')
useWorkspaceState(()=>({busy:busy.value||saving.value||progressBusy.value||batchBusy.value,dirty:(!!modal.value?.isOpen&&JSON.stringify(form.value)!==formBaseline.value)||(canAct.value&&!!remark.value.trim())}))
watch(() => form.value.reviewMode, (mode) => { if (mode === 'single' && form.value.reviewers.length > 1) form.value.reviewers = form.value.reviewers.slice(0, 1) })
watch(() => form.value.approvalMode, (mode) => { if (mode === 'single' && form.value.approvers.length > 1) form.value.approvers = form.value.approvers.slice(0, 1) })
const own = (row: Application) => String(row.applicantId) === String(session.user?.userId)
async function load() {
  listController?.abort(); const current = new AbortController(); listController = current
  busy.value = true; error.value = ''
  try {
    const base = { ...(route.query.todo?{todo:String(route.query.todo),personParam:[String(session.user?.userId)]}:{}) }
    const [result, tabs] = await Promise.all([
      request<Application>('/demo/applications', { query: { pageNum: page.value, pageSize: pageSize.value, ...base, ...(status.value ? { status: status.value } : {}) }, signal: current.signal }),
      request<{ status: string; count: number }[]>('/demo/applications/tabs', { query: { ...base }, signal: current.signal }).then(r => r.data || []).catch(() => [] as { status: string; count: number }[])
    ])
    if (current.signal.aborted) return
    rows.value = result.rows || []; total.value = result.total ?? rows.value.length
    counts.value = Object.fromEntries((tabs || []).map(tab => [tab.status, tab.count]))
  } catch (cause) { if (!current.signal.aborted) { rows.value = []; counts.value = {}; total.value = 0; error.value = cause instanceof Error ? cause.message : '加载失败' } }
  finally { if (listController === current) busy.value = false }
}
function filterStatus(next = '') { status.value = next; page.value = 1; void load() }
function paginate(value: PageChange) { page.value = value.page; pageSize.value = value.pageSize; void load() }
function create(row?: Application) {
  editingId.value = row?.id; editingStatus.value = row?.status || ''
  form.value = row ? { title: row.title, content: row.content || '', skipReview: row.skipReview, reviewMode: row.reviewMode || 'single', approvalMode: row.approvalMode || 'single', reviewers: [...(row.reviewers?.length ? row.reviewers : row.reviewer ? [row.reviewer] : [])], approvers: [...(row.approvers?.length ? row.approvers : row.approver ? [row.approver] : [])] } : { title: '', content: '', skipReview: false, reviewMode: 'single', approvalMode: 'single', reviewers: session.user?.userName ? [session.user.userName] : [], approvers: session.user?.userName ? [session.user.userName] : [] }
  formError.value = ''; formBaseline.value=JSON.stringify(form.value); void modal.value?.showModal()
}
async function save() {
  saving.value = true; formError.value = ''
  try {
    const pick = (names: string[], single: boolean) => {
      const list = [...new Set(names.map(value => value.trim()).filter(Boolean))]
      return single ? list.slice(0, 1) : list.slice(0, 30)
    }
    const { reviewers, approvers, ...body } = form.value
    await request(editingId.value ? `/demo/applications/${editingId.value}` : '/demo/applications', { method: editingId.value ? 'PUT' : 'POST', body: { ...body, reviewers: pick(reviewers, form.value.reviewMode === 'single'), approvers: pick(approvers, form.value.approvalMode === 'single') } })
    await modal.value?.close(); window.dispatchEvent(new Event('twinkle:workbench-changed')); notice.value = '申请已保存。'; if (!editingId.value) page.value = 1; await load()
  } catch (cause) { formError.value = cause instanceof Error ? cause.message : '保存失败' }
  finally { saving.value = false }
}
async function action(path: string, method = 'POST', body?: unknown) {
  error.value = ''; busy.value = true
  const selectedId=selected.value?.id
  try { await request(path, { method, body }); window.dispatchEvent(new Event('twinkle:workbench-changed')); notice.value = '操作已完成。'; await load(); if (selectedId!=null&&String(selected.value?.id)===String(selectedId)) { const current=(await request<Application>(`/demo/applications/${encodeURIComponent(String(selectedId))}`)).data; if(current&&String(selected.value?.id)===String(selectedId))await show(current) } }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '操作失败' }
  finally { busy.value = false }
}
async function submit(row: Application) {
  if (!window.confirm('确认提交申请？提交后审批方式、人员名单和跳过规则将锁定；多人节点任一驳回会退回整轮。')) return
  await action(`/demo/applications/${row.id}/submit`)
}
async function remove(row: Application) {
  if (window.confirm('确认删除此草稿？')) await action(`/demo/applications/${row.id}`, 'DELETE')
}
function canCloseProgress(){return !busy.value&&(!remark.value.trim()||window.confirm('审批备注尚未提交，确认关闭并放弃？'))}
function clearLocator(id:string|number|undefined){if(id!=null&&String(route.query.item)===String(id)){locatedKey='';clearingLocator=true;const query={...route.query};delete query.item;delete query.action;void scopedRouter.replace({path:'/applications',query}).finally(()=>{clearingLocator=false})}}
function canCloseEditor(){return !saving.value&&(JSON.stringify(form.value)===formBaseline.value||window.confirm('申请表单有未保存内容，确认关闭并放弃？'))}
function closeEditor(){if(route.query.action==='edit')clearLocator(editingId.value)}
function closeProgress(){const closingId=selected.value?.id;progressController?.abort();selected.value=undefined;progressBusy.value=false;remark.value='';if(route.query.action!=='edit')clearLocator(closingId)}
async function show(row: Application) {
  progressController?.abort();const current=new AbortController();progressController=current;progressBusy.value=false;error.value=''
  selected.value = row; progress.value = []; records.value = []; targets.value = []; participants.value = []; currentTaskId.value = undefined; canAct.value = false; target.value = ''; remark.value = ''
  if (row.status === 'draft') return
  progressBusy.value=true
  try {
    const query = { bizModel: 'biz_application', bizId: row.id }
    const [steps, history] = await Promise.all([request<Progress>('/activiti/workflow/approval/progress', { query, signal:current.signal }), request<{ records: RecordItem[] }>('/activiti/workflow/approval/record', { query, signal:current.signal })])
    if(current.signal.aborted)return
    progress.value = steps.rows || []
    try { participants.value = (await request<Participant>('/activiti/workflow/approval/tasks', { query, signal:current.signal })).rows || []; currentTaskId.value = participants.value.find(task => task.status === 'pending' && task.assignee === session.user?.userName)?.taskId }
    catch (cause) { if (!(cause instanceof ApiError && cause.code === 404)) throw cause }
    if(current.signal.aborted)return
    records.value = (history.rows || []).flatMap(group => group.records || [])
    try { targets.value = (await request<string[]>('/activiti/workflow/approval/rollback-targets', { query, signal:current.signal })).data || []; canAct.value = true }
    catch (cause) { if (!(cause instanceof ApiError && cause.code === 403)) throw cause }
  } catch (cause) { if(!current.signal.aborted)error.value = cause instanceof Error ? cause.message : '流程查询失败' }
  finally { if(progressController===current)progressBusy.value=false }
}
function targetName(key: string) { return progress.value.find(step => step.taskDefKey === key)?.taskDefName || key }
async function approve(state: number) {
  if (!selected.value || !window.confirm(state === 1 ? '确认通过当前任务？' : '确认按所选目标驳回？')) return
  await action('/activiti/workflow/approval', 'POST', { bizModel: 'biz_application', bizId: selected.value.id, taskId: currentTaskId.value, state, remark: remark.value, ...(state === 0 && target.value ? { toTaskDefinitionKey: target.value } : {}) })
}

function toggleCheck(id: string | number, on: boolean) {
  const key = String(id)
  if (on) { if (!checkedIds.value.some(v => String(v) === key)) checkedIds.value = [...checkedIds.value, id] }
  else checkedIds.value = checkedIds.value.filter(v => String(v) !== key)
}
function onToggleCheck(id: string | number, event: Event) {
  toggleCheck(id, (event.target as HTMLInputElement).checked)
}
function toggleCheckAll(on: boolean) {
  if (!on) { checkedIds.value = []; return }
  checkedIds.value = rows.value.filter(row => row.status === 'in_review').map(row => row.id)
}
function onToggleCheckAll(event: Event) {
  toggleCheckAll((event.target as HTMLInputElement).checked)
}
const checkedInReview = computed(() => rows.value.filter(row => checkedIds.value.some(id => String(id) === String(row.id)) && row.status === 'in_review'))
async function batchAct(state: number) {
  const targets = checkedInReview.value
  if (!targets.length) { error.value = '请先勾选审批中的申请。'; return }
  if (!window.confirm(state === 1 ? `确认批量通过选中的 ${targets.length} 条？部分失败其余仍会继续。` : `确认批量驳回选中的 ${targets.length} 条？部分失败其余仍会继续。`)) return
  batchBusy.value = true; error.value = ''; notice.value = ''
  try {
    const items = []
    for (const row of targets) {
      let taskId: string | undefined
      try {
        const tasks = (await request<Participant>('/activiti/workflow/approval/tasks', { query: { bizModel: 'biz_application', bizId: row.id } })).rows || []
        taskId = tasks.find(task => task.status === 'pending' && task.assignee === session.user?.userName)?.taskId
      } catch (cause) {
        if (!(cause instanceof ApiError && cause.code === 404)) { /* keep going; server may still accept single-assignee */ }
      }
      items.push({ bizModel: 'biz_application', bizId: row.id, taskId, state, remark: batchRemark.value })
    }
    const result = (await batchApproval(items)).data
    const ok = result?.successCount ?? 0
    const fail = result?.failCount ?? 0
    const failed = (result?.details || []).filter(item => !item.success).map(item => `#${item.bizId}:${item.message || '失败'}`).slice(0, 5)
    notice.value = `批量审批完成：成功 ${ok}，失败 ${fail}` + (failed.length ? `。失败示例：${failed.join('；')}` : '')
    if (fail && !ok) error.value = notice.value
    checkedIds.value = []
    batchRemark.value = ''
    window.dispatchEvent(new Event('twinkle:workbench-changed'))
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '批量审批失败'
  } finally {
    batchBusy.value = false
  }
}
async function invalidate() {
  if (selected.value && window.confirm('确认作废此流程？')) await action('/activiti/workflow/approval/invalid', 'POST', { bizModel: 'biz_application', bizId: selected.value.id, state: 0, remark: remark.value })
}
async function locate(){
 if(!(workspacePage?.active.value??true))return
 const id=route.query.item;if(id==null){locatedKey='';return}
 if(typeof id!=='string'||!/^[1-9]\d{0,18}$/.test(id)){linkController?.abort();locatedKey='';error.value='申请定位ID无效，请返回工作台重新打开。';await details.value?.close();return}
 const key=id+':'+String(route.query.action||'');if(locatedKey===key&&((String(selected.value?.id)===id&&!!remark.value.trim())||(modal.value?.isOpen&&String(editingId.value)===id)))return
 linkController?.abort();const current=new AbortController();linkController=current;error.value=''
 try{const row=(await request<Application>(`/demo/applications/${encodeURIComponent(id)}`,{signal:current.signal})).data;if(current.signal.aborted||!row)return
  await modal.value?.close();if(current.signal.aborted)return
  locatedKey=key
  if(route.query.action==='edit'&&own(row)&&['draft','returned'].includes(row.status)){await details.value?.close();if(!current.signal.aborted)create(row)}else await show(row)
 }catch(cause){if(!current.signal.aborted){error.value=cause instanceof Error?cause.message:'无法定位申请';await details.value?.close()}}
}
watch(()=>[route.query.item,route.query.action,workspacePage?.active.value??true],()=>{if(workspacePage?.active.value??true)void locate();else linkController?.abort()},{immediate:true})
onBeforeRouteUpdate(to=>{if(workspace.approved.has('/applications')&&!workspace.state('/applications').busy)return true;if(clearingLocator&&to.path==='/applications'&&to.query.item==null)return true;if(to.query.item!==route.query.item&&(workspace.state('/applications').dirty||workspace.state('/applications').busy))return workspace.authorize(['/applications'],'切换单据');return true})
watch(()=>[todoHandoff.value?.nonce,workspacePage?.active.value],async()=>{if((workspacePage?.active.value??true)&&route.path==='/applications'){const handoff=consumeTodo('application',String(session.user?.userId),workspace.epoch.value);if(handoff){page.value=1;await modal.value?.close();await details.value?.close();await load()}}},{immediate:true})
watch(()=>route.query.todo,async()=>{page.value=1;await modal.value?.close();await details.value?.close();await load()})
onMounted(load)
onBeforeUnmount(() => {listController?.abort();progressController?.abort();linkController?.abort()})
</script>
<template>
  <div class="page-workspace page-scroll"><PageHeader title="通用申请"/><WorkbenchReturn/><p v-if="route.query.todo" class="text-xs text-slate-500">工作台 · {{route.query.todo==='approve'?'我的待审批':'我的待修改'}} <button class="button-link" @click="scopedRouter.replace('/applications')">退出待办筛选</button></p>
  <p v-if="error" role="alert" class="mt-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{{ error }}</p><p v-if="notice" role="status" class="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{{ notice }}</p>
  <section class="panel list-panel" :class="{ 'has-selection': selected }"><header class="list-toolbar flex flex-wrap items-center gap-3"><nav aria-label="申请状态" class="flex flex-wrap gap-2 mr-2"><button v-for="[key,label] in [['','全部'], ...Object.entries(statusLabels)]" :key="key" type="button" class="button-secondary" :aria-current="status === key ? 'page' : undefined" :disabled="busy||batchBusy" @click="filterStatus(key)">{{ label }}<span v-if="!error && !busy" class="ml-1 text-xs text-slate-400">{{ key ? (counts[key] || 0) : Object.values(counts).reduce((a,b) => a+b,0) }}</span></button></nav><button class="button" @click="create()"><Plus :size="16"/>新建申请</button><button class="icon-button" aria-label="刷新申请" :disabled="busy||batchBusy" @click="load"><RefreshCw :size="16" /></button><template v-if="checkedInReview.length"><input v-model="batchRemark" class="field max-w-xs" maxlength="500" placeholder="批量审批备注（可选）" :disabled="batchBusy"/><button class="button" :disabled="batchBusy" @click="batchAct(1)"><Check :size="16"/>批量通过 ({{ checkedInReview.length }})</button><button class="button-secondary" :disabled="batchBusy" @click="batchAct(0)"><CornerUpLeft :size="16"/>批量驳回 ({{ checkedInReview.length }})</button></template></header><p v-if="busy||batchBusy" class="flex-1 p-10 text-center text-sm text-slate-400">正在处理…</p><div v-else-if="rows.length" class="table-viewport"><table class="data-table whitespace-nowrap"><thead class="bg-slate-50 text-xs text-slate-400"><tr><th class="w-10 px-3 py-4"><input type="checkbox" aria-label="全选审批中" :checked="checkedInReview.length>0 && checkedInReview.length===rows.filter(r=>r.status==='in_review').length" :disabled="batchBusy||!rows.some(r=>r.status==='in_review')" @change="onToggleCheckAll"/></th><th class="px-5 py-4">标题</th><th class="px-5 py-4">状态</th><th class="px-5 py-4">审批人</th><th class="px-5 py-4">跳过初审</th><th class="px-5 py-4 text-right">操作</th></tr></thead><tbody class="divide-y divide-slate-100"><tr v-for="row in rows" :key="row.id"><td class="px-3 py-4"><input v-if="row.status==='in_review'" type="checkbox" :aria-label="`选择申请 ${row.id}`" :checked="checkedIds.some(id=>String(id)===String(row.id))" :disabled="batchBusy" @change="onToggleCheck(row.id, $event)"/></td><td class="max-w-64 truncate px-5 py-4"><button class="font-medium text-indigo-600 hover:underline" @click="show(row)">{{ row.title }}</button></td><td class="px-5 py-4"><span class="rounded-full bg-slate-100 px-2.5 py-1 text-xs">{{ statusLabels[row.status] || row.status }}</span></td><td class="px-5 py-4 text-slate-500">{{ modeLabels[row.reviewMode || 'single'] }}：{{ (row.reviewers || [row.reviewer]).join('、') }} → {{ modeLabels[row.approvalMode || 'single'] }}：{{ (row.approvers || [row.approver]).join('、') }}</td><td class="px-5 py-4 text-slate-400">{{ row.skipReview ? '是' : '否' }}</td><td class="px-5 py-4 text-right"><button class="button-secondary" @click="show(row)">查看流程</button><button v-if="own(row) && ['draft', 'returned'].includes(row.status)" class="icon-button icon-button-ghost button-accent ml-2" :aria-label="`编辑申请 ${row.id}`" @click="create(row)"><Pencil :size="16" /></button><button v-if="own(row) && ['draft', 'returned'].includes(row.status)" class="icon-button icon-button-ghost button-accent ml-2" :aria-label="`提交申请 ${row.id}`" @click="submit(row)"><Send :size="16" /></button><button v-if="own(row) && row.status === 'draft'" class="icon-button icon-button-ghost button-danger ml-2" :aria-label="`删除申请 ${row.id}`" @click="remove(row)"><Trash2 :size="16" /></button></td></tr></tbody></table></div><p v-else class="flex-1 p-12 text-center text-sm text-slate-400">还没有申请，创建一份草稿开始体验。</p><PaginationBar :page="page" :page-size="pageSize" :total="total" :busy="busy" :invalid="!!error" @change="paginate"/></section>
  <DrawerPanel v-if="selected" ref="details" title="申请详情" auto-open :busy="busy" :before-close="canCloseProgress" @close="closeProgress"><WorkbenchReturn/><section class="drawer-body"><header class="flex items-center justify-between gap-4"><div><p class="eyebrow">APPLICATION #{{ selected.id }}</p><h2 class="mt-2 text-xl font-semibold" tabindex="-1" data-panel-focus>{{ selected.title }}</h2></div><button class="icon-button icon-button-ghost" aria-label="关闭流程详情" @click="details?.requestClose()"><X :size="20" /></button></header><p class="mt-4 text-sm leading-7 whitespace-pre-wrap text-slate-500">{{ selected.content || '暂无说明' }}</p><p v-if="selected.status === 'draft'" class="mt-5 text-sm text-slate-400">草稿尚未发起流程。</p>
    <p v-if="progressBusy" class="mt-5 text-sm text-slate-400" role="status">正在加载审批进度…</p><WorkflowProgress v-else class="mt-5" :steps="displayProgress" :planned="selected.status==='draft'"/>
    <div v-if="canAct && selected.status === 'in_review'" class="mt-6 space-y-4 rounded-xl bg-slate-50 p-5"><h3 class="text-sm font-semibold">办理当前任务</h3><label class="block text-sm">审批备注<textarea v-model="remark" class="field mt-2" rows="2" maxlength="1000" /></label><label class="block text-sm">驳回目标<select v-model="target" class="field mt-2"><option value="">上一办理节点（默认）</option><option v-for="key in targets" :key="key" :value="key">{{ targetName(key) }}</option></select></label><div class="flex flex-wrap gap-3"><button class="button" :disabled="busy" @click="approve(1)"><Check :size="16" />通过</button><button class="button-secondary" :disabled="busy || !targets.length" @click="approve(0)"><CornerUpLeft :size="16" />驳回</button></div></div>
    <button v-if="own(selected) && !['draft', 'invalid'].includes(selected.status)" class="mt-5 text-sm text-rose-600 underline" :disabled="busy" @click="invalidate">作废此申请</button>
    <ApprovalParticipants :tasks="participants" />
    <div v-if="records.length" class="mt-7 border-t border-slate-100 pt-5"><h3 class="text-sm font-semibold">审批历史</h3><article v-for="(record, index) in records" :key="index" class="mt-4 border-l-2 border-indigo-100 pl-4 text-sm"><p>{{ record.taskDefName }} · {{ record.approvedName || record.approvedBy }} <span class="text-slate-400">{{ record.approvedTime }}</span></p><p class="mt-1 text-slate-500">{{ record.state === 0 ? '驳回' : '办理' }} {{ record.remark || '' }}</p></article></div>
  </section></DrawerPanel>
  <DrawerPanel ref="modal" :title="editingId ? '编辑申请' : '新建申请'" :busy="saving" :before-close="canCloseEditor" @close="closeEditor"><WorkbenchReturn/><header class="dialog-header"><h2 class="font-semibold" tabindex="-1" data-panel-focus>{{ editingId ? '编辑申请' : '新建申请' }}</h2><button class="icon-button" aria-label="关闭申请表单" :disabled="saving" @click="modal?.requestClose()"><X :size="20" /></button></header><form class="drawer-form" @submit.prevent="save"><div class="drawer-body"><label class="block text-sm">申请标题<input v-model="form.title" class="field mt-2" required maxlength="200" /></label><label class="block text-sm">申请说明<textarea v-model="form.content" class="field mt-2" rows="4" maxlength="10000" /></label><div class="form-grid"><div class="space-y-3"><label class="block text-sm">初审方式<select aria-label="初审方式" v-model="form.reviewMode" class="field mt-2" :disabled="editingStatus === 'returned'"><option value="single">单人审批</option><option value="all">会审（全员通过）</option><option value="any">或审（任一通过）</option></select></label><div class="block text-sm"><span class="block">初审人员</span><PersonPicker class="mt-2" label="初审人员" :model-value="form.reviewers" :multiple="form.reviewMode !== 'single'" :max="form.reviewMode === 'single' ? 1 : 30" :disabled="editingStatus === 'returned'" @update:model-value="form.reviewers = $event" /></div></div><div class="space-y-3"><label class="block text-sm">最终审批方式<select aria-label="最终审批方式" v-model="form.approvalMode" class="field mt-2" :disabled="editingStatus === 'returned'"><option value="single">单人审批</option><option value="all">会审（全员通过）</option><option value="any">或审（任一通过）</option></select></label><div class="block text-sm"><span class="block">最终审批人员</span><PersonPicker class="mt-2" label="最终审批人员" :model-value="form.approvers" :multiple="form.approvalMode !== 'single'" :max="form.approvalMode === 'single' ? 1 : 30" :disabled="editingStatus === 'returned'" @update:model-value="form.approvers = $event" /></div></div></div><label class="flex items-center gap-3 text-sm"><input v-model="form.skipReview" type="checkbox" class="h-4 w-4 accent-indigo-600" :disabled="editingStatus === 'returned'" />通过表达式跳过初审节点</label><p class="text-xs leading-6 text-slate-400">通过选人搜索启用账号；提交时服务端仍校验有效账号、去重与容量（≤30）。会审全员通过、或审任一通过；任一驳回退回整轮。名单/方式/跳过规则提交后锁定，不支持加减签。纯 workflow_role 节点不在此录入。</p><p v-if="formError" role="alert" class="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{{ formError }}</p></div><footer class="dialog-footer drawer-footer"><button type="button" class="button-secondary" :disabled="saving" @click="modal?.requestClose()">取消</button><button type="submit" class="button" :disabled="saving">{{ saving ? '保存中…' : '保存草稿' }}</button></footer></form></DrawerPanel>
  </div>
</template>
