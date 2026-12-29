// @vitest-environment jsdom
/**
 * User-confirmed card hierarchy on the unified settings page:
 * region pair → five section tabs & panels → shared 网页登录/导出导入 row
 * (inside big card A) → big card B with 「通用设置」「分区设置」 →
 * standalone 活动记录 card → standalone 签到记录 card.
 *
 * B, 活动记录 and 签到记录 stay visible from every section and are outside
 * every tabpanel and big card A; no control is duplicated.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UnifiedSettingsPanel } from '../src/client/UnifiedSettingsPanel.tsx'
import { fakeScope, mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

function usageOf() {
  return {
    status: 'signed-in', region: 'cn', domain: 'www.workbuddy.cn',
    accountId: 'acc-1', accountName: '账号A', tokenExpiresAtMs: Date.now() + 86_400_000,
    selectionExplicit: true, accounts: [{ accountId: 'acc-1', accountName: '账号A' }],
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

async function render() {
  stubFetch(url => ({
    body: String(url).includes('global-checkin/state')
      ? { region: String(url).includes('region=cn') ? 'cn' : 'global', plugin: 'dsh-workbuddy-account',
          summary: { total: 1, checkedIn: 1, pending: 0, failed: 0, todayCredits: 25, availableCredits: 702, availableCreditsKnown: 1 },
          settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30 }, accounts: [], history: [], serverNowMs: Date.now() }
      : usageOf(),
  }))
  const m = await mount(UnifiedSettingsPanel as never, { t, checkinT: t, settingsScope: fakeScope(), surface: 'settings' })
  await m.settle()
  return m
}

const after = (a: Element, b: Element): boolean =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

describe('card hierarchy on the unified settings page', () => {
  it('places the shared tools row in big card A, then big card B, then standalone 活动记录 and 签到记录', async () => {
    const m = await render()
    try {
      const bigA = m.container.querySelector('.dswba-unified-workbuddy')!
      const shared = m.container.querySelector('[data-setting=sharedArea]')!
      const bigB = m.container.querySelector('.dswba-unified-settings-shell')!
      const activity = m.container.querySelector('.dswba-unified-activity-log')!
      const history = m.container.querySelector('.dswba-unified-history')!
      const panels = Array.from(m.container.querySelectorAll('[role=tabpanel]'))
      expect(bigA).not.toBeNull()
      expect(shared).not.toBeNull()
      expect(bigB).not.toBeNull()
      expect(activity).not.toBeNull()
      expect(history).not.toBeNull()
      expect(panels.length).toBeGreaterThan(0)

      // Shared 网页登录 row lives in big card A, after all tabpanels.
      expect(bigA.contains(shared)).toBe(true)
      expect(shared.querySelector('.dsm-workbuddy-pool-tools')).not.toBeNull()
      for (const panel of panels) {
        expect(after(panel, shared)).toBe(true)
        expect(panel.contains(shared)).toBe(false)
      }
      // Big card B, 活动记录 and 签到记录 are all outside big card A and every tabpanel.
      for (const card of [bigB, activity, history]) {
        expect(bigA.contains(card)).toBe(false)
        expect(card.closest('[role=tabpanel]')).toBeNull()
        expect(after(bigA, card)).toBe(true)
      }
      expect(after(bigB, activity)).toBe(true)
      expect(after(activity, history)).toBe(true)

      const cards = Array.from(bigB.querySelectorAll('.dswba-unified-settings-card'))
      expect(cards).toHaveLength(3)
      expect(cards[0]?.textContent).toContain('unified.general.title')
      expect(cards[1]?.textContent).toContain('unified.regional.title')
      expect(cards[2]?.textContent).toContain('unified.singleRegion.title')
      expect(activity.querySelector('.dsm-workbuddy-pool-log')).not.toBeNull()
      expect(activity.contains(history)).toBe(false)

      // No duplicate rendering anywhere on the page.
      expect(m.container.querySelectorAll('.dsm-workbuddy-pool-tools')).toHaveLength(1)
      expect(m.container.querySelectorAll('[data-setting=sharedArea]')).toHaveLength(1)
      expect(m.container.querySelectorAll('.dswba-unified-settings-cards')).toHaveLength(1)
      expect(m.container.querySelectorAll('.dswba-unified-settings-card')).toHaveLength(3)
      expect(m.container.querySelectorAll('.dsm-workbuddy-pool-log')).toHaveLength(1)
      expect(m.container.querySelectorAll('.dswba-unified-history')).toHaveLength(1)
    } finally {
      await m.unmount()
    }
  })

  it('keeps big card B, 活动记录 and 签到记录 visible when switching between the five tabs', async () => {
    const m = await render()
    try {
      for (const id of ['accounts', 'models', 'diag', 'ledger', 'sdk']) {
        const tab = m.container.querySelector(`#dsm-workbuddy-tab-${id}`)!
        await m.click(tab)
        const bigB = m.container.querySelector('.dswba-unified-settings-shell')!
        const activity = m.container.querySelector('.dswba-unified-activity-log')!
        const history = m.container.querySelector('.dswba-unified-history')!
        expect(bigB.querySelectorAll('.dswba-unified-settings-card')).toHaveLength(3)
        expect(bigB.querySelector('.dswba-unified-settings-card')?.getBoundingClientRect().height).toBeGreaterThanOrEqual(0)
        expect(activity.textContent).toContain('row.poolLogTitle')
        expect(history).not.toBeNull()
        expect(bigB.closest('[role=tabpanel]')).toBeNull()
        expect(activity.closest('[role=tabpanel]')).toBeNull()
        expect(history.closest('[role=tabpanel]')).toBeNull()
      }
    } finally {
      await m.unmount()
    }
  })
})
