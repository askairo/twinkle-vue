<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import { Pencil, Send, Check, X, RefreshCw, Trash2, FileText } from '@lucide/vue'
import { examplesApi, type Example, type ExampleAttachment } from '../api/examples'
import {
  approve as workflowApprove,
  loadApprovalSnapshot,
  type ApprovalSnapshot,
} from '../api/approval'
import {
  operationLogApi,
  BIZ_EXAMPLE_OPERATE_LOG_MODEL,
  type BizOperationLog,
} from '../api/operationLog'
import { download } from '../api/files'
import { editable, exampleStates, exampleTime } from '../features/example/model'
import { useExampleWorkspace } from '../features/example/workspace'
import ExampleWorkflowStrip from '../features/example/ExampleWorkflowStrip.vue'
import CopyButton from '../components/CopyButton.vue'
import {
  useWorkspaceRouter,
  useWorkspaceState,
  useWorkspaceLeave,
} from '../features/workspace/context'
import { useSession } from '../stores/session'
const session = useSession(),
  route = useRoute(),
  router = useWorkspaceRouter(),
  workspace = useExampleWorkspace()
const row = ref<Example>(),
  flow = ref<ApprovalSnapshot>(),
  loading = ref(false),
  acting = ref(false),
  error = ref(''),
  notice = ref('')
const tab = ref<'information' | 'records' | 'oplog'>('information'),
  approvalMode = ref(false),
  state = ref(1),
  remark = ref(''),
  formError = ref('')
const oplogs = ref<BizOperationLog[]>([]),
  oplogError = ref(''),
  oplogLoading = ref(false)
const scroll = ref<HTMLElement>(),
  approvalRemark = ref<HTMLTextAreaElement>()
const id = computed(() => String(route.params.id)),
  canEdit = computed(() => !!row.value && editable(row.value, session.user?.userId))
const records = computed(() => (flow.value?.records || []).flatMap(group => group.records || []))
const statusLabel = computed(() =>
  row.value
    ? exampleStates[row.value.approvalStatus as keyof typeof exampleStates] ||
      row.value.approvalStatus
    : '',
)
const workspaceLeave = useWorkspaceLeave()
useWorkspaceState(() => ({
  dirty: approvalMode.value && !!remark.value.trim(),
  busy: acting.value,
}))
let controller: AbortController | undefined
function closePanel() {
  void router.push({ path: '/examples', query: route.query })
}
async function load() {
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = true
  error.value = ''
  oplogError.value = ''
  row.value = undefined
  flow.value = undefined
  oplogs.value = []
  approvalMode.value = false
  try {
    const details = await examplesApi.detail(id.value, current.signal)
    if (current.signal.aborted) return
    row.value = details
    const [approval, logs] = await Promise.all([
      loadApprovalSnapshot({
        bizModel: 'biz_example',
        bizId: id.value,
        approvalStatus: details.approvalStatus,
        username: session.user?.userName,
        canApprovePerm: session.can('example:approve'),
        signal: current.signal,
      }),
      operationLogApi.list(BIZ_EXAMPLE_OPERATE_LOG_MODEL, id.value, current.signal).catch(cause => {
        if (!current.signal.aborted)
          oplogError.value = cause instanceof Error ? cause.message : '读取操作日志失败'
        return [] as BizOperationLog[]
      }),
    ])
    if (current.signal.aborted) return
    flow.value = approval
    oplogs.value = logs
  } catch (cause) {
    if (!current.signal.aborted)
      error.value = cause instanceof Error ? cause.message : '读取单据失败'
  } finally {
    if (controller === current) loading.value = false
  }
}

