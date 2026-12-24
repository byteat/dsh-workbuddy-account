/**
 * Full-export settings collection, validation and category metadata.
 *
 * The credential transfer file stays interoperable with sibling tools (a JSON
 * array of snake_case records, or `{"accounts": [...]}`). A full export adds a
 * `settings` section alongside `accounts`, holding every persistable setting of
 * this plugin: shared Host keys, per-region slots, each region's account
 * selection, both unified check-in engines' sanitized state, and optionally the
 * device salt (which is sensitive and labelled as such in the UI).
 *
 * Nothing here writes to disk or to the Host settings service: collection and
 * validation are pure so they can be unit-tested without a Host.
 *
 * @module dsh-workbuddy-account/transfer-settings
 */

import { isDeviceSalt } from './device-id.ts'
import type { TransferSettingsDocument } from './status-paths.ts'

/** Allowlisted Host top-level keys and their expected JSON types. */
export const SHARED_SETTING_TYPES: Readonly<Record<string, 'boolean' | 'number' | 'string' | 'array' | 'object'>> = Object.freeze({
  cliBridge: 'object',
  webSearch: 'object',
  sidebarPanel: 'boolean',
  channelPerturbation: 'string',
  usageIdentity: 'boolean',
  stableConversationId: 'boolean',
  sessionConversationId: 'boolean',
  wireProfile: 'string',
  pollIntervalMs: 'number',
  deviceSdkEnabled: 'boolean',
  deviceToken: 'object',
  keepPromptLast: 'boolean',
  extraInjectedPrefixes: 'array',
  dropForeignThinking: 'boolean',
  dropAllThinking: 'boolean',
  trustedHosts: 'array',
  sessionTitle: 'object',
  channelRejectContinue: 'object',
  imageRequestBudgetMiB: 'number',
  runtimeSkillGuides: 'boolean',
})

export const REGION_KEYS = ['cn', 'global'] as const
export type RegionKey = typeof REGION_KEYS[number]

/** UI-facing category ids for the export/import dialogs. */
export const SETTINGS_CATEGORY_KEYS = Object.freeze(['shared', 'regions', 'accounts', 'checkin', 'deviceSalt'] as const)

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Unwrap a DSH 0.1.7 volatile `{get(): T}` reference if one is present. */
function unwrapVolatile(value: unknown): unknown {
  let current = value
  for (let depth = 0; depth < 4; depth += 1) {
    if (isRecord(current) && typeof current['get'] === 'function' && Object.keys(current).length <= 2) {
      try { current = (current['get'] as () => unknown)() } catch { return value }
      continue
    }
    break
  }
  return current
}

function matchesType(value: unknown, type: 'boolean' | 'number' | 'string' | 'array' | 'object'): boolean {
  if (type === 'array') return Array.isArray(value)
  if (type === 'object') return isRecord(value)
  return typeof value === type
}

/**
 * Strip identity-bearing fields from one check-in engine state document.
 *
 * Cache keys are account ids (derived hashes), not raw uid/nickname, and the
 * include/exclude account-id lists refer to those same hashes. The `name` and
 * `lastError` fields inside cache entries are the ones that can carry a
 * nickname or upstream text, so they are dropped before the state is written
 * into the (sensitive but structured) export file.
 */
export function sanitizeCheckinState(raw: unknown): Record<string, unknown> | undefined {
  const value = unwrapVolatile(raw)
  if (!isRecord(value)) return undefined
  const out: Record<string, unknown> = {}
  for (const key of ['version', 'settings', 'dailyTarget', 'lastRun', 'history']) {
    if (value[key] !== undefined) out[key] = value[key]
  }
  const cache = value['cache']
  if (isRecord(cache)) {
    const safeCache: Record<string, unknown> = {}
    for (const [id, entry] of Object.entries(cache)) {
      if (!isRecord(entry)) continue
      const { name: _n, uid: _u, nickname: _nk, lastError: _e, ...rest } = entry
      safeCache[id] = rest
    }
    out['cache'] = safeCache
  }
  return out
}

function categoriesOf(settings: TransferSettingsDocument): string[] {
  const categories: string[] = []
  if (settings.shared && Object.keys(settings.shared).length > 0) categories.push('shared')
  if (settings.regions && Object.keys(settings.regions).length > 0) categories.push('regions')
  if (settings.accounts && Object.keys(settings.accounts).length > 0) categories.push('accounts')
  if (settings.checkin && Object.keys(settings.checkin).length > 0) categories.push('checkin')
  if (settings.deviceSalt !== undefined) categories.push('deviceSalt')
  return categories
}

