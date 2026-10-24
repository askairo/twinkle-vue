<script setup lang="ts">
import { ref } from 'vue'
import { Workflow, Search } from '@lucide/vue'
import { request, ApiError } from '../api/client'
import type { ApprovalParticipant } from '../api/approval'
import ApprovalParticipants from '../features/workflow/ApprovalParticipants.vue'
interface Progress { taskDefKey: string; taskDefName: string; flowStatus: string; approveName?: string }
const bizModel = ref(''), bizId = ref(''), records = ref<unknown[]>([]), tasks = ref<ApprovalParticipant[]>([]), progress = ref<Progress[]>([])
const error = ref(''), busy = ref(false), searched = ref(false)
const statusLabels: Record<string,string> = { '0': '待办理', '1': '已办理', '3': '办理中', '9': '已跳过' }
async function load() {
  busy.value = true; error.value = ''; searched.value = true; records.value = []; tasks.value = []; progress.value = []
  const query = { bizModel: bizModel.value.trim(), bizId: bizId.value }
  try {
    const [history, steps] = await Promise.all([request('/activiti/workflow/approval/record', { query }), request<Progress>('/activiti/workflow/approval/progress', { query })])
    records.value = history.rows || (Array.isArray(history.data) ? history.data : [])
    progress.value = steps.rows || []
    try { tasks.value = (await request<ApprovalParticipant>('/activiti/workflow/approval/tasks', { query })).rows || [] }
    catch (cause) { if (!(cause instanceof ApiError && cause.code === 404)) throw cause }
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '查询失败'; records.value = []; tasks.value = []; progress.value = [] }
  finally { busy.value = false }
}
</script>
<template>
  <p class="eyebrow">WORKFLOW</p><h1 class="mt-3 text-3xl font-semibold">审批查询</h1><p class="mt-3 text-sm leading-7 text-slate-500">查看真实节点进度、各轮人员结果和审批历史；权限由后端核验。</p>
  <section class="panel mt-8 p-6"><form class="flex flex-wrap items-end gap-4" @submit.prevent="load"><div class="min-w-48 flex-1"><label for="model" class="mb-2 block text-xs text-slate-500">业务模型</label><input id="model" v-model="bizModel" class="field" required maxlength="100" placeholder="输入业务模型标识" /></div><div class="min-w-40 flex-1"><label for="biz-id" class="mb-2 block text-xs text-slate-500">业务 ID</label><input id="biz-id" v-model="bizId" class="field" type="text" inputmode="numeric" pattern="[0-9]+" required placeholder="输入单据 ID" /></div><button class="button" :disabled="busy"><Search :size="16" />{{ busy ? '查询中…' : '查询记录' }}</button></form></section>
  <section class="panel mt-5 p-8" aria-live="polite"><p v-if="error" role="alert" class="text-sm text-rose-600">{{ error }}</p><div v-else-if="busy || (!records.length && !progress.length)" class="py-8 text-center"><Workflow class="mx-auto mb-4 text-indigo-300" :size="34" /><p class="text-sm text-slate-500">{{ busy ? '正在加载…' : searched ? '暂无流程记录。' : '输入业务模型和单据 ID，查看真实进度和历史。' }}</p></div><template v-else><ol class="grid gap-3 sm:grid-cols-3"><li v-for="step in progress" :key="step.taskDefKey" class="rounded-xl border border-slate-200 p-4"><p class="text-xs text-slate-400">{{ statusLabels[step.flowStatus] || step.flowStatus }}</p><p class="mt-2 text-sm font-semibold">{{ step.taskDefName }}</p><p class="mt-2 text-xs text-slate-500">{{ step.approveName || '待分配' }}</p></li></ol><ApprovalParticipants :tasks="tasks" /><details v-if="records.length" class="mt-6"><summary class="cursor-pointer text-sm font-semibold">详细审批记录</summary><article v-for="(record, index) in records" :key="index" class="mt-4 rounded-xl border border-slate-200 p-4"><h2 class="mb-3 text-xs font-semibold text-indigo-600">审批记录 {{ index + 1 }}</h2><pre class="overflow-auto text-xs leading-6 whitespace-pre-wrap break-all text-slate-600">{{ JSON.stringify(record, null, 2) }}</pre></article></details></template><p class="mt-6 border-t border-slate-100 pt-4 text-xs leading-6 text-slate-400">未知业务仅提供授权查询，不展示无法验证的审批操作；实际办理请进入对应业务页面。</p></section>
</template>
