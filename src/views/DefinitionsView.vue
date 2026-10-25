<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import { UploadCloud, RefreshCw, PenTool } from '@lucide/vue'
import { request } from '../api/client'
import type { Definition } from '../api/definitions'
import { useSession } from '../stores/session'
import PaginationBar from '../components/PaginationBar.vue'
import PageHeader from '../components/PageHeader.vue'
import { useWorkspaceState } from '../features/workspace/context'
import type { PageChange } from '../components/pagination'
const DesignerWorkspace = defineAsyncComponent(() => import('../features/designer/DesignerWorkspace.vue'))
const session = useSession(), allowed = computed(() => session.can('activiti:definition:manage'))
const rows = ref<Definition[]>([]), file = ref<File>(), busy = ref(false), error = ref(''), notice = ref('')
const page = ref(1), pageSize = ref(10), total = ref(0)
let listController: AbortController | undefined
useWorkspaceState(()=>({busy:busy.value,dirty:!!file.value}))
const designer = ref<{ definition?: Definition; readOnly?: boolean; restore?: boolean }>(), generation = ref(0)
async function load() {
  if (!allowed.value) return
  listController?.abort(); const current = new AbortController(); listController = current
  busy.value = true; error.value = ''
  try {
    const result = await request<Definition>('/processDefinition/list', { query: { pageNum: page.value, pageSize: pageSize.value }, signal: current.signal })
    if (current.signal.aborted) return
    rows.value = result.rows || []; total.value = result.total ?? rows.value.length
  } catch (cause) { if (!current.signal.aborted) { rows.value = []; total.value = 0; error.value = cause instanceof Error ? cause.message : '查询失败' } }
  finally { if (listController === current) busy.value = false }
}
function paginate(value: PageChange) { page.value = value.page; pageSize.value = value.pageSize; void load() }
function open(definition?: Definition, readOnly = false, restore = false) { generation.value++; designer.value = { definition, readOnly, restore } }
async function deployed() { file.value=undefined;designer.value = undefined; notice.value = '流程新版本已部署。旧实例仍保留原定义。'; page.value = 1; await load() }
async function deployFile() {
  if (!file.value || !window.confirm('确认部署此可信 BPMN？相同流程 key 将产生新版本，旧实例保留原定义。')) return
  busy.value = true; error.value = ''; notice.value = ''
  try { const body = new FormData(); body.append('file', file.value); await request('/processDefinition/uploadStreamAndDeployment', { method: 'POST', body }); await deployed() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '部署失败' }
  finally { busy.value = false }
}
onMounted(load)
onBeforeUnmount(() => listController?.abort())
</script>
<template>
  <section v-if="!allowed" class="panel p-10 text-center">当前账号没有流程定义管理权限。</section>
  <section v-else class="page-workspace page-scroll"><PageHeader title="流程定义" description="可视化编辑、版本部署与本机草稿"/><p v-if="error" role="alert" class="mt-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{{ error }}</p><p v-if="notice" role="status" class="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{{ notice }}</p>
    <template v-if="!designer"><div class="page-actions"><button class="button" @click="open()"><PenTool :size="16" />绘制流程</button><button class="button-secondary" @click="open(undefined, false, true)">恢复本机草稿</button><button class="icon-button" aria-label="刷新流程定义" :disabled="busy" @click="load"><RefreshCw :size="16" /></button></div>
    <details class="panel content-panel"><summary class="cursor-pointer text-sm text-slate-500">高级入口：直接导入并部署可信 BPMN 文件</summary><form class="mt-4 flex flex-wrap items-center gap-4" @submit.prevent="deployFile"><label class="min-w-40 flex-1 text-sm"><span class="sr-only">BPMN 流程文件</span><input type="file" accept=".bpmn,.xml" class="field" required :disabled="busy" @change="file = ($event.target as HTMLInputElement).files?.[0]" /></label><button class="button" :disabled="busy || !file"><UploadCloud :size="16" />部署新版本</button></form></details>
    <div class="panel list-panel"><p v-if="busy" class="flex-1 p-10 text-center text-sm text-slate-400">正在处理…</p><div v-else-if="rows.length" class="table-viewport"><table class="data-table whitespace-nowrap"><thead class="bg-slate-50 text-xs text-slate-400"><tr><th class="px-5 py-4">流程名称</th><th class="px-5 py-4">Key</th><th class="px-5 py-4">版本</th><th class="px-5 py-4">状态</th><th class="px-5 py-4">部署时间</th><th class="px-5 py-4">操作</th></tr></thead><tbody class="divide-y divide-slate-100"><tr v-for="row in rows" :key="row.id"><td class="px-5 py-4 font-medium">{{ row.name }}</td><td class="px-5 py-4 font-mono text-xs text-slate-500">{{ row.key }}</td><td class="px-5 py-4">v{{ row.version }}</td><td class="px-5 py-4">{{ row.suspendState === 1 ? '启用' : '挂起' }}</td><td class="px-5 py-4 text-slate-400">{{ row.deploymentTime }}</td><td class="space-x-2 px-5 py-4"><button class="button-secondary" @click="open(row, true)">查看</button><button class="button-secondary" @click="open(row)">编辑为新版本</button></td></tr></tbody></table></div><p v-else class="flex-1 p-10 text-center text-sm text-slate-400">暂无流程定义。</p><PaginationBar :page="page" :page-size="pageSize" :total="total" :busy="busy" :invalid="!!error" @change="paginate"/></div></template>
    <DesignerWorkspace v-if="designer" :key="generation" v-bind="designer" @close="designer = undefined" @deployed="deployed" />
  </section>
</template>
