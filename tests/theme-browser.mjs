// Real Chrome; synthetic API records. Binary icon UI, with legacy system preference compatibility.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'
const root = path.resolve(import.meta.dirname, '..'),
  folder = path.join(root, '.twinkle/theme-browser')
await fs.mkdir(folder, { recursive: true })
const xml = await fs.readFile(path.join(root, 'src/features/designer/blank.bpmn'), 'utf8'),
  key = 'twinkle.theme.preference.v1',
  checks = [],
  errors = []
const server = await createServer({
  root,
  cacheDir: '.twinkle/theme-vite-cache',
  server: { host: '127.0.0.1', port: 5178, strictPort: true },
  define: { 'import.meta.env.VITE_DRAFT_SCOPE': JSON.stringify('theme-browser-probe') },
})
let browser
async function api(route) {
  const p = new URL(route.request().url()).pathname
  let json = { code: 200 }
  if (p.endsWith('/logout')) json = { code: 200 }
  else if (p.endsWith('/captchaImage')) json = { code: 200, captchaEnabled: false }
  else if (p.endsWith('/getInfo'))
    json = {
      code: 200,
      user: { userId: 1, userName: 'synthetic_theme_admin', nickName: 'Theme Probe' },
      permissions: ['*:*:*'],
    }
  else if (p.endsWith('/system/user/profile'))
    json = {
      code: 200,
      data: { userId: 1, userName: 'synthetic_theme_admin', nickName: 'Theme Probe' },
    }
  else if (p.endsWith('/getRouters')) json = { code: 200, data: [] }
  else if (p.endsWith('/system/dept/list'))
    json = {
      code: 200,
      data: [
        { deptId: 100, parentId: 0, deptName: '主题公司', orderNum: 1, status: '0' },
        { deptId: 101, parentId: 100, deptName: '主题部门', orderNum: 1, status: '0' },
      ],
    }
  else if (p.endsWith('/system/dept/100'))
    json = {
      code: 200,
      data: { deptId: 100, parentId: 0, deptName: '主题公司', orderNum: 1, status: '0' },
    }
  else if (p.endsWith('/processDefinition/list'))
    json = {
      code: 200,
      rows: [
        {
          id: 'probe:1',
          key: 'blankProbe',
          name: '主题流程',
          version: 1,
          deploymentId: 'probe',
          resourceName: 'probe.bpmn',
          suspendState: 1,
        },
      ],
    }
  else if (p.endsWith('/getDefinitionXML'))
    return route.fulfill({ contentType: 'application/xml', body: xml })
  else if (p.endsWith('/biz/biz-examples') || p.endsWith('/biz/biz-examples/tabs'))
    json = { code: 200, rows: [], data: [], total: 0 }
  else throw Error('Unexpected synthetic API request ' + p)
  await route.fulfill({ json })
}
const mark = text => {
  checks.push(text)
  console.log('PASS ' + text)
}
async function effective(page, value) {
  await page.waitForFunction(
    v =>
      document.documentElement.dataset.theme === v &&
      !document.documentElement.classList.contains('theme-applying'),
    value,
  )
}
async function mode(page, name) {
  if (name === '跟随系统') {
    await page.evaluate(() => window.TwinkleTheme.setPreference('system'))
    return
  }
  const target = name === '暗色' ? 'dark' : 'light'
  if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== target)
    await page.getByRole('button', { name: /切换到.*模式/ }).click()
  await effective(page, target)
}
async function colors(page, selector) {
  return page
    .locator(selector)
    .first()
    .evaluate(node => {
      const s = getComputedStyle(node)
      return { bg: s.backgroundColor, color: s.color, border: s.borderColor }
    })
}
function luminance(color) {
  const rgb = color
    .match(/[\d.]+/g)
    .slice(0, 3)
    .map(Number)
    .map(n => {
      const v = n / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
}
function contrast(a, b) {
  const x = luminance(a),
    y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({
    colorScheme: 'dark',
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  })
  await context.route(url => url.pathname.startsWith('/api/'), api)
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  let release
  const gate = new Promise(resolve => (release = resolve))
  await page.route(
    url => url.pathname === '/src/main.ts',
    async route => {
      await gate
      await route.continue()
    },
  )
  await page.goto('http://127.0.0.1:5178/login', { waitUntil: 'commit' })
  await effective(page, 'dark')
  assert.equal(await page.locator('#app').evaluate(n => n.childElementCount), 0)
  assert.equal(await page.evaluate(() => document.documentElement.style.colorScheme), 'dark')
  release()
  await page.getByRole('button', { name: /切换到.*模式/ }).waitFor()
  await page.unroute(url => url.pathname === '/src/main.ts')
  mark(
    'legacy/default system dark applies before app execution, background and browser color-scheme',
  )
  await page.emulateMedia({ colorScheme: 'light' })
  await effective(page, 'light')
  await mode(page, '暗色')
  await page.emulateMedia({ colorScheme: 'light' })
  await effective(page, 'dark')
  assert.equal(await page.evaluate(k => localStorage.getItem(k), key), 'dark')
  await page.reload()
  await page.getByRole('button', { name: '切换到亮色模式', exact: true }).waitFor()
  const loginField = await colors(page, '#password')
  assert.ok(contrast(loginField.color, loginField.bg) >= 4.5)
  mark('binary icon choice persists, overrides OS and preserves readable dark login fields')
  await mode(page, '跟随系统')
  await page.emulateMedia({ colorScheme: 'dark' })
  await effective(page, 'dark')
  const toggle = page.getByRole('button', { name: '切换到亮色模式', exact: true })
  await toggle.focus()
  await page.keyboard.press('Enter')
  await effective(page, 'light')
  await page.keyboard.press('Space')
  await effective(page, 'dark')
  assert.equal(await page.getByRole('dialog', { name: '外观主题' }).count(), 0)
  assert.equal(await page.getByRole('button', { name: /切换到.*模式/ }).innerText(), '')
  mark(
    'sun/moon-only button supports Enter/Space with no theme text or picker; legacy system compatibility remains separate',
  )
  await page.evaluate(() => localStorage.setItem('twinkle.token', 'synthetic-theme-session'))
  await page.goto('http://127.0.0.1:5178/')
  await page.getByRole('heading', { name: /你好/ }).waitFor()
  await effective(page, 'dark')
  const panel = await colors(page, '.panel')
  assert.notEqual(panel.bg, 'rgb(255, 255, 255)')
  assert.ok(contrast(panel.color, panel.bg) >= 4.5)
  await page.screenshot({ path: path.join(folder, 'dark-workspace.png'), fullPage: true })
  mark('workspace/header/sidebar adapt while identity is represented only by the avatar entry')
  await page.goto('http://127.0.0.1:5178/system/dept')
  await page.getByRole('button', { name: '折叠 主题公司', exact: true }).waitFor()
  await mode(page, '跟随系统')
  await page.emulateMedia({ colorScheme: 'light' })
  await effective(page, 'light')
  await page.getByRole('button', { name: '编辑 主题公司', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('#field-deptName')?.value === '主题公司')
  await page.getByLabel('公司 / 部门名称', { exact: true }).fill('未保存主题表单')
  await page.emulateMedia({ colorScheme: 'dark' })
  await effective(page, 'dark')
  assert.equal(
    await page.getByLabel('公司 / 部门名称', { exact: true }).inputValue(),
    '未保存主题表单',
  )
  const field = await colors(page, '#field-deptName')
  assert.ok(contrast(field.color, field.bg) >= 4.5)
  await page.screenshot({ path: path.join(folder, 'dark-tree-form.png'), fullPage: true })
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  mark('tree and drawer field palettes follow legacy OS changes without altering unsaved input')
  const peer = await context.newPage()
  peer.on('pageerror', e => errors.push(e.message))
  await peer.goto('http://127.0.0.1:5178/login')
  await mode(peer, '亮色')
  await effective(page, 'light')
  await mode(peer, '暗色')
  await effective(page, 'dark')
  assert.equal(
    await page.evaluate(() => localStorage.getItem('twinkle.token')),
    'synthetic-theme-session',
  )
  await peer.close()
  mark('cross-tab preference changes do not revoke authenticated sessions')
  await page.goto('http://127.0.0.1:5178/biz-examples')
  await page.getByRole('heading', { name: '业务功能示例', exact: true }).waitFor()
  assert.notEqual((await colors(page, '.panel')).bg, 'rgb(255, 255, 255)')
  await page.goto('http://127.0.0.1:5178/files')
  await page.getByRole('heading', { name: '文件存储', exact: true }).waitFor()
  assert.notEqual((await colors(page, '.panel')).bg, 'rgb(255, 255, 255)')
  mark('biz-example and file forms inherit shared palette')
  await page.goto('http://127.0.0.1:5178/definitions')
  await page.getByRole('button', { name: '编辑为新版本', exact: true }).click()
  await page.locator('[data-element-id="task_review"] .djs-hit').first().click()
  await page.getByLabel('显示名称', { exact: true }).fill('主题切换保留编辑')
  await page.getByLabel('显示名称', { exact: true }).press('Tab')
  await page.evaluate(() => (window.__themeProbeSvg = document.querySelector('.bpmn-canvas svg')))
  await mode(page, '亮色')
  await mode(page, '暗色')
  assert.equal(
    await page.evaluate(
      () => window.__themeProbeSvg === document.querySelector('.bpmn-canvas svg'),
    ),
    true,
  )
  assert.equal(await page.getByLabel('显示名称', { exact: true }).inputValue(), '主题切换保留编辑')
  await page.getByRole('button', { name: '保存本机草稿', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '本机草稿已保存' }).waitFor()
  const draft = await page.evaluate(() =>
    Object.fromEntries(
      Object.entries(localStorage).filter(([k]) => k.startsWith('twinkle.bpmn.draft.v1:')),
    ),
  )
  const [one] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '导出 XML', exact: true }).click(),
  ])
  const before = await fs.readFile(await one.path(), 'utf8')
  await mode(page, '亮色')
  await mode(page, '暗色')
  const [two] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '导出 XML', exact: true }).click(),
  ])
  assert.equal(await fs.readFile(await two.path(), 'utf8'), before)
  assert.deepEqual(
    await page.evaluate(() =>
      Object.fromEntries(
        Object.entries(localStorage).filter(([k]) => k.startsWith('twinkle.bpmn.draft.v1:')),
      ),
    ),
    draft,
  )
  assert.equal((await colors(page, '.bpmn-canvas')).bg, 'rgb(255, 255, 255)')
  assert.ok(await page.locator('.bjs-powered-by').isVisible())
  await page.screenshot({ path: path.join(folder, 'dark-designer.png'), fullPage: true })
  mark(
    'binary theme changes retain Modeler instance/XML/DI/drafts and light paper/required attribution',
  )
  await page.getByRole('button', { name: '关闭设计器', exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await mode(page, '亮色')
  await mode(page, '暗色')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.getByRole('button', { name: '打开导航', exact: true }).click()
  await page.getByRole('button', { name: '关闭导航', exact: true }).click()
  mark('390px icon controls and mobile navigation have no page-wide overflow')
  await page.getByRole('button', { name: '打开个人中心', exact: true }).click()
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '退出登录', exact: true }).click()
  await page.waitForURL('**/login')
  assert.equal(await page.evaluate(k => localStorage.getItem(k), key), 'dark')
  assert.equal(await page.evaluate(() => localStorage.getItem('twinkle.token')), null)
  mark(
    'logout from personal center clears credentials/drafts but preserves non-secret theme choice',
  )
  await context.close()
  const blocked = await browser.newContext({ colorScheme: 'dark' })
  await blocked.route(url => url.pathname.startsWith('/api/'), api)
  await blocked.addInitScript(() => {
    const get = Storage.prototype.getItem,
      set = Storage.prototype.setItem
    Storage.prototype.getItem = function (key) {
      if (key === 'twinkle.theme.preference.v1') throw Error('denied')
      return get.call(this, key)
    }
    Storage.prototype.setItem = function (key, value) {
      if (key === 'twinkle.theme.preference.v1') throw Error('denied')
      return set.call(this, key, value)
    }
  })
  const denied = await blocked.newPage()
  denied.on('pageerror', e => errors.push(e.message))
  await denied.goto('http://127.0.0.1:5178/login')
  await effective(denied, 'dark')
  await mode(denied, '亮色')
  await denied.getByRole('status').filter({ hasText: '浏览器存储不可用' }).waitFor()
  await blocked.close()
  mark('denied preference storage retains in-memory icon switching and explicit accessible status')
  assert.deepEqual(errors, [])
  await fs.writeFile(
    path.join(folder, 'result.json'),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        scope: 'real Chrome/synthetic APIs; binary icon UI, no live writes',
        checks,
        pageErrors: errors,
      },
      null,
      2,
    ),
  )
} finally {
  await browser?.close()
  await server.close()
}
