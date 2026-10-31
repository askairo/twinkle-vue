<script setup lang="ts">
import { ArrowLeft, ArrowRight } from '@lucide/vue'
import { pageChange, pageSizes, type PageChange } from './pagination'
const props = withDefaults(
  defineProps<{
    page: number
    pageSize: number
    total: number
    busy?: boolean
    invalid?: boolean
    paginated?: boolean
  }>(),
  { paginated: true },
)
const emit = defineEmits<{ change: [value: PageChange] }>()
function change(page: number, size = props.pageSize) {
  if (props.busy || (props.invalid && size === props.pageSize)) return
  const next = pageChange(props.page, props.pageSize, props.total, page, size)
  if (next) emit('change', next)
}
</script>
<template>
  <footer class="pagination-bar" aria-label="列表分页">
    <span class="pagination-summary"
      ><template v-if="invalid">查询失败，请重试</template
      ><slot v-else name="summary">共 {{ total }} 条</slot></span
    >
    <div v-if="paginated" class="pagination-controls">
      <span>第 {{ page }} 页</span
      ><select
        class="field pagination-size"
        :value="pageSize"
        :disabled="busy"
        aria-label="每页条数"
        @change="change(1, Number(($event.target as HTMLSelectElement).value))"
      >
        <option v-for="size in pageSizes" :key="size" :value="size">
          {{ size }} 条/页
        </option></select
      ><button
        type="button"
        class="icon-button pagination-button"
        aria-label="上一页"
        title="上一页"
        :disabled="busy || invalid || page <= 1"
        @click="change(page - 1)"
      >
        <ArrowLeft :size="15" /></button
      ><button
        type="button"
        class="icon-button pagination-button"
        aria-label="下一页"
        title="下一页"
        :disabled="busy || invalid || page * pageSize >= total"
        @click="change(page + 1)"
      >
        <ArrowRight :size="15" />
      </button>
    </div>
  </footer>
</template>
<style scoped>
.pagination-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  flex-shrink: 0;
  gap: 12px;
  padding: 12px 20px;
  min-height: 60px;
  border-top: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink-muted);
  font-size: 12px;
}
.pagination-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-left: auto;
}
.pagination-size {
  width: 100px;
}
@media (max-width: 480px) {
  .pagination-bar {
    padding: 10px 12px;
    gap: 8px;
  }
  .pagination-controls {
    gap: 8px;
  }
}
</style>
