import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const read=file=>fs.readFile(new URL('../'+file,import.meta.url),'utf8')
test('shared controls have one skin source; supplier styles cannot redefine base controls',async()=>{
 const [ui,entry,supplier,pager]=await Promise.all(['src/ui.css','src/style.css','src/features/bizexample/bizexample.css','src/components/PaginationBar.vue'].map(read))
 assert.match(entry,/@import "\.\/ui\.css"/);for(const token of ['--control-height','--control-radius','--control-font-size','--workspace-padding','--table-row-height'])assert.ok(ui.includes(token))
 assert.match(ui,/--drawer-width:900px/);assert.match(ui,/\.detail-field-grid/);assert.doesNotMatch(ui,/--drawer-width:1440px/)
 assert.doesNotMatch(supplier,/\.(?:button|button-secondary|field|supplier-icon-button|supplier-text-button)\s*[{,:]/)
 assert.match(pager,/class="field pagination-size"/);assert.match(pager,/class="icon-button pagination-button"/)
})
test('all business editors delegate modal behavior to the shared right drawer',async()=>{
 for(const file of ['src/views/SystemListView.vue','src/views/ApplicationsView.vue','src/features/bizexample/BizExampleDrawer.vue']){const source=await read(file);assert.match(source,/<DrawerPanel/);assert.doesNotMatch(source,/<dialog/)}
 const drawer=await read('src/components/DrawerPanel.vue');assert.match(drawer,/@cancel\.prevent="requestClose"/);assert.match(drawer,/onBeforeUnmount\(forceClose\)/);assert.match(drawer,/props\.busy/)
})
test('every business page shares the full-width shell instead of supplier-only dense metadata',async()=>{
 const [layout,router]=await Promise.all(['src/layouts/WorkspaceLayout.vue','src/router.ts'].map(read))
 assert.match(layout,/class="workspace-shell"/);assert.match(layout,/max-width:none/);assert.doesNotMatch(layout,/max-w-7xl|workspace-dense/);assert.doesNotMatch(router,/denseWorkspace/)
 for(const view of ['SystemList','BizExamples','Applications','Definitions','Files','Workflow','LegacyOverview','PersonalWorkbench'])assert.match(await read('src/views/'+view+'View.vue'),/PageHeader/)
 const overview=await read('src/views/OverviewView.vue');assert.match(overview,/PersonalWorkbenchView v-if="session\.workbenchEnabled&&session\.workbenchVersion>=2"/);assert.match(overview,/LegacyOverviewView v-else/)
})

test('biz detail drawer uses shared focused IA: no process aside, dual log tabs, shared field grid',async()=>{
 const [detail,strip,supplier]=await Promise.all(['src/views/BizExampleDetailView.vue','src/features/bizexample/BizExampleWorkflowStrip.vue','src/features/bizexample/bizexample.css'].map(read))
 assert.match(detail,/detail-field-grid/);assert.match(detail,/detail-approval-sheet/);assert.doesNotMatch(detail,/流程信息|supplier-detail-aside/)
 assert.match(detail,/>审批记录</);assert.match(detail,/>操作日志</);assert.doesNotMatch(detail,/审批日志/)
 assert.doesNotMatch(strip,/审批记录|recordCount|\$emit\('records'\)/)
 assert.doesNotMatch(supplier,/supplier-detail-aside|supplier-description/)
})
