/**
 * Tests for the merged international daily check-in (`dsh-workbuddy-account`).
 *
 * Covers the behaviour inherited from `workbuddy-global-checkin` 1.3.1 and the
 * aligned upstream 5.43.1 owner=plugin write gate: only plugin OAuth
 * international accounts are listed and allowed to claim; desktop/import
 * credentials stay read-only and are not offered to the check-in engine.
 *
 * @module dsh-workbuddy-account/tests/global-checkin
 */

import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CHECKIN_JITTER_MINUTES,
  DEFAULT_GLOBAL_CHECKIN_SETTINGS,
  createGlobalCheckinEngine,
  decideScheduler,
  loadGlobalCheckinState,
  localDayKey,
  normalizeSettings,
  randomCheckinTargetFor,
  summarizeRows,
  type GlobalCheckinRow,
} from '../src/global-checkin.ts'
import { GLOBAL_CHECKIN_ROUTES, GLOBAL_CHECKIN_TOOL_NAME, createGlobalCheckinTool } from '../src/global-checkin-host.ts'
import type { WorkBuddyCheckinClaim, WorkBuddyCheckinStatus, WorkBuddyCredits } from '../src/upstream.ts'

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function tempRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-wba-checkin-'))
  roots.push(root)
  return root
}

function status(overrides: Partial<WorkBuddyCheckinStatus> = {}): WorkBuddyCheckinStatus {
  return {
    active: true,
    todayCheckedIn: false,
    streakDays: 5,
    dailyCredit: 25,
    todayCredit: 0,
    isStreakDay: false,
    nextStreakDay: 6,
    streakBonusDays: 0,
    streakBonusCredit: 0,
    cumulativeDays: 5,
    totalCredits: 350,
    ...overrides,
  }
}

function credits(total: number): WorkBuddyCredits {
  return { total, packages: [], expiringSoon: 0 }
}

interface FakeCredential {
  accessToken: string
  refreshToken: string
  expiresAtMs: number
  domain: string
  uid: string
  nickname: string
  source: 'desktop' | 'dsh'
  owner: 'plugin' | 'desktop' | 'import'
  filePath: string
}

function harness(options: {
  stateDir: string
  legacyPath?: string
  nowMs?: number
  accounts?: { id: string, name: string, owner: 'plugin' | 'desktop' | 'import' }[]
  claimStatus?: WorkBuddyCheckinStatus
  claimResult?: WorkBuddyCheckinClaim
}) {
  const nowMs = options.nowMs ?? new Date(2026, 11, 24, 9, 0, 0).getTime()
  const accounts = options.accounts ?? [{ id: '0bffb2aaefc9b482a67ea374', name: '账号A', owner: 'plugin' }]
  const credentials: FakeCredential[] = accounts.map(a => ({
    accessToken: 'access-token', refreshToken: 'refresh-token',
    expiresAtMs: nowMs + 86_400_000,
    domain: 'www.workbuddy.ai',
    uid: `uid-${a.id}`, nickname: a.name,
    source: a.owner === 'plugin' ? 'dsh' : 'desktop',
    owner: a.owner,
    filePath: `/vault/${a.id}.json`,
  }))
  const calls = { status: 0, claim: 0, credits: 0, refreshToken: 0 }
  const store = {
    accounts: async () => accounts.map(a => ({
      id: a.id, accountName: a.name, domain: 'www.workbuddy.ai', source: credentials[0]!.source,
      credentialOwner: a.owner, tokenExpiresAtMs: nowMs + 86_400_000, filePath: `/vault/${a.id}.json`,
    })),
    credentialFor: async (id: string) => credentials.find(c => c.filePath === `/vault/${id}.json`),
  }
  const client = {
    fetchCheckinStatus: async () => {
      calls.status += 1
      return options.claimStatus ?? status()
    },
    claimDailyCheckin: async () => {
      calls.claim += 1
      return options.claimResult ?? { credit: 25, streakDays: 5, isStreakDay: true, todayCredit: 25, totalCredits: 375 }
    },
    fetchCredits: async () => {
      calls.credits += 1
      return credits(702)
    },
    refreshToken: async () => { calls.refreshToken += 1 },
  }
  const engine = createGlobalCheckinEngine({
    store: store as never,
    client: client as never,
    stateDir: options.stateDir,
    ...options.legacyPath === undefined ? {} : { legacyStatePath: options.legacyPath },
    now: () => nowMs,
    wait: async () => {},
    salt: 'test-salt',
  })
  return { engine, calls, credentials, nowMs }
}

