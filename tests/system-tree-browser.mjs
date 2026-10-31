// Real Chrome/UI with bounded synthetic API contracts; no live management records are written.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createServer } from 'vite'
import { chromium } from 'playwright'
const root = path.resolve(import.meta.dirname, '..'),
  baseline = process.argv.includes('--baseline')
const folder = path.join(root, '.twinkle/system-tree-browser')
await fs.mkdir(folder, { recursive: true })
const acceptedBaseline = '1aaed67198a48a7e45be251fa7a8f860ce193bf7'
const baselineFiles = ['src/views/SystemListView.vue', 'src/features/system/resources.ts']
const server = await createServer({
  root,
  cacheDir: '.twinkle/system-tree-vite-' + (baseline ? 'baseline' : 'fixed'),
  server: { host: '127.0.0.1', port: 5176, strictPort: true },
  plugins: baseline
    ? [
        {
          name: 'accepted-baseline-readonly',
          enforce: 'pre',
          load(id) {
            if (id.includes('?')) return
            const rel = path.relative(root, id).replaceAll('\\', '/')
            if (baselineFiles.includes(rel))
              return execFileSync('git', ['show', acceptedBaseline + ':' + rel], {
                cwd: root,
                encoding: 'utf8',
              })
          },
        },
      ]
    : [],
})
let browser,
  permissions = ['*:*:*'],
  delayedDetail = false,
  listCalls = [],
  saves = [],
  removes = []
const checks = [],
  errors = []
