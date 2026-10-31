<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { X, Save, LogOut } from '@lucide/vue'
import DrawerPanel from './DrawerPanel.vue'
import UserAvatar from './UserAvatar.vue'
import { profileApi, profileInput, profilePayload, type Profile } from '../api/profile'
import { useSession } from '../stores/session'
import { getToken } from '../features/auth/token'
const emit = defineEmits<{ logout: [] }>(),
  session = useSession(),
  panel = ref<InstanceType<typeof DrawerPanel>>(),
  editor = ref<HTMLFormElement>()
const profile = ref<Profile>(),
  form = ref(profileInput()),
  baseline = ref(''),
  loading = ref(false),
  saving = ref(false),
  error = ref(''),
  notice = ref('')
const dirty = computed(
  () =>
    !!panel.value?.isOpen &&
    !!baseline.value &&
    JSON.stringify(profilePayload(form.value)) !== baseline.value,
)
let controller: AbortController | undefined
function canLeave() {
  return !saving.value && (!dirty.value || window.confirm('个人信息尚未保存，确认放弃本次修改？'))
}
async function load() {
  controller?.abort()
  const current = new AbortController()
  controller = current
  const owner = String(session.user?.userId),
    token = getToken()
  loading.value = true
  error.value = ''
  try {
    const result = await profileApi.get(current.signal)
    if (
      current.signal.aborted ||
      token !== getToken() ||
      String(result.user.userId) !== owner ||
      String(session.user?.userId) !== owner
    )
      return
    profile.value = result
    form.value = profileInput(result.user)
    baseline.value = JSON.stringify(profilePayload(form.value))
  } catch (cause) {
    if (!current.signal.aborted)
      error.value = cause instanceof Error ? cause.message : '读取个人信息失败'
  } finally {
    if (controller === current) loading.value = false
  }
}
async function open() {
  if (panel.value?.isOpen || loading.value) return
  profile.value = undefined
  baseline.value = ''
  notice.value = ''
  await panel.value?.showModal()
  await load()
}
function closed() {
  controller?.abort()
  loading.value = false
  profile.value = undefined
  baseline.value = ''
  form.value = profileInput()
  error.value = ''
  notice.value = ''
}
function reload() {
  if (canLeave()) void load()
}
async function save() {
  if (saving.value || loading.value || !profile.value || !editor.value?.reportValidity()) return
  saving.value = true
  error.value = ''
  notice.value = ''
  const current = controller
  let saved = false
  try {
    await profileApi.update(form.value, current?.signal)
    saved = true
    baseline.value = JSON.stringify(profilePayload(form.value))
    await session.refreshUser(current?.signal)
    await load()
    notice.value = '个人信息已保存。'
  } catch (cause) {
    if (!current?.signal.aborted) {
      error.value = cause instanceof Error ? cause.message : '保存失败，输入已保留'
      if (saved) notice.value = '修改已保存，但身份刷新失败，请重新读取。'
    }
  } finally {
    saving.value = false
  }
}
defineExpose({ open, canLeave, isDirty: dirty, isBusy: saving })
onBeforeUnmount(() => controller?.abort())
</script>
<template>
  <DrawerPanel
    ref="panel"
    title="个人中心"
    class="profile-panel"
    :busy="saving"
    :before-close="canLeave"
    @close="closed"
    ><header class="dialog-header">
      <h2 tabindex="-1" data-panel-focus>个人中心</h2>
      <button
        type="button"
        class="icon-button"
        aria-label="关闭个人中心"
        :disabled="saving"
        @click="panel?.requestClose()"
      >
        <X :size="16" />
      </button>
    </header>
    <form ref="editor" class="drawer-form" @submit.prevent="save">
      <div class="drawer-body">
        <p v-if="loading" role="status" class="panel-empty">正在读取个人信息…</p>
        <p v-if="notice" role="status" class="profile-notice">{{ notice }}</p>
        <div v-if="error" role="alert" class="profile-error">
          {{ error }}
          <button v-if="!saving" type="button" class="button-link" @click="reload">重新读取</button>
        </div>
        <template v-if="profile"
          ><div class="profile-identity">
            <UserAvatar :avatar="session.user?.avatar" />
            <div>
              <strong>{{ profile.user.nickName || profile.user.userName }}</strong>
              <p>{{ profile.user.userName }}</p>
            </div>
          </div>
          <dl class="profile-summary">
            <dt>账号</dt>
            <dd>{{ profile.user.userName }}</dd>
            <dt>所属组织</dt>
            <dd>{{ profile.user.dept?.deptName || '—' }}</dd>
            <dt>角色</dt>
            <dd>{{ profile.roleGroup || '—' }}</dd>
            <dt>岗位</dt>
            <dd>{{ profile.postGroup || '—' }}</dd>
          </dl>
          <fieldset class="profile-fields" :disabled="saving || loading">
            <legend class="sr-only">可修改的个人信息</legend>
            <label
              >昵称<input
                v-model="form.nickName"
                class="field"
                required
                maxlength="30"
                autocomplete="nickname" /></label
            ><label
              >邮箱<input
                v-model="form.email"
                class="field"
                type="email"
                maxlength="50"
                autocomplete="email" /></label
            ><label
              >手机号码<input
                v-model="form.phonenumber"
                class="field"
                type="tel"
                maxlength="11"
                autocomplete="tel" /></label
            ><label
              >性别<select v-model="form.sex" class="field">
                <option value="2">未设置</option>
                <option value="0">男</option>
                <option value="1">女</option>
              </select></label
            >
          </fieldset></template
        >
      </div>
      <footer class="dialog-footer drawer-footer profile-footer">
        <button
          type="button"
          class="button-secondary button-danger"
          :disabled="saving"
          @click="emit('logout')"
        >
          <LogOut :size="14" />退出登录
        </button>
        <div class="page-actions">
          <button
            type="button"
            class="button-secondary"
            :disabled="saving"
            @click="panel?.requestClose()"
          >
            取消</button
          ><button type="submit" class="button" :disabled="saving || loading || !profile || !dirty">
            <Save :size="14" />{{ saving ? '保存中…' : '保存' }}
          </button>
        </div>
      </footer>
    </form></DrawerPanel
  >
</template>
