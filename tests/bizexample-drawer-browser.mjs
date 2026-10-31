// Real Chrome against synthetic API contracts. Not database/engine certification.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'
const root = path.resolve(import.meta.dirname, '..'),
  out = path.join(root, '.twinkle/bizexample-drawer-browser')
await fs.mkdir(out, { recursive: true })
const server = await createServer({
  root,
  cacheDir: '.twinkle/supplier-drawer-test-cache',
  server: { host: '127.0.0.1', port: 5178, strictPort: true },
})
const checks = [],
  errors = [],
  calls = []
let browser,
  failUpdate = false,
  holdUpdate = false,
  releaseUpdate,
  delayDetail = false,
  releaseDetail,
  permissions = ['*:*:*']
const rows = Array.from({ length: 65 }, (_, i) => ({
  id: String(9007199254740993n + BigInt(i)),
  bizExampleCode: 'SUP' + String(i + 1).padStart(9, '0'),
  bizExampleName: 'Fixture supplier ' + String(i + 1).padStart(2, '0'),
  shortName: 'Fixture ' + i,
  creditCode: '',
  address: 'Synthetic address',
  remark: 'Synthetic description',
  applicantId: '42',
  applicantName: 'Synthetic owner',
  revision: 0,
  approvalStatus: i % 3 === 0 ? 'in_review' : 'draft',
  createTime: '2026-10-25 10:00:00',
  contacts: [
    {
      id: String(i + 100),
      name: 'Synthetic contact',
      email: 'fixture@example.invalid',
      primaryContact: true,
    },
  ],
  qualifications: [],
})).reverse()
rows[0].bizExampleName = 'Fixture supplier ' + '完整供应商名称'.repeat(20)
const draft = rows.find((row, index) => index >= 8 && row.approvalStatus === 'draft'),
  pending = rows.find(row => row.approvalStatus === 'in_review')
