// Existing live data is read only. Never archive response bodies, credentials, tokens or real record names.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
const root = path.resolve(import.meta.dirname, '..'),
  backend = process.env.TWINKLE_BACKEND_DIR
if (!backend) throw new Error('Explicit TWINKLE_BACKEND_DIR is required for live tree checks.')
let cfg
try {
  cfg = JSON.parse(
    (await fs.readFile(path.join(backend, '.twinkle/env.json'), 'utf8')).replace(/^\uFEFF/, ''),
  )
} catch {
  throw new Error('Private configuration unavailable; credential details suppressed.')
}
const runtime = JSON.parse(
  await fs.readFile(path.join(backend, '.twinkle/backend-runtime.json'), 'utf8'),
)
if (
  Number(runtime.port) !== 18141 ||
  !String(runtime.database).startsWith('twinkle_boot4_verify_') ||
  Number(cfg.TWINKLE_MYSQL_PORT) !== 13384
)
  throw new Error('Live checks require the selected independent development environment.')
const origin = process.env.TWINKLE_UI_URL || 'http://127.0.0.1:5175'
if (!['http://127.0.0.1:5175', 'http://localhost:5175'].includes(origin))
  throw new Error('Unexpected live UI origin.')
const browser = await chromium.launch({ channel: 'chrome', headless: true }),
  checks = [],
  errors = [],
  writes = []
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.on('pageerror', e => errors.push(e.message))
  await page.route(
    url => url.pathname.startsWith('/api/'),
    async route => {
      const request = route.request(),
        p = new URL(request.url()).pathname
      if (
        !['GET', 'HEAD'].includes(request.method()) &&
        !(request.method() === 'POST' && p === '/api/login')
      ) {
        writes.push({ method: request.method(), path: p })
        return route.abort()
      }
      return route.continue()
    },
  )
  try {
    await page.goto(origin + '/login')
    await page.getByLabel('用户名', { exact: true }).fill(cfg.TWINKLE_ADMIN_USERNAME)
    await page.getByLabel('密码', { exact: true }).fill(cfg.TWINKLE_ADMIN_PASSWORD)
    await page.waitForFunction(() => !document.querySelector('button[type=submit]')?.disabled)
    await page.getByRole('button', { name: '登录工作空间', exact: true }).click()
    await page.waitForURL(origin + '/')
  } catch {
    throw new Error('Live login failed; credential-bearing browser details suppressed.')
  }
  for (const [resource, idKey, nameKey, parentLabel] of [
    ['dept', 'deptId', 'deptName', '上级组织（顶级可作为公司）'],
    ['menu', 'menuId', 'menuName', '上级菜单'],
  ]) {
    const response = page.waitForResponse(
      r => new URL(r.url()).pathname === '/api/system/' + resource + '/list',
    )
    await page.goto(origin + '/system/' + resource)
    const body = await (await response).json(),
      rows = body.rows || body.data
    assert.ok(Array.isArray(rows) && rows.length > 0)
    await page.getByRole('button', { name: '展开全部', exact: true }).click()
    const visible = await page
      .locator('tbody tr')
      .evaluateAll(nodes => nodes.map(n => n.getAttribute('data-record-id')))
    assert.equal(visible.length, rows.length)
    assert.equal(new Set(visible).size, rows.length)
    const index = new Map(rows.map(row => [String(row[idKey]), row]))
    const leaf = rows.find(
      row =>
        index.has(String(row.parentId)) &&
        !rows.some(child => String(child.parentId) === String(row[idKey])),
    )
    assert.ok(leaf)
    const ancestors = [],
      seen = new Set()
    let current = leaf
    while (current && !seen.has(String(current[idKey]))) {
      seen.add(String(current[idKey]))
      ancestors.push(String(current[idKey]))
      current = index.get(String(current.parentId))
    }
    await page.getByRole('textbox', { name: '搜索记录', exact: true }).fill(String(leaf[nameKey]))
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    const searched = await page
      .locator('tbody tr')
      .evaluateAll(nodes => nodes.map(n => n.getAttribute('data-record-id')))
    for (const id of ancestors) assert.ok(searched.includes(id))
    await page.getByRole('textbox', { name: '搜索记录', exact: true }).fill('')
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    await page.getByRole('button', { name: '展开全部', exact: true }).click()
    const parent = rows.find(row =>
      rows.some(child => String(child.parentId) === String(row[idKey])),
    )
    assert.ok(parent)
    await page
      .locator('tr[data-record-id="' + String(parent[idKey]) + '"]')
      .getByRole('button', { name: /^编辑 / })
      .click()
    await page.waitForFunction(
      ({ field, name }) => document.querySelector('#field-' + field)?.value === name,
      { field: nameKey, name: String(parent[nameKey]) },
    )
    const choices = await page
      .getByLabel(parentLabel, { exact: true })
      .locator('option')
      .evaluateAll(nodes => nodes.map(n => n.value))
    const excluded = new Set([String(parent[idKey])])
    let changed = true
    while (changed) {
      changed = false
      for (const row of rows)
        if (excluded.has(String(row.parentId)) && !excluded.has(String(row[idKey]))) {
          excluded.add(String(row[idKey]))
          changed = true
        }
    }
    for (const id of excluded) assert.ok(!choices.includes(id))
    assert.ok(choices.includes('0'))
    await page.getByRole('button', { name: '取消', exact: true }).click()
    checks.push({
      resource,
      visibleRecords: rows.length,
      allRowsShownOnce: true,
      searchKeepsAccessibleAncestors: true,
      parentExcludesSelfAndDescendants: true,
    })
    console.log('PASS live ' + resource + ' tree, search ancestry and parent editor (read only)')
  }
  assert.deepEqual(writes, [])
  assert.deepEqual(errors, [])
  const folder = path.join(root, '.twinkle/system-tree-live')
  await fs.mkdir(folder, { recursive: true })
  await fs.writeFile(
    path.join(folder, 'result.json'),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        scope:
          'actual existing independent backend, read-only system data; login creates a session/audit only',
        checks,
        prohibitedWrites: writes,
        pageErrors: errors,
      },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
}
