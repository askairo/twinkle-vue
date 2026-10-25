<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Plus, RefreshCw, X, Send, Check, CornerUpLeft, Pencil, Trash2 } from '@lucide/vue'
import { request, ApiError } from '../api/client'
import { useSession } from '../stores/session'
import { approvalModeLabels as modeLabels, type ApprovalParticipant as Participant } from '../api/approval'
import ApprovalParticipants from '../features/workflow/ApprovalParticipants.vue'
import PaginationBar from '../components/PaginationBar.vue'
import PageHeader from '../components/PageHeader.vue'
import DrawerPanel from '../components/DrawerPanel.vue'
import { useWorkspaceState } from '../features/workspace/context'
import type { PageChange } from '../components/pagination'
interface Application { id: number; title: string; content: string; status: string; applicantId: number; reviewer: string; approver: string; skipReview: boolean; reviewMode?: string; approvalMode?: string; reviewers?: string[]; approvers?: string[] }
import WorkflowProgress from '../features/workflow/WorkflowProgress.vue'
import { plannedProgress } from '../features/workflow/progress'
import { TASK_APPLY_NODE } from '../api/workflowConstants'
import type { WorkflowStep as Progress } from '../api/workflowProgress'
interface RecordItem { approvedName?: string; approvedBy?: string; approvedTime?: string; taskDefName?: string; remark?: string; state?: number }
const session = useSession()
const rows = ref<Application[]>([]), page = ref(1), pageSize = ref(10), total = ref(0)
let listController: AbortController | undefined
const busy = ref(false)
const error = ref('')
const notice = ref('')
const modal = ref<InstanceType<typeof DrawerPanel>>()
const editingId = ref<number>()
const editingStatus = ref('')
const formError = ref('')
const saving = ref(false)
const form = ref({ title: '', content: '', reviewer: '', approver: '', skipReview: false, reviewMode: 'single', approvalMode: 'single', reviewersText: '', approversText: '' })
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
const formBaseline=ref('')
useWorkspaceState(()=>({busy:busy.value||saving.value||progressBusy.value,dirty:(!!modal.value?.isOpen&&JSON.stringify(form.value)!==formBaseline.value)||(canAct.value&&!!remark.value.trim())}))
const own = (row: Application) => row.applicantId === session.user?.userId
async function load() {
  listController?.abort(); const current = new AbortController(); listController = current
  busy.value = true; error.value = ''
  try {
    const result = await request<Application>('/demo/applications', { query: { pageNum: page.value, pageSize: pageSize.value }, signal: current.signal })
    if (current.signal.aborted) return
    rows.value = result.rows || []; total.value = result.total ?? rows.value.length
  } catch (cause) { if (!current.signal.aborted) { rows.value = []; total.value = 0; error.value = cause instanceof Error ? cause.message : '加载失败' } }
  finally { if (listController === current) busy.value = false }
}
function paginate(value: PageChange) { page.value = value.page; pageSize.value = value.pageSize; void load() }
function create(row?: Application) {
  editingId.value = row?.id; editingStatus.value = row?.status || ''
  form.value = row ? { title: row.title, content: row.content || '', reviewer: row.reviewer, approver: row.approver, skipReview: row.skipReview, reviewMode: row.reviewMode || 'single', approvalMode: row.approvalMode || 'single', reviewersText: (row.reviewers || [row.reviewer]).join(', '), approversText: (row.approvers || [row.approver]).join(', ') } : { title: '', content: '', reviewer: session.user?.userName || '', approver: session.user?.userName || '', skipReview: false, reviewMode: 'single', approvalMode: 'single', reviewersText: '', approversText: '' }
  formError.value = ''; formBaseline.value=JSON.stringify(form.value); void modal.value?.showModal()
}
async function save() {
  saving.value = true; formError.value = ''
  try {
    const accounts = (text: string) => [...new Set(text.split(/[,，\s]+/).map(value => value.trim()).filter(Boolean))]
    const { reviewersText, approversText, ...body } = form.value
    await request(editingId.value ? `/demo/applications/${editingId.value}` : '/demo/applications', { method: editingId.value ? 'PUT' : 'POST', body: { ...body, reviewers: form.value.reviewMode === 'single' ? [form.value.reviewer] : accounts(reviewersText), approvers: form.value.approvalMode === 'single' ? [form.value.approver] : accounts(approversText) } })
    await modal.value?.close(); notice.value = '申请已保存。'; if (!editingId.value) page.value = 1; await load()
  } catch (cause) { formError.value = cause instanceof Error ? cause.message : '保存失败' }
  finally { saving.value = false }
}
async function action(path: string, method = 'POST', body?: unknown) {
  error.value = ''; busy.value = true
  try { await request(path, { method, body }); notice.value = '操作已完成。'; await load(); if (selected.value) { const current = rows.value.find(row => row.id === selected.value?.id); if (current) await show(current) } }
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
function closeProgress(){progressController?.abort();selected.value=undefined;progressBusy.value=false}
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
async function invalidate() {
  if (selected.value && window.confirm('确认作废此流程？')) await action('/activiti/workflow/approval/invalid', 'POST', { bizModel: 'biz_application', bizId: selected.value.id, state: 0, remark: remark.value })
}
onMounted(load)
onBeforeUnmount(() => {listController?.abort();progressController?.abort()})
</script>
<template>
  <div class="page-workspace page-scroll"><PageHeader title="通用申请"/>
  <p v-if="error" role="alert" class="mt-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{{ error }}</p><p v-if="notice" role="status" class="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{{ notice }}</p>
  <section class="panel list-panel" :class="{ 'has-selection': selected }"><header class="list-toolbar"><button class="button" @click="create()"><Plus :size="16"/>新建申请</button><button class="icon-button" aria-label="刷新申请" :disabled="busy" @click="load"><RefreshCw :size="16" /></button></header><p v-if="busy" class="flex-1 p-10 text-center text-sm text-slate-400">正在处理…</p><div v-else-if="rows.length" class="table-viewport"><table class="data-table whitespace-nowrap"><thead class="bg-slate-50 text-xs text-slate-400"><tr><th class="px-5 py-4">标题</th><th class="px-5 py-4">状态</th><th class="px-5 py-4">审批人</th><th class="px-5 py-4">跳过初审</th><th class="px-5 py-4 text-right">操作</th></tr></thead><tbody class="divide-y divide-slate-100"><tr v-for="row in rows" :key="row.id"><td class="max-w-64 truncate px-5 py-4"><button class="font-medium text-indigo-600 hover:underline" @click="show(row)">{{ row.title }}</button></td><td class="px-5 py-4"><span class="rounded-full bg-slate-100 px-2.5 py-1 text-xs">{{ statusLabels[row.status] || row.status }}</span></td><td class="px-5 py-4 text-slate-500">{{ modeLabels[row.reviewMode || 'single'] }}：{{ (row.reviewers || [row.reviewer]).join('、') }} → {{ modeLabels[row.approvalMode || 'single'] }}：{{ (row.approvers || [row.approver]).join('、') }}</td><td class="px-5 py-4 text-slate-400">{{ row.skipReview ? '是' : '否' }}</td><td class="px-5 py-4 text-right"><button class="button-secondary" @click="show(row)">查看流程</button><button v-if="own(row) && ['draft', 'returned'].includes(row.status)" class="icon-button icon-button-ghost button-accent ml-2" :aria-label="`编辑申请 ${row.id}`" @click="create(row)"><Pencil :size="16" /></button><button v-if="own(row) && ['draft', 'returned'].includes(row.status)" class="icon-button icon-button-ghost button-accent ml-2" :aria-label="`提交申请 ${row.id}`" @click="submit(row)"><Send :size="16" /></button><button v-if="own(row) && row.status === 'draft'" class="icon-button icon-button-ghost button-danger ml-2" :aria-label="`删除申请 ${row.id}`" @click="remove(row)"><Trash2 :size="16" /></button></td></tr></tbody></table></div><p v-else class="flex-1 p-12 text-center text-sm text-slate-400">还没有申请，创建一份草稿开始体验。</p><PaginationBar :page="page" :page-size="pageSize" :total="total" :busy="busy" :invalid="!!error" @change="paginate"/></section>
  <section v-if="selected" class="panel content-panel"><header class="flex items-center justify-between gap-4"><div><p class="eyebrow">APPLICATION #{{ selected.id }}</p><h2 class="mt-2 text-xl font-semibold">{{ selected.title }}</h2></div><button class="icon-button icon-button-ghost" aria-label="关闭流程详情" @click="closeProgress"><X :size="20" /></button></header><p class="mt-4 text-sm leading-7 whitespace-pre-wrap text-slate-500">{{ selected.content || '暂无说明' }}</p><p v-if="selected.status === 'draft'" class="mt-5 text-sm text-slate-400">草稿尚未发起流程。</p>
    <p v-if="progressBusy" class="mt-5 text-sm text-slate-400" role="status">正在加载审批进度…</p><WorkflowProgress v-else class="mt-5" :steps="displayProgress" :planned="selected.status==='draft'"/>
    <div v-if="canAct && selected.status === 'in_review'" class="mt-6 space-y-4 rounded-xl bg-slate-50 p-5"><h3 class="text-sm font-semibold">办理当前任务</h3><label class="block text-sm">审批备注<textarea v-model="remark" class="field mt-2" rows="2" maxlength="1000" /></label><label class="block text-sm">驳回目标<select v-model="target" class="field mt-2"><option value="">上一办理节点（默认）</option><option v-for="key in targets" :key="key" :value="key">{{ targetName(key) }}</option></select></label><div class="flex flex-wrap gap-3"><button class="button" :disabled="busy" @click="approve(1)"><Check :size="16" />通过</button><button class="button-secondary" :disabled="busy || !targets.length" @click="approve(0)"><CornerUpLeft :size="16" />驳回</button></div></div>
    <button v-if="own(selected) && !['draft', 'invalid'].includes(selected.status)" class="mt-5 text-sm text-rose-600 underline" :disabled="busy" @click="invalidate">作废此申请</button>
    <ApprovalParticipants :tasks="participants" />
    <div v-if="records.length" class="mt-7 border-t border-slate-100 pt-5"><h3 class="text-sm font-semibold">审批历史</h3><article v-for="(record, index) in records" :key="index" class="mt-4 border-l-2 border-indigo-100 pl-4 text-sm"><p>{{ record.taskDefName }} · {{ record.approvedName || record.approvedBy }} <span class="text-slate-400">{{ record.approvedTime }}</span></p><p class="mt-1 text-slate-500">{{ record.state === 0 ? '驳回' : '办理' }} {{ record.remark || '' }}</p></article></div>
  </section>
  <DrawerPanel ref="modal" :title="editingId ? '编辑申请' : '新建申请'" :busy="saving"><header class="dialog-header"><h2 class="font-semibold" tabindex="-1" data-panel-focus>{{ editingId ? '编辑申请' : '新建申请' }}</h2><button class="icon-button" aria-label="关闭申请表单" :disabled="saving" @click="modal?.close()"><X :size="20" /></button></header><form class="drawer-form" @submit.prevent="save"><div class="drawer-body"><label class="block text-sm">申请标题<input v-model="form.title" class="field mt-2" required maxlength="200" /></label><label class="block text-sm">申请说明<textarea v-model="form.content" class="field mt-2" rows="4" maxlength="10000" /></label><div class="form-grid"><div class="space-y-3"><label class="block text-sm">初审方式<select aria-label="初审方式" v-model="form.reviewMode" class="field mt-2" :disabled="editingStatus === 'returned'"><option value="single">单人审批</option><option value="all">会审（全员通过）</option><option value="any">或审（任一通过）</option></select></label><label v-if="form.reviewMode === 'single'" class="block text-sm">初审人账号<input v-model="form.reviewer" class="field mt-2" required maxlength="30" :disabled="editingStatus === 'returned'" /></label><label v-else class="block text-sm">初审人员账号（逗号分隔）<textarea v-model="form.reviewersText" class="field mt-2" required maxlength="1000" :disabled="editingStatus === 'returned'" placeholder="account_a, account_b" /></label></div><div class="space-y-3"><label class="block text-sm">最终审批方式<select aria-label="最终审批方式" v-model="form.approvalMode" class="field mt-2" :disabled="editingStatus === 'returned'"><option value="single">单人审批</option><option value="all">会审（全员通过）</option><option value="any">或审（任一通过）</option></select></label><label v-if="form.approvalMode === 'single'" class="block text-sm">最终审批人账号<input v-model="form.approver" class="field mt-2" required maxlength="30" :disabled="editingStatus === 'returned'" /></label><label v-else class="block text-sm">最终审批人员账号（逗号分隔）<textarea v-model="form.approversText" class="field mt-2" required maxlength="1000" :disabled="editingStatus === 'returned'" placeholder="account_a, account_b" /></label></div></div><label class="flex items-center gap-3 text-sm"><input v-model="form.skipReview" type="checkbox" class="h-4 w-4 accent-indigo-600" :disabled="editingStatus === 'returned'" />通过表达式跳过初审节点</label><p class="text-xs leading-6 text-slate-400">请输入有效系统账号，多个账号用逗号分隔，服务端校验并去重。会审全员通过、或审任一通过；任一驳回退回整轮。名单/方式/跳过规则提交后锁定，不支持加减签。</p><p v-if="formError" role="alert" class="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{{ formError }}</p></div><footer class="dialog-footer drawer-footer"><button type="button" class="button-secondary" :disabled="saving" @click="modal?.close()">取消</button><button type="submit" class="button" :disabled="saving">{{ saving ? '保存中…' : '保存草稿' }}</button></footer></form></DrawerPanel>
  </div>
</template>
