<script setup lang="ts">
import { computed, defineComponent, h, markRaw, onBeforeUnmount, onMounted, ref, watch, type Component, type VNode } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Sparkles, LayoutDashboard, Users, ShieldCheck, Building2, BookOpen, Workflow, Menu as MenuIcon, ChevronRight, ChevronDown, SlidersHorizontal, ListTree, Briefcase, Paperclip, X } from '@lucide/vue'
import { useSession } from '../stores/session'
import ThemeButton from '../features/theme/ThemeButton.vue'
import PersonalCenter from '../components/PersonalCenter.vue'
import UserAvatar from '../components/UserAvatar.vue'
import TodoReminder from '../components/TodoReminder.vue'
import WorkspacePage from '../features/workspace/WorkspacePage.vue'
import WorkspaceTabs from '../features/workspace/WorkspaceTabs.vue'
import { hasBizExampleMenu, isMenuGroup, MAX_WORKSPACE_TABS, menuKey, workspaceMenus, type WorkspaceMenuLeaf } from '../features/workspace/model'
import { workspace, type WorkspaceTab } from '../features/workspace/runtime'
const session=useSession(),route=useRoute(),router=useRouter(),open=ref(false),personal=ref<InstanceType<typeof PersonalCenter>>()
const {tabs,notice,active:activeTab}=workspace
const icons={home:LayoutDashboard,users:Users,shield:ShieldCheck,building:Building2,book:BookOpen,workflow:Workflow,tree:ListTree,settings:SlidersHorizontal,briefcase:Briefcase,file:Paperclip}
function leafAllowed(menu: WorkspaceMenuLeaf) {
  return (!menu.permission || session.can(menu.permission)) && (!menu.bizExample || hasBizExampleMenu(session.menus)) && (!menu.reports || session.exportsEnabled)
}
type IconComp = (typeof icons)[keyof typeof icons]
type NavLeaf = Omit<WorkspaceMenuLeaf, 'icon'> & { kind: 'leaf'; icon: IconComp }
type NavChild = Omit<WorkspaceMenuLeaf, 'icon'> & { icon: IconComp }
type NavGroup = { kind: 'group'; title: string; icon: IconComp; children: NavChild[] }
type NavItem = NavLeaf | NavGroup
function toLeaf(menu: WorkspaceMenuLeaf): NavLeaf {
  const { icon: iconKey, ...rest } = menu
  return { kind: 'leaf', ...rest, icon: icons[iconKey as keyof typeof icons] }
}
function toChild(menu: WorkspaceMenuLeaf): NavChild {
  const { icon: iconKey, ...rest } = menu
  return { ...rest, icon: icons[iconKey as keyof typeof icons] }
}
const nav = computed((): NavItem[] => {
  const items: NavItem[] = []
  for (const node of workspaceMenus) {
    if (!isMenuGroup(node)) {
      if (leafAllowed(node)) items.push(toLeaf(node))
      continue
    }
    const children = node.children.filter(leafAllowed).map(toChild)
    if (children.length) items.push({ kind: 'group', title: node.title, icon: icons[node.icon as keyof typeof icons], children })
  }
  return items
})
const expanded = ref<Record<string, boolean>>({})
watch(nav, items => {
  const next = { ...expanded.value }
  for (const item of items) {
    if (item.kind !== 'group') continue
    if (next[item.title] === undefined) next[item.title] = item.children.some(child => menuKey(route.path) === child.path)
  }
  expanded.value = next
}, { immediate: true })
watch(() => route.path, path => {
  const key = menuKey(path)
  for (const item of nav.value) {
    if (item.kind === 'group' && item.children.some(child => child.path === key)) expanded.value = { ...expanded.value, [item.title]: true }
  }
})
const factories=new Map<string,Component>()
function hostName(tab:WorkspaceTab){return 'WorkspacePage_'+workspace.epoch.value+'_'+tab.key.replace(/[^a-z0-9]/gi,'_')+'_'+tab.version}
const included=computed(()=>tabs.value.map(hostName))
function hostFor(tab:WorkspaceTab){const name=hostName(tab);if(!factories.has(name))factories.set(name,markRaw(defineComponent({name,inheritAttrs:false,setup(_props,{attrs}){return()=>h(WorkspacePage,{tab:attrs.tab as WorkspaceTab,view:attrs.view as VNode})}})));return factories.get(name)!}
watch(included,names=>{for(const name of factories.keys())if(!names.includes(name))factories.delete(name)})
function menuTarget(path:string){return tabs.value.find(tab=>tab.key===path)?.fullPath||path}
function toggleGroup(title:string){expanded.value={...expanded.value,[title]:!expanded.value[title]}}
async function logout(){
 if(personal.value&&!personal.value.canLeave())return
 const keys=tabs.value.map(tab=>tab.key);if(!workspace.authorize(keys,'退出'))return
 keys.forEach(key=>workspace.approved.add(key))
 try{try{if(!(await session.logout()))return}catch{/* Session clear still runs on server failure. */}await router.replace('/login')}
 finally{keys.forEach(key=>workspace.approved.delete(key))}
}
function beforeUnload(event:BeforeUnloadEvent){if(personal.value?.isDirty||personal.value?.isBusy||tabs.value.some(tab=>{const value=workspace.state(tab.key);return value.dirty||value.busy})){event.preventDefault();event.returnValue=''}}
onMounted(()=>window.addEventListener('beforeunload',beforeUnload));onBeforeUnmount(()=>window.removeEventListener('beforeunload',beforeUnload))
</script>
<template>
 <div class="workspace-shell">
  <button v-if="open" aria-label="关闭导航" class="fixed inset-0 z-60 bg-slate-950/40 lg:hidden" @click="open=false"/>
  <aside :class="open?'translate-x-0':'-translate-x-full lg:translate-x-0'" class="fixed inset-y-0 left-0 z-70 flex w-64 flex-col border-r border-slate-200 bg-white px-5 py-7 transition-transform">
   <RouterLink to="/" class="mb-10 flex items-center gap-3 px-3 text-xl font-semibold tracking-tight"><span class="rounded-xl bg-slate-950 p-2 text-indigo-200"><Sparkles :size="22"/></span>Twinkle</RouterLink>
   <p class="eyebrow mb-4 px-3">WORKSPACE</p>
   <nav aria-label="主导航" class="min-h-0 space-y-1.5 overflow-y-auto">
    <template v-for="item in nav" :key="item.kind==='leaf'?item.path:item.title">
     <RouterLink v-if="item.kind==='leaf'" :to="menuTarget(item.path)" :class="menuKey(route.path)===item.path?'bg-indigo-50 font-semibold text-indigo-700':'text-slate-500 hover:bg-slate-50 hover:text-slate-900'" class="flex items-center gap-3 rounded-xl px-3 py-3 text-sm transition" @click="open=false"><component :is="item.icon" :size="18"/>{{ item.title }}<ChevronRight v-if="menuKey(route.path)===item.path" :size="14" class="ml-auto"/></RouterLink>
     <div v-else class="space-y-1">
      <button type="button" class="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900" :aria-expanded="!!expanded[item.title]" @click="toggleGroup(item.title)"><component :is="item.icon" :size="18"/><span class="flex-1">{{ item.title }}</span><ChevronDown :size="14" class="transition-transform" :class="expanded[item.title]?'rotate-0':'-rotate-90'"/></button>
      <div v-show="expanded[item.title]" class="space-y-1 border-l border-slate-100 ml-5 pl-2">
       <RouterLink v-for="child in item.children" :key="child.path" :to="menuTarget(child.path)" :class="menuKey(route.path)===child.path?'bg-indigo-50 font-semibold text-indigo-700':'text-slate-500 hover:bg-slate-50 hover:text-slate-900'" class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition" @click="open=false"><component :is="child.icon" :size="16"/>{{ child.title }}</RouterLink>
      </div>
     </div>
    </template>
   </nav>
   <div class="mt-auto shrink-0 rounded-xl bg-slate-50 p-4"><p class="text-xs font-semibold text-slate-700">为下一次创造做好准备</p><p class="mt-2 text-xs leading-5 text-slate-400">可靠基座，轻盈体验。<br/>Twinkle Scaffold · 0.1</p></div>
  </aside>
  <header class="workspace-topbar"><button class="icon-button workspace-navigation-toggle" aria-label="打开导航" :aria-expanded="open" @click="open=!open"><MenuIcon :size="18"/></button><WorkspaceTabs/><div class="workspace-account"><ThemeButton/><TodoReminder v-if="session.workbenchVersion>=2"/><button type="button" class="account-trigger" aria-label="打开个人中心" title="个人中心" @click="personal?.open()"><UserAvatar :avatar="session.user?.avatar"/></button></div></header>
  <div v-if="notice" role="alert" class="workspace-notice"><span>{{ notice }}</span><button type="button" class="icon-button icon-button-ghost" aria-label="关闭提示" @click="notice=''"><X :size="14"/></button></div>
  <main id="main" class="workspace-content"><RouterView v-slot="{Component}"><KeepAlive :include="included" :max="MAX_WORKSPACE_TABS"><component :is="hostFor(activeTab)" v-if="Component&&activeTab?.route" :key="hostName(activeTab)" :tab="activeTab" :view="Component"/></KeepAlive></RouterView></main>
 <PersonalCenter ref="personal" @logout="logout"/>
 </div>
</template>
<style scoped>
.workspace-shell { height:100dvh; min-height:0; }
.workspace-topbar { position:relative; z-index:50; display:flex; align-items:center; gap:8px; height:var(--workspace-header); padding-inline:12px; border-bottom:1px solid var(--line); background:var(--surface); }
.workspace-account { display:flex; align-items:center; flex-shrink:0; gap:6px; }
.workspace-content { width:100%; max-width:none; height:calc(100dvh - var(--workspace-header)); margin:0; padding:var(--workspace-padding); overflow:hidden; }
@media(min-width:1024px){.workspace-shell{padding-left:var(--workspace-sidebar)}.workspace-shell .workspace-navigation-toggle{display:none}.workspace-shell>aside{width:var(--workspace-sidebar);padding:16px 12px}.workspace-shell>aside>a{margin-bottom:20px;font-size:18px}.workspace-shell>aside nav a{padding-top:9px;padding-bottom:9px}}
</style>
