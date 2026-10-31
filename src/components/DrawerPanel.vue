<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useAttrs } from 'vue'
import { useWorkspacePage, useWorkspaceState } from '../features/workspace/context'
defineOptions({ inheritAttrs: false })
const props = withDefaults(
  defineProps<{
    title: string
    busy?: boolean
    autoOpen?: boolean
    closeOnRequest?: boolean
    beforeClose?: () => boolean | Promise<boolean>
  }>(),
  { closeOnRequest: true },
)
const emit = defineEmits<{ requestClose: []; close: [] }>(),
  attrs = useAttrs(),
  dialog = ref<HTMLDialogElement>(),
  opened = ref(false),
  closing = ref(false),
  page = useWorkspacePage()
const target = computed(() => page?.portal.value || 'body')
let previousFocus: HTMLElement | null = null,
  previousOverflow = '',
  outsideDown = false,
  closingPromise: Promise<void> | undefined,
  exitAnimation: Animation | undefined
useWorkspaceState(() => ({ busy: opened.value && (props.busy || closing.value) }))
async function showModal() {
  if (opened.value || closing.value) return
  await nextTick()
  if (!dialog.value) return
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  opened.value = true
  // Wait Teleport/shade commit so workspace dialog.show() paints against a ready overlay (Win create blank).
  await nextTick()
  if (!dialog.value?.isConnected) return
  if (page) {
    page.drawers.value++
    dialog.value.show()
  } else {
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialog.value.showModal()
  }
  // Touch layout after show so compositor keeps slot content after enter transform settles.
  void dialog.value.offsetWidth
  await nextTick()
  focusHeading()
}
function focusHeading() {
  if (!page || page.active.value)
    dialog.value?.querySelector<HTMLElement>('[data-panel-focus]')?.focus({ preventScroll: true })
}
function forceClose() {
  exitAnimation?.cancel()
  exitAnimation = undefined
  if (!opened.value) return
  dialog.value?.close()
  opened.value = false
  closing.value = false
  if (page) page.drawers.value = Math.max(0, page.drawers.value - 1)
  else document.body.style.overflow = previousOverflow
  void nextTick(() => {
    if (!page || page.active.value) {
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
      else
        document
          .querySelector<HTMLElement>('[data-supplier-list-focus]')
          ?.focus({ preventScroll: true })
    }
  })
  emit('close')
}
function close(): Promise<void> {
  if (closingPromise) return closingPromise
  if (!opened.value) return Promise.resolve()
  closing.value = true
  closingPromise = (async () => {
    const element = dialog.value
    if (
      element &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
      element.isConnected
    ) {
      const transform = getComputedStyle(element).transform
      element.getAnimations().forEach(animation => animation.cancel())
      const duration =
        Number(getComputedStyle(element).getPropertyValue('--drawer-duration-ms')) || 200
      exitAnimation = element.animate(
        [
          { transform: transform === 'none' ? 'translateX(0)' : transform },
          { transform: 'translateX(105%)' },
        ],
        { duration, easing: 'ease-in', fill: 'forwards' },
      )
      await exitAnimation.finished.catch(() => {})
    }
    forceClose()
  })().finally(() => {
    closingPromise = undefined
    closing.value = false
  })
  return closingPromise
}
async function requestClose() {
  if (props.busy || closing.value) return
  if (props.beforeClose && !(await props.beforeClose())) return
  emit('requestClose')
  if (props.closeOnRequest) await close()
}
function outside(event: MouseEvent | PointerEvent) {
  const rect = dialog.value?.getBoundingClientRect()
  return (
    !!rect &&
    (event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom)
  )
}
function pointerDown(event: PointerEvent) {
  outsideDown = event.target === dialog.value && outside(event)
}
function backdropClick(event: MouseEvent) {
  if (outsideDown && event.target === dialog.value && outside(event)) void requestClose()
  outsideDown = false
}
function trapTab(event: KeyboardEvent) {
  if (page || event.key !== 'Tab' || !dialog.value) return
  const controls = Array.from(
    dialog.value.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,[tabindex]'),
  ).filter(
    element =>
      element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0,
  )
  const first = controls[0],
    last = controls.at(-1),
    active = document.activeElement
  if (!first) {
    event.preventDefault()
    dialog.value.focus()
    return
  }
  if (event.shiftKey && (active === first || !controls.includes(active as HTMLElement))) {
    event.preventDefault()
    last?.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}
defineExpose({ showModal, close, requestClose, focusHeading, isOpen: opened, isClosing: closing })
onMounted(() => {
  if (props.autoOpen) void showModal()
})
onBeforeUnmount(forceClose)
</script>
<template>
  <Teleport :to="target"
    ><div
      v-if="opened && page"
      class="workspace-drawer-shade"
      aria-hidden="true"
      @click.self="requestClose" />
    <dialog
      ref="dialog"
      v-bind="attrs"
      class="side-panel"
      :class="{ 'workspace-side-panel': page }"
      :data-closing="closing || undefined"
      :aria-modal="!page"
      :aria-label="title"
      @pointerdown="pointerDown"
      @click="backdropClick"
      @cancel.prevent="requestClose"
      @keydown.esc.prevent.stop="requestClose"
      @keydown="trapTab"
    >
      <div class="side-panel-frame"><slot /></div></dialog
  ></Teleport>
</template>
