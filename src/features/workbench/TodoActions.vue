<script setup lang="ts">
import { CheckCheck, CornerUpLeft, ArrowRight, Building2 } from '@lucide/vue'
import type { TodoGroup, BusinessType, TodoAction } from '../../api/workbench'
import { businessLabels, actionLabels } from './model'
defineProps<{ groups: TodoGroup[]; compact?: boolean }>()
const emit = defineEmits<{ navigate: [type: BusinessType, action: TodoAction] }>()
</script>
<template>
  <div class="todo-groups" :class="{ 'is-compact': compact }">
    <section
      v-for="group in groups"
      :key="group.businessType"
      class="todo-group"
      :data-todo-business="group.businessType"
    >
      <h2 class="todo-business">
        <component :is="Building2" :size="15" />{{ businessLabels[group.businessType] }}
      </h2>
      <button
        v-for="item in group.actions"
        :key="item.action"
        type="button"
        class="todo-action"
        :data-todo-action="`${group.businessType}:${item.action}`"
        :aria-label="`${businessLabels[group.businessType]} ${actionLabels[item.action]} ${item.count}项`"
        @click="emit('navigate', group.businessType, item.action)"
      >
        <component
          :is="item.action === 'approve' ? CheckCheck : CornerUpLeft"
          :size="18"
          class="todo-action-icon"
        /><span class="todo-action-copy"
          ><strong>{{ actionLabels[item.action] }}</strong
          ><small v-if="!compact">{{
            item.action === 'approve' ? '进入本人待审批列表' : '修改资料后重新提交'
          }}</small></span
        ><span class="todo-action-count">{{ item.count }}<small>项</small></span
        ><ArrowRight :size="16" class="todo-action-arrow" />
      </button>
    </section>
  </div>
</template>
