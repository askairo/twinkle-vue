import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => readFileSync(join(root, rel), 'utf8')

test('list-search-reset: search/query CTAs have adjacent secondary 重置', () => {
  const memos = read('src/views/MemosView.vue')
  const system = read('src/views/SystemListView.vue')
  const workflow = read('src/views/WorkflowView.vue')
  const biz = read('src/views/BizExamplesView.vue')
  const exportsView = read('src/views/ExportsView.vue')
  const defs = read('src/views/DefinitionsView.vue')
  const docs = read('docs/ui-system.md')
  const agents = read('AGENTS.md')

  for (const [name, src] of [
    ['MemosView', memos],
    ['SystemListView', system],
    ['WorkflowView', workflow],
    ['BizExamplesView', biz],
    ['ExportsView', exportsView],
    ['DefinitionsView', defs],
  ]) {
    assert.match(src, /重置/, `${name} must expose 重置`)
    assert.match(
      src,
      /button-secondary[^>]*>[\s\S]{0,80}重置|@click="resetFilters">重置|@click="[^"]*[Rr]eset[^"]*">重置/,
      `${name} reset must be secondary CTA`,
    )
  }

  assert.match(memos, /function resetFilters\(\)/)
  assert.match(memos, /appliedKeyword\.value = ''/)
  assert.match(system, /function resetFilters\(\)/)
  assert.match(system, /search\.value = ''/)
  assert.match(system, /submit\(\)/)
  assert.match(workflow, /function resetFilters\(\)/)
  assert.match(workflow, /searched\.value = false/)
  assert.match(workflow, /class="list-toolbar"/)
  assert.match(workflow, /class="page-actions/)

  // Docs mirrors of Obsidian 20-list-toolbar hard rule
  assert.match(docs, /旁侧必须有「重置」/)
  assert.match(agents, /旁侧必须有「重置」/)
})
