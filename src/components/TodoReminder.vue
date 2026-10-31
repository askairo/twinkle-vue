<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Bell, RefreshCw, ArrowUpRight, X } from '@lucide/vue'
import { useTodos } from '../stores/todos'
import { todoBadge } from '../features/workbench/model'
import TodoActions from '../features/workbench/TodoActions.vue'
import { useTodoNavigation } from '../features/workbench/navigation'
import type { BusinessType, TodoAction } from '../api/workbench'
const todos = useTodos(),
  navigate = useTodoNavigation(),
  route = useRoute(),
  router = useRouter(),
  opened = ref(false),
  root = ref<HTMLElement>(),
  trigger = ref<HTMLButtonElement>(),
  heading = ref<HTMLElement>()
const badge = computed(() => todoBadge(todos.total))
const label = computed(() =>
  todos.error
    ? '待办提醒，读取失败'
    : todos.total !== undefined
      ? `待办提醒，${todos.total}条待处理单据`
      : todos.hasTodos
        ? '待办提醒，有待办'
        : '待办提醒',
)
function close(focus = false) {
  opened.value = false
  if (focus) trigger.value?.focus()
}
async function toggle() {
  if (opened.value) {
    close(true)
    return
  }
  opened.value = true
  void todos.refresh()
  await nextTick()
  heading.value?.focus()
}
async function go(type: BusinessType, action: TodoAction) {
  if (await navigate(type, action)) close(false)
}
async function home() {
  await router.push('/')
  close(false)
}
function outside(event: PointerEvent) {
  if (opened.value && event.target instanceof Node && !root.value?.contains(event.target))
    close(false)
}
function escape(event: KeyboardEvent) {
  if (opened.value && event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close(true)
  }
}
function focusOut(event: FocusEvent) {
  if (opened.value && event.target instanceof Node && !root.value?.contains(event.target))
    close(false)
}
document.addEventListener('pointerdown', outside)
document.addEventListener('keydown', escape, true)
document.addEventListener('focusin', focusOut)
watch(
  () => route.fullPath,
  () => close(false),
)
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outside)
  document.removeEventListener('keydown', escape, true)
  document.removeEventListener('focusin', focusOut)
})
</script>
<template>
  <div ref="root" class="todo-reminder">
    <button
      ref="trigger"
      type="button"
      class="icon-button icon-button-ghost icon-button-chrome todo-reminder-trigger"
      :aria-label="label"
      title="待办提醒"
      aria-haspopup="dialog"
      :aria-expanded="opened"
      aria-controls="personal-todo-reminder"
      @click="toggle"
    >
      <Bell :size="18" /><span v-if="badge && !todos.error" class="todo-badge" aria-hidden="true">{{
        badge
      }}</span
      ><span
        v-else-if="todos.total === undefined && todos.hasTodos && !todos.error"
        class="todo-dot"
        aria-hidden="true"
      /><span v-if="todos.error" class="todo-error-dot" aria-hidden="true">!</span>
    </button>
    <section
      v-if="opened"
      id="personal-todo-reminder"
      role="dialog"
      aria-label="待办提醒"
      class="todo-reminder-panel"
      :aria-busy="todos.busy"
    >
      <header class="todo-reminder-heading">
        <div>
          <h2 ref="heading" tabindex="-1">待我处理</h2>
          <p>{{ todos.total === undefined ? '仅本人 · 仅正数事项' : '仅本人 · 按单据去重' }}</p>
        </div>
        <button
          class="icon-button"
          :disabled="todos.busy"
          aria-label="刷新待办提醒"
          @click="todos.refresh(true)"
        >
          <RefreshCw :size="14" /></button
        ><button
          class="icon-button icon-button-ghost"
          aria-label="关闭待办提醒"
          @click="close(true)"
        >
          <X :size="15" />
        </button>
      </header>
      <p v-if="todos.error" role="alert" class="todo-state">
        {{ todos.error }}<button class="button-secondary" @click="todos.refresh(true)">重试</button>
      </p>
      <p v-else-if="!todos.data" role="status" class="todo-state">正在读取待办…</p>
      <TodoActions v-else-if="todos.groups.length" :groups="todos.groups" compact @navigate="go" />
      <p v-else class="todo-state">当前没有需要你处理的事项。</p>
      <footer class="todo-reminder-footer">
        <span>展开提醒不会清除待办</span
        ><button class="button-link" @click="home">打开工作台<ArrowUpRight :size="13" /></button>
      </footer>
    </section>
  </div>
</template>
