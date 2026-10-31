<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Plus,
  RefreshCw,
  Pencil,
  Trash2,
  Play,
  CirclePlay,
  Pause,
  ScrollText,
  X,
} from '@lucide/vue'
import { ApiError } from '../api/client'
import { jobsApi, jobStatusLabel, type JobInput, type JobRow } from '../api/jobs'
import { useSession } from '../stores/session'
import PaginationBar from '../components/PaginationBar.vue'
import PageHeader from '../components/PageHeader.vue'
import DrawerPanel from '../components/DrawerPanel.vue'
import { useWorkspaceState } from '../features/workspace/context'
import type { PageChange } from '../components/pagination'

const session = useSession()
const router = useRouter()
const rows = ref<JobRow[]>([])
const page = ref(1)
const pageSize = ref(10)
const total = ref(0)
const jobName = ref('')
const jobGroup = ref('')
const status = ref('')
const applied = ref({ jobName: '', jobGroup: '', status: '' })
const busy = ref(false)
const saving = ref(false)
const acting = ref(false)
const error = ref('')
const unauthorized = ref(false)
const formError = ref('')
const modal = ref<InstanceType<typeof DrawerPanel>>()
const editingId = ref<number | string>()
const form = ref<JobInput>(emptyForm())
const formBaseline = ref('')
let listController: AbortController | undefined

function emptyForm(): JobInput {
  return {
    jobName: '',
    jobGroup: 'DEFAULT',
    invokeTarget: '',
    cronExpression: '',
    misfirePolicy: '3',
    concurrent: '1',
    status: '1',
    remark: '',
  }
}

useWorkspaceState(() => ({
  busy: busy.value || saving.value || acting.value,
  dirty: !!modal.value?.isOpen && JSON.stringify(form.value) !== formBaseline.value,
}))

