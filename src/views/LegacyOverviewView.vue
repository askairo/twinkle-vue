<script setup lang="ts">
import { computed } from 'vue'
import { ArrowUpRight, ShieldCheck, Layers, Workflow, Sparkles } from '@lucide/vue'
import { useSession } from '../stores/session'
import PageHeader from '../components/PageHeader.vue'
const session = useSession()
const menuCount = computed(() =>
  session.menus.reduce((count, menu) => count + 1 + (menu.children?.length || 0), 0),
)
</script>
<template>
  <div class="page-workspace page-scroll">
    <PageHeader
      :title="`你好，${session.user?.nickName || '开发者'} ✦`"
      description="Twinkle 工作空间"
    />
    <section aria-label="当前会话" class="grid gap-2 md:grid-cols-3">
      <div
        v-for="card in [
          { label: '当前身份', value: session.user?.userName || '—', icon: ShieldCheck },
          { label: '已授权菜单', value: menuCount, icon: Layers },
          { label: '权限条目', value: session.permissions.length, icon: Workflow },
        ]"
        :key="card.label"
        class="panel content-panel"
      >
        <component :is="card.icon" class="mb-5 text-indigo-500" :size="21" />
        <p class="text-xs text-slate-400">{{ card.label }}</p>
        <p class="mt-2 truncate text-2xl font-semibold">{{ card.value }}</p>
      </div>
    </section>
    <section class="panel content-panel relative flex-1 min-h-56 overflow-hidden">
      <div class="absolute right-6 top-5 text-indigo-100">
        <Sparkles :size="120" :stroke-width="1" />
      </div>
      <p class="eyebrow relative">BUILT FOR BUILDERS</p>
      <h2 class="relative mt-4 text-2xl font-semibold">从基础能力，到你的下一款产品。</h2>
      <p class="relative mt-4 max-w-xl text-sm leading-7 text-slate-500">
        统一的身份与权限、清晰的分层、可复用的审批机制。这里展示当前会话的真实授权信息，不使用演示统计冒充业务数据。
      </p>
      <RouterLink
        v-if="session.can('system:user:list')"
        to="/system/user"
        class="button relative mt-7"
        >查看系统用户<ArrowUpRight :size="16"
      /></RouterLink>
    </section>
    <section class="panel content-panel">
      <h2 class="text-sm font-semibold">已连接的服务菜单</h2>
      <p class="mt-2 text-xs text-slate-400">
        来自当前账号的 getRouters 响应，尚未接入的页面不会伪装成可用功能。
      </p>
      <div v-if="session.menus.length" class="mt-4 flex flex-wrap gap-2">
        <span
          v-for="(menu, index) in session.menus.filter(item => !item.hidden)"
          :key="index"
          class="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600"
          >{{ menu.meta?.title || menu.name || menu.path }}</span
        >
      </div>
      <p v-else class="mt-4 text-sm text-slate-400">当前账号暂无授权菜单，请联系管理员配置。</p>
    </section>
  </div>
</template>
