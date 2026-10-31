<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
const cleanupFailed = ref(false)
const notify = () => {
  cleanupFailed.value = true
}
window.addEventListener('twinkle:draft-cleanup-failed', notify)
onBeforeUnmount(() => window.removeEventListener('twinkle:draft-cleanup-failed', notify))
</script>
<template>
  <p v-if="cleanupFailed" role="alert" class="bg-amber-50 p-4 text-sm text-amber-900">
    无法确认本机流程草稿清理。已阻止恢复；请再次登录后清除草稿，或清理此站点的浏览器存储。会话凭据仍已清除。
  </p>
  <RouterView />
</template>
