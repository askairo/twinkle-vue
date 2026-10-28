import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'
const folder=new URL('../.twinkle/workspace-unit/',import.meta.url);await fs.mkdir(folder,{recursive:true})
const source=await fs.readFile(new URL('../src/features/workspace/model.ts',import.meta.url),'utf8')
await fs.writeFile(new URL('model.mjs',folder),ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText)
const {MAX_WORKSPACE_TABS,menuKey,restoreMenuKeys,recentFallback,workspaceMenus,fifoVictim}=await import(new URL('model.mjs',folder).href)
const allowed=workspaceMenus.map(menu=>menu.path)
test('retired generation route and cached menu cannot restore a runtime entry',async()=>{
 assert.equal(menuKey('/generator'),'unavailable')
 assert.deepEqual(restoreMenuKeys(['/generator'],allowed,'/'),['/'])
 assert.ok(!workspaceMenus.some(menu=>menu.permission?.startsWith('tool:gen:')))
 const router=await fs.readFile(new URL('../src/router.ts',import.meta.url),'utf8')
 assert.doesNotMatch(router,/GeneratorView|path:\s*['"]generator['"]/)
 await assert.rejects(fs.stat(new URL('../src/api/generator.ts',import.meta.url)),{code:'ENOENT'})
 await assert.rejects(fs.stat(new URL('../src/views/GeneratorView.vue',import.meta.url)),{code:'ENOENT'})
})
test('one configurable limit includes pinned home and menu registry has unique stable keys',()=>{assert.equal(MAX_WORKSPACE_TABS,8);assert.equal(new Set(allowed).size,allowed.length);assert.equal(allowed[0],'/')})
test('supplier subroutes share one tab; system resources have independent identities',()=>{assert.equal(menuKey('/suppliers/9007199254740993/edit'),'/suppliers');assert.equal(menuKey('/suppliers/new'),'/suppliers');assert.notEqual(menuKey('/system/user'),menuKey('/system/role'));assert.equal(menuKey('https://external.invalid'),'unavailable')})
test('restore accepts only authorized static menu keys, never business URLs or values',()=>{assert.deepEqual(restoreMenuKeys(['/system/user','/system/user','/suppliers/42/edit?q=Secret',{title:'Secret'},'/files','https://external.invalid'],['/','/files'],'/files'),['/','/files']);assert.deepEqual(restoreMenuKeys({query:'Private'},allowed,'/'),['/'])})
test('restore is bounded and reserves a slot for the current deep link',()=>{const full=restoreMenuKeys(allowed,allowed,'/');assert.equal(full.length,8);const reserved=restoreMenuKeys(allowed,allowed,'unavailable');assert.equal(reserved.length,7);assert.equal(reserved[0],'/')})
test('FIFO evicts only the earliest ordinary opening, not home or an already open destination',()=>{
 const keys=allowed.slice(0,8);assert.equal(fifoVictim(keys,'/files'),keys[1]);assert.equal(fifoVictim(keys,keys[2]),undefined);assert.equal(fifoVictim(keys.slice(0,7),'/files'),undefined);assert.equal(fifoVictim(['/','/workflow','/files','/system/user','/system/post','/system/dict','/system/role','/system/config'],'/suppliers'),'/workflow')
})
test('FIFO restore truncates oldest ordinary metadata while keeping home and relative opening order',()=>{
 const restored=restoreMenuKeys(allowed,allowed,'/');assert.deepEqual(restored,['/',...allowed.filter(key=>key!=='/').slice(-7)])
})
test('closing current chooses most recently used surviving page, otherwise home',()=>{assert.equal(recentFallback(['/','/files','/workflow'],['/files','/','/workflow'],'/workflow'),'/');assert.equal(recentFallback(['/','/files'],['/workflow','/files'],'/files'),'/')})
