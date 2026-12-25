// @vitest-environment jsdom
/**
 * 「可用积分合计没有自动刷新」: the unified settings page must fold /usage
 * balances into the check-in engine WITHOUT the user pressing 「刷新状态」.
 *
 * The 15s `/state` poll alone never moved `availableCredits` because that
 * figure lives in the check-in engine's persisted cache. This spec mounts the
 * real panel and asserts the observed balances are posted to both regions and
 * the total changes as credits are spent.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UnifiedSettingsPanel } from '../src/client/UnifiedSettingsPanel.tsx'
import { fakeScope, mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

function checkinState(availableCredits: number, known = 1) {
  return {
    region: 'cn', plugin: { id: 'dsh-workbuddy-account', version: '1.0.7' },
    summary: { total: 1, checkedIn: 1, pending: 0, failed: 0, todayCredits: 25,
      availableCredits, availableCreditsKnown: known },
    settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30 },
    accounts: [], history: [], serverNowMs: Date.now(),
  }
}

function usageOf(credits: number | undefined, pollIntervalMs = 300_000) {
  return {
    status: 'signed-in', region: 'cn', domain: 'www.workbuddy.cn',
    accountId: 'acc-1', accountName: '账号A', tokenExpiresAtMs: Date.now() + 86_400_000,
    selectionExplicit: true, accounts: [{ accountId: 'acc-1', accountName: '账号A' }],
    models: [{ id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 0.79 }],
    enabledModelIds: ['glm-5.3'], imageModelIds: [], contextBudgets: {},
    ...credits === undefined ? {} : { credits: { total: credits, packages: [], expiringSoon: 0 } },
    pollIntervalMs,
    pool: {
      enabled: true, autoCheckin: true, checkinSupported: true, targetModelSource: 'free',
      targetModelId: 'glm-5.3', memberAccountIds: ['acc-1'], effectiveMemberAccountIds: ['acc-1'],
      catalog: [{ id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 0.79 }],
      accounts: [{ accountId: 'acc-1', accountName: '账号A', ...credits === undefined ? {} : { credits }, checkedInToday: false, member: true }],
    },
  }
}

function totalText(container: Element): string {
  const cards = Array.from(container.querySelectorAll('.dswba-unified-summary-card, .dswba-summary-card'))
  for (const card of cards) {
    if ((card.textContent ?? '').includes('unified.summary.totalCredits')) {
      return (card.textContent ?? '').replace(/\s+/g, ' ').trim()
    }
  }
  return container.textContent ?? ''
}

async function render(cnCredits: number | undefined, globalCredits: number | undefined, known = 1) {
  const states: Record<string, any> = {
    cn: checkinState(1000, known),
    global: checkinState(1000, known),
  }
  const balancePosts: { region: string, entries: unknown[] }[] = []
  const refreshPosts: { url: string, body: unknown }[] = []
  const stub = stubFetch((url, init) => {
    const body = init?.body === undefined ? {} : JSON.parse(String(init.body))
    if (url.includes('/global-checkin/balances?')) {
      const region = url.includes('region=cn') ? 'cn' : 'global'
      balancePosts.push({ region, entries: body.entries ?? [] })
      for (const entry of body.entries ?? []) {
        const current = states[region]
        current.summary.availableCredits = Math.round(Number(entry.availableCredits))
        current.summary.availableCreditsKnown = Math.max(1, Number(current.summary.availableCreditsKnown) || 0)
      }
      return { body: { ok: true, updated: (body.entries ?? []).length, state: states[region] } }
    }
    if (url.includes('/global-checkin/refresh?')) {
      refreshPosts.push({ url, body })
      return { body: { ok: true, run: { summary: {} } } }
    }
    if (url.includes('/global-checkin/state?')) {
      const region = url.includes('region=cn') ? 'cn' : 'global'
      return { body: states[region] }
    }
    if (url.includes('usage?region=global')) {
      return { body: globalCredits === undefined ? { status: 'signed-out', accounts: [] } : usageOf(globalCredits) }
    }
    return { body: usageOf(cnCredits) }
  })
  const m = await mount(UnifiedSettingsPanel as never, { t, checkinT: t, settingsScope: fakeScope(), surface: 'settings' })
  await m.settle()
  return { m, stub, states, balancePosts, refreshPosts }
}

describe('available credits auto-refresh from /usage', () => {
  it('posts observed credits for both regions and updates the total without clicking 刷新状态', async () => {
    const { m, stub, balancePosts, refreshPosts } = await render(740, 260)
    try {
      const regions = new Set(balancePosts.map(p => p.region))
      expect(regions).toEqual(new Set(['cn', 'global']))
      expect(balancePosts.some(p => p.entries.some((e: any) => e.accountId === 'acc-1' && e.availableCredits === 740))).toBe(true)
      expect(balancePosts.some(p => p.entries.some((e: any) => e.accountId === 'acc-1' && e.availableCredits === 260))).toBe(true)
      // Both regions started at 1000 each (total 2000); /usage balances
      // 740 + 260 replaced them without any manual 「刷新状态」 click.
      expect(totalText(m.container)).toContain('1000')
      expect(totalText(m.container)).toContain('cn=740|global=260')
      expect(stub.some(call => call.url.includes('/global-checkin/refresh?'))).toBe(false)
      expect(refreshPosts).toHaveLength(0)
    } finally {
      await m.unmount()
    }
  })

  it('keeps the total unknown (—) when no region has a measured balance', async () => {
    const { m } = await render(undefined, undefined, 0)
    try {
      expect(totalText(m.container)).toContain('—')
    } finally {
      await m.unmount()
    }
  })
})