async function load() {
  if (!session.can('monitor:job:list')) return
  listController?.abort()
  const current = new AbortController()
  listController = current
  busy.value = true
  error.value = ''
  unauthorized.value = false
  try {
    const result = await jobsApi.list(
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
  void load()
}

function paginate(value: PageChange) {
  page.value = value.page
  pageSize.value = value.pageSize
  void load()
}

function openCreate() {
  editingId.value = undefined
  form.value = emptyForm()
  formError.value = ''
  formBaseline.value = JSON.stringify(form.value)
  void modal.value?.showModal()
}

async function openEdit(row: JobRow) {
  editingId.value = row.jobId
  formError.value = ''
  try {
    const detail = session.can('monitor:job:query') ? await jobsApi.detail(row.jobId) : row
    form.value = {
      jobId: detail?.jobId ?? row.jobId,
      jobName: detail?.jobName || row.jobName,
      jobGroup: detail?.jobGroup || 'DEFAULT',
      invokeTarget: detail?.invokeTarget || row.invokeTarget,
      cronExpression: detail?.cronExpression || row.cronExpression,
      misfirePolicy: detail?.misfirePolicy || '3',
      concurrent: detail?.concurrent || '1',
      status: detail?.status || row.status,
      remark: detail?.remark || '',
    }
    formBaseline.value = JSON.stringify(form.value)
    void modal.value?.showModal()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '加载任务失败'
  }
}

async function save() {
  saving.value = true
  formError.value = ''
  try {
    const body: JobInput = {
      ...form.value,
      jobName: form.value.jobName.trim(),
      jobGroup: form.value.jobGroup.trim() || 'DEFAULT',
      invokeTarget: form.value.invokeTarget.trim(),
      cronExpression: form.value.cronExpression.trim(),
      remark: form.value.remark?.trim() || undefined,
    }
    if (editingId.value) {
      body.jobId = editingId.value
      await jobsApi.update(body)
    } else {
      await jobsApi.create(body)
    }
    formBaseline.value = JSON.stringify(form.value)
    await modal.value?.close()
    await load()
  } catch (cause) {
    formError.value = cause instanceof Error ? cause.message : '保存失败'
  } finally {
    saving.value = false
  }
}

async function remove(row: JobRow) {
  if (!window.confirm(`确认删除定时任务「${row.jobName}」？`)) return
  acting.value = true
  error.value = ''
  try {
    await jobsApi.remove([row.jobId])
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除失败'
  } finally {
    acting.value = false
  }
}

async function toggleStatus(row: JobRow) {
  const next = row.status === '0' ? '1' : '0'
  const label = next === '0' ? '恢复运行' : '暂停'
  if (!window.confirm(`确认${label}「${row.jobName}」？`)) return
  acting.value = true
  error.value = ''
  try {
    await jobsApi.changeStatus(row.jobId, next)
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '状态更新失败'
  } finally {
    acting.value = false
  }
}

async function runOnce(row: JobRow) {
  if (!window.confirm(`确认立即执行「${row.jobName}」一次？`)) return
  acting.value = true
  error.value = ''
  try {
    await jobsApi.run(row.jobId)
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '执行失败'
  } finally {
    acting.value = false
  }
}

function openLogs(row: JobRow) {
  void router.push({
    path: '/system/job/log',
    query: {
      jobName: row.jobName,
      jobGroup: row.jobGroup || undefined,
    },
  })
}

function canCloseEditor() {
  return (
    !saving.value &&
    (JSON.stringify(form.value) === formBaseline.value ||
      window.confirm('任务表单有未保存内容，确认关闭并放弃？'))
  )
}

onMounted(() => {
  void load()
})
onBeforeUnmount(() => {
  listController?.abort()
})
</script>

<template>
  <section class="panel list-panel">
    <PageHeader title="定时任务" list-focus />
    <p
      v-if="!session.can('monitor:job:list')"
      role="alert"
      class="supplier-alert supplier-alert-error"
    >
      暂无定时任务列表权限，请联系管理员。
    </p>
    <template v-else>
      <form class="list-toolbar" @submit.prevent="search">
        <button
          v-if="session.can('monitor:job:add')"
          type="button"
          class="button"
          @click="openCreate"
        >
          <Plus :size="16" />新建
        </button>
        <input v-model="jobName" class="field" aria-label="任务名称" placeholder="任务名称" />
        <input v-model="jobGroup" class="field" aria-label="任务组" placeholder="任务组" />
        <select v-model="status" class="field" aria-label="状态">
          <option value="">全部状态</option>
          <option value="0">正常</option>
          <option value="1">暂停</option>
        </select>
        <button class="button-secondary" :disabled="busy">搜索</button>
        <button type="button" class="button-secondary" :disabled="busy" @click="resetFilters">
          重置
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
          <table class="data-table whitespace-nowrap" aria-label="定时任务列表">
            <thead class="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th class="px-6 py-4 font-medium" scope="col">任务名称</th>
                <th class="px-6 py-4 font-medium" scope="col">组</th>
                <th class="px-6 py-4 font-medium" scope="col">调用目标</th>
                <th class="px-6 py-4 font-medium" scope="col">Cron</th>
                <th class="px-6 py-4 font-medium" scope="col">状态</th>
                <th class="px-6 py-4 font-medium" scope="col">下次执行</th>
                <th class="px-6 py-4 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="row in rows" :key="row.jobId" class="hover:bg-slate-50/50">
                <td class="px-6 py-4 text-slate-700">{{ row.jobName }}</td>
                <td class="px-6 py-4 text-slate-600">{{ row.jobGroup || '—' }}</td>
                <td class="px-6 py-4 text-slate-600 max-w-xs truncate" :title="row.invokeTarget">
                  {{ row.invokeTarget }}
                </td>
                <td class="px-6 py-4 font-mono text-xs text-slate-600">{{ row.cronExpression }}</td>
                <td class="px-6 py-4">
                  <span
                    class="supplier-status"
                    :data-status="row.status === '0' ? 'approved' : 'draft'"
                    >{{ jobStatusLabel(row.status) }}</span
                  >
                </td>
                <td class="px-6 py-4 text-slate-600 text-xs">{{ row.nextValidTime || '—' }}</td>
                <td class="px-6 py-4 text-right">
                  <div class="inline-flex items-center gap-1">
                    <button
                      v-if="session.can('monitor:job:changeStatus')"
                      type="button"
                      class="icon-button icon-button-ghost button-accent"
                      :aria-label="
                        row.status === '0' ? `暂停 ${row.jobName}` : `恢复 ${row.jobName}`
                      "
                      :disabled="acting"
                      @click="toggleStatus(row)"
                    >
                      <Pause v-if="row.status === '0'" :size="16" /><CirclePlay v-else :size="16" />
                    </button>
                    <button
                      v-if="session.can('monitor:job:changeStatus')"
                      type="button"
                      class="icon-button icon-button-ghost button-accent"
                      :aria-label="`立即执行 ${row.jobName}`"
                      :disabled="acting"
                      @click="runOnce(row)"
                    >
                      <Play :size="16" />
                    </button>
                    <button
                      type="button"
                      class="icon-button icon-button-ghost"
                      :aria-label="`日志 ${row.jobName}`"
                      @click="openLogs(row)"
                    >
                      <ScrollText :size="16" />
                    </button>
                    <button
                      v-if="session.can('monitor:job:edit')"
                      type="button"
                      class="icon-button icon-button-ghost button-accent"
                      :aria-label="`编辑 ${row.jobName}`"
                      @click="openEdit(row)"
                    >
                      <Pencil :size="16" />
                    </button>
                    <button
                      v-if="session.can('monitor:job:remove')"
                      type="button"
                      class="icon-button icon-button-ghost button-danger"
                      :aria-label="`删除 ${row.jobName}`"
                      :disabled="acting"
                      @click="remove(row)"
                    >
                      <Trash2 :size="16" />
                    </button>
                  </div>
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

    <DrawerPanel
      ref="modal"
      :title="editingId ? '编辑定时任务' : '新建定时任务'"
      :busy="saving"
      :before-close="canCloseEditor"
    >
      <header class="dialog-header">
        <h2 class="font-semibold" tabindex="-1" data-panel-focus>
          {{ editingId ? '编辑定时任务' : '新建定时任务' }}
        </h2>
        <button
          class="icon-button"
          type="button"
          aria-label="关闭任务表单"
          :disabled="saving"
          @click="modal?.requestClose()"
        >
          <X :size="20" />
        </button>
      </header>
      <form class="drawer-form" @submit.prevent="save">
        <div class="drawer-body">
          <p
            v-if="formError"
            role="alert"
            class="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700"
          >
            {{ formError }}
          </p>
          <label class="block text-sm"
            >任务名称<input
              v-model="form.jobName"
              class="field mt-2"
              required
              maxlength="64"
              :disabled="saving"
          /></label>
          <label class="mt-4 block text-sm"
            >任务组<input
              v-model="form.jobGroup"
              class="field mt-2"
              required
              maxlength="64"
              :disabled="saving"
          /></label>
          <label class="mt-4 block text-sm"
            >调用目标<input
              v-model="form.invokeTarget"
              class="field mt-2 font-mono text-xs"
              required
              maxlength="500"
              placeholder="bean.method()"
              :disabled="saving"
          /></label>
          <label class="mt-4 block text-sm"
            >Cron 表达式<input
              v-model="form.cronExpression"
              class="field mt-2 font-mono text-xs"
              required
              maxlength="255"
              :disabled="saving"
          /></label>
          <div class="mt-4 grid grid-cols-2 gap-3">
            <label class="block text-sm"
              >计划策略
              <select v-model="form.misfirePolicy" class="field mt-2" :disabled="saving">
                <option value="1">立即执行</option>
                <option value="2">执行一次</option>
                <option value="3">放弃执行</option>
              </select>
            </label>
            <label class="block text-sm"
              >是否并发
              <select v-model="form.concurrent" class="field mt-2" :disabled="saving">
                <option value="0">允许</option>
                <option value="1">禁止</option>
              </select>
            </label>
          </div>
          <label class="mt-4 block text-sm"
            >状态
            <select v-model="form.status" class="field mt-2" :disabled="saving">
              <option value="0">正常</option>
              <option value="1">暂停</option>
            </select>
          </label>
          <label class="mt-4 block text-sm"
            >备注<textarea
              v-model="form.remark"
              class="field mt-2"
              rows="3"
              maxlength="500"
              :disabled="saving"
            />
          </label>
        </div>
        <footer class="dialog-footer drawer-footer">
          <button
            type="button"
            class="button-secondary"
            :disabled="saving"
            @click="modal?.requestClose()"
          >
            取消
          </button>
          <button type="submit" class="button" :disabled="saving">
            {{ saving ? '保存中…' : '保存' }}
          </button>
        </footer>
      </form>
    </DrawerPanel>
  </section>
</template>
