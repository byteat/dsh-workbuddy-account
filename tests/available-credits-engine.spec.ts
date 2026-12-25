/**
 * 「可用积分合计」auto-refresh: engine-side balance ingestion from `/usage`.
 *
 * The check-in summary's `availableCredits` is computed from persisted
 * `state.cache`. Before this rule, only a manual 「刷新状态」 or a daily
 * check-in wrote that cache, so credits spent in chat left the total stale.
 * `/usage` already reads the same upstream billing route — feeding those
 * figures into the cache keeps the total fresh with zero extra upstream calls.
 */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, describe, expect, it } from 'vitest'
import { createGlobalCheckinEngine } from '../src/global-checkin.ts'
import { GLOBAL_CHECKIN_ROUTES, registerGlobalCheckinRoutes } from '../src/global-checkin-host.ts'

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

function harness(nowMs = new Date(2026, 11, 25, 9, 0, 0).getTime()) {
  const root = join(tmpdir(), `dsh-wba-credits-${Math.random().toString(36).slice(2)}`)
  roots.push(root)
  const id = '0bffb2aaefc9b482a67ea374'
  const account = {
    id, accountName: '账号A', domain: 'www.workbuddy.ai', source: 'dsh',
    credentialOwner: 'plugin', tokenExpiresAtMs: nowMs + 86_400_000, filePath: `/vault/${id}.json`,
  }
  const credential = {
    accessToken: 'access-token', refreshToken: 'refresh-token', expiresAtMs: nowMs + 86_400_000,
    domain: 'www.workbuddy.ai', uid: `uid-${id}`, nickname: '账号A',
    source: 'dsh', owner: 'plugin', filePath: account.filePath,
  }
  const calls = { status: 0, credits: 0 }
  const store = {
    accounts: async () => [account],
    credentialFor: async (key: string) => key === id ? credential : undefined,
  }
  const client = {
    fetchCheckinStatus: async () => {
      calls.status += 1
      return { active: true, todayCheckedIn: true, streakDays: 5, dailyCredit: 25, todayCredit: 25,
        isStreakDay: false, nextStreakDay: 6, streakBonusDays: 0, streakBonusCredit: 0,
        cumulativeDays: 5, totalCredits: 350 }
    },
    claimDailyCheckin: async () => ({ credit: 25, streakDays: 5, isStreakDay: false, todayCredit: 25, totalCredits: 350 }),
    fetchCredits: async () => { calls.credits += 1; return { total: 702, packages: [], expiringSoon: 0 } },
  }
  const engine = createGlobalCheckinEngine({
    region: 'global', store: store as never, client: client as never,
    stateDir: root, now: () => nowMs, wait: async () => {}, salt: 'test-salt',
  })
  return { engine, calls, id, nowMs, root }
}

describe('available credits auto-refresh (engine)', () => {
  it('syncBalances updates summary.availableCredits with zero upstream requests and never fabricates 0', async () => {
    const { engine, calls, id, nowMs } = harness()
    const before = await engine.getState()
    expect(before.summary.availableCreditsKnown).toBe(0)
    expect(before.summary.availableCredits).toBe(0)

    // Unknown balances stay unknown: only a measured figure makes known > 0.
    expect(await engine.syncBalances([{ accountId: id, availableCredits: Number.NaN, atMs: nowMs }]))
      .toEqual({ updated: 0 })
    expect((await engine.getState()).summary.availableCreditsKnown).toBe(0)

    const result = await engine.syncBalances([{ accountId: id, availableCredits: 702, atMs: nowMs }])
    expect(result).toEqual({ updated: 1 })
    const after = await engine.getState()
    expect(after.summary.availableCredits).toBe(702)
    expect(after.summary.availableCreditsKnown).toBe(1)
    expect(calls.credits).toBe(0)
    expect(calls.status).toBe(0)

    // A later /usage reading lowers the total as credits are spent.
    await engine.syncBalances([{ accountId: id, availableCredits: 640, atMs: nowMs + 60_000 }])
    expect((await engine.getState()).summary.availableCredits).toBe(640)
    expect(calls.credits).toBe(0)

    // A late answer from an older /usage snapshot must not roll back a newer one.
    await engine.syncBalances([{ accountId: id, availableCredits: 702, atMs: nowMs }])
    expect((await engine.getState()).summary.availableCredits).toBe(640)
    expect(calls.credits).toBe(0)

  })

  it('auto refresh skips accounts with a fresh ingested balance; manual refresh always re-reads', async () => {
    const { engine, calls, id, nowMs } = harness()
    // Mark today checked in with a fresh balance ingested from /usage.
    await engine.getState()
    engine._state().cache[id] = { ...engine._state().cache[id], todayCheckedIn: true, checkedDay: '2026-12-25',
      availableCredits: 640, balanceAtMs: nowMs }
    const auto = await engine.refreshStatuses({ freshWindowMs: 300_000 })
    expect(auto.ok).toBe(true)
    expect(auto.run?.rows[0]?.status).toBe('ok')
    expect(calls.credits).toBe(0)
    expect(calls.status).toBe(0)
    expect((await engine.getState()).summary.availableCredits).toBe(640)

    // Manual refresh (no freshWindowMs) pays the one read-only billing query.
    const manual = await engine.refreshStatuses({})
    expect(manual.ok).toBe(true)
    expect(calls.credits).toBe(1)
    expect((await engine.getState()).summary.availableCredits).toBe(702)
  })

  it('exposes POST /global-checkin/balances and forwards freshWindowMs on refresh', async () => {
    const { engine, calls, id, nowMs } = harness()
    const captured: { path: string, handler: (req: never, res: never) => Promise<void> }[] = []
    const webCtx = {
      effect: (fn: () => () => void) => { fn(); return () => {} },
      webServer: { register: (entry: { path: string, handler: (req: never, res: never) => Promise<void> }) => { captured.push(entry); return () => {} } },
    }
    registerGlobalCheckinRoutes(webCtx as never, engine as never, () => ['127.0.0.1'])
    const post = async (path: string, body: unknown) => {
      const entry = captured.find(c => c.path === path)
      if (entry === undefined) throw new Error(`missing route ${path}`)
      let code = 0
      let payload = ''
      const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
        method: 'POST', url: `${path}?region=global`,
        headers: { host: '127.0.0.1:62283', origin: 'http://127.0.0.1' },
      })
      const res = { writeHead: (s: number) => { code = s }, write: (c: string) => { payload += c }, end: (c?: string) => { if (c) payload += c } }
      await entry.handler(req as never, res as never)
      return { code, body: JSON.parse(payload) }
    }
    const bad = await post(GLOBAL_CHECKIN_ROUTES.balances, { entries: [{ accountId: id, availableCredits: 'bad' }] })
    expect(bad.code).toBe(400)

    const ok = await post(GLOBAL_CHECKIN_ROUTES.balances, { entries: [{ accountId: id, availableCredits: 588, atMs: nowMs }] })
    expect(ok.code).toBe(200)
    expect(ok.body.updated).toBe(1)
    expect(ok.body.state.summary.availableCredits).toBe(588)
    expect(calls.credits).toBe(0)

    await engine.getState()
    engine._state().cache[id] = { ...engine._state().cache[id], todayCheckedIn: true, checkedDay: '2026-12-25', balanceAtMs: nowMs }
    const refresh = await post(GLOBAL_CHECKIN_ROUTES.refresh, { freshWindowMs: 300_000 })
    expect(refresh.code).toBe(200)
    expect(calls.credits).toBe(0)
    expect(refresh.body.state.summary.availableCredits).toBe(588)
  })
})
