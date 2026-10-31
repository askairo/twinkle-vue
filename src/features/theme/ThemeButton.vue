<script setup lang="ts">
import { computed } from 'vue'
import { Sun, Moon } from '@lucide/vue'
import { useTheme } from './theme'
const { state, available, select } = useTheme()
const dark = computed(() => state.value.effective === 'dark')
const label = computed(() => `切换到${dark.value ? '亮色' : '暗色'}模式`)
function toggle() {
  select(dark.value ? 'light' : 'dark')
}
</script>
<template>
  <button
    type="button"
    class="icon-button icon-button-ghost icon-button-chrome theme-trigger"
    :aria-label="label"
    :title="label"
    :aria-pressed="dark"
    :disabled="!available"
    @click="toggle"
  >
    <Moon v-if="dark" :size="16" /><Sun v-else :size="16" /><span
      v-if="state.storageUnavailable"
      role="status"
      class="sr-only"
      >浏览器存储不可用，主题仅在本次页面中生效。</span
    >
  </button>
</template>
