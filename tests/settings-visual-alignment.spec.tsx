// @vitest-environment jsdom
/**
 * Visual alignment contracts from the user's screenshot review:
 *
 *  1. 「当前使用」 sits on the SAME line as 「国内版 / 国际版」 inside
 *     `.dsm-workbuddy-tab-row`, with the switch aligned to the right.
 *  2. The 8 shared preference switches use a two-column grid, not free
 *     `flex-wrap`, so wraps never stagger columns.
 *  3. Every select / number / url input / button in both settings cards is
 *     governed by ONE 28px height rule, with no conflicting inline
 *     `selectStyle` override, and region rows use a two-column grid so
 *     「国内版 / 国际版」 controls land on the same x positions on every row.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UnifiedSettingsPanel } from '../src/client/UnifiedSettingsPanel.tsx'
import { AccountPool } from '../src/client/AccountPool.tsx'
import { WORKBUDDY_CARD_CSS } from '../src/client/styles.ts'
import { en, zh } from '../src/client/locales.ts'
import { fakeScope, mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

function ruleBody(css: string, selector: string): string {
  const at = css.indexOf(`${selector}{`)
  return at < 0 ? '' : css.slice(at + selector.length + 1, css.indexOf('}', at))
}

function usageOf(region: 'cn' | 'global') {
  return {
    status: 'signed-in', region, domain: region === 'cn' ? 'www.workbuddy.cn' : 'www.workbuddy.ai',
    accountId: `${region}-acc`, accountName: region === 'cn' ? '国内账号A' : '国际账号A',
    tokenExpiresAtMs: Date.now() + 86_400_000, selectionExplicit: true,
    accounts: [{ accountId: `${region}-acc`, accountName: region === 'cn' ? '国内账号A' : '国际账号A' }],
    models: [{ id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 0.79 }],
    enabledModelIds: ['glm-5.3'], imageModelIds: [], contextBudgets: {},
    credits: { total: 100, expiringSoon: 0, packages: [] },
    pool: {
      enabled: true, autoCheckin: true, checkinSupported: true, targetModelSource: 'free',
      targetModelId: 'glm-5.3', memberAccountIds: [`${region}-acc`], effectiveMemberAccountIds: [`${region}-acc`],
      catalog: [{ id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 0.79 }],
      accounts: [{ accountId: `${region}-acc`, accountName: region === 'cn' ? '国内账号A' : '国际账号A', credits: 100, checkedInToday: false, member: true, current: true }],
    },
  }
}

async function render() {
  stubFetch(url => ({
    body: String(url).includes('global-checkin/state')
      ? { region: String(url).includes('region=cn') ? 'cn' : 'global', plugin: 'dsh-workbuddy-account',
          summary: { total: 1, checkedIn: 1, pending: 0, failed: 0, todayCredits: 25, availableCredits: 702, availableCreditsKnown: 1 },
          settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30 },
          accounts: [], history: [], serverNowMs: Date.now() }
      : usageOf(String(url).includes('region=global') ? 'global' : 'cn'),
  }))
  return mount(UnifiedSettingsPanel as never, {
    t, checkinT: t,
    settingsScope: fakeScope({ regions: { cn: { enabled: true }, global: { enabled: true } } }),
    surface: 'settings',
  })
}

describe('settings visual alignment', () => {
  it('places the 当前使用 badge on the same row as the region label', async () => {
    const m = await render()
    try {
      const rows = Array.from(m.container.querySelectorAll('.dsm-workbuddy-tab-row'))
      expect(rows).toHaveLength(2)
      const badges = rows.map(row => row.querySelector('.dsm-workbuddy-pool-current-badge'))
      expect(badges.filter(Boolean)).toHaveLength(1)
      expect(badges[0]?.textContent).toBe('国内账号A')
      expect(badges[0]?.getAttribute('title')).toBe('row.poolCurrentHeader|account=国内账号A')
      expect(badges[1]).toBeNull()
      expect(m.container.querySelector('.dsm-workbuddy-tab-cell>.dsm-workbuddy-pool-current-badge')).toBeNull()
      expect(rows[0]?.tagName).toBe('BUTTON')
      expect(rows[0]?.getAttribute('role')).toBe('tab')
    } finally {
      await m.unmount()
    }
  })

  it('aligns the shared switches in a two-column grid', async () => {
    const m = await render()
    try {
      const controls = m.container.querySelector('[data-setting=sharedSwitches]>.dswba-unified-general-controls')!
      expect(controls).not.toBeNull()
      expect(controls.querySelectorAll('.dswba-unified-general-toggle')).toHaveLength(8)
      const css = WORKBUDDY_CARD_CSS
      expect(css).toContain('[data-setting=sharedSwitches]>.dswba-unified-general-controls{')
      const at = css.indexOf('[data-setting=sharedSwitches]>.dswba-unified-general-controls{')
      expect(css.slice(at, css.indexOf('}', at))).toContain('display:grid')
      expect(css.slice(at, css.indexOf('}', at))).toContain('repeat(2,minmax(0,1fr))')
    } finally {
      await m.unmount()
    }
  })

  it('puts shared switch text before the switch, enlarges the group title only, and separates columns', async () => {
    const m = await render()
    try {
      await m.settle()
      const items = Array.from(m.container.querySelectorAll<HTMLElement>('[data-setting=sharedSwitches] .dswba-unified-toggle-item'))
      expect(items).toHaveLength(8)
      for (const item of items) {
        const label = item.querySelector('.dswba-unified-general-toggle-label')!
        const sw = item.querySelector('label.sw')!
        expect(label).not.toBeNull()
        expect(label.compareDocumentPosition(sw) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      }
      const css = WORKBUDDY_CARD_CSS
      expect(css).toContain('[data-setting=sharedSwitches] .dswba-unified-card-row-title{font-size:14.5px;font-weight:600}')
      expect(css).toContain('[data-setting=sharedSwitches] .dswba-unified-general-toggle-label{flex:0 1 auto;min-width:0;font-size:12.5px')
      expect(css).toContain('.dswba-unified-toggle-item{display:flex;align-items:center;gap:6px;min-width:0;max-width:100%;box-sizing:border-box;padding:3px 8px;border:1px solid')
      expect(css).toContain('gap:6px 16px;align-items:center;width:100%')
    } finally {
      await m.unmount()
    }
  })

  it('raises no tooltip on region switches; only the leading title or ⓘ shows it, with a help cursor', async () => {
    const m = await render()
    await m.settle()
    try {
      const regional = m.container.querySelector('.dswba-unified-regional')!
      const firstRow = regional.querySelector('.dswba-unified-general-row')!
      const firstSw = firstRow.querySelector('.dswba-unified-general-toggle') as HTMLElement
      const title = firstRow.querySelector('.dswba-unified-card-row-title') as HTMLElement
      // Hovering the switch produces NO tooltip anywhere.
      const { act } = await import('react')
      await act(async () => {
        firstSw.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))
      })
      expect(document.querySelectorAll('[role=tooltip]')).toHaveLength(0)
      // Hovering the leading title DOES open the tooltip.
      const titleWrap = title.closest<HTMLElement>('.dswba-hover-card-wrap')!
      expect(titleWrap).not.toBeNull()
      await act(async () => {
        titleWrap.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))
      })
      expect(titleWrap.querySelector('[role=tooltip]')).not.toBeNull()
      for (const row of Array.from(regional.querySelectorAll('.dswba-unified-general-row'))) {
        for (const sw of Array.from(row.querySelectorAll('.dswba-unified-general-toggle'))) {
          expect(sw.closest('.dswba-hover-card-wrap'), 'region switch must not have its own hover card').toBeNull()
        }
      }
      expect(WORKBUDDY_CARD_CSS).toContain('.dswba-hover-card-wrap{position:relative;display:inline-flex;min-width:0;cursor:help}')
      expect(WORKBUDDY_CARD_CSS).toContain('.dswba-hover-card-wrap button{cursor:pointer}')
      expect(WORKBUDDY_CARD_CSS).toContain('.dswba-hover-card-wrap>*:not(button):not(input):not(select){cursor:help}')
    } finally {
      await m.unmount()
    }
  })

  it('uses one 28px height rule for controls and no inline selectStyle override', async () => {
    const m = await render()
    try {
      const cards = m.container.querySelectorAll('.dswba-unified-settings-card')
      expect(cards).toHaveLength(3)
      const controls = Array.from(m.container.querySelectorAll('.dswba-unified-settings-card select, .dswba-unified-settings-card input[type=number], .dswba-unified-settings-card input[type=url], .dswba-unified-settings-card .dsm-btn'))
      expect(controls.length).toBeGreaterThan(5)
      for (const control of controls) {
        expect((control as HTMLElement).style.height, 'control height must come from CSS, not inline style').toBe('')
        expect((control as HTMLElement).style.padding, 'control padding must come from CSS, not inline style').toBe('')
      }
      const css = WORKBUDDY_CARD_CSS
      expect(css).toContain('.dswba-unified-workbuddy .dswba-unified-settings-card :is(select,input[type=number],input[type=url],.dsm-btn,.dsm-icon-choices button){')
      expect(css).toContain('height:28px;min-height:28px')
      for (const file of ['src/client/GeneralSettings.tsx', 'src/client/RegionalSettings.tsx', 'src/client/SingleRegionSettings.tsx']) {
        expect(readFileSync(resolve(process.cwd(), file), 'utf8')).not.toContain('selectStyle')
      }
    } finally {
      await m.unmount()
    }
  })

  it('aligns the two region columns across every regional row', () => {
    const css = WORKBUDDY_CARD_CSS
    expect(css).toContain('.dswba-unified-regional .dswba-unified-general-row.dswba-unified-card-row-inline{')
    expect(css).toContain('grid-template-columns:repeat(2,minmax(0,1fr))')
    expect(css).toContain('>.dswba-unified-general-controls{display:contents}')
  })

  it('renders the single-row three-column compact regional grid', () => {
    const css = WORKBUDDY_CARD_CSS
    const at = css.indexOf('.dswba-unified-workbuddy .dswba-unified-regional .dswba-unified-general-row.dswba-unified-card-row-inline{')
    expect(at).toBeGreaterThanOrEqual(0)
    const rule = css.slice(at, css.indexOf('}', at) + 1)
    expect(rule).toContain('grid-template-columns:minmax(110px,140px) minmax(0,1fr) minmax(0,1fr)')
    expect(ruleBody(css, '.dswba-unified-card-row-title-wrap')).toContain('min-width:0;max-width:100%')
    expect(ruleBody(css, '.dswba-unified-card-row-title')).toContain('flex:0 1 auto;min-width:0')
    expect(ruleBody(css, '.dswba-info-btn')).toContain('flex:0 0 auto')
    expect(rule).toContain('align-items:center')
    expect(css).toContain('.dswba-unified-regional .dswba-unified-general-row.dswba-unified-card-row-inline:not(:has(.dswba-unified-general-region-global))')
    // Long titles ellipsize instead of stretching the title column and forcing
    // the two region cells to wrap the credit readout switches/selects.
    expect(ruleBody(css, '.dswba-unified-card-row-title')).toContain('white-space:nowrap')
    expect(ruleBody(css, '.dswba-unified-card-row-title')).toContain('text-overflow:ellipsis')
    expect(css).toContain('.dswba-unified-workbuddy .dswba-unified-settings-card .dsm-workbuddy-cnbase{padding:0;border:0;background:transparent}')
  })

  it('uses short labels that never collide with the 国内版 tag at 564px', () => {
    expect(zh['row.poolRefreshCredentials']).toBe('自动续期')
    expect(zh['row.poolTargetLabel']).toBe('测试模型')
    expect(zh['row.showCreditsLabel']).toBe('显示积分')
    expect(zh['row.showCreditsCn']).toBe('显示积分')
    expect(zh['row.showCreditsGlobal']).toBe('显示积分')
    expect(zh['row.poolGrowthRedeem']).toBe('自动兑换成长')
    expect(zh['row.poolGrowthActivity']).toBe('自动点亮今日活跃')
    expect(zh['row.imageToolLabel']).toBe('允许模型生图')
    expect(zh['row.videoToolLabel']).toBe('允许模型生视频')
    expect(zh['row.showNewModels']).toBe('显示新模型')
    expect(zh['unified.headerTitle']).not.toContain('WorkBuddy')
    expect(en['unified.headerTitle']).not.toContain('WorkBuddy')
    expect(zh['row.poolTargetAutoOption']).toBe('跟随我选择的模型')
    expect(en['row.poolRefreshCredentials']).toBe('Auto-renew')
    expect(en['row.poolTargetLabel']).toBe('Test model')
    expect(en['row.showCreditsLabel']).toBe('Show credits')
    expect(en['row.poolTargetAutoOption']).toBe('Follow the model I choose')
    // Full meaning stays in the hover explanations.
    expect(zh['row.poolRefreshCredentialsHint']).toContain('凭据')
    expect(zh['row.showCreditsLabelHint']).toContain('按区域')
  })

  it('lays out the credit readout switch and position picker on two aligned lines', () => {
    const css = WORKBUDDY_CARD_CSS
    const sel = '.dswba-unified-workbuddy .dswba-unified-regional [data-setting=creditReadout] .dswba-credit-readout-cell{'
    const at = css.indexOf(sel)
    expect(at).toBeGreaterThanOrEqual(0)
    const rule = css.slice(at, css.indexOf('}', at) + 1)
    expect(rule).toContain('display:flex;flex-direction:column')
    expect(css).toContain('[data-setting=creditReadout] .dswba-credit-readout-line{display:flex;align-items:center;justify-content:space-between')
    expect(css).toContain('[data-setting=creditReadout] .dsm-workbuddy-credit-position{width:100%;max-width:100%;min-width:0}')
    expect(css).toContain('[data-setting=creditReadout]>.dswba-unified-card-row-copy{align-self:center}')
  })

  it('renders each credit readout region cell as [tag + switch] above a full-width select', async () => {
    const m = await render()
    await m.settle()
    try {
      const cells = Array.from(m.container.querySelectorAll('[data-setting=creditReadout] .dswba-credit-readout-cell'))
      expect(cells).toHaveLength(2)
      for (const cell of cells) {
        expect(cell.querySelectorAll('.dswba-unified-general-tag')).toHaveLength(1)
        expect(cell.querySelector('.dswba-credit-readout-line')?.querySelectorAll('input[type=checkbox]')).toHaveLength(1)
        expect(cell.querySelectorAll('input[type=checkbox]')).toHaveLength(1)
        expect(cell.children[1]?.tagName).toBe('SELECT')
        expect(cell.children[1]?.classList.contains('dsm-workbuddy-credit-position')).toBe(true)
      }
    } finally {
      await m.unmount()
    }
  })

  it('uses the compact 11.5px font for the 本区可用的图像模型 summary and its list', () => {
    const css = WORKBUDDY_CARD_CSS
    expect(ruleBody(css, '.dswba-unified-media-details>summary')).toContain('font-size:11.5px')
    expect(ruleBody(css, '.dswba-unified-media-body .dsm-workbuddy-media-row')).toContain('font-size:11.5px')
  })

  it('bounds selects, keeps account row buttons on one line, and keeps the switch inside the capsule', () => {
    const css = WORKBUDDY_CARD_CSS
    expect(ruleBody(css, '.dswba-unified-workbuddy .dswba-unified-settings-card select')).toContain('flex:1 1 0')
    expect(ruleBody(css, '.dswba-unified-workbuddy .dswba-unified-settings-card select')).toContain('min-width:0;max-width:100%')
    expect(ruleBody(css, '.dswba-unified-workbuddy .dswba-unified-settings-card .dswba-unified-general-region')).toContain('min-width:0;max-width:100%')
    expect(ruleBody(css, '.dsm-workbuddy-pool-row-actions')).toContain('flex-wrap:nowrap')
    expect(ruleBody(css, '.dsm-workbuddy-tab-cell .dsm-workbuddy-tab-row')).toContain('width:auto')
    expect(ruleBody(css, '.dsm-workbuddy-tab-cell .dsm-workbuddy-tab-row')).toContain('flex:1 1 auto')
    expect(ruleBody(css, '.dsm-workbuddy-tab-switch')).toContain('box-sizing:border-box')
    expect(ruleBody(css, '.dsm-workbuddy-tab-switch')).toContain('margin-left:0')
  })

  it('caps the 当前使用 badge width and never intercepts clicks', () => {
    const css = WORKBUDDY_CARD_CSS
    const at = css.indexOf('.dsm-workbuddy-tab-row span[class~="dsm-workbuddy-pool-current-badge"]{')
    expect(at).toBeGreaterThanOrEqual(0)
    const rule = css.slice(at, css.indexOf('}', at) + 1)
    expect(rule).toContain('max-width:96px')
    expect(rule).toContain('flex:0 1 auto')
    expect(rule).toContain('pointer-events:none')
    expect(rule).toContain('text-overflow:ellipsis')
  })

  it('omits the "共用一套" wording from the header and auto check-in hints', () => {
    for (const dict of [zh, en]) {
      expect(dict['unified.autoCheckinHintGlobal']).not.toMatch(/共用一套|共用同一套|share one engine/i)
      expect(dict['unified.headerSubtitle']).not.toMatch(/共用一套|共用同一套|share one engine/i)
    }
  })

  it('shows the manual account picker only for the domestic region', async () => {
    stubFetch(() => ({ body: {} }))
    const pool: any = {
      enabled: false, autoCheckin: false, checkinSupported: true, targetModelSource: 'free',
      targetModelId: '', memberAccountIds: [], effectiveMemberAccountIds: [],
      catalog: [], accounts: [{ accountId: 'cn-1', accountName: '国内账号A', credits: 100, checkedInToday: false, member: true }],
    }
    const base = {
      t, pool, active: pool, dirty: false, saving: false, siblingBusy: false,
      saveError: undefined, staleNotice: undefined, settingsScope: fakeScope(),
      onEdit: () => {}, onSave: () => {}, onDiscard: () => {},
      onSelectAccount: () => {}, onRescan: () => {},
    }
    const cn = await mount(AccountPool as never, { ...base, region: 'cn' })
    try {
      expect(cn.text()).toContain('row.poolManualAccountLabel')
      expect(cn.container.querySelectorAll('select.dsm-workbuddy-pool-account-select')).toHaveLength(1)
    } finally {
      await cn.unmount()
    }
    const global = await mount(AccountPool as never, { ...base, region: 'global' })
    try {
      expect(global.text()).not.toContain('row.poolManualAccountLabel')
      expect(global.container.querySelector('select.dsm-workbuddy-pool-account-select')).toBeNull()
    } finally {
      await global.unmount()
    }
  })
})
