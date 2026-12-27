/**
 * International (global) WorkBuddy daily check-in.
 *
 * Merged from `workbuddy-global-checkin` 1.3.1 into `dsh-workbuddy-account`.
 * What this module deliberately DOES NOT duplicate:
 *   - credential vault parsing: uses `WorkBuddyCredentialStore` (read-only);
 *   - device salt / device ids: `WorkBuddyUpstreamClient` uses the host's
 *     `.workbuddy-device.json` and `resolveWireIdentity`;
 *   - HTTP headers and billing envelope: `WorkBuddyUpstreamClient`;
 *   - file locking / atomic writes: `withFileLock` / `writeFileAtomic`.
 *
 * What it owns is the global check-in policy: one random local trigger per day
 * (±30 min around `checkinHour`), startup catch-up, `retryMinutes` retries after
 * failures, "already checked in → stop for today" (only refresh the balance),
 * and the secret-free state/history shown by the「WorkBuddy Ai签到」settings card.
 *
 * Write scope (aligned with upstream 5.43.1, #491/#492 / PR #493):
 *   ONLY `owner === 'plugin'` credentials (obtained through the plugin's OAuth
 *   sign-in) are listed and allowed to POST `daily-checkin`. Desktop/import
 *   credentials are read-only everywhere: no token refresh, no vault write,
 *   no desktop sign-out. When no plugin credential exists yet, the Settings
 *   page guides the user through OAuth sign-in step by step.
 *
 * @module dsh-workbuddy-account/global-checkin
 */

import { createHash } from 'node:crypto'
import { access, mkdir, readFile } from 'node:fs/promises'
import { constants as fsConstants } from 'node:fs'
import { join } from 'node:path'
import { credentialOwnerOf, workbuddyVaultDir } from './auth.ts'
import type { WorkBuddyCredentialStore } from './auth.ts'
import { isRenewableCredentialOwner, type WorkBuddyCredentialOwner } from './credential-owner.ts'
import type { WorkBuddyRegion } from './upstream.ts'
import { WORKBUDDY_ACCOUNT_VERSION } from './version.ts'
import { resolveDshHome, withFileLock, writeFileAtomic } from './host-peers.ts'
import { knownRegionOf } from './upstream.ts'
import type {
  WorkBuddyCheckinClaim,
  WorkBuddyCheckinStatus,
  WorkBuddyCredits,
  WorkBuddyUpstreamClient,
} from './upstream.ts'

/** Stable id of the merged plugin. */
export const PLUGIN_ID = 'dsh-workbuddy-account'
/** Version of the merged global check-in state document. */
export const STATE_VERSION = 2
/** Jitter half-window in minutes around `checkinHour:00`. */
export const CHECKIN_JITTER_MINUTES = 30
/** Maximum number of runs kept in history. */
export const HISTORY_LIMIT = 60
/** Tolerance before an access token is treated as expired. */
export const TOKEN_EXPIRY_SKEW_MS = 60_000
/** Default scheduler tick, in ms. */
export const DEFAULT_TICK_MS = 30_000
/** Default startup catch-up delay, in ms. */
export const DEFAULT_STARTUP_DELAY_MS = 4_000

export interface GlobalCheckinSettings {
  autoCheckin: boolean
  checkinHour: number
  retryMinutes: number
  minSpacingMs: number
  includeAccountIds: string[]
  excludeAccountIds: string[]
}

export const DEFAULT_GLOBAL_CHECKIN_SETTINGS: Readonly<GlobalCheckinSettings> = Object.freeze({
  autoCheckin: true,
  checkinHour: 8,
  retryMinutes: 30,
  minSpacingMs: 600,
  includeAccountIds: [],
  excludeAccountIds: [],
})

export interface GlobalCheckinAccount {
  id: string
  name: string
  owner: WorkBuddyCredentialOwner
  domain: string
  expiresAtMs: number
  uid: string
}

export interface GlobalCheckinCacheEntry {
  active?: boolean
  todayCheckedIn?: boolean
  checkedDay?: string
  dailyCredit?: number
  todayCredit?: number
  totalCredits?: number
  availableCredits?: number | null
  balanceAtMs?: number
  cumulativeDays?: number
  streakDays?: number
  bonusCredit?: number
  milestones?: readonly { days: number, credit: number, claimed: boolean }[]
  checkedAtMs?: number
  lastClaimAtMs?: number
  lastClaimCredit?: number
  lastError?: string
  authExpired?: boolean
  name?: string
}

export interface GlobalCheckinRow {
  accountId: string
  accountName: string
  status: 'claimed' | 'already' | 'skipped' | 'failed' | 'ok'
  atMs: number
  credit?: number
  todayCredit?: number
  totalCredits?: number
  availableCredits?: number
  streakDays?: number
  cumulativeDays?: number
  code?: string
  message?: string
  statusData?: WorkBuddyCheckinStatus
  balanceOnly?: boolean
}

export interface GlobalCheckinSummary {
  total: number
  claimed: number
  already: number
  failed: number
  skipped: number
  ok: number
  creditsGained: number
  todayCredits: number
  totalCredits: number
  availableCredits: number
  availableCreditsKnown: number
}

export interface GlobalCheckinRun {
  day?: string
  atMs: number
  trigger: string
  scope: 'account' | 'all' | 'refresh'
  accountCount: number
  summary: GlobalCheckinSummary
  rows: GlobalCheckinRow[]
}

export interface GlobalCheckinStateDoc {
  version: number
  settings: GlobalCheckinSettings
  cache: Record<string, GlobalCheckinCacheEntry>
  lastRun: GlobalCheckinRun | null
  dailyTarget: { day: string, hour: number, atMs: number } | null
  history: GlobalCheckinRun[]
}

export interface GlobalCheckinAccountView {
  id: string
  name: string
  owner: WorkBuddyCredentialOwner
  domain: string
  expiresAtMs: number
  needsRelogin: boolean
  status: 'checked' | 'auth' | 'error' | 'pending' | 'unknown'
  cached: {
    active: boolean
    todayCheckedIn: boolean
    dailyCredit: number
    todayCredit: number
    totalCredits: number
    availableCredits: number | null
    balanceAtMs: number
    cumulativeDays: number
    streakDays: number
    bonusCredit: number
    milestones: readonly { days: number, credit: number, claimed: boolean }[]
    checkedAtMs: number
    lastClaimAtMs: number
    lastClaimCredit: number
    lastError: string
    authExpired: boolean
  } | null
}

