export type TreeRecord = Record<string, unknown>
export interface TreeSpec {
  id: string
  parent: string
  order?: string
}
export interface TreeNode {
  key: string
  parent?: TreeNode
  row: TreeRecord
  children: TreeNode[]
}
export interface TreeModel {
  roots: TreeNode[]
  nodes: Map<string, TreeNode>
}
export interface TreeRow {
  key: string
  row: TreeRecord
  depth: number
  hasChildren: boolean
  expanded: boolean
}
export interface TreeChoice {
  value: string | number
  label: string
  ancestors: string[]
}

/** Preserve string IDs and normalize numeric/string references without mutating API records. */
export function treeKey(value: unknown): string {
  if ((typeof value !== 'string' && typeof value !== 'number') || String(value).trim() === '')
    throw new Error('层级数据缺少有效 ID，请刷新或联系管理员。')
  return String(value)
}
/** Build only the authorized forest; missing parents remain visible roots, malformed cycles fail explicitly. */
export function buildTree(records: TreeRecord[], spec: TreeSpec): TreeModel {
  const nodes = new Map<string, TreeNode>(),
    roots: TreeNode[] = []
  for (const row of records) {
    const key = treeKey(row[spec.id])
    if (nodes.has(key)) throw new Error('层级数据存在重复 ID，无法安全展示，请联系管理员。')
    nodes.set(key, { key, row, children: [] })
  }
  for (const node of nodes.values()) {
    const parent = node.row[spec.parent]
    if (parent !== null && parent !== undefined && parent !== '')
      node.parent = nodes.get(treeKey(parent))
  }
  const visited = new Set<string>()
  for (const node of nodes.values()) {
    const path = new Set<string>()
    let current: TreeNode | undefined = node
    while (current && !visited.has(current.key)) {
      if (path.has(current.key))
        throw new Error('层级数据存在循环关系，无法安全展示，请联系管理员。')
      path.add(current.key)
      current = current.parent
    }
    for (const key of path) visited.add(key)
  }
  for (const node of nodes.values()) {
    if (node.parent) node.parent.children.push(node)
    else roots.push(node)
  }
  const order = (node: TreeNode) => {
    const value = Number(node.row[spec.order || 'orderNum'])
    return Number.isFinite(value) ? value : 0
  }
  const compare = (a: TreeNode, b: TreeNode) => order(a) - order(b)
  roots.sort(compare)
  for (const node of nodes.values()) node.children.sort(compare)
  return { roots, nodes }
}
/** Match records and retain only their accessible ancestors; never fetch or synthesize hidden parent data. */
export function matchTree(
  model: TreeModel,
  query: string,
  label: string,
): { included: Set<string>; ancestors: Set<string>; matches: number } {
  const needle = query.trim().toLocaleLowerCase(),
    included = new Set<string>(),
    ancestors = new Set<string>()
  let matches = 0
  for (const node of model.nodes.values()) {
    if (
      needle &&
      !String(node.row[label] ?? '')
        .toLocaleLowerCase()
        .includes(needle)
    )
      continue
    matches++
    included.add(node.key)
    let parent = node.parent
    while (parent) {
      included.add(parent.key)
      ancestors.add(parent.key)
      parent = parent.parent
    }
  }
  return { included, ancestors, matches }
}
/** Flatten expanded visible rows iteratively, including deep trees without recursive rendering. */
export function visibleTree(
  model: TreeModel,
  expanded: Set<string>,
  included?: Set<string>,
): TreeRow[] {
  const result: TreeRow[] = [],
    stack = model.roots.map(node => ({ node, depth: 0 })).reverse()
  while (stack.length) {
    const { node, depth } = stack.pop()!
    if (included && !included.has(node.key)) continue
    const children = included
      ? node.children.filter(child => included.has(child.key))
      : node.children
    result.push({
      key: node.key,
      row: node.row,
      depth,
      hasChildren: children.length > 0,
      expanded: expanded.has(node.key),
    })
    if (expanded.has(node.key))
      for (let i = children.length - 1; i >= 0; i--)
        stack.push({ node: children[i]!, depth: depth + 1 })
  }
  return result
}
/** Ordered hierarchical select options carry ancestor IDs to exclude self/descendants during parent editing. */
export function treeChoices(model: TreeModel, id: string, label: string): TreeChoice[] {
  const result: TreeChoice[] = [],
    stack = model.roots.map(node => ({ node, ancestors: [] as string[] })).reverse()
  while (stack.length) {
    const { node, ancestors } = stack.pop()!
    result.push({
      value: node.row[id] as string | number,
      label: `${'　'.repeat(ancestors.length)}${String(node.row[label] ?? '')}`,
      ancestors,
    })
    for (let i = node.children.length - 1; i >= 0; i--)
      stack.push({ node: node.children[i]!, ancestors: [...ancestors, node.key] })
  }
  return result
}
/** Convert existing nested tree-select contracts without changing their independent selection semantics. */
export function nestedChoices(items: TreeRecord[]): TreeChoice[] {
  const result: TreeChoice[] = [],
    seen = new Set<string>(),
    stack = items.map(row => ({ row, ancestors: [] as string[] })).reverse()
  while (stack.length) {
    const { row, ancestors } = stack.pop()!,
      key = treeKey(row.id)
    if (seen.has(key)) throw new Error('选择项存在重复或循环 ID，请联系管理员。')
    seen.add(key)
    result.push({
      value: row.id as string | number,
      label: `${'　'.repeat(ancestors.length)}${String(row.label ?? '')}`,
      ancestors,
    })
    const children = Array.isArray(row.children) ? (row.children as TreeRecord[]) : []
    for (let i = children.length - 1; i >= 0; i--)
      stack.push({ row: children[i]!, ancestors: [...ancestors, key] })
  }
  return result
}
