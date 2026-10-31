<script setup lang="ts">
import { ref } from 'vue'
import { UploadCloud, Download, Paperclip } from '@lucide/vue'
import * as files from '../api/files'
import PageHeader from '../components/PageHeader.vue'
import { useWorkspaceState } from '../features/workspace/context'
const selected = ref<File>()
const busy = ref(false)
const error = ref('')
const notice = ref('')
const fileId = ref('')
const pendingFile = ref(false)
useWorkspaceState(() => ({ busy: busy.value, dirty: pendingFile.value }))
const uploads = ref<{ id: string; name: string; size: number }[]>([])
function choose(event: Event) {
  selected.value = (event.target as HTMLInputElement).files?.[0]
  pendingFile.value = !!selected.value
  error.value = ''
}
async function upload() {
  if (!selected.value) return
  if (selected.value.size === 0 || selected.value.size > 20 * 1024 * 1024) {
    error.value = '请选择大于 0 且不超过 20MB 的文件。'
    return
  }
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await files.upload(selected.value)
    if (!result.data) throw new Error('服务没有返回文件标识。')
    uploads.value.unshift({ id: result.data, name: selected.value.name, size: selected.value.size })
    pendingFile.value = false
    fileId.value = result.data
    notice.value = '文件已保存至私有 MinIO 桶。'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '上传失败'
  } finally {
    busy.value = false
  }
}
async function download(id: string, name = 'twinkle-download') {
  if (!id.trim()) return
  busy.value = true
  error.value = ''
  try {
    const blob = await files.download(id.trim())
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = name
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '下载失败'
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <div class="page-workspace page-scroll">
    <PageHeader title="文件存储" description="私有文件上传与授权下载" />
    <p v-if="error" role="alert" class="mt-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
      {{ error }}
    </p>
    <p
      v-if="notice"
      role="status"
      class="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700"
    >
      {{ notice }}
    </p>
    <section class="panel content-panel">
      <div class="flex items-start gap-4">
        <span class="rounded-xl bg-indigo-50 p-3 text-indigo-500"><UploadCloud :size="24" /></span>
        <div>
          <h2 class="font-semibold">上传文件</h2>
          <p class="mt-2 text-xs text-slate-400">单个文件不超过 20MB，不开放匿名访问。</p>
        </div>
      </div>
      <form class="mt-6 flex flex-wrap items-center gap-4" @submit.prevent="upload">
        <label class="flex-1 text-sm"
          ><span class="sr-only">选择文件</span
          ><input
            type="file"
            class="field file:mr-4 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1"
            :disabled="busy"
            @change="choose" /></label
        ><button class="button" :disabled="busy || !selected">
          {{ busy ? '正在处理…' : '上传文件' }}
        </button>
      </form>
    </section>
    <section class="panel content-panel">
      <h2 class="font-semibold">按文件标识下载</h2>
      <form class="mt-4 flex gap-3" @submit.prevent="download(fileId)">
        <input
          v-model="fileId"
          class="field min-w-0"
          aria-label="文件标识"
          placeholder="输入上传后返回的文件 ID"
          required
        /><button class="button-secondary shrink-0" :disabled="busy">
          <Download :size="16" />下载
        </button>
      </form>
    </section>
    <section class="panel content-panel flex-1 min-h-40 overflow-auto">
      <h2 class="text-sm font-semibold">本次页面上传</h2>
      <p v-if="!uploads.length" class="mt-4 p-10 text-center text-sm text-slate-400">
        还没有上传文件。刷新页面不会删除服务器上的文件。
      </p>
      <div v-else class="mt-4 divide-y divide-slate-100">
        <article v-for="file in uploads" :key="file.id" class="flex items-center gap-4 p-5">
          <Paperclip class="shrink-0 text-indigo-400" :size="20" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium">{{ file.name }}</p>
            <p class="mt-1 truncate font-mono text-xs text-slate-400">
              {{ file.id }} · {{ file.size }} bytes
            </p>
          </div>
          <button
            class="button-secondary"
            :disabled="busy"
            :aria-label="`下载 ${file.name}`"
            @click="download(file.id, file.name)"
          >
            <Download :size="15" /><span class="hidden sm:inline">下载</span>
          </button>
        </article>
      </div>
    </section>
  </div>
</template>