export interface GlobalCheckinSnapshot {
  region: WorkBuddyRegion
  plugin: { id: string, version: string }
  source: {
    kind: string
    vaultDir: string
    exists: boolean
    accountCount: number
    vaultAccountCount: number
    readErrors: number
  }
  settings: GlobalCheckinSettings
  scheduler: {
    autoCheckin: boolean
    checkinHour: number
    retryMinutes: number
    randomTargetAtMs: number
    running: boolean
    schedulerStarted: boolean
    lastTickAtMs: number
    nextRunAtMs: number | null
    reason: string
  }
  summary: {
    total: number
    checkedIn: number
    pending: number
    failed: number
    todayCredits: number
    totalCredits: number
    availableCredits: number
    availableCreditsKnown: number
    lastRunAtMs: number
    lastRunDay: string
  }
  accounts: GlobalCheckinAccountView[]
  lastRun: GlobalCheckinRun | null
  history: GlobalCheckinRun[]
  serverNowMs: number
}

export class GlobalCheckinError extends Error {
  constructor(readonly code: string, message: string, readonly status?: number) {
    super(message)
    this.name = 'GlobalCheckinError'
  }
}

/** Remove anything resembling a token before a message reaches logs, state or UI. */
export function redact(text: unknown, limit = 300): string {
  return String(text ?? '')
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/gu, '[redacted-token]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/giu, 'Bearer [redacted]')
    .replace(/((?:access_token|refresh_token|token|authorization|state)=)[^&\s"']+/giu, '$1[redacted]')
    .replace(/[\r\n\t]+/gu, ' ')
    .trim()
    .slice(0, limit)
}

export function localDayKey(ms: number): string {
  const date = new Date(ms)
  const y = String(date.getFullYear()).padStart(4, '0')
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * One deterministic random trigger instant for a local day, centred on
 * `hour:00` with a ±30 min offset derived from the local day, hour and device
 * salt, and clamped inside the day.
 */
export function randomCheckinTargetFor(ms: number, hour: number, salt = PLUGIN_ID): number {
  const date = new Date(ms)
  const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0).getTime()
  const nextDayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 0, 0, 0, 0).getTime()
  const center = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, 0, 0, 0).getTime()
  const key = `${PLUGIN_ID}/checkin-target/v1\0${String(salt)}\0${localDayKey(dayStart)}\0${hour}`
  const digest = createHash('sha256').update(key, 'utf8').digest()
  const ratio = digest.readUInt32BE(0) / 0xFFFFFFFF
  const offsetMs = Math.round((ratio * 2 - 1) * CHECKIN_JITTER_MINUTES * 60_000)
  return Math.min(Math.max(center + offsetMs, dayStart), nextDayStart - 1)
}

export interface SchedulerDecision {
  action: 'idle' | 'run'
  reason: string
  nextRunAtMs: number | null
}

/** Pure daily scheduler decision: run once due, retry on failures, stop when clean. */
export function decideScheduler(
  nowMs: number,
  settings: GlobalCheckinSettings,
  lastRun: GlobalCheckinRun | null,
  accountCount: number,
  targetAtMs?: number | null,
  salt = PLUGIN_ID,
): SchedulerDecision {
  if (!settings.autoCheckin) return { action: 'idle', reason: 'auto-off', nextRunAtMs: null }
  const target = Number.isFinite(targetAtMs) && (targetAtMs ?? 0) > 0
    ? (targetAtMs as number)
    : randomCheckinTargetFor(nowMs, settings.checkinHour, salt)
  if (nowMs < target) return { action: 'idle', reason: 'before-window', nextRunAtMs: target }
  const date = new Date(nowMs)
  const nextDay = randomCheckinTargetFor(
    new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 12, 0, 0, 0).getTime(),
    settings.checkinHour,
    salt,
  )
  if (accountCount === 0) return { action: 'idle', reason: 'no-accounts', nextRunAtMs: nextDay }
  const day = localDayKey(nowMs)
  if (lastRun && lastRun.day === day) {
    const clean = (Number(lastRun.summary?.failed) || 0) === 0
    const sameRoster = Number(lastRun.accountCount) === accountCount
    if (clean && sameRoster) return { action: 'idle', reason: 'done-today', nextRunAtMs: nextDay }
    if (clean && !sameRoster) return { action: 'run', reason: 'accounts-changed', nextRunAtMs: nowMs }
    const retryAt = (Number(lastRun.atMs) || 0) + Math.max(1, Number(settings.retryMinutes) || 30) * 60_000
    if (nowMs < retryAt) return { action: 'idle', reason: 'retry-wait', nextRunAtMs: retryAt }
    return { action: 'run', reason: 'retry', nextRunAtMs: nowMs }
  }
  return { action: 'run', reason: 'scheduled', nextRunAtMs: nowMs }
}

/** Validate and normalize a settings patch; returns errors instead of throwing. */
export function normalizeSettings(
  patch: unknown,
  base: GlobalCheckinSettings = DEFAULT_GLOBAL_CHECKIN_SETTINGS as GlobalCheckinSettings,
): { ok: boolean, value: GlobalCheckinSettings, errors: string[] } {
  const errors: string[] = []
  const next: GlobalCheckinSettings = {
    ...DEFAULT_GLOBAL_CHECKIN_SETTINGS,
    ...base,
    includeAccountIds: [...base.includeAccountIds],
    excludeAccountIds: [...base.excludeAccountIds],
  }
  // Drop the retired v5.44–5.48 desktop exception from persisted state; old
  // profiles keep loading without carrying a dead switch.
  delete (next as unknown as Record<string, unknown>)['allowDesktopGlobalCheckin']
  if (patch === undefined || patch === null) return { ok: true, value: next, errors }
  if (typeof patch !== 'object' || Array.isArray(patch)) {
    return { ok: false, value: next, errors: ['设置必须是对象'] }
  }
  const input = patch as Record<string, unknown>
  const allowed = new Set(Object.keys(DEFAULT_GLOBAL_CHECKIN_SETTINGS))
  allowed.add('allowDesktopGlobalCheckin') // retired key, ignored for backward compatibility
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) errors.push(`未知设置项：${key}`)
  }
  if ('autoCheckin' in input) {
    if (typeof input['autoCheckin'] !== 'boolean') errors.push('autoCheckin 必须是布尔值')
    else next.autoCheckin = input['autoCheckin']
  }
  // `allowDesktopGlobalCheckin` was removed: ignore it in old patches so a
  // stale client never breaks the settings write.
  const intRange = (key: 'checkinHour' | 'retryMinutes' | 'minSpacingMs', min: number, max: number): void => {
    if (!(key in input)) return
    const value = Number(input[key])
    if (!Number.isInteger(value) || value < min || value > max) errors.push(`${key} 必须是 ${min}–${max} 的整数`)
    else next[key] = value
  }
  intRange('checkinHour', 0, 23)
  intRange('retryMinutes', 5, 720)
  intRange('minSpacingMs', 300, 5000)
  for (const key of ['includeAccountIds', 'excludeAccountIds'] as const) {
    if (!(key in input)) continue
    const raw = input[key]
    if (!Array.isArray(raw) || raw.some(item => typeof item !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(item))) {
      errors.push(`${key} 必须是账号 ID 字符串数组`)
      continue
    }
    next[key] = [...new Set(raw as string[])].slice(0, 200)
  }
  return { ok: errors.length === 0, value: errors.length === 0 ? next : next, errors }
}

