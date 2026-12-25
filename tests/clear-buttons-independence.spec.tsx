// @vitest-environment jsdom
/**
 * The two "clear" buttons are separate objects, not one global wipe.
 *
 * Activity log (AccountPool memory) and check-in history (host state files) are
 * written by different routes. They used to share the bare label 「清空」, so a
 * user who clicked one could reasonably believe the other was gone too. These
 * tests pin distinct labels/aria-labels AND that each path leaves the other
 * intact.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UnifiedSettingsPanel } from '../src/client/UnifiedSettingsPanel.tsx'
import { fakeScope, mount, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

const frame = (payload: Record<string, unknown>): string => `${JSON.stringify(payload)}\n`

function usageOf(): Record<string, unknown> {
  return {
    status: 'signed-in', accountId: 'acc-1', accountName: '账号A', region: 'cn', domain: 'www.workbuddy.cn',
    tokenExpiresAtMs: Date.now() + 86_400_000, selectionExplicit: true, enabled: true,
    accounts: [{ accountId: 'acc-1', accountName: '账号A' }],
    models: [{ id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 0.79 }],
    enabledModelIds: ['glm-5.3'], imageModelIds: [], contextBudgets: {},
    credits: { total: 100, expiringSoon: 0, packages: [] },
    pool: {
      enabled: true, autoCheckin: true, checkinSupported: true, targetModelSource: 'free',
      targetModelId: 'glm-5.3', memberAccountIds: ['acc-1'], effectiveMemberAccountIds: ['acc-1'],
      catalog: [{ id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 0.79 }],
      accounts: [{ accountId: 'acc-1', accountName: '账号A', credits: 100, checkedInToday: false, member: true }],
    },
  }
}

function regionState(region: 'cn' | 'global', history: readonly unknown[] = []) {
  return {
    region, plugin: 'dsh-workbuddy-account',
    summary: { total: 1, checkedIn: 1, pending: 0, failed: 0, todayCredits: 25, availableCredits: 702, availableCreditsKnown: 1 },
    settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30 },
    scheduler: { nextRunAtMs: Date.now() + 7_200_000 },
    accounts: [{ id: `${region}-acc-1`, name: `${region} 账号A`, owner: 'plugin', expiresAtMs: Date.now() + 86_400_000,
      cached: { todayCheckedIn: true, todayCredit: 25, availableCredits: 702 } }],
    history: [...history], serverNowMs: Date.now(), source: { exists: true, readErrors: 0 },
  }
}

const historyEntry = { atMs: Date.now() - 3_600_000, trigger: 'auto', summary: { claimed: 1, already: 0, failed: 0, creditsGained: 25 } }

function clearButton(container: HTMLElement, needle: string): HTMLButtonElement | undefined {
  return Array.from(container.querySelectorAll<HTMLButtonElement>('.dsm-workbuddy-pool-log-clear'))
    .find(btn => btn.textContent?.includes(needle))
}

async function mountPage() {
  let history: Record<'cn' | 'global', readonly unknown[]> = {
    cn: [historyEntry], global: [historyEntry],
  }
  const calls: { url: string, init: unknown }[] = []
  // `UnifiedSettingsPanel.request` reads `response.text()` (not `.json()`), and
  // `AccountPool` reads `response.body.getReader()` for NDJSON — provide a real
  // `Response` so both code paths run unchanged.
  vi.stubGlobal('fetch', vi.fn(async (url: unknown, init: unknown) => {
    calls.push({ url: String(url), init })
    const target = String(url)
    if (target.includes('global-checkin/state')) {
      const region = target.includes('region=cn') ? 'cn' : 'global'
      return new Response(JSON.stringify(regionState(region, history[region])), { status: 200 })
    }
    if (target.includes('global-checkin/clear-history')) {
      history = { cn: [], global: [] }
      return new Response(JSON.stringify({ ok: true, states: { cn: regionState('cn', []), global: regionState('global', []) } }), { status: 200 })
    }
    if (target.includes('action=test')) {
      return new Response(
        frame({ action: 'test', modelId: 'glm-5.3' })
          + frame({ row: { accountId: 'acc-1', accountName: '账号A', result: { modelId: 'glm-5.3', outcome: 'ok' } } })
          + frame({ done: true }),
        { status: 200, headers: { 'content-type': 'application/x-ndjson' } },
      )
    }
    return new Response(JSON.stringify(usageOf()), { status: 200 })
  }))
  const m = await mount(UnifiedSettingsPanel as never, {
    t,
    checkinT: t,
    settingsScope: fakeScope({ regions: { cn: { enabled: true }, global: { enabled: false } } }),
    surface: 'settings',
  })
  await m.settle()
  return { m, calls }
}

async function seedActivity(m: Awaited<ReturnType<typeof mountPage>>['m']): Promise<void> {
  const testAll = m.buttons().find(btn => btn.textContent?.includes('row.poolTestAll'))
  expect(testAll, 'header test-all button missing').toBeDefined()
  expect(testAll!.disabled, 'header test-all button should be enabled').toBe(false)
  await m.click(testAll!)
  await m.settle()
  expect(clearButton(m.container, 'row.poolLogClearActivity'), 'the activity log should have an entry').toBeDefined()
}

describe('activity log and check-in history clear independently', () => {
  it('gives the two clear buttons distinct labels and aria-labels', async () => {
    const { m } = await mountPage()
    await seedActivity(m)
    const activity = clearButton(m.container, 'row.poolLogClearActivity')
    const history = clearButton(m.container, 'row.poolLogClearHistory')
    expect(activity).toBeDefined()
    expect(history).toBeDefined()
    expect(activity?.getAttribute('aria-label')).toBe('row.poolLogClearActivity')
    expect(history?.getAttribute('aria-label')).toBe('row.poolLogClearHistory')
    // Neither shows the old ambiguous bare 「Clear」.
    expect(activity?.textContent).not.toBe('row.poolLogClear')
    expect(history?.textContent).not.toBe('row.poolLogClear')
    await m.unmount()
  })

  it('clearing check-in history leaves the activity log intact', async () => {
    const { m, calls } = await mountPage()
    await seedActivity(m)
    await m.click(clearButton(m.container, 'row.poolLogClearHistory')!)
    await m.settle()
    expect(calls.filter(c => c.url.includes('global-checkin/clear-history'))).toHaveLength(1)
    expect(m.container.querySelectorAll('.dswba-unified-history-row')).toHaveLength(0)
    // The activity log's clear button is still enabled and present: its entries
    // survived the check-in history clear.
    const afterActivity = clearButton(m.container, 'row.poolLogClearActivity')
    expect(afterActivity, 'clearing history must not clear the activity log').toBeDefined()
    expect(afterActivity?.disabled).toBe(false)
    await m.unmount()
  })

  it('clearing the activity log does not call the check-in clear-history route', async () => {
    const { m, calls } = await mountPage()
    await seedActivity(m)
    await m.click(clearButton(m.container, 'row.poolLogClearActivity')!)
    await m.settle()
    expect(calls.some(c => c.url.includes('global-checkin/clear-history'))).toBe(false)
    expect(clearButton(m.container, 'row.poolLogClearActivity')).toBeUndefined()
    expect(m.container.querySelectorAll('.dswba-unified-history-row').length).toBeGreaterThan(0)
    await m.unmount()
  })
})
