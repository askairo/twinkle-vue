import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import ts from 'typescript'
const folder = new URL('../.twinkle/copy-unit/', import.meta.url)
await fs.mkdir(folder, { recursive: true })
const source = await fs.readFile(new URL('../src/components/copyText.ts', import.meta.url), 'utf8')
await fs.writeFile(
  new URL('copyText.mjs', folder),
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText,
)
const { copyText } = await import(new URL('copyText.mjs', folder).href)
async function environment(clipboard, run) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    oldDoc = globalThis.document,
    oldElement = globalThis.HTMLElement
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard } })
  try {
    await run()
  } finally {
    if (old) Object.defineProperty(globalThis, 'navigator', old)
    else delete globalThis.navigator
    globalThis.document = oldDoc
    globalThis.HTMLElement = oldElement
  }
}
test('clipboard copies the entire exact identifier/name without parsing or truncation', () =>
  environment(
    {
      writeText: async text => {
        assert.equal(text, '00009007199254740993 / 完整供应商名称')
      },
    },
    async () => {
      assert.equal(await copyText('00009007199254740993 / 完整供应商名称', {}), true)
    },
  ))
test('denied clipboard falls back inside active dialog and restores focus/selection', () =>
  environment(
    {
      writeText: async () => {
        throw Error('denied')
      },
    },
    async () => {
      let removed = false,
        restored = false,
        selected = false,
        hosted = false
      class Element {
        isConnected = true
        focus() {
          restored = true
        }
      }
      globalThis.HTMLElement = Element
      const range = {},
        selection = {
          rangeCount: 1,
          getRangeAt: () => ({ cloneRange: () => range }),
          removeAllRanges() {},
          addRange(value) {
            assert.equal(value, range)
          },
        }
      const input = {
        style: {},
        select() {
          selected = true
        },
        setSelectionRange(a, b) {
          assert.equal(a, 0)
          assert.equal(b, 5)
        },
        remove() {
          removed = true
        },
      }
      const host = {
        appendChild(value) {
          assert.equal(value, input)
          hosted = true
        },
      }
      globalThis.document = {
        activeElement: new Element(),
        getSelection: () => selection,
        createElement: () => input,
        execCommand: command => {
          assert.equal(command, 'copy')
          assert.ok(hosted && selected)
          return true
        },
      }
      assert.equal(
        await copyText('00042', {
          closest: selector => {
            assert.equal(selector, 'dialog[open]')
            return host
          },
        }),
        true,
      )
      assert.ok(removed && restored)
      assert.equal(input.readOnly, true)
      assert.equal(input.value, '00042')
    },
  ))
test('unavailable clipboard and rejected fallback report failure, not fake success', () =>
  environment(undefined, async () => {
    let removed = false
    globalThis.HTMLElement = class {}
    globalThis.document = {
      activeElement: null,
      getSelection: () => null,
      body: { appendChild() {} },
      createElement: () => ({
        style: {},
        select() {},
        setSelectionRange() {},
        remove() {
          removed = true
        },
      }),
      execCommand: () => false,
    }
    assert.equal(await copyText('Original name', { closest: () => null }), false)
    assert.ok(removed)
  }))
