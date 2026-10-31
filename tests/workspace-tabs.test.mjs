import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'
const folder = new URL('../.twinkle/workspace-unit/', import.meta.url)
await fs.mkdir(folder, { recursive: true })
const source = await fs.readFile(
  new URL('../src/features/workspace/model.ts', import.meta.url),
  'utf8',
)
await fs.writeFile(
  new URL('model.mjs', folder),
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText,
)
const {
  MAX_WORKSPACE_TABS,
  menuKey,
  restoreMenuKeys,
  recentFallback,
  workspaceMenus,
  workspaceLeaves,
  fifoVictim,
  isMenuGroup,
  closeTargets,
  hydrateWorkspaceMenus,
  buildMenuLabelIndex,
} = await import(new URL('model.mjs', folder).href)
const allowed = workspaceLeaves().map(menu => menu.path)
test('retired generation route and cached menu cannot restore a runtime entry', async () => {
  assert.equal(menuKey('/generator'), 'unavailable')
  assert.deepEqual(restoreMenuKeys(['/generator'], allowed, '/'), ['/'])
  assert.ok(!workspaceLeaves().some(menu => menu.permission?.startsWith('tool:gen:')))
  assert.ok(workspaceMenus.some(isMenuGroup))
  assert.ok(!allowed.includes('/applications'))
  assert.ok(!allowed.includes('/workflow'))
  assert.ok(allowed.includes('/biz-examples'))
  // Skeleton titles empty until hydrate (Home 工作台 is sole FE-only exception)
  assert.equal(workspaceLeaves().find(m => m.path === '/')?.title, '工作台')
  assert.equal(workspaceLeaves().find(m => m.path === '/biz-examples')?.title, '')
  assert.equal(workspaceLeaves().find(m => m.path === '/biz-examples')?.shortTitle, undefined)
  assert.ok(
    workspaceMenus.some(
      node => isMenuGroup(node) && node.joinPath === 'files-group' && node.title === '',
    ),
  )
  assert.ok(
    workspaceMenus.some(
      node => isMenuGroup(node) && node.joinPath === 'org-group' && node.title === '',
    ),
  )
  assert.ok(!allowed.includes('/system/data'))
  assert.equal(workspaceLeaves().find(m => m.path === '/system/dict')?.title, '')
  assert.ok(
    workspaceMenus.some(
      node =>
        isMenuGroup(node) &&
        node.joinPath === 'ops-group' &&
        node.children.length === 3 &&
        node.children.every(c =>
          ['/system/dict', '/system/config', '/system/job'].includes(c.path),
        ),
    ),
  )
  assert.equal(workspaceLeaves().find(m => m.path === '/system/job')?.title, '')
  assert.equal(
    workspaceLeaves().find(m => m.path === '/system/job')?.permission,
    'monitor:job:list',
  )
  assert.ok(!workspaceMenus.some(node => isMenuGroup(node) && node.joinPath === 'config-center'))
  // Negative: product-path Chinese一级 literals must not be skeleton authority
  const modelSrc = await fs.readFile(
    new URL('../src/features/workspace/model.ts', import.meta.url),
    'utf8',
  )
  for (const forbidden of ['业务功能示例', '文件与报表', '组织权限'])
    assert.ok(!modelSrc.includes(forbidden), 'model.ts must not contain ' + forbidden)

  const router = await fs.readFile(new URL('../src/router.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(router, /GeneratorView|path:\s*['"]generator['"]/)
  assert.match(router, /system\/dict\/data\/:dictId/)
  assert.match(router, /system\/job\/log/)
  assert.match(router, /path:\s*'system\/job'/)
  assert.ok(router.indexOf('system/job/log') < router.indexOf('system/:resource'))
  assert.ok(router.indexOf("path: 'system/job'") < router.indexOf('system/:resource'))
  await assert.rejects(fs.stat(new URL('../src/api/generator.ts', import.meta.url)), {
    code: 'ENOENT',
  })
  await assert.rejects(fs.stat(new URL('../src/views/GeneratorView.vue', import.meta.url)), {
    code: 'ENOENT',
  })
})
test('one configurable limit includes pinned home and menu registry has unique stable keys', () => {
  assert.equal(MAX_WORKSPACE_TABS, 8)
  assert.equal(new Set(allowed).size, allowed.length)
  assert.equal(allowed[0], '/')
})
test('supplier subroutes share one tab; dict drill shares 字典管理; system resources have independent identities', () => {
  assert.equal(menuKey('/biz-examples/9007199254740993/edit'), '/biz-examples')
  assert.equal(menuKey('/biz-examples/new'), '/biz-examples')
  assert.equal(menuKey('/system/dict/data/42'), '/system/dict')
  assert.equal(menuKey('/system/dict'), '/system/dict')
  assert.equal(menuKey('/system/job/log'), '/system/job')
  assert.equal(menuKey('/system/job'), '/system/job')
  assert.notEqual(menuKey('/system/user'), menuKey('/system/role'))
  assert.equal(menuKey('https://external.invalid'), 'unavailable')
})
test('restore accepts only authorized static menu keys, never business URLs or values', () => {
  assert.deepEqual(
    restoreMenuKeys(
      [
        '/system/user',
        '/system/user',
        '/biz-examples/42/edit?q=Secret',
        { title: 'Secret' },
        '/files',
        'https://external.invalid',
      ],
      ['/', '/files'],
      '/files',
    ),
    ['/', '/files'],
  )
  assert.deepEqual(restoreMenuKeys({ query: 'Private' }, allowed, '/'), ['/'])
})
test('restore is bounded and reserves a slot for the current deep link', () => {
  const full = restoreMenuKeys(allowed, allowed, '/')
  assert.equal(full.length, 8)
  const reserved = restoreMenuKeys(allowed, allowed, 'unavailable')
  assert.equal(reserved.length, 7)
  assert.equal(reserved[0], '/')
})
test('FIFO evicts only the earliest ordinary opening, not home or an already open destination', () => {
  const keys = [
    '/',
    '/biz-examples',
    '/definitions',
    '/memos',
    '/files',
    '/exports',
    '/system/user',
    '/system/role',
  ]
  assert.equal(fifoVictim(keys, '/system/config'), '/biz-examples')
  assert.equal(fifoVictim(keys, keys[2]), undefined)
  assert.equal(fifoVictim(keys.slice(0, 7), '/system/config'), undefined)
  assert.equal(
    fifoVictim(
      [
        '/',
        '/workflow',
        '/files',
        '/system/user',
        '/system/post',
        '/system/dict',
        '/system/role',
        '/system/config',
      ],
      '/biz-examples',
    ),
    '/workflow',
  )
})
test('FIFO restore truncates oldest ordinary metadata while keeping home and relative opening order', () => {
  const restored = restoreMenuKeys(allowed, allowed, '/')
  assert.deepEqual(restored, ['/', ...allowed.filter(key => key !== '/').slice(-7)])
})
test('closing current chooses most recently used surviving page, otherwise home', () => {
  assert.equal(
    recentFallback(['/', '/files', '/workflow'], ['/files', '/', '/workflow'], '/workflow'),
    '/',
  )
  assert.equal(recentFallback(['/', '/files'], ['/workflow', '/files'], '/files'), '/')
})

