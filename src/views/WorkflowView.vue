<script setup lang="ts">
import { ref } from 'vue'
import { Workflow, Search } from '@lucide/vue'
import { request, ApiError } from '../api/client'
import type { ApprovalParticipant } from '../api/approval'
import ApprovalParticipants from '../features/workflow/ApprovalParticipants.vue'
import PageHeader from '../components/PageHeader.vue'
import { useWorkspaceState } from '../features/workspace/context'
import WorkflowProgress from '../features/workflow/WorkflowProgress.vue'
import type { WorkflowStep as Progress } from '../api/workflowProgress'
const bizModel = ref(''),
  bizId = ref(''),
  records = ref<unknown[]>([]),
  tasks = ref<ApprovalParticipant[]>([]),
  progress = ref<Progress[]>([])
const error = ref(''),
  busy = ref(false),
  searched = ref(false)
useWorkspaceState(() => ({ busy: busy.value }))
async function load() {
  busy.value = true
  error.value = ''
  searched.value = true
  records.value = []
  tasks.value = []
  progress.value = []
  const query = { bizModel: bizModel.value.trim(), bizId: bizId.value }
  try {
    const [history, steps] = await Promise.all([
      request('/activiti/workflow/approval/record', { query }),
      request<Progress>('/activiti/workflow/approval/progress', { query }),
    ])
    records.value = history.rows || (Array.isArray(history.data) ? history.data : [])
    progress.value = steps.rows || []
    try {
      tasks.value =
        (await request<ApprovalParticipant>('/activiti/workflow/approval/tasks', { query })).rows ||
        []
    } catch (cause) {
      if (!(cause instanceof ApiError && cause.code === 404)) throw cause
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '查询失败'
    records.value = []
    tasks.value = []
    progress.value = []
  } finally {
    busy.value = false
  }
}
function resetFilters() {
  bizModel.value = ''
  bizId.value = ''
  records.value = []
  tasks.value = []
  progress.value = []
  error.value = ''
  searched.value = false
}
</script>
<template>
  <div class="page-workspace page-scroll">
    <PageHeader title="审批查询" description="节点进度、办理人员与审批历史" />
    <section class="panel content-panel">
      <form class="list-toolbar" @submit.prevent="load">
        <div class="page-actions flex-wrap items-end">
          <div class="min-w-48 flex-1">
            <label for="model" class="mb-2 block text-xs text-slate-500">业务模型</label
            ><input
              id="model"
              v-model="bizModel"
              class="field"
              required
              maxlength="100"
              placeholder="输入业务模型标识"
            />
          </div>
          <div class="min-w-40 flex-1">
            <label for="biz-id" class="mb-2 block text-xs text-slate-500">业务 ID</label
            ><input
              id="biz-id"
              v-model="bizId"
              class="field"
              type="text"
              inputmode="numeric"
              pattern="[0-9]+"
              required
              placeholder="输入单据 ID"
            />
          </div>
          <button class="button-secondary" :disabled="busy">
            <Search :size="16" />{{ busy ? '查询中…' : '查询记录' }}</button
          ><button type="button" class="button-secondary" :disabled="busy" @click="resetFilters">
            重置
          </button>
        </div>
      </form>
    </section>
    <section class="panel content-panel flex-1 min-h-40 overflow-auto" aria-live="polite">
      <p v-if="error" role="alert" class="text-sm text-rose-600">{{ error }}</p>
      <div v-else-if="busy || (!records.length && !progress.length)" class="py-8 text-center">
        <Workflow class="mx-auto mb-4 text-indigo-300" :size="34" />
        <p class="text-sm text-slate-500">
          {{
            busy
              ? '正在加载…'
              : searched
                ? '暂无流程记录。'
                : '输入业务模型和单据 ID，查看真实进度和历史。'
          }}
        </p>
      </div>
      <template v-else
        ><WorkflowProgress :steps="progress" /><ApprovalParticipants :tasks="tasks" />
        <details v-if="records.length" class="mt-6">
          <summary class="cursor-pointer text-sm font-semibold">详细审批记录</summary>
          <article
            v-for="(record, index) in records"
            :key="index"
            class="mt-4 rounded-xl border border-slate-200 p-4"
          >
            <h2 class="mb-3 text-xs font-semibold text-indigo-600">审批记录 {{ index + 1 }}</h2>
            <pre
              class="overflow-auto text-xs leading-6 whitespace-pre-wrap break-all text-slate-600"
              >{{ JSON.stringify(record, null, 2) }}</pre>
          </article>
        </details></template
      >
      <p class="mt-6 border-t border-slate-100 pt-4 text-xs leading-6 text-slate-400">
        未知业务仅提供授权查询，不展示无法验证的审批操作；实际办理请进入对应业务页面。
      </p>
    </section>
  </div>
</template>
