import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import fs from 'node:fs/promises'
const source = await fs.readFile(new URL('../public/theme.js', import.meta.url), 'utf8')
const key = 'twinkle.theme.preference.v1'
function fixture({
  saved,
  dark = false,
  blockedRead = false,
  blockedWrite = false,
  legacy = false,
  noMedia = false,
  frames = false,
} = {}) {
  const values = new Map(saved === undefined ? [] : [[key, saved]]),
    events = {},
    callbacks = new Set()
  const classes = new Set(),
    queued = []
  const root = {
      dataset: {},
      style: {},
      classList: {
        add: value => classes.add(value),
        remove: value => classes.delete(value),
        contains: value => classes.has(value),
      },
    },
    meta = {
      content: '',
      setAttribute(name, value) {
        this[name] = value
      },
    }
  const storage = {
    getItem(name) {
      if (blockedRead) throw new Error('blocked')
      return values.get(name) ?? null
    },
    setItem(name, value) {
      if (blockedWrite) throw new Error('quota')
      values.set(name, value)
    },
  }
  const media = {
    matches: dark,
    ...(legacy
      ? {
          addListener(callback) {
            callbacks.add(callback)
          },
        }
      : {
          addEventListener(name, callback) {
            callbacks.add(callback)
          },
        }),
  }
  const window = {
    localStorage: storage,
    addEventListener(name, callback) {
      events[name] = callback
    },
    ...(frames ? { requestAnimationFrame: callback => queued.push(callback) } : {}),
    ...(noMedia ? {} : { matchMedia: () => media }),
  }
  const context = { window, document: { documentElement: root, querySelector: () => meta } }
  vm.runInNewContext(source, context)
  return {
    controller: window.TwinkleTheme,
    root,
    meta,
    values,
    context,
    callbacks,
    frame() {
      for (const callback of queued.splice(0)) callback()
    },
    os(value) {
      media.matches = value
      for (const callback of callbacks) callback()
    },
    peer(value, name = key) {
      events.storage({ key: name, newValue: value, storageArea: storage })
    },
  }
}
test('external bootstrap applies stored dark preference before app load and sets browser UI color', () => {
  const f = fixture({ saved: 'dark' })
  assert.equal(f.root.dataset.theme, 'dark')
  assert.equal(f.root.dataset.themePreference, 'dark')
  assert.equal(f.root.style.colorScheme, 'dark')
  assert.equal(f.root.style.backgroundColor, '#181818')
  assert.equal(f.meta.content, '#181818')
})
test('default/invalid preferences follow system and live system changes notify subscribers', () => {
  for (const saved of [undefined, 'unknown', '<script>']) {
    const f = fixture({ saved, dark: true })
    const updates = []
    f.controller.subscribe(value => updates.push(value.effective))
    assert.equal(f.controller.getSnapshot().preference, 'system')
    assert.equal(f.root.dataset.theme, 'dark')
    f.os(false)
    assert.equal(f.root.dataset.theme, 'light')
    assert.deepEqual(updates, ['light'])
  }
})
test('explicit choices ignore OS changes; system resumes tracking and preference alone is persisted', () => {
  const f = fixture({ dark: true })
  f.values.set('twinkle.token', 'synthetic-session-only')
  f.controller.setPreference('light')
  f.os(true)
  assert.equal(f.root.dataset.theme, 'light')
  f.controller.setPreference('dark')
  f.os(false)
  assert.equal(f.root.dataset.theme, 'dark')
  f.controller.setPreference('system')
  assert.equal(f.root.dataset.theme, 'light')
  assert.equal(f.values.get(key), 'system')
  assert.equal(f.values.get('twinkle.token'), 'synthetic-session-only')
  f.controller.setPreference('bad')
  assert.equal(f.controller.getSnapshot().preference, 'system')
})
test('denied reads and quota writes retain usable in-memory switching with an explicit storage state', () => {
  const f = fixture({ blockedRead: true, blockedWrite: true })
  assert.equal(f.controller.getSnapshot().storageUnavailable, true)
  f.controller.setPreference('dark')
  assert.equal(f.root.dataset.theme, 'dark')
  assert.equal(f.controller.getSnapshot().storageUnavailable, true)
  assert.equal(f.values.size, 0)
  const quota = fixture({ saved: 'dark', blockedWrite: true })
  quota.controller.setPreference('light')
  assert.equal(quota.root.dataset.theme, 'light')
  assert.equal(quota.values.get(key), 'dark')
})
test('cross-tab theme changes synchronize but unrelated token/draft storage events are ignored', () => {
  const f = fixture({ dark: true })
  f.peer('light')
  assert.equal(f.root.dataset.theme, 'light')
  f.peer('dark', 'twinkle.token')
  assert.equal(f.root.dataset.theme, 'light')
  f.peer(null)
  assert.equal(f.root.dataset.theme, 'dark')
  assert.equal(f.controller.getSnapshot().preference, 'system')
  f.controller.setPreference('light')
  f.peer(null, null)
  assert.equal(f.root.dataset.theme, 'dark')
})
test('subscription cleanup and repeated initialization do not duplicate system listeners', () => {
  const f = fixture(),
    updates = []
  const unsubscribe = f.controller.subscribe(value => updates.push(value.preference))
  f.controller.setPreference('dark')
  unsubscribe()
  f.controller.setPreference('light')
  assert.deepEqual(updates, ['dark'])
  vm.runInNewContext(source, f.context)
  assert.equal(f.context.window.TwinkleTheme, f.controller)
  assert.equal(f.callbacks.size, 1)
})
test('legacy media-query listener and missing matchMedia degrade safely', () => {
  const legacy = fixture({ dark: true, legacy: true })
  legacy.os(false)
  assert.equal(legacy.root.dataset.theme, 'light')
  const missing = fixture({ noMedia: true })
  assert.equal(missing.root.dataset.theme, 'light')
  missing.controller.setPreference('dark')
  assert.equal(missing.root.dataset.theme, 'dark')
})
test('rapid theme changes suppress intermediate color transitions until the latest theme has painted', () => {
  const f = fixture({ frames: true })
  assert.equal(f.root.classList.contains('theme-applying'), true)
  f.frame()
  f.controller.setPreference('dark')
  f.frame()
  assert.equal(f.root.classList.contains('theme-applying'), true)
  f.frame()
  assert.equal(f.root.classList.contains('theme-applying'), false)
})
test('HTML loads a synchronous external bootstrap before the app module without inline executable code', async () => {
  const html = await fs.readFile(new URL('../index.html', import.meta.url), 'utf8')
  assert.ok(html.indexOf('src="%BASE_URL%theme.js"') < html.indexOf('type="module"'))
  assert.match(html, /<script src="%BASE_URL%theme\.js"><\/script>/)
  assert.equal(
    [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].some(m => m[1].trim()),
    false,
  )
})
