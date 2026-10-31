<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronDown, X } from '@lucide/vue'
import { MAX_WORKSPACE_TABS, closeTargets, workspaceTabId, workspacePanelId } from './model'
import { workspace } from './runtime'
const router = useRouter(),
  { tabs, activeKey } = workspace,
  expanded = ref(false),
  overflow = ref(false),
  host = ref<HTMLElement>(),
  strip = ref<HTMLElement>()
const ctx = ref<{ key: string; x: number; y: number } | null>(null),
  ctxHost = ref<HTMLElement>()
let observer: ResizeObserver | undefined
function measure() {
  if (!strip.value) return
  const capacity = strip.value.clientWidth + (overflow.value ? host.value?.offsetWidth || 0 : 0)
  overflow.value = strip.value.scrollWidth > capacity + 1
}
function hideMenus() {
  expanded.value = false
  ctx.value = null
}
function toggleOverflowMenu() {
  expanded.value = !expanded.value
  ctx.value = null
}
function menuPoint(event: MouseEvent | KeyboardEvent, key: string) {
  if ('clientX' in event && (event.clientX || event.clientY))
    return { x: event.clientX, y: event.clientY }
  const el = strip.value?.querySelector<HTMLElement>(`[id="${CSS.escape(workspaceTabId(key))}"]`)
  const box = el?.getBoundingClientRect()
  return { x: box?.left ?? 0, y: box?.bottom ?? 0 }
}
function clampMenu() {
  const el = ctxHost.value
  if (!el || !ctx.value) return
  const box = el.getBoundingClientRect(),
    pad = 8
  let x = ctx.value.x,
    y = ctx.value.y
  if (x + box.width > window.innerWidth - pad)
    x = Math.max(pad, window.innerWidth - box.width - pad)
  if (y + box.height > window.innerHeight - pad)
    y = Math.max(pad, window.innerHeight - box.height - pad)
  if (x !== ctx.value.x || y !== ctx.value.y) ctx.value = { ...ctx.value, x, y }
}
async function openContext(event: MouseEvent | KeyboardEvent, key: string) {
  event.preventDefault()
  expanded.value = false
  const point = menuPoint(event, key)
  ctx.value = { key, ...point }
  await nextTick()
  clampMenu()
  ctxHost.value?.querySelector<HTMLElement>('.workspace-menu-item:not(:disabled)')?.focus()
}
async function activate(key: string) {
  const tab = tabs.value.find(item => item.key === key)
  if (!tab) return
  hideMenus()
  await router.push(tab.fullPath)
  await nextTick()
  strip.value
    ?.querySelector<HTMLElement>('[aria-selected="true"]')
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
async function close(keys: string[]) {
  keys = keys.filter(key => key !== '/')
  if (!keys.length || !workspace.authorize(keys)) return
  keys.forEach(key => workspace.approved.add(key))
  try {
    if (keys.includes(activeKey.value)) {
      const next = keys.length === 1 ? workspace.fallback(activeKey.value) : '/'
      const failure = await router.push(tabs.value.find(tab => tab.key === next)?.fullPath || '/')
      if (failure) return
    }
    keys.forEach(workspace.remove)
    hideMenus()
    await nextTick()
    strip.value
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.focus({ preventScroll: true })
  } finally {
    keys.forEach(key => workspace.approved.delete(key))
  }
}
function refresh(key = activeKey.value) {
  const tab = tabs.value.find(item => item.key === key)
  if (!tab || !workspace.authorize([tab.key], '刷新')) return
  tab.version++
  hideMenus()
}
async function runClose(
  mode: 'current' | 'left' | 'right' | 'others' | 'all',
  pivot = ctx.value?.key || activeKey.value,
) {
  const keys = closeTargets(
    tabs.value.map(tab => tab.key),
    pivot,
    mode,
  )
  hideMenus()
  await close(keys)
}
function canClose(mode: 'current' | 'left' | 'right' | 'others' | 'all', pivot: string) {
  return (
    closeTargets(
      tabs.value.map(tab => tab.key),
      pivot,
      mode,
    ).length > 0
  )
}
async function keydown(event: KeyboardEvent, key: string) {
  if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
    await openContext(event, key)
    return
  }
  const index = tabs.value.findIndex(tab => tab.key === key)
  let next = index
  if (event.key === 'ArrowRight') next = (index + 1) % tabs.value.length
  else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.value.length) % tabs.value.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = tabs.value.length - 1
  else if (event.key === 'Delete') {
    event.preventDefault()
    await close([key])
    return
  } else return
  event.preventDefault()
  await activate(tabs.value[next]!.key)
  strip.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
}
function revealActive() {
  void nextTick(() => {
    measure()
    strip.value
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
}
watch(activeKey, revealActive)
watch(
  () => tabs.value.map(tab => `${tab.key}:${workspace.state(tab.key).dirty}`).join('|'),
  revealActive,
)
function outside(event: PointerEvent) {
  const target = event.target as Node
  if (expanded.value && !host.value?.contains(target)) expanded.value = false
  if (ctx.value && !ctxHost.value?.contains(target)) ctx.value = null
}
onMounted(() => {
  document.addEventListener('pointerdown', outside)
  window.addEventListener('resize', revealActive)
  observer = new ResizeObserver(measure)
  if (strip.value) observer.observe(strip.value)
  revealActive()
})
onBeforeUnmount(() => {
  observer?.disconnect()
  document.removeEventListener('pointerdown', outside)
  window.removeEventListener('resize', revealActive)
})
</script>
<template>
  <div class="workspace-tabs">
    <div ref="strip" role="tablist" aria-label="已打开工作页面" class="workspace-tab-strip">
      <div
        v-for="tab in tabs"
        :key="tab.key"
        class="workspace-tab"
        :data-active="activeKey === tab.key"
      >
        <button
          type="button"
          role="tab"
          :id="workspaceTabId(tab.key)"
          :aria-controls="workspacePanelId(tab.key)"
          :aria-selected="activeKey === tab.key"
          :tabindex="activeKey === tab.key ? 0 : -1"
          :title="tab.title"
          @click="activate(tab.key)"
          @keydown="keydown($event, tab.key)"
          @contextmenu="openContext($event, tab.key)"
        >
          <span>{{ tab.title }}</span
          ><span v-if="workspace.state(tab.key).dirty" class="workspace-dirty" aria-label="未保存"
            >●</span
          ></button
        ><button
          v-if="tab.key !== '/'"
          type="button"
          class="workspace-tab-close"
          :aria-label="`关闭${tab.title}标签`"
          :disabled="workspace.state(tab.key).busy"
          @click="close([tab.key])"
        >
          <X :size="12" />
        </button>
      </div>
    </div>
    <div ref="host" class="workspace-tab-tools" @keydown.esc.prevent.stop="expanded = false">
      <button
        v-if="overflow"
        type="button"
        class="icon-button icon-button-ghost"
        :aria-label="`已打开页面（${tabs.length}/${MAX_WORKSPACE_TABS}）`"
        :aria-expanded="expanded"
        @click="toggleOverflowMenu"
      >
        <ChevronDown :size="16" />
      </button>
      <div v-if="expanded" role="dialog" aria-label="标签管理" class="workspace-tab-menu">
        <p>{{ tabs.length }} / {{ MAX_WORKSPACE_TABS }} 个页面</p>
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          class="workspace-menu-item"
          @click="activate(tab.key)"
        >
          {{ tab.title }}<span v-if="activeKey === tab.key">当前</span>
        </button>
        <hr />
        <button type="button" class="workspace-menu-item" @click="refresh()">刷新当前</button
        ><button
          type="button"
          class="workspace-menu-item"
          :disabled="!canClose('others', activeKey)"
          @click="runClose('others', activeKey)"
        >
          关闭其他</button
        ><button
          type="button"
          class="workspace-menu-item"
          :disabled="!canClose('all', activeKey)"
          @click="runClose('all', activeKey)"
        >
          关闭全部
        </button>
      </div>
    </div>
    <Teleport to="body"
      ><div
        v-if="ctx"
        ref="ctxHost"
        role="menu"
        aria-label="标签操作"
        class="workspace-tab-context"
        :style="{ left: ctx.x + 'px', top: ctx.y + 'px' }"
        @keydown.esc.prevent.stop="ctx = null"
      >
        <button type="button" role="menuitem" class="workspace-menu-item" @click="refresh(ctx.key)">
          刷新</button
        ><button
          type="button"
          role="menuitem"
          class="workspace-menu-item"
          :disabled="!canClose('current', ctx.key)"
          @click="runClose('current', ctx.key)"
        >
          关闭当前</button
        ><button
          type="button"
          role="menuitem"
          class="workspace-menu-item"
          :disabled="!canClose('left', ctx.key)"
          @click="runClose('left', ctx.key)"
        >
          关闭左侧</button
        ><button
          type="button"
          role="menuitem"
          class="workspace-menu-item"
          :disabled="!canClose('right', ctx.key)"
          @click="runClose('right', ctx.key)"
        >
          关闭右侧</button
        ><button
          type="button"
          role="menuitem"
          class="workspace-menu-item"
          :disabled="!canClose('others', ctx.key)"
          @click="runClose('others', ctx.key)"
        >
          关闭其他</button
        ><button
          type="button"
          role="menuitem"
          class="workspace-menu-item"
          :disabled="!canClose('all', ctx.key)"
          @click="runClose('all', ctx.key)"
        >
          关闭全部
        </button>
      </div></Teleport
    >
  </div>
</template>
