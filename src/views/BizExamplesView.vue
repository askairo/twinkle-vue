<script setup lang="ts">
import { nextTick, onBeforeUnmount, provide, ref, watch } from 'vue'
import { onBeforeRouteUpdate, useRoute } from 'vue-router'
import { Plus, RefreshCw, Search, Download } from '@lucide/vue'
import { bizExamplesApi, type BizExample } from '../api/bizExamples'
import { bizExampleStates, editable, bizExampleTime } from '../features/bizexample/model'
import { bizExampleWorkspaceKey } from '../features/bizexample/workspace'
import BizExampleDrawer from '../features/bizexample/BizExampleDrawer.vue'
import CopyButton from '../components/CopyButton.vue'
import PaginationBar from '../components/PaginationBar.vue'
import PageHeader from '../components/PageHeader.vue'
import { workspace } from '../features/workspace/runtime'
import { todoHandoff, consumeTodo } from '../features/workbench/model'
import {
  useWorkspacePage,
  useWorkspaceRouter,
  useWorkspaceState,
} from '../features/workspace/context'
import { appliedExportQuery } from '../features/bizexample/export'
import { isPageSize, type PageChange } from '../components/pagination'
import '../features/bizexample/bizexample.css'
import { useSession } from '../stores/session'
const route = useRoute(),
  router = useWorkspaceRouter(),
  session = useSession()
const ownerPage = useWorkspacePage(),
  people = ref<string[]>()
const rows = ref<BizExample[]>([]),
  total = ref(0),
  counts = ref<Record<string, number>>({})
const busy = ref(false),
  error = ref(''),
  keyword = ref(''),
  status = ref(''),
  page = ref(1),
  pageSize = ref(30)
const tableViewport = ref<HTMLElement>(),
  drawer = ref<InstanceType<typeof BizExampleDrawer>>()
const exporting = ref(false),
  exportNotice = ref(''),
  exportError = ref('')
let exportController: AbortController | undefined,
  disposed = false
