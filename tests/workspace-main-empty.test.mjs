import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')

test('workspace-main-empty shared outlet fallback: no bare page-bg when tab lacks Component/route', () => {
  const layout = read('src/layouts/WorkspaceLayout.vue')
  const css = read('src/ui.css')
  const fallback = read('src/features/workspace/WorkspaceOutletFallback.vue')
  const supplier = read('src/features/bizexample/bizexample.css')
  const biz = read('src/views/BizExamplesView.vue')

  // Gate preserved; KeepAlive host still requires Component && activeTab.route
  assert.match(layout, /v-if="Component && activeTab\?\.route"/)
  // Shared fallback when tab exists but outlet not ready
  assert.match(layout, /WorkspaceOutletFallback/)
  assert.match(layout, /activeTab && !\(Component && activeTab\.route\)/)
  assert.match(layout, /outlet-fallback-/)

  // Skin in ui.css (t248u), not biz-example feature CSS / view patch
  assert.match(css, /\.workspace-outlet-fallback\s*\{/)
  assert.match(css, /background:var\(--surface\)/)
  assert.doesNotMatch(supplier, /workspace-outlet-fallback/)
  assert.doesNotMatch(biz, /workspace-outlet-fallback/)

  // Fallback UX: pending copy, timeout→alert, retry + home
  assert.match(fallback, /正在打开/)
  assert.match(fallback, /无法打开/)
  assert.match(fallback, /OUTLET_TIMEOUT_MS = 12_000/)
  assert.match(fallback, /router\.onError/)
  assert.match(fallback, /workspace\.accept\(current, true\)/)
  assert.match(fallback, /router\.replace\(props\.fullPath\)/)
  assert.match(fallback, /router\.push\('\/'\)/)
  assert.match(fallback, /failed \? 'alert' : 'status'/)
  assert.match(fallback, /aria-busy/)
})
