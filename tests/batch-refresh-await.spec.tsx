// @vitest-environment jsdom
/**
 * v1.5.4 — a batch ends only after the post-batch usage re-read has landed.
 *
 * The previous code called `onRefresh?.()` without awaiting, so the shared
 * runner's `finally` (which clears the busy flag / button loading state) ran
 * while the two region usage documents were still in flight. The buttons went
 * idle too early — a second click could start a duplicate batch and the panel
 * still showed pre-batch numbers.
 *
 * These tests execute the real components/runner:
 *  1. UnifiedSettingsPanel top-row 「测试账号」 stays disabled/busy until BOTH
 *     regions' /usage requests (cn first, then global) have resolved.
 *  2. `runPoolBatch` holds its busy state until a pending `onRefresh` settles,
 *     and a rejected `onRefresh` is NOT reported as a failed batch.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UnifiedSettingsPanel } from '../src/client/UnifiedSettingsPanel.tsx'
import { runPoolBatch } from '../src/client/AccountPool.tsx'
import { fakeScope, mount, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

const NOW = Date.now()

function accountRow(region: 'cn' | 'global', index: number) {
  const id = `${region}-acc-${index}`
  return {
    id,
    accountId: id,
    accountName: region === 'cn' ? `国内账号${index}` : `国际账号${index}`,
    domain: region === 'cn' ? 'www.workbuddy.cn' : 'www.workbuddy.ai',
    source: 'dsh',
    credentialOwner: 'plugin',
    tokenExpiresAtMs: NOW + 86_400_000,
    selected: index === 1,
    ordinal: index,
  }
}

function usageOf(region: 'cn' | 'global'): Record<string, any> {
  const rows = [accountRow(region, 1), accountRow(region, 2)]
  return {
    status: 'signed-in',
    region,
    domain: region === 'cn' ? 'www.workbuddy.cn' : 'www.workbuddy.ai',
    accountId: rows[0]!.id,
    accountName: rows[0]!.accountName,
    tokenExpiresAtMs: NOW + 86_400_000,
    selectionExplicit: true,
    accounts: rows,
    models: [{ id: 'free-1', name: 'Free One', creditMultiplier: 0 }],
    enabledModelIds: ['free-1'],
    imageModelIds: [],
    contextBudgets: {},
    offModelIds: [],
    credits: { total: 100, expiringSoon: 0, packages: [] },
    pool: {
      enabled: true,
      autoCheckin: true,
      checkinSupported: true,
      targetModelSource: 'free',
      targetModelId: 'free-1',
      memberAccountIds: [rows[0]!.id],
      effectiveMemberAccountIds: [rows[0]!.id],
      catalog: [{ id: 'free-1', name: 'Free One', creditMultiplier: 0 }],
      accounts: rows.map((row, index) => ({
        accountId: row.accountId,
        accountName: row.accountName,
        credits: 100 - index * 10,
        checkedInToday: false,
        member: index === 0,
        current: index === 0,
      })),
    },
  }
}

function checkinState(region: 'cn' | 'global'): Record<string, any> {
  return {
    region,
    plugin: 'dsh-workbuddy-account',
    summary: { total: 2, checkedIn: 0, pending: 2, failed: 0, todayCredits: 0, availableCredits: 0, availableCreditsKnown: 0 },
    settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30 },
    scheduler: { nextRunAtMs: NOW + 3_600_000 },
    accounts: [],
    history: [],
    serverNowMs: NOW,
    source: { exists: true, readErrors: 0 },
  }
}

function responseOf(body: unknown, contentType = 'application/json') {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return {
    ok: true,
    status: 200,
    headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? contentType : null },
    text: async () => text,
    json: async () => JSON.parse(text) as unknown,
    body: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(text))
        controller.close()
      },
    }),
  }
}

interface HeldUsage { region: 'cn' | 'global', release: () => void }

async function mountWithHeldUsage() {
  let holdUsage = false
  const held: HeldUsage[] = []
  const calls: { url: string, init: any }[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: any, init: any) => {
    const target = String(url)
    const region: 'cn' | 'global' = target.includes('region=cn') ? 'cn' : 'global'
    const method = String(init?.method ?? 'GET')
    calls.push({ url: target, init: init ?? {} })
    if (target.includes('/usage')) {
      if (holdUsage) {
        // Pending until the test releases it: models the in-flight post-batch
        // usage re-read of ONE region.
        return await new Promise((resolve) => {
          held.push({ region, release: () => resolve(responseOf(usageOf(region))) })
        })
      }
      return responseOf(usageOf(region))
    }
    if (target.includes('global-checkin/state')) return responseOf(checkinState(region))
    if (target.includes('global-checkin/checkin') || target.includes('global-checkin/refresh')) {
      return responseOf({
        ok: true,
        run: { summary: { ok: 2, failed: 0, claimed: 0, already: 2, skipped: 0, creditsGained: 0 } },
        state: checkinState(region),
      })
    }
    if (target.includes('/pool?') && method === 'POST') {
      // The streamed test batch: one cn row + one global row, then done.
      const lines = [
        JSON.stringify({ action: 'test', modelId: 'free-1' }),
        JSON.stringify({ row: { accountId: 'cn-acc-1', accountName: '国内账号1', region: 'cn', result: { modelId: 'free-1', outcome: 'ok' } } }),
        JSON.stringify({ row: { accountId: 'global-acc-1', accountName: '国际账号1', region: 'global', result: { modelId: 'free-1', outcome: 'ok' } } }),
        JSON.stringify({ done: true }),
        '',
      ].join('\n')
      return responseOf(lines, 'application/x-ndjson')
    }
    return responseOf({})
  }))
  const m = await mount(UnifiedSettingsPanel as never, {
    t,
    checkinT: t,
    settingsScope: fakeScope({}),
    surface: 'settings',
  })
  await m.settle()
  return {
    m,
    held,
    calls,
    holdUsage: () => { holdUsage = true },
  }
}

describe('batch waits for the post-batch usage refresh (v1.5.4)', () => {
  it('keeps the top-row test button busy/disabled until BOTH regions usage refreshes resolve', async () => {
    const { m, held, calls, holdUsage } = await mountWithHeldUsage()
    const button = (): HTMLButtonElement => {
      const found = m.container.querySelector<HTMLButtonElement>('.dswba-unified-head-actions button[data-action="test"]')
      if (found === null) throw new Error('top action row test button is missing')
      return found
    }
    try {
      expect(button().disabled).toBe(false)
      holdUsage()
      await m.click(button())
      await m.settle()

      // The batch itself was sent with the two-region scope and finished its stream.
      const posts = calls.filter(call => call.url.includes('/pool?') && call.init?.method === 'POST')
      expect(posts).toHaveLength(1)
      expect(JSON.parse(String(posts[0]!.init.body))).toEqual({ scope: 'all' })
      // A usage re-read was issued for BOTH regions and is still pending.
      expect(held.map(item => item.region).sort()).toEqual(['cn', 'global'])

      // While the refresh is pending the button stays busy (disabled + running label):
      // a second click cannot start a duplicate batch.
      expect(button().disabled).toBe(true)
      expect(button().textContent ?? '').toContain('row.poolTesting')

      // Resolve cn only → STILL busy, because the global refresh has not landed.
      held.find(item => item.region === 'cn')!.release()
      await m.settle()
      expect(button().disabled).toBe(true)
      expect(button().textContent ?? '').toContain('row.poolTesting')

      // Resolve global → both refreshes are done → busy clears and the label returns.
      held.find(item => item.region === 'global')!.release()
      await m.settle()
      expect(button().disabled).toBe(false)
      expect(button().textContent ?? '').toContain('row.poolTestAll')
    } finally {
      await m.unmount()
    }
  })

  it('holds the shared runner busy until a pending onRefresh settles and never reports a refresh rejection as a batch failure', async () => {
    const growthBody = {
      action: 'growth-redeem',
      rows: [{ accountId: 'cn-acc-1', accountName: '国内账号1', region: 'cn', status: 'claimed', credit: 5 }],
    }
    vi.stubGlobal('fetch', vi.fn(async () => responseOf(growthBody)))

    const events: string[] = []
    const errors: (string | undefined)[] = []
    let releaseRefresh!: () => void
    const refreshGate = new Promise<void>((resolve) => { releaseRefresh = resolve })
    const running = runPoolBatch({
      t,
      action: 'growth-redeem',
      region: 'cn',
      scopeAll: true,
      announcedCount: 1,
      labels: { current: new Map() },
      appendLog: () => {},
      onRefresh: async () => {
        events.push('refresh-start')
        await refreshGate
        events.push('refresh-reject')
        throw new Error('refresh failed')
      },
      isMounted: () => true,
      onBusy: (busy) => { events.push(`busy:${busy ?? 'clear'}`) },
      onError: (message) => { errors.push(message) },
    })

    // Let the fetch → row logging → onRefresh start.
    for (let turn = 0; turn < 50 && !events.includes('refresh-start'); turn += 1) {
      await new Promise(resolve => setTimeout(resolve, 0))
    }
    expect(events).toContain('refresh-start')
    // Busy is held while the refresh promise is pending — it must NOT clear yet.
    expect(events).not.toContain('busy:clear')
    expect(events[0]).toBe('busy:growth-redeem')

    releaseRefresh()
    await running
    // The refresh rejection is swallowed (it is display freshness only): the
    // completed batch is not reported through onError, and busy clears last.
    expect(errors).not.toContain('refresh failed')
    expect(events[events.length - 1]).toBe('busy:clear')
    expect(events).toContain('refresh-reject')
  })
})
