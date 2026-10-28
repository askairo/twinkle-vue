export const MAX_WORKSPACE_TABS = 8
export interface WorkspaceMenu {path:string; title:string; permission?:string; icon:string; supplier?:boolean; reports?:boolean}
export const workspaceMenus: WorkspaceMenu[] = [
 {path:'/',title:'工作台',icon:'home'},
 {path:'/system/user',title:'人员管理',permission:'system:user:list',icon:'users'},
 {path:'/system/role',title:'角色权限',permission:'system:role:list',icon:'shield'},
 {path:'/system/dept',title:'公司与组织',permission:'system:dept:list',icon:'building'},
 {path:'/system/post',title:'岗位管理',permission:'system:post:list',icon:'briefcase'},
 {path:'/system/menu',title:'菜单管理',permission:'system:menu:list',icon:'tree'},
 {path:'/system/dict',title:'数据字典',permission:'system:dict:list',icon:'book'},
 {path:'/system/data',title:'字典值管理',permission:'system:dict:list',icon:'book'},
 {path:'/system/config',title:'系统配置',permission:'system:config:list',icon:'settings'},
 {path:'/applications',title:'通用申请',icon:'workflow'},
 {path:'/memos',title:'备忘',permission:'memo:list',icon:'book'},
 {path:'/suppliers',title:'供应商准入',permission:'supplier:list',icon:'building',supplier:true},
 {path:'/definitions',title:'流程定义',permission:'activiti:definition:manage',icon:'tree'},
 {path:'/files',title:'文件存储',icon:'file'},
 {path:'/exports',title:'导出中心',icon:'file',reports:true},
 {path:'/workflow',title:'审批查询',icon:'workflow'},
]
interface MenuTree {path:string;children?:MenuTree[]}
export function hasSupplierMenu(menus:MenuTree[]):boolean{return menus.some(menu=>menu.path.replace(/^\//,'')==='suppliers'||hasSupplierMenu(menu.children||[]))}
export const workspaceTabId=(key:string)=>'workspace-tab-'+encodeURIComponent(key)
export const workspacePanelId=(key:string)=>'workspace-panel-'+encodeURIComponent(key)
export function menuKey(path:string) {return workspaceMenus.find(menu=>menu.path===path||(menu.path==='/suppliers'&&path.startsWith('/suppliers/')))?.path||'unavailable'}
/** Restore only static authorized menu keys: no URLs, business IDs, queries or form data. */
export function restoreMenuKeys(raw:unknown,allowed:readonly string[],current:string):string[] {
 const keys=['/',...(Array.isArray(raw)?raw:[])].filter((key,index,all):key is string=>typeof key==='string'&&allowed.includes(key)&&all.indexOf(key)===index)
 const limit=!keys.includes(current)?MAX_WORKSPACE_TABS-1:MAX_WORKSPACE_TABS
 return keys.length<=limit?keys:['/',...keys.filter(key=>key!=='/').slice(-(limit-1))]
}
/** FIFO uses opening order, not last activation; pinned home is never evicted. */
export function fifoVictim(keys:readonly string[],incoming:string){return keys.includes(incoming)||keys.length<MAX_WORKSPACE_TABS?undefined:keys.find(key=>key!=='/')}
export function recentFallback(keys:readonly string[],history:readonly string[],closing:string){return [...history].reverse().find(key=>key!==closing&&keys.includes(key))||'/'}
