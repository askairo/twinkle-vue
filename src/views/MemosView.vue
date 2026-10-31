<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Plus, RefreshCw, Pencil, Trash2, X } from '@lucide/vue'
import { ApiError } from '../api/client'
import { memosApi, type MemoInput, type MemoRow } from '../api/memos'
import { useSession } from '../stores/session'
import PaginationBar from '../components/PaginationBar.vue'
import PageHeader from '../components/PageHeader.vue'
import DrawerPanel from '../components/DrawerPanel.vue'
import { useWorkspaceState } from '../features/workspace/context'
import type { PageChange } from '../components/pagination'

const session = useSession()
const rows = ref<MemoRow[]>([])
const page = ref(1)
const pageSize = ref(10)
const total = ref(0)
const keyword = ref('')
const appliedKeyword = ref('')
const busy = ref(false)
const saving = ref(false)
const error = ref('')
const unauthorized = ref(false)
const formError = ref('')
const modal = ref<InstanceType<typeof DrawerPanel>>()
const editingId = ref<string>()
const form = ref<MemoInput>({ title: '', content: '', remark: '' })
const formBaseline = ref('')
let listController: AbortController | undefined

useWorkspaceState(() => ({
  busy: busy.value || saving.value,
  dirty: !!modal.value?.isOpen && JSON.stringify(form.value) !== formBaseline.value,
}))

async function load() {
  listController?.abort()
  const current = new AbortController()
  listController = current
  busy.value = true
  error.value = ''
  unauthorized.value = false
  try {
    const result = await memosApi.list(
      {
        pageNum: page.value,
        pageSize: pageSize.value,
        keyword: appliedKeyword.value || undefined,
      },
      current.signal,
    )
    if (current.signal.aborted) return
    rows.value = result.rows || []
    total.value = result.total ?? rows.value.length
  } catch (cause) {
    if (current.signal.aborted) return
    rows.value = []
    total.value = 0
    const message = cause instanceof Error ? cause.message : '加载失败'
    error.value = message
    unauthorized.value = cause instanceof ApiError && (cause.code === 401 || cause.code === 403)
  } finally {
    if (listController === current) busy.value = false
  }
}

function search() {
  appliedKeyword.value = keyword.value.trim()
  page.value = 1
  void load()
}

function resetFilters() {
  keyword.value = ''
  appliedKeyword.value = ''
  page.value = 1
  void load()
}

function paginate(value: PageChange) {
  page.value = value.page
  pageSize.value = value.pageSize
  void load()
}

function openCreate() {
  editingId.value = undefined
  form.value = { title: '', content: '', remark: '' }
  formError.value = ''
  formBaseline.value = JSON.stringify(form.value)
  void modal.value?.showModal()
}

function openEdit(row: MemoRow) {
  editingId.value = row.id
  form.value = { title: row.title, content: row.content || '', remark: row.remark || '' }
  formError.value = ''
  formBaseline.value = JSON.stringify(form.value)
  void modal.value?.showModal()
}

async function save() {
  saving.value = true
  formError.value = ''
  try {
    const body: MemoInput = {
      title: form.value.title.trim(),
      content: form.value.content?.trim() || undefined,
      remark: form.value.remark?.trim() || undefined,
    }
    if (editingId.value) await memosApi.update(editingId.value, body)
    else await memosApi.create(body)
    formBaseline.value = JSON.stringify(form.value)
    await modal.value?.close()
    await load()
  } catch (cause) {
    formError.value = cause instanceof Error ? cause.message : '保存失败'
  } finally {
    saving.value = false
  }
}

async function remove(row: MemoRow) {
  if (!window.confirm(`确定删除备忘「${row.title}」？`)) return
  busy.value = true
  try {
    await memosApi.remove(row.id)
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除失败'
  } finally {
    busy.value = false
  }
}

function canCloseEditor() {
  if (saving.value) return false
  if (JSON.stringify(form.value) === formBaseline.value) return true
  return window.confirm('有未保存修改，确定关闭？')
}

onMounted(() => {
  void load()
})
onBeforeUnmount(() => {
  listController?.abort()
})
</script>

