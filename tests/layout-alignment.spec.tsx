// @vitest-environment jsdom
/**
 * 统计页「记录积分与账本」与其它选择框同容器对齐；模型页卡片边界不越界；
 * 模型页描述进入标题悬停与 ⓘ 弹窗（例外三块不动）。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WORKBUDDY_CARD_CSS } from '../src/client/styles.ts'
import { en, zh } from '../src/client/locales.ts'
import { stubFetch, mount, t } from './pool-render-helpers.tsx'
import { WorkBuddyCard } from '../src/client/WorkBuddyCard.tsx'

afterEach(() => { vi.unstubAllGlobals() })

describe('statistics and model panel layout', () => {
  it('places the ledger checkbox in the same prefs container as other checkboxes', async () => {
    const usage = {
      status: 'signed-in', region: 'cn', accountId: 'a1', accountName: '账号A',
      domain: 'www.workbuddy.cn', tokenExpiresAtMs: Date.now() + 86_400_000,
      selectionExplicit: true, accounts: [{ id: 'a1', accountName: '账号A' }],
      models: [{ id: 'free-1', name: 'Free', creditMultiplier: 0 }],
      enabledModelIds: ['free-1'], imageModelIds: [], offModelIds: [], contextBudgets: {},
      credits: { total: 100, expiringSoon: 0, packages: [] },
      pool: {
        enabled: true, checkinSupported: true, targetModelId: 'free-1', targetModelSource: 'free',
        memberAccountIds: ['a1'], effectiveMemberAccountIds: ['a1'],
        catalog: [{ id: 'free-1', name: 'Free', creditMultiplier: 0 }],
        accounts: [{ accountId: 'a1', accountName: '账号A', credits: 100, checkedInToday: false, member: true, current: true }],
      },
    }
    stubFetch(url => {
      if (String(url).includes('action=ledger')) return { body: { days: [] } }
      return { body: usage }
    })
    const m = await mount(WorkBuddyCard as never, {
      t, settingsScope: (() => {
        const settings: Record<string, unknown> = { regions: { cn: { enabled: true } } }
        return {
          getState: () => ({ status: 'ready', value: settings, writable: true }),
          getSnapshot: () => ({ status: 'ready', value: settings, writable: true }),
          subscribe: () => () => {},
          set: async (field: string, next: unknown) => { settings[field] = next; return true },
        }
      })(), view: 'page',
    })
    await m.settle()
    await m.click(m.button('row.panelLedger'))
    await m.settle()
    const ledger = m.container.querySelector('.dsm-workbuddy-credit-ledger-check')
    expect(ledger, 'ledger checkbox must render on the statistics panel').not.toBeNull()
    expect(ledger?.closest('.dsm-workbuddy-prefs > .dsm-workbuddy-pref'), 'ledger row must share the prefs container').not.toBeNull()
    await m.unmount()
  })

  it('keeps model cards within their column and moves the description into the heading popup', () => {
    expect(WORKBUDDY_CARD_CSS).toContain('.dsm-workbuddy-panel{margin:0;min-width:0;max-width:100%;box-sizing:border-box}')
    expect(WORKBUDDY_CARD_CSS).toContain('border-color:var(--dswba-border);border-radius:10px;background:var(--dswba-card);container-type:inline-size;width:100%;max-width:100%;min-width:0;box-sizing:border-box')
    expect(WORKBUDDY_CARD_CSS).toContain('background:var(--dswba-card);width:100%;max-width:100%;min-width:0;box-sizing:border-box')
    expect(WORKBUDDY_CARD_CSS).toContain('.dsm-workbuddy-models-title-wrap{display:inline-flex;align-items:center;gap:0;min-width:0}')
    const src = readFileSync(resolve(process.cwd(), 'src/client/WorkBuddyCard.tsx'), 'utf8')
    expect(src).toContain("HoverCard title={t('row.modelsTitle')} body={t('row.modelsEmptyHint')}")
    expect(src).toContain("InfoButton title={t('row.modelsTitle')} body={t('row.modelsEmptyHint')}")
    expect(src).not.toContain('<p className="dsm-workbuddy-models-empty-hint">')
    expect(zh['row.modelsEmptyHint']).toContain('默认所有模型启用')
    expect(en['row.modelsEmptyHint']).toContain('All models are enabled by default')
  })
})
