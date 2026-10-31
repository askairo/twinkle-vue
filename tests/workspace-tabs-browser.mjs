// Real Chrome with synthetic APIs. No live credentials, backend writes or OS clipboard access.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'
const root = path.resolve(import.meta.dirname, '..'),
  out = path.join(root, '.twinkle/workspace-tabs-browser')
await fs.mkdir(out, { recursive: true })
const xml = await fs.readFile(path.join(root, 'src/features/designer/blank.bpmn'), 'utf8')
const server = await createServer({
  root,
  cacheDir: '.twinkle/workspace-tabs-cache',
  server: { host: '127.0.0.1', port: 5178, strictPort: true },
  define: { 'import.meta.env.VITE_DRAFT_SCOPE': JSON.stringify('workspace-tabs-synthetic') },
})
const calls = [],
  checks = [],
  errors = []
let browser,
  holdSave = false,
  releaseSave,
  holdCreate = false,
  releaseCreate,
  expired = false,
  userId = '42'
const rows = Array.from({ length: 220 }, (_, i) => ({
  id: String(9007199254740993n + BigInt(i)),
  bizExampleCode: 'SUP' + String(i + 1).padStart(9, '0'),
  bizExampleName: 'Supplier Keep ' + (i + 1),
  shortName: '',
  creditCode: '',
  applicantId: '42',
  applicantName: 'Synthetic owner',
  approvalStatus: 'draft',
  revision: 0,
  contacts: [],
  qualifications: [],
  userId: i + 100,
  userName: 'Account Keep ' + (i + 1),
  nickName: 'Synthetic ' + i,
  status: '0',
  roleId: i + 100,
  roleName: 'Role Keep ' + i,
  postId: i + 100,
  postName: 'Post Keep ' + i,
  dictId: i + 100,
  dictName: 'Dict Keep ' + i,
  dictCode: i + 100,
  dictLabel: 'Label Keep ' + i,
  configId: i + 100,
  configName: 'Config Keep ' + i,
  title: 'Application ' + i,
  reviewer: 'fixture',
  approver: 'fixture',
  reviewMode: 'single',
  approvalMode: 'single',
}))
const mark = text => {
  checks.push(text)
  console.log('PASS ' + text)
}
async function until(test) {
  for (let i = 0; i < 300; i++) {
    if (test()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw Error('Synthetic async condition timed out')
}
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  await context.addInitScript(() =>
    localStorage.setItem('twinkle.token', 'synthetic-workspace-session'),
  )
  const api = async route => {
    const request = route.request(),
      url = new URL(request.url()),
      p = url.pathname.replace(/^\/api/, ''),
      method = request.method(),
      query = Object.fromEntries(url.searchParams)
    calls.push({ p, method, query })
    let json = { code: 200 }
    if (expired && p !== '/captchaImage') json = { code: 401, msg: 'Synthetic expired session' }
    else if (p === '/getInfo')
      json = {
        code: 200,
        user: { userId, userName: 'fixture', nickName: 'Workspace fixture' },
        permissions: ['*:*:*'],
      }
    else if (p === '/system/user/profile')
      json = { code: 200, data: { userId, userName: 'fixture', nickName: 'Workspace fixture' } }
    else if (p === '/common/report/capabilities')
      json = { code: 404, msg: 'Unavailable in this legacy-contract fixture' }
    else if (p === '/getRouters') json = { code: 200, data: [{ path: '/biz-examples' }] }
    else if (p === '/captchaImage') json = { code: 200, captchaEnabled: false }
    else if (p === '/logout') json = { code: 200 }
    else if (p === '/processDefinition/list')
      json = {
        code: 200,
        total: 1,
        rows: [
          {
            id: 'fixture:1',
            key: 'blankProbe',
            name: 'Synthetic flow',
            version: 1,
            deploymentId: 'fixture',
            resourceName: 'fixture.bpmn',
            suspendState: 1,
          },
        ],
      }
    else if (p.endsWith('/getDefinitionXML'))
      return route.fulfill({ contentType: 'application/xml', body: xml })
    else if (p === '/biz/biz-examples' && method === 'POST') {
      if (holdCreate)
        await new Promise(resolve => {
          releaseCreate = resolve
        })
      const row = {
        ...rows[0],
        ...request.postDataJSON(),
        id:
          request.postDataJSON().bizExampleName === 'Discarded busy'
            ? '9007199254751000'
            : '9007199254750999',
        applicantId: userId,
        revision: 0,
        approvalStatus: 'draft',
        qualifications: [],
      }
      rows.unshift(row)
      json = { code: 200, data: row.id }
    } else if (p === '/biz/biz-examples/duplicate-name') json = { code: 200, data: false }
    else if (p === '/biz/biz-examples/tabs')
      json = { code: 200, data: [{ status: 'draft', count: rows.length }] }
    else if (p === '/system/dept/list')
      json = {
        code: 200,
        data: [{ deptId: 100, parentId: 0, deptName: 'Root', orderNum: 0, status: '0' }],
      }
    else if (p.endsWith('/optionselect')) json = { code: 200, data: rows.slice(0, 2) }
    else if (p === '/system/menu/treeselect') json = { code: 200, data: [{ id: 1, label: 'Root' }] }
    else if (p === '/system/menu/list')
      json = { code: 200, data: [{ menuId: 1, parentId: 0, menuName: 'Root', orderNum: 0 }] }
    else if (p.startsWith('/biz/biz-examples/')) {
      const id = p.split('/')[3],
        row = rows.find(item => item.id === id)
      assert.ok(row)
      if (method === 'PUT') {
        if (holdSave)
          await new Promise(resolve => {
            releaseSave = resolve
          })
        Object.assign(row, request.postDataJSON())
        row.revision++
        json = { code: 200 }
      } else if (p.endsWith('/approval'))
        json = { code: 200, data: { progress: [], tasks: [], records: [], canApprove: false } }
      else json = { code: 200, data: structuredClone(row) }
    } else if (p.endsWith('/list') || p === '/biz/biz-examples') {
      const page = Number(query.pageNum || 1),
        size = Number(query.pageSize || 10)
      json = { code: 200, rows: rows.slice((page - 1) * size, page * size), total: rows.length }
    } else throw Error('Unexpected workspace request ' + method + ' ' + p)
    try {
      await route.fulfill({ json })
    } catch (error) {
      if (!/aborted|closed|Target/i.test(error.message)) throw error
    }
  }
  await context.route(url => url.pathname.startsWith('/api/'), api)
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(12000)
  const tab = name => page.getByRole('tab', { name: new RegExp('^' + name) }),
    menu = name =>
      page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name, exact: true }),
    count = p => calls.filter(call => call.p === p && call.method === 'GET').length
  const manage = async () => {
    const button = page.getByRole('button', { name: /已打开页面/ })
    if (await button.isVisible()) await button.click()
    else await page.getByRole('tab', { selected: true }).first().click({ button: 'right' })
  }
  const ready = () =>
    page.waitForFunction(() => {
      const size = document.querySelector('.pagination-size')
      return size && !size.disabled
    })
  await page.goto('http://127.0.0.1:5178/biz-examples?q=Keep&page=2&size=20')
  await ready()
  assert.equal(await page.getByRole('tab').count(), 2)
  const heading = await page
    .getByRole('heading', { name: '业务功能示例', exact: true })
    .boundingBox()
  assert.ok(heading.height <= 1)
  assert.equal(await page.locator('.page-header').count(), 0)
  await menu('人员管理').click()
  await ready()
  await page.getByLabel('搜索记录', { exact: true }).fill('Keep')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await ready()
  await page.getByLabel('每页条数', { exact: true }).selectOption('50')
  await ready()
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await ready()
  await page.locator('.table-viewport').evaluate(el => (el.scrollTop = 160))
  const scroll = await page.locator('.table-viewport').evaluate(el => el.scrollTop),
    requests = count('/system/user/list')
  await tab('业务功能示例').click()
  await ready()
  assert.equal(new URL(page.url()).searchParams.get('page'), '2')
  assert.equal(new URL(page.url()).searchParams.get('q'), 'Keep')
  await tab('人员管理').click()
  assert.equal(await page.getByLabel('搜索记录', { exact: true }).inputValue(), 'Keep')
  assert.equal(await page.getByLabel('每页条数', { exact: true }).inputValue(), '50')
  assert.equal(await page.locator('.table-viewport').evaluate(el => el.scrollTop), scroll)
  assert.equal(count('/system/user/list'), requests)
  await menu('人员管理').click()
  assert.equal(await page.getByRole('tab').count(), 3)
  mark(
    'tab bar replaces duplicate titles; menus deduplicate; isolated system/supplier routes preserve filter/page/scroll without reload',
  )
  await page.getByRole('button', { name: '新建', exact: true }).click()
  await page.getByLabel('登录账号', { exact: true }).fill('UnsavedUser')
  await tab('业务功能示例').click()
  assert.equal(await page.getByRole('dialog').count(), 0)
  await tab('人员管理').click()
  assert.equal(await page.getByLabel('登录账号', { exact: true }).inputValue(), 'UnsavedUser')
  assert.ok(await tab('人员管理').locator('.workspace-dirty').count())
  page.once('dialog', dialog => dialog.dismiss())
  await page.getByRole('button', { name: '关闭人员管理标签', exact: true }).click()
  assert.equal(await page.getByLabel('登录账号', { exact: true }).inputValue(), 'UnsavedUser')
  await tab('业务功能示例').click()
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '关闭人员管理标签', exact: true }).click()
  assert.equal(await tab('人员管理').count(), 0)
  mark(
    'workspace drawer does not block global tabs; inactive form retains input; dirty active/inactive close is explicit and cancellable',
  )
  await page
    .locator('.supplier-main-table')
    .getByRole('link', { name: /Supplier Keep/ })
    .first()
    .click()
  await page.getByRole('dialog').getByRole('link', { name: '编辑', exact: true }).click()
  await page.getByLabel('简称', { exact: true }).fill('Background retained')
  const editPath = page.url()
  await menu('配置管理').click()
  await ready()
  await tab('业务功能示例').click()
  assert.equal(page.url(), editPath)
  assert.equal(await page.getByLabel('简称', { exact: true }).inputValue(), 'Background retained')
  holdSave = true
  await page.getByRole('button', { name: '保存草稿', exact: true }).click()
  await until(() => !!releaseSave)
  assert.ok(
    await page.getByRole('button', { name: '关闭业务功能示例标签', exact: true }).isDisabled(),
  )
  await menu('文件存储').click()
  await page.waitForURL('**/files')
  assert.ok(page.url().endsWith('/files'))
  const beforeDetail = calls.filter(
    call => /^\/biz\/biz-examples\/\d+$/.test(call.p) && call.method === 'GET',
  ).length
  holdSave = false
  releaseSave()
  await until(
    () =>
      calls.filter(call => /^\/biz\/biz-examples\/\d+$/.test(call.p) && call.method === 'GET')
        .length > beforeDetail,
  )
  assert.ok(page.url().endsWith('/files'))
  await tab('业务功能示例').click()
  await page.getByRole('dialog').getByText('Background retained', { exact: true }).waitFor()
  assert.ok(!page.url().includes('/edit'))
  await page
    .getByRole('dialog')
    .evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  await page.screenshot({ path: path.join(out, 'tabs-supplier-drawer.png'), fullPage: true })
  mark(
    'supplier editor survives tab switch; busy close is blocked and background save updates only its own tab without stealing foreground',
  )
  for (const name of ['人员管理', '角色权限', '岗位管理', '字典管理']) {
    await menu(name).click()
    await ready()
  }
  assert.equal(await page.getByRole('tab').count(), 8)
  await tab('业务功能示例').click()
  const oldMenuCalls = count('/system/menu/list')
  await menu('菜单管理').click()
  await page.waitForURL('**/system/menu')
  await tab('菜单管理').waitFor()
  assert.equal(await page.getByRole('tab').count(), 8)
  assert.equal(await tab('业务功能示例').count(), 0)
  assert.equal(count('/system/menu/list'), oldMenuCalls + 1)
  await page.getByRole('button', { name: '关闭菜单管理标签', exact: true }).click()
  await page.waitForURL('**/system/dict')
  assert.equal(await page.getByRole('button', { name: '关闭工作台标签', exact: true }).count(), 0)
  await menu('业务功能示例').click()
  await ready()
  mark(
    'ninth page opens by FIFO evicting the earliest ordinary tab even after recent activation; home remains pinned and manual close follows MRU',
  )
  await menu('配置管理').click()
  await ready()
  await page.getByRole('button', { name: '新建', exact: true }).click()
  await page.getByLabel('配置名称', { exact: true }).fill('SensitiveDraft')
  await tab('业务功能示例').click()
  await tab('配置管理').click()
  assert.equal(await page.getByLabel('配置名称', { exact: true }).inputValue(), 'SensitiveDraft')
  await manage()
  page.once('dialog', dialog => dialog.dismiss())
  await page.getByRole('button', { name: '刷新当前', exact: true }).click()
  assert.equal(await page.getByLabel('配置名称', { exact: true }).inputValue(), 'SensitiveDraft')
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '刷新当前', exact: true }).click()
  await ready()
  assert.equal(await page.getByRole('dialog').count(), 0)
  const saved = await page.evaluate(() =>
    Object.entries(sessionStorage)
      .filter(([key]) => key.startsWith('twinkle.workspace.menus.v1:'))
      .map(([, value]) => value),
  )
  assert.equal(saved.length, 1)
  assert.ok(!saved[0].includes('SensitiveDraft'))
  assert.ok(!saved[0].includes('Keep'))
  assert.ok(!saved[0].includes('900719'))
  const opened = await page.getByRole('tab').count()
  await page.reload()
  await ready()
  assert.equal(await page.getByRole('tab').count(), opened)
  await tab('业务功能示例').click()
  await page.waitForURL('**/biz-examples')
  await ready()
  assert.equal(new URL(page.url()).pathname, '/biz-examples')
  assert.equal(new URL(page.url()).search, '')
  mark(
    'dirty refresh can cancel/confirm; reload restores only static menu metadata, never query, document ID or form data',
  )
  await menu('配置管理').click()
  await page.waitForURL('**/system/config')
  await ready()
  await page.getByRole('button', { name: '新建', exact: true }).click()
  await page.getByLabel('配置名称', { exact: true }).fill('Unsaved batch')
  await tab('业务功能示例').click()
  await manage()
  const beforeBatch = await page.getByRole('tab').count()
  page.once('dialog', dialog => dialog.dismiss())
  await page.getByRole('button', { name: '关闭其他', exact: true }).click()
  assert.equal(await page.getByRole('tab').count(), beforeBatch)
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '关闭其他', exact: true }).click()
  assert.equal(await page.getByRole('tab').count(), 2)
  await tab('业务功能示例').press('Home')
  await page.waitForURL('http://127.0.0.1:5178/')
  await tab('工作台').press('End')
  await page.waitForURL('**/biz-examples')
  await page.goBack()
  await page.waitForURL('http://127.0.0.1:5178/')
  await page.goForward()
  await page.waitForURL('**/biz-examples')
  await manage()
  await page.getByRole('button', { name: '关闭全部', exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('[role=tab]').length === 1)
  assert.equal(await page.getByRole('tab').count(), 1)
  assert.ok(page.url().endsWith('/'))
  mark(
    'batch close checks inactive dirty forms before any removal; home stays pinned; keyboard and browser history activate matching cached tabs',
  )
  await menu('配置管理').click()
  await page.waitForURL('**/system/config')
  await ready()
  expired = true
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await page.waitForURL('**/login')
  assert.equal(await page.evaluate(() => !!localStorage.getItem('twinkle.token')), false)
  assert.equal(
    await page.evaluate(
      () =>
        Object.keys(sessionStorage).filter(key => key.startsWith('twinkle.workspace.menus.v1:'))
          .length,
    ),
    0,
  )
  assert.equal(await page.getByRole('dialog').count(), 0)
  mark('401 clears every cached view/drawer and account-scoped menu metadata without stale save')
  expired = false
  userId = '43'
  await page.evaluate(() => localStorage.setItem('twinkle.token', 'synthetic-next-account'))
  await page.goto('http://127.0.0.1:5178/definitions')
  await ready()
  assert.equal(await page.getByRole('tab').count(), 2)
  await page.getByRole('button', { name: '编辑为新版本', exact: true }).click()
  await page.locator('[data-element-id="task_review"] .djs-hit').first().click()
  await page.getByLabel('显示名称', { exact: true }).fill('Cached Modeler')
  await page.getByLabel('显示名称', { exact: true }).press('Tab')
  await page.locator('.bpmn-canvas').evaluate(el => (el.dataset.instanceMarker = 'same-instance'))
  await menu('文件存储').click()
  await tab('流程定义').click()
  assert.equal(await page.getByLabel('显示名称', { exact: true }).inputValue(), 'Cached Modeler')
  assert.equal(
    await page.locator('.bpmn-canvas').getAttribute('data-instance-marker'),
    'same-instance',
  )
  assert.equal(await page.locator('.bpmn-canvas').count(), 1)
  mark(
    'new account cannot recover prior cache; dirty BPMN tab retains the same canvas/model instance across switches',
  )
  await page.evaluate(() => window.TwinkleTheme.setPreference('dark'))
  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: path.join(out, 'tabs-dark-mobile.png'), fullPage: true })
  await page.setViewportSize({ width: 1600, height: 1000 })
  await page
    .locator('.workspace-shell>aside')
    .evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  assert.equal(Math.round((await page.locator('.workspace-shell>aside').boundingBox()).x), 0)
  await page.screenshot({ path: path.join(out, 'tabs-designer-dark.png'), fullPage: true })
  await page.getByRole('button', { name: '打开个人中心', exact: true }).click()
  const logoutPrompts = []
  let acceptLogout = false
  const logoutHandler = dialog => {
    logoutPrompts.push(dialog.message())
    return acceptLogout ? dialog.accept() : dialog.dismiss()
  }
  page.on('dialog', logoutHandler)
  await page.getByRole('button', { name: '退出登录', exact: true }).click()
  assert.ok(page.url().endsWith('/definitions'))
  acceptLogout = true
  await page.getByRole('button', { name: '退出登录', exact: true }).click()
  await page.waitForURL('**/login')
  page.off('dialog', logoutHandler)
  assert.equal(logoutPrompts.length, 2)
  assert.equal(
    await page.evaluate(() =>
      Object.keys(sessionStorage).some(key => key.startsWith('twinkle.workspace.menus.v1:')),
    ),
    false,
  )
  assert.deepEqual(errors, [])
  mark(
    'dark/mobile tab overflow stays contained; logout confirmation covers cached designer and destroys all state on approval',
  )
  const creationContext = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  await creationContext.addInitScript(() =>
    localStorage.setItem('twinkle.token', 'synthetic-new-create'),
  )
  await creationContext.route(url => url.pathname.startsWith('/api/'), api)
  const creationPage = await creationContext.newPage()
  creationPage.on('pageerror', error => errors.push(error.message))
  await creationPage.goto('http://127.0.0.1:5178/biz-examples/new')
  await creationPage.getByLabel('名称', { exact: true }).fill('Background create only')
  holdCreate = true
  await creationPage.getByRole('button', { name: '保存草稿', exact: true }).click()
  await until(() => !!releaseCreate)
  await creationPage
    .getByRole('navigation', { name: '主导航' })
    .getByRole('link', { name: '文件存储', exact: true })
    .click()
  await creationPage.waitForURL('**/files')
  holdCreate = false
  releaseCreate()
  await until(() =>
    calls.some(call => call.p === '/biz/biz-examples/9007199254750999' && call.method === 'GET'),
  )
  assert.ok(creationPage.url().endsWith('/files'))
  await creationPage.getByRole('tab', { name: /业务功能示例/ }).click()
  await creationPage.getByRole('heading', { name: 'Background create only', exact: true }).waitFor()
  assert.ok(creationPage.url().endsWith('/biz-examples/9007199254750999'))
  await creationContext.close()
  assert.deepEqual(errors, [])
  mark(
    'first-ever background create loads an unseen detail route lazily without stealing foreground or losing its result',
  )
  const fifoContext = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  await fifoContext.addInitScript(() => localStorage.setItem('twinkle.token', 'synthetic-fifo'))
  await fifoContext.route(url => url.pathname.startsWith('/api/'), api)
  const fifoPage = await fifoContext.newPage()
  fifoPage.on('pageerror', error => errors.push(error.message))
  const fifoPrompts = []
  fifoPage.on('dialog', dialog => {
    fifoPrompts.push(dialog.message())
    return dialog.dismiss()
  })
  const fifoMenu = name =>
    fifoPage.getByRole('navigation', { name: '主导航' }).getByRole('link', { name, exact: true })
  await fifoPage.goto('http://127.0.0.1:5178/system/user')
  await fifoPage.getByRole('button', { name: '新建', exact: true }).click()
  await fifoPage.getByLabel('登录账号', { exact: true }).fill('Force discard')
  await fifoMenu('业务功能示例').click()
  await fifoPage.getByRole('link', { name: '新建', exact: true }).click()
  await fifoPage.getByLabel('名称', { exact: true }).fill('Discarded busy')
  holdCreate = true
  releaseCreate = undefined
  await fifoPage.getByRole('button', { name: '保存草稿', exact: true }).click()
  await until(() => !!releaseCreate)
  for (const name of ['角色权限', '岗位管理', '字典管理', '配置管理', '文件存储']) {
    await fifoMenu(name).click()
    await fifoPage.waitForURL(
      url =>
        url.pathname ===
        {
          角色权限: '/system/role',
          岗位管理: '/system/post',
          字典管理: '/system/dict',
          配置管理: '/system/config',
          文件存储: '/files',
        }[name],
    )
  }
  assert.equal(await fifoPage.getByRole('tab').count(), 8)
  await fifoMenu('流程定义').click()
  await fifoPage.waitForURL('**/definitions')
  assert.equal(await fifoPage.getByRole('tab', { name: /人员管理/ }).count(), 0)
  await fifoMenu('菜单管理').click()
  await fifoPage.waitForURL('**/system/menu')
  assert.equal(await fifoPage.getByRole('tab', { name: /业务功能示例/ }).count(), 0)
  assert.equal(await fifoPage.getByRole('tab').count(), 8)
  holdCreate = false
  releaseCreate()
  await until(() => rows.some(row => row.bizExampleName === 'Discarded busy'))
  assert.ok(fifoPage.url().endsWith('/system/menu'))
  assert.ok(
    !calls.some(call => call.p === '/biz/biz-examples/9007199254751000' && call.method === 'GET'),
  )
  await fifoMenu('人员管理').click()
  await fifoPage.waitForURL('**/system/user')
  await fifoPage.getByRole('button', { name: '新建', exact: true }).click()
  assert.equal(await fifoPage.getByLabel('登录账号', { exact: true }).inputValue(), '')
  assert.deepEqual(fifoPrompts, [])
  assert.deepEqual(errors, [])
  await fifoContext.close()
  mark(
    'FIFO forcibly disposes dirty and busy oldest tabs without a prompt; delayed save cannot resurrect or redirect; reopening is a fresh instance',
  )
  await fs.writeFile(
    path.join(out, 'result.json'),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        scope: 'real Chrome with synthetic API contracts; not engine certification',
        checks,
        pageErrors: errors,
        osClipboardAccess: false,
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
  releaseCreate?.()
  await browser?.close()
  await server.close()
}