/** Filter vault accounts by include/exclude settings. */
export function selectAccounts<T extends { id: string }>(accounts: readonly T[], settings: GlobalCheckinSettings): T[] {
  const include = new Set(settings.includeAccountIds)
  const exclude = new Set(settings.excludeAccountIds)
  return accounts.filter(account => {
    if (include.size > 0 && !include.has(account.id)) return false
    if (exclude.has(account.id)) return false
    return true
  })
}

/** Fold account rows into the summary shown by the settings card / tool. */
export function summarizeRows(rows: readonly GlobalCheckinRow[]): GlobalCheckinSummary {
  const summary: Required<GlobalCheckinSummary> = {
    total: rows.length,
    claimed: 0,
    already: 0,
    failed: 0,
    skipped: 0,
    ok: 0,
    creditsGained: 0,
    todayCredits: 0,
    totalCredits: 0,
    availableCredits: 0,
    availableCreditsKnown: 0,
  }
  for (const row of rows) {
    if (row.status === 'claimed') {
      summary.claimed += 1
      summary.creditsGained += Number(row.credit) || 0
    } else if (row.status === 'already') summary.already += 1
    else if (row.status === 'failed') summary.failed += 1
    else if (row.status === 'skipped') summary.skipped += 1
    else if (row.status === 'ok') summary.ok += 1
    if (row.status === 'claimed' || row.status === 'already') {
      summary.todayCredits += Number(row.todayCredit) || 0
      summary.totalCredits += Number(row.totalCredits) || 0
    }
    if (typeof row.availableCredits === 'number' && Number.isFinite(row.availableCredits)) {
      summary.availableCredits += row.availableCredits
      summary.availableCreditsKnown += 1
    }
  }
  summary.creditsGained = Math.round(summary.creditsGained * 100) / 100
  summary.todayCredits = Math.round(summary.todayCredits * 100) / 100
  summary.totalCredits = Math.round(summary.totalCredits * 100) / 100
  summary.availableCredits = Math.round(summary.availableCredits * 100) / 100
  return summary
}

/** Checked in on the local day described by `dayKey` according to cache. */
export function checkedOnDay(cached: GlobalCheckinCacheEntry | undefined, dayKey: string): boolean {
  if (!cached || cached.todayCheckedIn !== true) return false
  if (typeof cached.checkedDay === 'string' && cached.checkedDay !== '') return cached.checkedDay === dayKey
  return localDayKey(Number(cached.checkedAtMs) || 0) === dayKey
}

export function spacingFor(accountId: string, minSpacingMs: number): number {
  const digest = createHash('sha256').update(String(accountId), 'utf8').digest()
  return Math.max(0, minSpacingMs) + (digest[0] ?? 0) % 200
}

function emptyState(settings: GlobalCheckinSettings): GlobalCheckinStateDoc {
  return {
    version: STATE_VERSION,
    settings: { ...settings, includeAccountIds: [...settings.includeAccountIds], excludeAccountIds: [...settings.excludeAccountIds] },
    cache: {},
    lastRun: null,
    dailyTarget: null,
    history: [],
  }
}

/** Where the merged plugin stores its global check-in state. */
export function resolveGlobalCheckinStateDir(dshHome = resolveDshHome(), env: NodeJS.ProcessEnv = process.env): string {
  const explicit = (env['DSH_WORKBUDDY_ACCOUNT_STATE_DIR'] ?? '').trim()
  return explicit !== '' ? explicit : join(dshHome, PLUGIN_ID)
}

/** Legacy `workbuddy-global-checkin/state.json` path, read once for migration. */
export function legacyStatePath(dshHome = resolveDshHome()): string {
  return join(dshHome, 'workbuddy-global-checkin', 'state.json')
}

/** Read state, migrating the legacy document on first run when needed. */
export async function loadGlobalCheckinState(
  stateDir: string,
  legacyPath: string | undefined = legacyStatePath(),
  fileName = 'global-checkin.json',
): Promise<GlobalCheckinStateDoc> {
  const base = emptyState(DEFAULT_GLOBAL_CHECKIN_SETTINGS as GlobalCheckinSettings)
  const path = join(stateDir, fileName)
  try {
    const doc = JSON.parse(await readFile(path, 'utf8')) as Partial<GlobalCheckinStateDoc>
    if (doc && doc.version === STATE_VERSION) return mergeState(base, doc)
  } catch {
    // missing or corrupt: fall through to legacy migration
  }
  try {
    if (legacyPath === undefined) return base
    const legacy = JSON.parse(await readFile(legacyPath, 'utf8')) as Record<string, unknown>
    if (legacy && typeof legacy === 'object' && legacy['version'] === 1) {
      const settings = normalizeSettings(legacy['settings'], base.settings).value
      const migrated = emptyState(settings)
      migrated.cache = legacy['cache'] && typeof legacy['cache'] === 'object' && !Array.isArray(legacy['cache'])
        ? legacy['cache'] as Record<string, GlobalCheckinCacheEntry>
        : {}
      migrated.lastRun = legacy['lastRun'] && typeof legacy['lastRun'] === 'object'
        ? legacy['lastRun'] as GlobalCheckinRun
        : null
      migrated.dailyTarget = legacy['dailyTarget'] && typeof legacy['dailyTarget'] === 'object'
        ? legacy['dailyTarget'] as GlobalCheckinStateDoc['dailyTarget']
        : null
      migrated.history = Array.isArray(legacy['history'])
        ? (legacy['history'] as GlobalCheckinRun[]).slice(-HISTORY_LIMIT)
        : []
      await saveGlobalCheckinState(stateDir, migrated, fileName)
      return migrated
    }
  } catch {
    // no legacy state
  }
  return base
}

