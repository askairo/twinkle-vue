<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Search, X } from '@lucide/vue'
import { personsApi, type PersonCandidate } from '../api/persons'
import {
  PERSON_PICKER_MAX,
  applyPick,
  canAddMore,
  displayLabel,
  mergeResolved,
  normalizeAccounts,
  removeAccount,
  type SelectedPerson,
} from './personPicker'

const props = withDefaults(
  defineProps<{
    modelValue?: string[]
    multiple?: boolean
    disabled?: boolean
    max?: number
    label?: string
    placeholder?: string
  }>(),
  {
    modelValue: () => [],
    multiple: true,
    disabled: false,
    max: PERSON_PICKER_MAX,
    label: '选人',
    placeholder: '搜索账号或显示名',
  },
)
const emit = defineEmits<{ 'update:modelValue': [string[]] }>()

const keyword = ref('')
const results = ref<PersonCandidate[]>([])
const searching = ref(false)
const searchError = ref('')
const selectedMeta = ref<SelectedPerson[]>([])
const limitHint = ref(false)
let searchController: AbortController | undefined
let resolveController: AbortController | undefined
let searchTimer: ReturnType<typeof setTimeout> | undefined

const accounts = computed(() => normalizeAccounts(props.modelValue, props.max))
const selected = computed(() => {
  const byName = new Map(selectedMeta.value.map(row => [row.userName, row]))
  return accounts.value.map(
    userName => byName.get(userName) || { userName, nickName: userName, inactive: false },
  )
})
const atLimit = computed(() => props.multiple && !canAddMore(accounts.value.length, props.max))

watch(
  accounts,
  names => {
    void refreshResolved(names)
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  searchController?.abort()
  resolveController?.abort()
  if (searchTimer) clearTimeout(searchTimer)
})

async function refreshResolved(names: string[]) {
  resolveController?.abort()
  if (!names.length) {
    selectedMeta.value = []
    return
  }
  const current = new AbortController()
  resolveController = current
  try {
    const rows = await personsApi.resolve(names, current.signal)
    if (current.signal.aborted) return
    selectedMeta.value = mergeResolved(names, rows)
  } catch {
    if (!current.signal.aborted) selectedMeta.value = mergeResolved(names, [])
  }
}

function scheduleSearch() {
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => void runSearch(), 220)
}

async function runSearch() {
  if (props.disabled) return
  searchController?.abort()
  const current = new AbortController()
  searchController = current
  searching.value = true
  searchError.value = ''
  try {
    results.value = await personsApi.search(
      { keyword: keyword.value.trim() || undefined, limit: 20 },
      current.signal,
    )
  } catch (cause) {
    if (!current.signal.aborted) {
      results.value = []
      searchError.value = cause instanceof Error ? cause.message : '搜索失败'
    }
  } finally {
    if (searchController === current) searching.value = false
  }
}

function pick(row: PersonCandidate) {
  if (props.disabled) return
  const { next, limited } = applyPick(accounts.value, row, props.multiple, props.max)
  limitHint.value = limited
  if (limited) return
  selectedMeta.value = mergeResolved(next, [
    ...selectedMeta.value
      .filter(item => !item.inactive)
      .map(item => ({
        userId: item.userId ?? '',
        userName: item.userName,
        nickName: item.nickName,
      })),
    row,
  ])
  emit('update:modelValue', next)
  if (!props.multiple) {
    keyword.value = ''
    results.value = []
  }
}

function drop(userName: string) {
  if (props.disabled) return
  limitHint.value = false
  const next = removeAccount(accounts.value, userName)
  selectedMeta.value = selectedMeta.value.filter(row => row.userName !== userName)
  emit('update:modelValue', next)
}

function openSearch() {
  if (!results.value.length && !searching.value) void runSearch()
}
</script>
<template>
  <div class="person-picker" :aria-disabled="disabled || undefined">
    <div v-if="selected.length" class="person-picker-selected" :aria-label="`${label}已选`">
      <button
        v-for="person in selected"
        :key="person.userName"
        type="button"
        class="person-chip"
        :class="{ inactive: person.inactive }"
        :disabled="disabled"
        :title="person.inactive ? '账号已停用或不可用' : person.userName"
        @click="drop(person.userName)"
      >
        <span>{{ displayLabel(person) }}</span>
        <X :size="12" aria-hidden="true" />
      </button>
    </div>
    <p v-if="limitHint || atLimit" class="person-picker-hint" role="status">
      最多选择 {{ max }} 人；提交仍由服务端校验。
    </p>
    <label class="person-picker-search">
      <span class="sr-only">{{ label }}搜索</span>
      <Search class="person-picker-icon" :size="15" aria-hidden="true" />
      <input
        v-model="keyword"
        class="field"
        type="search"
        :placeholder="placeholder"
        :disabled="disabled || (multiple && atLimit)"
        maxlength="64"
        autocomplete="off"
        @input="scheduleSearch"
        @focus="openSearch"
      />
    </label>
    <p v-if="searchError" role="alert" class="person-picker-error">{{ searchError }}</p>
    <ul
      v-else-if="results.length"
      class="person-picker-results"
      role="listbox"
      :aria-label="`${label}搜索结果`"
    >
      <li v-for="row in results" :key="String(row.userId)">
        <button
          type="button"
          class="person-result"
          :disabled="disabled || (multiple && atLimit && !accounts.includes(row.userName))"
          @click="pick(row)"
        >
          <strong>{{ row.nickName || row.userName }}</strong>
          <span>{{ row.userName }}</span>
        </button>
      </li>
    </ul>
    <p v-else-if="searching" class="person-picker-hint" role="status">正在搜索…</p>
    <p v-else-if="keyword.trim()" class="person-picker-hint">没有匹配的启用账号</p>
  </div>
</template>
<style scoped>
.person-picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.person-picker-selected {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.person-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 12px;
}
.person-chip.inactive {
  color: var(--danger, #b91c1c);
  border-color: color-mix(in srgb, var(--danger, #b91c1c) 35%, var(--line));
  background: color-mix(in srgb, var(--danger, #b91c1c) 8%, var(--surface));
}
.person-picker-search {
  position: relative;
  display: block;
}
.person-picker-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--ink-muted);
  pointer-events: none;
}
.person-picker-search .field {
  padding-left: 34px;
}
.person-picker-results {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 180px;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: var(--control-radius, 10px);
  background: var(--surface);
}
.person-result {
  width: 100%;
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  text-align: left;
  font-size: 13px;
}
.person-result:hover,
.person-result:focus-visible {
  background: color-mix(in srgb, var(--primary, #4f46e5) 8%, transparent);
}
.person-result span {
  color: var(--ink-muted);
}
.person-picker-hint {
  margin: 0;
  font-size: 12px;
  color: var(--ink-muted);
  line-height: 1.5;
}
.person-picker-error {
  margin: 0;
  font-size: 12px;
  color: var(--danger, #b91c1c);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
