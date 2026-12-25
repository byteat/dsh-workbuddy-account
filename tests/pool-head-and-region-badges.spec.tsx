// @vitest-environment jsdom
/**
 * User's latest settings-page review:
 *
 *  1. The 「本池如何挑选账号」 disclosure is gone.
 *  2. "国内版与国际版是完全独立的两个账号池…" sits immediately BEFORE
 *     "免费模型并非无限量…" in the pool heading.
 *  3. Both regions show their 「当前使用」 badge side by side, in the same
 *     `.dsm-workbuddy-pool-current-badge` pill and `row.poolCurrentHeader`
 *     format, without switching tabs.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WorkBuddyCard } from '../src/client/WorkBuddyCard.tsx'
import { fakeScope, mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

function usageOf(region: 'cn' | 'global', accountName: string) {
  return {
    status: 'signed-in', region, domain: region === 'cn' ? 'www.workbuddy.cn' : 'www.workbuddy.ai',
    accountId: `${region}-acc`, accountName, tokenExpiresAtMs: Date.now() + 86_400_000,
    selectionExplicit: true, accounts: [{ accountId: `${region}-acc`, accountName }],
    models: [{ id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 0.79 }],
    enabledModelIds: ['glm-5.3'], imageModelIds: [], contextBudgets: {},
    credits: { total: 100, expiringSoon: 0, packages: [] },
    pool: {
      enabled: true, autoCheckin: true, checkinSupported: true, targetModelSource: 'free',
      targetModelId: '', memberAccountIds: [`${region}-acc`], effectiveMemberAccountIds: [`${region}-acc`],
      catalog: [{ id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 0.79 }],
      accounts: [{ accountId: `${region}-acc`, accountName, credits: 100, checkedInToday: false, member: true, current: true }],
    },
  }
}

async function render() {
  stubFetch(url => ({
    body: String(url).includes('region=global') ? usageOf('global', '国际账号A') : usageOf('cn', '国内账号A'),
  }))
  return mount(WorkBuddyCard, { t, settingsScope: fakeScope({
    regions: { cn: { enabled: true }, global: { enabled: true } },
  }), view: 'page' })
}

describe('pool heading notes and both-region current badges', () => {
  it('does not render the removed ordering-rule disclosure', async () => {
    const m = await render()
    try {
      expect(m.container.querySelector('.dsm-workbuddy-pool-order-rules')).toBeNull()
      expect(m.text()).not.toContain('row.poolOrderRulesTitle')
    } finally {
      await m.unmount()
    }
  })

  it('puts row.poolRegionNote immediately before row.tabFreeQuotaWarn in the pool head', async () => {
    const m = await render()
    try {
      const head = m.container.querySelector('.dsm-workbuddy-pool-head')!
      expect(head).not.toBeNull()
      const note = head.querySelector('.dsm-workbuddy-pool-note')!
      const warn = head.querySelector('.dsm-workbuddy-free-quota-warn')!
      expect(note?.textContent).toBe('row.poolRegionNote')
      expect(warn?.textContent).toBe('row.tabFreeQuotaWarn')
      expect(note.compareDocumentPosition(warn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(warn?.previousElementSibling).toBe(note)
      const title = head?.querySelector('h3.dsm-workbuddy-pool-title')
      expect(title && note && (title.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy()
    } finally {
      await m.unmount()
    }
  })

  it('shows both CN and global 当前使用 badges with the same class and wording', async () => {
    const m = await render()
    try {
      const cells = Array.from(m.container.querySelectorAll('.dsm-workbuddy-tab-cell'))
      expect(cells).toHaveLength(2)
      // Same line as the region label, inside .dsm-workbuddy-tab-row.
      const badges = cells.map(cell => cell.querySelector('.dsm-workbuddy-tab-row .dsm-workbuddy-pool-current-badge'))
      expect(cells[0]?.querySelectorAll('.dsm-workbuddy-tab-row').length).toBe(1)
      expect(badges[0]).not.toBeNull()
      expect(badges[1]).not.toBeNull()
      expect(badges[0]?.textContent).toBe('row.poolCurrentHeader|account=国内账号A')
      expect(badges[1]?.textContent).toBe('row.poolCurrentHeader|account=国际账号A')
      expect(badges[0]?.className).toBe(badges[1]?.className)
      // No duplicate badge in the pool head.
      expect(m.container.querySelector('.dsm-workbuddy-pool-head .dsm-workbuddy-pool-current-badge')).toBeNull()
    } finally {
      await m.unmount()
    }
  })
})
