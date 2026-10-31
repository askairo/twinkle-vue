<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { Check, Copy } from '@lucide/vue'
import { copyText } from './copyText'
const props = defineProps<{ text?: string; label: string }>()
const state = ref<'idle' | 'pending' | 'copied' | 'failed'>('idle')
let timer: ReturnType<typeof setTimeout> | undefined,
  generation = 0
function reset() {
  generation++
  clearTimeout(timer)
  state.value = 'idle'
}
async function copy(event: MouseEvent) {
  if (!props.text || state.value === 'pending') return
  const current = ++generation
  clearTimeout(timer)
  state.value = 'pending'
  const result = await copyText(props.text, event.currentTarget as HTMLElement)
  if (current !== generation) return
  state.value = result ? 'copied' : 'failed'
  timer = setTimeout(() => {
    state.value = 'idle'
  }, 3000)
}
watch(() => props.text, reset)
onBeforeUnmount(reset)
</script>
<template>
  <span v-if="text" class="copy-control"
    ><button
      type="button"
      class="copy-control-button"
      :aria-label="`复制${label}`"
      :title="
        state === 'copied'
          ? '已复制'
          : state === 'failed'
            ? '复制失败，请选择文字手动复制'
            : `复制${label}`
      "
      :aria-disabled="state === 'pending'"
      :aria-busy="state === 'pending'"
      @click.stop.prevent="copy"
    >
      <Check v-if="state === 'copied'" :size="14" /><Copy v-else :size="14" /></button
    ><span role="status" aria-live="polite" class="sr-only">{{
      state === 'copied' ? `${label}已复制` : ''
    }}</span
    ><span v-if="state === 'failed'" role="alert" class="copy-control-error"
      >复制失败，请选择文字手动复制</span
    ></span
  >
</template>
<style scoped>
.copy-control {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  vertical-align: middle;
}
.copy-control-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--small-icon-control-size);
  height: var(--small-icon-control-size);
  padding: 0;
  border-radius: var(--control-radius);
  color: var(--ink-muted);
}
.copy-control-button:hover,
.copy-control-button:focus-visible {
  color: var(--accent-ink);
  background: var(--surface-hover);
}
.copy-control-button[aria-disabled='true'] {
  opacity: 0.5;
  cursor: wait;
}
.copy-control-error {
  position: absolute;
  right: 0;
  top: 100%;
  z-index: 6;
  width: 200px;
  padding: 5px 8px;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: var(--surface);
  color: var(--ink);
  font-size: 12px;
  font-weight: 400;
  white-space: normal;
  box-shadow: 0 3px 12px #0002;
}
@media (pointer: coarse) {
  .copy-control-button {
    width: 28px;
    height: 28px;
  }
}
</style>
