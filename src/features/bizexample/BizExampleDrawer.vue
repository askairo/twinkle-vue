<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import DrawerPanel from '../../components/DrawerPanel.vue'
import WorkbenchReturn from '../../components/WorkbenchReturn.vue'
import { useWorkspaceRouter } from '../workspace/context'
const route = useRoute(),
  router = useWorkspaceRouter(),
  panel = ref<InstanceType<typeof DrawerPanel>>()
function requestClose() {
  void router.push({ path: '/biz-examples', query: route.query })
}
watch(
  () => route.path,
  async () => {
    await nextTick()
    panel.value?.focusHeading()
  },
)
defineExpose({ close: () => panel.value?.close() })
</script>
<template>
  <DrawerPanel
    ref="panel"
    class="supplier-drawer"
    :title="String(route.meta.title || '业务单据工作窗口')"
    auto-open
    :close-on-request="false"
    @request-close="requestClose"
    ><WorkbenchReturn /><slot
  /></DrawerPanel>
</template>
