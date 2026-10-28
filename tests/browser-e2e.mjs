import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const frontend = path.resolve(import.meta.dirname, '..')
const backend = process.env.TWINKLE_BACKEND_DIR || path.resolve(frontend, '../twinkle')
let config
try { config = JSON.parse((await readFile(path.join(backend, '.twinkle/env.json'), 'utf8')).replace(/^\uFEFF/, '')) }
catch { throw new Error('Backend local configuration is invalid or unavailable; credential-bearing parser details are suppressed.') }
let runtime
try { runtime = JSON.parse(await readFile(path.join(backend, '.twinkle/backend-runtime.json'), 'utf8')) }
catch { throw new Error('Backend runtime metadata is invalid or unavailable; content is not printed.') }
const readOnly = process.argv.includes('--read-only')
if (!readOnly && !/(?:_verify_|_accept_)/.test(runtime.database)) {
  throw new Error('Write browser tests require an isolated _verify_ or _accept_ schema. Use --read-only to validate the primary workspace without changing business data.')
}
const evidence = path.join(frontend, '.twinkle/evidence')
let target
try { target = new URL(process.env.TWINKLE_UI_URL || 'http://127.0.0.1:5173') }
catch { throw new Error('Invalid browser-check origin; its value is not printed.') }
if (target.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
    || target.username || target.password || target.pathname !== '/' || target.search || target.hash) {
  throw new Error('Browser checks require a credential-free loopback HTTP origin; no credentials were sent.')
}
const origin = target.origin
await mkdir(evidence, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const pageErrors = []
const checks = []
page.on('pageerror', error => pageErrors.push(error.message))
page.on('dialog', dialog => dialog.accept())
const mark = name => { checks.push(name); console.log(`PASS ${name}`) }
/** Wait for the declared v2 workbench or intentional legacy fallback, not only an old greeting. */
async function waitForHome() {
  await page.locator('[data-personal-workbench]').or(page.getByRole('heading', { name: /你好/ })).first().waitFor()
  await page.waitForFunction(() => !document.querySelector('[data-personal-workbench] [aria-busy="true"]'))
  assert.equal(await page.getByRole('alert').count(), 0, 'Home capability or todo request failed')
}
try {
  try {
    await page.goto(`${origin}/login`)
    if (new URL(page.url()).origin !== origin) throw new Error('Browser login navigation left the selected origin; no credentials were sent.')
    await page.getByLabel('用户名', { exact: true }).fill(config.TWINKLE_ADMIN_USERNAME)
    await page.getByLabel('密码', { exact: true }).fill(config.TWINKLE_ADMIN_PASSWORD)
    const login = page.getByRole('button', { name: '登录工作空间', exact: true })
    await login.waitFor(); await page.waitForFunction(() => !document.querySelector('button[type=submit]')?.disabled)
    await login.click(); await page.waitForURL(`${origin}/`)
    await waitForHome()
  } catch { throw new Error('Browser authentication failed. Inspect local logs; credential-bearing Playwright call logs are suppressed.') }
  mark('real browser login and session restoration')

  for (const [resource, title] of [['user', '人员管理'], ['dept', '公司与组织架构'], ['role', '角色权限'], ['menu', '菜单管理'], ['dict', '数据字典'], ['data', '字典值管理'], ['post', '岗位管理'], ['config', '系统配置']]) {
    await page.goto(`${origin}/system/${resource}`)
    await page.getByRole('heading', { name: title, exact: true }).waitFor()
    await page.waitForFunction(() => !document.querySelector('[aria-busy=true]'))
    assert.equal(await page.getByRole('alert').count(), 0, `Resource page failed: ${resource}`)
  }
  mark('all foundation pages render real API data')

  if (!readOnly) {
  const stamp = Date.now().toString(36)
  const name = `浏览器验证${stamp}`
  await page.getByRole('button', { name: '新建', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('配置名称', { exact: true }).fill(name)
  await dialog.getByLabel('键名', { exact: true }).fill(`twinkle.browser.${stamp}`)
  await dialog.getByLabel('配置值', { exact: true }).fill('first')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  let row = page.getByRole('row').filter({ hasText: name })
  await row.waitFor()
  await row.getByRole('button', { name: `编辑 ${name}`, exact: true }).click()
  await dialog.getByLabel('配置值', { exact: true }).fill('updated-by-browser')
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.getByRole('row').filter({ hasText: name }).getByText('updated-by-browser', { exact: true }).waitFor()
  await page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: `删除 ${name}`, exact: true }).click()
  await page.getByRole('row').filter({ hasText: name }).waitFor({ state: 'detached' })
  mark('configuration create/edit/delete through actual UI controls')

  await page.goto(`${origin}/files`)
  const content = `Twinkle browser upload ${stamp}`
  await page.locator('input[type=file]').setInputFiles({ name: 'browser-verification.txt', mimeType: 'text/plain', buffer: Buffer.from(content) })
  await page.getByRole('button', { name: '上传文件', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '文件已保存' }).waitFor()
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载 browser-verification.txt', exact: true }).click()
  const download = await downloaded
  assert.equal(await download.failure(), null)
  assert.equal(await readFile(await download.path(), 'utf8'), content)
  mark('browser file upload and byte-identical download via MinIO')

  await page.goto(`${origin}/definitions`)
  await page.getByRole('heading', { name: '流程定义', exact: true }).waitFor()
  await page.getByText('高级入口：直接导入并部署可信 BPMN 文件', { exact: true }).click()
  await page.locator('input[type=file]').setInputFiles(path.join(backend, 'twinkle-activiti/src/main/resources/processes/twinkle-application.bpmn20.xml'))
  await page.getByRole('button', { name: '部署新版本', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '流程新版本已部署' }).waitFor()
  await page.locator('tbody').getByText(/^v[2-9][0-9]*$/).first().waitFor()
  mark('administrator BPMN import creates a real engine definition version')

  await page.goto(`${origin}/applications`)
  await page.getByRole('button', { name: '新建申请', exact: true }).click()
  const application = page.getByRole('dialog')
  const title = `浏览器审批验证${stamp}`
  await application.getByLabel('申请标题', { exact: true }).fill(title)
  await application.getByLabel('申请说明', { exact: true }).fill('真实界面发起并通过表达式跳过初审。')
  await application.getByLabel('通过表达式跳过初审节点').check()
  await application.getByRole('button', { name: '保存草稿', exact: true }).click()
  await application.waitFor({ state: 'hidden' })
  row = page.getByRole('row').filter({ hasText: title })
  await row.waitFor()
  await row.getByRole('button', { name: /提交申请/ }).click()
  await page.getByRole('row').filter({ hasText: title }).getByText('审批中', { exact: true }).waitFor()
  await page.getByRole('row').filter({ hasText: title }).getByRole('button', { name: '查看流程', exact: true }).click()
  await page.getByRole('button', { name: '通过', exact: true }).waitFor()
  await page.getByRole('button', { name: '通过', exact: true }).click()
  await page.getByRole('row').filter({ hasText: title }).getByText('已通过', { exact: true }).waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
  mark('browser application submission, expression skip and approval completion')
  await page.screenshot({ path: path.join(evidence, 'applications-desktop.png'), fullPage: true })
  } else {
    await page.goto(`${origin}/`)
    await waitForHome()
    await page.screenshot({ path: path.join(evidence, 'dashboard-desktop.png'), fullPage: true })
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${origin}/system/config`)
  await page.getByRole('heading', { name: '系统配置', exact: true }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.getByRole('button', { name: '打开导航', exact: true }).click()
  await page.getByRole('link', { name: '菜单管理', exact: true }).click()
  await page.getByRole('heading', { name: '菜单管理', exact: true }).waitFor()
  await page.screenshot({ path: path.join(evidence, 'menus-mobile.png'), fullPage: true })
  mark('390px mobile layout and navigation')
  assert.deepEqual(pageErrors, [])
  const result = { database: runtime.database, verifiedAt: new Date().toISOString(), checks, pageErrors }
  await writeFile(path.join(evidence, readOnly ? 'browser-readonly-result.json' : 'browser-result.json'), JSON.stringify(result, null, 2))
  console.log(`Verified ${checks.length} real-browser scenarios, no page errors. No credentials or tokens were printed.`)
} catch (error) {
  await page.screenshot({ path: path.join(evidence, 'failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  // Revoke only this browser's check session, never other previews or accounts' sessions.
  try {
    const token = await page.evaluate(() => sessionStorage.getItem('twinkle.token'))
    if (token) await page.request.post(`${origin}/api/logout`, { headers: { Authorization: 'Bearer ' + token }, maxRedirects: 0 })
  } catch { /* A closed page/failed login may have no owned session; no secret is printed. */ }
  await browser.close()
}
