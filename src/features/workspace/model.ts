export const MAX_WORKSPACE_TABS = 8

/** Leaf entry that opens a workspace tab. */
export interface WorkspaceMenuLeaf {
  path: string
  title: string
  /** Collapsed-rail label (≤3 chars). Expanded / flyout / tabs keep title. */
  shortTitle?: string
  permission?: string
  icon: string
  example?: boolean
  reports?: boolean
}

/** Collapsible sidebar group with leaf children. */
export interface WorkspaceMenuGroup {
  title: string
  /** Collapsed-rail label (≤3 chars). Expanded / flyout keep title. */
  shortTitle?: string
  /** Stable join key → getRouters top-level path (e.g. org-group). */
  joinPath?: string
  icon: string
  children: WorkspaceMenuLeaf[]
}

export type WorkspaceMenuNode = WorkspaceMenuLeaf | WorkspaceMenuGroup

export function isMenuGroup(node: WorkspaceMenuNode): node is WorkspaceMenuGroup {
  return Array.isArray((node as WorkspaceMenuGroup).children)
}

/**
 * Nested sidebar IA skeleton (path / icon / permission / groups / gates only).
 * Product display titles come solely from sys_menu via /getRouters → hydrateWorkspaceMenus.
 * Empty title/shortTitle until hydrate; no Chinese menu FALLBACK as product authority.
 * Home (`/`) has no sys_menu row — sole FE-only label exception (工作台).
 */
export const workspaceMenus: WorkspaceMenuNode[] = [
  { path: '/', title: '工作台', icon: 'home' },
  {
    title: '',
    joinPath: 'examples-group',
    icon: 'building',
    children: [
      {
        path: '/examples',
        title: '',
        permission: 'example:list',
        icon: 'building',
        example: true,
      },
      { path: '/memos', title: '', permission: 'memo:list', icon: 'book' },
    ],
  },
  {
    title: '',
    joinPath: 'workflow-group',
    icon: 'workflow',
    children: [
      { path: '/definitions', title: '', permission: 'activiti:definition:manage', icon: 'tree' },
    ],
  },
  {
    title: '',
    joinPath: 'files-group',
    icon: 'file',
    children: [
      { path: '/files', title: '', icon: 'file' },
      { path: '/exports', title: '', icon: 'file', reports: true },
    ],
  },
  {
    title: '',
    joinPath: 'org-group',
    icon: 'users',
    children: [
      { path: '/system/user', title: '', permission: 'system:user:list', icon: 'users' },
      { path: '/system/role', title: '', permission: 'system:role:list', icon: 'shield' },
      { path: '/system/dept', title: '', permission: 'system:dept:list', icon: 'building' },
      { path: '/system/post', title: '', permission: 'system:post:list', icon: 'briefcase' },
      { path: '/system/menu', title: '', permission: 'system:menu:list', icon: 'tree' },
    ],
  },
  {
    title: '',
    joinPath: 'ops-group',
    icon: 'settings',
    children: [
      { path: '/system/dict', title: '', permission: 'system:dict:list', icon: 'book' },
      { path: '/system/config', title: '', permission: 'system:config:list', icon: 'settings' },
      { path: '/system/job', title: '', permission: 'monitor:job:list', icon: 'briefcase' },
    ],
  },
]

/** Flatten leaves for tabs, router allow-list, and title lookup. */
export function workspaceLeaves(
  nodes: readonly WorkspaceMenuNode[] = workspaceMenus,
): WorkspaceMenuLeaf[] {
  return nodes.flatMap(node => (isMenuGroup(node) ? node.children : [node]))
}

/** Minimal router node from /getRouters (label overlay source). */
export interface RouterLabelNode {
  path?: string
  perms?: string
  hidden?: boolean
  meta?: { title?: string; shortTitle?: string; icon?: string }
  children?: RouterLabelNode[]
}

export interface MenuLabel {
  title: string
  shortTitle?: string
}

