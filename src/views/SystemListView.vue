<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import {
  Search,
  RefreshCw,
  Plus,
  Pencil,
  Trash2,
  X,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
} from '@lucide/vue'
import { request } from '../api/client'
import type { SystemEditorResponse, RoleMenuResponse } from '../api/system'
import PaginationBar from '../components/PaginationBar.vue'
import PageHeader from '../components/PageHeader.vue'
import DrawerPanel from '../components/DrawerPanel.vue'
import { useWorkspaceState } from '../features/workspace/context'
import type { PageChange } from '../components/pagination'
import { useSession } from '../stores/session'
import { resources, type Choice, type Field } from '../features/system/resources'
import {
  buildTree,
  matchTree,
  visibleTree,
  treeChoices,
  nestedChoices,
  type TreeModel,
  type TreeRow,
} from '../features/system/tree'
const route = useRoute()
const router = useRouter()
const session = useSession()
const resource = computed(() => String(route.meta.resource || route.params.resource || ''))
const dictId = computed(() => (route.params.dictId ? String(route.params.dictId) : ''))
const isDictDrill = computed(() => resource.value === 'data' && !!dictId.value)
const config = computed(() => resources[resource.value])
const allowed = computed(() => !!config.value && session.can(`${config.value.permission}:list`))
const hierarchical = computed(() => !!config.value?.tree)
const paginated = computed(() => !hierarchical.value)
const search = ref('')
const page = ref(1),
  pageSize = ref(10)
const rows = ref<Record<string, unknown>[]>([])
const total = ref(0)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const modal = ref<InstanceType<typeof DrawerPanel>>()
const editing = ref(false)
const saving = ref(false)
const formError = ref('')
const form = ref<Record<string, any>>({}),
  formBaseline = ref('')
const drillType = ref<{ dictId?: string | number; dictName?: string; dictType?: string } | null>(
  null,
)
const lockedDictType = computed(() =>
  isDictDrill.value ? String(drillType.value?.dictType || '') : '',
)
const pageTitle = computed(() => {
  if (isDictDrill.value && drillType.value?.dictName) return `字典值 · ${drillType.value.dictName}`
  return config.value?.title || ''
})
useWorkspaceState(() => ({
  busy: saving.value,
  dirty:
    !!modal.value?.isOpen &&
    !!formBaseline.value &&
    JSON.stringify(form.value) !== formBaseline.value,
}))
const choices = ref<Record<string, Choice[]>>({})
const visibleFields = computed(
  () => config.value?.fields.filter(field => !editing.value || !field.createOnly) || [],
)
const expanded = ref(new Set<string>()),
  appliedSearch = ref('')
let expansionReady = false,
  beforeSearch: Set<string> | undefined
const treeState = computed<{ model?: TreeModel; error: string }>(() => {
  if (!config.value?.tree) return { error: '' }
  try {
    return {
      model: buildTree(rows.value, { id: config.value.id, ...config.value.tree }),
      error: '',
    }
  } catch (cause) {
    return { error: cause instanceof Error ? cause.message : '层级数据无法读取。' }
  }
})
const matches = computed(() =>
  treeState.value.model
    ? matchTree(treeState.value.model, appliedSearch.value, config.value!.search)
    : undefined,
)
const viewRows = computed<TreeRow[]>(() => {
  if (!hierarchical.value)
    return rows.value.map(row => ({
      key: String(row[config.value!.id]),
      row,
      depth: 0,
      hasChildren: false,
      expanded: false,
    }))
  return treeState.value.model
    ? visibleTree(
        treeState.value.model,
        expanded.value,
        appliedSearch.value ? matches.value?.included : undefined,
      )
    : []
})
const displayError = computed(() => error.value || treeState.value.error)
let controller: AbortController | undefined, editorController: AbortController | undefined
const can = (action: string) =>
  !!config.value && session.can(`${config.value.permission}:${action}`)
const protectedRow = (row: Record<string, unknown>) =>
  ['user', 'role'].includes(resource.value) && row[config.value!.id] === 1
