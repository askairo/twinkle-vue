import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => readFileSync(join(root, rel), 'utf8')

test('status-tabs-stable shared contract: constant weight, ui.css only, views use status-tabs', () => {
  const css = read('src/ui.css')
  const supplier = read('src/features/bizexample/bizexample.css')
  const list = read('src/views/BizExamplesView.vue')
  const detail = read('src/views/BizExampleDetailView.vue')

  // Shared skin in ui.css with short-term supplier-* aliases
  assert.match(css, /\.status-tabs,\.supplier-tabs\s*\{/)
  assert.match(css, /\.status-tab-count,\.supplier-count\s*\{/)
  assert.match(css, /\.status-tabs button,\.supplier-tabs button\s*\{[^}]*font-weight:500/)
  assert.match(css, /font-variant-numeric:tabular-nums/)

  // Active: color + bottom edge only — no font-weight bump in the active rule
  const activeRe =
    /\.status-tabs button\[aria-current="page"\],\.status-tabs button\[aria-selected="true"\],\.supplier-tabs button\[aria-current="page"\],\.supplier-tabs button\[aria-selected="true"\]\s*\{([^}]*)\}/
  const active = css.match(activeRe)
  assert.ok(active, 'active status-tabs rule missing')
  assert.match(active[1], /color:var\(--accent-ink\)/)
  assert.match(active[1], /border-bottom-color:var\(--accent-ink\)/)
  assert.doesNotMatch(active[1], /font-weight/)

  // Feature CSS must not keep a parallel full skin
  assert.doesNotMatch(supplier, /\.supplier-tabs\s*\{/)
  assert.doesNotMatch(supplier, /\.supplier-count\s*\{/)
  assert.doesNotMatch(supplier, /\.supplier-tabs[^]*font-weight/)

  // Business pages switch to shared class names
  assert.match(list, /class="status-tabs"/)
  assert.match(list, /class="status-tab-count"/)
  assert.doesNotMatch(list, /class="supplier-tabs"/)
  assert.match(detail, /class="status-tabs"/)
  assert.match(detail, /class="status-tab-count"/)
  assert.doesNotMatch(detail, /class="supplier-tabs"/)
})
