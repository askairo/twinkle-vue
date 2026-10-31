export const MAX_WORKSPACE_TABS = 8

/** Leaf entry that opens a workspace tab. */
export interface WorkspaceMenuLeaf {
  path: string
  title: string
  /** Collapsed-rail label (≤3 chars). Expanded / flyout / tabs keep title. */
  shortTitle?: string
  permission?: string
  icon: string
  bizExample?: boolean
  reports?: boolean
}

/** Collapsible sidebar group with leaf children. */
export interface WorkspaceMenuGroup {
  title: string
  /** Collapsed-rail label (≤3 chars). Expanded / flyout keep title. */
  shortTitle?: string
  icon: string
  children: WorkspaceMenuLeaf[]
}

export type WorkspaceMenuNode = WorkspaceMenuLeaf | WorkspaceMenuGroup

export function isMenuGroup(node: WorkspaceMenuNode): node is WorkspaceMenuGroup {
  return Array.isArray((node as WorkspaceMenuGroup).children)
}

/** Nested sidebar IA (UX source). Leaves keep path/permission gates. */
export const workspaceMenus: WorkspaceMenuNode[] = [
  { path: '/', title: '工作台', icon: 'home' },
  { path: '/biz-examples', title: '业务功能示例', shortTitle: '示例', permission: 'bizExample:list', icon: 'building', bizExample: true },
  {
    title: '流程',
    icon: 'workflow',
    children: [
      { path: '/definitions', title: '流程定义', permission: 'activiti:definition:manage', icon: 'tree' },
    ],
  },
  {
    title: '协作',
    icon: 'book',
    children: [
      { path: '/memos', title: '备忘', permission: 'memo:list', icon: 'book' },
    ],
  },
  {
    title: '文件与报表',
    shortTitle: '文件',
    icon: 'file',
    children: [
      { path: '/files', title: '文件存储', icon: 'file' },
      { path: '/exports', title: '导出中心', icon: 'file', reports: true },
    ],
  },
  {
    title: '组织权限',
    shortTitle: '组织',
    icon: 'users',
    children: [
      { path: '/system/user', title: '人员管理', permission: 'system:user:list', icon: 'users' },
      { path: '/system/role', title: '角色权限', permission: 'system:role:list', icon: 'shield' },
      { path: '/system/dept', title: '公司与组织', permission: 'system:dept:list', icon: 'building' },
      { path: '/system/post', title: '岗位管理', permission: 'system:post:list', icon: 'briefcase' },
      { path: '/system/menu', title: '菜单管理', permission: 'system:menu:list', icon: 'tree' },
    ],
  },
  {
    title: '运维',
    icon: 'settings',
    children: [
      { path: '/system/dict', title: '字典管理', permission: 'system:dict:list', icon: 'book' },
      { path: '/system/config', title: '配置管理', permission: 'system:config:list', icon: 'settings' },
      { path: '/system/job', title: '定时任务', permission: 'monitor:job:list', icon: 'briefcase' },
    ],
  },
]

/** Flatten leaves for tabs, router allow-list, and title lookup. */
export function workspaceLeaves(nodes: readonly WorkspaceMenuNode[] = workspaceMenus): WorkspaceMenuLeaf[] {
  return nodes.flatMap(node => (isMenuGroup(node) ? node.children : [node]))
}

interface MenuTree { path: string; children?: MenuTree[] }
export function hasBizExampleMenu(menus: MenuTree[]): boolean {
  return menus.some(menu => menu.path.replace(/^\//, '') === 'biz-examples' || hasBizExampleMenu(menu.children || []))
}
export const workspaceTabId = (key: string) => 'workspace-tab-' + encodeURIComponent(key)
export const workspacePanelId = (key: string) => 'workspace-panel-' + encodeURIComponent(key)
export function menuKey(path: string) {
  return workspaceLeaves().find(menu =>
    menu.path === path
    || (menu.path === '/biz-examples' && path.startsWith('/biz-examples/'))
    || (menu.path === '/system/dict' && (path === '/system/dict' || path.startsWith('/system/dict/')))
    || (menu.path === '/system/job' && (path === '/system/job' || path.startsWith('/system/job/')))
  )?.path || 'unavailable'
}
/** Restore only static authorized menu keys: no URLs, business IDs, queries or form data. */
export function restoreMenuKeys(raw: unknown, allowed: readonly string[], current: string): string[] {
  const keys = ['/', ...(Array.isArray(raw) ? raw : [])].filter((key, index, all): key is string => typeof key === 'string' && allowed.includes(key) && all.indexOf(key) === index)
  const limit = !keys.includes(current) ? MAX_WORKSPACE_TABS - 1 : MAX_WORKSPACE_TABS
  return keys.length <= limit ? keys : ['/', ...keys.filter(key => key !== '/').slice(-(limit - 1))]
}
/** FIFO uses opening order, not last activation; pinned home is never evicted. */
export function fifoVictim(keys: readonly string[], incoming: string) {
  return keys.includes(incoming) || keys.length < MAX_WORKSPACE_TABS ? undefined : keys.find(key => key !== '/')
}
export function recentFallback(keys: readonly string[], history: readonly string[], closing: string) {
  return [...history].reverse().find(key => key !== closing && keys.includes(key)) || '/'
}

/** Keys to close relative to a pivot tab. Home `/` is never closable (pinned). */
export function closeTargets(keys: readonly string[], pivot: string, mode: 'current' | 'left' | 'right' | 'others' | 'all'): string[] {
  const index = keys.indexOf(pivot)
  if (mode !== 'all' && index < 0) return []
  const closable = (key: string) => key !== '/'
  if (mode === 'current') return closable(pivot) ? [pivot] : []
  if (mode === 'left') return keys.slice(0, index).filter(closable)
  if (mode === 'right') return keys.slice(index + 1).filter(closable)
  if (mode === 'others') return keys.filter(key => key !== pivot && closable(key))
  return keys.filter(closable)
}