/** Collect the settings section of a full export from live Host state. */
export function collectTransferSettings(input: {
  config?: unknown
  checkinStates?: Partial<Record<RegionKey, unknown>>
  deviceSalt?: unknown
}): TransferSettingsDocument {
  const config = isRecord(input.config) ? input.config : {}
  const shared: Record<string, unknown> = {}
  for (const key of Object.keys(SHARED_SETTING_TYPES)) {
    const value = unwrapVolatile(config[key])
    if (value !== undefined) shared[key] = value
  }
  const regionsRaw = unwrapVolatile(config['regions'])
  const regions: Partial<Record<RegionKey, Record<string, unknown>>> = {}
  if (isRecord(regionsRaw)) {
    for (const region of REGION_KEYS) {
      const slot = unwrapVolatile(regionsRaw[region])
      if (isRecord(slot)) regions[region] = slot
    }
  }
  const accountsRaw = unwrapVolatile(config['accounts'])
  const accounts: Partial<Record<RegionKey, string>> = {}
  if (isRecord(accountsRaw)) {
    for (const region of REGION_KEYS) {
      const id = accountsRaw[region]
      if (typeof id === 'string' && id !== '') accounts[region] = id
    }
  }
  const checkin: Partial<Record<RegionKey, Record<string, unknown>>> = {}
  for (const region of REGION_KEYS) {
    const state = sanitizeCheckinState(input.checkinStates?.[region])
    if (state !== undefined) checkin[region] = state
  }
  let deviceSalt: TransferSettingsDocument['deviceSalt']
  const salt = unwrapVolatile(input.deviceSalt)
  if (isRecord(salt) && salt['version'] === 1 && typeof salt['salt'] === 'string' && isDeviceSalt(salt['salt'])) {
    deviceSalt = {
      version: 1,
      salt: salt['salt'],
      ...typeof salt['createdAt'] === 'string' ? { createdAt: salt['createdAt'] } : {},
    }
  }
  const doc: TransferSettingsDocument = { version: 1, shared, regions, accounts, checkin, ...deviceSalt === undefined ? {} : { deviceSalt } }
  doc.categories = categoriesOf(doc)
  return doc
}

export interface ValidatedTransferSettings {
  settings?: TransferSettingsDocument
  errors: string[]
}

/**
 * Validate an imported `settings` section against the allowlist.
 *
 * Unknown keys are ignored (never written back), wrong types are reported as
 * errors and skipped individually so one bad key cannot abort the rest.
 */
export function validateTransferSettings(raw: unknown): ValidatedTransferSettings {
  if (!isRecord(raw)) return { errors: ['settings must be an object'] }
  const errors: string[] = []
  const shared: Record<string, unknown> = {}
  if (raw['shared'] !== undefined) {
    if (!isRecord(raw['shared'])) errors.push('settings.shared must be an object')
    else for (const [key, value] of Object.entries(raw['shared'])) {
      const expected = SHARED_SETTING_TYPES[key]
      if (expected === undefined) continue
      if (!matchesType(value, expected)) {
        errors.push(`shared.${key} expected ${expected}, ignored`)
        continue
      }
      shared[key] = value
    }
  }
  const regions: Partial<Record<RegionKey, Record<string, unknown>>> = {}
  if (raw['regions'] !== undefined) {
    if (!isRecord(raw['regions'])) errors.push('settings.regions must be an object')
    else for (const region of REGION_KEYS) {
      const slot = raw['regions'][region]
      if (slot === undefined) continue
      if (!isRecord(slot)) {
        errors.push(`regions.${region} must be an object, ignored`)
        continue
      }
      regions[region] = slot
    }
  }
  const accounts: Partial<Record<RegionKey, string>> = {}
  if (raw['accounts'] !== undefined) {
    if (!isRecord(raw['accounts'])) errors.push('settings.accounts must be an object')
    else for (const region of REGION_KEYS) {
      const id = raw['accounts'][region]
      if (id === undefined) continue
      if (typeof id !== 'string') {
        errors.push(`accounts.${region} must be a string, ignored`)
        continue
      }
      accounts[region] = id
    }
  }
  const checkin: Partial<Record<RegionKey, Record<string, unknown>>> = {}
  if (raw['checkin'] !== undefined) {
    if (!isRecord(raw['checkin'])) errors.push('settings.checkin must be an object')
    else for (const region of REGION_KEYS) {
      const state = raw['checkin'][region]
      if (state === undefined) continue
      const sanitized = sanitizeCheckinState(state)
      if (sanitized === undefined) errors.push(`checkin.${region} must be an object, ignored`)
      else checkin[region] = sanitized
    }
  }
  let deviceSalt: TransferSettingsDocument['deviceSalt']
  if (raw['deviceSalt'] !== undefined) {
    const salt = raw['deviceSalt']
    if (isRecord(salt) && salt['version'] === 1 && typeof salt['salt'] === 'string' && isDeviceSalt(salt['salt'])) {
      deviceSalt = {
        version: 1,
        salt: salt['salt'],
        ...typeof salt['createdAt'] === 'string' ? { createdAt: salt['createdAt'] } : {},
      }
    } else {
      errors.push('settings.deviceSalt is invalid, ignored')
    }
  }
  const doc: TransferSettingsDocument = {
    version: 1,
    shared,
    regions,
    accounts,
    checkin,
    ...deviceSalt === undefined ? {} : { deviceSalt },
  }
  doc.categories = categoriesOf(doc)
  return { settings: doc, errors }
}
