<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, Sparkles, ShieldCheck, RefreshCw } from '@lucide/vue'
import { sessionApi } from '../api/session'
import { useSession } from '../stores/session'
import ThemeButton from '../features/theme/ThemeButton.vue'

const session = useSession()
const router = useRouter()
const username = ref('')
const password = ref('')
const code = ref('')
const uuid = ref('')
const image = ref('')
const captchaRequired = ref(false)
const error = ref('')
const busy = ref(false)
const ready = ref(false)
async function captcha() {
  ready.value = false
  try {
    const result = await sessionApi.captcha()
    captchaRequired.value = result.captchaEnabled !== false
    image.value = typeof result.img === 'string' ? `data:image/png;base64,${result.img}` : ''
    uuid.value = typeof result.uuid === 'string' ? result.uuid : ''
    code.value = ''
    ready.value = true
    error.value = ''
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '验证码加载失败'
  }
}
async function submit() {
  busy.value = true
  error.value = ''
  try {
    await session.login({
      username: username.value.trim(),
      password: password.value,
      code: code.value,
      uuid: uuid.value,
    })
    password.value = ''
    await router.replace('/')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '登录失败'
    if (captchaRequired.value) {
      const message = error.value
      await captcha()
      error.value = message
    }
  } finally {
    busy.value = false
  }
}
onMounted(captcha)
</script>

<template>
  <main class="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
    <section
      class="brand-panel theme-dark relative hidden overflow-hidden p-14 lg:flex lg:flex-col lg:justify-between"
      data-theme="dark"
    >
      <div
        class="brand-glow pointer-events-none absolute -left-32 top-32 h-96 w-96 rounded-full blur-3xl"
      />
      <a
        href="/"
        class="relative flex w-fit items-center gap-3 text-xl font-semibold tracking-tight"
        ><Sparkles class="text-slate-400" :size="30" /> Twinkle</a
      >
      <div class="relative max-w-lg">
        <p class="eyebrow mb-6">BUILD SOMETHING BRIGHT.</p>
        <h1 class="text-6xl leading-[1.15] font-semibold tracking-tight">
          让好的想法，<br />有一个好的起点。
        </h1>
        <p class="mt-7 max-w-md text-base leading-8 text-slate-500">
          从可靠的基础开始。将身份、权限、流程和日常协作，收进一个清晰的工作空间。
        </p>
      </div>
      <div class="relative flex items-center gap-2 text-xs text-slate-500">
        <ShieldCheck :size="16" /> 自有数据 · 清晰权限 · 可扩展架构
      </div>
    </section>
    <section class="relative flex items-center justify-center p-6 sm:p-12">
      <div class="absolute right-5 top-5 sm:right-10 sm:top-8"><ThemeButton /></div>
      <div class="w-full max-w-sm">
        <div class="mb-12 flex items-center gap-2 font-semibold lg:hidden">
          <Sparkles class="text-slate-500" /> Twinkle
        </div>
        <p class="eyebrow">WELCOME TO TWINKLE</p>
        <h2 class="mt-4 text-3xl font-semibold tracking-tight">欢迎回来</h2>
        <p class="mt-3 text-sm text-slate-500">登录你的 Twinkle 工作空间。</p>
        <form class="mt-10 space-y-5" @submit.prevent="submit">
          <div>
            <label class="mb-2 block text-sm font-medium" for="username">用户名</label
            ><input
              id="username"
              v-model="username"
              class="field"
              autocomplete="username"
              required
              maxlength="30"
              placeholder="输入你的用户名"
            />
          </div>
          <div>
            <label class="mb-2 block text-sm font-medium" for="password">密码</label
            ><input
              id="password"
              v-model="password"
              class="field"
              type="password"
              autocomplete="current-password"
              required
              maxlength="64"
              placeholder="输入密码"
            />
          </div>
          <div v-if="captchaRequired">
            <label class="mb-2 block text-sm font-medium" for="code">验证码</label>
            <div class="flex gap-3">
              <input
                id="code"
                v-model="code"
                class="field min-w-0"
                autocomplete="off"
                required
              /><button
                type="button"
                class="shrink-0 overflow-hidden rounded-xl border border-slate-200"
                aria-label="刷新验证码"
                @click="captcha"
              >
                <img v-if="image" :src="image" alt="登录验证码" class="h-11 w-28 object-contain" />
              </button>
            </div>
          </div>
          <div
            v-if="error"
            role="alert"
            class="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm leading-6 text-rose-700"
          >
            {{ error
            }}<button
              v-if="!ready"
              type="button"
              class="mt-2 flex items-center gap-1 font-medium underline"
              @click="captcha"
            >
              <RefreshCw :size="14" />重新连接
            </button>
          </div>
          <button type="submit" class="button w-full" :disabled="busy || !ready">
            {{ busy ? '正在验证身份…' : '登录工作空间' }}<ArrowRight :size="16" />
          </button>
        </form>
        <p class="mt-8 text-center text-xs leading-6 text-slate-400">
          首次使用？请运行后端初始化工具配置管理员。<br />Twinkle 不提供公开演示账号。
        </p>
      </div>
    </section>
  </main>
</template>