describe('global check-in policy', () => {
  it('has no desktop exception setting and validates patches', () => {
    expect('allowDesktopGlobalCheckin' in DEFAULT_GLOBAL_CHECKIN_SETTINGS).toBe(false)
    expect(normalizeSettings({ checkinHour: 9, retryMinutes: 15 }).value.checkinHour).toBe(9)
    expect(normalizeSettings({ checkinHour: 24 }).ok).toBe(false)
    expect(normalizeSettings({ retryMinutes: 2 }).ok).toBe(false)
    expect(normalizeSettings({ minSpacingMs: 100 }).ok).toBe(false)
    // Legacy patches from older clients are ignored, not rejected.
    expect(normalizeSettings({ allowDesktopGlobalCheckin: false }).ok).toBe(true)
    expect('allowDesktopGlobalCheckin' in normalizeSettings({ allowDesktopGlobalCheckin: false }).value).toBe(false)
    expect(normalizeSettings({ includeAccountIds: ['0bffb2aaefc9b482a67ea374'] }).value.includeAccountIds)
      .toEqual(['0bffb2aaefc9b482a67ea374'])
    expect(normalizeSettings({ unknown: 1 }).ok).toBe(false)
  })

  it('picks a deterministic random instant within ±30 min of checkinHour', () => {
    const day = new Date(2026, 11, 24, 12, 0, 0).getTime()
    const center = new Date(2026, 11, 24, 8, 0, 0).getTime()
    const target = randomCheckinTargetFor(day, 8, 'test-salt')
    expect(target).toBe(randomCheckinTargetFor(day, 8, 'test-salt'))
    expect(target).toBeGreaterThanOrEqual(center - CHECKIN_JITTER_MINUTES * 60_000)
    expect(target).toBeLessThanOrEqual(center + CHECKIN_JITTER_MINUTES * 60_000)
    // Midnight clamp: hour 0 never schedules on the previous day.
    expect(randomCheckinTargetFor(day, 0, 'test-salt')).toBeGreaterThanOrEqual(new Date(2026, 11, 24, 0, 0, 0).getTime())
  })

  it('runs once due, retries failures, stops on a clean day and honours auto-off', () => {
    const settings = normalizeSettings(undefined).value
    const ms = new Date(2026, 11, 24, 8, 0, 0).getTime()
    const target = randomCheckinTargetFor(ms, settings.checkinHour, 'test-salt')
    expect(decideScheduler(target - 60_000, settings, null, 3, target, 'test-salt'))
      .toMatchObject({ action: 'idle', reason: 'before-window', nextRunAtMs: target })
    expect(decideScheduler(target, settings, null, 3, target, 'test-salt'))
      .toMatchObject({ action: 'run', reason: 'scheduled' })
    const cleanRun = { day: localDayKey(target + 60_000), atMs: target, trigger: 'auto', scope: 'all' as const, accountCount: 3,
      summary: summarizeRows([]), rows: [] as GlobalCheckinRow[] }
    expect(decideScheduler(target + 60_000, settings, cleanRun, 3, target, 'test-salt'))
      .toMatchObject({ action: 'idle', reason: 'done-today' })
    expect(decideScheduler(target + 60_000, settings, cleanRun, 4, target, 'test-salt'))
      .toMatchObject({ action: 'run', reason: 'accounts-changed' })
    const failedRun = { ...cleanRun, summary: { ...cleanRun.summary, failed: 1 } }
    expect(decideScheduler(target + 5 * 60_000, settings, failedRun, 3, target, 'test-salt'))
      .toMatchObject({ action: 'idle', reason: 'retry-wait' })
    expect(decideScheduler(target + 31 * 60_000, settings, failedRun, 3, target, 'test-salt'))
      .toMatchObject({ action: 'run', reason: 'retry' })
    expect(decideScheduler(target, { ...settings, autoCheckin: false }, null, 3, target, 'test-salt'))
      .toMatchObject({ action: 'idle', reason: 'auto-off' })
  })
})

