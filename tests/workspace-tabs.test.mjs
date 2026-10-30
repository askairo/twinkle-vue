import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'
const folder=new URL('../.twinkle/workspace-unit/',import.meta.url);await fs.mkdir(folder,{recursive:true})
const source=await fs.readFile(new URL('../src/features/workspace/model.ts',import.meta.url),'utf8')
await fs.writeFile(new URL('model.mjs',folder),ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText)
const {MAX_WORKSPACE_TABS,menuKey,restoreMenuKeys,recentFallback,workspaceMenus,workspaceLeaves,fifoVictim,isMenuGroup,closeTargets}=await import(new URL('model.mjs',folder).href)
const allowed=workspaceLeaves().map(menu=>menu.path)
test('retired generation route and cached menu cannot restore a runtime entry',async()=>{
 assert.equal(menuKey('/generator'),'unavailable')
 assert.deepEqual(restoreMenuKeys(['/generator'],allowed,'/'),['/'])
 assert.ok(!workspaceLeaves().some(menu=>menu.permission?.startsWith('tool:gen:'))); assert.ok(workspaceMenus.some(isMenuGroup)); assert.ok(!allowed.includes('/applications')); assert.ok(!allowed.includes('/workflow')); assert.ok(allowed.includes('/biz-examples')); assert.equal(workspaceLeaves().find(m=>m.path==='/biz-examples')?.title,'业务功能示例')
 assert.ok(!allowed.includes('/system/data'))
 assert.equal(workspaceLeaves().find(m=>m.path==='/system/dict')?.title,'字典管理')
 assert.ok(workspaceMenus.some(node=>isMenuGroup(node)&&node.title==='配置中心'&&node.children.length===2&&node.children.every(c=>['/system/dict','/system/config'].includes(c.path))))
 assert.ok(!workspaceMenus.some(node=>isMenuGroup(node)&&node.title==='系统配置'))

 const router=await fs.readFile(new URL('../src/router.ts',import.meta.url),'utf8')
 assert.doesNotMatch(router,/GeneratorView|path:\s*['"]generator['"]/)
 assert.match(router,/system\/dict\/data\/:dictId/)
 await assert.rejects(fs.stat(new URL('../src/api/generator.ts',import.meta.url)),{code:'ENOENT'})
 await assert.rejects(fs.stat(new URL('../src/views/GeneratorView.vue',import.meta.url)),{code:'ENOENT'})
})
test('one configurable limit includes pinned home and menu registry has unique stable keys',()=>{assert.equal(MAX_WORKSPACE_TABS,8);assert.equal(new Set(allowed).size,allowed.length);assert.equal(allowed[0],'/')})
test('supplier subroutes share one tab; dict drill shares 字典管理; system resources have independent identities',()=>{assert.equal(menuKey('/biz-examples/9007199254740993/edit'),'/biz-examples');assert.equal(menuKey('/biz-examples/new'),'/biz-examples');assert.equal(menuKey('/system/dict/data/42'),'/system/dict');assert.equal(menuKey('/system/dict'),'/system/dict');assert.notEqual(menuKey('/system/user'),menuKey('/system/role'));assert.equal(menuKey('https://external.invalid'),'unavailable')})
test('restore accepts only authorized static menu keys, never business URLs or values',()=>{assert.deepEqual(restoreMenuKeys(['/system/user','/system/user','/biz-examples/42/edit?q=Secret',{title:'Secret'},'/files','https://external.invalid'],['/','/files'],'/files'),['/','/files']);assert.deepEqual(restoreMenuKeys({query:'Private'},allowed,'/'),['/'])})
test('restore is bounded and reserves a slot for the current deep link',()=>{const full=restoreMenuKeys(allowed,allowed,'/');assert.equal(full.length,8);const reserved=restoreMenuKeys(allowed,allowed,'unavailable');assert.equal(reserved.length,7);assert.equal(reserved[0],'/')})
test('FIFO evicts only the earliest ordinary opening, not home or an already open destination',()=>{
 const keys=['/','/biz-examples','/definitions','/memos','/files','/exports','/system/user','/system/role']
 assert.equal(fifoVictim(keys,'/system/config'),'/biz-examples')
 assert.equal(fifoVictim(keys,keys[2]),undefined)
 assert.equal(fifoVictim(keys.slice(0,7),'/system/config'),undefined)
 assert.equal(fifoVictim(['/','/workflow','/files','/system/user','/system/post','/system/dict','/system/role','/system/config'],'/biz-examples'),'/workflow')
})
test('FIFO restore truncates oldest ordinary metadata while keeping home and relative opening order',()=>{
 const restored=restoreMenuKeys(allowed,allowed,'/');assert.deepEqual(restored,['/',...allowed.filter(key=>key!=='/').slice(-7)])
})
test('closing current chooses most recently used surviving page, otherwise home',()=>{assert.equal(recentFallback(['/','/files','/workflow'],['/files','/','/workflow'],'/workflow'),'/');assert.equal(recentFallback(['/','/files'],['/workflow','/files'],'/files'),'/')})

test('closeTargets is relative to pivot and never closes pinned home',()=>{
 const keys=['/','/biz-examples','/definitions','/memos','/files']
 assert.deepEqual(closeTargets(keys,'/definitions','current'),['/definitions'])
 assert.deepEqual(closeTargets(keys,'/','current'),[])
 assert.deepEqual(closeTargets(keys,'/definitions','left'),['/biz-examples'])
 assert.deepEqual(closeTargets(keys,'/definitions','right'),['/memos','/files'])
 assert.deepEqual(closeTargets(keys,'/definitions','others'),['/biz-examples','/memos','/files'])
 assert.deepEqual(closeTargets(keys,'/files','all'),['/biz-examples','/definitions','/memos','/files'])
 assert.deepEqual(closeTargets(keys,'/biz-examples','left'),[])
 assert.deepEqual(closeTargets(keys,'missing','right'),[])
})

test('WorkspaceTabs exposes relative context-menu closes and still routes through authorize',async()=>{
 const vue=await fs.readFile(new URL('../src/features/workspace/WorkspaceTabs.vue',import.meta.url),'utf8')
 assert.match(vue,/关闭当前/)
 assert.match(vue,/关闭左侧/)
 assert.match(vue,/关闭右侧/)
 assert.match(vue,/关闭其他/)
 assert.match(vue,/关闭全部/)
 assert.match(vue,/openContext/)
 assert.match(vue,/closeTargets/)
 assert.match(vue,/workspace\.authorize/)
 assert.match(vue,/Teleport/)
 assert.doesNotMatch(vue,/@contextmenu="contextMenu/)
})

test('WorkspaceLayout exposes desktop sidebar collapse with flyout and active rail', async () => {
  const vue = await fs.readFile(new URL('../src/layouts/WorkspaceLayout.vue', import.meta.url), 'utf8')
  const css = await fs.readFile(new URL('../src/ui.css', import.meta.url), 'utf8')
  assert.match(css, /--workspace-sidebar-collapsed/)
  assert.match(vue, /twinkle\.sidebar\.opened/)
  assert.match(vue, /data-sidebar-collapsed/)
  assert.match(vue, /sidebar-flyout/)
  assert.match(vue, /Teleport to="body"/)
  assert.match(vue, /position: fixed/)
  assert.match(vue, /PanelLeftClose/)
  assert.match(vue, /sidebarOpened/)
  assert.match(vue, /toggleNav/)
  assert.match(vue, /groupActive/)
  assert.doesNotMatch(vue, /el-menu/)
  // Flyout must not live inside the scrolling nav (overflow clip).
  assert.doesNotMatch(vue, /<nav[^>]*>[\s\S]*sidebar-flyout[\s\S]*<\/nav>/)
  // UX2: Codex ghost toggle, hover flyout, no WORKSPACE eyebrow
  assert.match(vue, /icon-button-ghost icon-button-chrome workspace-navigation-toggle/)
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
})
