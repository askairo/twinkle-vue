<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import { UploadCloud, RefreshCw, PenTool, PauseCircle, PlayCircle, Trash2 } from '@lucide/vue'
import { request } from '../api/client'
import type { Definition } from '../api/definitions'
import { useSession } from '../stores/session'
import PaginationBar from '../components/PaginationBar.vue'
import PageHeader from '../components/PageHeader.vue'
import { useWorkspaceState } from '../features/workspace/context'
import type { PageChange } from '../components/pagination'
const DesignerWorkspace = defineAsyncComponent(
  () => import('../features/designer/DesignerWorkspace.vue'),
)
const session = useSession(),
  allowed = computed(() => session.can('activiti:definition:manage'))
const rows = ref<Definition[]>([]),
  file = ref<File>(),
  busy = ref(false),
  error = ref(''),
  notice = ref('')
const page = ref(1),
  pageSize = ref(10),
  total = ref(0)
const filterName = ref(''),
  filterKey = ref(''),
  filterSuspend = ref('')
let listController: AbortController | undefined
useWorkspaceState(() => ({ busy: busy.value, dirty: !!file.value }))
const designer = ref<{ definition?: Definition; readOnly?: boolean; restore?: boolean }>(),
  generation = ref(0)
function listQuery() {
  return {
    pageNum: page.value,
    pageSize: pageSize.value,
    ...(filterName.value.trim() ? { name: filterName.value.trim() } : {}),
    ...(filterKey.value.trim() ? { key: filterKey.value.trim() } : {}),
    ...(filterSuspend.value !== '' ? { suspendState: Number(filterSuspend.value) } : {}),
  }
}
async function load() {
  if (!allowed.value) return
  listController?.abort()
  const current = new AbortController()
  listController = current
  busy.value = true
  error.value = ''
  try {
    const result = await request<Definition>('/processDefinition/list', {
      query: listQuery(),
      signal: current.signal,
    })
    if (current.signal.aborted) return
    rows.value = result.rows || []
    total.value = result.total ?? rows.value.length
  } catch (cause) {
    if (!current.signal.aborted) {
      rows.value = []
      total.value = 0
      error.value = cause instanceof Error ? cause.message : '查询失败'
    }
  } finally {
    if (listController === current) busy.value = false
  }
}
function search() {
  page.value = 1
  void load()
}
function resetFilters() {
  filterName.value = ''
  filterKey.value = ''
  filterSuspend.value = ''
  page.value = 1
  void load()
}
function paginate(value: PageChange) {
  page.value = value.page
  pageSize.value = value.pageSize
  void load()
}
function open(definition?: Definition, readOnly = false, restore = false) {
  generation.value++
  designer.value = { definition, readOnly, restore }
}
async function deployed() {
  file.value = undefined
  designer.value = undefined
  notice.value = '流程新版本已部署。旧实例仍保留原定义。'
  page.value = 1
  await load()
}
async function deployFile() {
  if (
    !file.value ||
    !window.confirm('确认部署此可信 BPMN？相同流程 key 将产生新版本，旧实例保留原定义。')
  )
    return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const body = new FormData()
    body.append('file', file.value)
    await request('/processDefinition/uploadStreamAndDeployment', { method: 'POST', body })
    await deployed()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '部署失败'
  } finally {
    busy.value = false
  }
}
/** Backend toggles by current suspendState: 1→suspend, 2→activate. */
async function toggleSuspend(row: Definition) {
  const active = row.suspendState === 1
  const action = active ? '挂起' : '激活'
  if (!window.confirm(`确认${action}流程定义「${row.name || row.key}」v${row.version}？`)) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await request('/processDefinition/suspendOrActiveApply', {
      method: 'POST',
      body: { id: row.id, suspendState: active ? 1 : 2 },
    })
    notice.value = `已${action}流程定义。`
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : `${action}失败`
  } finally {
    busy.value = false
  }
}
async function removeDeployment(row: Definition) {
  if (!row.deploymentId) {
    error.value = '缺少部署 ID，无法删除。'
    return
  }
  if (
    !window.confirm(
      `确认删除部署 ${row.deploymentId}（含「${row.name || row.key}」v${row.version}）？可能影响同部署下的定义与后续发起；已有实例是否受影响取决于引擎策略。此操作不可恢复。`,
    )
  )
    return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await request(`/processDefinition/remove/${encodeURIComponent(row.deploymentId)}`, {
      method: 'DELETE',
    })
    notice.value = '已删除部署。'
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除失败'
  } finally {
    busy.value = false
  }
}
onMounted(load)
onBeforeUnmount(() => listController?.abort())
</script>
<template>
  <section v-if="!allowed" class="panel p-10 text-center">当前账号没有流程定义管理权限。</section>
  <section v-else class="page-workspace page-scroll">
    <PageHeader title="流程定义" description="可视化编辑、版本部署与本机草稿" />
    <p v-if="error" role="alert" class="mt-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
      {{ error }}
    </p>
    <p
      v-if="notice"
      role="status"
      class="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700"
    >
      {{ notice }}
    </p>
    <template v-if="!designer"
      ><div class="list-toolbar">
        <div class="page-actions">
          <button class="button" @click="open()"><PenTool :size="16" />绘制流程</button
          ><button class="button-secondary" @click="open(undefined, false, true)">
            恢复本机草稿</button
          ><button class="icon-button" aria-label="刷新流程定义" :disabled="busy" @click="load">
            <RefreshCw :size="16" />
          </button>
        </div>
      </div>
      <form class="list-toolbar" @submit.prevent="search">
        <div class="page-actions">
          <label
            ><span class="text-xs whitespace-nowrap text-slate-500">名称</span
            ><input v-model="filterName" class="field" maxlength="100" :disabled="busy"
          /></label>
          <label
            ><span class="text-xs whitespace-nowrap text-slate-500">Key</span
            ><input v-model="filterKey" class="field font-mono" maxlength="100" :disabled="busy"
          /></label>
          <label
            ><span class="text-xs whitespace-nowrap text-slate-500">状态</span
            ><select v-model="filterSuspend" class="field" :disabled="busy">
              <option value="">全部</option>
              <option value="1">启用</option>
              <option value="2">挂起</option>
            </select></label
          >
          <button class="button-secondary" :disabled="busy">查询</button>
          <button type="button" class="button-secondary" :disabled="busy" @click="resetFilters">
            重置
          </button>
        </div>
      </form>
      <details class="panel content-panel">
        <summary class="cursor-pointer text-sm text-slate-500">
          高级入口：直接导入并部署可信 BPMN 文件
        </summary>
        <form class="mt-4 flex flex-wrap items-center gap-4" @submit.prevent="deployFile">
          <label class="min-w-40 flex-1 text-sm"
            ><span class="sr-only">BPMN 流程文件</span
            ><input
              type="file"
              accept=".bpmn,.xml"
              class="field"
              required
              :disabled="busy"
              @change="file = ($event.target as HTMLInputElement).files?.[0]" /></label
          ><button class="button" :disabled="busy || !file">
            <UploadCloud :size="16" />部署新版本
          </button>
        </form>
      </details>
      <div class="panel list-panel">
        <p v-if="busy" class="flex-1 p-10 text-center text-sm text-slate-400">正在处理…</p>
        <div v-else-if="rows.length" class="table-viewport">
          <table class="data-table whitespace-nowrap">
            <thead class="bg-slate-50 text-xs text-slate-400">
              <tr>
                <th class="px-5 py-4">流程名称</th>
                <th class="px-5 py-4">Key</th>
                <th class="px-5 py-4">版本</th>
                <th class="px-5 py-4">状态</th>
                <th class="px-5 py-4">部署时间</th>
                <th class="px-5 py-4">部署 ID</th>
                <th class="px-5 py-4">资源名</th>
                <th class="px-5 py-4">操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="row in rows" :key="row.id">
                <td class="px-5 py-4 font-medium">{{ row.name }}</td>
                <td class="px-5 py-4 font-mono text-xs text-slate-500">{{ row.key }}</td>
                <td class="px-5 py-4">v{{ row.version }}</td>
                <td class="px-5 py-4">{{ row.suspendState === 1 ? '启用' : '挂起' }}</td>
                <td class="px-5 py-4 text-slate-400">{{ row.deploymentTime }}</td>
                <td class="px-5 py-4 font-mono text-xs text-slate-500" :title="row.deploymentId">
                  {{ row.deploymentId }}
                </td>
                <td class="px-5 py-4 text-slate-500" :title="row.resourceName">
                  {{ row.resourceName }}
                </td>
                <td class="space-x-2 px-5 py-4">
                  <button class="button-secondary" @click="open(row, true)">查看</button
                  ><button class="button-secondary" @click="open(row)">编辑为新版本</button
                  ><button class="button-secondary" :disabled="busy" @click="toggleSuspend(row)">
                    <component
                      :is="row.suspendState === 1 ? PauseCircle : PlayCircle"
                      :size="14"
                      class="inline"
                    />{{ row.suspendState === 1 ? '挂起' : '激活' }}</button
                  ><button
                    class="button-secondary button-danger"
                    :disabled="busy || !row.deploymentId"
                    @click="removeDeployment(row)"
                  >
                    <Trash2 :size="14" class="inline" />删除部署
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="flex-1 p-10 text-center text-sm text-slate-400">暂无流程定义。</p>
        <PaginationBar
          :page="page"
          :page-size="pageSize"
          :total="total"
          :busy="busy"
          :invalid="!!error"
          @change="paginate"
        /></div
    ></template>
    <DesignerWorkspace
      v-if="designer"
      :key="generation"
      v-bind="designer"
      @close="designer = undefined"
      @deployed="deployed"
    />
  </section>
</template>
