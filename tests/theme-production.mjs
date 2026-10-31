// Exercise built assets with script-src 'self': no inline bootstrap/eval or private backend needed.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import http from 'node:http'
import { chromium } from 'playwright'
const root = path.resolve(import.meta.dirname, '..'),
  dist = path.join(root, 'dist'),
  folder = path.join(root, '.twinkle/theme-production')
await fs.mkdir(folder, { recursive: true })
assert.equal(
  await fs.readFile(path.join(dist, 'theme.js'), 'utf8'),
  await fs.readFile(path.join(root, 'public/theme.js'), 'utf8'),
)
const policy =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
const mime = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.html': 'text/html',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
}
const server = http.createServer(async (request, response) => {
  try {
    const name = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname),
      target = path.resolve(dist, '.' + name)
    if (!target.startsWith(dist + path.sep) && target !== dist) {
      response.writeHead(400)
      response.end()
      return
    }
    let file = target
    try {
      if (!(await fs.stat(file)).isFile()) file = path.join(dist, 'index.html')
    } catch {
      file = path.join(dist, 'index.html')
    }
    response.writeHead(200, {
      'Content-Type': mime[path.extname(file)] || 'application/octet-stream',
      'Content-Security-Policy': policy,
      'Cache-Control': 'no-store',
    })
    response.end(await fs.readFile(file))
  } catch {
    response.writeHead(500)
    response.end('Static preview unavailable')
  }
})
let browser
const checks = [],
  errors = [],
  violations = []
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(5178, '127.0.0.1', resolve)
  })
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  async function api(route) {
    await route.fulfill({ json: { code: 200, captchaEnabled: false } })
  }
  const context = await browser.newContext({
    colorScheme: 'dark',
    viewport: { width: 1440, height: 1000 },
  })
  await context.route(url => url.pathname.startsWith('/api/'), api)
  await context.addInitScript(() => {
    window.__policyViolations = []
    document.addEventListener('securitypolicyviolation', e =>
      window.__policyViolations.push(e.violatedDirective),
    )
  })
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  let release
  const gate = new Promise(resolve => {
    release = resolve
  })
  await page.route(
    url => url.pathname.startsWith('/assets/') && url.pathname.endsWith('.js'),
    async route => {
      await gate
      await route.continue()
    },
  )
  await page.goto('http://127.0.0.1:5178/login', { waitUntil: 'commit' })
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  assert.equal(await page.locator('#app').evaluate(n => n.childElementCount), 0)
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor),
    'rgb(24, 24, 24)',
  )
  release()
  await page.getByRole('button', { name: /切换到.*模式/ }).waitFor()
  await page.getByLabel('用户名', { exact: true }).waitFor()
  checks.push('built external bootstrap applies OS-dark before entry module under script-src self')
  await page.getByRole('button', { name: '切换到亮色模式', exact: true }).click()
  await page.reload()
  await page.getByRole('button', { name: '切换到暗色模式', exact: true }).waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light')
  violations.push(...(await page.evaluate(() => window.__policyViolations)))
  checks.push(
    'built binary icon toggle and stored preference reload require no unsafe-inline scripts',
  )
  await context.close()
  const denied = await browser.newContext({ colorScheme: 'dark' })
  await denied.route(url => url.pathname.startsWith('/api/'), api)
  await denied.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('storage denied by test')
      },
    })
    window.__policyViolations = []
    document.addEventListener('securitypolicyviolation', e =>
      window.__policyViolations.push(e.violatedDirective),
    )
  })
  const page2 = await denied.newPage()
  page2.on('pageerror', e => errors.push(e.message))
  await page2.goto('http://127.0.0.1:5178/login')
  await page2.getByRole('button', { name: '切换到亮色模式', exact: true }).click()
  await page2.waitForFunction(() => document.documentElement.dataset.theme === 'light')
  await page2.getByRole('status').filter({ hasText: '浏览器存储不可用' }).waitFor()
  violations.push(...(await page2.evaluate(() => window.__policyViolations)))
  checks.push(
    'fully blocked localStorage in production still renders login and switches theme in memory with warning',
  )
  await denied.close()
  assert.deepEqual(errors, [])
  assert.deepEqual(violations, [])
  await fs.writeFile(
    path.join(folder, 'result.json'),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        scope:
          'production assets, synthetic captcha API only; no unsafe-inline script; existing dynamic styles permitted',
        policy,
        checks,
        pageErrors: errors,
        cspViolations: violations,
      },
      null,
      2,
    ),
  )
  console.log(
    'PASS ' + checks.length + ' production/CSP theme groups, no page errors or policy violations.',
  )
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
}