test('closeTargets is relative to pivot and never closes pinned home', () => {
  const keys = ['/', '/biz-examples', '/definitions', '/memos', '/files']
  assert.deepEqual(closeTargets(keys, '/definitions', 'current'), ['/definitions'])
  assert.deepEqual(closeTargets(keys, '/', 'current'), [])
  assert.deepEqual(closeTargets(keys, '/definitions', 'left'), ['/biz-examples'])
  assert.deepEqual(closeTargets(keys, '/definitions', 'right'), ['/memos', '/files'])
  assert.deepEqual(closeTargets(keys, '/definitions', 'others'), [
    '/biz-examples',
    '/memos',
    '/files',
  ])
  assert.deepEqual(closeTargets(keys, '/files', 'all'), [
    '/biz-examples',
    '/definitions',
    '/memos',
    '/files',
  ])
  assert.deepEqual(closeTargets(keys, '/biz-examples', 'left'), [])
  assert.deepEqual(closeTargets(keys, 'missing', 'right'), [])
})

test('WorkspaceTabs exposes relative context-menu closes and still routes through authorize', async () => {
  const vue = await fs.readFile(
    new URL('../src/features/workspace/WorkspaceTabs.vue', import.meta.url),
    'utf8',
  )
  assert.match(vue, /关闭当前/)
  assert.match(vue, /关闭左侧/)
  assert.match(vue, /关闭右侧/)
  assert.match(vue, /关闭其他/)
  assert.match(vue, /关闭全部/)
  assert.match(vue, /openContext/)
  assert.match(vue, /closeTargets/)
  assert.match(vue, /workspace\.authorize/)
  assert.match(vue, /Teleport/)
  assert.doesNotMatch(vue, /@contextmenu="contextMenu/)
})

test('WorkspaceLayout exposes desktop sidebar collapse with flyout and active rail', async () => {
  const vue = await fs.readFile(
    new URL('../src/layouts/WorkspaceLayout.vue', import.meta.url),
    'utf8',
  )
  const css = await fs.readFile(new URL('../src/ui.css', import.meta.url), 'utf8')
  assert.match(css, /--workspace-sidebar-collapsed/)
  assert.match(vue, /twinkle\.sidebar\.opened/)
  assert.match(vue, /data-sidebar-collapsed/)
  assert.match(vue, /sidebar-flyout/)
  assert.match(vue, /Teleport to="body"/)
  assert.match(vue, /position: fixed/)
  assert.doesNotMatch(vue, /PanelLeft(?:Close)?/)
  assert.match(vue, /sidebarOpened/)
  assert.match(vue, /toggleNav/)
  assert.match(vue, /groupActive/)
  assert.doesNotMatch(vue, /el-menu/)
  // Flyout must not live inside the scrolling nav (overflow clip).
  assert.doesNotMatch(vue, /<nav[^>]*>[\s\S]*sidebar-flyout[\s\S]*<\/nav>/)
  // UX2 + rail polish: mobile-only Codex ghost toggle (lg:hidden); desktop permanently collapsed
  assert.match(vue, /icon-button-ghost icon-button-chrome workspace-navigation-toggle lg:hidden/)
  assert.match(vue, /\.workspace-navigation-toggle \{ display: none !important; \}/)
  assert.match(vue, /FLYOUT_HIDE_MS = 250/)
  assert.match(vue, /onGroupPointerEnter/)
  assert.match(vue, /onFlyoutPointerEnter/)
  assert.doesNotMatch(vue, />WORKSPACE</)
  // chrome-quiet: shared chrome ghost (~28 hit), no Scaffold marketing footer
  assert.match(css, /\.icon-button\.icon-button-chrome/)
  assert.match(css, /width:28px/)
  assert.match(css, /\.sidebar-version/)
  assert.doesNotMatch(vue, /为下一次创造做好准备/)
  assert.doesNotMatch(vue, /Twinkle Scaffold/)
  assert.match(vue, /sidebar-version eyebrow/)
  // Collapsed labels: primary title under icon (vertical stack); not dark-shell transplant
  assert.match(vue, /sidebar-primary-label/)
  assert.match(vue, /flex-direction:\s*column/)
  assert.match(css, /--workspace-sidebar-collapsed-label/)
  assert.doesNotMatch(vue, /theme-dark/)
  // Rail polish: shortTitle via railTitle; default collapsed (return false); no desktop expand
  assert.match(vue, /function railTitle/)
  assert.match(vue, /item\.shortTitle \?\? item\.title/)
  assert.match(vue, /return false/)
  assert.match(vue, /writeSidebarOpenedFlag\(false\)/)
  assert.match(vue, /if \(isDesktop\(\)\) return/)
})

test('hydrate overlays titles from getRouters by perms then path/joinPath', () => {
  // B26 seed: top-level menu_name=short_name for 示例/文件/组织
  const routers = [
    { path: 'biz-examples', perms: 'bizExample:list', meta: { title: '示例', shortTitle: '示例' } },
    {
      path: 'workflow-group',
      meta: { title: '流程', shortTitle: '流程' },
      children: [
        { path: 'definitions', perms: 'activiti:definition:manage', meta: { title: '流程定义' } },
      ],
    },
    {
      path: 'files-group',
      meta: { title: '文件', shortTitle: '文件' },
      children: [
        { path: 'files', meta: { title: '文件存储' } },
        { path: 'exports', meta: { title: '导出中心', shortTitle: '导出' } },
      ],
    },
    { path: 'org-group', meta: { title: '组织', shortTitle: '组织' } },
    { path: 'ops-group', meta: { title: '运维', shortTitle: '运维' } },
    {
      path: 'system',
      meta: { title: '系统管理' },
      children: [
        {
          path: 'user',
          perms: 'system:user:list',
          meta: { title: '人员管理', shortTitle: '人员' },
        },
        {
          path: 'role',
          perms: 'system:role:list',
          meta: { title: '角色权限', shortTitle: '角色' },
        },
        {
          path: 'dept',
          perms: 'system:dept:list',
          meta: { title: '公司与组织', shortTitle: '组织' },
        },
        {
          path: 'post',
          perms: 'system:post:list',
          meta: { title: '岗位管理', shortTitle: '岗位' },
        },
        {
          path: 'menu',
          perms: 'system:menu:list',
          meta: { title: '菜单管理', shortTitle: '菜单' },
        },
        {
          path: 'dict',
          perms: 'system:dict:list',
          meta: { title: '字典管理', shortTitle: '字典' },
        },
        {
          path: 'config',
          perms: 'system:config:list',
          meta: { title: '配置管理', shortTitle: '配置' },
        },
      ],
    },
    {
      path: 'monitor',
      meta: { title: '系统监控' },
      children: [
        { path: 'job', perms: 'monitor:job:list', meta: { title: '定时任务', shortTitle: '任务' } },
      ],
    },
    {
      path: 'collab-group',
      meta: { title: '协作' },
      children: [
        { path: 'memos', perms: 'memo:list', meta: { title: '备忘', shortTitle: '备忘' } },
      ],
    },
  ]
  const unmatched = hydrateWorkspaceMenus(routers)
  assert.deepEqual(unmatched, [])
  assert.equal(workspaceLeaves().find(m => m.path === '/biz-examples')?.title, '示例')
  assert.equal(workspaceLeaves().find(m => m.path === '/biz-examples')?.shortTitle, '示例')
  assert.equal(workspaceLeaves().find(m => m.path === '/exports')?.title, '导出中心')
  assert.equal(workspaceLeaves().find(m => m.path === '/system/user')?.title, '人员管理')
  assert.equal(workspaceLeaves().find(m => m.path === '/system/job')?.shortTitle, '任务')
  assert.ok(
    workspaceMenus.some(
      n =>
        isMenuGroup(n) &&
        n.joinPath === 'org-group' &&
        n.title === '组织' &&
        n.shortTitle === '组织',
    ),
  )
  assert.ok(
    workspaceMenus.some(n => isMenuGroup(n) && n.joinPath === 'ops-group' && n.title === '运维'),
  )
  assert.ok(
    workspaceMenus.some(
      n =>
        isMenuGroup(n) &&
        n.joinPath === 'files-group' &&
        n.title === '文件' &&
        n.shortTitle === '文件',
    ),
  )
  const idx = buildMenuLabelIndex(routers)
  assert.equal(idx.byPerms.get('system:user:list')?.title, '人员管理')
  assert.equal(idx.byPath.get('org-group')?.shortTitle, '组织')
})
