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
import { Readable } from 'node:stream'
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
import { GLOBAL_CHECKIN_ROUTES, GLOBAL_CHECKIN_TOOL_NAME, createGlobalCheckinTool, registerGlobalCheckinRoutes } from '../src/global-checkin-host.ts'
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
  region?: 'cn' | 'global'
  accounts?: { id: string, name: string, owner: 'plugin' | 'desktop' | 'import' }[]
  claimStatus?: WorkBuddyCheckinStatus
  claimResult?: WorkBuddyCheckinClaim
}) {
  const nowMs = options.nowMs ?? new Date(2026, 11, 24, 9, 0, 0).getTime()
  const region = options.region ?? 'global'
  const domain = region === 'cn' ? 'www.codebuddy.cn' : 'www.workbuddy.ai'
  const accounts = options.accounts ?? [{ id: '0bffb2aaefc9b482a67ea374', name: '账号A', owner: 'plugin' }]
  const credentials: FakeCredential[] = accounts.map(a => ({
    accessToken: 'access-token', refreshToken: 'refresh-token',
    expiresAtMs: nowMs + 86_400_000,
    domain,
    uid: `uid-${a.id}`, nickname: a.name,
    source: a.owner === 'plugin' ? 'dsh' : 'desktop',
    owner: a.owner,
    filePath: `/vault/${a.id}.json`,
  }))
  const calls = { status: 0, claim: 0, credits: 0, refreshToken: 0 }
  const store = {
    accounts: async () => accounts.map(a => ({
      id: a.id, accountName: a.name, domain, source: credentials[0]!.source,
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
    region,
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
    expect(GLOBAL_CHECKIN_ROUTES.clearHistory).toBe('/plugins/dsh-workbuddy-account/global-checkin/clear-history')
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

/** Collect the exact routes a fake webServer registers. */
function collectRoutes() {
  const handlers = new Map<string, (req: any, res: any) => Promise<void>>()
  const webCtx = {
    webServer: {
      register: (route: { path: string, handler: (req: any, res: any) => Promise<void> }) => {
        handlers.set(route.path, route.handler)
        return () => {}
      },
    },
    effect: (fn: () => () => void) => fn(),
  }
  return { handlers, webCtx }
}

async function invokeRoute(
  handler: (req: any, res: any) => Promise<void>,
  init: { method: 'GET' | 'POST', url: string, body?: unknown, host?: string },
): Promise<{ status: number, body: Record<string, unknown> }> {
  let statusCode = 0
  let payload = ''
  const res = {
    setHeader: () => {},
    writeHead: (s: number) => { statusCode = s },
    write: () => {},
    end: (b?: string) => { payload = b ?? '' },
  }
  const req = Object.assign(
    Readable.from(init.body === undefined ? [] : [Buffer.from(JSON.stringify(init.body))]),
    { method: init.method, url: init.url, headers: { host: init.host ?? '127.0.0.1:62283' }, socket: { localAddress: '127.0.0.1' } },
  )
  await handler(req, res)
  return { status: statusCode, body: JSON.parse(payload || '{}') as Record<string, unknown> }
}

describe('clear-history route clears persisted check-in history, not just memory', () => {
  it('POST clears state files on disk for one region or region=all, and rejects non-POST and untrusted host', async () => {
    const root = await tempRoot()
    const cn = harness({ stateDir: join(root, 'state'), region: 'cn' })
    const global = harness({ stateDir: join(root, 'state'), region: 'global' })
    await cn.engine.runCheckin({ trigger: 'manual' })
    await global.engine.runCheckin({ trigger: 'manual' })
    const cnFile = join(root, 'state', 'cn-checkin.json')
    const globalFile = join(root, 'state', 'global-checkin.json')
    expect(JSON.parse(await readFile(cnFile, 'utf8')).history).toHaveLength(1)
    expect(JSON.parse(await readFile(globalFile, 'utf8')).history).toHaveLength(1)

    const { handlers, webCtx } = collectRoutes()
    registerGlobalCheckinRoutes(webCtx as never, { cn: cn.engine, global: global.engine }, () => [])
    const route = handlers.get(GLOBAL_CHECKIN_ROUTES.clearHistory)!
    expect(route).toBeDefined()

    // GET is refused with 405 and leaves disk history intact.
    const getAttempt = await invokeRoute(route, { method: 'GET', url: `${GLOBAL_CHECKIN_ROUTES.clearHistory}?region=all` })
    expect(getAttempt.status).toBe(405)
    expect(JSON.parse(await readFile(cnFile, 'utf8')).history).toHaveLength(1)

    // Untrusted Host header is refused by requireLoopback (403) before touching state.
    const foreignHost = await invokeRoute(route, { method: 'POST', url: `${GLOBAL_CHECKIN_ROUTES.clearHistory}?region=all`, host: 'evil.example.com' })
    expect(foreignHost.status).toBe(403)
    expect(JSON.parse(await readFile(cnFile, 'utf8')).history).toHaveLength(1)

    // Single-region clear: only CN history is emptied on disk; global still has 1.
    const cnClear = await invokeRoute(route, { method: 'POST', url: `${GLOBAL_CHECKIN_ROUTES.clearHistory}?region=cn`, body: {} })
    expect(cnClear.status).toBe(200)
    expect(JSON.parse(await readFile(cnFile, 'utf8')).history).toEqual([])
    expect(JSON.parse(await readFile(globalFile, 'utf8')).history).toHaveLength(1)

    // Re-populate CN and clear BOTH via region=all; a fresh engine instance (or
    // reloaded state) must read back empty history from the persisted JSON files.
    await cn.engine.runCheckin({ trigger: 'manual' })
    expect(JSON.parse(await readFile(cnFile, 'utf8')).history.length).toBeGreaterThan(0)
    const allClear = await invokeRoute(route, { method: 'POST', url: `${GLOBAL_CHECKIN_ROUTES.clearHistory}?region=all`, body: {} })
    expect(allClear.status).toBe(200)
    expect(JSON.parse(await readFile(cnFile, 'utf8')).history).toEqual([])
    expect(JSON.parse(await readFile(globalFile, 'utf8')).history).toEqual([])
    const stateGet = handlers.get(GLOBAL_CHECKIN_ROUTES.state)!
    expect((await invokeRoute(stateGet, { method: 'GET', url: `${GLOBAL_CHECKIN_ROUTES.state}?region=cn` })).body['history']).toEqual([])
    expect((await invokeRoute(stateGet, { method: 'GET', url: `${GLOBAL_CHECKIN_ROUTES.state}?region=global` })).body['history']).toEqual([])
  })
})

describe('domestic and international share one check-in policy', () => {
  it('CN engine lists only plugin accounts and claims them (desktop/import stay read-only)', async () => {
    const root = await tempRoot()
    const { engine, calls } = harness({
      stateDir: join(root, 'state'),
      region: 'cn',
      accounts: [
        { id: '0bffb2aaefc9b482a67ea374', name: '插件账号', owner: 'plugin' },
        { id: '1cffb2aaefc9b482a67ea375', name: '桌面账号', owner: 'desktop' },
        { id: '2cffb2aaefc9b482a67ea376', name: '导入账号', owner: 'import' },
      ],
    })
    const state = await engine.getState()
    expect(state.region).toBe('cn')
    expect(state.accounts.map(a => a.name)).toEqual(['插件账号'])
    const result = await engine.runCheckin({ trigger: 'manual' })
    expect(result.run?.summary).toMatchObject({ total: 1, claimed: 1 })
    expect(calls.claim).toBe(1)
    // Persists under its own CN state file, not the global one.
    const persisted = JSON.parse(await readFile(join(root, 'state', 'cn-checkin.json'), 'utf8'))
    expect(persisted.cache['0bffb2aaefc9b482a67ea374'].todayCheckedIn).toBe(true)
    await expect(readFile(join(root, 'state', 'global-checkin.json'), 'utf8')).rejects.toThrow()
  })

  it.each(['cn', 'global'] as const)('%s: status → claim → already checked-in stops with no extra claim', async (region) => {
    const root = await tempRoot()
    const { engine, calls } = harness({ stateDir: join(root, 'state'), region })
    const refreshed = await engine.refreshStatuses()
    expect(refreshed.ok).toBe(true)
    expect(calls.claim).toBe(0)
    const first = await engine.runCheckin({ trigger: 'manual' })
    expect(first.run?.summary).toMatchObject({ total: 1, claimed: 1, creditsGained: 25 })
    expect(calls.claim).toBe(1)
    const statusAfterFirst = calls.status
    const second = await engine.runCheckin({ trigger: 'manual' })
    expect(second.run?.summary).toMatchObject({ claimed: 0, already: 1 })
    expect(calls.claim).toBe(1)
    expect(calls.status).toBe(statusAfterFirst)
    const updated = await engine.updateSettings({ autoCheckin: false, checkinHour: 9, retryMinutes: 45 })
    expect(updated).toMatchObject({ autoCheckin: false, checkinHour: 9, retryMinutes: 45 })
    expect((await engine.getState()).region).toBe(region)
  })

  it('a caller-scoped batch (the pool button) only touches the listed account ids', async () => {
    const root = await tempRoot()
    const { engine, calls } = harness({
      stateDir: join(root, 'state'),
      region: 'cn',
      accounts: [
        { id: '0bffb2aaefc9b482a67ea374', name: '池内账号', owner: 'plugin' },
        { id: '1cffb2aaefc9b482a67ea375', name: '池外账号', owner: 'plugin' },
      ],
    })
    const result = await engine.runCheckin({ trigger: 'manual', accountIds: ['0bffb2aaefc9b482a67ea374'] })
    expect(result.run?.summary).toMatchObject({ total: 1, claimed: 1 })
    expect(result.run?.rows.map(row => row.accountId)).toEqual(['0bffb2aaefc9b482a67ea374'])
    expect(calls.claim).toBe(1)
  })

  it('agent tool routes by region', async () => {
    const root = await tempRoot()
    const cn = harness({
      stateDir: join(root, 'cn'),
      region: 'cn',
      accounts: [{ id: '0bffb2aaefc9b482a67ea374', name: '国内账号', owner: 'plugin' }],
    })
    const global = harness({
      stateDir: join(root, 'global'),
      region: 'global',
      accounts: [{ id: '1cffb2aaefc9b482a67ea375', name: '国际账号', owner: 'plugin' }],
    })
    const tool = createGlobalCheckinTool({ cn: cn.engine, global: global.engine })
    const cnStatus = await tool.execute({ action: 'status', region: 'cn' }, {} as never) as { accounts: { name: string }[] }
    expect(cnStatus.accounts.map(a => a.name)).toEqual(['国内账号'])
    const globalCheckin = await tool.execute({ action: 'checkin', region: 'global' }, {} as never) as { claimed: number }
    expect(globalCheckin.claimed).toBe(1)
    expect(global.calls.claim).toBe(1)
    expect(cn.calls.claim).toBe(0)
  })

  it('one settings change applies to BOTH engines; refresh is per region', async () => {
    const root = await tempRoot()
    const cn = harness({ stateDir: join(root, 'cn'), region: 'cn' })
    const global = harness({ stateDir: join(root, 'global'), region: 'global' })
    const { handlers, webCtx } = collectRoutes()
    registerGlobalCheckinRoutes(webCtx as never, { cn: cn.engine, global: global.engine }, () => [])
    const settings = handlers.get(GLOBAL_CHECKIN_ROUTES.settings)!
    const patched = await invokeRoute(settings, {
      method: 'POST',
      url: `${GLOBAL_CHECKIN_ROUTES.settings}?region=cn`,
      body: { checkinHour: 7, retryMinutes: 15, autoCheckin: false },
    })
    expect(patched.status).toBe(200)
    expect((await cn.engine.getState()).settings).toMatchObject({ checkinHour: 7, retryMinutes: 15, autoCheckin: false })
    expect((await global.engine.getState()).settings).toMatchObject({ checkinHour: 7, retryMinutes: 15, autoCheckin: false })

    // State and refresh routes answer for the requested region only.
    const stateRoute = handlers.get(GLOBAL_CHECKIN_ROUTES.state)!
    const cnState = await invokeRoute(stateRoute, { method: 'GET', url: `${GLOBAL_CHECKIN_ROUTES.state}?region=cn` })
    expect(cnState.body['region']).toBe('cn')
    const globalState = await invokeRoute(stateRoute, { method: 'GET', url: `${GLOBAL_CHECKIN_ROUTES.state}?region=global` })
    expect(globalState.body['region']).toBe('global')
    const refresh = handlers.get(GLOBAL_CHECKIN_ROUTES.refresh)!
    await invokeRoute(refresh, { method: 'POST', url: `${GLOBAL_CHECKIN_ROUTES.refresh}?region=global`, body: {} })
    expect(global.calls.status).toBe(1)
    expect(cn.calls.status).toBe(0)
  })


describe('region=all cross-region manual check-in', () => {
  it('checks in both regions together and skips already checked-in accounts on repeat', async () => {
    const root = await tempRoot()
    const cn = harness({
      stateDir: join(root, 'cn'),
      region: 'cn',
      accounts: [
        { id: '0bffb2aaefc9b482a67ea374', name: '国内插件A', owner: 'plugin' },
        { id: '1cffb2aaefc9b482a67ea375', name: '国内桌面B', owner: 'desktop' },
      ],
    })
    const global = harness({
      stateDir: join(root, 'global'),
      region: 'global',
      accounts: [{ id: '2cffb2aaefc9b482a67ea376', name: '国际插件C', owner: 'plugin' }],
    })
    const { handlers, webCtx } = collectRoutes()
    registerGlobalCheckinRoutes(webCtx as never, { cn: cn.engine, global: global.engine }, () => [])
    const checkin = handlers.get(GLOBAL_CHECKIN_ROUTES.checkin)!
    const first = await invokeRoute(checkin, {
      method: 'POST',
      url: `${GLOBAL_CHECKIN_ROUTES.checkin}?region=all`,
      body: {},
    })
    expect(first.status).toBe(200)
    const summary = (first.body['run'] as { summary: { total: number, claimed: number } }).summary
    // Only the 2 plugin accounts (desktop skipped); both regions together.
    expect(summary.total).toBe(2)
    expect(summary.claimed).toBe(2)
    expect(cn.calls.claim).toBe(1)
    expect(global.calls.claim).toBe(1)

    // Second click: both already checked in → NO new claim in either region.
    const second = await invokeRoute(checkin, {
      method: 'POST',
      url: `${GLOBAL_CHECKIN_ROUTES.checkin}?region=all`,
      body: {},
    })
    const secondSummary = (second.body['run'] as { summary: { already: number, claimed: number } }).summary
    expect(secondSummary.claimed).toBe(0)
    expect(secondSummary.already).toBe(2)
    expect(cn.calls.claim).toBe(1)
    expect(global.calls.claim).toBe(1)
  })
})
})
