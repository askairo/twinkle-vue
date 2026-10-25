<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronDown, X } from '@lucide/vue'
import { MAX_WORKSPACE_TABS, workspaceTabId, workspacePanelId } from './model'
import { workspace } from './runtime'
const router=useRouter(),{tabs,activeKey}=workspace,expanded=ref(false),overflow=ref(false),host=ref<HTMLElement>(),strip=ref<HTMLElement>()
let observer:ResizeObserver|undefined
function measure(){if(!strip.value)return;const capacity=strip.value.clientWidth+(overflow.value?(host.value?.offsetWidth||0):0);overflow.value=strip.value.scrollWidth>capacity+1}
async function contextMenu(event:MouseEvent|KeyboardEvent,key:string){event.preventDefault();await activate(key);expanded.value=true;await nextTick();host.value?.querySelector<HTMLElement>('.workspace-menu-item')?.focus()}
async function activate(key:string){const tab=tabs.value.find(item=>item.key===key);if(!tab)return;expanded.value=false;await router.push(tab.fullPath);await nextTick();strip.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'})}
async function close(keys:string[]){
 keys=keys.filter(key=>key!=='/');if(!keys.length||!workspace.authorize(keys))return
 keys.forEach(key=>workspace.approved.add(key))
 try{
  if(keys.includes(activeKey.value)){const next=keys.length===1?workspace.fallback(activeKey.value):'/';const failure=await router.push(tabs.value.find(tab=>tab.key===next)?.fullPath||'/');if(failure)return}
  keys.forEach(workspace.remove);expanded.value=false;await nextTick();strip.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({preventScroll:true})
 }finally{keys.forEach(key=>workspace.approved.delete(key))}
}
function refresh(){const tab=workspace.active.value;if(!tab||!workspace.authorize([tab.key],'刷新'))return;tab.version++;expanded.value=false}
async function keydown(event:KeyboardEvent,key:string){
 if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')){await contextMenu(event,key);return}
 const index=tabs.value.findIndex(tab=>tab.key===key);let next=index
 if(event.key==='ArrowRight')next=(index+1)%tabs.value.length
 else if(event.key==='ArrowLeft')next=(index-1+tabs.value.length)%tabs.value.length
 else if(event.key==='Home')next=0
 else if(event.key==='End')next=tabs.value.length-1
 else if(event.key==='Delete'){event.preventDefault();await close([key]);return}else return
 event.preventDefault();await activate(tabs.value[next]!.key);strip.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
}
function revealActive(){void nextTick(()=>{measure();strip.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'})})}
watch(activeKey,revealActive)
watch(()=>tabs.value.map(tab=>`${tab.key}:${workspace.state(tab.key).dirty}`).join('|'),revealActive)
function outside(event:PointerEvent){if(expanded.value&&!host.value?.contains(event.target as Node))expanded.value=false}
onMounted(()=>{document.addEventListener('pointerdown',outside);window.addEventListener('resize',revealActive);observer=new ResizeObserver(measure);if(strip.value)observer.observe(strip.value);revealActive()});onBeforeUnmount(()=>{observer?.disconnect();document.removeEventListener('pointerdown',outside);window.removeEventListener('resize',revealActive)})
</script>
<template>
 <div class="workspace-tabs"><div ref="strip" role="tablist" aria-label="已打开工作页面" class="workspace-tab-strip"><div v-for="tab in tabs" :key="tab.key" class="workspace-tab" :data-active="activeKey===tab.key"><button type="button" role="tab" :id="workspaceTabId(tab.key)" :aria-controls="workspacePanelId(tab.key)" :aria-selected="activeKey===tab.key" :tabindex="activeKey===tab.key?0:-1" :title="tab.title" @click="activate(tab.key)" @keydown="keydown($event,tab.key)" @contextmenu="contextMenu($event,tab.key)"><span>{{ tab.title }}</span><span v-if="workspace.state(tab.key).dirty" class="workspace-dirty" aria-label="未保存">●</span></button><button v-if="tab.key!=='/'" type="button" class="workspace-tab-close" :aria-label="`关闭${tab.title}标签`" :disabled="workspace.state(tab.key).busy" @click="close([tab.key])"><X :size="12"/></button></div></div><div ref="host" class="workspace-tab-tools" @keydown.esc.prevent.stop="expanded=false"><button v-if="overflow" type="button" class="icon-button icon-button-ghost" :aria-label="`已打开页面（${tabs.length}/${MAX_WORKSPACE_TABS}）`" :aria-expanded="expanded" @click="expanded=!expanded"><ChevronDown :size="16"/></button><div v-if="expanded" role="dialog" aria-label="标签管理" class="workspace-tab-menu"><p>{{ tabs.length }} / {{ MAX_WORKSPACE_TABS }} 个页面</p><button v-for="tab in tabs" :key="tab.key" type="button" class="workspace-menu-item" @click="activate(tab.key)">{{ tab.title }}<span v-if="activeKey===tab.key">当前</span></button><hr/><button type="button" class="workspace-menu-item" @click="refresh">刷新当前</button><button type="button" class="workspace-menu-item" @click="close(tabs.filter(tab=>tab.key!==activeKey).map(tab=>tab.key))">关闭其他</button><button type="button" class="workspace-menu-item" @click="close(tabs.map(tab=>tab.key))">关闭全部</button></div></div></div>
</template>