describe('global check-in engine (merged plugin)', () => {
  it('claims a plugin-owned international account without refreshing tokens and persists under dsh-workbuddy-account', async () => {
    const root = await tempRoot()
    const stateDir = join(root, 'dsh-workbuddy-account')
    const { engine, calls, nowMs } = harness({ stateDir })
    const result = await engine.runCheckin({ trigger: 'manual' })
    expect(result.ok).toBe(true)
    expect(result.run?.summary).toMatchObject({ total: 1, claimed: 1, creditsGained: 25, availableCredits: 702 })
    expect(calls.claim).toBe(1)
    expect(calls.refreshToken).toBe(0)
    expect(engine.getStateDir()).toBe(stateDir)
    const persisted = JSON.parse(await readFile(join(stateDir, 'global-checkin.json'), 'utf8'))
    expect('allowDesktopGlobalCheckin' in persisted.settings).toBe(false)
    expect(persisted.history.length).toBe(1)
    expect(persisted.cache['0bffb2aaefc9b482a67ea374'].todayCheckedIn).toBe(true)
    expect(persisted.cache['0bffb2aaefc9b482a67ea374'].checkedDay).toBe(localDayKey(nowMs))
  })

  it('stops once checked in today: only refreshes available credits, no status or claim call', async () => {
    const root = await tempRoot()
    const { engine, calls } = harness({ stateDir: join(root, 'state') })
    expect((await engine.runCheckin()).ok).toBe(true)
    const statusBefore = calls.status
    const claimBefore = calls.claim
    const second = await engine.runCheckin()
    expect(second.run?.summary).toMatchObject({ already: 1, claimed: 0 })
    expect(calls.status).toBe(statusBefore)
    expect(calls.claim).toBe(claimBefore)
    expect(calls.credits).toBeGreaterThan(1)
    const refreshed = await engine.refreshStatuses()
    expect(refreshed.ok).toBe(true)
    expect(calls.status).toBe(statusBefore)
  })

  it('does not list desktop/import credentials at all (owner=plugin only)', async () => {
    const root = await tempRoot()
    const { engine, calls } = harness({
      stateDir: join(root, 'state'),
      accounts: [{ id: '0bffb2aaefc9b482a67ea374', name: '账号A', owner: 'import' }],
    })
    const result = await engine.runCheckin()
    expect(result.run?.summary).toMatchObject({ total: 0, skipped: 0, claimed: 0 })
    expect(result.run?.rows).toHaveLength(0)
    expect(calls.claim).toBe(0)
    expect(calls.status).toBe(0)
    const state = await engine.getState()
    expect(state.accounts).toHaveLength(0)
  })

  it('allows plugin-owned claims while ignoring desktop/import siblings', async () => {
    const root = await tempRoot()
    const { engine, calls } = harness({
      stateDir: join(root, 'state'),
      accounts: [
        { id: '0bffb2aaefc9b482a67ea374', name: '插件账号', owner: 'plugin' },
        { id: '1cffb2aaefc9b482a67ea375', name: '桌面账号', owner: 'desktop' },
      ],
    })
    const result = await engine.runCheckin()
    expect(result.run?.summary).toMatchObject({ total: 1, claimed: 1 })
    expect(result.run?.rows[0]?.accountName).toBe('插件账号')
    expect(calls.claim).toBe(1)
  })

  it('migrates the legacy workbuddy-global-checkin/state.json once', async () => {
    const root = await tempRoot()
    const stateDir = join(root, 'dsh-workbuddy-account')
    const legacyDir = join(root, 'workbuddy-global-checkin')
    await mkdir(legacyDir, { recursive: true })
    await writeFile(join(legacyDir, 'state.json'), JSON.stringify({
      version: 1,
      settings: { autoCheckin: true, checkinHour: 9, retryMinutes: 45, minSpacingMs: 800, includeAccountIds: [], excludeAccountIds: [] },
      cache: { '0bffb2aaefc9b482a67ea374': { todayCheckedIn: true, checkedDay: localDayKey(Date.now()), todayCredit: 25 } },
      lastRun: null, dailyTarget: null, history: [],
    }), 'utf8')
    const loaded = await loadGlobalCheckinState(stateDir, join(legacyDir, 'state.json'))
    expect(loaded.settings.checkinHour).toBe(9)
    expect(loaded.settings.retryMinutes).toBe(45)
    expect('allowDesktopGlobalCheckin' in loaded.settings).toBe(false)
    expect(loaded.cache['0bffb2aaefc9b482a67ea374']?.todayCredit).toBe(25)
    const file = JSON.parse(await readFile(join(stateDir, 'global-checkin.json'), 'utf8'))
    expect(file.version).toBe(2)
    // Legacy file is preserved, not deleted.
    expect(await readFile(join(legacyDir, 'state.json'), 'utf8')).toContain('"version":1')
  })

  it('reports doctor without exposing tokens', async () => {
    const root = await tempRoot()
    const { engine } = harness({ stateDir: join(root, 'state') })
    const report = await engine.doctor()
    expect(report).toMatchObject({ ok: true, stateWritable: true, selectedAccountCount: 1 })
    expect(JSON.stringify(report)).not.toContain('access-token')
  })
})

describe('global check-in host wiring', () => {
  it('uses unified dsh-workbuddy-account routes and tool name', () => {
    expect(GLOBAL_CHECKIN_ROUTES.state).toBe('/plugins/dsh-workbuddy-account/global-checkin/state')
    expect(GLOBAL_CHECKIN_ROUTES.checkin).toBe('/plugins/dsh-workbuddy-account/global-checkin/checkin')
    expect(GLOBAL_CHECKIN_ROUTES.refresh).toBe('/plugins/dsh-workbuddy-account/global-checkin/refresh')
    expect(GLOBAL_CHECKIN_ROUTES.settings).toBe('/plugins/dsh-workbuddy-account/global-checkin/settings')
    expect(GLOBAL_CHECKIN_TOOL_NAME).toBe('dsh_workbuddy_account')
  })

  it('agent tool status and checkin work against the engine', async () => {
    const root = await tempRoot()
    const { engine } = harness({ stateDir: join(root, 'state') })
    const tool = createGlobalCheckinTool(engine)
    const statusOut = await tool.execute({ action: 'status' }, {} as never) as { total: number, accounts: unknown[] }
    expect(statusOut.total).toBe(1)
    expect(statusOut.accounts).toHaveLength(1)
    const checkinOut = await tool.execute({ action: 'checkin' }, {} as never) as { claimed: number, creditsGained: number }
    expect(checkinOut).toMatchObject({ claimed: 1, creditsGained: 25 })
  })
})
