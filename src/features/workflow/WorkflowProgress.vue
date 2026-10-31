<script setup lang="ts">
import { computed } from 'vue'
import { Check, ChevronRight, Minus } from '@lucide/vue'
import { orderedProgress, progressLabel, progressState } from './progress'
import type { WorkflowStep } from '../../api/workflowProgress'
const props = withDefaults(defineProps<{ steps: readonly WorkflowStep[]; planned?: boolean }>(), {
  planned: false,
})
const nodes = computed(() => orderedProgress(props.steps))
</script>
<template>
  <div class="workflow-progress" aria-label="审批节点进度">
    <p v-if="planned" class="workflow-plan-note">尚未提交 · 以下为流程计划</p>
    <ol v-if="nodes.length" class="workflow-progress-track">
      <li
        v-for="(step, index) in nodes"
        :key="`${step.taskDefKey}-${index}`"
        class="workflow-progress-item"
        :data-state="progressState(step.flowStatus)"
        :data-node-key="step.taskDefKey"
        :aria-current="progressState(step.flowStatus) === 'current' ? 'step' : undefined"
      >
        <div class="workflow-progress-node">
          <span class="workflow-progress-dot" aria-hidden="true"
            ><Check v-if="progressState(step.flowStatus) === 'done'" :size="12" /><Minus
              v-else-if="progressState(step.flowStatus) === 'skipped'"
              :size="12"
            /><span v-else>{{ index + 1 }}</span></span
          >
          <div class="workflow-progress-content">
            <strong class="workflow-progress-name">{{
              step.taskDefName || step.taskDefKey || '未命名节点'
            }}</strong>
            <div class="workflow-progress-meta">
              <span class="workflow-progress-state">{{
                planned ? '未提交' : progressLabel(step.flowStatus)
              }}</span
              ><span
                v-if="!planned && (step.approveName || step.approveBy)"
                class="workflow-progress-person"
                :title="step.approveName || step.approveBy"
                >{{ step.approveName || step.approveBy }}</span
              >
            </div>
            <time
              v-if="!planned && progressState(step.flowStatus) === 'done' && step.approvedTime"
              class="workflow-progress-time"
              :title="step.approvedTime"
              >{{ step.approvedTime }}</time
            >
          </div>
        </div>
        <ChevronRight
          v-if="index < nodes.length - 1"
          class="workflow-progress-arrow"
          :size="16"
          aria-hidden="true"
        />
      </li>
    </ol>
    <p v-else class="workflow-progress-empty">暂无节点进度数据。</p>
  </div>
</template>
