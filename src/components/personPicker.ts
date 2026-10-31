import type { PersonCandidate } from '../api/persons'

export const PERSON_PICKER_MAX = 30

export interface SelectedPerson {
  userName: string
  nickName: string
  userId?: number | string
  inactive: boolean
}

/** 规范化账号列表：去空白、去重、保序，截断到 max。 */
export function normalizeAccounts(values: string[] | undefined, max = PERSON_PICKER_MAX): string[] {
  if (!values?.length) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of values) {
    const name = (raw || '').trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    out.push(name)
    if (out.length >= max) break
  }
  return out
}

/** 合并已选账号与 resolve 命中：未命中标 inactive。 */
export function mergeResolved(accounts: string[], resolved: PersonCandidate[]): SelectedPerson[] {
  const byName = new Map(resolved.map(row => [row.userName, row]))
  return normalizeAccounts(accounts).map(userName => {
    const hit = byName.get(userName)
    if (hit)
      return {
        userName: hit.userName,
        nickName: hit.nickName || hit.userName,
        userId: hit.userId,
        inactive: false,
      }
    return { userName, nickName: userName, inactive: true }
  })
}

/** 是否可再选一人；权威容量仍在后端。 */
export function canAddMore(selectedCount: number, max = PERSON_PICKER_MAX): boolean {
  return selectedCount < max
}

/** 单选替换；多选追加（已存在则忽略）；达上限返回原列表。 */
export function applyPick(
  current: string[],
  candidate: Pick<PersonCandidate, 'userName'>,
  multiple: boolean,
  max = PERSON_PICKER_MAX,
): { next: string[]; limited: boolean } {
  const name = candidate.userName.trim()
  if (!name) return { next: current, limited: false }
  if (!multiple) return { next: [name], limited: false }
  const existing = normalizeAccounts(current, max)
  if (existing.includes(name)) return { next: existing, limited: false }
  if (existing.length >= max) return { next: existing, limited: true }
  return { next: [...existing, name], limited: false }
}

export function removeAccount(current: string[], userName: string): string[] {
  return normalizeAccounts(current).filter(name => name !== userName)
}

/** 展示文案：显示名优先，账号次之；失效加标记。 */
export function displayLabel(person: SelectedPerson): string {
  const base =
    person.nickName && person.nickName !== person.userName
      ? `${person.nickName}（${person.userName}）`
      : person.userName
  return person.inactive ? `${base}·失效` : base
}
