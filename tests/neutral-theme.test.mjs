import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const css = await fs.readFile(new URL('../src/style.css', import.meta.url), 'utf8'),
  ui = await fs.readFile(new URL('../src/ui.css', import.meta.url), 'utf8'),
  bootstrap = await fs.readFile(new URL('../public/theme.js', import.meta.url), 'utf8')
const palettes = [
  ...css.matchAll(/:root(?:\[data-theme="dark"\])?(?:\s*,\s*\.theme-dark)?\s*\{([\s\S]*?)\n\}/g),
].map(match =>
  Object.fromEntries(
    [...match[1].matchAll(/--([\w-]+):\s*(#[\da-f]{6})(?=;)/gi)].map(item => [item[1], item[2]]),
  ),
)
function luminance(hex) {
  const c = hex
    .slice(1)
    .match(/../g)
    .map(c => parseInt(c, 16) / 255)
    .map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
}
function contrast(a, b) {
  const x = luminance(a),
    y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
test('both workspace palettes are neutral grayscale, not the previous navy/indigo surfaces', () => {
  assert.equal(palettes.length, 2)
  for (const palette of palettes)
    for (const key of [
      'page-bg',
      'surface',
      'surface-muted',
      'surface-hover',
      'sidebar-bg',
      'ink',
      'ink-secondary',
      'ink-muted',
      'line',
      'input-bg',
      'primary',
      'primary-ink',
      'accent-bg',
      'accent-ink',
    ]) {
      const channels = palette[key].slice(1).match(/../g)
      assert.equal(new Set(channels).size, 1, key)
    }
  assert.equal(palettes[1]['page-bg'], '#181818')
})
test('both primary polarities, body/secondary text and semantic statuses retain readable contrast', () => {
  for (const p of palettes) {
    for (const key of ['ink', 'ink-secondary', 'ink-muted'])
      assert.ok(contrast(p[key], p.surface) >= 4.5, key)
    assert.ok(contrast(p['primary-ink'], p.primary) >= 4.5)
    for (const state of ['success', 'warning', 'danger'])
      assert.ok(contrast(p[state + '-ink'], p[state + '-bg']) >= 4.5, state)
  }
  assert.match(ui, /\.button \{[^}]*color:var\(--primary-ink\)/)
  assert.match(ui, /data-state="current"\] \.workflow-progress-dot[^}]*color:var\(--primary-ink\)/)
})
test('first paint matches palette and status/overlay styling consumes shared tokens rather than local dark colors', async () => {
  for (const p of palettes) assert.ok(bootstrap.includes(p['page-bg']))
  assert.ok(!css.includes('#0b1220'))
  assert.ok(!css.includes('#252350'))
  assert.match(css, /\.bg-indigo-50/)
  const supplier = await fs.readFile(
    new URL('../src/features/bizexample/bizexample.css', import.meta.url),
    'utf8',
  )
  assert.doesNotMatch(supplier, /#[\da-f]{3,8}\b/i)
  assert.match(ui, /background:var\(--overlay\)/)
  assert.match(ui, /color:var\(--danger-ink\)/)
})