function mergeState(base: GlobalCheckinStateDoc, doc: Partial<GlobalCheckinStateDoc>): GlobalCheckinStateDoc {
  const settings = normalizeSettings(doc.settings, base.settings).value
  return {
    version: STATE_VERSION,
    settings,
    cache: doc.cache && typeof doc.cache === 'object' && !Array.isArray(doc.cache) ? doc.cache : {},
    lastRun: doc.lastRun && typeof doc.lastRun === 'object' ? doc.lastRun : null,
    dailyTarget: doc.dailyTarget && typeof doc.dailyTarget === 'object' ? doc.dailyTarget : null,
    history: Array.isArray(doc.history) ? doc.history.slice(-HISTORY_LIMIT) : [],
  }
}

/** Atomic, locked write of the check-in state document. */
export async function saveGlobalCheckinState(
  stateDir: string,
  state: GlobalCheckinStateDoc,
  fileName = 'global-checkin.json',
): Promise<void> {
  const path = join(stateDir, fileName)
  await mkdir(stateDir, { recursive: true, mode: 0o700 })
  await withFileLock(path, async () => {
    await writeFileAtomic(path, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600, dirMode: 0o700 })
  })
}

function cacheFromStatus(status: WorkBuddyCheckinStatus, atMs: number): GlobalCheckinCacheEntry {
  return {
    active: status.active === true,
    todayCheckedIn: status.todayCheckedIn === true,
    checkedDay: status.todayCheckedIn === true ? localDayKey(atMs) : '',
    dailyCredit: Number(status.dailyCredit) || 0,
    todayCredit: Number(status.todayCredit) || 0,
    totalCredits: Number(status.totalCredits) || 0,
    availableCredits: null,
    balanceAtMs: 0,
    cumulativeDays: Number(status.cumulativeDays) || 0,
    streakDays: Number(status.streakDays) || 0,
    bonusCredit: Number(status.bonusCredit) || 0,
    milestones: Array.isArray(status.milestones) ? status.milestones.slice(0, 6) : [],
    checkedAtMs: atMs,
    lastError: '',
    authExpired: false,
  }
}

function rowOutcomeOf(row: GlobalCheckinRow): GlobalCheckinRow {
  const out: GlobalCheckinRow = {
    accountId: row.accountId,
    accountName: row.accountName,
    status: row.status,
    atMs: row.atMs,
  }
  for (const key of ['credit', 'todayCredit', 'totalCredits', 'availableCredits', 'streakDays', 'cumulativeDays', 'code', 'message'] as const) {
    const value = row[key]
    if (value !== undefined) Object.assign(out, { [key]: typeof value === 'string' ? redact(value) : value })
  }
  return out
}

export interface GlobalCheckinEngineDeps {
  store: WorkBuddyCredentialStore
  client: Pick<WorkBuddyUpstreamClient, 'fetchCheckinStatus' | 'claimDailyCheckin' | 'fetchCredits'>
  /** Which provider region this engine checks in; both regions use the same policy. */
  region?: WorkBuddyRegion
  stateDir?: string
  /** File name inside stateDir; defaults to `<region>-checkin.json`. */
  stateFile?: string
  legacyStatePath?: string
  salt?: string
  now?: () => number
  wait?: (ms: number) => Promise<void>
  tickMs?: number
  startupDelayMs?: number
  version?: string
  logger?: { info?(message: string): void, warn?(message: string): void }
  /** Called after settings change so the host can re-arm its shared scheduler. */
  onSettingsUpdated?: () => void
  /** Called after a manual credit refresh so the Host can update visible pool probe times. */
  onBalanceRefreshed?: (run: GlobalCheckinRun) => void | Promise<void>
}

export interface GlobalCheckinEngine {
  getState(): Promise<GlobalCheckinSnapshot>
  updateSettings(patch: unknown): Promise<GlobalCheckinSettings>
  /** Clear persisted run history (`state.history = []` on disk), without touching cache/settings. */
  clearHistory(): Promise<{ ok: true }>
  runCheckin(input?: { accountId?: string | undefined, accountIds?: readonly string[] | undefined, trigger?: string }): Promise<{ ok: boolean, busy?: boolean, code?: string, error?: string, run?: GlobalCheckinRun }>
  refreshStatuses(input?: { accountId?: string | undefined, freshWindowMs?: number | undefined }): Promise<{ ok: boolean, busy?: boolean, code?: string, error?: string, run?: GlobalCheckinRun }>
  /** Fold credit balances already read by /usage into persisted cache, without any upstream call. */
  syncBalances(entries: readonly GlobalCheckinObservedBalance[]): Promise<{ updated: number }>
  tick(): Promise<SchedulerDecision | null>
  startScheduler(): void
  stopScheduler(): void
  doctor(): Promise<Record<string, unknown>>
  shouldSchedule(): Promise<boolean>
  getStatePath(): string
  getStateDir(): string
  _state(): GlobalCheckinStateDoc
  /** Replace the in-memory state (used by full-export restore) and persist it. */
  restoreState(doc: GlobalCheckinStateDoc): Promise<void>
}

/** A balance observed elsewhere on the same Host (e.g. `/usage` credits read). */
export interface GlobalCheckinObservedBalance {
  accountId: string
  availableCredits: number
  atMs?: number
}

/**
 * Create the global check-in engine. Pure Node plus injected upstream store and
 * client — no Cordis imports — so the rules can be unit-tested without a host.
 */