useWorkspaceState(() => ({ busy: exporting.value }))
async function exportBizExamples() {
  if (exporting.value || !session.exportsEnabled) return
  exporting.value = true
  exportError.value = ''
  exportNotice.value = ''
  const current = new AbortController()
  exportController = current
  try {
    const id = await bizExamplesApi.export(
      appliedExportQuery(route.query, people.value),
      current.signal,
    )
    if (!disposed && !current.signal.aborted)
      exportNotice.value = `导出任务 ${id} 已创建，正在后台生成。`
  } catch (cause) {
    if (!disposed && !current.signal.aborted)
      exportError.value =
        (cause instanceof Error ? cause.message : '导出提交失败') +
        ' 如请求结果不明，请先到导出中心查看，避免重复提交。'
  } finally {
    if (exportController === current) exporting.value = false
  }
}
// Child leave checks precede this retained parent's update guard.
onBeforeRouteUpdate(async (to, from) => {
  if (to.path === '/biz-examples' && from.path !== '/biz-examples') await drawer.value?.close()
})
let controller: AbortController | undefined
function readQuery() {
  keyword.value = typeof route.query.q === 'string' ? route.query.q : ''
  status.value =
    typeof route.query.status === 'string' && Object.hasOwn(bizExampleStates, route.query.status)
      ? route.query.status
      : route.query.todo === 'approve'
        ? 'in_review'
        : route.query.todo === 'resubmit'
          ? 'returned'
          : ''
  people.value = route.query.todo ? [String(session.user?.userId)] : undefined
  const inputPage = Number(route.query.page)
  page.value = Number.isSafeInteger(inputPage) && inputPage > 0 ? inputPage : 1
  const inputSize = Number(route.query.size)
  pageSize.value = isPageSize(inputSize) ? inputSize : 30
}
async function load(resetScroll = false) {
  if (!session.can('bizExample:list')) return
  controller?.abort()
  const current = new AbortController()
  controller = current
  busy.value = true
  error.value = ''
  readQuery()
  try {
    const query = {
      keyword: keyword.value,
      status: status.value,
      pageNum: page.value,
      pageSize: pageSize.value,
      ...(route.query.todo ? { todo: String(route.query.todo), personParam: people.value } : {}),
    }
    const [list, tabs] = await Promise.all([
      bizExamplesApi.list(query, current.signal),
      bizExamplesApi.counts(query, current.signal),
    ])
    if (current.signal.aborted) return
    rows.value = list.rows || []
    total.value = list.total || 0
    counts.value = Object.fromEntries(tabs.map(tab => [tab.status, tab.count]))
    if (resetScroll) {
      await nextTick()
      if (tableViewport.value) tableViewport.value.scrollTop = 0
    }
  } catch (cause) {
    if (!current.signal.aborted) {
      rows.value = []
      counts.value = {}
      total.value = 0
      error.value = cause instanceof Error ? cause.message : '加载业务单据失败'
    }
  } finally {
    if (controller === current) busy.value = false
  }
}
function filter(
  nextStatus = status.value,
  nextPage = 1,
  nextSize = pageSize.value,
  nextKeyword = keyword.value,
) {
  const target = {
    path: '/biz-examples',
    query: {
      ...(route.query.todo ? { todo: route.query.todo, from: 'workbench' } : {}),
      ...(nextKeyword.trim() ? { q: nextKeyword.trim() } : {}),
      ...(nextStatus ? { status: nextStatus } : {}),
      ...(nextPage > 1 ? { page: String(nextPage) } : {}),
      ...(nextSize !== 30 ? { size: String(nextSize) } : {}),
    },
  }
  if (router.resolve(target).fullPath === route.fullPath) void load(true)
  else void router.replace(target)
}
function paginate(value: PageChange) {
  filter(
    status.value,
    value.page,
    value.pageSize,
    typeof route.query.q === 'string' ? route.query.q : '',
  )
}
provide(bizExampleWorkspaceKey, { refresh: () => load(false) })
// Only query changes reload the list. Opening/closing a child drawer retains rows and scroll.
watch(
  () => [todoHandoff.value?.nonce, ownerPage?.active.value],
  () => {
    if ((ownerPage?.active.value ?? true) && route.path === '/biz-examples') {
      const handoff = consumeTodo('bizExample', String(session.user?.userId), workspace.epoch.value)
      if (handoff) {
        people.value = handoff.personParam
        void load(true)
      }
    }
  },
  { immediate: true },
)
watch(
  () =>
    JSON.stringify([
      route.query.q,
      route.query.status,
      route.query.page,
      route.query.size,
      route.query.todo,
    ]),
  () => load(true),
  { immediate: true },
)
onBeforeUnmount(() => {
  disposed = true
  controller?.abort()
  exportController?.abort()
})
</script>
<template>
  <div class="page-workspace bizexample-workspace" data-bizexample-workspace>
    <p
      v-if="!session.can('bizExample:list')"
      role="alert"
      class="supplier-alert supplier-alert-error"
    >
      暂无列表权限，请联系管理员。
    </p>
    <template v-else>
      <PageHeader
        title="业务功能示例"
        description="主从单据样例：档案、编辑与流程办理"
        list-focus
      />
      <p v-if="route.query.todo" class="text-xs text-slate-500">
        工作台 · {{ route.query.todo === 'approve' ? '我的待审批' : '我的待修改' }}
        <button class="button-link" @click="router.replace('/biz-examples')">退出待办筛选</button>
      </p>
      <p v-if="error" role="alert" class="supplier-alert supplier-alert-error">{{ error }}</p>
      <p v-if="exportError" role="alert" class="supplier-alert supplier-alert-error">
        {{ exportError }}
      </p>
      <p v-if="exportNotice" role="status" class="text-xs text-slate-500">
        {{ exportNotice }} <RouterLink to="/exports" class="underline">前往导出中心</RouterLink>
      </p>
      <section class="supplier-list-panel" :aria-busy="busy">
        <nav aria-label="单据状态" class="status-tabs">
          <button
            v-for="[key, label] in [['', '全部'], ...Object.entries(bizExampleStates)]"
            :key="key"
            :aria-current="status === key ? 'page' : undefined"
            @click="filter(key)"
          >
            {{ label
            }}<span v-if="!error && !busy" class="status-tab-count">{{
              key ? counts[key] || 0 : Object.values(counts).reduce((a, b) => a + b, 0)
            }}</span>
          </button>
        </nav>
        <form class="list-toolbar" @submit.prevent="filter()">
          <div class="page-actions">
            <label
              ><span class="text-xs whitespace-nowrap text-slate-500">单据</span
              ><input
                v-model="keyword"
                class="field"
                maxlength="200"
                aria-label="名称、编号或外部识别码"
                placeholder="名称 / 编号 / 外部识别码" /></label
            ><button class="button-secondary" :disabled="busy"><Search :size="14" />查询</button
            ><button
              type="button"
              class="button-secondary"
              :disabled="busy"
              @click="
                keyword = ''
                filter('', 1)
              "
            >
              重置
            </button>
          </div>
        </form>
        <div class="list-toolbar">
          <div class="page-actions">
            <RouterLink
              v-if="session.can('bizExample:add')"
              class="button"
              :to="{ path: '/biz-examples/new', query: route.query }"
              ><Plus :size="14" />新建</RouterLink
            ><span v-else class="supplier-muted">业务单据列表</span>
          </div>
          <div class="page-actions">
            <button
              v-if="session.exportsEnabled && session.can('bizExample:query')"
              type="button"
              class="button-secondary"
              :disabled="busy || exporting"
              title="按已应用筛选导出全部可见记录，非当前页；最多10万条"
              @click="exportBizExamples"
            >
              <Download :size="14" />{{ exporting ? '正在提交…' : '导出' }}</button
            ><span class="supplier-muted hidden sm:inline">{{
              busy ? '正在更新…' : `共 ${total} 条`
            }}</span
            ><button
              type="button"
              class="supplier-icon-button"
              aria-label="刷新列表"
              :disabled="busy"
              @click="load(false)"
            >
              <RefreshCw :size="14" />
            </button>
          </div>
        </div>
        <div ref="tableViewport" class="supplier-table-wrap" data-supplier-table-scroll>
          <table class="supplier-table supplier-main-table" :inert="busy || !!error">
            <colgroup>
              <col style="width: 48px" />
              <col style="width: 142px" />
              <col style="width: 230px" />
              <col style="width: 125px" />
              <col style="width: 180px" />
              <col style="width: 92px" />
              <col style="width: 115px" />
              <col style="width: 166px" />
              <col style="width: 110px" />
            </colgroup>
            <thead>
              <tr>
                <th>#</th>
                <th>单据编号</th>
                <th>名称</th>
                <th>简称</th>
                <th>外部识别码</th>
                <th>状态</th>
                <th>申请人</th>
                <th>创建时间</th>
                <th class="supplier-fixed-action">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in rows" :key="row.id">
                <td>{{ (page - 1) * pageSize + index + 1 }}</td>
                <td>
                  <div class="copy-field">
                    <RouterLink
                      :to="{ path: `/biz-examples/${row.id}`, query: route.query }"
                      class="supplier-text-button supplier-cell-text"
                      >{{ row.bizExampleCode }}</RouterLink
                    ><CopyButton :text="row.bizExampleCode" label="单据编号" />
                  </div>
                </td>
                <td>
                  <div class="copy-field">
                    <RouterLink
                      :to="{ path: `/biz-examples/${row.id}`, query: route.query }"
                      class="supplier-text-button supplier-cell-text"
                      :title="row.bizExampleName"
                      >{{ row.bizExampleName }}</RouterLink
                    ><CopyButton :text="row.bizExampleName" label="名称" />
                  </div>
                </td>
                <td>
                  <span class="supplier-cell-text" :title="row.shortName">{{
                    row.shortName || '—'
                  }}</span>
                </td>
                <td>
                  <span class="supplier-cell-text" :title="row.creditCode">{{
                    row.creditCode || '—'
                  }}</span>
                </td>
                <td>
                  <span class="supplier-status" :data-status="row.approvalStatus">{{
                    bizExampleStates[row.approvalStatus as keyof typeof bizExampleStates] ||
                    row.approvalStatus
                  }}</span>
                </td>
                <td>
                  <span class="supplier-cell-text">{{ row.applicantName }}</span>
                </td>
                <td>
                  <time
                    class="whitespace-nowrap"
                    :datetime="row.createTime"
                    :title="row.createTime"
                    >{{ bizExampleTime(row.createTime) }}</time
                  >
                </td>
                <td class="supplier-fixed-action">
                  <div class="flex gap-3">
                    <RouterLink
                      :to="{ path: `/biz-examples/${row.id}`, query: route.query }"
                      class="supplier-text-button"
                      >详情</RouterLink
                    ><RouterLink
                      v-if="editable(row, session.user?.userId) && session.can('bizExample:edit')"
                      :to="{ path: `/biz-examples/${row.id}/edit`, query: route.query }"
                      class="supplier-text-button"
                      >编辑</RouterLink
                    >
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-if="!rows.length && !busy && !error" class="supplier-empty">
            暂无符合条件的单据，可调整筛选或新增草稿。
          </p>
          <div v-if="busy" role="status" class="supplier-loading">正在加载…</div>
        </div>
        <PaginationBar
          :page="page"
          :page-size="pageSize"
          :total="total"
          :busy="busy"
          :invalid="!!error"
          @change="paginate"
        />
      </section>
    </template>
  </div>
  <RouterView v-slot="{ Component }"
    ><BizExampleDrawer v-if="Component" ref="drawer"><component :is="Component" /></BizExampleDrawer
  ></RouterView>
</template>
