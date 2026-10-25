<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import { Plus, Trash2, X, Save, Send, FileText } from '@lucide/vue'
import { suppliersApi, type SupplierInput, type SupplierAttachment, type Supplier } from '../api/suppliers'
import { upload } from '../api/files'
import { editable, newContact, normalizeSupplier, supplierInput, supplierStates, validationMessage } from '../features/supplier/model'
import { useSupplierWorkspace } from '../features/supplier/workspace'
import { useSession } from '../stores/session'
import CopyButton from '../components/CopyButton.vue'
import { useWorkspaceRouter, useWorkspaceState, useWorkspaceLeave } from '../features/workspace/context'
const route = useRoute(), router = useWorkspaceRouter(), session = useSession(), workspace = useSupplierWorkspace()
const form = ref<SupplierInput>(supplierInput()), initial = ref(''), keys = ref<string[]>([]), source = ref<Supplier>()
const loading = ref(false), saving = ref(false), permitted = ref(false), error = ref(''), duplicate = ref(false)
const qualifications = ref<SupplierAttachment[]>([]), uploading = ref(false), editorForm = ref<HTMLFormElement>()
let controller: AbortController | undefined, duplicateController: AbortController | undefined
const id = computed(() => typeof route.params.id === 'string' ? route.params.id : undefined)
const dirty = computed(() => initial.value !== '' && JSON.stringify(form.value) !== initial.value)
const workspaceLeave=useWorkspaceLeave()
useWorkspaceState(()=>({dirty:dirty.value,busy:saving.value||uploading.value}))
function closePanel() { void router.push({path:'/suppliers',query:route.query}) }
async function load() {
  controller?.abort(); duplicateController?.abort(); const current = new AbortController(); controller = current
  loading.value = true; error.value = ''; permitted.value = false; duplicate.value = false; initial.value = ''; source.value = undefined
  try {
    if (id.value) {
      const row = await suppliersApi.detail(id.value, current.signal)
      if (current.signal.aborted) return
      permitted.value = editable(row, session.user?.userId) && session.can('supplier:edit')
      if (!permitted.value) throw new Error('当前资料只读或非本人申请，不能编辑。')
      source.value = row; form.value = supplierInput(row); qualifications.value = row.qualifications || []
    } else {
      permitted.value = session.can('supplier:add'); if (!permitted.value) throw new Error('没有新增供应商权限。')
      form.value = supplierInput(); qualifications.value = []
    }
    keys.value = form.value.contacts.map(() => crypto.randomUUID()); initial.value = JSON.stringify(form.value)
  } catch (cause) { if (!current.signal.aborted) error.value = cause instanceof Error ? cause.message : '读取资料失败' }
  finally { if (controller === current) loading.value = false }
}
function addContact() { if (form.value.contacts.length < 30) { form.value.contacts.push(newContact()); keys.value.push(crypto.randomUUID()) } }
function removeContact(index: number) { form.value.contacts.splice(index,1); keys.value.splice(index,1) }
function primary(index: number, selected: boolean) { form.value.contacts.forEach((contact,i) => { contact.primaryContact = selected && i === index }) }
async function checkName() {
  duplicateController?.abort(); duplicate.value = false
  if (!form.value.supplierName.trim() || !session.can('supplier:query')) return
  const current = new AbortController(); duplicateController = current
  try { const result = await suppliersApi.duplicate(form.value.supplierName.trim(), id.value, current.signal); if (!current.signal.aborted) duplicate.value = result }
  catch { /* Name hints are non-blocking. Authoritative validation remains server-side. */ }
}
async function addFiles(event: Event) {
  const input = event.target as HTMLInputElement
  if (uploading.value || saving.value) return
  uploading.value = true; error.value = ''
  try {
    for (const file of Array.from(input.files || [])) {
      if (qualifications.value.length >= 10) throw new Error('资质附件最多10份。')
      if (!['application/pdf','image/png','image/jpeg'].includes(file.type) || file.size >= 20*1024*1024) throw new Error('请选择20MiB以内的PDF、JPEG或PNG文件。')
      const result = await upload(file)
      if (controller?.signal.aborted) return
      if (typeof result.data !== 'string' || !result.data) throw new Error('上传未返回有效文件标识。')
      qualifications.value.push({fileId:result.data,fileName:file.name,contentType:file.type})
      form.value.qualificationFileIds = qualifications.value.map(row => row.fileId)
    }
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '上传失败，已有选择仍保留' }
  finally { uploading.value = false; input.value = '' }
}
function removeFile(index: number) { qualifications.value.splice(index,1); form.value.qualificationFileIds = qualifications.value.map(row => row.fileId) }
async function save(submit: boolean) {
  if (saving.value || uploading.value || !permitted.value) return
  if (!editorForm.value?.reportValidity()) return
  const input = normalizeSupplier(form.value); error.value = validationMessage(input, submit); if (error.value) return
  if (submit && !window.confirm('确认保存并提交两级审批？审批期间资料只读，驳回后可修改重提。')) return
  saving.value = true; error.value = ''; const current = controller
  try {
    let target = id.value
    if (target) await suppliersApi.update(target,input,submit,current?.signal)
    else target = await suppliersApi.create(input,submit,current?.signal)
    initial.value = JSON.stringify(form.value)
    await workspace.refresh()
    saving.value = false
    await router.replace({path:`/suppliers/${target}`,query:route.query})
  } catch (cause) { if (!current?.signal.aborted) error.value = cause instanceof Error ? cause.message : '保存失败，请保留输入后重试' }
  finally { saving.value = false }
}
function mayLeave(to: { path: string }) { if (to.path === '/login' || workspaceLeave(to)) return true; if (saving.value || uploading.value) return false; return !dirty.value || window.confirm('资料尚未保存，确认离开并放弃本次修改？') }
function beforeUnload(event: BeforeUnloadEvent) { if (dirty.value || saving.value || uploading.value) { event.preventDefault(); event.returnValue = '' } }
onBeforeRouteLeave(mayLeave); onBeforeRouteUpdate(mayLeave)
watch(() => route.params.id, load, { immediate: true })
window.addEventListener('beforeunload', beforeUnload)
onBeforeUnmount(() => { controller?.abort(); duplicateController?.abort(); window.removeEventListener('beforeunload',beforeUnload) })
</script>
<template>
  <article class="supplier-panel" :aria-busy="loading || saving || uploading">
    <header class="supplier-panel-header"><div class="min-w-0"><div class="flex flex-wrap items-center gap-2"><h1 tabindex="-1" data-panel-focus>{{ id ? '编辑供应商' : '新增供应商' }}</h1><span v-if="source" class="supplier-status" :data-status="source.approvalStatus">{{ supplierStates[source.approvalStatus as keyof typeof supplierStates] || source.approvalStatus }}</span></div><div class="supplier-header-meta"><span class="copy-field"><span>{{ source?.supplierCode || '编号保存时自动生成' }}</span><CopyButton :text="source?.supplierCode" label="供应商编号"/></span><span>草稿至少名称，提交需一位有效联系人</span></div></div><button class="supplier-icon-button" aria-label="关闭供应商窗口" :disabled="saving || uploading" @click="closePanel"><X :size="18"/></button></header>
    <div class="supplier-panel-scroll supplier-editor-body">
      <p v-if="loading" role="status" class="supplier-empty">正在读取资料…</p><p v-if="error" role="alert" class="supplier-alert supplier-alert-error mt-3">{{ error }}</p>
      <form v-if="permitted && !loading" id="supplier-editor-form" ref="editorForm" @submit.prevent="save(false)">
        <fieldset :disabled="saving" class="supplier-section"><legend class="sr-only">供应商基本资料</legend><h2 class="supplier-section-title"><span>基本信息</span><span class="supplier-muted">资料审核 → 准入复核</span></h2><div class="supplier-form-grid"><label class="span-two">供应商名称 <input v-model="form.supplierName" class="field" required maxlength="200" aria-required="true" @blur="checkName"/></label><label>简称<input v-model="form.shortName" class="field" maxlength="100"/></label><label>统一社会信用代码<input v-model="form.creditCode" class="field" maxlength="18" placeholder="可留空"/></label><label class="span-two">地址<input v-model="form.address" class="field" maxlength="500"/></label><label class="span-all">备注<textarea v-model="form.remark" class="field" rows="2" maxlength="1000"/></label></div><p v-if="duplicate" role="status" class="supplier-alert supplier-alert-warning mt-3">存在同名供应商，请核对是否重复；确认后仍可保存。</p></fieldset>
        <fieldset :disabled="saving" class="supplier-section"><legend class="sr-only">联系人明细</legend><h2 class="supplier-section-title"><span>联系人 <span class="supplier-muted">{{ form.contacts.length }} / 30</span></span><button type="button" class="button-secondary" :disabled="form.contacts.length >= 30" @click="addContact"><Plus :size="14"/>添加联系人</button></h2><div class="supplier-subtable"><table v-if="form.contacts.length" class="supplier-table supplier-contact-editor"><colgroup><col style="width:40px"/><col style="width:120px"/><col style="width:120px"/><col style="width:145px"/><col style="width:195px"/><col style="width:68px"/><col style="width:54px"/></colgroup><thead><tr><th>#</th><th>姓名</th><th>职务</th><th>电话</th><th>邮箱</th><th>主联系人</th><th>操作</th></tr></thead><tbody><tr v-for="(contact,index) in form.contacts" :key="keys[index]"><td>{{ index+1 }}</td><td><input v-model="contact.name" class="field" maxlength="100" :aria-label="`联系人姓名 ${index+1}`"/></td><td><input v-model="contact.position" class="field" maxlength="100" :aria-label="`联系人职务 ${index+1}`"/></td><td><input v-model="contact.phone" class="field" maxlength="40" type="tel" :aria-label="`联系人电话 ${index+1}`"/></td><td><input v-model="contact.email" class="field" maxlength="254" type="email" :aria-label="`联系人邮箱 ${index+1}`"/></td><td class="text-center"><input type="checkbox" :checked="contact.primaryContact" :aria-label="`主联系人 ${index+1}`" @change="primary(index,($event.target as HTMLInputElement).checked)"/></td><td><button type="button" class="supplier-text-button text-rose-600" :aria-label="`移除第${index+1}位联系人`" @click="removeContact(index)"><Trash2 :size="14"/></button></td></tr></tbody></table><p v-else class="supplier-empty">尚未添加联系人，保存草稿时可留空。</p></div><p class="supplier-muted mt-2">提交时每位联系人需姓名及电话或邮箱，最多一位主联系人。</p></fieldset>
        <fieldset :disabled="saving || uploading" class="supplier-section"><legend class="sr-only">资质附件</legend><h2 class="supplier-section-title"><span>资质附件 <span class="supplier-muted">可选 · {{ qualifications.length }} / 10</span></span></h2><label class="flex flex-wrap items-center gap-3 text-xs"><span>上传资质</span><input type="file" accept="application/pdf,image/jpeg,image/png" multiple class="field max-w-sm" @change="addFiles"/></label><p class="supplier-muted mt-2">PDF、JPEG或PNG，单份小于20MiB。保存后解除关联不删除存储文件。</p><p v-if="uploading" role="status" class="supplier-muted mt-2">正在上传，完成后才能保存…</p><ul class="supplier-file-list mt-3"><li v-for="(file,index) in qualifications" :key="file.fileId" class="supplier-file-item"><FileText :size="14" class="shrink-0"/><span>{{ file.fileName }}</span><button type="button" class="supplier-text-button shrink-0" :aria-label="`移除资质 ${file.fileName}`" @click="removeFile(index)">移除</button></li></ul></fieldset>
      </form>
    </div>
    <footer class="supplier-panel-footer"><span class="supplier-muted">{{ source?.approvalStatus==='returned' ? '修改后在原流程重新提交，保留审批历史' : '保存草稿可稍后完善，提交后资料只读' }}</span><div class="supplier-panel-footer-actions"><button type="button" class="button-secondary" :disabled="saving || uploading" @click="closePanel">取消</button><button v-if="permitted" type="submit" form="supplier-editor-form" class="button-secondary" :disabled="saving || uploading"><Save :size="14"/>{{ saving ? '正在保存…' : '保存草稿' }}</button><button v-if="permitted && session.can('supplier:submit')" type="button" class="button" :disabled="saving || uploading" @click="save(true)"><Send :size="14"/>保存并提交</button></div></footer>
  </article>
</template>
