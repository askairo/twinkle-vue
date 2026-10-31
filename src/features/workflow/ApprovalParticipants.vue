<script setup lang="ts">
import {
  approvalModeLabels,
  participantStatusLabels,
  type ApprovalParticipant,
} from '../../api/approval'
defineProps<{ tasks: ApprovalParticipant[] }>()
</script>
<template>
  <div v-if="tasks.length" class="mt-7 overflow-x-auto border-t border-slate-100 pt-5">
    <h3 class="text-sm font-semibold">各轮审批人员</h3>
    <p class="mt-2 text-xs text-slate-500">
      会审全员通过，或审任一通过；任一驳回整轮退回。取消不是通过或跳过，重进后为新轮。
    </p>
    <table class="mt-3 w-full whitespace-nowrap text-left text-xs">
      <thead>
        <tr>
          <th class="p-2">节点 / 方式</th>
          <th class="p-2">轮次</th>
          <th class="p-2">审批人</th>
          <th class="p-2">结果</th>
          <th class="p-2">说明</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="task in tasks" :key="task.taskId" class="border-t border-slate-100">
          <td class="p-2">
            {{ task.nodeName }} · {{ approvalModeLabels[task.mode] || task.mode }}
          </td>
          <td class="p-2 font-mono" :title="task.roundId">{{ task.roundId.slice(0, 8) }}</td>
          <td class="p-2">{{ task.assignee }}</td>
          <td class="p-2">{{ participantStatusLabels[task.status] || task.status }}</td>
          <td class="p-2">{{ task.remark || task.reason || '—' }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
