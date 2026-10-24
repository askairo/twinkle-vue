<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { Sun, Moon, Monitor, Check } from '@lucide/vue'
import { useTheme, type ThemePreference } from './theme'
const { state, available, select } = useTheme()
const open = ref(false), trigger = ref<HTMLButtonElement>(), panel = ref<HTMLElement>(), host = ref<HTMLElement>()
const id = 'theme-' + useId()
const options = [{ value: 'light' as const, label: '亮色', icon: Sun }, { value: 'dark' as const, label: '暗色', icon: Moon }, { value: 'system' as const, label: '跟随系统', icon: Monitor }]
const current = computed(() => options.find(option => option.value === state.value.preference)!)
async function toggle() {
  open.value = !open.value
  if (open.value) { await nextTick(); panel.value?.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true }) }
}
function close(restoreFocus = false) { open.value = false; if (restoreFocus) trigger.value?.focus({ preventScroll: true }) }
function outside(event: PointerEvent) { if (open.value && !host.value?.contains(event.target as Node)) close() }
function focusLeft(event: FocusEvent) { if (open.value && event.relatedTarget && !host.value?.contains(event.relatedTarget as Node)) close() }
function choose(value: ThemePreference) { select(value) }
onMounted(() => document.addEventListener('pointerdown', outside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside))
</script>
<template>
  <div ref="host" class="theme-control relative shrink-0" @focusout="focusLeft" @keydown.esc.prevent.stop="close(true)">
    <button ref="trigger" type="button" class="theme-trigger inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm" :aria-label="`主题设置，当前${current.label}`" :title="`主题：${current.label}`" aria-haspopup="dialog" :aria-controls="id" :aria-expanded="open" :disabled="!available" @click="toggle"><component :is="current.icon" :size="18" /><span class="hidden sm:inline">主题</span></button>
    <fieldset v-if="open" :id="id" ref="panel" role="dialog" aria-label="外观主题" class="theme-popover absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border p-2 shadow-xl">
      <legend class="sr-only">外观主题</legend><p class="px-3 py-2 text-xs font-semibold text-slate-500">外观主题</p>
      <label v-for="option in options" :key="option.value" class="theme-option flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm" :data-active="state.preference === option.value">
        <input type="radio" :name="id" :value="option.value" :checked="state.preference === option.value" :aria-label="option.label" class="sr-only" @change="choose(option.value)" />
        <component :is="option.icon" :size="17" /><span>{{ option.label }}</span><Check v-if="state.preference === option.value" class="ml-auto" :size="16" aria-hidden="true" />
      </label>
      <p v-if="state.preference === 'system'" class="px-3 py-2 text-xs text-slate-500">当前系统：{{ state.effective === 'dark' ? '暗色' : '亮色' }}</p>
      <p v-if="state.storageUnavailable" role="status" class="px-3 py-2 text-xs text-amber-700">浏览器存储不可用，当前选择仅本次有效。</p>
    </fieldset>
  </div>
</template>
