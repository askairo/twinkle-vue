// Real Chrome and real theme/UI; all API records are synthetic, no live management data writes.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'
const root = path.resolve(import.meta.dirname, '..'), folder = path.join(root, '.twinkle/theme-browser')
await fs.mkdir(folder, { recursive: true })
const xml = await fs.readFile(path.join(root, 'src/features/designer/application.bpmn'), 'utf8')
const key = 'twinkle.theme.preference.v1', checks = [], errors = []
const server = await createServer({ root, cacheDir: '.twinkle/theme-vite-cache', server: { host: '127.0.0.1', port: 5176, strictPort: true }, define: { 'import.meta.env.VITE_DRAFT_SCOPE': JSON.stringify('theme-browser-probe') } })
let browser
async function api(route) {
  const p = new URL(route.request().url()).pathname
  let json = { code: 200 }
  if (p.endsWith('/logout')) json = { code: 200 }
  else if (p.endsWith('/captchaImage')) json = { code: 200, captchaEnabled: false }
  else if (p.endsWith('/getInfo')) json = { code: 200, user: { userId: 1, userName: 'synthetic_theme_admin', nickName: 'Theme Probe' }, permissions: ['*:*:*'] }
  else if (p.endsWith('/getRouters')) json = { code: 200, data: [] }
  else if (p.endsWith('/system/dept/list')) json = { code: 200, data: [{ deptId: 100, parentId: 0, deptName: '主题公司', orderNum: 1, status: '0' }, { deptId: 101, parentId: 100, deptName: '主题部门', orderNum: 1, status: '0' }] }
  else if (p.endsWith('/system/dept/100')) json = { code: 200, data: { deptId: 100, parentId: 0, deptName: '主题公司', orderNum: 1, status: '0' } }
  else if (p.endsWith('/processDefinition/list')) json = { code: 200, rows: [{ id: 'probe:1', key: 'twinkleApplication', name: '主题流程', version: 1, deploymentId: 'probe', resourceName: 'probe.bpmn', suspendState: 1 }] }
  else if (p.endsWith('/getDefinitionXML')) return route.fulfill({ contentType: 'application/xml', body: xml })
  else if (p.endsWith('/demo/applications')) json = { code: 200, rows: [{ id: 1, title: '主题申请', content: 'Synthetic only', status: 'draft', applicantId: 1, reviewer: 'synthetic_theme_admin', approver: 'synthetic_theme_admin' }] }
  else throw new Error('Unexpected synthetic API request: ' + p)
  await route.fulfill({ json })
}
const mark = text => { checks.push(text); console.log('PASS ' + text) }
async function mode(page, name) {
  if (!(await page.getByRole('dialog', { name: '外观主题', exact: true }).isVisible())) await page.getByRole('button', { name: /^主题设置/ }).click()
  await page.getByRole('dialog', { name: '外观主题', exact: true }).locator('label').filter({ hasText: name }).click()
  await page.keyboard.press('Escape')
}
async function effective(page, value) { await page.waitForFunction(v => document.documentElement.dataset.theme === v && !document.documentElement.classList.contains('theme-applying'), value) }
async function colors(page, selector) { return page.locator(selector).first().evaluate(node => { const s = getComputedStyle(node); return { bg: s.backgroundColor, color: s.color, border: s.borderColor } }) }
function luminance(color) { const rgb = color.match(/[\d.]+/g).slice(0, 3).map(Number).map(n => { const v = n / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }); return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2] }
function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05) }
try {
  await server.listen(); browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ colorScheme: 'dark', viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
  await context.route(url => url.pathname.startsWith('/api/'), api)
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message))
  let release; const gate = new Promise(resolve => { release = resolve })
  await page.route(url => url.pathname === '/src/main.ts', async route => { await gate; await route.continue() })
  await page.goto('http://127.0.0.1:5176/login', { waitUntil: 'commit' })
  await effective(page, 'dark'); assert.equal(await page.locator('#app').evaluate(n => n.childElementCount), 0)
  assert.equal(await page.evaluate(() => document.documentElement.style.colorScheme), 'dark')
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(11, 18, 32)')
  release(); await page.getByRole('button', { name: /^主题设置/ }).waitFor(); await page.unroute(url => url.pathname === '/src/main.ts')
  mark('system dark is applied before app execution, including first-paint background and browser color-scheme')
  await page.emulateMedia({ colorScheme: 'light' }); await effective(page, 'light')
  await mode(page, '暗色'); await effective(page, 'dark'); await page.emulateMedia({ colorScheme: 'light' }); await effective(page, 'dark')
  assert.equal(await page.evaluate(k => localStorage.getItem(k), key), 'dark')
  await page.reload(); await page.getByRole('button', { name: /主题设置，当前暗色/ }).waitFor(); await effective(page, 'dark')
  const loginField = await colors(page, '#password'); assert.ok(contrast(loginField.color, loginField.bg) >= 4.5)
  mark('manual mode persists across reload, overrides OS, and dark login fields maintain readable contrast')
  await mode(page, '亮色'); await effective(page, 'light'); await mode(page, '跟随系统'); await effective(page, 'light')
  await page.emulateMedia({ colorScheme: 'dark' }); await effective(page, 'dark')
  await page.getByRole('button', { name: /^主题设置/ }).focus(); await page.keyboard.press('Enter'); await page.getByRole('dialog', { name: '外观主题' }).waitFor(); await page.keyboard.press('ArrowUp')
  assert.equal(await page.getByRole('radio', { name: '暗色', exact: true }).isChecked(), true)
  await page.keyboard.press('Escape'); assert.equal(await page.getByRole('dialog', { name: '外观主题' }).count(), 0)
  assert.equal(await page.getByRole('button', { name: /^主题设置/ }).evaluate(n => n === document.activeElement), true)
  mark('system tracking resumes and the accessible picker supports native radio arrows, Escape and focus restoration')
  await page.evaluate(() => sessionStorage.setItem('twinkle.token', 'synthetic-theme-session'))
  await page.goto('http://127.0.0.1:5176/'); await page.getByRole('heading', { name: /你好/ }).waitFor(); await effective(page, 'dark')
  const panel = await colors(page, '.panel'), header = await colors(page, 'header')
  assert.notEqual(panel.bg, 'rgb(255, 255, 255)'); assert.notEqual(header.bg, 'rgba(255, 255, 255, 0.85)'); assert.ok(contrast(panel.color, panel.bg) >= 4.5)
  assert.equal(await page.evaluate(() => sessionStorage.getItem('twinkle.token')), 'synthetic-theme-session')
  await page.screenshot({ path: path.join(folder, 'dark-workspace.png'), fullPage: true })
  await page.getByRole('button', { name: /^主题设置/ }).click()
  await page.screenshot({ path: path.join(folder, 'dark-theme-picker.png'), fullPage: true })
  await page.keyboard.press('Escape')
  mark('workspace/header/sidebar/shared panels adapt without changing authentication storage')
  await page.goto('http://127.0.0.1:5176/system/dept'); await page.getByRole('button', { name: '折叠 主题公司', exact: true }).waitFor()
  const head = await colors(page, 'thead'); assert.notEqual(head.bg, 'rgb(248, 250, 252)')
  await mode(page, '跟随系统'); await page.emulateMedia({ colorScheme: 'light' }); await effective(page, 'light')
  await page.getByRole('button', { name: '编辑 主题公司', exact: true }).click(); await page.waitForFunction(() => document.querySelector('#field-deptName')?.value === '主题公司')
  await page.getByLabel('公司 / 部门名称', { exact: true }).fill('未保存主题表单')
  await page.emulateMedia({ colorScheme: 'dark' }); await effective(page, 'dark')
  assert.equal(await page.getByLabel('公司 / 部门名称', { exact: true }).inputValue(), '未保存主题表单')
  const dialog = await colors(page, 'dialog[open]'), field = await colors(page, '#field-deptName')
  assert.notEqual(dialog.bg, 'rgb(255, 255, 255)'); assert.equal(field.bg, 'rgb(15, 23, 42)'); assert.ok(contrast(field.color, field.bg) >= 4.5)
  await page.screenshot({ path: path.join(folder, 'dark-tree-form.png'), fullPage: true })
  await page.getByRole('button', { name: '取消', exact: true }).click()
  mark('tree tables and native modal fields adapt on OS change while preserving unsaved form input')
  const peer = await context.newPage(); peer.on('pageerror', e => errors.push(e.message)); await peer.goto('http://127.0.0.1:5176/login')
  await mode(peer, '亮色'); await effective(page, 'light'); await mode(peer, '暗色'); await effective(page, 'dark')
  assert.equal(await page.evaluate(() => sessionStorage.getItem('twinkle.token')), 'synthetic-theme-session')
  await peer.close(); mark('cross-tab preference synchronization does not revoke the authenticated page')
  await page.goto('http://127.0.0.1:5176/applications'); await page.getByText('主题申请', { exact: true }).waitFor()
  const status = await colors(page, 'tbody .bg-slate-100'); assert.notEqual(status.bg, 'rgb(241, 245, 249)')
  await page.goto('http://127.0.0.1:5176/files'); await page.getByRole('heading', { name: '文件存储', exact: true }).waitFor(); assert.notEqual((await colors(page, '.panel')).bg, 'rgb(255, 255, 255)')
  mark('application status surfaces and file forms inherit the shared theme palette')
  await page.goto('http://127.0.0.1:5176/definitions'); await page.getByRole('button', { name: '编辑为新版本', exact: true }).click(); await page.locator('[data-element-id="task_review"] .djs-hit').first().click()
  await page.getByLabel('显示名称', { exact: true }).fill('主题切换保留编辑'); await page.getByLabel('显示名称', { exact: true }).press('Tab')
  await page.evaluate(() => { window.__themeProbeSvg = document.querySelector('.bpmn-canvas svg') })
  await mode(page, '亮色'); await mode(page, '暗色')
  assert.equal(await page.evaluate(() => window.__themeProbeSvg === document.querySelector('.bpmn-canvas svg')), true)
  assert.equal(await page.getByLabel('显示名称', { exact: true }).inputValue(), '主题切换保留编辑')
  assert.ok(await page.getByText('· 未保存', { exact: false }).isVisible())
  await page.getByRole('button', { name: '保存本机草稿', exact: true }).click(); await page.getByRole('status').filter({ hasText: '本机草稿已保存' }).waitFor()
  const draftBefore = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('twinkle.bpmn.draft.v1:'))))
  const [one] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '导出 XML', exact: true }).click()]); const before = await fs.readFile(await one.path(), 'utf8')
  await mode(page, '亮色'); await mode(page, '暗色')
  const [two] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '导出 XML', exact: true }).click()]); assert.equal(await fs.readFile(await two.path(), 'utf8'), before)
  assert.deepEqual(await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('twinkle.bpmn.draft.v1:')))), draftBefore)
  assert.equal((await colors(page, '.bpmn-canvas')).bg, 'rgb(255, 255, 255)')
  assert.notEqual((await colors(page, 'aside[aria-label="流程属性"]')).bg, 'rgb(248, 250, 252)')
  assert.ok(await page.locator('.bjs-powered-by').isVisible()); assert.ok((await page.locator('.bjs-powered-by').getAttribute('href')).includes('bpmn.io'))
  await page.screenshot({ path: path.join(folder, 'dark-designer.png'), fullPage: true })
  mark('theme changes preserve live Modeler/dirty edits/XML/DI/draft/auth; paper and attribution remain readable')
  await page.getByRole('button', { name: '关闭设计器', exact: true }).click(); await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await mode(page, '亮色'); await mode(page, '暗色'); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.getByRole('button', { name: '打开导航', exact: true }).click(); await page.getByRole('navigation', { name: '主导航' }).waitFor(); await page.getByRole('button', { name: '关闭导航', exact: true }).click()
  mark('390px header/theme controls and mobile navigation work without document overflow')
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '退出登录', exact: true }).click(); await page.waitForURL('**/login')
  assert.equal(await page.evaluate(k => localStorage.getItem(k), key), 'dark'); assert.equal(await page.evaluate(() => sessionStorage.getItem('twinkle.token')), null)
  await page.getByRole('button', { name: /主题设置，当前暗色/ }).waitFor()
  mark('logout clears credentials/drafts but preserves the separate non-secret local theme preference')
  await context.close()
  const blocked = await browser.newContext({ colorScheme: 'dark' }); await blocked.route(url => url.pathname.startsWith('/api/'), api)
  // The Vite devtools dependency itself uses localStorage unguarded. Full denial is tested against the production build separately.
  await blocked.addInitScript(() => {
    const get = Storage.prototype.getItem, set = Storage.prototype.setItem
    Storage.prototype.getItem = function (key) { if (key === 'twinkle.theme.preference.v1') throw new Error('theme storage denied'); return get.call(this, key) }
    Storage.prototype.setItem = function (key, value) { if (key === 'twinkle.theme.preference.v1') throw new Error('theme storage denied'); return set.call(this, key, value) }
  })
  const denied = await blocked.newPage(); denied.on('pageerror', e => errors.push(e.message)); await denied.goto('http://127.0.0.1:5176/login'); await effective(denied, 'dark'); await mode(denied, '亮色'); await effective(denied, 'light')
  await denied.getByRole('button', { name: /^主题设置/ }).click(); await denied.getByRole('status').filter({ hasText: '浏览器存储不可用' }).waitFor(); await blocked.close()
  mark('denied theme storage keeps login and in-memory switching usable with a clear warning; full denial checked in production')
  assert.deepEqual(errors, [])
  await fs.writeFile(path.join(folder, 'result.json'), JSON.stringify({ at: new Date().toISOString(), scope: 'real Chrome/synthetic APIs; no live data writes', checks, pageErrors: errors }, null, 2))
  console.log('PASS ' + checks.length + ' real theme UI groups, no page errors.')
} finally { await browser?.close(); await server.close() }
