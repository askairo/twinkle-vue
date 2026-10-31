// Real Chrome with synthetic API contracts. No live profile writes or remote avatar requests.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'
const root = path.resolve(import.meta.dirname, '..'),
  out = path.join(root, '.twinkle/header-experience')
await fs.mkdir(out, { recursive: true })
const server = await createServer({
  root,
  cacheDir: '.twinkle/header-experience-cache',
  server: { host: '127.0.0.1', port: 5178, strictPort: true },
  define: { 'import.meta.env.VITE_DRAFT_SCOPE': JSON.stringify('header-experience-synthetic') },
})
const checks = [],
  errors = [],
  calls = [],
  profile = {
    userId: '42',
    userName: 'fixture',
    nickName: 'Fixture name',
    email: 'original@example.invalid',
    phonenumber: '5550100',
    sex: '2',
    avatar: 'https://remote.invalid/track',
    dept: { deptName: 'Synthetic department' },
  }
const supplier = {
  id: '9007199254740993',
  bizExampleName: 'Synthetic supplier',
  bizExampleCode: 'SUP000000001',
  approvalStatus: 'draft',
  applicantId: '42',
  applicantName: 'Fixture name',
  revision: 0,
  contacts: [],
  qualifications: [],
}
let browser,
  rejectSave = true,
  holdSave = false,
  releaseSave