<template>
  <PageHeader
    title="备忘"
    description="文档驱动最小 CRUD 演练模块：列表 + 右侧抽屉，无审批/附件/导出。"
  />
  <section class="panel list-panel">
    <header class="list-toolbar">
      <div class="page-actions">
        <button v-if="session.can('memo:add')" class="button" type="button" @click="openCreate">
          <Plus :size="16" />新建备忘
        </button>
        <input v-model="keyword" class="field" placeholder="按标题搜索" @keyup.enter="search" />
        <button class="button-secondary" type="button" :disabled="busy" @click="search">
          搜索
        </button>
        <button class="button-secondary" type="button" :disabled="busy" @click="resetFilters">
          重置
        </button>
        <button
          class="icon-button"
          type="button"
          aria-label="刷新备忘"
          :disabled="busy"
          @click="load"
        >
          <RefreshCw :size="16" />
        </button>
      </div>
    </header>
    <p v-if="busy" class="flex-1 p-10 text-center text-sm text-slate-400">正在加载…</p>
    <p v-else-if="unauthorized" role="status" class="flex-1 p-12 text-center text-sm text-rose-600">
      当前账号无权查看备忘。
    </p>
    <p v-else-if="error" role="alert" class="flex-1 p-12 text-center text-sm text-rose-600">
      {{ error }}
    </p>
    <div v-else-if="rows.length" class="table-viewport">
      <table class="data-table whitespace-nowrap">
        <thead class="bg-slate-50 text-xs text-slate-400">
          <tr>
            <th class="px-5 py-4">标题</th>
            <th class="px-5 py-4">备注</th>
            <th class="px-5 py-4">创建人</th>
            <th class="px-5 py-4">创建时间</th>
            <th class="px-5 py-4 text-right">操作</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="row in rows" :key="row.id">
            <td class="max-w-64 truncate px-5 py-4 font-medium">{{ row.title }}</td>
            <td class="max-w-48 truncate px-5 py-4 text-slate-500">{{ row.remark || '—' }}</td>
            <td class="px-5 py-4 text-slate-500">{{ row.createName || row.createBy || '—' }}</td>
            <td class="px-5 py-4 text-slate-400">{{ row.createTime || '—' }}</td>
            <td class="px-5 py-4 text-right">
              <button
                v-if="session.can('memo:edit')"
                class="icon-button icon-button-ghost button-accent"
                type="button"
                :aria-label="`编辑备忘 ${row.id}`"
                @click="openEdit(row)"
              >
                <Pencil :size="16" />
              </button>
              <button
                v-if="session.can('memo:remove')"
                class="icon-button icon-button-ghost button-danger ml-2"
                type="button"
                :aria-label="`删除备忘 ${row.id}`"
                @click="remove(row)"
              >
                <Trash2 :size="16" />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="flex-1 p-12 text-center text-sm text-slate-400">
      还没有备忘，创建一个开始体验。
    </p>
    <PaginationBar
      :page="page"
      :page-size="pageSize"
      :total="total"
      :busy="busy"
      :invalid="!!error"
      @change="paginate"
    />
  </section>

  <DrawerPanel
    ref="modal"
    :title="editingId ? '编辑备忘' : '新建备忘'"
    :busy="saving"
    :before-close="canCloseEditor"
  >
    <header class="dialog-header">
      <h2 class="font-semibold" tabindex="-1" data-panel-focus>
        {{ editingId ? '编辑备忘' : '新建备忘' }}
      </h2>
      <button
        class="icon-button"
        type="button"
        aria-label="关闭备忘表单"
        :disabled="saving"
        @click="modal?.requestClose()"
      >
        <X :size="20" />
      </button>
    </header>
    <form class="drawer-form" @submit.prevent="save">
      <div class="drawer-body">
        <label class="block text-sm"
          >标题
          <input
            v-model="form.title"
            class="field mt-2"
            required
            maxlength="200"
            :disabled="saving"
          />
        </label>
        <label class="mt-4 block text-sm"
          >正文
          <textarea
            v-model="form.content"
            class="field mt-2"
            rows="6"
            maxlength="10000"
            :disabled="saving"
          />
        </label>
        <label class="mt-4 block text-sm"
          >备注
          <input v-model="form.remark" class="field mt-2" maxlength="1000" :disabled="saving" />
        </label>
        <p
          v-if="formError"
          role="alert"
          class="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700"
        >
          {{ formError }}
        </p>
      </div>
      <footer class="dialog-footer drawer-footer">
        <button
          type="button"
          class="button-secondary"
          :disabled="saving"
          @click="modal?.requestClose()"
        >
          取消
        </button>
        <button type="submit" class="button" :disabled="saving">
          {{ saving ? '保存中…' : '保存' }}
        </button>
      </footer>
    </form>
  </DrawerPanel>
</template>
