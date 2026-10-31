<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { UserRound } from '@lucide/vue'
import { avatarFileId } from '../api/profile'
import { download } from '../api/files'
const props = defineProps<{ avatar?: string }>(),
  source = ref('')
let controller: AbortController | undefined,
  version = 0
function clear() {
  if (source.value) URL.revokeObjectURL(source.value)
  source.value = ''
}
watch(
  () => props.avatar,
  async value => {
    const current = ++version
    controller?.abort()
    clear()
    const id = avatarFileId(value)
    if (!id) return
    controller = new AbortController()
    try {
      const blob = await download(id, controller.signal)
      if (blob.size > 2 * 1024 * 1024) return
      const bytes = new Uint8Array(await blob.slice(0, 16).arrayBuffer())
      const type =
        bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71
          ? 'image/png'
          : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
            ? 'image/jpeg'
            : String.fromCharCode(...bytes.slice(0, 6)).startsWith('GIF8')
              ? 'image/gif'
              : String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
                  String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
                ? 'image/webp'
                : ''
      if (type && current === version)
        source.value = URL.createObjectURL(new Blob([blob], { type }))
    } catch {
      /* A missing/unsupported private avatar falls back to the local user glyph. */
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  version++
  controller?.abort()
  clear()
})
</script>
<template>
  <span class="user-avatar" aria-hidden="true"
    ><img v-if="source" :src="source" alt="" @error="clear" /><UserRound v-else :size="18"
  /></span>
</template>