async function reloadOplogs() {
  if (!id.value || oplogLoading.value) return
  oplogLoading.value = true
  oplogError.value = ''
  try {
    oplogs.value = await operationLogApi.list(
      BIZ_EXAMPLE_OPERATE_LOG_MODEL,
      id.value,
      controller?.signal,
    )
  } catch (cause) {
    if (!controller?.signal.aborted)
      oplogError.value = cause instanceof Error ? cause.message : '读取操作日志失败'
  } finally {
    oplogLoading.value = false
  }
}
async function refresh() {
  if (
    approvalMode.value &&
    remark.value.trim() &&
    !window.confirm('刷新将清除尚未提交的审批意见，确认继续？')
  )
    return
  await load()
  await workspace.refresh()
}
async function submit() {
  if (acting.value || !window.confirm('确认提交两级审批？审批中资料将只读。')) return
  acting.value = true
  error.value = ''
  const current = controller
  try {
    await examplesApi.submit(id.value, current?.signal)
    notice.value = '已提交审批。'
    await load()
    await workspace.refresh()
  } catch (cause) {
    if (!current?.signal.aborted) error.value = cause instanceof Error ? cause.message : '提交失败'
  } finally {
    acting.value = false
  }
}
async function remove() {
  if (acting.value || !window.confirm('确认删除这份从未提交的草稿？联系人会一同逻辑删除。')) return
  acting.value = true
  error.value = ''
  try {
    await examplesApi.remove(id.value)
    await workspace.refresh()
    acting.value = false
    closePanel()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除失败'
  } finally {
    acting.value = false
  }
}
async function downloadFile(file: ExampleAttachment) {
  try {
    const blob = await download(file.fileId),
      url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = file.fileName
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '附件下载失败'
  }
}
async function openApproval() {
  if (!flow.value?.canApprove || acting.value) return
  approvalMode.value = true
  state.value = 1
  remark.value = ''
  formError.value = ''
  if (scroll.value) scroll.value.scrollTop = 0
  await nextTick()
  approvalRemark.value?.focus({ preventScroll: true })
}
async function approve() {
  if (acting.value || !flow.value?.currentTaskId) return
  if (state.value === 0 && !remark.value.trim()) {
    formError.value = '请填写驳回原因。'
    return
  }
  acting.value = true
  formError.value = ''
  const current = controller
  try {
    await workflowApprove(
      {
        bizModel: 'biz_example',
        bizId: id.value,
        taskId: flow.value.currentTaskId,
        state: state.value,
        remark: remark.value.trim(),
        ...(state.value === 0 ? { toTaskDefinitionKey: 'task_applicant_node' } : {}),
      },
      current?.signal,
    )
    notice.value = state.value === 1 ? '审批已通过，已刷新最新流程状态。' : '已退回申请人修改。'
    approvalMode.value = false
    await load()
    await workspace.refresh()
  } catch (cause) {
    if (!current?.signal.aborted)
      formError.value = cause instanceof Error ? cause.message : '审批失败，请刷新任务后核对'
  } finally {
    acting.value = false
  }
}
const tabs = ['information', 'records', 'oplog'] as const
const tabDomIds = {
  information: 'supplier-info-tab',
  records: 'supplier-record-tab',
  oplog: 'supplier-oplog-tab',
} as const
function tabKey(event: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const index = tabs.indexOf(tab.value)
  tab.value =
    event.key === 'Home'
      ? 'information'
      : event.key === 'End'
        ? 'oplog'
        : event.key === 'ArrowRight'
          ? tabs[(index + 1) % tabs.length]
          : tabs[(index - 1 + tabs.length) % tabs.length]
  void nextTick(() => document.getElementById(tabDomIds[tab.value])?.focus())
}
function mayLeave(to: { path: string }) {
  if (to.path === '/login' || workspaceLeave(to)) return true
  if (acting.value) return false
  return (
    !(approvalMode.value && remark.value.trim()) ||
    window.confirm('审批意见尚未提交，确认离开并放弃？')
  )
}
onBeforeRouteLeave(mayLeave)
onBeforeRouteUpdate(mayLeave)
watch(
  () => route.params.id,
  () => {
    tab.value = 'information'
    notice.value = ''
    void load()
  },
  { immediate: true },
)
onBeforeUnmount(() => controller?.abort())
</script>
<template>
  <article class="supplier-panel" :aria-busy="loading || acting">
    <header class="supplier-panel-header">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <div class="copy-field">
            <h1 tabindex="-1" data-panel-focus>{{ row?.bizExampleName || '单据详情' }}</h1>
            <CopyButton :text="row?.bizExampleName" label="名称" />
          </div>
          <span v-if="row" class="supplier-status" :data-status="row.approvalStatus">{{
            statusLabel
          }}</span>
        </div>
        <div class="supplier-header-meta">
          <span class="copy-field"
            ><span>{{ row?.bizExampleCode || '正在读取…' }}</span
            ><CopyButton :text="row?.bizExampleCode" label="单据编号"
          /></span>
          <span v-if="row">申请人：{{ row.applicantName }}</span>
          <span v-if="row?.createTime" :title="row.createTime"
            >创建：{{ exampleTime(row.createTime) }}</span
          >
        </div>
      </div>
      <div class="supplier-header-tools">
        <button
          class="supplier-icon-button"
          aria-label="刷新详情"
          :disabled="acting || loading"
          @click="refresh"
        >
          <RefreshCw :size="15" />
        </button>
        <button
          class="supplier-icon-button"
          aria-label="关闭工作窗口"
          :disabled="acting"
          @click="closePanel"
        >
          <X :size="18" />
        </button>
      </div>
    </header>
    <ExampleWorkflowStrip
      v-if="row && flow"
      :progress="flow.progress"
      :draft="row.approvalStatus === 'draft'"
    />
    <div ref="scroll" class="supplier-panel-scroll">
      <p v-if="error" role="alert" class="supplier-alert supplier-alert-error m-3">
        {{ error }} <button class="underline" @click="refresh">重新加载</button>
      </p>
      <p v-if="notice" role="status" class="supplier-alert supplier-alert-success m-3">
        {{ notice }}
      </p>
      <p v-if="loading" role="status" class="supplier-empty">正在读取单据及流程…</p>
      <div v-if="row && flow && !loading" class="detail-main">
        <form
          v-if="approvalMode && flow.canApprove"
          id="supplier-approval-form"
          aria-label="单据审批"
          class="detail-approval-sheet"
          @submit.prevent="approve"
        >
          <h2>办理当前任务</h2>
          <fieldset :disabled="acting">
            <legend class="text-xs font-medium mb-3">审批意见</legend>
            <div class="flex gap-5 text-xs">
              <label class="flex items-center gap-2"
                ><input
                  v-model="state"
                  type="radio"
                  name="supplier-decision"
                  :value="1"
                />通过</label
              >
              <label class="flex items-center gap-2"
                ><input
                  v-model="state"
                  type="radio"
                  name="supplier-decision"
                  :value="0"
                />驳回</label
              >
            </div>
            <p v-if="state === 0" class="supplier-alert supplier-alert-warning mt-3">
              退回申请人修改，重提后重新经过两级审批。
            </p>
            <label class="block mt-3"
              >{{ state === 0 ? '驳回原因（必填）' : '审批备注'
              }}<textarea
                ref="approvalRemark"
                v-model="remark"
                class="field"
                rows="4"
                maxlength="1000"
                :required="state === 0"
              />
            </label>
          </fieldset>
          <p v-if="formError" role="alert" class="supplier-alert supplier-alert-error mt-3">
            {{ formError }}
          </p>
        </form>
        <div
          role="tablist"
          aria-label="单据详情内容"
          @keydown="tabKey"
          class="status-tabs"
          style="padding-inline: 0"
        >
          <button
            id="supplier-info-tab"
            role="tab"
            :tabindex="tab === 'information' ? 0 : -1"
            :aria-selected="tab === 'information'"
            aria-controls="supplier-info-panel"
            @click="tab = 'information'"
          >
            资料
          </button>
          <button
            id="supplier-record-tab"
            role="tab"
            :tabindex="tab === 'records' ? 0 : -1"
            :aria-selected="tab === 'records'"
            aria-controls="supplier-record-panel"
            @click="tab = 'records'"
          >
            审批记录<span class="status-tab-count">{{ records.length }}</span>
          </button>
          <button
            id="supplier-oplog-tab"
            role="tab"
            :tabindex="tab === 'oplog' ? 0 : -1"
            :aria-selected="tab === 'oplog'"
            aria-controls="supplier-oplog-panel"
            @click="tab = 'oplog'"
          >
            操作日志<span class="status-tab-count">{{ oplogs.length }}</span>
          </button>
        </div>
        <div
          v-if="tab === 'information'"
          id="supplier-info-panel"
          role="tabpanel"
          aria-labelledby="supplier-info-tab"
        >
          <section class="detail-section">
            <h2 class="detail-section-title"><span>基本信息</span></h2>
            <dl class="detail-field-grid">
              <div>
                <dt>简称</dt>
                <dd>{{ row.shortName || '—' }}</dd>
              </div>
              <div>
                <dt>外部识别码</dt>
                <dd>{{ row.creditCode || '—' }}</dd>
              </div>
              <div>
                <dt>最近修改</dt>
                <dd :title="row.updateTime">{{ exampleTime(row.updateTime) }}</dd>
              </div>
              <div class="is-wide">
                <dt>地址</dt>
                <dd>{{ row.address || '—' }}</dd>
              </div>
              <div class="is-wide">
                <dt>备注</dt>
                <dd>{{ row.remark || '—' }}</dd>
              </div>
            </dl>
          </section>
          <section class="detail-section">
            <h2 class="detail-section-title">
              <span>联系人</span><span class="supplier-muted">{{ row.contacts.length }} 位</span>
            </h2>
            <p v-if="!row.contacts.length" class="detail-empty">尚未添加联系人。</p>
            <div v-else class="supplier-subtable">
              <table class="supplier-table">
                <thead>
                  <tr>
                    <th>姓名</th>
                    <th>职务</th>
                    <th>电话</th>
                    <th>邮箱</th>
                    <th>主联系人</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="contact in row.contacts" :key="contact.id">
                    <td>{{ contact.name || '—' }}</td>
                    <td>{{ contact.position || '—' }}</td>
                    <td>{{ contact.phone || '—' }}</td>
                    <td>{{ contact.email || '—' }}</td>
                    <td>{{ contact.primaryContact ? '是' : '—' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
          <section class="detail-section">
            <h2 class="detail-section-title">
              <span>附件</span
              ><span class="supplier-muted">{{ row.qualifications?.length || 0 }} 份</span>
            </h2>
            <p v-if="!row.qualifications?.length" class="detail-empty">暂无附件。</p>
            <ul v-else class="supplier-file-list">
              <li v-for="file in row.qualifications" :key="file.fileId" class="supplier-file-item">
                <FileText :size="15" class="shrink-0" /><span>{{ file.fileName }}</span
                ><button
                  v-if="session.can('example:download')"
                  class="supplier-text-button shrink-0"
                  @click="downloadFile(file)"
                >
                  下载
                </button>
              </li>
            </ul>
          </section>
        </div>
        <section
          v-else-if="tab === 'records'"
          id="supplier-record-panel"
          role="tabpanel"
          aria-labelledby="supplier-record-tab"
          class="detail-section"
        >
          <div class="supplier-subtable">
            <table v-if="records.length" class="supplier-table supplier-history-table">
              <colgroup>
                <col style="width: 120px" />
                <col style="width: 120px" />
                <col style="width: 150px" />
                <col style="width: 70px" />
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th>审批节点</th>
                  <th>审批人</th>
                  <th>审批时间</th>
                  <th>结果</th>
                  <th>审批意见 / 备注</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(record, index) in records" :key="index">
                  <td>{{ record.taskDefName || '—' }}</td>
                  <td>{{ record.approvedName || record.approvedBy || '—' }}</td>
                  <td :title="record.approvedTime">{{ exampleTime(record.approvedTime) }}</td>
                  <td>
                    <span
                      class="supplier-status"
                      :data-status="
                        Number(record.state) === 0
                          ? 'returned'
                          : Number(record.state) === 1
                            ? 'approved'
                            : 'draft'
                      "
                      >{{
                        Number(record.state) === 0
                          ? '驳回'
                          : Number(record.state) === 1
                            ? '通过'
                            : '办理'
                      }}</span
                    >
                  </td>
                  <td class="supplier-record-remark">{{ record.remark || '—' }}</td>
                </tr>
              </tbody>
            </table>
            <p v-else class="detail-empty">暂无审批记录。</p>
          </div>
        </section>
        <section
          v-else
          id="supplier-oplog-panel"
          role="tabpanel"
          aria-labelledby="supplier-oplog-tab"
          class="detail-section"
        >
          <div class="mb-3 flex items-center justify-between gap-2">
            <p class="supplier-muted m-0 text-xs">
              按业务主键回看 @EnableOperateLog 记录（bizModel：业务功能示例）。
            </p>
            <button
              class="supplier-text-button shrink-0"
              type="button"
              :disabled="oplogLoading || acting || loading"
              @click="reloadOplogs"
            >
              {{ oplogLoading ? '刷新中…' : '刷新日志' }}
            </button>
          </div>
          <p v-if="oplogError" role="alert" class="supplier-alert supplier-alert-error mb-3">
            {{ oplogError }}
            <button class="underline" type="button" @click="reloadOplogs">重试</button>
          </p>
          <div class="supplier-subtable">
            <table v-if="oplogs.length" class="supplier-table supplier-history-table">
              <colgroup>
                <col style="width: 160px" />
                <col style="width: 120px" />
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th>操作时间</th>
                  <th>操作人</th>
                  <th>操作内容</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(log, index) in oplogs" :key="index">
                  <td :title="log.operateTime">{{ exampleTime(log.operateTime) }}</td>
                  <td>{{ log.operatorName || log.operator || '—' }}</td>
                  <td class="supplier-record-remark" style="white-space: pre-wrap">
                    {{ log.content || '—' }}
                  </td>
                </tr>
              </tbody>
            </table>
            <p v-else class="detail-empty">暂无操作日志。保存或提交后可在此查看。</p>
          </div>
        </section>
      </div>
    </div>
    <footer class="supplier-panel-footer">
      <div class="panel-footer-actions supplier-panel-footer-actions">
        <template v-if="approvalMode && flow?.canApprove">
          <button class="button-secondary" :disabled="acting" @click="approvalMode = false">
            取消审批
          </button>
          <button type="submit" form="supplier-approval-form" class="button" :disabled="acting">
            {{ acting ? '正在办理…' : '确定' }}
          </button>
        </template>
        <template v-else>
          <button
            v-if="canEdit && row?.approvalStatus === 'draft' && session.can('example:remove')"
            class="button-link button-danger"
            :disabled="acting || loading"
            @click="remove"
          >
            <Trash2 :size="14" />删除草稿
          </button>
          <RouterLink
            v-if="canEdit && session.can('example:edit')"
            :to="{ path: `/examples/${id}/edit`, query: route.query }"
            class="button-secondary"
            ><Pencil :size="14" />编辑</RouterLink
          >
          <button
            v-if="canEdit && session.can('example:submit')"
            class="button"
            :disabled="acting || loading"
            @click="submit"
          >
            <Send :size="14" />{{ row?.approvalStatus === 'returned' ? '重新提交' : '提交审批' }}
          </button>
          <button
            v-if="flow?.canApprove"
            class="button"
            :disabled="acting || loading"
            @click="openApproval"
          >
            <Check :size="14" />审批
          </button>
          <button class="button-secondary" :disabled="acting" @click="closePanel">关闭</button>
        </template>
      </div>
    </footer>
  </article>
</template>
