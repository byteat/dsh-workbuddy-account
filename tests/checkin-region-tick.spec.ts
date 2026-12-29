/**
 * Domestic and international automatic check-in share ONE policy (±30 minutes
 * around the chosen hour, independent per-region random targets), but each
 * region only runs on its own target. A due region must never force the other
 * region to check in early — the 1.5.0 host tick did exactly that and made CN
 * accounts check in right after midnight whenever the global schedule fired.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { alignedRegionTick, tickRegionCheckin } from '../src/checkin-tick.ts'
import {
  createGlobalCheckinEngine,
  decideScheduler,
  randomCheckinTargetFor,
  PLUGIN_ID,
  CHECKIN_JITTER_MINUTES,
  type GlobalCheckinSettings,
} from '../src/global-checkin.ts'

const roots: string[] = []
afterEach(async () => {
  // Engines persist their tick bookkeeping asynchronously; let in-flight writes
  // finish before removing the temp root (otherwise rename hits ENOENT).
  await new Promise(resolve => setTimeout(resolve, 80))
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 50 })))
})

const ACCOUNT_ID = '0bffb2aaefc9b482a67ea374'

function makeEngine(region: 'cn' | 'global', stateDir: string, clock: { nowMs: number }) {
  const calls = { status: 0, claim: 0 }
  const domain = region === 'cn' ? 'www.codebuddy.cn' : 'www.workbuddy.ai'
  const credential = {
    accessToken: 'fixture-access', refreshToken: 'fixture-refresh',
    expiresAtMs: clock.nowMs + 86_400_000, domain, uid: `uid-${region}`, nickname: '账号A',
    source: 'dsh', owner: 'plugin', filePath: `/vault/${ACCOUNT_ID}.json`,
  }
  const engine = createGlobalCheckinEngine({
    region,
    store: {
      accounts: async () => [{
        id: ACCOUNT_ID, accountName: '账号A', domain, source: 'dsh', credentialOwner: 'plugin',
        tokenExpiresAtMs: clock.nowMs + 86_400_000, filePath: `/vault/${ACCOUNT_ID}.json`,
      }],
      credentialFor: async () => credential,
    } as never,
    client: {
      fetchCheckinStatus: async () => {
        calls.status += 1
        return { active: true, todayCheckedIn: false, streakDays: 1, dailyCredit: 25, todayCredit: 0, cumulativeDays: 1, totalCredits: 25 }
      },
      claimDailyCheckin: async () => {
        calls.claim += 1
        return { credit: 25, streakDays: 1, isStreakDay: false, todayCredit: 25, totalCredits: 50 }
      },
      fetchCredits: async () => ({ total: 50, packages: [], expiringSoon: 0 }),
      refreshToken: async () => {},
    } as never,
    stateDir,
    now: () => clock.nowMs,
    wait: async () => {},
  })
  return { engine, calls }
}

describe('automatic check-in is one shared ±30 minute policy per region', () => {
  it('uses the same ±30 minute window and independent random targets for CN and global', () => {
    const day = new Date(2026, 11, 27, 12, 0, 0).getTime()
    const center = new Date(2026, 11, 27, 8, 0, 0).getTime()
    const half = CHECKIN_JITTER_MINUTES * 60_000
    const cnTarget = randomCheckinTargetFor(day, 8, `${PLUGIN_ID}/cn`)
    const globalTarget = randomCheckinTargetFor(day, 8, PLUGIN_ID)
    for (const target of [cnTarget, globalTarget]) {
      expect(target).toBeGreaterThanOrEqual(center - half)
      expect(target).toBeLessThanOrEqual(center + half)
    }
    expect(cnTarget).not.toBe(globalTarget)
    const settings: GlobalCheckinSettings = { autoCheckin: true, checkinHour: 8, retryMinutes: 30, minSpacingMs: 600, includeAccountIds: [], excludeAccountIds: [] }
    for (const target of [cnTarget, globalTarget]) {
      expect(decideScheduler(target - 60_000, settings, null, 1, target).action).toBe('idle')
      expect(decideScheduler(target, settings, null, 1, target)).toMatchObject({ action: 'run', reason: 'scheduled' })
    }
  })

  it('never runs the other region when one region is due (CN and global both directions)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'wb-checkin-region-tick-'))
    roots.push(root)
    const clock = { nowMs: new Date(2026, 11, 27, 0, 5, 0).getTime() }
    const cn = makeEngine('cn', join(root, 'cn'), clock)
    const global = makeEngine('global', join(root, 'global'), clock)
    const ran: string[] = []
    const engines = { cn: cn.engine, global: global.engine }

    // Just after midnight: neither region's 08:00 ± 30 min window has arrived.
    let result = await tickRegionCheckin('cn', engines, region => { ran.push(region) })
    expect(result).toMatchObject({ ran: false })
    result = await tickRegionCheckin('global', engines, region => { ran.push(region) })
    expect(result).toMatchObject({ ran: false })
    expect([cn.calls.status, cn.calls.claim, global.calls.status, global.calls.claim]).toEqual([0, 0, 0, 0])

    const day = clock.nowMs
    const cnTarget = randomCheckinTargetFor(day, 8, `${PLUGIN_ID}/cn`)
    const globalTarget = randomCheckinTargetFor(day, 8, PLUGIN_ID)
    // One minute before CN's own target: still nothing runs.
    clock.nowMs = cnTarget - 60_000
    result = await tickRegionCheckin('cn', engines, region => { ran.push(region) })
    expect(result).toMatchObject({ ran: false })
    expect(cn.calls.claim).toBe(0)

    // At CN's target only CN runs; global stays untouched even if global's own target is still ahead.
    clock.nowMs = cnTarget
    result = await tickRegionCheckin('cn', engines, region => { ran.push(region) })
    expect(result).toMatchObject({ ran: true })
    expect(cn.calls.claim).toBe(1)
    expect(global.calls.status + global.calls.claim).toBe(0)

    // Global runs only at its own target; CN's counts do not change.
    clock.nowMs = globalTarget
    const cnBefore = { ...cn.calls }
    result = await tickRegionCheckin('global', engines, region => { ran.push(region) })
    expect(result).toMatchObject({ ran: true })
    expect(global.calls.claim).toBe(1)
    expect(cn.calls).toEqual(cnBefore)
    expect(ran).toEqual(['cn', 'global'])
  })

  it('keeps the legacy CN midnight pool timer out of the host wiring', async () => {
    const source = await readFile(new URL('../src/index.ts', import.meta.url), 'utf8')
    expect(source).not.toContain('checkinEngines[other].runCheckin')
    expect(source).not.toContain('autoCheckinRegions(')
    expect(source).not.toContain('.startScheduler(')
    expect(source).toContain('alignedRegionTick(')
    expect(source).toContain('alignSharedCheckinSettings,')
    expect(source).toContain('if (!decision.aligned)')
  })

  it('skips the entire tick when shared settings alignment fails (no stale checkinHour=0 check-in)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'wb-checkin-align-fail-'))
    roots.push(root)
    const clock = { nowMs: new Date(2026, 11, 27, 0, 5, 0).getTime() }
    const cn = makeEngine('cn', join(root, 'cn'), clock)
    const global = makeEngine('global', join(root, 'global'), clock)
    const engines = { cn: cn.engine, global: global.engine }
    const ran: string[] = []

    // Alignment failure must NEVER reach either engine's tick.
    const failed = await alignedRegionTick(async () => false, 'cn', engines, region => { ran.push(region) })
    expect(failed).toEqual({ aligned: false, ran: false, nextRunAtMs: undefined })
    expect([cn.calls.status, cn.calls.claim, global.calls.status, global.calls.claim]).toEqual([0, 0, 0, 0])
    expect(ran).toEqual([])

    // Once alignment succeeds, normal due-window rules apply again.
    const ok = await alignedRegionTick(async () => true, 'cn', engines, region => { ran.push(region) })
    expect(ok.aligned).toBe(true)
    expect(ok.ran).toBe(false)
    expect(cn.calls.claim).toBe(0)
  })
})
