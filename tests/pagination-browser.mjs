// Synthetic API contracts in real Chrome; no live account or management writes.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'
const root = path.resolve(import.meta.dirname, '..'),
  out = path.join(root, '.twinkle/pagination-browser')
await fs.mkdir(out, { recursive: true })
const server = await createServer({
  root,
  cacheDir: '.twinkle/pagination-test-cache',
  server: { host: '127.0.0.1', port: 5178, strictPort: true },
})
let browser,
  holdPost = false,
  releasePost,
  holdChoice = false,
  releaseChoice,
  failNext = false
const checks = [],
  calls = [],
  errors = [],
  styles = []
const data = Array.from({ length: 153 }, (_, i) => {
  const name = (i < 31 ? 'Keep' : 'Other') + ' Record ' + (i + 1)
  return {
    id: String(9007199254740993n + BigInt(i)),
    userId: i + 100,
    userName: 'Account ' + name,
    nickName: name,
    roleId: i + 100,
    roleName: 'Role ' + name,
    roleKey: 'fixture_' + i,
    postId: i + 100,
    postName: 'Post ' + name,
    dictId: i + 100,
    dictName: 'Dict ' + name,
    dictType: 'fixture_' + i,
    dictCode: i + 100,
    dictLabel: 'Label ' + name,
    dictValue: 'value_' + i,
    configId: i + 100,
    configName: 'Config ' + name,
    configKey: 'fixture_' + i,
    configValue: 'value',
    status: '0',
    bizExampleCode: 'SUP' + String(i + 1).padStart(9, '0'),
    bizExampleName: 'Supplier ' + name,
    approvalStatus: 'draft',
    applicantId: '42',
    applicantName: 'Synthetic owner',
    revision: 0,
    contacts: [],
    title: 'Application ' + name,
    reviewer: 'fixture_owner',
    approver: 'fixture_owner',
    reviewMode: 'single',
    approvalMode: 'single',
    skipReview: false,
    name: 'Definition ' + name,
    key: 'fixture_' + i,
    version: 1,
    suspendState: 1,
  }
})
const mark = text => {
  checks.push(text)
  console.log('PASS ' + text)
}
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } })
  await context.addInitScript(() =>
    localStorage.setItem('twinkle.token', 'synthetic-pagination-session'),
  )
  await context.route(
    url => url.pathname.startsWith('/api/'),
    async route => {
      const url = new URL(route.request().url()),
        p = url.pathname.replace(/^\/api/, ''),
        query = Object.fromEntries(url.searchParams)
      calls.push({ path: p, query })
      assert.equal(route.request().method(), 'GET')
      let json = { code: 200 }
      if (p === '/getInfo')
        json = {
          code: 200,
          user: { userId: '42', userName: 'fixture_owner', nickName: 'Pagination fixture' },
          permissions: ['*:*:*'],
        }
      else if (p === '/common/report/capabilities')
        json = { code: 404, msg: 'Unavailable in this legacy-contract fixture' }
      else if (p === '/getRouters') json = { code: 200, data: [{ path: '/biz-examples' }] }
      else if (p === '/system/dept/list')
        json = {
          code: 200,
          data: [
            { deptId: 100, parentId: 0, deptName: 'Root', orderNum: 0, status: '0' },
            { deptId: 101, parentId: 100, deptName: 'Child', orderNum: 0, status: '0' },
          ],
        }
      else if (p === '/system/menu/list')
        json = {
          code: 200,
          data: [
            { menuId: 1, parentId: 0, menuName: 'Root', orderNum: 0 },
            { menuId: 2, parentId: 1, menuName: 'Child', orderNum: 0 },
          ],
        }
      else if (p === '/system/menu/treeselect')
        json = { code: 200, data: [{ id: 1, label: 'Root' }] }
      else if (p.endsWith('/optionselect')) {
        if (holdChoice && p === '/system/role/optionselect')
          await new Promise(resolve => {
            releaseChoice = resolve
          })
        json = { code: 200, data: data.slice(0, 2) }
      } else if (p === '/biz/biz-examples/tabs')
        json = {
          code: 200,
          data: [
            {
              status: 'draft',
              count: data.filter(
                row => !query.keyword || row.bizExampleName.includes(query.keyword),
              ).length,
            },
          ],
        }
      else if (p.endsWith('/list') || p === '/biz/biz-examples') {
        if (holdPost && p === '/system/post/list' && query.pageNum === '2')
          await new Promise(resolve => {
            releasePost = resolve
          })
        if (failNext) {
          failNext = false
          json = { code: 500, msg: 'Synthetic list failure' }
        } else {
          const search = Object.entries(query).find(
              ([key]) => !['pageNum', 'pageSize', 'status'].includes(key),
            ),
            filtered = data.filter(
              row =>
                !search ||
                Object.values(row).some(
                  value => typeof value === 'string' && value.includes(search[1]),
                ),
            )
          const page = Number(query.pageNum || 1),
            size = Number(query.pageSize || 10)
          json = {
            code: 200,
            rows: filtered.slice((page - 1) * size, page * size),
            total: filtered.length,
          }
        }
      } else throw Error('Unexpected pagination request ' + p)
      try {
        await route.fulfill({ json })
      } catch (error) {
        if (!/aborted|closed|Target/i.test(error.message)) throw error
      }
    },
  )
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  const pager = () => page.locator('.pagination-bar'),
    size = () => pager().getByRole('combobox', { name: '每页条数', exact: true })
  async function ready() {
    await page.waitForFunction(() => {
      const s = document.querySelector('.pagination-size')
      return s && !s.disabled
    })
  }
  async function latest(endpoint) {
    return calls.filter(call => call.path === endpoint).at(-1)
  }
  for (const resource of ['user', 'role', 'post', 'dict', 'data', 'config']) {
    const endpoint =
      { dict: '/system/dict/type/list', data: '/system/dict/data/list' }[resource] ||
      `/system/${resource}/list`
    await page.goto('http://127.0.0.1:5178/system/' + resource)
    await ready()
    assert.equal(await size().inputValue(), '10')
    assert.equal((await latest(endpoint)).query.pageSize, '10')
    await pager().getByRole('button', { name: '下一页', exact: true }).click()
    await ready()
    assert.equal((await latest(endpoint)).query.pageNum, '2')
    await size().selectOption('50')
    await ready()
    assert.equal((await latest(endpoint)).query.pageNum, '1')
    assert.equal((await latest(endpoint)).query.pageSize, '50')
  }
  mark('all six paginated system resources send selected page size and restart at page one')
  await page.goto('http://127.0.0.1:5178/system/user')
  await ready()
  await page.getByLabel('搜索记录', { exact: true }).fill('Keep')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await ready()
  await pager().getByRole('button', { name: '下一页', exact: true }).click()
  await ready()
  assert.equal((await latest('/system/user/list')).query.userName, 'Keep')
  await page.getByLabel('搜索记录', { exact: true }).fill('Not applied')
  await size().selectOption('20')
  await ready()
  assert.equal((await latest('/system/user/list')).query.userName, 'Keep')
  assert.equal((await latest('/system/user/list')).query.pageNum, '1')
  styles.push(
    await pager().evaluate(el => {
      const b = el.querySelector('button'),
        s = getComputedStyle(b)
      return { height: s.height, radius: s.borderRadius, color: s.color, border: s.borderColor }
    }),
  )
  mark(
    'paging and size changes retain submitted search instead of silently applying unfinished input',
  )
  for (const [url, endpoint] of [
    ['/biz-examples', '/biz/biz-examples'],
    ['/definitions', '/processDefinition/list'],
  ]) {
    await page.goto('http://127.0.0.1:5178' + url)
    await ready()
    assert.equal((await latest(endpoint)).query.pageSize, '10')
    await size().selectOption('100')
    await ready()
    await pager().getByRole('button', { name: '下一页', exact: true }).click()
    await ready()
    assert.equal((await latest(endpoint)).query.pageNum, '2')
    assert.equal((await latest(endpoint)).query.pageSize, '100')
    assert.equal(
      await pager().getByRole('button', { name: '下一页', exact: true }).isDisabled(),
      true,
    )
    assert.ok(
      await page
        .getByText(/Record 153|Supplier Other Record 153/)
        .first()
        .isVisible(),
    )
    styles.push(
      await pager().evaluate(el => {
        const s = getComputedStyle(el.querySelector('button'))
        return { height: s.height, radius: s.borderRadius, color: s.color, border: s.borderColor }
      }),
    )
  }
  mark(
    'biz-examples and process definitions use actual server paging, including records beyond old first-100 cap',
  )
  await page.goto('http://127.0.0.1:5178/biz-examples?q=Keep&status=draft&page=2&size=20')
  await ready()
  assert.equal(await size().inputValue(), '20')
  await size().selectOption('10')
  await ready()
  assert.equal((await latest('/biz/biz-examples')).query.pageNum, '1')
  assert.equal((await latest('/biz/biz-examples')).query.pageSize, '10')
  assert.equal((await latest('/biz/biz-examples')).query.keyword, 'Keep')
  assert.equal((await latest('/biz/biz-examples')).query.status, 'draft')
  assert.equal(new URL(page.url()).searchParams.get('size'), '10')
  assert.equal(new URL(page.url()).searchParams.get('page'), null)
  styles.push(
    await pager().evaluate(el => {
      const s = getComputedStyle(el.querySelector('button'))
      return { height: s.height, radius: s.borderRadius, color: s.color, border: s.borderColor }
    }),
  )
  assert.ok(styles.every(style => JSON.stringify(style) === JSON.stringify(styles[0])))
  await page.screenshot({ path: path.join(out, 'supplier-shared-footer.png'), fullPage: true })
  mark(
    'supplier preserves URL query/tab state and shares identical button geometry/color with system and definition lists',
  )
  for (const resource of ['dept', 'menu']) {
    await page.goto('http://127.0.0.1:5178/system/' + resource)
    await page.getByText(/当前显示 2 条/).waitFor()
    assert.equal(await size().count(), 0)
    const endpoint = `/system/${resource}/list`
    assert.deepEqual((await latest(endpoint)).query, {})
  }
  mark(
    'department/menu trees retain whole hierarchy, expansion summary and no fake paginated children',
  )
  await page.goto('http://127.0.0.1:5178/system/post')
  await ready()
  holdPost = true
  await pager().getByRole('button', { name: '下一页', exact: true }).click()
  assert.ok(await size().isDisabled())
  assert.ok(await pager().getByRole('button', { name: '上一页', exact: true }).isDisabled())
  await page.getByRole('link', { name: '角色权限', exact: true }).click()
  await ready()
  holdPost = false
  releasePost?.()
  await page.getByText('Role Keep Record 1', { exact: true }).waitFor()
  assert.equal((await latest('/system/role/list')).query.pageNum, '1')
  mark(
    'busy controls cannot duplicate requests and a delayed resource response cannot overwrite another resource',
  )
  failNext = true
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await page.getByRole('alert').filter({ hasText: 'Synthetic list failure' }).waitFor()
  assert.ok(await pager().getByRole('button', { name: '下一页', exact: true }).isDisabled())
  await size().selectOption('20')
  await ready()
  assert.equal((await latest('/system/role/list')).query.pageNum, '1')
  await page.getByLabel('搜索记录', { exact: true }).fill('No matches')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await ready()
  assert.ok(await pager().getByRole('button', { name: '上一页', exact: true }).isDisabled())
  assert.ok(await pager().getByRole('button', { name: '下一页', exact: true }).isDisabled())
  await pager().getByText('共 0 条', { exact: true }).waitFor()
  mark(
    'query error disables stale navigation; changing size can recover; empty lists have correct boundaries',
  )
  for (const resource of ['user', 'role', 'post', 'dict', 'data', 'config', 'dept', 'menu']) {
    await page.goto('http://127.0.0.1:5178/system/' + resource)
    await page.getByRole('button', { name: '新建', exact: true }).click()
    const drawer = page.getByRole('dialog')
    await drawer.waitFor()
    await page.waitForFunction(() => {
      const submit = document.querySelector('dialog[open] button[type=submit]')
      return submit && !submit.disabled
    })
    await drawer.evaluate(el =>
      Promise.all(el.getAnimations().map(animation => animation.finished)),
    )
    const box = await drawer.boundingBox()
    const panel = await page.locator('.workspace-tab-panel').boundingBox()
    assert.equal(Math.round(box.x + box.width), Math.round(panel.x + panel.width))
    assert.equal(Math.round(box.height), Math.round(panel.height))
    assert.equal(await drawer.locator('.drawer-body').count(), 1)
    assert.equal(await drawer.locator('.drawer-footer').count(), 1)
    await page.keyboard.press('Escape')
    await drawer.waitFor({ state: 'hidden' })
  }
  mark(
    'every system create/edit form shares the native right-slide drawer, fixed footer and scroll body',
  )
  await page.goto('http://127.0.0.1:5178/system/user')
  await ready()
  holdChoice = true
  await page.getByRole('button', { name: '新建', exact: true }).click()
  await page.getByRole('dialog').waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('dialog').count(), 1)
  assert.ok(await page.getByRole('button', { name: '关闭表单', exact: true }).isDisabled())
  while (!releaseChoice) await new Promise(resolve => setTimeout(resolve, 10))
  holdChoice = false
  releaseChoice()
  await page.waitForFunction(
    () => !document.querySelector('dialog[open] button[type=submit]').disabled,
  )
  await page
    .getByRole('dialog')
    .evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  await page.setViewportSize({ width: 390, height: 600 })
  const mobileDrawer = await page.getByRole('dialog').boundingBox()
  assert.equal(
    Math.round(mobileDrawer.width),
    Math.round((await page.locator('.workspace-tab-panel').boundingBox()).width),
  )
  assert.ok(
    await page
      .getByRole('dialog')
      .locator('.drawer-body')
      .evaluate(el => el.scrollHeight > el.clientHeight),
  )
  const saveBox = await page
    .getByRole('dialog')
    .getByRole('button', { name: '保存', exact: true })
    .boundingBox()
  assert.ok(saveBox.y + saveBox.height <= 600)
  await page.screenshot({ path: path.join(out, 'system-editor-mobile-drawer.png'), fullPage: true })
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 1600, height: 1000 })
  mark(
    'shared drawer blocks busy Escape, becomes full-width on mobile, scrolls fields independently and keeps Save visible',
  )
  const skins = []
  for (const [url, title] of [
    ['/system/user', '人员管理'],
    ['/biz-examples', '业务功能示例'],
    ['/definitions', '流程定义'],
    ['/files', '文件存储'],
    ['/workflow', '审批查询'],
    ['/', '你好，Pagination fixture ✦'],
  ]) {
    await page.goto('http://127.0.0.1:5178' + url)
    await page.getByRole('heading', { name: title, exact: true }).waitFor()
    if (['/system/user', '/biz-examples', '/definitions'].includes(url)) await ready()
    assert.ok((await page.locator('#main').boundingBox()).width >= 1390)
    assert.equal(
      await page.getByRole('button', { name: '打开导航', exact: true }).isVisible(),
      false,
    )
    skins.push(
      await page
        .locator('#main .button')
        .first()
        .evaluate(el => {
          const s = getComputedStyle(el)
          return { height: s.height, radius: s.borderRadius, font: s.fontSize, padding: s.padding }
        }),
    )
    if (url === '/system/user') {
      assert.ok((await page.locator('.table-viewport').boundingBox()).height > 650)
      await page.screenshot({ path: path.join(out, 'system-full-width.png'), fullPage: true })
    }
  }
  assert.ok(
    skins.every(skin => JSON.stringify(skin) === JSON.stringify(skins[0])),
    JSON.stringify(skins),
  )
  mark(
    'all business routes use full-width compact shell and identical primary-button skin, including dashboard/files/query',
  )
  await page.getByRole('tab', { selected: true }).first().click({ button: 'right' })
  await page.getByRole('button', { name: '关闭全部', exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('[role=tab]').length === 1)
  await page.getByRole('link', { name: '业务功能示例', exact: true }).click()
  await ready()
  await page.evaluate(() => {
    document.documentElement.style.setProperty('--control-height', '40px')
    document.documentElement.style.setProperty('--control-radius', '10px')
  })
  assert.equal(
    await page
      .locator('#main .button')
      .first()
      .evaluate(el => getComputedStyle(el).height),
    '40px',
  )
  await page.getByRole('link', { name: '配置管理', exact: true }).click()
  await ready()
  assert.equal(
    await page.getByLabel('搜索记录', { exact: true }).evaluate(el => getComputedStyle(el).height),
    '40px',
  )
  await page.getByRole('button', { name: '新建', exact: true }).click()
  await page.getByRole('dialog').waitFor()
  assert.equal(
    await page
      .getByRole('dialog')
      .locator('.field')
      .first()
      .evaluate(el => getComputedStyle(el).borderRadius),
    '10px',
  )
  assert.equal(
    await page
      .getByRole('dialog')
      .getByRole('button', { name: '保存', exact: true })
      .evaluate(el => getComputedStyle(el).height),
    '40px',
  )
  await page.getByRole('button', { name: '关闭表单', exact: true }).click()
  await page.evaluate(() => {
    document.documentElement.style.removeProperty('--control-height')
    document.documentElement.style.removeProperty('--control-radius')
  })
  mark(
    'changing shared control tokens once updates supplier, another route and native modal controls without page-specific patches',
  )
  await page.evaluate(() => window.TwinkleTheme.setPreference('dark'))
  await page.waitForFunction(() => !document.documentElement.classList.contains('theme-applying'))
  await page.setViewportSize({ width: 390, height: 844 })
  await pager().scrollIntoViewIfNeeded()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  for (const element of [size(), pager().getByRole('button', { name: '下一页', exact: true })]) {
    const box = await element.boundingBox()
    assert.ok(box.x >= 0 && box.x + box.width <= 390)
  }
  await page.screenshot({ path: path.join(out, 'shared-footer-dark-mobile.png'), fullPage: true })
  assert.deepEqual(errors, [])
  mark('shared footer remains readable and contained on dark 390px viewport')
  await fs.writeFile(
    path.join(out, 'result.json'),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        scope: 'real Chrome with synthetic APIs; no backend writes',
        checks,
        styles,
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
  releasePost?.()
  releaseChoice?.()
  await browser?.close()
  await server.close()
}