const fieldLocked = (field: Field) => isDictDrill.value && field.key === 'dictType'
async function resolveDrillType(signal?: AbortSignal) {
  if (!isDictDrill.value) {
    drillType.value = null
    return
  }
  const result = await request<Record<string, unknown>>(`/system/dict/type/${dictId.value}`, {
    signal,
  })
  if (signal?.aborted) return
  const data = (result.data || {}) as {
    dictId?: string | number
    dictName?: string
    dictType?: string
  }
  drillType.value = data
  if (!data.dictType) error.value = '无法识别字典类型。'
}
async function load() {
  controller?.abort()
  if (!allowed.value || !config.value) return
  const active = new AbortController()
  controller = active
  busy.value = true
  error.value = ''
  try {
    if (isDictDrill.value) {
      await resolveDrillType(active.signal)
      if (active.signal.aborted) return
      if (!lockedDictType.value) {
        rows.value = []
        total.value = 0
        return
      }
    } else {
      drillType.value = null
    }
    const query: Record<string, unknown> = paginated.value
      ? {
          pageNum: page.value,
          pageSize: pageSize.value,
          [config.value.search]: appliedSearch.value,
        }
      : {}
    if (lockedDictType.value) query.dictType = lockedDictType.value
    const result = await request<Record<string, unknown>>(`${config.value.base}/list`, {
      query,
      signal: active.signal,
    })
    if (active.signal.aborted) return
    rows.value = result.rows || (Array.isArray(result.data) ? result.data : [])
    total.value = hierarchical.value ? rows.value.length : (result.total ?? rows.value.length)
    if (hierarchical.value && treeState.value.model) {
      const model = treeState.value.model
      expanded.value = expansionReady
        ? new Set([...expanded.value].filter(key => model.nodes.has(key)))
        : new Set(model.roots.filter(node => node.children.length).map(node => node.key))
      expansionReady = true
      if (appliedSearch.value) for (const key of matches.value!.ancestors) expanded.value.add(key)
    }
  } catch (cause) {
    if (!active.signal.aborted) error.value = cause instanceof Error ? cause.message : '加载失败'
  } finally {
    if (!active.signal.aborted) busy.value = false
  }
}
function submit() {
  if (!hierarchical.value) {
    appliedSearch.value = search.value.trim()
    page.value = 1
    void load()
    return
  }
  const query = search.value.trim()
  if (query && !appliedSearch.value) beforeSearch = new Set(expanded.value)
  if (!query && appliedSearch.value && beforeSearch) {
    expanded.value = beforeSearch
    beforeSearch = undefined
  }
  appliedSearch.value = query
  if (query && matches.value) for (const key of matches.value.ancestors) expanded.value.add(key)
}
function resetFilters() {
  search.value = ''
  submit()
}
function toggle(key: string) {
  if (expanded.value.has(key)) expanded.value.delete(key)
  else expanded.value.add(key)
}
function expandAll() {
  const model = treeState.value.model
  expanded.value = new Set(
    model
      ? [...model.nodes.values()].filter(node => node.children.length).map(node => node.key)
      : [],
  )
}
function collapseAll() {
  expanded.value = new Set()
}
function paginate(value: PageChange) {
  page.value = value.page
  pageSize.value = value.pageSize
  void load()
}
function cell(row: Record<string, unknown>, key: string) {
  const value = row[key]
  if (key === 'status')
    return value === '0' || value === 'enabled'
      ? '正常'
      : value === '1' || value === 'disabled'
        ? '停用'
        : String(value ?? '—')
  return value === null || value === undefined || value === '' ? '—' : String(value)
}
async function loadChoices(signal: AbortSignal) {
  for (const field of visibleFields.value) {
    const source = field.source
    if (!source || choices.value[source]) continue
    const endpoints = {
      departments: '/system/dept/list',
      roles: '/system/role/optionselect',
      posts: '/system/post/optionselect',
      menus: '/system/menu/treeselect',
      dictionaries: '/system/dict/type/optionselect',
    }
    const result = await request<any>(endpoints[source], { signal })
    if (signal.aborted) return
    const data = (result.rows || result.data || []) as any[]
    const keys = {
      departments: ['deptId', 'deptName'],
      roles: ['roleId', 'roleName'],
      posts: ['postId', 'postName'],
      dictionaries: ['dictType', 'dictName'],
    } as const
    choices.value[source!] =
      source === 'menus'
        ? nestedChoices(data)
        : source === 'departments'
          ? treeChoices(
              buildTree(data, { id: 'deptId', parent: 'parentId', order: 'orderNum' }),
              'deptId',
              'deptName',
            )
          : data.map(item => ({
              value: item[keys[source as keyof typeof keys][0]],
              label: String(item[keys[source as keyof typeof keys][1]]),
            }))
  }
}
function options(field: Field): Choice[] {
  const result = field.options || choices.value[field.source || ''] || []
  if (field.key === 'parentId') {
    const current = form.value[config.value!.id]
    return [
      { value: 0, label: '顶级' },
      ...result.filter(
        option =>
          current === undefined ||
          (String(option.value) !== String(current) &&
            !option.ancestors?.includes(String(current))),
      ),
    ]
  }
  return result
}
async function openEditor(row?: Record<string, unknown>) {
  if (!config.value) return
  editorController?.abort()
  const active = new AbortController()
  editorController = active
  editing.value = !!row
  saving.value = true
  formError.value = ''
  notice.value = ''
  form.value = structuredClone(config.value.defaults)
  if (lockedDictType.value) form.value.dictType = lockedDictType.value
  await nextTick()
  if (active.signal.aborted) return
  modal.value?.showModal()
  try {
    await loadChoices(active.signal)
    if (active.signal.aborted) return
    if (row) {
      const result = await request<Record<string, unknown>, SystemEditorResponse>(
        `${config.value.base}/${row[config.value.id]}`,
        { signal: active.signal },
      )
      if (active.signal.aborted) return
      const data = result.data as Record<string, unknown>
      for (const field of visibleFields.value)
        if (data[field.key] !== undefined) form.value[field.key] = data[field.key]
      form.value[config.value.id] = data[config.value.id]
      if (resource.value === 'user') {
        form.value.roleIds = result.roleIds || []
        form.value.postIds = result.postIds || []
      }
      if (resource.value === 'role') {
        const tree = await request<void, RoleMenuResponse>(
          `/system/menu/roleMenuTreeselect/${row.roleId}`,
          { signal: active.signal },
        )
        if (active.signal.aborted) return
        form.value.menuIds = tree.checkedKeys || []
      }
    }
  } catch (cause) {
    if (!active.signal.aborted)
      formError.value = cause instanceof Error ? cause.message : '表单加载失败'
  } finally {
    if (!active.signal.aborted) {
      formBaseline.value = JSON.stringify(form.value)
      saving.value = false
    }
  }
}
async function save() {
  if (!config.value) return
  saving.value = true
  formError.value = ''
  try {
    await request(config.value.base, { method: editing.value ? 'PUT' : 'POST', body: form.value })
    await modal.value?.close()
    notice.value = editing.value ? '修改已保存。' : '新记录已创建。'
    await load()
  } catch (cause) {
    formError.value = cause instanceof Error ? cause.message : '保存失败'
  } finally {
    saving.value = false
  }
}
async function remove(row: Record<string, unknown>) {
  if (!config.value || !window.confirm('确认删除这条记录？后端会检查关联关系和删除权限。')) return
  try {
    await request(`${config.value.base}/${row[config.value.id]}`, { method: 'DELETE' })
    notice.value = '记录已删除。'
    await load()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '删除失败'
  }
}
function resetPageState() {
  editorController?.abort()
  modal.value?.close()
  search.value = ''
  appliedSearch.value = ''
  expanded.value = new Set()
  expansionReady = false
  beforeSearch = undefined
  form.value = structuredClone(config.value?.defaults || {})
  page.value = 1
  pageSize.value = 10
  rows.value = []
  notice.value = ''
  error.value = ''
  drillType.value = null
}
watch(
  () => `${resource.value}:${dictId.value}`,
  () => {
    resetPageState()
    void load()
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  controller?.abort()
  editorController?.abort()
})
</script>
<template>
  <section v-if="!allowed" class="panel p-10 text-center">
    <h1 class="text-xl font-semibold">此页面暂不可用</h1>
    <p class="mt-3 text-sm text-slate-500">请确认账号权限，或返回工作空间。</p>
  </section>
  <section v-else-if="config" class="page-workspace">
    <PageHeader :title="pageTitle" />
    <p v-if="notice" role="status" class="rounded-md bg-emerald-50 p-3 text-sm text-emerald-700">
      {{ notice }}
    </p>
    <div class="panel list-panel">
      <form class="list-toolbar" @submit.prevent="submit">
        <button
          v-if="isDictDrill"
          type="button"
          class="button-secondary"
          @click="router.push('/system/dict')"
        >
          <ArrowLeft :size="16" />返回类型</button
        ><button v-if="can('add')" type="button" class="button" @click="openEditor()">
          <Plus :size="16" />新建
        </button>
        <div class="relative min-w-40 flex-1 sm:max-w-sm">
          <Search
            :size="16"
            class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          /><input
            v-model="search"
            class="field with-leading-icon"
            aria-label="搜索记录"
            placeholder="按名称搜索…"
          />
        </div>
        <button class="button-secondary" :disabled="busy">搜索</button
        ><button type="button" class="button-secondary" :disabled="busy" @click="resetFilters">
          重置</button
        ><template v-if="hierarchical"
          ><button
            type="button"
            class="button-secondary"
            :disabled="busy || !!displayError || !rows.length"
            @click="expandAll"
          >
            展开全部</button
          ><button
            type="button"
            class="button-secondary"
            :disabled="busy || !!displayError || !rows.length"
            @click="collapseAll"
          >
            折叠全部
          </button></template
        ><button type="button" class="button-secondary ml-auto" :disabled="busy" @click="load">
          <RefreshCw :size="15" />刷新
        </button>
      </form>
      <div class="list-content" aria-live="polite" :aria-busy="busy">
        <p v-if="busy" class="p-14 text-center text-sm text-slate-400">正在加载…</p>
        <div v-else-if="displayError" role="alert" class="p-10 text-center">
          <p class="text-sm text-rose-600">{{ displayError }}</p>
          <button class="button-secondary mt-4" @click="load">重试</button>
        </div>
        <div v-else-if="viewRows.length" class="table-viewport">
          <table :aria-label="pageTitle + '列表'" class="data-table whitespace-nowrap">
            <thead class="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th
                  v-for="column in config.columns"
                  :key="column.key"
                  class="px-6 py-4 font-medium"
                  scope="col"
                >
                  {{ column.title }}
                </th>
                <th class="px-6 py-4 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr
                v-for="item in viewRows"
                :key="item.key"
                :data-record-id="item.key"
                :data-tree-depth="hierarchical ? item.depth : undefined"
                class="hover:bg-slate-50/50"
              >
                <td
                  v-for="(column, columnIndex) in config.columns"
                  :key="column.key"
                  class="px-6 py-4 text-slate-600"
                >
                  <div
                    v-if="hierarchical && columnIndex === 0"
                    class="flex items-center gap-2"
                    :style="{ paddingLeft: `${item.depth * 20}px` }"
                  >
                    <button
                      v-if="item.hasChildren"
                      type="button"
                      class="shrink-0 rounded-md p-1 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600"
                      :aria-expanded="item.expanded"
                      :aria-label="`${item.expanded ? '折叠' : '展开'} ${cell(item.row, config.search)}`"
                      @click="toggle(item.key)"
                    >
                      <ChevronDown v-if="item.expanded" :size="16" /><ChevronRight
                        v-else
                        :size="16"
                      /></button
                    ><span v-else class="w-6 shrink-0" aria-hidden="true" /><span
                      :class="
                        appliedSearch &&
                        String(item.row[config.search] ?? '')
                          .toLocaleLowerCase()
                          .includes(appliedSearch.toLocaleLowerCase())
                          ? 'font-semibold text-indigo-700'
                          : ''
                      "
                      >{{ cell(item.row, column.key) }}</span
                    >
                  </div>
                  <RouterLink
                    v-else-if="resource === 'dict' && column.key === 'dictType'"
                    :to="`/system/dict/data/${item.row.dictId}`"
                    class="font-medium text-indigo-600 hover:underline"
                    >{{ cell(item.row, column.key) }}</RouterLink
                  ><template v-else>{{ cell(item.row, column.key) }}</template>
                </td>
                <td class="px-6 py-4 text-right">
                  <button
                    v-if="can('edit') && !protectedRow(item.row)"
                    class="icon-button icon-button-ghost button-accent"
                    :aria-label="`编辑 ${item.row[config.search]}`"
                    @click="openEditor(item.row)"
                  >
                    <Pencil :size="16" /></button
                  ><button
                    v-if="can('remove') && !protectedRow(item.row) && item.row.configType !== 'Y'"
                    class="icon-button icon-button-ghost button-danger"
                    :aria-label="`删除 ${item.row[config.search]}`"
                    @click="remove(item.row)"
                  >
                    <Trash2 :size="16" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="p-14 text-center text-sm text-slate-400">暂无匹配记录。</p>
      </div>
      <PaginationBar
        :page="page"
        :page-size="pageSize"
        :total="total"
        :busy="busy"
        :invalid="!!displayError"
        :paginated="paginated"
        @change="paginate"
        ><template #summary
          >共 {{ total }} 条<template v-if="hierarchical">
            · 当前显示 {{ viewRows.length }} 条<template v-if="appliedSearch">
              · 匹配 {{ matches?.matches || 0 }} 条（保留上级层级）</template
            ></template
          ></template
        ></PaginationBar
      >
    </div>
    <DrawerPanel ref="modal" :title="`${editing ? '编辑' : '新建'}${config.title}`" :busy="saving"
      ><header class="dialog-header">
        <h2 class="text-lg font-semibold" tabindex="-1" data-panel-focus>
          {{ editing ? '编辑' : '新建' }}{{ config.title }}
        </h2>
        <button
          type="button"
          class="icon-button"
          aria-label="关闭表单"
          :disabled="saving"
          @click="modal?.close()"
        >
          <X :size="20" />
        </button>
      </header>
      <form class="drawer-form" @submit.prevent="save">
        <div class="drawer-body">
          <div class="form-grid">
            <div
              v-for="field in visibleFields"
              :key="field.key"
              :class="field.type === 'textarea' || field.type === 'multiple' ? 'sm:col-span-2' : ''"
            >
              <label :for="`field-${field.key}`" class="mb-2 block text-sm font-medium"
                >{{ field.label
                }}<span v-if="field.required" aria-hidden="true" class="ml-1 text-rose-500"
                  >*</span
                ></label
              ><select
                v-if="field.type === 'select' || field.type === 'multiple'"
                :aria-label="field.label"
                :id="`field-${field.key}`"
                v-model="form[field.key]"
                class="field"
                :multiple="field.type === 'multiple'"
                :size="field.type === 'multiple' ? 5 : undefined"
                :required="field.required"
                :disabled="saving || fieldLocked(field)"
              >
                <option
                  v-for="option in options(field)"
                  :key="String(option.value)"
                  :value="option.value"
                >
                  {{ option.label }}
                </option></select
              ><textarea
                v-else-if="field.type === 'textarea'"
                :aria-label="field.label"
                :id="`field-${field.key}`"
                v-model="form[field.key]"
                class="field"
                rows="3"
                maxlength="500"
                :disabled="saving || fieldLocked(field)"
              /><input
                v-else
                :aria-label="field.label"
                :id="`field-${field.key}`"
                v-model="form[field.key]"
                class="field"
                :type="field.type || 'text'"
                :required="field.required"
                :disabled="saving || fieldLocked(field)"
                :min="field.type === 'number' ? 0 : undefined"
                :minlength="field.type === 'password' ? 12 : undefined"
                :maxlength="field.type === 'password' ? 64 : 200"
                :autocomplete="field.type === 'password' ? 'new-password' : 'off'"
              />
            </div>
          </div>
          <p v-if="formError" role="alert" class="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
            {{ formError }}
          </p>
        </div>
        <footer class="dialog-footer drawer-footer">
          <button type="button" class="button-secondary" :disabled="saving" @click="modal?.close()">
            取消</button
          ><button type="submit" class="button" :disabled="saving">
            {{ saving ? '处理中…' : '保存' }}
          </button>
        </footer>
      </form></DrawerPanel
    >
  </section>
</template>
