<script setup lang="ts">
import { computed } from 'vue'
import type { BizExampleStep } from '../../api/bizExamples'
import { TASK_APPLY_NODE } from '../../api/workflowConstants'
import WorkflowProgress from '../workflow/WorkflowProgress.vue'
import { plannedProgress } from '../workflow/progress'
const props=defineProps<{ progress: BizExampleStep[]; draft: boolean; recordCount: number }>()
defineEmits<{ records: [] }>()
// Fixed supplier template only; these are planned nodes, never fabricated engine results.
const plan=plannedProgress([{key:TASK_APPLY_NODE,name:'填写业务资料'},{key:'task_biz_example_review',name:'资料审核'},{key:'task_biz_example_approve',name:'审批复核'}])
const steps=computed(()=>props.draft ? plan : props.progress)
</script>
<template>
  <section class="supplier-flow-strip" aria-label="审批进度"><WorkflowProgress :steps="steps" :planned="draft"/><button type="button" class="supplier-text-button shrink-0" @click="$emit('records')">审批记录 <span class="supplier-count">{{ recordCount }}</span></button></section>
</template>
