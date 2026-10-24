<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Sparkles, LayoutDashboard, Users, ShieldCheck, Building2, BookOpen, Workflow, Menu as MenuIcon, LogOut, ChevronRight, SlidersHorizontal, ListTree, Briefcase, Paperclip } from '@lucide/vue'
import { useSession } from '../stores/session'
import ThemeButton from '../features/theme/ThemeButton.vue'
const session = useSession()
const route = useRoute()
const router = useRouter()
const open = ref(false)
const links = computed(() => [
  { path: '/', title: '工作空间', icon: LayoutDashboard, allowed: true },
  { path: '/system/user', title: '人员管理', icon: Users, allowed: session.can('system:user:list') },
  { path: '/system/role', title: '角色权限', icon: ShieldCheck, allowed: session.can('system:role:list') },
  { path: '/system/dept', title: '公司与组织', icon: Building2, allowed: session.can('system:dept:list') },
  { path: '/system/post', title: '岗位管理', icon: Briefcase, allowed: session.can('system:post:list') },
  { path: '/system/menu', title: '菜单管理', icon: ListTree, allowed: session.can('system:menu:list') },
  { path: '/system/dict', title: '数据字典', icon: BookOpen, allowed: session.can('system:dict:list') },
  { path: '/system/data', title: '字典值管理', icon: BookOpen, allowed: session.can('system:dict:list') },
  { path: '/system/config', title: '系统配置', icon: SlidersHorizontal, allowed: session.can('system:config:list') },
  { path: '/applications', title: '通用申请', icon: Workflow, allowed: session.loaded },
  { path: '/definitions', title: '流程定义', icon: ListTree, allowed: session.can('activiti:definition:manage') },
  { path: '/files', title: '文件存储', icon: Paperclip, allowed: session.loaded },
  { path: '/workflow', title: '审批查询', icon: Workflow, allowed: session.loaded },
].filter(link => link.allowed))
async function logout() {
  try { if (!(await session.logout())) return } catch { /* Local credentials are cleared even if the service is unavailable. */ }
  await router.replace('/login')
}
</script>
<template>
  <div class="min-h-screen lg:pl-64">
    <button v-if="open" aria-label="关闭导航" class="fixed inset-0 z-30 bg-slate-950/40 lg:hidden" @click="open = false" />
    <aside :class="open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'" class="fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white px-5 py-7 transition-transform">
      <RouterLink to="/" class="mb-10 flex items-center gap-3 px-3 text-xl font-semibold tracking-tight"><span class="rounded-xl bg-slate-950 p-2 text-indigo-200"><Sparkles :size="22" /></span>Twinkle</RouterLink>
      <p class="eyebrow mb-4 px-3">WORKSPACE</p>
      <nav aria-label="主导航" class="min-h-0 space-y-1.5 overflow-y-auto"><RouterLink v-for="link in links" :key="link.path" :to="link.path" :class="route.path === link.path ? 'bg-indigo-50 font-semibold text-indigo-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'" class="flex items-center gap-3 rounded-xl px-3 py-3 text-sm transition" @click="open = false"><component :is="link.icon" :size="18" />{{ link.title }}<ChevronRight v-if="route.path === link.path" :size="14" class="ml-auto" /></RouterLink></nav>
      <div class="mt-auto shrink-0 rounded-xl bg-slate-50 p-4"><p class="text-xs font-semibold text-slate-700">为下一次创造做好准备</p><p class="mt-2 text-xs leading-5 text-slate-400">可靠基座，轻盈体验。<br />Twinkle Scaffold · 0.1</p></div>
    </aside>
    <header class="flex h-20 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/85 px-5 sm:px-10"><div class="flex min-w-0 items-center gap-3"><button class="button-secondary p-2 lg:hidden" aria-label="打开导航" :aria-expanded="open" @click="open = !open"><MenuIcon :size="18" /></button><span class="hidden text-sm text-slate-400 md:inline">Twinkle</span><span class="hidden text-slate-300 md:inline">/</span><span class="truncate text-sm font-medium">{{ route.meta.title }}</span></div><div class="flex shrink-0 items-center gap-2"><ThemeButton /><span class="hidden text-xs text-slate-400 lg:block">{{ session.user?.nickName || session.user?.userName }}</span><span class="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">{{ (session.user?.nickName || 'T').slice(0, 1) }}</span><button aria-label="退出登录" class="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-900" @click="logout"><LogOut :size="18" /></button></div></header>
    <main id="main" class="mx-auto max-w-7xl p-5 sm:p-10"><RouterView /></main>
  </div>
</template>