export function createGlobalCheckinEngine(deps: GlobalCheckinEngineDeps): GlobalCheckinEngine {
  const region: WorkBuddyRegion = deps.region ?? 'global'
  const stateDir = deps.stateDir ?? resolveGlobalCheckinStateDir()
  const stateFile = deps.stateFile ?? (region === 'cn' ? 'cn-checkin.json' : 'global-checkin.json')
  const statePath = join(stateDir, stateFile)
  const legacy = deps.legacyStatePath ?? (region === 'global' ? legacyStatePath() : undefined)
  const now = deps.now ?? (() => Date.now())
  const wait = deps.wait ?? ((ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)))
  const tickMs = Math.max(5_000, Number(deps.tickMs) || DEFAULT_TICK_MS)
  const startupDelayMs = Math.max(0, Number(deps.startupDelayMs ?? DEFAULT_STARTUP_DELAY_MS))
  const salt = deps.salt ?? (region === 'cn' ? `${PLUGIN_ID}/cn` : PLUGIN_ID)
  const logger = deps.logger
  const version = deps.version ?? WORKBUDDY_ACCOUNT_VERSION
  let state: GlobalCheckinStateDoc = emptyState(DEFAULT_GLOBAL_CHECKIN_SETTINGS as GlobalCheckinSettings)
  let loaded = false
  let running: Promise<unknown> | null = null
  let timer: { first: NodeJS.Timeout, interval: NodeJS.Timeout } | null = null
  let tickInFlight = false
  let lastTickAtMs = 0
  let lastDecision: SchedulerDecision | null = null

  const ensureLoaded = async (): Promise<void> => {
    if (!loaded) {
      state = await loadGlobalCheckinState(stateDir, legacy, stateFile)
      loaded = true
    }
  }

  const persist = async (): Promise<void> => {
    await ensureLoaded()
    await saveGlobalCheckinState(stateDir, state, stateFile)
  }

  /** Read-only accounts from the upstream credential store. */
  const accountsNow = async (): Promise<{ accounts: GlobalCheckinAccount[], readErrors: number }> => {
    const choices = await deps.store.accounts()
    const accounts: GlobalCheckinAccount[] = []
    const seen = new Set<string>()
    let readErrors = 0
    for (const choice of choices) {
      if (seen.has(choice.id)) continue
      seen.add(choice.id)
      let credential
      try {
        credential = await deps.store.credentialFor(choice.id)
      } catch {
        readErrors += 1
        continue
      }
      if (credential === undefined) {
        readErrors += 1
        continue
      }
      const domain = credential.domain || 'www.workbuddy.ai'
      if (knownRegionOf(domain) !== region) continue
      // Only plugin OAuth credentials are writable (aligned with upstream
      // 5.43.1's owner=plugin gate). Desktop/import credentials stay readable
      // for chat/CN statistics, but cannot check in or run global batch writes.
      const owner = credentialOwnerOf(credential)
      if (!isRenewableCredentialOwner(owner)) continue
      accounts.push({
        id: choice.id,
        name: choice.accountName || credential.nickname || credential.displayName || `账号 ${choice.id.slice(0, 6)}`,
        owner,
        domain,
        expiresAtMs: Number(credential.expiresAtMs) || Number(choice.tokenExpiresAtMs) || 0,
        uid: credential.uid,
      })
    }
    accounts.sort((a, b) => a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id))
    return { accounts, readErrors }
  }

  const credentialFor = async (id: string) => {
    return await deps.store.credentialFor(id)
  }

  const dailyTargetFor = (atMs: number, persistIfChanged = false) => {
    const day = localDayKey(atMs)
    const hour = state.settings.checkinHour
    const existing = state.dailyTarget
    if (existing && existing.day === day && existing.hour === hour && Number.isFinite(existing.atMs)) {
      return existing
    }
    const target = { day, hour, atMs: randomCheckinTargetFor(atMs, hour, salt) }
    state.dailyTarget = target
    if (persistIfChanged) void persist()
    return target
  }

  const applyRowToCache = (row: GlobalCheckinRow): void => {
    const id = row.accountId
    const previous = state.cache[id] ?? {}
    // A balance-only refresh (including rate-limited / cooldown accounts) still
    // carries a fresh `atMs` and credit figure. Updating `balanceAtMs` here is
    // what makes the account list's visible refresh time move on manual refresh
    // instead of staying frozen at the last status read.
    if (row.balanceOnly === true && Number.isFinite(row.availableCredits)) {
      state.cache[id] = {
        ...previous,
        name: row.accountName,
        availableCredits: Number(row.availableCredits),
        balanceAtMs: row.atMs,
      }
      return
    }
    if (row.statusData) {
      const next = cacheFromStatus(row.statusData, row.atMs)
      if (typeof row.availableCredits === 'number' && Number.isFinite(row.availableCredits)) {
        next.availableCredits = row.availableCredits
        next.balanceAtMs = row.atMs
      } else if (Number.isFinite(previous.availableCredits)) {
        next.availableCredits = Number(previous.availableCredits)
        next.balanceAtMs = Number(previous.balanceAtMs) || 0
      }
      if (row.status === 'claimed') {
        next.todayCheckedIn = true
        next.checkedDay = localDayKey(row.atMs)
        if (row.todayCredit !== undefined) next.todayCredit = row.todayCredit
        if (row.totalCredits !== undefined) next.totalCredits = row.totalCredits
        next.lastClaimAtMs = row.atMs
        next.lastClaimCredit = row.credit ?? 0
      }
      state.cache[id] = { ...previous, ...next, name: row.accountName }
      return
    }
    if (row.status === 'failed') {
      state.cache[id] = {
        ...previous,
        name: row.accountName,
        checkedAtMs: row.atMs,
        lastError: redact(row.message ?? '签到失败'),
        authExpired: row.code === 'AUTH',
      }
      return
    }
    if (row.status === 'already' || row.balanceOnly === true || row.status === 'ok') {
      const next: GlobalCheckinCacheEntry = { ...previous, name: row.accountName }
      if (!next.checkedDay && next.todayCheckedIn === true) {
        next.checkedDay = localDayKey(Number(previous.checkedAtMs) || row.atMs)
      }
      if (typeof row.availableCredits === 'number' && Number.isFinite(row.availableCredits)) {
        next.availableCredits = row.availableCredits
        next.balanceAtMs = row.atMs
      }
      state.cache[id] = next
    }
  }

  const readBalance = async (credential: NonNullable<Awaited<ReturnType<typeof credentialFor>>>): Promise<{ availableCredits?: number }> => {
    try {
      const balance: WorkBuddyCredits = await deps.client.fetchCredits(credential)
      return { availableCredits: Math.round(balance.total) }
    } catch {
      return {}
    }
  }

  const authFailureMessage = '登录态失效或已过期，请在插件的 WorkBuddy 设置中重新登录该国际版账号'

  const checkinOne = async (account: GlobalCheckinAccount): Promise<GlobalCheckinRow> => {
    const atMs = now()
    const base = { accountId: account.id, accountName: account.name, atMs }
    const credential = await credentialFor(account.id)
    if (credential === undefined) {
      return { ...base, status: 'failed', code: 'NOT_FOUND', message: '未找到该账号的凭据，请刷新账号列表' }
    }
    try {
      const cached = state.cache[account.id] ?? undefined
      if (checkedOnDay(cached, localDayKey(atMs))) {
        // 已签即止：当天已确认签到只刷新可用积分，不重复请求签到状态/领取。
        return {
          ...base,
          status: 'already',
          credit: 0,
          todayCredit: Number(cached?.todayCredit) || 0,
          totalCredits: Number(cached?.totalCredits) || 0,
          streakDays: Number(cached?.streakDays) || 0,
          cumulativeDays: Number(cached?.cumulativeDays) || 0,
          atMs: now(),
          balanceOnly: true,
          ...await readBalance(credential),
        }
      }
      const status: WorkBuddyCheckinStatus = await deps.client.fetchCheckinStatus(credential)
      if (!status.active) {
        return {
          ...base, status: 'skipped', code: 'INACTIVE', message: '签到活动当前未开启',
          statusData: status, ...await readBalance(credential),
        }
      }
      if (status.todayCheckedIn) {
        return {
          ...base, status: 'already', credit: 0,
          todayCredit: status.todayCredit, totalCredits: status.totalCredits ?? 0,
          streakDays: status.streakDays, cumulativeDays: status.cumulativeDays ?? 0,
          statusData: status, ...await readBalance(credential),
        }
      }
      // Defense in depth: only plugin OAuth credentials may POST a claim.
      const owner = credentialOwnerOf(credential)
      if (!isRenewableCredentialOwner(owner)) {
        return {
          ...base, status: 'skipped', code: 'READONLY_OWNER',
          message: '仅插件 OAuth 登录账号可写；桌面/导入凭据只读，未执行签到领取',
          statusData: status, ...await readBalance(credential),
        }
      }
      const claim: WorkBuddyCheckinClaim = await deps.client.claimDailyCheckin(credential)
      let latest: WorkBuddyCheckinStatus | null = null
      try {
        latest = await deps.client.fetchCheckinStatus(credential)
      } catch {
        // Claim succeeded; a failed follow-up read must not turn it into a failure.
      }
      return {
        ...base, status: 'claimed',
        credit: claim.credit,
        todayCredit: latest ? latest.todayCredit : claim.todayCredit || claim.credit,
        totalCredits: latest ? latest.totalCredits ?? 0 : claim.totalCredits ?? 0,
        streakDays: latest ? latest.streakDays : claim.streakDays,
        cumulativeDays: latest ? latest.cumulativeDays ?? 0 : 0,
        statusData: {
          ...(latest ?? status),
          todayCheckedIn: true,
          todayCredit: latest ? latest.todayCredit : claim.todayCredit || claim.credit,
        },
        ...await readBalance(credential),
      }
    } catch (error: unknown) {
      const message = redact((error as Error)?.message ?? error)
      const code = /unauthor|401|403|token|登录/i.test(message) ? 'AUTH' : 'UPSTREAM'
      return { ...base, status: 'failed', code, message: code === 'AUTH' ? authFailureMessage : message }
    }
  }

  const refreshOne = async (account: GlobalCheckinAccount, freshWindowMs = 0): Promise<GlobalCheckinRow> => {
    const atMs = now()
    const base = { accountId: account.id, accountName: account.name, atMs }
    const credential = await credentialFor(account.id)
    if (credential === undefined) return { ...base, status: 'failed', code: 'NOT_FOUND', message: '未找到该账号的凭据' }
    const cached = state.cache[account.id] ?? undefined
    if (checkedOnDay(cached, localDayKey(atMs))) {
      // An auto-refresh that lands inside the fresh window reuses a balance
      // already read by /usage instead of paying for the same upstream query
      // twice. Manual refresh passes freshWindowMs=0 and always re-reads.
      if (freshWindowMs > 0 && Number.isFinite(cached?.availableCredits)
        && atMs - (Number(cached?.balanceAtMs) || 0) < freshWindowMs) {
        return {
          ...base, status: 'ok', balanceOnly: true,
          availableCredits: Number(cached?.availableCredits),
        }
      }
      return { ...base, status: 'ok', balanceOnly: true, ...await readBalance(credential) }
    }
    try {
      const status = await deps.client.fetchCheckinStatus(credential)
      return { ...base, status: 'ok', statusData: status, ...await readBalance(credential) }
    } catch (error: unknown) {
      const message = redact((error as Error)?.message ?? error)
      const code = /unauthor|401|403|token|登录/i.test(message) ? 'AUTH' : 'UPSTREAM'
      return { ...base, status: 'failed', code, message: code === 'AUTH' ? authFailureMessage : message }
    }
  }

  const runRows = async (
    targets: GlobalCheckinAccount[],
    kind: 'checkin' | 'refresh',
    onRow: (row: GlobalCheckinRow) => void,
    freshWindowMs = 0,
  ): Promise<GlobalCheckinRun> => {
    const rows: GlobalCheckinRow[] = []
    let issued = 0
    for (const account of targets) {
      if (account.expiresAtMs > 0 && account.expiresAtMs <= now() + TOKEN_EXPIRY_SKEW_MS) {
        const row: GlobalCheckinRow = {
          accountId: account.id, accountName: account.name, status: 'failed', code: 'AUTH',
          message: authFailureMessage, atMs: now(),
        }
        rows.push(row)
        onRow(row)
        continue
      }
      if (issued > 0) await wait(spacingFor(account.id, state.settings.minSpacingMs))
      issued += 1
      const row = kind === 'checkin' ? await checkinOne(account) : await refreshOne(account, freshWindowMs)
      rows.push(row)
      onRow(row)
    }
    const atMs = now()
    const record: GlobalCheckinRun = {
      day: localDayKey(atMs),
      atMs,
      trigger: kind === 'refresh' ? 'refresh' : 'manual',
      scope: 'all',
      accountCount: targets.length,
      summary: kind === 'checkin'
        ? summarizeRows(rows)
        : {
            ...summarizeRows([]),
            total: rows.length,
            ok: rows.filter(r => r.status === 'ok').length,
            failed: rows.filter(r => r.status === 'failed').length,
          },
      rows: rows.map(rowOutcomeOf),
    }
    return record
  }

  const getState = async (): Promise<GlobalCheckinSnapshot> => {
    await ensureLoaded()
    const atMs = now()
    const { accounts, readErrors } = await accountsNow()
    const selected = selectAccounts(accounts, state.settings)
    const sanitized: GlobalCheckinAccountView[] = selected.map(account => {
      const cached = state.cache[account.id] ?? undefined
      const todayKey = localDayKey(atMs)
      const checkedToday = checkedOnDay(cached, todayKey)
      const expired = account.expiresAtMs > 0 && account.expiresAtMs <= atMs + TOKEN_EXPIRY_SKEW_MS
      const needsRelogin = expired || cached?.authExpired === true
      let status: GlobalCheckinAccountView['status'] = 'unknown'
      if (checkedToday) status = 'checked'
      else if (needsRelogin) status = 'auth'
      else if (cached?.lastError) status = 'error'
      else if (cached?.checkedAtMs) status = 'pending'
      return {
        id: account.id, name: account.name, owner: account.owner, domain: account.domain,
        expiresAtMs: account.expiresAtMs, needsRelogin, status,
        cached: cached ? {
          active: cached.active === true,
          todayCheckedIn: checkedToday,
          dailyCredit: Number(cached.dailyCredit) || 0,
          todayCredit: checkedToday ? Number(cached.todayCredit) || 0 : 0,
          totalCredits: Number(cached.totalCredits) || 0,
          availableCredits: Number.isFinite(cached.availableCredits) ? Math.round(Number(cached.availableCredits)) : null,
          balanceAtMs: Number(cached.balanceAtMs) || 0,
          cumulativeDays: Number(cached.cumulativeDays) || 0,
          streakDays: Number(cached.streakDays) || 0,
          bonusCredit: Number(cached.bonusCredit) || 0,
          milestones: Array.isArray(cached.milestones) ? cached.milestones.slice(0, 6) : [],
          checkedAtMs: Number(cached.checkedAtMs) || 0,
          lastClaimAtMs: Number(cached.lastClaimAtMs) || 0,
          lastClaimCredit: Number(cached.lastClaimCredit) || 0,
          lastError: typeof cached.lastError === 'string' ? cached.lastError : '',
          authExpired: cached.authExpired === true,
        } : null,
      }
    })
    const checkedIn = sanitized.filter(a => a.cached?.todayCheckedIn).length
    const failed = sanitized.filter(a => !a.cached?.todayCheckedIn && (a.needsRelogin || a.cached?.lastError)).length
    const todayCredits = sanitized.reduce((sum, a) => sum + (a.cached?.todayCheckedIn ? Number(a.cached.todayCredit) || 0 : 0), 0)
    const totalCredits = sanitized.reduce((sum, a) => sum + (Number(a.cached?.totalCredits) || 0), 0)
    const availableCredits = sanitized.reduce((sum, a) => sum + (Number.isFinite(a.cached?.availableCredits) ? Number(a.cached?.availableCredits) : 0), 0)
    const availableCreditsKnown = sanitized.filter(a => Number.isFinite(a.cached?.availableCredits)).length
    const target = dailyTargetFor(atMs)
    const decision = decideScheduler(atMs, state.settings, state.lastRun, selected.length, target.atMs, salt)
    let nextRunAtMs = decision.nextRunAtMs
    let reason = decision.reason
    if (lastDecision && lastDecision.action === 'idle' && lastTickAtMs > 0 && atMs - lastTickAtMs < tickMs * 2) {
      nextRunAtMs = lastDecision.nextRunAtMs
      reason = lastDecision.reason
    }
    return {
      region,
      plugin: { id: PLUGIN_ID, version },
      source: {
        kind: 'workbuddy-credential-store',
        vaultDir: workbuddyVaultDir(region),
        exists: accounts.length > 0 || readErrors === 0,
        accountCount: selected.length,
        vaultAccountCount: accounts.length,
        readErrors,
      },
      settings: { ...state.settings },
      scheduler: {
        autoCheckin: state.settings.autoCheckin,
        checkinHour: state.settings.checkinHour,
        retryMinutes: state.settings.retryMinutes,
        randomTargetAtMs: target.atMs,
        running: running !== null || tickInFlight,
        schedulerStarted: timer !== null,
        lastTickAtMs,
        nextRunAtMs: nextRunAtMs ?? null,
        reason,
      },
      summary: {
        total: selected.length,
        checkedIn,
        pending: Math.max(0, selected.length - checkedIn - failed),
        failed,
        todayCredits: Math.round(todayCredits * 100) / 100,
        totalCredits: Math.round(totalCredits * 100) / 100,
        availableCredits: Math.round(availableCredits * 100) / 100,
        availableCreditsKnown,
        lastRunAtMs: state.lastRun?.atMs ?? 0,
        lastRunDay: state.lastRun?.day ?? '',
      },
      accounts: sanitized,
      lastRun: state.lastRun,
      history: state.history.slice(-12).reverse(),
      serverNowMs: atMs,
    }
  }

  const updateSettings = async (patch: unknown): Promise<GlobalCheckinSettings> => {
    await ensureLoaded()
    const result = normalizeSettings(patch, state.settings)
    if (!result.ok) throw new GlobalCheckinError('INVALID_ARGS', result.errors.join('；'))
    state.settings = result.value
    dailyTargetFor(now())
    lastDecision = null
    await persist()
    deps.onSettingsUpdated?.()
    return { ...state.settings }
  }

  const withRunLock = async <T>(operation: () => Promise<T>): Promise<{ acquired: boolean, value?: T }> => {
    const lockPath = join(stateDir, '.global-checkin.lock')
    try {
      await mkdir(stateDir, { recursive: true, mode: 0o700 })
      const value = await withFileLock(lockPath, operation)
      return { acquired: true, value }
    } catch (error: unknown) {
      logger?.warn?.(`${PLUGIN_ID}: global check-in lock failed: ${redact(error, 120)}`)
      return { acquired: false }
    }
  }

  const clearHistory = async (): Promise<{ ok: true }> => {
    await ensureLoaded()
    state.history = []
    await persist()
    return { ok: true }
  }

  const runCheckin = async (input: { accountId?: string | undefined, accountIds?: readonly string[] | undefined, trigger?: string } = {}) => {
    await ensureLoaded()
    const trigger = typeof input.trigger === 'string' && input.trigger !== '' ? input.trigger : 'manual'
    const accountId = typeof input.accountId === 'string' && input.accountId !== '' ? input.accountId : undefined
    if (running !== null) return { ok: false, busy: true, error: '已有签到任务正在运行，请稍候' }
    const work = (async () => {
      const lock = await withRunLock(async () => {
        const { accounts } = await accountsNow()
        let targets = selectAccounts(accounts, state.settings)
        if (accountId !== undefined) {
          targets = targets.filter(a => a.id === accountId)
          if (targets.length === 0) return { ok: false, code: 'NOT_FOUND', error: '未找到该账号' }
        } else if (input.accountIds !== undefined) {
          // Caller-scoped batch (the pool's 「签到勾选的账号」): only these ids.
          const wanted = new Set(input.accountIds)
          targets = targets.filter(a => wanted.has(a.id))
        }
        const record = await runRows(targets, 'checkin', row => applyRowToCache(row))
        record.trigger = trigger
        record.scope = accountId ? 'account' : 'all'
        state.lastRun = record
        state.history = [...state.history, record].slice(-HISTORY_LIMIT)
        lastDecision = null
        await persist()
        logger?.info?.(`${PLUGIN_ID}: global check-in ${trigger} — claimed ${record.summary.claimed ?? 0}, already ${record.summary.already ?? 0}, failed ${record.summary.failed ?? 0}`)
        return { ok: true, run: record }
      })
      return lock.acquired ? lock.value : { ok: false, busy: true, error: '另一个进程正在执行国际版签到，请稍候' }
    })()
    running = work
    try {
      return await work as { ok: boolean, busy?: boolean, code?: string, error?: string, run?: GlobalCheckinRun }
    } finally {
      running = null
    }
  }

  const refreshStatuses = async (input: { accountId?: string | undefined, freshWindowMs?: number | undefined } = {}) => {
    await ensureLoaded()
    const accountId = typeof input.accountId === 'string' && input.accountId !== '' ? input.accountId : undefined
    const freshWindowMs = Math.max(0, Math.min(24 * 3_600_000, Number(input.freshWindowMs) || 0))
    if (running !== null) return { ok: false, busy: true, error: '已有签到或刷新任务正在运行，请稍候' }
    const work = (async () => {
      const lock = await withRunLock(async () => {
        const { accounts } = await accountsNow()
        let targets = selectAccounts(accounts, state.settings)
        if (accountId !== undefined) {
          targets = targets.filter(a => a.id === accountId)
          if (targets.length === 0) return { ok: false, code: 'NOT_FOUND', error: '未找到该账号' }
        }
        const record = await runRows(targets, 'refresh', row => applyRowToCache(row), freshWindowMs)
        record.scope = accountId ? 'account' : 'all'
        await persist()
        await deps.onBalanceRefreshed?.(record)
        return { ok: true, run: record }
      })
      return lock.acquired ? lock.value : { ok: false, busy: true, error: '另一个进程正在执行国际版签到，请稍候' }
    })()
    running = work
    try {
      return await work as { ok: boolean, busy?: boolean, code?: string, error?: string, run?: GlobalCheckinRun }
    } finally {
      running = null
    }
  }

  const tick = async (): Promise<SchedulerDecision | null> => {
    if (tickInFlight) return lastDecision
    tickInFlight = true
    try {
      await ensureLoaded()
      if (!state.settings.autoCheckin) {
        lastDecision = { action: 'idle', reason: 'auto-off', nextRunAtMs: null }
        return lastDecision
      }
      const atMs = now()
      lastTickAtMs = atMs
      const { accounts } = await accountsNow()
      const selected = selectAccounts(accounts, state.settings)
      const target = dailyTargetFor(atMs, true)
      const decision = decideScheduler(atMs, state.settings, state.lastRun, selected.length, target.atMs, salt)
      lastDecision = decision
      if (decision.action !== 'run') return decision
      const result = await runCheckin({ trigger: decision.reason === 'retry' ? 'auto-retry' : 'auto' })
      if (result.busy) lastDecision = { ...decision, action: 'idle', reason: 'busy', nextRunAtMs: atMs + tickMs }
      // runCheckin resets `lastDecision` to null on success; still report the
      // decision that triggered this run so callers (the host's pool balance
      // reconciliation) can tell a real run happened.
      return lastDecision ?? decision
    } catch (error: unknown) {
      logger?.warn?.(`${PLUGIN_ID}: global check-in scheduler tick failed: ${redact(error, 120)}`)
      return lastDecision
    } finally {
      tickInFlight = false
    }
  }

  const startScheduler = (): void => {
    if (timer !== null) return
    const first = setTimeout(() => { void tick() }, startupDelayMs)
    const interval = setInterval(() => { void tick() }, tickMs)
    first.unref?.()
    interval.unref?.()
    timer = { first, interval }
  }

  const stopScheduler = (): void => {
    if (timer === null) return
    clearTimeout(timer.first)
    clearInterval(timer.interval)
    timer = null
  }

  const doctor = async (): Promise<Record<string, unknown>> => {
    await ensureLoaded()
    const atMs = now()
    const { accounts, readErrors } = await accountsNow()
    let stateWritable = false
    try {
      await mkdir(stateDir, { recursive: true })
      await access(stateDir, fsConstants.W_OK)
      stateWritable = true
    } catch {
      stateWritable = false
    }
    return {
      region,
      ok: accounts.length > 0 && stateWritable,
      plugin: { id: PLUGIN_ID, version },
      stateDir,
      statePath,
      stateFileExists: await readFile(statePath, 'utf8').then(() => true, () => false),
      stateWritable,
      vaultAccountCount: accounts.length,
      vaultReadErrors: readErrors,
      selectedAccountCount: selectAccounts(accounts, state.settings).length,
      settings: { ...state.settings },
      checkedAtMs: atMs,
    }
  }

  return {
    getState, updateSettings, clearHistory, runCheckin, refreshStatuses, tick,
    syncBalances: async (entries) => {
      await ensureLoaded()
      const atMs = now()
      const { accounts } = await accountsNow()
      const known = new Map(accounts.map(account => [account.id, account.name]))
      let updated = 0
      for (const entry of entries) {
        if (entry === null || typeof entry !== 'object') continue
        const id = typeof entry.accountId === 'string' ? entry.accountId : ''
        const credits = Number(entry.availableCredits)
        const cached = state.cache[id]
        if (id === '' || !Number.isFinite(credits) || (cached === undefined && !known.has(id))) continue
        const entryAtMs = Number.isFinite(Number(entry.atMs)) ? Number(entry.atMs) : atMs
        // Never let a late /usage answer roll back a balance that was read
        // later (e.g. by an explicit refresh or a daily check-in claim).
        if (cached !== undefined && entryAtMs < (Number(cached.balanceAtMs) || 0)) continue
        const rounded = Math.round(credits)
        if (cached?.availableCredits === rounded && cached.balanceAtMs === entryAtMs) continue
        const name = cached === undefined ? known.get(id) : undefined
        state.cache[id] = {
          ...cached,
          ...name === undefined ? {} : { name },
          availableCredits: rounded,
          balanceAtMs: entryAtMs,
        }
        updated += 1
      }
      if (updated > 0) await persist()
      return { updated }
    },
    startScheduler, stopScheduler, doctor,
    shouldSchedule: async () => {
      await ensureLoaded()
      return state.settings.autoCheckin && (await accountsNow()).accounts.length > 0
    },
    getStatePath: () => statePath,
    getStateDir: () => stateDir,
    _state: () => state,
    restoreState: async (doc: GlobalCheckinStateDoc) => {
      await ensureLoaded()
      state = doc
      lastDecision = null
      await persist()
      deps.onSettingsUpdated?.()
    },
  }
}
