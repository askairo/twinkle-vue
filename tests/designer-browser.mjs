// Real Chrome / real canvas; intercepted synthetic HTTP contracts are NOT engine acceptance.
import assert from 'node:assert/strict'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { chromium } from 'playwright'
const folder = new URL('../.twinkle/designer-browser/', import.meta.url)
await mkdir(folder, { recursive: true })
const xml = await readFile(new URL('../src/features/designer/blank.bpmn', import.meta.url), 'utf8')
const server = await createServer({
  server: { host: '127.0.0.1', port: 5175, strictPort: true },
  define: { 'import.meta.env.VITE_DRAFT_SCOPE': JSON.stringify('designer-browser-probe') },
})
let browser
const results = [],
  errors = []
let expired = false,
  userId = 1,
  manage = true
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({
    viewport: { width: 1500, height: 1100 },
    acceptDownloads: true,
  })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await context.route(
    url => url.pathname.startsWith('/api/'),
    async route => {
      const path = new URL(route.request().url()).pathname
      let result = { code: 200 }
      if (path.endsWith('/getInfo'))
        result = {
          code: 200,
          user: { userId, userName: 'probe_admin', nickName: 'Probe Admin' },
          permissions: manage ? ['activiti:definition:manage'] : [],
        }
      else if (path.endsWith('/system/user/profile'))
        result = { code: 200, data: { userId, userName: 'probe_admin', nickName: 'Probe Admin' } }
      else if (path.endsWith('/getRouters')) result = { code: 200, data: [] }
      else if (path.endsWith('/processDefinition/list'))
        result = {
          code: 200,
          rows: [
            {
              id: 'probe:1',
              key: 'blankProbe',
              name: '空白流程',
              version: 1,
              deploymentId: 'probe-deployment',
              resourceName: 'blank.bpmn20.xml',
              suspendState: 1,
            },
          ],
        }
      else if (path.endsWith('/getDefinitionXML')) {
        if (expired)
          return route.fulfill({ status: 200, json: { code: 401, msg: 'probe session expired' } })
        return route.fulfill({ status: 200, contentType: 'application/xml', body: xml })
      } else if (path.endsWith('/captchaImage')) result = { code: 200, captchaEnabled: false }
      else if (!path.endsWith('/logout')) throw new Error('Unexpected API call ' + path)
      await route.fulfill({ json: result })
    },
  )
  const login = async () => {
    await page.goto('http://127.0.0.1:5175/login')
    await page.evaluate(() => localStorage.setItem('twinkle.token', 'probe-session'))
    await page.goto('http://127.0.0.1:5175/definitions')
    await page.getByRole('button', { name: '编辑为新版本', exact: true }).waitFor()
  }
  await login()
  await page.getByRole('button', { name: '编辑为新版本', exact: true }).click()
  await page.locator('[data-element-id="task_review"] .djs-visual').first().waitFor()
  const badge = page.locator('.bjs-powered-by')
  assert.ok(await badge.isVisible())
  assert.ok((await badge.getAttribute('href'))?.includes('bpmn.io'))
  await page.locator('[data-element-id="task_review"] .djs-hit').first().click()
  await page.getByLabel('显示名称', { exact: true }).fill('视觉编辑验证')
  await page.getByLabel('显示名称', { exact: true }).press('Tab')
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  assert.equal(await page.getByLabel('显示名称', { exact: true }).inputValue(), '初审')
  await page.getByRole('button', { name: '重做', exact: true }).click()
  assert.equal(await page.getByLabel('显示名称', { exact: true }).inputValue(), '视觉编辑验证')
  results.push('real SVG editing and command-stack undo/redo; required attribution visible')
  const count = await page.locator('.djs-element.djs-shape[data-element-id]').count()
  const entry = await page.locator('.djs-palette [data-action="bpmn:UserTask"]').boundingBox()
  const area = await page.locator('.bpmn-canvas').boundingBox()
  await page.mouse.move(entry.x + entry.width / 2, entry.y + entry.height / 2)
  await page.mouse.down()
  await page.mouse.move(area.x + area.width / 2, area.y + area.height - 100, { steps: 15 })
  await page.mouse.up()
  assert.ok((await page.locator('.djs-element.djs-shape[data-element-id]').count()) > count)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  assert.equal(await page.locator('.djs-element.djs-shape[data-element-id]').count(), count)
  results.push('real palette drag creates user task and undo removes it')
  await page.locator('.bpmn-canvas').click({ position: { x: 300, y: 30 } })
  await page.locator('[data-element-id="task_review"] .djs-hit').first().click()
  const edgeCount = await page.locator('.djs-element.djs-connection').count()
  await page.locator('.djs-context-pad [data-action="append"]').click()
  assert.equal(await page.locator('.djs-element.djs-connection').count(), edgeCount + 1)
  assert.ok((await page.locator('.djs-element.djs-shape[data-element-id]').count()) > count)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  assert.equal(await page.locator('.djs-element.djs-connection').count(), edgeCount)
  results.push('context append creates both task and sequence flow; undo is atomic')
  await page.getByRole('button', { name: '保存本机草稿', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '本机草稿已保存' }).waitFor()
  assert.ok(
    await page.evaluate(
      () =>
        Object.keys(localStorage).filter(
          k => k.startsWith('twinkle.bpmn.draft.v1:') && !k.endsWith(':revoked'),
        ).length === 1,
    ),
  )
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '导出 XML', exact: true }).click(),
  ])
  const out = await readFile(await download.path(), 'utf8')
  assert.ok(out.includes('视觉编辑验证'))
  assert.ok(out.includes('skipExpression'))
  assert.ok(out.includes('waypoint'))
  results.push('manual scoped save and authentic XML/DI/Activiti download')
  await page.screenshot({
    path: new URL('desktop.png', folder).pathname.replace(/^\/(.:)/, '$1'),
    fullPage: true,
  })
  await page.reload()
  await page.getByRole('button', { name: '恢复本机草稿', exact: true }).waitFor()
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '恢复本机草稿', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '本地草稿已恢复' }).waitFor()
  assert.ok(
    await page
      .locator('.bpmn-canvas')
      .textContent()
      .then(t => t.includes('视觉编辑验证')),
  )
  results.push('explicit restore survives reload without overwriting silently')
  await page.getByRole('button', { name: '打开个人中心', exact: true }).click()
  page.once('dialog', dialog => dialog.dismiss())
  await page.getByRole('button', { name: '退出登录', exact: true }).click()
  assert.ok(page.url().endsWith('/definitions'))
  assert.ok(await page.evaluate(() => !!localStorage.getItem('twinkle.token')))
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '退出登录', exact: true }).click()
  await page.waitForURL('**/login')
  assert.equal(
    await page.evaluate(
      () =>
        Object.keys(localStorage).filter(
          k => k.startsWith('twinkle.bpmn.draft.v1:') && !k.endsWith(':revoked'),
        ).length,
    ),
    0,
  )
  results.push('logout cancel retains session; confirmed logout clears current draft')
  await login()
  await page.getByRole('button', { name: '编辑为新版本', exact: true }).click()
  await page.locator('[data-element-id="task_review"] .djs-visual').first().waitFor()
  await page.getByRole('button', { name: '保存本机草稿', exact: true }).click()
  await page.getByRole('button', { name: '关闭设计器', exact: true }).click()
  expired = true
  await page.getByRole('button', { name: '编辑为新版本', exact: true }).click()
  await page.waitForURL('**/login')
  assert.equal(
    await page.evaluate(
      () =>
        Object.keys(localStorage).filter(
          k => k.startsWith('twinkle.bpmn.draft.v1:') && !k.endsWith(':revoked'),
        ).length,
    ),
    0,
  )
  expired = false
  results.push(
    'JSON 401 during XML request clears token/draft and redirects without leave deadlock',
  )
  await login()
  await page.getByRole('button', { name: '编辑为新版本', exact: true }).click()
  await page.locator('[data-element-id="task_review"] .djs-visual').first().waitFor()
  const unsupported = xml.replace(
    '<userTask id="task_approval" name="审批" activiti:assignee="${approver}" activiti:formKey="3" />',
    '<userTask id="task_approval" name="审批" activiti:assignee="${approver}" activiti:formKey="3"><extensionElements><activiti:taskListener event="create" class="org.example.Probe" /></extensionElements></userTask>',
  )
  await page.getByLabel('导入 BPMN XML', { exact: true }).setInputFiles({
    name: 'unsupported.bpmn',
    mimeType: 'application/xml',
    buffer: Buffer.from(unsupported),
  })
  await page.getByRole('status').filter({ hasText: '已阻止保存和部署' }).waitFor()
  assert.ok(await page.getByRole('button', { name: '保存本机草稿', exact: true }).isDisabled())
  assert.ok(await page.getByRole('button', { name: '部署新版本', exact: true }).isDisabled())
  assert.equal(await page.locator('.djs-palette').count(), 0)
  const [original] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '下载原始 XML', exact: true }).click(),
  ])
  assert.equal(await readFile(await original.path(), 'utf8'), unsupported)
  results.push('unsupported extension is fail-closed viewer-only; exact original XML retained')
  await page.getByRole('button', { name: '关闭设计器', exact: true }).click()
  await page.getByRole('button', { name: '查看', exact: true }).click()
  await page.locator('[data-element-id="task_review"] .djs-visual').first().waitFor()
  assert.equal(await page.getByRole('button', { name: '部署新版本', exact: true }).count(), 0)
  assert.ok(await page.getByLabel('流程 Key', { exact: true }).isDisabled())
  assert.equal(await page.locator('.djs-palette').count(), 0)
  results.push('deployed version readonly viewer has no modeling/deploy actions')
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  results.push('390px shell has no document-wide horizontal overflow')
  // Verify a separate account does not recover account 1's local draft.
  await page.setViewportSize({ width: 1500, height: 1100 })
  await page.getByRole('button', { name: '关闭设计器', exact: true }).click()
  await page.getByRole('button', { name: '编辑为新版本', exact: true }).click()
  await page.locator('[data-element-id="task_review"] .djs-hit').first().waitFor()
  await page.getByRole('button', { name: '保存本机草稿', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '本机草稿已保存' }).waitFor()
  await page.getByRole('button', { name: '关闭设计器', exact: true }).click()
  userId = 2
  await page.reload()
  await page.getByRole('button', { name: '恢复本机草稿', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '当前账号/环境没有本地草稿' }).waitFor()
  results.push('account 2 cannot recover account 1 local XML')
  // Real StorageEvent from another tab (draft :revoked key); session token lives in localStorage separately.
  await page.getByRole('button', { name: '关闭设计器', exact: true }).click()
  userId = 1
  await page.reload()
  await page.getByRole('button', { name: '编辑为新版本', exact: true }).click()
  await page.locator('[data-element-id="task_review"] .djs-hit').first().waitFor()
  const peer = await context.newPage()
  await peer.goto('http://127.0.0.1:5175/login')
  await peer.evaluate(() => {
    const key = Object.keys(localStorage).find(
      key => key.startsWith('twinkle.bpmn.draft.v1:') && !key.endsWith(':revoked'),
    )
    localStorage.setItem(key + ':revoked', 'peer-logout')
  })
  await page.waitForURL('**/login')
  await peer.close()
  results.push('cross-tab revocation forces current editor session closed without stale resave')
  manage = false
  await page.evaluate(() => localStorage.setItem('twinkle.token', 'probe-session'))
  await page.goto('http://127.0.0.1:5175/definitions')
  await page.getByText('当前账号没有流程定义管理权限。', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '绘制流程', exact: true }).count(), 0)
  results.push('non-manager route exposes no canvas or definition actions')
  assert.deepEqual(errors, [])
  await writeFile(
    new URL('result.json', folder),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        scope:
          'real Chrome/canvas against intercepted synthetic contracts; NOT real backend/engine acceptance',
        results,
        pageErrors: errors,
      },
      null,
      2,
    ),
  )
  console.log(
    'PASS ' +
      results.length +
      ' browser/canvas contracts; no page errors. Real engine acceptance remains separate.',
  )
} finally {
  await browser?.close()
  await server.close()
}
