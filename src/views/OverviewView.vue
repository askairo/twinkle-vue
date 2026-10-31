<script setup lang="ts">
import { ref } from 'vue'
import { useSession } from '../stores/session'
import PageHeader from '../components/PageHeader.vue'
import LegacyOverviewView from './LegacyOverviewView.vue'
import PersonalWorkbenchView from './PersonalWorkbenchView.vue'
const session = useSession(),
  retrying = ref(false)
async function retry() {
  retrying.value = true
  try {
    await session.refreshWorkbench()
  } finally {
    retrying.value = false
  }
}
</script>
<template>
  <PersonalWorkbenchView v-if="session.workbenchEnabled && session.workbenchVersion >= 2" />
  <div v-else-if="session.workbenchError" class="page-workspace">
    <PageHeader title="工作台" />
    <p role="alert">工作台能力暂不可用：{{ session.workbenchError }}</p>
    <button class="button-secondary" :disabled="retrying" @click="retry">重试连接</button>
  </div>
  <LegacyOverviewView v-else />
</template>
