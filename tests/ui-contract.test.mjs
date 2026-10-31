import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const read = file => fs.readFile(new URL('../' + file, import.meta.url), 'utf8')
test('shared controls have one skin source; supplier styles cannot redefine base controls', async () => {
  const [ui, entry, supplier, pager] = await Promise.all(
    [
      'src/ui.css',
      'src/style.css',
      'src/features/bizexample/bizexample.css',
      'src/components/PaginationBar.vue',
    ].map(read),
  )
  assert.match(entry, /@import "\.\/ui\.css"/)
  for (const token of [
    '--control-height',
    '--control-radius',
    '--control-font-size',
    '--workspace-padding',
    '--table-row-height',
  ])
    assert.ok(ui.includes(token))
  assert.match(ui, /--drawer-width:900px/)
  assert.match(ui, /\.detail-field-grid/)
  assert.doesNotMatch(ui, /--drawer-width:1440px/)
  assert.doesNotMatch(
    supplier,
    /\.(?:button|button-secondary|field|supplier-icon-button|supplier-text-button)\s*[{,:]/,
  )
  assert.match(pager, /class="field pagination-size"/)
  assert.match(pager, /class="icon-button pagination-button"/)
})
test('all business editors delegate modal behavior to the shared right drawer', async () => {
  for (const file of [
    'src/views/SystemListView.vue',
    'src/features/bizexample/BizExampleDrawer.vue',
  ]) {
    const source = await read(file)
    assert.match(source, /<DrawerPanel/)
    assert.doesNotMatch(source, /<dialog/)
  }
  const drawer = await read('src/components/DrawerPanel.vue')
  assert.match(drawer, /@cancel\.prevent="requestClose"/)
  assert.match(drawer, /onBeforeUnmount\(forceClose\)/)
  assert.match(drawer, /props\.busy/)
})
test('every business page shares the full-width shell instead of supplier-only dense metadata', async () => {
  const [layout, router] = await Promise.all(
    ['src/layouts/WorkspaceLayout.vue', 'src/router.ts'].map(read),
  )
  assert.match(layout, /class="workspace-shell"/)
  assert.match(layout, /max-width:none/)
  assert.doesNotMatch(layout, /max-w-7xl|workspace-dense/)
  assert.doesNotMatch(router, /denseWorkspace/)
  for (const view of [
    'SystemList',
    'BizExamples',
    'Definitions',
    'Files',
    'Workflow',
    'LegacyOverview',
    'PersonalWorkbench',
  ])
    assert.match(await read('src/views/' + view + 'View.vue'), /PageHeader/)
  const overview = await read('src/views/OverviewView.vue')
  assert.match(
    overview,
    /PersonalWorkbenchView v-if="session\.workbenchEnabled&&session\.workbenchVersion>=2"/,
  )
  assert.match(overview, /LegacyOverviewView v-else/)
})

test('biz detail drawer uses shared focused IA: no process aside, dual log tabs, shared field grid', async () => {
  const [detail, strip, supplier] = await Promise.all(
    [
      'src/views/BizExampleDetailView.vue',
      'src/features/bizexample/BizExampleWorkflowStrip.vue',
      'src/features/bizexample/bizexample.css',
    ].map(read),
  )
  assert.match(detail, /detail-field-grid/)
  assert.match(detail, /detail-approval-sheet/)
  assert.doesNotMatch(detail, /流程信息|supplier-detail-aside/)
  assert.match(detail, />审批记录</)
  assert.match(detail, />操作日志</)
  assert.doesNotMatch(detail, /审批日志/)
  assert.doesNotMatch(strip, /审批记录|recordCount|\$emit\('records'\)/)
  assert.doesNotMatch(supplier, /supplier-detail-aside|supplier-description/)
})

test('workspace create drawer paints slot: resting transform, frame flex fill, shade under panel', async () => {
  const ui = await read('src/ui.css')
  const drawer = await read('src/components/DrawerPanel.vue')
  assert.match(ui, /\.side-panel\[open\]\s*\{[^}]*transform:translateX\(0\)/)
  assert.match(ui, /\.side-panel-frame\s*>\s*:last-child\s*\{[^}]*flex:1 1 auto/)
  assert.match(ui, /\.workspace-drawer-shade\s*\{[^}]*z-index:0/)
  assert.match(ui, /\.side-panel\.workspace-side-panel\s*\{[^}]*z-index:1/)
  assert.match(drawer, /await nextTick\(\);if\(!dialog\.value\?\.isConnected\)return/)
  assert.match(drawer, /void dialog\.value\.offsetWidth/)
  // Create path still uses shared DrawerPanel — no biz-example private paint patch
  const edit = await read('src/views/BizExampleEditView.vue')
  // Create path still uses shared DrawerPanel — no biz-example private paint/visibility patch
  assert.doesNotMatch(edit, /visibility:\s*hidden|opacity:\s*0/)
  const supplier = await read('src/features/bizexample/bizexample.css')
  assert.doesNotMatch(
    supplier,
    /side-panel-frame|workspace-drawer-shade|ui-panel-enter|translateX\(105%\)/,
  )
})

test('create path ids use shared randomId fallback (no bare crypto.randomUUID in views/features)', async () => {
  const [helper, model, edit] = await Promise.all(
    [
      'src/components/randomId.ts',
      'src/features/bizexample/model.ts',
      'src/views/BizExampleEditView.vue',
    ].map(read),
  )
  assert.match(helper, /getRandomValues/)
  assert.match(helper, /randomUUID/)
  assert.match(model, /from ['"].*randomId['"]/)
  assert.doesNotMatch(model, /crypto\.randomUUID/)
  assert.match(edit, /from ['"].*randomId['"]/)
  assert.doesNotMatch(edit, /crypto\.randomUUID/)
})
