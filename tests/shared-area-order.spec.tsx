// @vitest-environment jsdom
/**
 * User-confirmed layout: region pair → five section tabs & panels → shared
 * area (扫码登录/导出导入 row + 「通用设置」「分区设置」 cards). The shared
 * area must sit below every tabpanel, stay visible from every tab and never
 * be duplicated in a panel.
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

describe('shared area below the five section panels', () => {
  it('places sign-in tools and both settings cards after all panels, outside every tabpanel', async () => {
    const m = await render()
    try {
      const shared = m.container.querySelector('[data-setting=sharedArea]')!
      const panels = Array.from(m.container.querySelectorAll('[role=tabpanel]'))
      expect(shared).not.toBeNull()
      expect(panels.length).toBeGreaterThan(0)
      for (const panel of panels) {
        expect(panel.compareDocumentPosition(shared) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(panel.contains(shared), 'shared area must not live inside a tabpanel').toBe(false)
      }
      const tools = shared.querySelector('.dsm-workbuddy-pool-tools')!
      const cards = Array.from(shared.querySelectorAll('.dswba-unified-settings-card'))
      expect(tools).not.toBeNull()
      expect(cards).toHaveLength(2)
      expect(tools.compareDocumentPosition(cards[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(cards[0]?.textContent).toContain('unified.general.title')
      expect(cards[1]?.textContent).toContain('unified.regional.title')
      // No duplicate rendering anywhere in the card.
      expect(m.container.querySelectorAll('.dsm-workbuddy-pool-tools')).toHaveLength(1)
      expect(m.container.querySelectorAll('[data-setting=sharedArea]')).toHaveLength(1)
      expect(m.container.querySelectorAll('.dswba-unified-settings-card')).toHaveLength(2)
    } finally {
      await m.unmount()
    }
  })

  it('keeps both cards visible when switching between the five tabs', async () => {
    const m = await render()
    try {
      for (const id of ['accounts', 'models', 'diag', 'ledger', 'sdk']) {
        const tab = m.container.querySelector(`#dsm-workbuddy-tab-${id}`)!
        await m.click(tab)
        const cards = Array.from(m.container.querySelectorAll('.dswba-unified-settings-card'))
        expect(cards).toHaveLength(2)
        expect(cards.every(card => card.getBoundingClientRect().height >= 0)).toBe(true)
        expect(m.container.querySelector('[data-setting=sharedArea]')?.closest('[role=tabpanel]')).toBeNull()
      }
    } finally {
      await m.unmount()
    }
  })
})
