<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Search, RefreshCw, ArrowLeft, ArrowRight, Plus, Pencil, Trash2, X } from '@lucide/vue'
import { request } from '../api/client'
import { useSession } from '../stores/session'
import { resources, type Choice, type Field } from '../features/system/resources'
const route = useRoute()
const session = useSession()
const resource = computed(() => String(route.params.resource))
const config = computed(() => resources[resource.value])
const allowed = computed(() => !!config.value && session.can(`${config.value.permission}:list`))
const paginated = computed(() => !['dept', 'menu'].includes(resource.value))
const search = ref('')
const page = ref(1)
const rows = ref<Record<string, unknown>[]>([])
const total = ref(0)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const modal = ref<HTMLDialogElement>()
const editing = ref(false)
const saving = ref(false)
const formError = ref('')
const form = ref<Record<string, any>>({})
const choices = ref<Record<string, Choice[]>>({})
const visibleFields = computed(() => config.value?.fields.filter(field => !editing.value || !field.createOnly) || [])
let controller: AbortController | undefined
const can = (action: string) => !!config.value && session.can(`${config.value.permission}:${action}`)
const protectedRow = (row: Record<string, unknown>) => ['user', 'role'].includes(resource.value) && row[config.value!.id] === 1
async function load() {
  controller?.abort()
  if (!allowed.value || !config.value) return
  const active = new AbortController(); controller = active
  busy.value = true; error.value = ''
  try {
    const result = await request<Record<string, unknown>>(`${config.value.base}/list`, {
      query: { ...(paginated.value ? { pageNum: page.value, pageSize: 10 } : {}), [config.value.search]: search.value.trim() }, signal: active.signal,
    })
    if (active.signal.aborted) return
    rows.value = result.rows || (Array.isArray(result.data) ? result.data : [])
    total.value = result.total ?? rows.value.length
  } catch (cause) { if (!active.signal.aborted) error.value = cause instanceof Error ? cause.message : '加载失败' }
  finally { if (!active.signal.aborted) busy.value = false }
}
function submit() { page.value = 1; void load() }
function move(step: number) { page.value += step; void load() }
function cell(row: Record<string, unknown>, key: string) {
  const value = row[key]
  if (key === 'status') return value === '0' || value === 'enabled' ? '正常' : value === '1' || value === 'disabled' ? '停用' : String(value ?? '—')
  return value === null || value === undefined || value === '' ? '—' : String(value)
}
function flattenTree(items: any[], prefix = ''): Choice[] {
  return items.flatMap(item => [{ value: item.id, label: `${prefix}${item.label}` }, ...flattenTree(item.children || [], `${prefix}　`)])
}
async function loadChoices() {
  const sources = [...new Set(visibleFields.value.map(field => field.source).filter(Boolean))]
  for (const source of sources) {
    const endpoints = { departments: '/system/dept/list', roles: '/system/role/optionselect', posts: '/system/post/optionselect', menus: '/system/menu/treeselect', dictionaries: '/system/dict/type/optionselect' }
    const result = await request(endpoints[source!])
    const data = (result.rows || result.data || []) as any[]
    const keys = { departments: ['deptId', 'deptName'], roles: ['roleId', 'roleName'], posts: ['postId', 'postName'], dictionaries: ['dictType', 'dictName'] } as const
    choices.value[source!] = source === 'menus' ? flattenTree(data) : data.map(item => ({ value: item[keys[source as keyof typeof keys][0]], label: String(item[keys[source as keyof typeof keys][1]]) }))
  }
}
function options(field: Field): Choice[] {
  const result = field.options || choices.value[field.source || ''] || []
  if (field.key === 'parentId') return [{ value: 0, label: '顶级' }, ...result.filter(option => option.value !== form.value[config.value!.id])]
  return result
}
async function openEditor(row?: Record<string, unknown>) {
  if (!config.value) return
  editing.value = !!row; saving.value = true; formError.value = ''; notice.value = ''
  form.value = structuredClone(config.value.defaults)
  await nextTick(); modal.value?.showModal()
  try {
    await loadChoices()
    if (row) {
      const result = await request(`${config.value.base}/${row[config.value.id]}`)
      const data = result.data as Record<string, unknown>
      for (const field of visibleFields.value) if (data[field.key] !== undefined) form.value[field.key] = data[field.key]
      form.value[config.value.id] = data[config.value.id]
      if (resource.value === 'user') { form.value.roleIds = result.roleIds || []; form.value.postIds = result.postIds || [] }
      if (resource.value === 'role') {
        const tree = await request(`/system/menu/roleMenuTreeselect/${row.roleId}`)
        form.value.menuIds = tree.checkedKeys || []
      }
    }
  } catch (cause) { formError.value = cause instanceof Error ? cause.message : '表单加载失败' }
  finally { saving.value = false }
}
async function save() {
  if (!config.value) return
  saving.value = true; formError.value = ''
  try {
    await request(config.value.base, { method: editing.value ? 'PUT' : 'POST', body: form.value })
    modal.value?.close(); notice.value = editing.value ? '修改已保存。' : '新记录已创建。'; await load()
  } catch (cause) { formError.value = cause instanceof Error ? cause.message : '保存失败' }
  finally { saving.value = false }
}
async function remove(row: Record<string, unknown>) {
  if (!config.value || !window.confirm('确认删除这条记录？后端会检查关联关系和删除权限。')) return
  try { await request(`${config.value.base}/${row[config.value.id]}`, { method: 'DELETE' }); notice.value = '记录已删除。'; await load() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '删除失败' }
}
watch(() => route.params.resource, () => { modal.value?.close(); search.value = ''; page.value = 1; rows.value = []; notice.value = ''; void load() }, { immediate: true })
onBeforeUnmount(() => controller?.abort())
</script>
<template>
  <section v-if="!allowed" class="panel p-10 text-center"><h1 class="text-xl font-semibold">此页面暂不可用</h1><p class="mt-3 text-sm text-slate-500">请确认账号权限，或返回工作空间。</p></section>
  <section v-else-if="config"><div class="flex flex-wrap items-end justify-between gap-5"><div><p class="eyebrow">SYSTEM / {{ resource }}</p><h1 class="mt-3 text-3xl font-semibold">{{ config.title }}</h1><p class="mt-3 text-sm text-slate-500">真实数据、明确权限。所有更改均由后端验证后保存。</p></div><button v-if="can('add')" class="button" @click="openEditor()"><Plus :size="16" />新建</button></div>
    <p v-if="notice" role="status" class="mt-5 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{{ notice }}</p>
    <div class="panel mt-7 overflow-hidden"><form class="flex flex-wrap items-center gap-3 border-b border-slate-100 p-5" @submit.prevent="submit"><div class="relative min-w-40 flex-1 sm:max-w-sm"><Search :size="16" class="absolute left-3 top-3 text-slate-400" /><input v-model="search" class="field pl-10" aria-label="搜索记录" placeholder="按名称搜索…" /></div><button class="button" :disabled="busy">搜索</button><button type="button" class="button-secondary ml-auto" :disabled="busy" @click="load"><RefreshCw :size="15" />刷新</button></form>
      <div aria-live="polite" :aria-busy="busy"><p v-if="busy" class="p-14 text-center text-sm text-slate-400">正在加载…</p><div v-else-if="error" role="alert" class="p-10 text-center"><p class="text-sm text-rose-600">{{ error }}</p><button class="button-secondary mt-4" @click="load">重试</button></div><div v-else-if="rows.length" class="overflow-x-auto"><table class="w-full whitespace-nowrap text-left text-sm"><thead class="bg-slate-50 text-xs text-slate-500"><tr><th v-for="column in config.columns" :key="column.key" class="px-6 py-4 font-medium" scope="col">{{ column.title }}</th><th class="px-6 py-4 text-right font-medium">操作</th></tr></thead><tbody class="divide-y divide-slate-100"><tr v-for="row in rows" :key="String(row[config.id])" class="hover:bg-slate-50/50"><td v-for="column in config.columns" :key="column.key" class="px-6 py-4 text-slate-600">{{ cell(row, column.key) }}</td><td class="px-6 py-4 text-right"><button v-if="can('edit') && !protectedRow(row)" class="rounded-lg p-2 text-indigo-600 hover:bg-indigo-50" :aria-label="`编辑 ${row[config.search]}`" @click="openEditor(row)"><Pencil :size="16" /></button><button v-if="can('remove') && !protectedRow(row) && row.configType !== 'Y'" class="rounded-lg p-2 text-rose-500 hover:bg-rose-50" :aria-label="`删除 ${row[config.search]}`" @click="remove(row)"><Trash2 :size="16" /></button></td></tr></tbody></table></div><p v-else class="p-14 text-center text-sm text-slate-400">暂无匹配记录。</p></div>
      <footer class="flex items-center justify-between border-t border-slate-100 px-5 py-4 text-xs text-slate-400"><span>共 {{ total }} 条</span><div v-if="paginated" class="flex items-center gap-3"><span>第 {{ page }} 页</span><button class="button-secondary p-2" aria-label="上一页" :disabled="busy || page <= 1" @click="move(-1)"><ArrowLeft :size="15" /></button><button class="button-secondary p-2" aria-label="下一页" :disabled="busy || page * 10 >= total" @click="move(1)"><ArrowRight :size="15" /></button></div></footer>
    </div>
    <dialog ref="modal" class="m-auto max-h-[90vh] w-[min(94vw,42rem)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-800 shadow-xl backdrop:bg-slate-950/40" @cancel="saving && $event.preventDefault()"><header class="flex items-center justify-between border-b border-slate-100 px-6 py-5"><h2 class="text-lg font-semibold">{{ editing ? '编辑' : '新建' }}{{ config.title }}</h2><button type="button" aria-label="关闭表单" :disabled="saving" @click="modal?.close()"><X :size="20" /></button></header><form class="space-y-5 p-6" @submit.prevent="save"><div class="grid gap-5 sm:grid-cols-2"><div v-for="field in visibleFields" :key="field.key" :class="field.type === 'textarea' || field.type === 'multiple' ? 'sm:col-span-2' : ''"><label :for="`field-${field.key}`" class="mb-2 block text-sm font-medium">{{ field.label }}<span v-if="field.required" aria-hidden="true" class="ml-1 text-rose-500">*</span></label><select v-if="field.type === 'select' || field.type === 'multiple'" :aria-label="field.label" :id="`field-${field.key}`" v-model="form[field.key]" class="field" :multiple="field.type === 'multiple'" :size="field.type === 'multiple' ? 5 : undefined" :required="field.required" :disabled="saving"><option v-for="option in options(field)" :key="String(option.value)" :value="option.value">{{ option.label }}</option></select><textarea v-else-if="field.type === 'textarea'" :aria-label="field.label" :id="`field-${field.key}`" v-model="form[field.key]" class="field" rows="3" maxlength="500" :disabled="saving" /><input v-else :aria-label="field.label" :id="`field-${field.key}`" v-model="form[field.key]" class="field" :type="field.type || 'text'" :required="field.required" :disabled="saving" :min="field.type === 'number' ? 0 : undefined" :minlength="field.type === 'password' ? 12 : undefined" :maxlength="field.type === 'password' ? 64 : 200" :autocomplete="field.type === 'password' ? 'new-password' : 'off'" /></div></div><p v-if="formError" role="alert" class="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{{ formError }}</p><footer class="flex justify-end gap-3 border-t border-slate-100 pt-5"><button type="button" class="button-secondary" :disabled="saving" @click="modal?.close()">取消</button><button type="submit" class="button" :disabled="saving">{{ saving ? '处理中…' : '保存' }}</button></footer></form></dialog>
  </section>
</template>
