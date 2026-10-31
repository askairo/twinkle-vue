<script setup lang="ts">
import { useRoute } from 'vue-router'
import { useWorkspaceRouter } from '../features/workspace/context'
const route = useRoute(),
  router = useWorkspaceRouter()
</script>
<template>
  <div v-if="route.query.from === 'workbench'" class="px-3 py-2">
    <button class="button-secondary" type="button" @click="router.push('/')">返回工作台</button>
  </div>
</template>
