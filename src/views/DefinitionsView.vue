<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { UploadCloud, RefreshCw } from '@lucide/vue'
import { request } from '../api/client'
import { useSession } from '../stores/session'
interface Definition { id: string; name: string; key: string; version: number; deploymentTime: string; suspendState: number }
const session = useSession()
const allowed = session.can('activiti:definition:manage')
const rows = ref<Definition[]>([])
const file = ref<File>()
const busy = ref(false)
const error = ref('')
const notice = ref('')
async function load() {
  if (!allowed) return
  busy.value = true; error.value = ''
  try { rows.value = (await request<Definition>('/processDefinition/list', { query: { pageNum: 1, pageSize: 100 } })).rows || [] }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '查询失败' }
  finally { busy.value = false }
}
async function deploy() {
  if (!file.value || !window.confirm('确认部署此 BPMN？相同流程 key 将产生新版本，现有实例保留原定义。请只部署可信流程。')) return
  busy.value = true; error.value = ''; notice.value = ''
  try { const body = new FormData(); body.append('file', file.value); await request('/processDefinition/uploadStreamAndDeployment', { method: 'POST', body }); notice.value = '流程已部署。'; await load() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '部署失败' }
  finally { busy.value = false }
}
onMounted(load)
</script>
<template>
  <section v-if="!allowed" class="panel p-10 text-center">当前账号没有流程定义管理权限。</section>
  <section v-else><p class="eyebrow">ACTIVITI / DEFINITIONS</p><h1 class="mt-3 text-3xl font-semibold">流程定义</h1><p class="mt-3 text-sm leading-7 text-slate-500">查看真实引擎定义，导入经过审核、包含 DI 布局的 BPMN。此权限仅授予可信管理员。</p><p v-if="error" role="alert" class="mt-5 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{{ error }}</p><p v-if="notice" role="status" class="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{{ notice }}</p>
    <form class="panel mt-7 flex flex-wrap items-center gap-4 p-6" @submit.prevent="deploy"><label class="min-w-40 flex-1 text-sm"><span class="sr-only">BPMN 流程文件</span><input type="file" accept=".bpmn,.xml" class="field" required :disabled="busy" @change="file = ($event.target as HTMLInputElement).files?.[0]" /></label><button class="button" :disabled="busy || !file"><UploadCloud :size="16" />部署新版本</button><button type="button" class="button-secondary" aria-label="刷新流程定义" :disabled="busy" @click="load"><RefreshCw :size="16" /></button></form>
    <div class="panel mt-5 overflow-hidden"><p v-if="busy" class="p-10 text-center text-sm text-slate-400">正在处理…</p><div v-else-if="rows.length" class="overflow-x-auto"><table class="w-full whitespace-nowrap text-left text-sm"><thead class="bg-slate-50 text-xs text-slate-400"><tr><th class="px-5 py-4">流程名称</th><th class="px-5 py-4">Key</th><th class="px-5 py-4">版本</th><th class="px-5 py-4">状态</th><th class="px-5 py-4">部署时间</th></tr></thead><tbody class="divide-y divide-slate-100"><tr v-for="row in rows" :key="row.id"><td class="px-5 py-4 font-medium">{{ row.name }}</td><td class="px-5 py-4 font-mono text-xs text-slate-500">{{ row.key }}</td><td class="px-5 py-4">v{{ row.version }}</td><td class="px-5 py-4">{{ row.suspendState === 1 ? '启用' : '挂起' }}</td><td class="px-5 py-4 text-slate-400">{{ row.deploymentTime }}</td></tr></tbody></table></div><p v-else class="p-10 text-center text-sm text-slate-400">暂无流程定义。</p></div>
  </section>
</template>
