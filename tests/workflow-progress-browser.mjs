// Chrome verifies shared progress presentation with synthetic API states; engine evidence is separate.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'
import { chromium } from 'playwright'
const root = path.resolve(import.meta.dirname, '..'),
  out = root + '/.twinkle/workflow-progress-browser'
await fs.mkdir(out, { recursive: true })
const server = await createServer({
  root,
  cacheDir: '.twinkle/workflow-progress-cache',
  server: { host: '127.0.0.1', port: 5178, strictPort: true },
  define: { 'import.meta.env.VITE_DRAFT_SCOPE': JSON.stringify('workflow-progress-synthetic') },
})
let browser,
  mode = 'draft',
  _slowStarted = false,
  releaseSlow
const checks = [],
  errors = [],
  requests = []
const id = '9007199254740993',
  keys = ['task_applicant_node', 'task_biz_example_review', 'task_biz_example_approve'],
  names = ['填写业务单据', '资料审核', '准入复核'],
  planNames = ['填写业务资料', '资料审核', '审批复核']
function steps() {
  const states = {
    review: ['1', '3', '0'],
    returned: ['3', '0', '0'],
    resubmitted: ['1', '3', '0'],
    approved: ['1', '1', '1'],
  }[mode] || ['0', '0', '0']
  const rows = keys.map((key, index) => ({
    taskDefKey: key,
    taskDefName: names[index],
    flowStatus: states[index],
    sn: index + 1,
    approveName: index === 2 ? 'Future participant' : 'Fixture ' + index,
    approvedTime:
      index === 0
        ? '2026-10-25 10:00:00'
        : mode === 'resubmitted' && index === 2
          ? '2026-10-24 09:00:00'
          : undefined,
  }))
  if (mode === 'mixed') {
    rows[1].flowStatus = '9'
    rows.splice(
      2,
      0,
      { taskDefKey: 'unknown', taskDefName: 'Unknown node', flowStatus: 'other', sn: 2.5 },
      { taskDefKey: keys[1], taskDefName: 'Repeated review', flowStatus: '3', sn: 2.8 },
    )
    rows.at(-1).taskDefName = 'Future node ' + 'long-name-'.repeat(28)
  }
  return rows.reverse()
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
    localStorage.setItem('twinkle.token', 'synthetic-progress-token'),
  )
  await context.route(
    url => url.pathname.startsWith('/api/'),
    async route => {
      const url = new URL(route.request().url()),
        p = url.pathname.replace(/^\/api/, '')
      requests.push(p)
      let json = { code: 200 }
      const supplier = {
        id,
        bizExampleName: 'Synthetic supplier',
        bizExampleCode: 'SUP000000001',
        applicantId: '42',
        applicantName: 'Fixture',
        approvalStatus:
          mode === 'draft'
            ? 'draft'
            : mode === 'returned'
              ? 'returned'
              : mode === 'approved'
                ? 'approved'
                : 'in_review',
        revision: 0,
        contacts: [],
        qualifications: [],
      }
      if (p === '/getInfo')
        json = {
          code: 200,
          user: { userId: 42, userName: 'fixture', nickName: 'Fixture' },
          permissions: ['*:*:*'],
        }
      else if (p === '/common/report/capabilities')
        json = { code: 404, msg: 'Unavailable in this legacy-contract fixture' }
      else if (p === '/getRouters') json = { code: 200, data: [{ path: '/biz-examples' }] }
      else if (p === '/biz/biz-examples') json = { code: 200, rows: [supplier], total: 1 }
      else if (p === '/biz/biz-examples/tabs')
        json = { code: 200, data: [{ status: supplier.approvalStatus, count: 1 }] }
      else if (p === '/biz/biz-examples/' + id) json = { code: 200, data: supplier }
      else if (p === '/biz/biz-examples/' + id + '/approval')
        json = {
          code: 200,
          data: {
            progress: mode === 'draft' ? [] : steps(),
            tasks: [],
            records:
              mode === 'returned'
                ? [{ records: [{ taskDefName: '资料审核', state: 0, remark: 'Synthetic return' }] }]
                : [],
            canApprove: false,
          },
        }
      else if (p === '/activiti/workflow/approval/progress') {
        if (url.searchParams.get('bizId') === '1') {
          _slowStarted = true
          await new Promise(resolve => {
            releaseSlow = resolve
          })
          json = {
            code: 200,
            rows: [{ taskDefKey: 'slow', taskDefName: 'STALE MUST NOT RENDER', flowStatus: '1' }],
          }
        } else json = { code: 200, rows: steps() }
      } else if (
        p === '/activiti/workflow/approval/record' ||
        p === '/activiti/workflow/approval/tasks'
      )
        json = { code: 200, rows: [] }
      else if (p === '/activiti/workflow/approval/rollback-targets')
        json = { code: 403, msg: 'No synthetic task authority' }
      else if (p.startsWith('/system/operationLog/')) json = { code: 200, rows: [] }
      else throw Error('Unexpected progress request ' + p)
      try {
        await route.fulfill({ json })
      } catch (error) {
        if (p !== '/activiti/workflow/approval/progress' || url.searchParams.get('bizId') !== '1')
          throw error
      }
    },
  )
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  const progress = page.locator('.supplier-flow-strip .workflow-progress'),
    items = progress.locator('.workflow-progress-item')
  async function open(state) {
    mode = state
    await page.goto('http://127.0.0.1:5178/biz-examples/' + id)
    await items.first().waitFor()
    await page
      .getByRole('dialog', { name: '业务单据详情', exact: true })
      .evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  }
  await open('draft')
  assert.deepEqual(await items.locator('.workflow-progress-name').allTextContents(), planNames)
  assert.equal(await items.count(), 3)
  assert.equal(await progress.locator('.workflow-progress-arrow').count(), 2)
  assert.equal(await progress.locator('.workflow-plan-note').count(), 1)
  assert.equal(
    await progress.locator('.workflow-progress-person,.workflow-progress-time').count(),
    0,
  )
  assert.equal(await progress.locator('[data-state="done"],[aria-current="step"]').count(), 0)
  mark(
    'unsubmitted supplier shows the full three-node plan and two arrows without invented completion, tasks, assignees or times',
  )
  await open('review')
  assert.deepEqual(await items.locator('.workflow-progress-name').allTextContents(), names)
  assert.deepEqual(await items.evaluateAll(nodes => nodes.map(node => node.dataset.state)), [
    'done',
    'current',
    'pending',
  ])
  assert.equal(await items.nth(1).getAttribute('aria-current'), 'step')
  assert.equal(await items.last().locator('.workflow-progress-arrow').count(), 0)
  async function colors() {
    return progress.evaluate(el => {
      const root = getComputedStyle(document.documentElement),
        probe = document.createElement('span')
      el.append(probe)
      const color = variable => {
        probe.style.color = root.getPropertyValue(variable)
        return getComputedStyle(probe).color
      }
      const expected = {
        done: color('--ink'),
        pending: color('--ink-muted'),
        current: color('--accent-ink'),
      }
      probe.remove()
      return {
        expected,
        actual: [...el.querySelectorAll('.workflow-progress-item')].map(item => ({
          state: item.dataset.state,
          color: getComputedStyle(item.querySelector('.workflow-progress-name')).color,
          opacity: getComputedStyle(item).opacity,
        })),
      }
    })
  }
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') {
      const count = requests.length
      await page.getByRole('button', { name: '切换到暗色模式', exact: true }).click()
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
      assert.equal(requests.length, count)
    }
    const result = await colors()
    for (const item of result.actual) {
      assert.equal(item.color, result.expected[item.state])
      assert.equal(item.opacity, '1')
    }
    assert.notEqual(result.expected.done, result.expected.pending)
  }
  await page.screenshot({ path: out + '/review-dark.png', fullPage: true })
  mark(
    'server order is restored by explicit sequence; completed normal ink, muted future and accented current remain distinct in light/dark with no whole-node fading',
  )
  await open('returned')
  assert.deepEqual(await items.evaluateAll(nodes => nodes.map(node => node.dataset.state)), [
    'current',
    'pending',
    'pending',
  ])
  assert.equal(await items.first().getAttribute('aria-current'), 'step')
  assert.equal(await page.getByRole('tab', { name: /审批记录/ }).count(), 1)
  assert.equal(await page.getByRole('button', { name: '审批记录 1', exact: true }).count(), 0)
  assert.equal(await progress.getByText('已通过', { exact: true }).count(), 0)
  await open('resubmitted')
  assert.deepEqual(await items.evaluateAll(nodes => nodes.map(node => node.dataset.state)), [
    'done',
    'current',
    'pending',
  ])
  assert.equal(await items.last().locator('time').count(), 0)
  mark(
    'returned/resubmitted states move the current marker back and forward without treating previous-round rejection or old-round future time as current-round completion',
  )
  await open('approved')
  assert.equal(await items.count(), 3)
  assert.equal(await progress.locator('[data-state="done"]').count(), 3)
  assert.equal(await progress.locator('[aria-current="step"]').count(), 0)
  assert.equal(await progress.locator('.workflow-progress-arrow').count(), 2)
  await page.screenshot({ path: out + '/approved-full-progress.png', fullPage: true })
  mark('completed flow keeps all nodes and intervening arrows rather than hiding the sequence')
  await open('mixed')
  await page.setViewportSize({ width: 390, height: 844 })
  await page
    .locator('.workspace-shell>aside')
    .evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)))
  assert.equal(await items.count(), 5)
  assert.deepEqual(await items.evaluateAll(nodes => nodes.map(node => node.dataset.state)), [
    'pending',
    'skipped',
    'unknown',
    'current',
    'pending',
  ])
  assert.equal(await progress.locator('.workflow-progress-arrow').count(), 4)
  assert.ok(await progress.getByText('状态未知', { exact: true }).isVisible())
  assert.ok(await progress.getByText('已跳过', { exact: true }).isVisible())
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.ok(await progress.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  await page.screenshot({ path: out + '/full-progress-mobile.png', fullPage: true })
  mark(
    'skipped/unknown/repeated/future nodes and long names all survive on mobile without document or strip overflow',
  )
  await page.setViewportSize({ width: 1440, height: 1000 })
  mark('application product surface removed; progress contracts covered via biz-examples above')
  await page.goto('http://127.0.0.1:5178/workflow')
  await page.getByLabel('业务模型', { exact: true }).fill('synthetic')
  await page.getByLabel('业务 ID', { exact: true }).fill('2')
  await page.getByRole('button', { name: '查询记录', exact: true }).click()
  await page.locator('.workflow-progress-item').first().waitFor()
  assert.equal(await page.locator('.workflow-progress-item').count(), 5)
  assert.equal(await page.locator('.workflow-progress-arrow').count(), 4)
  assert.deepEqual(errors, [])
  mark(
    'authorized workflow query shares the exact progress component; no page errors or new approval operations',
  )
  await fs.writeFile(
    out + '/result.json',
    JSON.stringify(
      {
        at: new Date().toISOString(),
        scope: 'real Chrome/synthetic API state contracts, not engine evidence',
        checks,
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
  releaseSlow?.()
  await browser?.close()
  await server.close()
}
