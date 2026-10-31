<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { menuKey } from './model'
import { workspace } from './runtime'

const props = defineProps<{ title: string; fullPath: string }>()
const router = useRouter()
const failed = ref(false)
/** Slow Tailscale / chunk stalls: show retry instead of indefinite blank. */
const OUTLET_TIMEOUT_MS = 12_000
let timer: ReturnType<typeof setTimeout> | null = null
let offError: (() => void) | undefined

function disarm() {
  if (timer != null) {
    clearTimeout(timer)
    timer = null
  }
}

function arm() {
  failed.value = false
  disarm()
  timer = setTimeout(() => {
    failed.value = true
    timer = null
  }, OUTLET_TIMEOUT_MS)
}

onMounted(() => {
  arm()
  offError = router.onError(() => {
    failed.value = true
    disarm()
  })
})

onBeforeUnmount(() => {
  disarm()
  offError?.()
})

async function retry() {
  arm()
  try {
    const current = router.currentRoute.value
    const same =
      current.fullPath === props.fullPath || menuKey(current.path) === menuKey(props.fullPath)
    if (same) {
      // replace(same) is a no-op; re-accept restores activeTab.route for the outlet gate.
      workspace.accept(current, true)
      return
    }
    await router.replace(props.fullPath)
  } catch {
    failed.value = true
    disarm()
  }
}

function goHome() {
  void router.push('/')
}
</script>
<template>
  <div
    class="workspace-outlet-fallback"
    :role="failed ? 'alert' : 'status'"
    aria-live="polite"
    :aria-busy="failed ? undefined : 'true'"
  >
    <p v-if="!failed">正在打开「{{ title }}」…</p>
    <template v-else>
      <p>无法打开「{{ title }}」。请重试或返回工作台。</p>
      <div class="page-actions">
        <button type="button" class="button" @click="retry">重试</button>
        <button type="button" class="button-secondary" @click="goHome">回工作台</button>
      </div>
    </template>
  </div>
</template>
