import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'

const folder = new URL('../.twinkle/random-id-unit/', import.meta.url)
await fs.mkdir(folder, { recursive: true })
const source = await fs.readFile(new URL('../src/components/randomId.ts', import.meta.url), 'utf8')
await fs.writeFile(
  new URL('randomId.mjs', folder),
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText,
)
const { randomId } = await import(new URL('randomId.mjs', folder).href)
const uuidRe = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/

test('randomId produces unique UUID-shaped ids with native crypto', () => {
  const a = randomId(),
    b = randomId()
  assert.match(a, uuidRe)
  assert.match(b, uuidRe)
  assert.notEqual(a, b)
})

test('randomId falls back when randomUUID is missing (insecure HTTP / Tailscale)', () => {
  const cryptoObj = globalThis.crypto
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
  const bytes = () => {
    const out = new Uint8Array(16)
    for (let i = 0; i < 16; i++) out[i] = (i * 17 + 3) & 0xff
    return out
  }
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: {
      getRandomValues(buf) {
        const src = bytes()
        buf.set(src.subarray(0, buf.length))
        return buf
      },
    },
  })
  try {
    assert.equal(typeof globalThis.crypto.randomUUID, 'undefined')
    const id = randomId()
    assert.match(id, uuidRe)
    // version nibble forced to 4
    assert.equal(id[14], '4')
  } finally {
    if (desc) Object.defineProperty(globalThis, 'crypto', desc)
    else Object.defineProperty(globalThis, 'crypto', { configurable: true, value: cryptoObj })
  }
})

test('randomId still works when crypto is entirely unavailable', () => {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto')
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: undefined })
  try {
    const id = randomId()
    assert.match(id, uuidRe)
  } finally {
    if (desc) Object.defineProperty(globalThis, 'crypto', desc)
    else delete globalThis.crypto
  }
})

test('src call sites use shared randomId; no direct crypto.randomUUID outside helper', async () => {
  const root = new URL('../src/', import.meta.url)
  async function walk(dir, files = []) {
    for (const ent of await fs.readdir(dir, { withFileTypes: true })) {
      const p = new URL(ent.name + (ent.isDirectory() ? '/' : ''), dir)
      if (ent.isDirectory()) await walk(p, files)
      else if (/\.(ts|vue|js|mjs)$/.test(ent.name)) files.push(p)
    }
    return files
  }
  const offenders = []
  for (const file of await walk(root)) {
    const rel = file.pathname.split('/src/')[1]
    if (rel === 'components/randomId.ts') continue
    const text = await fs.readFile(file, 'utf8')
    if (text.includes('crypto.randomUUID')) offenders.push(rel)
  }
  assert.deepEqual(offenders, [])
  const edit = await fs.readFile(
    new URL('../src/views/BizExampleEditView.vue', import.meta.url),
    'utf8',
  )
  const model = await fs.readFile(
    new URL('../src/features/bizexample/model.ts', import.meta.url),
    'utf8',
  )
  assert.match(edit, /from ['"]\.\.\/components\/randomId['"]/)
  assert.match(model, /from ['"].*components\/randomId['"]/)
  assert.match(edit, /randomId\(\)/)
  assert.match(model, /randomId\(\)/)
})
