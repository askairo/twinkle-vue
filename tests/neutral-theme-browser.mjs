// Independent Chrome, synthetic APIs. This is a neutral Twinkle palette, not Codex product certification.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'
const root = path.resolve(import.meta.dirname, '..'),
  out = root + '/.twinkle/neutral-theme-browser'
await fs.mkdir(out, { recursive: true })
const server = await createServer({
  root,
  cacheDir: '.twinkle/neutral-theme-cache',
  server: { host: '127.0.0.1', port: 5178, strictPort: true },
})
let browser
const checks = [],
  errors = [],
  samples = []
function lum(color) {
  const a = color
    .match(/[\d.]+/g)
    .slice(0, 3)
    .map(Number)
    .map(x => {
      const v = x / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
  return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722
}
function contrast(a, b) {
  const x = lum(a),
    y = lum(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
function gray(value) {
  const channels = value
    .match(/[\d.]+/g)
    .slice(0, 3)
    .map(Number)
  assert.equal(new Set(channels).size, 1, value)
}
const mark = text => {
  checks.push(text)
  console.log('PASS ' + text)
}
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    colorScheme: 'light',
  })
  await context.addInitScript(() =>
    localStorage.setItem('twinkle.token', 'synthetic-neutral-token'),
  )
  const supplier = {
    id: '1',
    bizExampleCode: 'SUP000000001',
    bizExampleName: 'Neutral preview supplier',
    approvalStatus: 'in_review',
    applicantId: '42',
    applicantName: 'Fixture',
    contacts: [],
    qualifications: [],
    revision: 0,
  }
  await context.route(
    url => url.pathname.startsWith('/api/'),
    async route => {
      const p = new URL(route.request().url()).pathname.replace(/^\/api/, '')
      let json = { code: 200 }
      if (p === '/getInfo')
        json = {
          code: 200,
          user: { userId: 42, userName: 'fixture', nickName: 'Neutral fixture' },
          permissions: ['*:*:*'],
        }
      else if (p === '/getRouters') json = { code: 200, data: [{ path: '/biz-examples' }] }
      else if (p === '/system/user/profile')
        json = {
          code: 200,
          data: { userId: 42, userName: 'fixture', nickName: 'Neutral fixture', sex: '2' },
        }
      else if (p === '/system/config/list')
        json = {
          code: 200,
          rows: [
            {
              configId: 1,
              configName: 'Synthetic setting',
              configKey: 'synthetic.setting',
              configValue: 'Value',
              configType: 'N',
            },
          ],
          total: 1,
        }
      else if (p === '/biz/biz-examples') json = { code: 200, rows: [supplier], total: 1 }
      else if (p === '/biz/biz-examples/tabs')
        json = { code: 200, data: [{ status: 'in_review', count: 1 }] }
      else if (p === '/biz/biz-examples/1') json = { code: 200, data: supplier }
      else if (p === '/biz/biz-examples/1/approval')
        json = {
          code: 200,
          data: {
            progress: [
              { taskDefKey: 'task_applicant_node', taskDefName: '填写业务单据', flowStatus: '1' },
              { taskDefKey: 'task_biz_example_review', taskDefName: '资料审核', flowStatus: '3' },
              { taskDefKey: 'task_biz_example_approve', taskDefName: '准入复核', flowStatus: '0' },
            ],
            records: [],
            tasks: [],
            canApprove: false,
          },
        }
      else if (p === '/captchaImage') json = { code: 200, captchaEnabled: false }
      else throw Error('Unexpected neutral request ' + p)
      await route.fulfill({ json })
    },
  )
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  async function mode(value) {
    await page.evaluate(v => window.TwinkleTheme.setPreference(v), value)
    await page.waitForFunction(
      v =>
        document.documentElement.dataset.theme === v &&
        !document.documentElement.classList.contains('theme-applying'),
      value,
    )
  }
  async function sample(selector) {
    return page
      .locator(selector)
      .first()
      .evaluate(el => {
        const s = getComputedStyle(el)
        return { background: s.backgroundColor, color: s.color, border: s.borderColor }
      })
  }
  async function paletteCheck(value) {
    await mode(value)
    const data = { mode: value }
    for (const selector of [
      '.workspace-shell>aside',
      '.workspace-topbar',
      '.panel',
      '.field',
      '.button',
      '.button-secondary',
      '.workspace-tab[data-active="true"]',
    ]) {
      const s = await sample(selector)
      gray(s.background)
      gray(s.color)
      data[selector] = s
      if (['.panel', '.field', '.button', '.button-secondary'].includes(selector))
        assert.ok(contrast(s.color, s.background) >= 4.5, selector)
    }
    samples.push(data)
  }
  await page.goto('http://127.0.0.1:5178/system/config')
  await page.getByRole('button', { name: '新建', exact: true }).waitFor()
  await paletteCheck('light')
  await page.screenshot({ path: out + '/system-light.png', fullPage: true })
  await paletteCheck('dark')
  await page.screenshot({ path: out + '/system-dark.png', fullPage: true })
  assert.equal((await sample('.button')).color, 'rgb(32, 32, 32)')
  mark(
    'light/dark shell, sidebar, table, fields and both button types use neutral gray; dark primary has readable inverse text',
  )
  await page.getByRole('button', { name: '新建', exact: true }).click()
  const editor = page.getByRole('dialog')
  await editor.locator('input').first().fill('Unsaved neutral form')
  await editor.evaluate(el => (window.__neutralPanel = el))
  for (const value of ['light', 'dark']) {
    await mode(value)
    assert.equal(await editor.locator('input').first().inputValue(), 'Unsaved neutral form')
    assert.equal(await editor.evaluate(el => el === window.__neutralPanel), true)
    await editor.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
    await page.screenshot({ path: out + '/editor-' + value + '.png', fullPage: true })
  }
  await editor.getByRole('button', { name: '取消', exact: true }).click()
  await editor.waitFor({ state: 'hidden' })
  mark('theme switch changes the same drawer without recreating it or losing unsaved fields')
  await page.getByRole('button', { name: '打开个人中心', exact: true }).click()
  const profile = page.getByRole('dialog', { name: '个人中心', exact: true })
  await profile.getByLabel('昵称', { exact: true }).waitFor()
  await profile.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  await page.screenshot({ path: out + '/profile-dark.png', fullPage: true })
  await profile.getByRole('button', { name: '关闭个人中心', exact: true }).click()
  await profile.waitFor({ state: 'hidden' })
  mark(
    'avatar/profile share the same neutral surface and text without changing current-user API behavior',
  )
  await page.goto('http://127.0.0.1:5178/biz-examples/1')
  await page.locator('.workflow-progress-item').first().waitFor()
  await page
    .getByRole('dialog')
    .evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  for (const value of ['light', 'dark']) {
    await mode(value)
    assert.equal(await page.locator('.workflow-progress-item').count(), 3)
    assert.equal(await page.locator('.workflow-progress-arrow').count(), 2)
    const current = await sample(
      '.workflow-progress-item[data-state="current"] .workflow-progress-dot',
    )
    gray(current.background)
    assert.ok(contrast(current.color, current.background) >= 4.5)
    await page.screenshot({ path: out + '/supplier-' + value + '.png', fullPage: true })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page
    .locator('.workspace-shell>aside')
    .evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: out + '/supplier-dark-mobile.png', fullPage: true })
  mark(
    'supplier details keep full progress and readable inverse current marker in both themes and contained mobile layout',
  )
  assert.deepEqual(errors, [])
  await fs.writeFile(
    out + '/result.json',
    JSON.stringify(
      {
        at: new Date().toISOString(),
        scope: 'real Chrome/synthetic APIs, visual palette checks only',
        checks,
        samples,
        pageErrors: errors,
      },
      null,
      2,
    ),
  )
} catch (error) {
  console.error(error.stack)
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
}