function normPath(path: string | undefined): string {
  if (!path) return ''
  const trimmed = path.trim()
  if (!trimmed || trimmed === '/') return trimmed === '/' ? '/' : ''
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`
}

function joinAbs(parentAbs: string, segment: string | undefined): string {
  const seg = (segment || '').replace(/^\//, '')
  if (!seg) return parentAbs || ''
  if (!parentAbs || parentAbs === '/') return normPath(seg)
  return `${parentAbs.replace(/\/$/, '')}/${seg}`
}

/** Build permission-first then path indexes from getRouters tree. */
export function buildMenuLabelIndex(routers: readonly RouterLabelNode[]): {
  byPerms: Map<string, MenuLabel>
  byPath: Map<string, MenuLabel>
} {
  const byPerms = new Map<string, MenuLabel>()
  const byPath = new Map<string, MenuLabel>()
  const walk = (nodes: readonly RouterLabelNode[] | undefined, parentAbs: string) => {
    for (const node of nodes || []) {
      const abs = parentAbs ? joinAbs(parentAbs, node.path) : normPath(node.path)
      const title = node.meta?.title?.trim()
      if (title) {
        const label: MenuLabel = { title, shortTitle: node.meta?.shortTitle?.trim() || undefined }
        if (node.perms?.trim()) byPerms.set(node.perms.trim(), label)
        if (abs) {
          byPath.set(abs, label)
          byPath.set(abs.replace(/^\//, ''), label)
        }
        // top-level directory join keys (org-group, files-group, …)
        if (node.path && !node.path.includes('/')) {
          byPath.set(node.path, label)
          byPath.set(normPath(node.path), label)
        }
      }
      if (node.children?.length) walk(node.children, abs || parentAbs)
    }
  }
  walk(routers, '')
  return { byPerms, byPath }
}

function resolveLabel(
  index: ReturnType<typeof buildMenuLabelIndex>,
  opts: { permission?: string; path?: string; joinPath?: string },
): MenuLabel | undefined {
  if (opts.permission) {
    const hit = index.byPerms.get(opts.permission)
    if (hit) return hit
  }
  for (const key of [opts.joinPath, opts.path, opts.path?.replace(/^\//, '')].filter(
    Boolean,
  ) as string[]) {
    const hit = index.byPath.get(key)
    if (hit) return hit
  }
  return undefined
}

/**
 * Overlay title/shortTitle from getRouters onto the IA skeleton (mutates in place).
 * Join order: permission → absolute path → group joinPath.
 * Returns unmatched skeleton keys (for tests / evidence).
 * Missing labels leave empty title (no Chinese product FALLBACK).
 */
export function hydrateWorkspaceMenus(
  routers: readonly RouterLabelNode[],
  nodes: WorkspaceMenuNode[] = workspaceMenus,
): string[] {
  const index = buildMenuLabelIndex(routers)
  const unmatched: string[] = []
  const apply = (
    node: WorkspaceMenuNode,
    key: string,
    opts: { permission?: string; path?: string; joinPath?: string },
  ) => {
    const label = resolveLabel(index, opts)
    if (!label) {
      if (opts.path !== '/') unmatched.push(key)
      return
    }
    node.title = label.title
    if (label.shortTitle) node.shortTitle = label.shortTitle
    else if ('shortTitle' in node) {
      delete (node as { shortTitle?: string }).shortTitle
    }
  }
  for (const node of nodes) {
    if (isMenuGroup(node)) {
      apply(node, `group:${node.joinPath || node.title}`, {
        joinPath: node.joinPath,
        path: node.joinPath,
      })
      for (const child of node.children) {
        apply(child, child.path, { permission: child.permission, path: child.path })
      }
    } else {
      apply(node, node.path, { permission: node.permission, path: node.path })
    }
  }
  return unmatched
}

interface MenuTree {
  path: string
  children?: MenuTree[]
}
export function hasExampleMenu(menus: MenuTree[]): boolean {
  return menus.some(
    menu => menu.path.replace(/^\//, '') === 'examples' || hasExampleMenu(menu.children || []),
  )
}
export const workspaceTabId = (key: string) => 'workspace-tab-' + encodeURIComponent(key)
export const workspacePanelId = (key: string) => 'workspace-panel-' + encodeURIComponent(key)
export function menuKey(path: string) {
  return (
    workspaceLeaves().find(
      menu =>
        menu.path === path ||
        (menu.path === '/examples' && path.startsWith('/examples/')) ||
        (menu.path === '/system/dict' &&
          (path === '/system/dict' || path.startsWith('/system/dict/'))) ||
        (menu.path === '/system/job' &&
          (path === '/system/job' || path.startsWith('/system/job/'))),
    )?.path || 'unavailable'
  )
}
/** Restore only static authorized menu keys: no URLs, business IDs, queries or form data. */
export function restoreMenuKeys(
  raw: unknown,
  allowed: readonly string[],
  current: string,
): string[] {
  const keys = ['/', ...(Array.isArray(raw) ? raw : [])].filter(
    (key, index, all): key is string =>
      typeof key === 'string' && allowed.includes(key) && all.indexOf(key) === index,
  )
  const limit = !keys.includes(current) ? MAX_WORKSPACE_TABS - 1 : MAX_WORKSPACE_TABS
  return keys.length <= limit ? keys : ['/', ...keys.filter(key => key !== '/').slice(-(limit - 1))]
}
/** FIFO uses opening order, not last activation; pinned home is never evicted. */
export function fifoVictim(keys: readonly string[], incoming: string) {
  return keys.includes(incoming) || keys.length < MAX_WORKSPACE_TABS
    ? undefined
    : keys.find(key => key !== '/')
}
export function recentFallback(
  keys: readonly string[],
  history: readonly string[],
  closing: string,
) {
  return [...history].reverse().find(key => key !== closing && keys.includes(key)) || '/'
}

/** Keys to close relative to a pivot tab. Home `/` is never closable (pinned). */
export function closeTargets(
  keys: readonly string[],
  pivot: string,
  mode: 'current' | 'left' | 'right' | 'others' | 'all',
): string[] {
  const index = keys.indexOf(pivot)
  if (mode !== 'all' && index < 0) return []
  const closable = (key: string) => key !== '/'
  if (mode === 'current') return closable(pivot) ? [pivot] : []
  if (mode === 'left') return keys.slice(0, index).filter(closable)
  if (mode === 'right') return keys.slice(index + 1).filter(closable)
  if (mode === 'others') return keys.filter(key => key !== pivot && closable(key))
  return keys.filter(closable)
}