let departments = [
  { deptId: '103', parentId: 101, deptName: '研发小组', orderNum: 1, status: '0' },
  { deptId: 102, parentId: '100', deptName: '财务部', orderNum: 20, status: '0' },
  { deptId: 100, parentId: 0, deptName: '总公司', orderNum: 1, status: '0' },
  { deptId: 101, parentId: '100', deptName: '研发部', orderNum: 10, status: '0' },
  { deptId: 201, parentId: 999, deptName: '可见独立部门', orderNum: 2, status: '0' },
]
let menus = [
  {
    menuId: 3,
    parentId: '2',
    menuName: '编辑菜单权限',
    orderNum: 1,
    menuType: 'F',
    path: '',
    perms: 'system:menu:edit',
    status: '0',
  },
  {
    menuId: 4,
    parentId: 1,
    menuName: '组织管理',
    orderNum: 20,
    menuType: 'C',
    path: 'dept',
    status: '0',
  },
  {
    menuId: 1,
    parentId: 0,
    menuName: '系统管理',
    orderNum: 1,
    menuType: 'M',
    path: 'system',
    status: '0',
  },
  {
    menuId: 2,
    parentId: '1',
    menuName: '菜单设置',
    orderNum: 10,
    menuType: 'C',
    path: 'menu',
    status: '0',
  },
  {
    menuId: 20,
    parentId: 0,
    menuName: '工作空间',
    orderNum: 2,
    menuType: 'M',
    path: 'work',
    status: '0',
  },
  {
    menuId: '9007199254740993',
    parentId: 20,
    menuName: '申请页面',
    orderNum: 1,
    menuType: 'C',
    path: 'application',
    status: '0',
  },
]
const menuTree = () => [
  {
    id: 1,
    label: '系统管理',
    children: [
      { id: 2, label: '菜单设置', children: [{ id: 3, label: '编辑菜单权限' }] },
      { id: 4, label: '组织管理' },
    ],
  },
  { id: 20, label: '工作空间', children: [{ id: '9007199254740993', label: '申请页面' }] },
]
const mark = text => {
  checks.push(text)
  console.log('PASS ' + text)
}
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.setDefaultTimeout(9000)
  page.on('pageerror', error => errors.push(error.message))
  await page.route(
    url => url.pathname.startsWith('/api/'),
    async route => {
      const request = route.request(),
        url = new URL(request.url()),
        p = url.pathname.replace(/^\/api/, ''),
        method = request.method()
      let result = { code: 200 }
      if (p === '/getInfo')
        result = {
          code: 200,
          user: { userId: 1, userName: 'synthetic_tree_admin', nickName: 'Tree Probe' },
          permissions,
        }
      else if (p === '/getRouters') result = { code: 200, data: [] }
      else if (p === '/captchaImage') result = { code: 200, captchaEnabled: false }
      else if (p === '/system/dept/list') {
        listCalls.push({ p, query: Object.fromEntries(url.searchParams) })
        result = { code: 200, data: departments }
      } else if (p === '/system/menu/list') {
        listCalls.push({ p, query: Object.fromEntries(url.searchParams) })
        result = { code: 200, data: menus }
      } else if (p === '/system/menu/treeselect') result = { code: 200, data: menuTree() }
      else if (p === '/system/menu/roleMenuTreeselect/2')
        result = { code: 200, checkedKeys: [3], menus: menuTree() }
      else if (p === '/system/role/2')
        result = {
          code: 200,
          data: {
            roleId: 2,
            roleName: '独立权限角色',
            roleKey: 'tree_probe',
            roleSort: 1,
            status: '0',
          },
        }
      else if (p === '/system/role/list')
        result = {
          code: 200,
          total: 1,
          rows: [
            {
              roleId: 2,
              roleName: '独立权限角色',
              roleKey: 'tree_probe',
              roleSort: 1,
              status: '0',
            },
          ],
        }
      else if (p === '/system/user/list') {
        listCalls.push({ p, query: Object.fromEntries(url.searchParams) })
        result = {
          code: 200,
          total: 21,
          rows: [{ userId: 2, userName: 'visible_user', nickName: '普通用户', status: '0' }],
        }
      } else if (['/system/dept', '/system/menu'].includes(p) && ['POST', 'PUT'].includes(method)) {
        const body = request.postDataJSON()
        saves.push({ p, method, body })
        const key = p.endsWith('dept') ? 'deptId' : 'menuId'
        const rows = key === 'deptId' ? departments : menus
        if (method === 'POST') rows.push({ ...body, [key]: 301 })
        else
          Object.assign(
            rows.find(x => String(x[key]) === String(body[key])),
            body,
          )
      } else if (/^\/system\/(dept|menu)\/[^/]+$/.test(p)) {
        const [, , kind, id] = p.split('/'),
          key = kind === 'dept' ? 'deptId' : 'menuId',
          rows = kind === 'dept' ? departments : menus
        if (method === 'DELETE') {
          removes.push(p)
          if (kind === 'dept') departments = rows.filter(x => String(x[key]) !== id)
          else menus = rows.filter(x => String(x[key]) !== id)
        } else {
          if (delayedDetail) await new Promise(resolve => setTimeout(resolve, 350))
          result = { code: 200, data: rows.find(x => String(x[key]) === id) }
        }
      } else throw new Error('Unexpected synthetic API contract: ' + method + ' ' + p)
      await route.fulfill({ json: result }).catch(() => {})
    },
  )
  await page.goto('http://127.0.0.1:5176/login')
  await page.evaluate(() => localStorage.setItem('twinkle.token', 'synthetic-tree-session'))
  const go = async resource => {
    await page.goto('http://127.0.0.1:5176/system/' + resource)
    await page.waitForFunction(() => !!document.querySelector('tbody tr'))
  }
  const ids = () =>
    page.locator('tbody tr').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-record-id')))
  await go('dept')
  if (baseline) {
    assert.equal(
      await page.getByRole('button', { name: '展开全部', exact: true }).count(),
      1,
      'accepted baseline has flat department rows and no hierarchical expand controls',
    )
    throw new Error('Expected the accepted baseline to fail the tree regression')
  }
  assert.deepEqual(await ids(), ['100', '101', '102', '201'])
  assert.equal(await page.locator('tr[data-record-id="101"]').getAttribute('data-tree-depth'), '1')
  await page.getByRole('button', { name: '展开 研发部', exact: true }).click()
  assert.deepEqual(await ids(), ['100', '101', '103', '102', '201'])
  await page.getByRole('button', { name: '折叠 总公司', exact: true }).click()
  assert.deepEqual(await ids(), ['100', '201'])
  await page.getByRole('button', { name: '展开全部', exact: true }).click()
  assert.equal((await ids()).length, 5)
  await page.getByRole('button', { name: '折叠全部', exact: true }).click()
  assert.deepEqual(await ids(), ['100', '201'])
  mark(
    'department forest preserves parent/depth/sibling ordering and accessible orphan; per-node/all expand-collapse',
  )
  const callsBeforeSearch = listCalls.length
  await page.getByRole('textbox', { name: '搜索记录', exact: true }).fill('小组')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  assert.deepEqual(await ids(), ['100', '101', '103'])
  assert.equal(listCalls.length, callsBeforeSearch)
  assert.ok(await page.getByText('匹配 1 条', { exact: false }).isVisible())
  await page.getByRole('textbox', { name: '搜索记录', exact: true }).fill('no matches')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByText('暂无匹配记录。', { exact: true }).waitFor()
  await page.getByRole('textbox', { name: '搜索记录', exact: true }).fill('')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  assert.deepEqual(await ids(), ['100', '201'])
  await page.getByRole('button', { name: '展开全部', exact: true }).click()
  await page.getByRole('button', { name: '折叠 总公司', exact: true }).focus()
  await page.keyboard.press('Enter')
  assert.deepEqual(await ids(), ['100', '201'])
  await page.getByRole('button', { name: '展开 总公司', exact: true }).focus()
  await page.keyboard.press('Space')
  assert.ok((await ids()).includes('101'))
  await page.getByRole('button', { name: '展开全部', exact: true }).click()
  mark(
    'local search auto-expands accessible ancestors, clearing restores expansion, keyboard Enter/Space toggles work',
  )
  await page.getByRole('button', { name: '编辑 研发部', exact: true }).click()
  const parent = page.getByLabel('上级组织（顶级可作为公司）', { exact: true })
  await page.waitForFunction(() => document.querySelector('#field-deptName')?.value === '研发部')
  assert.deepEqual(await parent.locator('option').evaluateAll(nodes => nodes.map(n => n.value)), [
    '0',
    '100',
    '102',
    '201',
  ])
  assert.equal(await parent.locator('option[value="102"]').textContent(), '　财务部')
  await page.getByLabel('公司 / 部门名称', { exact: true }).fill('研发部（修改）')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '修改已保存' }).waitFor()
  assert.equal(saves.at(-1).method, 'PUT')
  assert.equal(saves.at(-1).body.deptId, 101)
  await page.getByRole('button', { name: '新建', exact: true }).click()
  await page.getByLabel('公司 / 部门名称', { exact: true }).fill('新增部门')
  await parent.selectOption('103')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '新记录已创建' }).waitFor()
  assert.equal(String(saves.at(-1).body.parentId), '103')
  await page.getByRole('button', { name: '展开全部', exact: true }).click()
  assert.ok((await ids()).includes('301'))
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: '删除 新增部门', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '记录已删除' }).waitFor()
  assert.ok(!(await ids()).includes('301'))
  assert.equal(removes.at(-1), '/system/dept/301')
  mark(
    'hierarchical department parent options exclude self/descendants; existing edit/create/delete contracts retained',
  )
  await page.screenshot({ path: path.join(folder, 'departments.png'), fullPage: true })
  await go('menu')
  assert.deepEqual(await ids(), ['1', '2', '4', '20', '9007199254740993'])
  await page.getByRole('button', { name: '展开 菜单设置', exact: true }).click()
  assert.deepEqual(await ids(), ['1', '2', '3', '4', '20', '9007199254740993'])
  await page.getByRole('textbox', { name: '搜索记录', exact: true }).fill('编辑菜单权限')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  assert.deepEqual(await ids(), ['1', '2', '3'])
  await page.getByRole('button', { name: '编辑 菜单设置', exact: true }).click()
  const menuParent = page.getByLabel('上级菜单', { exact: true })
  await page.waitForFunction(() => document.querySelector('#field-menuName')?.value === '菜单设置')
  const menuOptions = await menuParent
    .locator('option')
    .evaluateAll(nodes => nodes.map(n => n.value))
  assert.ok(!menuOptions.includes('2') && !menuOptions.includes('3'))
  assert.ok(menuOptions.includes('0') && menuOptions.includes('9007199254740993'))
  await page.getByLabel('菜单名称', { exact: true }).fill('菜单设置（修改）')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '修改已保存' }).waitFor()
  assert.equal(saves.at(-1).p, '/system/menu')
  assert.ok(
    listCalls
      .filter(x => x.p === '/system/menu/list' || x.p === '/system/dept/list')
      .every(x => !('pageNum' in x.query) && !('menuName' in x.query) && !('deptName' in x.query)),
  )
  mark(
    'menu hierarchy includes button nodes and exact long-string IDs; search paths and parent exclusions use unchanged contracts',
  )
  await page.getByRole('textbox', { name: '搜索记录', exact: true }).fill('')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByRole('button', { name: '展开全部', exact: true }).click()
  await page.screenshot({ path: path.join(folder, 'menus.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.getByRole('button', { name: '折叠全部', exact: true }).click()
  assert.deepEqual(await ids(), ['1', '20'])
  mark('390px tree table remains contained and expansion controls work without document overflow')
  await page.setViewportSize({ width: 1440, height: 1000 })
  await go('user')
  await page.getByRole('button', { name: '下一页', exact: true }).click()
  await page.waitForFunction(() => !document.querySelector('[aria-busy=true]'))
  assert.equal(listCalls.at(-1).query.pageNum, '2')
  assert.equal(await page.getByRole('button', { name: '展开全部', exact: true }).count(), 0)
  mark('ordinary user resource retains server pagination and does not gain tree controls')
  await go('role')
  await page.getByRole('button', { name: '编辑 独立权限角色', exact: true }).click()
  const roles = page.getByLabel('授权菜单及操作（可多选）', { exact: true })
  await page.waitForFunction(
    () => document.querySelector('#field-roleName')?.value === '独立权限角色',
  )
  assert.deepEqual(await roles.evaluate(n => [...n.selectedOptions].map(o => o.value)), ['3'])
  await page.getByRole('button', { name: '取消', exact: true }).click()
  mark(
    'shared menu options keep independent role permission selections without parent-child cascading',
  )
  await go('dept')
  delayedDetail = true
  const pending = page.waitForRequest(r => new URL(r.url()).pathname === '/api/system/dept/100')
  await page.getByRole('button', { name: '编辑 总公司', exact: true }).click()
  await pending
  delayedDetail = false
  await page.evaluate(() => {
    history.pushState({}, '', '/system/menu')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await page.getByRole('heading', { name: '菜单管理', exact: true }).waitFor()
  await page.getByRole('button', { name: '编辑 系统管理', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('#field-menuName')?.value === '系统管理')
  await page.waitForTimeout(450)
  assert.equal(await page.getByLabel('菜单名称', { exact: true }).inputValue(), '系统管理')
  await page.getByRole('button', { name: '取消', exact: true }).click()
  mark(
    'route switching aborts a delayed old editor response without corrupting the new tree resource form',
  )
  permissions = ['system:dept:list']
  await go('dept')
  assert.equal(await page.getByRole('button', { name: '新建', exact: true }).count(), 0)
  assert.equal(await page.getByRole('button', { name: /^编辑 / }).count(), 0)
  assert.equal(await page.getByRole('button', { name: /^删除 / }).count(), 0)
  await page.getByRole('button', { name: '折叠全部', exact: true }).click()
  permissions = []
  await page.reload()
  await page.getByRole('heading', { name: '此页面暂不可用', exact: true }).waitFor()
  assert.equal(await page.locator('table').count(), 0)
  mark(
    'read-only list users can browse hierarchy but cannot mutate; unauthorized route exposes no records',
  )
  permissions = ['*:*:*']
  departments = [
    { deptId: 1, parentId: 2, deptName: 'Cycle one' },
    { deptId: 2, parentId: 1, deptName: 'Cycle two' },
  ]
  await page.reload()
  await page.getByRole('alert').filter({ hasText: '循环关系' }).waitFor()
  assert.equal(await page.locator('tbody tr').count(), 0)
  mark('malformed cycle response fails explicitly instead of hanging or silently hiding records')
  assert.deepEqual(errors, [])
  await fs.writeFile(
    path.join(folder, 'result.json'),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        scope: 'real Chrome against isolated synthetic contracts; no live management data writes',
        checks,
        pageErrors: errors,
        syntheticWrites: saves.length + removes.length,
      },
      null,
      2,
    ),
  )
  console.log('PASS ' + checks.length + ' tree UI contract groups; no page errors.')
} catch (error) {
  if (baseline)
    await fs.writeFile(
      path.join(folder, 'baseline-failure.json'),
      JSON.stringify(
        {
          at: new Date().toISOString(),
          baseline: acceptedBaseline,
          failed: true,
          message: String(error.message),
          scope: 'read-only accepted source overlay, no branch switch or live backend write',
        },
        null,
        2,
      ),
    )
  throw error
} finally {
  await browser?.close()
  await server.close()
}
