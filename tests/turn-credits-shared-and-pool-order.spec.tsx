// @vitest-environment jsdom
/**
 * Two layout contracts from the user's screenshot review:
 *
 *  1. "本区已计价" is ONE plain-text line shared by all five sections, sitting
 *     right after the section tablist and outside every tabpanel. It must not be
 *     a card (no border, background, radius or dot), and its conditional
 *     rendering rules must stay intact.
 *  2. "账号池" (h3) is the single section heading, with "本池包含的账号" (h4)
 *     nested beneath it — never a peer card sitting above the parent heading.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WorkBuddyCard } from '../src/client/WorkBuddyCard.tsx'
import { UnifiedSettingsPanel } from '../src/client/UnifiedSettingsPanel.tsx'
import { WORKBUDDY_CARD_CSS } from '../src/client/styles.ts'
import { fakeScope, mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

function usageOf(turnCredits?: { turns: number, total: number, unknownTurns: number, last?: number }) {
  return {
    status: 'signed-in', region: 'cn', domain: 'www.workbuddy.cn',
    accountId: 'acc-1', accountName: '账号A', tokenExpiresAtMs: Date.now() + 86_400_000,
    selectionExplicit: true, accounts: [{ accountId: 'acc-1', accountName: '账号A' }],
    models: [{ id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 0.79 }],
    enabledModelIds: ['glm-5.3'], imageModelIds: [], contextBudgets: {},
    credits: { total: 100, expiringSoon: 0, packages: [] },
    ...turnCredits === undefined ? {} : { turnCredits },
    pool: {
      enabled: true, autoCheckin: true, checkinSupported: true, targetModelSource: 'free',
      targetModelId: 'glm-5.3', memberAccountIds: ['acc-1'], effectiveMemberAccountIds: ['acc-1'],
      catalog: [{ id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 0.79 }],
      accounts: [{ accountId: 'acc-1', accountName: '账号A', credits: 100, checkedInToday: false, member: true }],
    },
  }
}

async function renderCard(turnCredits?: { turns: number, total: number, unknownTurns: number, last?: number }) {
  stubFetch(() => ({ body: usageOf(turnCredits) }))
  return mount(WorkBuddyCard, { t, settingsScope: fakeScope({}), view: 'page' })
}

describe('本区已计价 is a shared plain text line after the section tabs', () => {
  it('sits after the tablist and before every tabpanel, with role=status', async () => {
    const m = await renderCard({ turns: 12, total: 42.5, unknownTurns: 2, last: 3.1 })
    try {
      const line = m.container.querySelector('.dsm-workbuddy-turn-credits')!
      expect(line).not.toBeNull()
      expect(line.getAttribute('role')).toBe('status')
      const tablist = m.container.querySelector('.dsm-workbuddy-panels')!
      const panels = Array.from(m.container.querySelectorAll('[role=tabpanel]'))
      expect(panels.length).toBeGreaterThan(0)
      expect(tablist.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      for (const panel of panels) {
        expect(line.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      }
      expect(m.text()).toContain('row.turnCredits')
      expect(m.text()).toContain('row.turnCreditsLast')
      expect(m.text()).toContain('row.turnCreditsUnknown')
    } finally {
      await m.unmount()
    }
  })

  it('keeps the conditional rendering rules: zero+zero hidden, zero+unknown shown', async () => {
    const hidden = await renderCard({ turns: 0, total: 0, unknownTurns: 0 })
    try {
      expect(hidden.container.querySelector('.dsm-workbuddy-turn-credits')).toBeNull()
    } finally {
      await hidden.unmount()
    }
    const unknown = await renderCard({ turns: 0, total: 0, unknownTurns: 3 })
    try {
      const line = unknown.container.querySelector('.dsm-workbuddy-turn-credits')!
      expect(line).not.toBeNull()
      expect(line.textContent).toContain('row.turnCreditsUnknown')
      expect(line.textContent).not.toContain('row.turnCreditsLast')
    } finally {
      await unknown.unmount()
    }
  })

  it('has no card styling or decorative dot in the unified stylesheet', () => {
    const at = WORKBUDDY_CARD_CSS.indexOf('.dswba-unified-workbuddy .dsm-workbuddy-turn-credits{')
    expect(at).toBeGreaterThanOrEqual(0)
    const rule = WORKBUDDY_CARD_CSS.slice(at, WORKBUDDY_CARD_CSS.indexOf('}', at) + 1)
    expect(rule).toContain('border:0')
    expect(rule).toContain('background:transparent')
    expect(rule).toContain('padding:0')
    expect(rule).not.toContain('border-radius:10px')
    expect(WORKBUDDY_CARD_CSS).not.toContain('.dswba-unified-workbuddy .dsm-workbuddy-turn-credits::before')
  })
})

describe('账号池 heading precedes its nested members sub-card', () => {
  it('renders h3 账号池 before h4 本池包含的账号 in the same pool section', async () => {
    stubFetch(() => ({ body: usageOf() }))
    const m = await mount(UnifiedSettingsPanel as never, {
      t, checkinT: t, settingsScope: fakeScope(), surface: 'settings',
    })
    try {
      await m.settle()
      const pool = m.container.querySelector('.dsm-workbuddy-pool')!
      expect(pool).not.toBeNull()
      const h3 = pool.querySelector<HTMLHeadingElement>('h3.dsm-workbuddy-pool-title')!
      const h4 = pool.querySelector<HTMLHeadingElement>('h4.dsm-workbuddy-pool-members-title')!
      expect(h3).not.toBeNull()
      expect(h4).not.toBeNull()
      expect(h3.compareDocumentPosition(h4) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(h3.textContent).toBe('row.poolTitle')
      expect(h4.textContent).toBe('row.poolMembersTitle')
      // Every control class still exists (no controls lost in the reorder).
      for (const cls of [
        'dsm-workbuddy-pool-members-actions', 'dsm-workbuddy-pool-table',
        'dsm-workbuddy-pool-order-rules', 'dsm-workbuddy-pool-settings-wrap',
        'dsm-workbuddy-pool-log', 'dsm-workbuddy-free-quota-warn',
      ]) {
        expect(m.container.querySelector('.' + cls), cls).not.toBeNull()
      }
      const headAt = WORKBUDDY_CARD_CSS.indexOf('.dswba-unified-workbuddy .dsm-workbuddy-pool-head{')
      const headRule = WORKBUDDY_CARD_CSS.slice(headAt, WORKBUDDY_CARD_CSS.indexOf('}', headAt) + 1)
      expect(headRule).toContain('border:0')
      expect(headRule).toContain('background:transparent')
    } finally {
      await m.unmount()
    }
  })
})
