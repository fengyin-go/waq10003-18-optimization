import { SEED_ROWS, buildCalibrationRows, buildTsreadingRows } from './seed'
import type { DatasetProfile } from './seed'
import type { EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
const STORAGE_KEY = 'survey-station:entries'
const PROFILE_KEY = 'survey-station:dataset-profile'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function storage(): Storage | null {
  return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
}

// 当前数据档：优先 URL 上的 ?dataset=small|large（便于测试与分享链接），
// 其次上次载入时记下的选择，缺省小档。
export function currentProfile(): DatasetProfile {
  const store = storage()
  if (store && typeof window !== 'undefined') {
    const param = new URLSearchParams(window.location.search).get('dataset')
    if (param === 'small' || param === 'large') return param
    const stored = store.getItem(PROFILE_KEY)
    if (stored === 'small' || stored === 'large') return stored
  }
  return 'small'
}

function seedFor(profile: DatasetProfile): Record<string, EntryRow[]> {
  return {
    ...clone(SEED_ROWS),
    calibration: buildCalibrationRows(profile),
    tsreading: buildTsreadingRows(),
  }
}

function persistAll(rows: Record<string, EntryRow[]>, profile: DatasetProfile): void {
  const store = storage()
  if (store) {
    store.setItem(PROFILE_KEY, profile)
    store.setItem(STORAGE_KEY, JSON.stringify(rows))
  }
}

function readStorage(): Record<string, EntryRow[]> {
  const profile = currentProfile()
  const fallback = seedFor(profile)
  const store = storage()
  if (!store) {
    return fallback
  }
  const raw = store.getItem(STORAGE_KEY)
  const storedProfile = store.getItem(PROFILE_KEY)
  // 首次打开，或 URL/上次选择的数据档与已存数据不一致：整档重新播种，
  // 保证两档下有关记录的编号、项目、确认状态完全一致。
  if (!raw || storedProfile !== profile) {
    persistAll(fallback, profile)
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, EntryRow[]>
    return { ...fallback, ...parsed }
  } catch {
    persistAll(fallback, profile)
    return fallback
  }
}

let cache: Record<string, EntryRow[]> | null = null

export function allRows(): Record<string, EntryRow[]> {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

export function saveRows(key: string, rows: EntryRow[]): void {
  const next = { ...allRows(), [key]: rows }
  cache = next
  const store = storage()
  if (store) {
    store.setItem(STORAGE_KEY, JSON.stringify(next))
  }
}

export function resetRows(key: string): EntryRow[] {
  const profile = currentProfile()
  const rows = clone(seedFor(profile)[key] ?? [])
  saveRows(key, rows)
  return rows
}

// 载入指定数据档：整档重置为该档的播种数据（小档 24 条校准 / 大档 6000 条）。
export function applyDatasetProfile(profile: DatasetProfile): void {
  const rows = seedFor(profile)
  cache = rows
  persistAll(rows, profile)
}

export function storageKey(): string {
  return STORAGE_KEY
}
