<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, RefreshCw, Trash2 } from '@lucide/vue'
import { ApiError } from '../api/client'
import { jobsApi, jobLogStatusLabel, type JobLogRow } from '../api/jobs'
import { useSession } from '../stores/session'
import PaginationBar from '../components/PaginationBar.vue'
import PageHeader from '../components/PageHeader.vue'
import { useWorkspaceState } from '../features/workspace/context'
import type { PageChange } from '../components/pagination'

const session = useSession()
const route = useRoute()
const router = useRouter()
const rows = ref<JobLogRow[]>([])
const page = ref(1)
const pageSize = ref(10)
const total = ref(0)
const jobName = ref(String(route.query.jobName || ''))
const jobGroup = ref(String(route.query.jobGroup || ''))
const status = ref('')
const applied = ref({
  jobName: String(route.query.jobName || ''),
  jobGroup: String(route.query.jobGroup || ''),
  status: '',
})
const busy = ref(false)
const acting = ref(false)
const error = ref('')
const unauthorized = ref(false)
let listController: AbortController | undefined

useWorkspaceState(() => ({ busy: busy.value || acting.value, dirty: false }))

async function load() {
  if (!session.can('monitor:job:list')) return
  listController?.abort()
  const current = new AbortController()
  listController = current
  busy.value = true
  error.value = ''
  unauthorized.value = false
  try {
    const result = await jobsApi.logs(
      {
        pageNum: page.value,
        pageSize: pageSize.value,
        jobName: applied.value.jobName || undefined,
        jobGroup: applied.value.jobGroup || undefined,
        status: applied.value.status || undefined,
      },
      current.signal,
    )
    if (current.signal.aborted) return
    rows.value = result.rows || []
    total.value = result.total ?? rows.value.length
  } catch (cause) {
    if (current.signal.aborted) return
    rows.value = []
    total.value = 0
    error.value = cause instanceof Error ? cause.message : '加载失败'
    unauthorized.value = cause instanceof ApiError && (cause.code === 401 || cause.code === 403)
  } finally {
    if (listController === current) busy.value = false
  }
}

function search() {
  applied.value = {
    jobName: jobName.value.trim(),
    jobGroup: jobGroup.value.trim(),
    status: status.value,
  }
  page.value = 1
  void load()
}

function resetFilters() {
  jobName.value = ''
  jobGroup.value = ''
  status.value = ''
  applied.value = { jobName: '', jobGroup: '', status: '' }
  page.value = 1
  void router.replace({ path: '/system/job/log' })
  void load()
}

function paginate(value: PageChange) {
  page.value = value.page
  pageSize.value = value.pageSize
  void load()
}

async function clean() {
  if (!window.confirm('确认清空全部调度日志？此操作不可恢复。')) return
  acting.value = true
  error.value = ''
  try {
    await jobsApi.cleanLogs()
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '清空失败'
  } finally {
    acting.value = false
  }
}

watch(
  () => route.query,
  () => {
    jobName.value = String(route.query.jobName || '')
    jobGroup.value = String(route.query.jobGroup || '')
    applied.value = {
      jobName: jobName.value.trim(),
      jobGroup: jobGroup.value.trim(),
      status: status.value,
    }
    page.value = 1
    void load()
  },
)

onMounted(() => {
  void load()
})
onBeforeUnmount(() => {
  listController?.abort()
})
</script>

<template>
  <section class="panel list-panel">
    <PageHeader title="调度日志" list-focus />
    <p
      v-if="!session.can('monitor:job:list')"
      role="alert"
      class="supplier-alert supplier-alert-error"
    >
      暂无调度日志权限，请联系管理员。
    </p>
    <template v-else>
      <form class="list-toolbar" @submit.prevent="search">
        <button type="button" class="button-secondary" @click="router.push('/system/job')">
          <ArrowLeft :size="16" />返回任务
        </button>
        <input v-model="jobName" class="field" aria-label="任务名称" placeholder="任务名称" />
        <input v-model="jobGroup" class="field" aria-label="任务组" placeholder="任务组" />
        <select v-model="status" class="field" aria-label="执行状态">
          <option value="">全部状态</option>
          <option value="0">成功</option>
          <option value="1">失败</option>
        </select>
        <button class="button-secondary" :disabled="busy">搜索</button>
        <button type="button" class="button-secondary" :disabled="busy" @click="resetFilters">
          重置
        </button>
        <button
          v-if="session.can('monitor:job:remove')"
          type="button"
          class="button-secondary"
          :disabled="busy || acting"
          @click="clean"
        >
          <Trash2 :size="15" />清空
        </button>
        <button
          type="button"
          class="button-secondary ml-auto"
          :disabled="busy || acting"
          @click="load"
        >
          <RefreshCw :size="15" />刷新
        </button>
      </form>
      <div class="list-content" aria-live="polite" :aria-busy="busy">
        <p v-if="busy" class="p-14 text-center text-sm text-slate-400">正在加载…</p>
        <div v-else-if="error" role="alert" class="p-10 text-center">
          <p class="text-sm text-rose-600">{{ error }}</p>
          <button v-if="!unauthorized" class="button-secondary mt-4" @click="load">重试</button>
        </div>
        <div v-else-if="rows.length" class="table-viewport">
          <table class="data-table whitespace-nowrap" aria-label="调度日志列表">
            <thead class="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th class="px-6 py-4 font-medium" scope="col">任务名称</th>
                <th class="px-6 py-4 font-medium" scope="col">调用目标</th>
                <th class="px-6 py-4 font-medium" scope="col">状态</th>
                <th class="px-6 py-4 font-medium" scope="col">开始</th>
                <th class="px-6 py-4 font-medium" scope="col">结束</th>
                <th class="px-6 py-4 font-medium" scope="col">异常摘要</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="row in rows" :key="row.jobLogId" class="hover:bg-slate-50/50">
                <td class="px-6 py-4 text-slate-700">{{ row.jobName || '—' }}</td>
                <td class="px-6 py-4 text-slate-600 max-w-xs truncate" :title="row.invokeTarget">
                  {{ row.invokeTarget || '—' }}
                </td>
                <td class="px-6 py-4">
                  <span
                    class="supplier-status"
                    :data-status="row.status === '0' ? 'approved' : 'returned'"
                    >{{ jobLogStatusLabel(row.status) }}</span
                  >
                </td>
                <td class="px-6 py-4 text-xs text-slate-600">
                  {{ row.startTime || row.createTime || '—' }}
                </td>
                <td class="px-6 py-4 text-xs text-slate-600">{{ row.stopTime || '—' }}</td>
                <td
                  class="px-6 py-4 text-xs text-rose-600 max-w-sm truncate"
                  :title="row.exceptionInfo || row.jobMessage"
                >
                  {{ row.exceptionInfo || row.jobMessage || '—' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="p-14 text-center text-sm text-slate-400">暂无匹配记录。</p>
      </div>
      <PaginationBar
        :page="page"
        :page-size="pageSize"
        :total="total"
        :busy="busy"
        :invalid="!!error"
        @change="paginate"
      />
    </template>
  </section>
</template>
