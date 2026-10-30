import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')

test('toolbar-cta-status-tabs shared contract: CTA layers, status pills, tab edge, list-toolbar', () => {
  const css = read('src/ui.css')
  const supplier = read('src/features/bizexample/bizexample.css')
  const biz = read('src/views/BizExamplesView.vue')
  const exports = read('src/views/ExportsView.vue')
  const apps = read('src/views/ApplicationsView.vue')
  const defs = read('src/views/DefinitionsView.vue')
  const memos = read('src/views/MemosView.vue')
  const system = read('src/views/SystemListView.vue')

  // Tab active: bottom accent only, no accent-bg fill
  assert.match(css, /\.workspace-tab\[data-active="true"\]\s*\{[^}]*border-bottom-color:var\(--accent-ink\)/)
  assert.match(css, /\.workspace-tab\[data-active="true"\]\s*\{[^}]*background:transparent/)
  assert.doesNotMatch(css, /\.workspace-tab\[data-active="true"\]\s*\{[^}]*background:var\(--accent-bg\)/)

  // Shared status pills live in ui.css; feature CSS must not redefine them
  assert.match(css, /\.status-pill,\.supplier-status/)
  assert.match(css, /data-status="draft"[^}]*ink-muted/)
  assert.match(css, /data-status="in_review"[^}]*border-color:var\(--line\)/)
  assert.doesNotMatch(supplier, /\.supplier-status\s*\{/)

  // CTA: query/search secondary; create/draw primary
  assert.match(biz, /button-secondary[^>]*>[\s\S]*?查询/)
  assert.match(biz, /class="button"[^>]*>[\s\S]*?新建|class="button"[^:]*:to=[\s\S]*?新建/)
  assert.match(exports, /button-secondary[^>]*>[\s\S]*?查询/)
  assert.match(defs, /button-secondary[^>]*>[\s\S]*?查询|button-secondary[^>]*>查询/)
  assert.match(defs, /class="button"[^>]*>[\s\S]*?绘制流程/)
  assert.match(memos, /button-secondary[^>]*>[\s\S]*?搜索/)
  assert.match(system, /button-secondary[^>]*>搜索</)

  // Applications: shared status-pill, no slate round ad-hoc
  assert.match(apps, /class="status-pill"[^:]*:data-status="row\.status"/)
  assert.doesNotMatch(apps, /rounded-full bg-slate-100/)

  // list-toolbar + page-actions rhythm on representative pages
  assert.match(biz, /class="list-toolbar"/)
  assert.match(biz, /class="page-actions"/)
  assert.match(exports, /class="list-toolbar"/)
  assert.match(exports, /class="page-actions"/)
  assert.match(defs, /class="list-toolbar"/)
  assert.match(memos, /class="list-toolbar"/)
  assert.match(memos, /class="page-actions"/)
  assert.match(apps, /class="list-toolbar"/)
  assert.match(apps, /class="page-actions"/)
})
