<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { RefreshCw, Download, Search } from '@lucide/vue'
import { reportsApi, type ReportTask, type ReportDownload } from '../api/reports'
import PageHeader from '../components/PageHeader.vue'
import PaginationBar from '../components/PaginationBar.vue'
import { useWorkspacePage, useWorkspaceState } from '../features/workspace/context'
import { useSession } from '../stores/session'
import type { PageChange } from '../components/pagination'
const session = useSession(),
  workspacePage = useWorkspacePage(),
  rows = ref<ReportTask[]>([]),
  total = ref(0),
  page = ref(1),
  size = ref(20),
  busy = ref(false),
  error = ref(''),
  fileName = ref(''),
  status = ref('')
const labels: Record<string, string> = {
  WAITING: '排队中',
  RUNNING: '生成中',
  SUCCESS: '已完成',
  FAIL: '失败',
}
let applied = { fileName: '', status: '' },
  controller: AbortController | undefined,
  poll: ReturnType<typeof setTimeout> | undefined,
  expiration: ReturnType<typeof setTimeout> | undefined,
  disposed = false
const link = ref<(ReportDownload & { taskId: string }) | null>(null),
  linkBusy = ref(''),
  linkError = ref('')
let linkController: AbortController | undefined
useWorkspaceState(() => ({ busy: !!linkBusy.value }))
function clearLink() {
  if (expiration) clearTimeout(expiration)
  link.value = null
}
function schedule() {
  if (poll) clearTimeout(poll)
  if (
    !disposed &&
    (workspacePage?.active.value ?? true) &&
    !error.value &&
    rows.value.some(row => ['WAITING', 'RUNNING'].includes(row.status))
  )
    poll = setTimeout(() => load(), 2000)
}
async function load() {
  if (!session.exportsEnabled || disposed) return
  if (poll) clearTimeout(poll)
  controller?.abort()
  const current = new AbortController()
  controller = current
  busy.value = true
  error.value = ''
  try {
    const result = await reportsApi.list(
      { pageNum: page.value, pageSize: size.value, ...applied },
      current.signal,
    )
    if (current.signal.aborted || disposed) return
    rows.value = result.rows || []
    total.value = result.total || 0
  } catch (cause) {
    if (!current.signal.aborted && !disposed) {
      rows.value = []
      total.value = 0
      error.value = cause instanceof Error ? cause.message : '加载导出任务失败'
    }
  } finally {
    if (controller === current) {
      busy.value = false
      schedule()
    }
  }
}
function invalidateLink() {
  linkController?.abort()
  linkBusy.value = ''
  clearLink()
}
function search() {
  applied = { fileName: fileName.value.trim(), status: status.value }
  page.value = 1
  invalidateLink()
  void load()
}
function paginate(change: PageChange) {
  page.value = change.page
  size.value = change.pageSize
  invalidateLink()
  void load()
}
async function generateLink(row: ReportTask) {
  if (linkBusy.value || row.status !== 'SUCCESS') return
  clearLink()
  linkError.value = ''
  linkBusy.value = row.id
  const current = new AbortController()
  linkController = current
  try {
    const result = await reportsApi.link(row.id, current.signal)
    if (current.signal.aborted || disposed) return
    link.value = { ...result, taskId: row.id }
    expiration = setTimeout(clearLink, Math.max(0, Math.min(60, result.expiresInSeconds)) * 1000)
  } catch (cause) {
    if (!current.signal.aborted && !disposed)
      linkError.value = cause instanceof Error ? cause.message : '无法获取下载链接'
  } finally {
    if (linkController === current) linkBusy.value = ''
  }
}
watch(
  () => workspacePage?.active.value ?? true,
  active => {
    if (active) void load()
    else {
      if (poll) clearTimeout(poll)
      controller?.abort()
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  disposed = true
  controller?.abort()
  linkController?.abort()
  if (poll) clearTimeout(poll)
  clearLink()
})
</script>
<template>
  <div class="page-workspace" data-export-center>
    <PageHeader
      title="导出中心"
      description="仅显示本人的任务；生成文件保存在私有 MinIO"
      list-focus
    />
    <p v-if="!session.exportsEnabled" role="alert">
      当前后台尚未启用新版导出中心，请使用已验证的新服务入口。
    </p>
    <template v-else>
      <p v-if="error" role="alert" class="text-rose-700">{{ error }}</p>
      <p v-if="linkError" role="alert" class="text-rose-700">{{ linkError }}</p>
      <p v-if="link" role="status" class="text-xs text-slate-500">
        <a
          :href="link.url"
          :download="link.fileName"
          target="_blank"
          rel="noreferrer noopener"
          class="underline"
          >下载 {{ link.fileName }}</a
        >
        · 链接60秒有效，请勿转发；过期后重新生成。
      </p>
      <section class="panel list-panel" :aria-busy="busy">
        <form class="list-toolbar" @submit.prevent="search">
          <div class="page-actions">
            <label class="flex items-center gap-2"
              ><span class="text-xs whitespace-nowrap text-slate-500">报表</span
              ><input
                v-model="fileName"
                class="field"
                maxlength="200"
                aria-label="报表或文件名"
                placeholder="报表 / 文件名" /></label
            ><label class="flex items-center gap-2"
              ><span class="text-xs whitespace-nowrap text-slate-500">状态</span
              ><select v-model="status" class="field" aria-label="导出状态">
                <option value="">全部</option>
                <option v-for="(label, key) in labels" :key="key" :value="key">{{ label }}</option>
              </select></label
            ><button class="button-secondary" :disabled="busy"><Search :size="14" />查询</button
            ><button
              type="button"
              class="button-secondary"
              :disabled="busy"
              @click="
                fileName = ''
                status = ''
                search()
              "
            >
              重置
            </button>
          </div>
          <button
            type="button"
            class="icon-button"
            aria-label="刷新导出任务"
            :disabled="busy"
            @click="load"
          >
            <RefreshCw :size="15" />
          </button>
        </form>
        <div class="table-viewport">
          <table class="data-table" :inert="busy || !!error">
            <thead>
              <tr>
                <th>报表</th>
                <th>任务编号</th>
                <th>状态</th>
                <th>文件</th>
                <th>创建时间</th>
                <th>耗时</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.id" :data-report-id="row.id">
                <td>{{ row.reportName }}</td>
                <td class="whitespace-nowrap">{{ row.reportNum }}</td>
                <td>
                  <span>{{ labels[row.status] || `历史状态：${row.status || '未知'}` }}</span>
                  <p v-if="row.status === 'FAIL'" class="text-xs text-rose-700">
                    {{ row.failureMessage || '导出失败，请重新发起。' }}
                  </p>
                </td>
                <td class="max-w-64 truncate" :title="row.fileName">{{ row.fileName || '—' }}</td>
                <td class="whitespace-nowrap">{{ row.createTime || '—' }}</td>
                <td>{{ row.tc == null ? '—' : `${(Number(row.tc) / 1000).toFixed(1)}s` }}</td>
                <td>
                  <button
                    v-if="row.status === 'SUCCESS'"
                    class="button-secondary"
                    :disabled="!!linkBusy"
                    @click="generateLink(row)"
                  >
                    <Download :size="14" />{{
                      linkBusy === row.id ? '正在授权…' : '生成下载链接'
                    }}</button
                  ><span v-else class="text-xs text-slate-500">{{
                    row.status === 'FAIL' ? '请重新发起导出' : '暂无下载文件'
                  }}</span>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="busy" role="status" class="p-8 text-center text-slate-500">正在加载导出任务…</p>
          <p v-else-if="!error && !rows.length" class="p-8 text-center text-slate-500">
            暂无符合条件的本人导出任务。
          </p>
        </div>
        <PaginationBar
          :page="page"
          :page-size="size"
          :total="total"
          :busy="busy"
          :invalid="!!error"
          @change="paginate"
        />
      </section>
      <p class="text-xs text-slate-500">
        业务功能示例导出使用提交时已应用筛选，最多10万条，不限于当前页；后台按执行时可见数据读取，不是数据库时间点快照。
      </p>
    </template>
  </div>
</template>
