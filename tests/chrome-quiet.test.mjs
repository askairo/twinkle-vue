import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')

test('chrome-quiet shared contract: ghost chrome + quiet sidebar + neutralized login', () => {
  const css = read('src/ui.css')
  const style = read('src/style.css')
  const layout = read('src/layouts/WorkspaceLayout.vue')
  const theme = read('src/features/theme/ThemeButton.vue')
  const todo = read('src/components/TodoReminder.vue')
  const login = read('src/views/LoginView.vue')

  assert.match(css, /\.icon-button-ghost/)
  assert.match(css, /\.icon-button\.icon-button-chrome/)
  assert.match(css, /width:28px/)
  assert.match(css, /\.sidebar-version/)

  assert.match(theme, /icon-button-ghost icon-button-chrome theme-trigger/)
  assert.match(todo, /icon-button-ghost icon-button-chrome todo-reminder-trigger/)
  assert.match(layout, /icon-button-ghost icon-button-chrome workspace-navigation-toggle/)
  assert.doesNotMatch(style, /\.theme-trigger \{[^}]*border:1px solid/)

  assert.doesNotMatch(layout, /为下一次创造做好准备/)
  assert.doesNotMatch(layout, /Twinkle Scaffold/)
  assert.doesNotMatch(layout, /Scaffold/)
  assert.match(layout, /sidebar-version eyebrow/)

  assert.doesNotMatch(login, />WORKSPACE</)
  assert.doesNotMatch(login, /text-indigo-/)
  assert.doesNotMatch(login, /login-brand-/)
  assert.match(login, /brand-panel theme-dark/)
  assert.match(login, /brand-glow/)
  assert.match(login, /class="eyebrow mb-6"/)
  assert.doesNotMatch(style, /login-brand-/)
  assert.doesNotMatch(style, /#0f0f0f/)
  assert.match(style, /\.brand-panel/)
  assert.match(style, /\.theme-dark/)
  assert.match(style, /\.brand-glow/)
})