const mark = text => {
  checks.push(text)
  console.log('PASS ' + text)
}
async function until(test) {
  for (let i = 0; i < 300; i++) {
    if (test()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw Error('Synthetic condition timed out')
}
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    colorScheme: 'light',
  })
  await context.addInitScript(() => localStorage.setItem('twinkle.token', 'synthetic-header-token'))
  await context.route(
    url => url.pathname.startsWith('/api/'),
    async route => {
      const request = route.request(),
        url = new URL(request.url()),
        p = url.pathname.replace(/^\/api/, ''),
        method = request.method()
      calls.push({ p, method, body: method === 'PUT' ? request.postDataJSON() : undefined })
      let json = { code: 200 }
      if (p === '/getInfo') json = { code: 200, user: { ...profile }, permissions: ['*:*:*'] }
      else if (p === '/common/report/capabilities')
        json = { code: 404, msg: 'Unavailable in this legacy-contract fixture' }
      else if (p === '/getRouters') json = { code: 200, data: [{ path: '/biz-examples' }] }
      else if (p === '/system/user/profile' && method === 'GET')
        json = {
          code: 200,
          data: { ...profile },
          roleGroup: 'Synthetic role',
          postGroup: 'Synthetic post',
        }
      else if (p === '/system/user/profile' && method === 'PUT') {
        if (rejectSave) {
          rejectSave = false
          json = { code: 500, msg: 'Synthetic duplicate email' }
        } else {
          if (holdSave)
            await new Promise(resolve => {
              releaseSave = resolve
            })
          Object.assign(profile, request.postDataJSON())
          json = { code: 200 }
        }
      } else if (p === '/biz/biz-examples/tabs')
        json = { code: 200, data: [{ status: 'draft', count: 1 }] }
      else if (p === '/biz/biz-examples') json = { code: 200, rows: [supplier], total: 1 }
      else if (p === '/biz/biz-examples/duplicate-name') json = { code: 200, data: false }
      else if (p.endsWith('/approval'))
        json = { code: 200, data: { progress: [], tasks: [], records: [], canApprove: false } }
      else if (p === '/biz/biz-examples/' + supplier.id)
        json = { code: 200, data: structuredClone(supplier) }
      else if (p === '/system/dept/list')
        json = {
          code: 200,
          data: [{ deptId: 100, parentId: 0, deptName: 'Root', orderNum: 0, status: '0' }],
        }
      else if (p === '/system/menu/list')
        json = { code: 200, data: [{ menuId: 1, parentId: 0, menuName: 'Root', orderNum: 0 }] }
      else if (p.endsWith('/optionselect')) json = { code: 200, data: [] }
      else if (p.endsWith('/list'))
        json = {
          code: 200,
          total: 1,
          rows: [
            {
              userId: 100,
              userName: 'fixture',
              nickName: 'Synthetic',
              status: '0',
              roleId: 100,
              roleName: 'Synthetic role',
              postId: 100,
              postName: 'Synthetic post',
              dictId: 100,
              dictName: 'Synthetic dict',
              dictCode: 100,
              dictLabel: 'Synthetic label',
              configId: 100,
              configName: 'Synthetic config',
            },
          ],
        }
      else throw Error('Unexpected header request ' + method + ' ' + p)
      await route.fulfill({ json })
    },
  )
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  const external = []
  page.on('request', request => {
    if (new URL(request.url()).hostname === 'remote.invalid') external.push(request.url())
  })
  await page.goto('http://127.0.0.1:5178/system/config')
  await page.getByRole('button', { name: '新建', exact: true }).waitFor()
  assert.equal(await page.locator('.workspace-account').innerText(), '')
  assert.equal(await page.getByRole('button', { name: /已打开页面/ }).count(), 0)
  const avatar = await page.getByRole('button', { name: '打开个人中心', exact: true }).boundingBox()
  assert.equal(avatar.width, 32)
  assert.equal(avatar.height, 32)
  await page.getByRole('button', { name: '切换到暗色模式', exact: true }).click()
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  assert.equal(await page.locator('.theme-trigger').innerText(), '')
  await page.getByRole('button', { name: '切换到亮色模式', exact: true }).click()
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light')
  mark(
    'header contains only sun/moon toggle and 32px avatar; no theme/account text or unnecessary tab dropdown',
  )
  for (const name of ['人员管理', '角色权限', '岗位管理', '字典管理', '配置管理', '业务功能示例']) {
    const link = page
        .getByRole('navigation', { name: '主导航' })
        .getByRole('link', { name, exact: true }),
      href = await link.getAttribute('href')
    await link.click()
    await page.waitForURL(url => url.pathname === new URL(href, 'http://127.0.0.1:5178').pathname)
  }
  await page.waitForFunction(() => document.querySelectorAll('.workspace-tab').length === 8)
  assert.equal(await page.getByRole('button', { name: /已打开页面/ }).count(), 0)
  await page.setViewportSize({ width: 1024, height: 900 })
  await page.getByRole('button', { name: /已打开页面/ }).waitFor()
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.waitForFunction(() => !document.querySelector('.workspace-tab-tools>button'))
  await page.getByRole('tab', { selected: true }).first().press('Shift+F10')
  await page.getByRole('dialog', { name: '标签管理', exact: true }).waitFor()
  await page.keyboard.press('Escape')
  mark(
    'dropdown appears only for actual overflow and disappears when widened; context keyboard menu remains available',
  )
  const oldMenuReads = calls.filter(call => call.p === '/getRouters').length,
    oldListReads = calls.filter(
      call => call.p.endsWith('/list') || call.p === '/biz/biz-examples',
    ).length
  await page.getByRole('button', { name: '打开个人中心', exact: true }).click()
  const center = page.getByRole('dialog', { name: '个人中心', exact: true })
  await center.getByLabel('昵称', { exact: true }).waitFor()
  await center.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  const bounds = await center.boundingBox()
  assert.equal(Math.round(bounds.x + bounds.width), 1920)
  assert.equal(Math.round(bounds.width), 560)
  assert.equal(await center.getByRole('textbox', { name: '账号', exact: true }).count(), 0)
  await center.getByLabel('昵称', { exact: true }).fill('Updated fixture')
  await center.getByLabel('邮箱', { exact: true }).fill('updated@example.invalid')
  await center.getByRole('button', { name: '保存', exact: true }).click()
  await center.getByRole('alert').filter({ hasText: 'Synthetic duplicate email' }).waitFor()
  assert.equal(
    await center.getByLabel('邮箱', { exact: true }).inputValue(),
    'updated@example.invalid',
  )
  const sent = calls.find(call => call.p === '/system/user/profile' && call.method === 'PUT')
  assert.deepEqual(Object.keys(sent.body).sort(), ['email', 'nickName', 'phonenumber', 'sex'])
  holdSave = true
  await center.getByRole('button', { name: '保存', exact: true }).click()
  await until(() => !!releaseSave)
  await page.mouse.click(40, 300)
  assert.ok(await center.isVisible())
  assert.equal(
    await center.getByRole('button', { name: '关闭个人中心', exact: true }).isDisabled(),
    true,
  )
  holdSave = false
  releaseSave()
  await center.getByRole('status').filter({ hasText: '个人信息已保存' }).waitFor()
  assert.equal(profile.nickName, 'Updated fixture')
  assert.equal(calls.filter(call => call.p === '/getRouters').length, oldMenuReads)
  assert.equal(
    calls.filter(call => call.p.endsWith('/list') || call.p === '/biz/biz-examples').length,
    oldListReads,
  )
  assert.deepEqual(external, [])
  mark(
    'personal center uses current-user four-field whitelist, preserves failed input, blocks busy close and refreshes identity without reloading workspace',
  )
  await center.getByLabel('昵称', { exact: true }).fill('Unsaved profile')
  page.once('dialog', dialog => dialog.dismiss())
  await page.mouse.click(40, 300)
  assert.ok(await center.isVisible())
  assert.equal(await center.getAttribute('data-closing'), null)
  assert.equal(await center.getByLabel('昵称', { exact: true }).inputValue(), 'Unsaved profile')
  page.once('dialog', dialog => dialog.accept())
  await page.mouse.click(40, 300)
  await page.waitForFunction(
    () => document.querySelector('dialog.profile-panel')?.dataset.closing === 'true',
  )
  const frames = await center.evaluate(el =>
    el
      .getAnimations()
      .flatMap(animation => animation.effect.getKeyframes())
      .map(frame => frame.transform),
  )
  assert.ok(frames.some(frame => String(frame).includes('105%')))
  await center.waitFor({ state: 'hidden' })
  mark(
    'native backdrop closes rightward only after dirty confirmation; cancellation keeps panel and input intact',
  )
  await page
    .getByRole('navigation', { name: '主导航' })
    .getByRole('link', { name: '业务功能示例', exact: true })
    .click()
  await page
    .locator('.supplier-main-table')
    .getByRole('link', { name: 'Synthetic supplier', exact: true })
    .click()
  let drawer = page.getByRole('dialog', { name: /业务单据详情|单据详情/, exact: true })
  await drawer.waitFor()
  assert.equal(await drawer.evaluate(el => getComputedStyle(el).animationName), 'ui-panel-enter')
  await drawer.getByRole('link', { name: '编辑', exact: true }).click()
  await page.getByLabel('简称', { exact: true }).fill('Dirty supplier')
  const edit = page.url()
  page.once('dialog', dialog => dialog.dismiss())
  await page.locator('.workspace-drawer-shade').click({ position: { x: 10, y: 200 } })
  assert.equal(page.url(), edit)
  assert.equal(await page.getByRole('dialog').getAttribute('data-closing'), null)
  page.once('dialog', dialog => dialog.accept())
  await page.locator('.workspace-drawer-shade').click({ position: { x: 10, y: 200 } })
  await page.waitForFunction(
    () => document.querySelector('dialog.supplier-drawer')?.dataset.closing === 'true',
  )
  assert.equal(page.url(), edit)
  await page.waitForURL('**/biz-examples')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  mark(
    'detail enters leftward; workspace shade close respects supplier route guard and exits rightward before URL leaves',
  )
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: '打开个人中心', exact: true }).click()
  await center.getByLabel('昵称', { exact: true }).waitFor()
  assert.equal(await center.evaluate(el => getComputedStyle(el).animationName), 'none')
  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: path.join(out, 'personal-center-mobile.png'), fullPage: true })
  await page.getByRole('button', { name: '关闭个人中心', exact: true }).click()
  await center.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page
    .locator('.workspace-shell>aside')
    .evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  await page.screenshot({ path: path.join(out, 'compact-header-tabs.png'), fullPage: true })
  assert.deepEqual(errors, [])
  mark(
    'reduced-motion skips slide effects and mobile personal center remains contained with visible actions',
  )
  await fs.writeFile(
    path.join(out, 'result.json'),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        scope: 'real Chrome/synthetic APIs; profile writes are mocked',
        checks,
        pageErrors: errors,
        remoteAvatarRequests: external.length,
      },
      null,
      2,
    ),
  )
} catch (error) {
  console.error(error.stack)
  process.exitCode = 1
} finally {
  releaseSave?.()
  await browser?.close()
  await server.close()
}