function approval(row) {
  return {
    progress:
      row.approvalStatus === 'draft'
        ? []
        : [
            {
              taskDefKey: 'task_applicant_node',
              taskDefName: '填写业务单据',
              flowStatus: '1',
              approveName: 'Synthetic owner',
            },
            {
              taskDefKey: 'task_biz_example_review',
              taskDefName: '资料审核',
              flowStatus: row.approvalStatus === 'approved' ? '1' : '3',
              approveBy: 'fixture_owner',
            },
            {
              taskDefKey: 'task_biz_example_approve',
              taskDefName: '准入复核',
              flowStatus: row.approvalStatus === 'approved' ? '1' : '0',
            },
          ],
    tasks:
      row.approvalStatus === 'draft'
        ? []
        : [
            {
              taskId: 'task-' + row.id,
              nodeId: 'task_biz_example_review',
              nodeName: '资料审核',
              assignee: 'fixture_owner',
              status: row.approvalStatus === 'approved' ? 'approved' : 'pending',
              mode: 'single',
            },
          ],
    records:
      row.approvalStatus === 'draft'
        ? []
        : [
            {
              records: [
                {
                  taskDefName: '资料审核',
                  approvedName: 'Synthetic approver',
                  approvedTime: '2026-10-25 10:10:00',
                  state: 1,
                  remark: 'Synthetic reviewed',
                },
              ],
            },
          ],
    canApprove: row.approvalStatus === 'in_review',
    currentTaskId: row.approvalStatus === 'in_review' ? 'task-' + row.id : undefined,
  }
}
const mark = x => {
  checks.push(x)
  console.log('PASS ' + x)
}
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
  await context.addInitScript(() => {
    localStorage.setItem('twinkle.token', 'synthetic-drawer-session')
    window.__copyMode = 'success'
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async text => {
          if (window.__copyMode !== 'success') throw Error('Synthetic permission denial')
          window.__copiedText = text
        },
      },
    })
    document.execCommand = command => {
      if (command !== 'copy') return false
      window.__copiedText = document.activeElement.value
      window.__copyHost = document.activeElement.parentElement.tagName
      return window.__copyMode === 'fallback'
    }
  })
  await context.route(
    url => url.pathname.startsWith('/api/'),
    async route => {
      const url = new URL(route.request().url()),
        p = url.pathname,
        m = route.request().method()
      calls.push({ path: p, method: m, query: url.search })
      let json = { code: 200 }
      if (p === '/api/getInfo')
        json = {
          code: 200,
          user: { userId: '42', userName: 'fixture_owner', nickName: 'Synthetic owner' },
          permissions,
        }
      else if (p === '/api/getRouters') json = { code: 200, data: [{ path: '/biz-examples' }] }
      else if (p === '/api/captchaImage') json = { code: 200, captchaEnabled: false }
      else if (p === '/api/system/dept/list') json = { code: 200, data: [] }
      else if (p === '/api/biz/biz-examples/tabs') {
        const filtered = rows.filter(
          row =>
            !url.searchParams.get('keyword') ||
            row.bizExampleName.includes(url.searchParams.get('keyword')),
        )
        json = {
          code: 200,
          data: ['draft', 'in_review', 'returned', 'approved'].map(status => ({
            status,
            count: filtered.filter(row => row.approvalStatus === status).length,
          })),
        }
      } else if (p === '/api/biz/biz-examples/duplicate-name') json = { code: 200, data: false }
      else if (p === '/api/biz/biz-examples' && m === 'GET') {
        const filtered = rows.filter(
          row =>
            (!url.searchParams.get('keyword') ||
              row.bizExampleName.includes(url.searchParams.get('keyword'))) &&
            (!url.searchParams.get('status') ||
              row.approvalStatus === url.searchParams.get('status')),
        )
        const size = Number(url.searchParams.get('pageSize') || 30),
          page = Number(url.searchParams.get('pageNum') || 1)
        json = {
          code: 200,
          rows: filtered
            .slice((page - 1) * size, page * size)
            .map(row => ({ ...row, contacts: [] })),
          total: filtered.length,
        }
      } else if (p.startsWith('/api/biz/biz-examples/')) {
        const parts = p.split('/'),
          id = parts[4],
          row = rows.find(row => row.id === id)
        if (!row) json = { code: 403, msg: 'Synthetic denied' }
        else if (m === 'GET' && parts[5] === 'approval') json = { code: 200, data: approval(row) }
        else if (m === 'GET') {
          if (delayDetail && id === pending.id)
            await new Promise(resolve => {
              releaseDetail = resolve
            })
          json = { code: 200, data: structuredClone(row) }
        } else if (m === 'PUT') {
          if (holdUpdate)
            await new Promise(resolve => {
              releaseUpdate = resolve
            })
          if (failUpdate) {
            failUpdate = false
            json = { code: 409, msg: 'Synthetic stale revision, input must remain' }
          } else {
            const body = route.request().postDataJSON()
            Object.assign(row, body, { revision: row.revision + 1 })
            if (url.searchParams.get('submit') === 'true') row.approvalStatus = 'in_review'
            json = { code: 200 }
          }
        } else if (m === 'POST' && parts[5] === 'approval') {
          const body = route.request().postDataJSON()
          row.approvalStatus = body.state === 0 ? 'returned' : 'approved'
          json = { code: 200 }
        } else json = { code: 200 }
      } else if (p === '/api/logout') json = { code: 200 }
      else if (p.includes('/system/operationLog/')) json = { code: 200, rows: [] }
      else if (p.includes('/common/report/capabilities'))
        json = { code: 404, msg: 'Unavailable in this legacy-contract fixture' }
      else throw Error('Unexpected synthetic request ' + m + ' ' + p)
      try {
        await route.fulfill({ json })
      } catch (error) {
        if (!/closed|aborted|Target/i.test(error.message)) throw error
      }
    },
  )
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('http://127.0.0.1:5178/biz-examples')
  await page.locator('.supplier-main-table tbody tr').nth(29).waitFor()
  const dimensions = await page.evaluate(() => {
    const table = document.querySelector('[data-supplier-table-scroll]').getBoundingClientRect(),
      row = document.querySelector('.supplier-main-table tbody tr').getBoundingClientRect()
    return {
      tableWidth: table.width,
      tableHeight: table.height,
      rowHeight: row.height,
      viewport: innerWidth,
      mainWidth: document.getElementById('main').getBoundingClientRect().width,
    }
  })
  assert.ok(dimensions.tableWidth > 1650, JSON.stringify(dimensions))
  assert.ok(dimensions.tableHeight > 650, JSON.stringify(dimensions))
  assert.ok(dimensions.rowHeight <= 40)
  assert.equal(await page.locator('.supplier-main-table tbody tr').count(), 30)
  await page.screenshot({ path: path.join(out, 'dense-list-light.png'), fullPage: true })
  mark(
    '1920px workspace uses available width/height, 30-row real pagination contract and <=40px rows',
  )
  await page.getByRole('link', { name: '新建', exact: true }).click()
  await page.getByRole('dialog', { name: '新增业务单据', exact: true }).waitFor()
  await page.getByRole('heading', { name: '新建单据', exact: true }).waitFor()
  assert.ok(
    await page
      .getByRole('dialog')
      .locator('.supplier-panel')
      .evaluate(el => {
        const r = el.getBoundingClientRect()
        return (
          r.width > 100 &&
          r.height > 100 &&
          getComputedStyle(el).visibility === 'visible' &&
          getComputedStyle(el).opacity !== '0'
        )
      }),
  )
  assert.ok(await page.getByRole('dialog').getByLabel('名称', { exact: true }).isVisible())
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  mark('create drawer shows 新建单据 form (heading+名称) inside dialog shell, not empty surface')
  const copyRow = page.locator('.supplier-main-table tbody tr').first(),
    listUrl = page.url()
  assert.equal(await page.getByRole('button', { name: '复制供应商简称', exact: true }).count(), 0)
  assert.equal(
    await page.getByRole('button', { name: '复制统一社会信用代码', exact: true }).count(),
    0,
  )
  const fieldOpacity = () =>
    copyRow
      .locator('.copy-field')
      .evaluateAll(fields => fields.map(field => getComputedStyle(field).opacity))
  assert.deepEqual(await fieldOpacity(), ['1', '1'])
  await copyRow.getByRole('link', { name: rows[0].bizExampleName, exact: true }).hover()
  assert.deepEqual(await fieldOpacity(), ['1', '1'])
  await page.mouse.move(0, 0)
  assert.deepEqual(await fieldOpacity(), ['1', '1'])
  await copyRow.getByRole('button', { name: '复制单据编号', exact: true }).click()
  assert.equal(await page.evaluate(() => window.__copiedText), rows[0].bizExampleCode)
  assert.equal(page.url(), listUrl)
  await copyRow.getByRole('button', { name: '复制名称', exact: true }).focus()
  await page.keyboard.press('Enter')
  assert.equal(await page.evaluate(() => window.__copiedText), rows[0].bizExampleName)
  assert.equal(page.url(), listUrl)
  await page.evaluate(() => (window.__copyMode = 'failed'))
  await copyRow.getByRole('button', { name: '复制名称', exact: true }).click()
  await copyRow.getByRole('alert').filter({ hasText: '复制失败' }).waitFor()
  await page.evaluate(() => (window.__copyMode = 'success'))
  mark(
    'identifier/name copy controls support keyboard, copy full strings, do not navigate and truthfully report clipboard denial; OS clipboard untouched by test',
  )
  await page.locator('[data-supplier-table-scroll]').evaluate(el => {
    el.scrollTop = 120
  })
  const before = await page.locator('[data-supplier-table-scroll]').evaluate(el => el.scrollTop),
    lists = calls.filter(
      call => call.path === '/api/biz/biz-examples' && call.method === 'GET',
    ).length
  await page.getByRole('link', { name: draft.bizExampleName, exact: true }).click()
  await page.getByRole('dialog', { name: '业务单据详情', exact: true }).waitFor()
  await page.getByRole('heading', { name: draft.bizExampleName, exact: true }).waitFor()
  assert.equal(await page.locator('[data-bizexample-workspace]').count(), 1)
  assert.ok(
    await page
      .getByRole('dialog')
      .locator('.copy-field')
      .evaluateAll(fields => fields.every(field => getComputedStyle(field).opacity === '1')),
  )
  await page.evaluate(() => (window.__copyMode = 'fallback'))
  await page
    .getByRole('dialog')
    .locator('header')
    .getByRole('button', { name: '复制单据编号', exact: true })
    .click()
  assert.equal(await page.evaluate(() => window.__copiedText), draft.bizExampleCode)
  assert.equal(await page.evaluate(() => window.__copyHost), 'DIALOG')
  assert.equal(
    await page.evaluate(() => document.activeElement.getAttribute('aria-label')),
    '复制单据编号',
  )
  await page.evaluate(() => (window.__copyMode = 'success'))
  await page.getByRole('button', { name: '关闭工作窗口', exact: true }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(
    await page.locator('[data-supplier-table-scroll]').evaluate(el => el.scrollTop),
    before,
  )
  assert.equal(
    calls.filter(call => call.path === '/api/biz/biz-examples' && call.method === 'GET').length,
    lists,
  )
  assert.ok(await page.evaluate(() => document.activeElement.tagName === 'A'))
  mark(
    'detail is native right drawer, background list stays mounted, close restores focus/scroll without list reload',
  )
  await page.getByRole('link', { name: pending.bizExampleName, exact: true }).click()
  await page.getByRole('heading', { name: pending.bizExampleName, exact: true }).waitFor()
  await page
    .getByRole('dialog')
    .evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  const bounds = await page.getByRole('dialog').boundingBox(),
    panelBounds = await page.locator('.workspace-tab-panel').boundingBox()
  assert.equal(
    Math.round(bounds.x + bounds.width),
    Math.round(panelBounds.x + panelBounds.width),
    JSON.stringify({
      bounds,
      css: await page.getByRole('dialog').evaluate(el => {
        const s = getComputedStyle(el)
        return {
          left: s.left,
          right: s.right,
          width: s.width,
          margin: s.margin,
          position: s.position,
          transform: s.transform,
          animation: s.animationName,
        }
      }),
    }),
  )
  assert.equal(Math.round(bounds.height), Math.round(panelBounds.height))
  await page.getByRole('tab', { name: /审批记录/ }).click()
  await page.getByRole('columnheader', { name: '审批意见 / 备注', exact: true }).waitFor()
  await page.getByRole('tab', { name: /审批记录/ }).press('Home')
  await page.getByRole('tabpanel', { name: '资料', exact: true }).waitFor()
  await page.getByRole('button', { name: '审批', exact: true }).click()
  await page.getByRole('form', { name: '单据审批', exact: true }).waitFor()
  assert.equal(await page.getByRole('dialog').count(), 1)
  await page.getByLabel('驳回', { exact: true }).check()
  await page.getByLabel('驳回原因（必填）', { exact: true }).fill('Synthetic return')
  await page.getByRole('button', { name: '确定', exact: true }).click()
  await page.getByRole('button', { name: '重新提交', exact: true }).waitFor()
  await page.getByRole('button', { name: '关闭工作窗口', exact: true }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  await page
    .locator('.supplier-main-table tbody tr')
    .filter({ hasText: pending.bizExampleName })
    .getByText('已退回', { exact: true })
    .waitFor()
  mark(
    'fixed drawer chrome, compact horizontal progress/history table, inline approval (no center dialog), successful mutation refreshes list/status counts',
  )
  await page.goto(`http://127.0.0.1:5178/biz-examples/${draft.id}/edit?q=Fixture&page=2&size=20`)
  await page.getByLabel('简称', { exact: true }).waitFor()
  await page.getByLabel('简称', { exact: true }).fill('Unsaved edit')
  page.once('dialog', dialog => dialog.dismiss())
  await page.keyboard.press('Escape')
  assert.ok(page.url().includes('/edit'))
  assert.equal(await page.getByLabel('简称', { exact: true }).inputValue(), 'Unsaved edit')
  failUpdate = true
  await page.getByRole('button', { name: '保存草稿', exact: true }).click()
  await page.getByRole('alert').filter({ hasText: 'Synthetic stale revision' }).waitFor()
  assert.equal(await page.getByLabel('简称', { exact: true }).inputValue(), 'Unsaved edit')
  holdUpdate = true
  await page.getByRole('button', { name: '保存草稿', exact: true }).click()
  await page.getByRole('button', { name: '正在保存…', exact: true }).waitFor()
  assert.equal(
    await page.getByRole('button', { name: '关闭工作窗口', exact: true }).isDisabled(),
    true,
  )
  await page.keyboard.press('Escape')
  assert.ok(page.url().includes('/edit'))
  assert.equal(await page.getByRole('dialog').count(), 1)
  while (!releaseUpdate) await new Promise(resolve => setTimeout(resolve, 10))
  releaseUpdate()
  holdUpdate = false
  await page.waitForURL(new RegExp('/biz-examples/' + draft.id + '\\?'))
  await page.getByRole('heading', { name: draft.bizExampleName, exact: true }).waitFor()
  assert.equal(new URL(page.url()).searchParams.get('page'), '2')
  await page.getByRole('button', { name: '关闭工作窗口', exact: true }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(new URL(page.url()).searchParams.get('size'), '20')
  assert.equal(await page.getByLabel('每页条数', { exact: true }).inputValue(), '20')
  mark(
    'deep edit URLs remain drawers, dirty Escape is cancellable, 409 preserves input, busy save cannot close and successful save retains query/page size',
  )
  await page.goto('http://127.0.0.1:5178/biz-examples')
  await page.locator('.supplier-main-table tbody tr').nth(29).waitFor()
  delayDetail = true
  await page.getByRole('link', { name: pending.bizExampleName, exact: true }).click()
  await page.getByRole('button', { name: '关闭工作窗口', exact: true }).waitFor()
  await page.getByRole('button', { name: '关闭工作窗口', exact: true }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  delayDetail = false
  releaseDetail?.()
  await page.getByRole('link', { name: draft.bizExampleName, exact: true }).click()
  await page.getByRole('heading', { name: draft.bizExampleName, exact: true }).waitFor()
  assert.equal(
    await page.getByRole('heading', { name: pending.bizExampleName, exact: true }).count(),
    0,
  )
  mark('closing a delayed detail aborts stale response without corrupting the next drawer')
  await page.evaluate(() => window.TwinkleTheme.setPreference('dark'))
  await page
    .getByRole('dialog')
    .evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  await page.waitForFunction(() => !document.documentElement.classList.contains('theme-applying'))
  await page.screenshot({ path: path.join(out, 'drawer-detail-dark.png'), fullPage: true })
  await page.getByRole('button', { name: '关闭工作窗口', exact: true }).click()
  await page.getByRole('link', { name: '新建', exact: true }).click()
  await page.getByRole('button', { name: '添加联系人', exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const mobile = await page.getByRole('dialog').boundingBox()
  assert.equal(
    Math.round(mobile.width),
    Math.round((await page.locator('.workspace-tab-panel').boundingBox()).width),
  )
  await page.getByLabel('联系人姓名 1', { exact: true }).fill('Mobile fixture')
  await page.getByLabel('联系人邮箱 1', { exact: true }).fill('mobile@example.invalid')
  const footer = await page.getByRole('button', { name: '保存并提交', exact: true }).boundingBox()
  assert.ok(footer.y + footer.height <= 844)
  await page
    .getByRole('dialog')
    .evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  await page.screenshot({ path: path.join(out, 'drawer-editor-mobile.png'), fullPage: true })
  page.once('dialog', dialog => dialog.accept())
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  mark(
    'dark full-width mobile drawer, horizontal contact grid contained, save footer visible and dirty-close protection retained',
  )
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('http://127.0.0.1:5178/biz-examples/' + draft.id)
  await page.getByRole('heading', { name: draft.bizExampleName, exact: true }).waitFor()
  assert.equal(
    await page.getByRole('dialog').evaluate(el => getComputedStyle(el).animationName),
    'none',
  )
  let reachedGlobalTabs = false
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    assert.ok(
      await page.evaluate(() => !document.activeElement.closest('.workspace-tab-content[inert]')),
    )
    reachedGlobalTabs ||= await page.evaluate(
      () => !!document.activeElement.closest('.workspace-topbar'),
    )
  }
  assert.ok(reachedGlobalTabs)
  await page.getByRole('dialog').locator('[data-panel-focus]').focus()
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  mark(
    'workspace drawer protects content focus while allowing global tabs/navigation and honors reduced motion',
  )
  await page.goto('http://127.0.0.1:5178/biz-examples/unknown')
  await page
    .getByRole('dialog')
    .getByRole('alert')
    .filter({ hasText: 'Synthetic denied' })
    .waitFor()
  assert.equal(
    await page.getByRole('dialog').getByRole('link', { name: '编辑', exact: true }).count(),
    0,
  )
  await page.getByRole('button', { name: '关闭工作窗口', exact: true }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  permissions = ['bizExample:list', 'bizExample:query']
  await page.reload()
  await page.locator('.supplier-main-table tbody tr').nth(29).waitFor()
  assert.equal(await page.getByRole('link', { name: '新建', exact: true }).count(), 0)
  await page.goto('http://127.0.0.1:5178/biz-examples/new')
  await page.getByRole('dialog').getByRole('alert').filter({ hasText: '没有新建权限' }).waitFor()
  assert.equal(await page.getByRole('button', { name: '保存草稿', exact: true }).count(), 0)
  await page.keyboard.press('Escape')
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  mark(
    'denied detail and unauthorized deep-create remain actionable error drawers, without forbidden mutation controls',
  )
  permissions = ['*:*:*']
  await page.goto('http://127.0.0.1:5178/system/dept')
  await page.waitForFunction(() => !!document.querySelector('.workspace-shell'))
  const normal = await page.locator('#main').boundingBox()
  assert.ok(normal.width >= 1700)
  assert.deepEqual(errors, [])
  mark('supplier and other system pages share the same full-width workspace geometry')
  await fs.writeFile(
    path.join(out, 'result.json'),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        scope: 'real Chrome with synthetic API contracts, NOT engine acceptance',
        checks,
        dimensions,
        pageErrors: errors,
      },
      null,
      2,
    ),
  )
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  releaseDetail?.()
  releaseUpdate?.()
  await browser?.close()
  await server.close()
}
