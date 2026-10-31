<script setup lang="ts">
import { watch } from 'vue'
import { RefreshCw, CheckCheck } from '@lucide/vue'
import PageHeader from '../components/PageHeader.vue'
import TodoActions from '../features/workbench/TodoActions.vue'
import { useTodos } from '../stores/todos'
import { useTodoNavigation } from '../features/workbench/navigation'
import { useWorkspacePage } from '../features/workspace/context'
const todos = useTodos(),
  navigate = useTodoNavigation(),
  page = useWorkspacePage()
watch(
  () => page?.active.value ?? true,
  active => {
    if (active) void todos.refresh(true)
  },
  { immediate: true },
)
</script>
<template>
  <div class="page-workspace" data-personal-workbench>
    <PageHeader title="待我处理" list-focus />
    <header class="todo-heading">
      <div>
        <h2>待我处理</h2>
        <p>下一步做什么，在这里一目了然。</p>
      </div>
      <button class="button-secondary" :disabled="todos.busy" @click="todos.refresh(true)">
        <RefreshCw :size="14" />刷新
      </button>
    </header>
    <section class="panel todo-panel" :aria-busy="todos.busy">
      <div class="todo-meta">
        <span>{{
          todos.error
            ? '读取未完成'
            : !todos.data
              ? '正在读取…'
              : `${todos.groups.length}个业务有待办`
        }}</span
        ><span>仅本人</span>
      </div>
      <p v-if="todos.error" class="todo-state" role="alert">
        {{ todos.error }}
        <button class="button-secondary" @click="todos.refresh(true)">重试</button>
      </p>
      <p v-else-if="!todos.data" class="todo-state" role="status">正在读取待办…</p>
      <TodoActions v-else-if="todos.groups.length" :groups="todos.groups" @navigate="navigate" />
      <div v-else class="todo-state">
        <CheckCheck :size="25" />
        <p>当前没有需要你处理的事项。</p>
      </div>
      <p class="todo-footnote">每项显示相关单据数，点击整行进入对应业务列表。</p>
    </section>
  </div>
</template>
