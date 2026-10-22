<script setup lang="ts">
import { ref } from 'vue'
import { Workflow, Search } from '@lucide/vue'
import { request } from '../api/client'
const bizModel = ref('')
const bizId = ref('')
const records = ref<unknown[]>([])
const error = ref('')
const busy = ref(false)
const searched = ref(false)
async function load() {
  busy.value = true; error.value = ''; searched.value = true; records.value = []
  try {
    const result = await request('/activiti/workflow/approval/record', { query: { bizModel: bizModel.value.trim(), bizId: bizId.value } })
    records.value = result.rows || (Array.isArray(result.data) ? result.data : [])
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '查询失败' }
  finally { busy.value = false }
}
</script>
<template>
  <p class="eyebrow">WORKFLOW</p><h1 class="mt-3 text-3xl font-semibold">审批查询</h1><p class="mt-3 text-sm leading-7 text-slate-500">统一查看业务审批记录。表达式跳过、退回上一节点和指定历史节点驳回由后端流程引擎执行。</p>
  <section class="panel mt-8 p-6"><form class="flex flex-wrap items-end gap-4" @submit.prevent="load"><div class="min-w-48 flex-1"><label for="model" class="mb-2 block text-xs text-slate-500">业务模型</label><input id="model" v-model="bizModel" class="field" required maxlength="100" placeholder="输入业务模型标识" /></div><div class="min-w-40 flex-1"><label for="biz-id" class="mb-2 block text-xs text-slate-500">业务 ID</label><input id="biz-id" v-model="bizId" class="field" type="text" inputmode="numeric" pattern="[0-9]+" required placeholder="输入单据 ID" /></div><button class="button" :disabled="busy"><Search :size="16" />{{ busy ? '查询中…' : '查询记录' }}</button></form></section>
  <section class="panel mt-5 p-8" aria-live="polite"><p v-if="error" role="alert" class="text-sm text-rose-600">{{ error }}</p><div v-else-if="!records.length" class="py-8 text-center"><Workflow class="mx-auto mb-4 text-indigo-300" :size="34" /><p class="text-sm text-slate-500">{{ busy ? '正在加载审批记录…' : searched ? '暂无审批记录。' : '输入业务模型和单据 ID，查看真实审批历史。' }}</p></div><div v-else class="space-y-4"><article v-for="(record, index) in records" :key="index" class="rounded-xl border border-slate-200 p-4"><h2 class="mb-3 text-xs font-semibold text-indigo-600">审批记录 {{ index + 1 }}</h2><pre class="overflow-auto text-xs leading-6 whitespace-pre-wrap break-all text-slate-600">{{ JSON.stringify(record, null, 2) }}</pre></article></div><p class="mt-6 border-t border-slate-100 pt-4 text-xs leading-6 text-slate-400">审批操作与流程图将在通用申请示例完成联调后接入。这里不会对未知流程展示不可验证的审批按钮。</p></section>
</template>
