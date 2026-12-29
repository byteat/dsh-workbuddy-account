// @vitest-environment jsdom
/**
 * The redesigned single Settings page: one check-in-style UI for BOTH regions.
 *
 * Pins the user's requirements:
 *
 *   1. ONE `settings.section` and ONE `settings.section.icon`; no old two-page
 *      segmented buttons.
 *   2. ONE daily auto check-in card holding the switch, its state/hint AND the
 *      two action buttons ("立即全部签到" / "刷新状态"); no separate action row.
 *   3. FOUR shared summary cards with combined totals and a per-region
 *      breakdown — identical labels/structure for both regions.
 *   4. "Refresh status" refreshes BOTH regions in one click.
 *   5. ONE "通用设置" entry inserted inside the account card, between the
 *      account tools and 「更多设置」: shared keys use one control, region-specific
 *      keys are marked 国内版 / 国际版 and read/write their own region key; the
 *      duplicate 「启用该供应商」 toggle is removed (the account region tabs own it).
 *   6. "本池包含的账号" card sits above the "账号池" card; the per-region
 *      "国际版账号 N 个" card is deleted; check-in history shows both regions
 *      with region tags.
 *   7. The standalone 1→2→3 OAuth guide card is gone; OAuthSignIn stays in the
 *      account pool's account tools in both sign-in states.
 *   8. All original WorkBuddy features stay in the DOM; active states are clean.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UnifiedSettingsPanel } from '../src/client/UnifiedSettingsPanel.tsx'
import { RegionalSettings } from '../src/client/RegionalSettings.tsx'
import { WORKBUDDY_CARD_CSS } from '../src/client/styles.ts'
import { en, zh } from '../src/client/locales.ts'
import { WORKBUDDY_ACCOUNT_VERSION } from '../src/version.ts'
import { fakeScope, mount, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

function usageOf(): Record<string, unknown> {
  return {
    status: 'signed-in',
    accountId: 'real-1',
    accountName: 'Real One',
    region: 'cn',
    domain: 'www.workbuddy.cn',
    tokenExpiresAtMs: Date.now() + 86_400_000,
    selectionExplicit: true,
    accounts: [{ accountId: 'real-1', accountName: 'Real One' }],
    models: [{ id: 'paid-1', name: 'Paid One', creditMultiplier: 0.79 }],
    enabledModelIds: ['paid-1'],
    imageModelIds: [],
    contextBudgets: {},
    credits: { total: 1072, expiringSoon: 0, packages: [] },
    pool: {
      enabled: true,
      autoCheckin: true,
      checkinSupported: true,
      targetModelSource: 'free',
      targetModelId: 'paid-1',
      memberAccountIds: ['real-1'],
      effectiveMemberAccountIds: ['real-1'],
      catalog: [{ id: 'paid-1', name: 'Paid One', creditMultiplier: 0.79 }],
      accounts: [
        { accountId: 'real-1', accountName: 'Real One', credits: 400, checkedInToday: true, member: true },
        { accountId: 'real-2', accountName: 'Real Two', credits: 302, checkedInToday: false, member: true },
      ],
    },
  }
}

function regionState(region: 'cn' | 'global', overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const base = {
    region,
    plugin: 'dsh-workbuddy-account',
    summary: region === 'cn'
      ? { total: 1, checkedIn: 1, pending: 0, failed: 0, todayCredits: 25, availableCredits: 702, availableCreditsKnown: 1 }
      : { total: 2, checkedIn: 1, pending: 1, failed: 0, todayCredits: 125, availableCredits: 300, availableCreditsKnown: 2 },
    settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30 },
    scheduler: { nextRunAtMs: Date.now() + (region === 'cn' ? 7_200_000 : 3_600_000) },
    accounts: [{
      id: `${region}-acc-1`,
      name: region === 'cn' ? '国内账号A' : '国际账号A',
      owner: 'plugin',
      expiresAtMs: Date.now() + 86_400_000,
      cached: { todayCheckedIn: true, todayCredit: 125, availableCredits: 702, streakDays: 3, cumulativeDays: 9 },
    }],
    history: [],
    serverNowMs: Date.now(),
    source: { exists: true, readErrors: 0 },
  }
  return { ...base, ...overrides }
}

async function mountUnified(scope = fakeScope(), options: { empty?: boolean, history?: { cn?: any[], global?: any[] }, noMembers?: boolean, allChecked?: boolean } = {}) {
  const calls: { url: string, init: any }[] = []
  // Tracks the HOST's persisted history: clear-history empties it, and later
  // `/state` polls read from it (catches a frontend-only fake clear).
  const hostHistory: { cn: any[], global: any[] } = {
    cn: [...(options.history?.cn ?? [])],
    global: [...(options.history?.global ?? [])],
  }
  vi.stubGlobal('fetch', vi.fn(async (url: any, init: any) => {
    const target = String(url)
    calls.push({ url: target, init })
    let body: unknown
    if (target.includes('global-checkin/state')) {
      const region = target.includes('region=cn') ? 'cn' : 'global'
      body = options.empty === true
        ? regionState(region, {
            accounts: [],
            summary: { total: 0, checkedIn: 0, pending: 0, failed: 0, todayCredits: 0, availableCredits: 0, availableCreditsKnown: 0 },
          })
        : regionState(region, {
            history: hostHistory[region],
            ...options.allChecked === true ? { summary: { total: 2, checkedIn: 2, pending: 0, failed: 0, todayCredits: 100, availableCredits: 1000, availableCreditsKnown: 2 } } : {},
          })
    } else if (target.includes('global-checkin/clear-history')) {
      hostHistory.cn = []
      hostHistory.global = []
      body = { ok: true, states: { cn: regionState('cn', { history: [] }), global: regionState('global', { history: [] }) } }
    } else if (target.includes('global-checkin/refresh') || target.includes('global-checkin/checkin')) {
      const region = target.includes('region=cn') ? 'cn' : 'global'
      body = { ok: true, run: { summary: { ok: 1, failed: 0, claimed: 0, already: 1, skipped: 0, creditsGained: 0 } }, state: regionState(region) }
    } else if (target.includes('global-checkin/settings')) {
      const region = target.includes('region=cn') ? 'cn' : 'global'
      body = { ok: true, state: regionState(region) }
    } else if (target.includes('/usage')) {
      const usage = usageOf()
      if (options.noMembers === true) {
        usage.pool = { ...(usage.pool as Record<string, unknown>), memberAccountIds: [], effectiveMemberAccountIds: [], accounts: [] }
      }
      body = usage
    } else {
      body = {}
    }
    const text = JSON.stringify(body)
    return {
      ok: true,
      status: 200,
      headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? 'application/json' : null },
      text: async () => text,
      json: async () => body,
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(text))
          controller.close()
        },
      }),
    }
  }))
  const m = await mount(UnifiedSettingsPanel as never, {
    t,
    checkinT: t,
    settingsScope: scope,
    surface: 'settings',
  })
  await m.settle()
  return { m, calls, scope }
}

function headerSwitch(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>('.dswba-unified-head-switch input[type=checkbox]')
  if (input === null) throw new Error('unified auto check-in switch is missing')
  return input
}

function summaryCards(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.dswba-unified-summary-card'))
}

function cardTexts(container: HTMLElement): string[] {
  return summaryCards(container).map(card => card.textContent ?? '')
}

describe('the redesigned single settings page', () => {
  it('registers exactly ONE section and ONE icon in the real client entry', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/client/index.tsx'), 'utf8')
    expect(source.match(/name:\s*'settings\.section'/g) ?? []).toHaveLength(1)
    expect(source.match(/name:\s*'settings\.section\.icon'/g) ?? []).toHaveLength(1)
    expect(source).not.toContain('globalCheckinSectionId')
    expect(source).not.toMatch(/id:\s*['"]dsh-workbuddy-account-checkin['"]/)
    expect(source).toContain('WORKBUDDY_SETTINGS_SECTION_ID')
    expect(source).toContain('UnifiedSettingsPanel')
  })

  it('keeps bilingual keys and removes the old two-page segmented tabs', async () => {
    for (const key of Object.keys(zh) as Array<keyof typeof en>) {
      if (!key.startsWith('unified.')) continue
      expect(en[key]).toBeTruthy()
      expect(zh[key]).not.toBe(en[key])
    }
    const { m } = await mountUnified()
    expect(m.container.querySelector('.dswba-unified-tabs')).toBeNull()
    expect(m.container.querySelector('.dswba-unified-tab')).toBeNull()
    await m.unmount()
  })

  it('keeps channelRejectContinue cap/text when the migrated switch is toggled', async () => {
    // The Host `__save` sets the field path without merging: a bare boolean
    // would erase maxConsecutive/text and leave `block?.enabled` undefined.
    const { m, calls } = await mountUnified(fakeScope({
      channelRejectContinue: { enabled: false, maxConsecutive: 3, text: '继续' },
    }))
    const toggle = m.container.querySelector<HTMLInputElement>('input[data-setting=channelRejectContinue]')
    expect(toggle).not.toBeNull()
    expect(toggle?.checked).toBe(false)
    await m.click(toggle!)
    const saves = calls.filter(c => c.url.includes('/__save') && c.init?.method === 'POST')
    expect(saves.length).toBeGreaterThan(0)
    const last = JSON.parse(String(saves[saves.length - 1]!.init.body))
    expect(last.field).toBe('channelRejectContinue')
    expect(last.value).toEqual({ enabled: true, maxConsecutive: 3, text: '继续' })
    await m.unmount()
  })

  it('shows the same full-catalog + promotion rate as the model list, omitting only a truly absent rate', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
    const scope = fakeScope({
      regions: {
        cn: { enabled: true, enabledModelIds: ['cn-1', 'cn-2', 'cn-3'], pool: { enabled: true } },
        global: { enabled: true, enabledModelIds: ['g-1'], pool: { enabled: true } },
      },
    })
    const m = await mount(RegionalSettings as never, {
      t,
      settingsScope: scope,
      catalogByRegion: {
        cn: [
          { id: 'cn-1', name: '国内模型', creditMultiplier: 0.79 },
          { id: 'cn-2', name: '促销模型', creditMultiplier: 0.4, promos: [
            { id: 'p1', label: 'Night', priority: 1, source: 'promotion',
              schedule: { daily: [{ start: '00:00', end: '23:59' }] },
              discount: { multiplier: 0.1, displayMode: 'replace' } },
          ] },
          { id: 'cn-3', name: '无倍率模型' },
        ],
        global: [{ id: 'g-1', name: '全球模型', creditMultiplier: 0.25 }],
      },
      onChanged: () => {},
      onError: () => {},
      busy: false,
      loading: false,
    })
    try {
      await m.settle()
      const row = m.container.querySelector('[data-setting=targetModel]')!
      const selects = Array.from(row.querySelectorAll('select'))
      const cnSelect = selects.find(s => s.getAttribute('aria-label')?.startsWith('cn'))!
      const globalSelect = selects.find(s => s.getAttribute('aria-label')?.startsWith('global'))!
      const cnLabels = Array.from(cnSelect.querySelectorAll('option')).map(o => o.textContent ?? '')
      const globalLabels = Array.from(globalSelect.querySelectorAll('option')).map(o => o.textContent ?? '')
      expect(cnLabels).toContain('国内模型 (x0.79)')
      expect(cnLabels).toContain('促销模型 (x0.10)')
      expect(cnLabels).toContain('无倍率模型')
      expect(globalLabels).toContain('全球模型 (x0.25)')
      expect(zh['row.poolTargetHint']).not.toContain('国际版接口不公布倍率')
      expect(en['row.poolTargetHint']).not.toContain('does not publish credit multipliers')
      expect('row.multiplierUnavailable' in zh).toBe(false)
    } finally {
      await m.unmount()
    }
  })

  it('loads both regions usage without switching the card tab, so target dropdowns show rates for both', async () => {
    const { m, calls } = await mountUnified()
    try {
      const usageUrls = calls.map(c => c.url).filter(url => url.includes('/usage?region='))
      expect(usageUrls.some(url => url.includes('region=cn'))).toBe(true)
      expect(usageUrls.some(url => url.includes('region=global'))).toBe(true)
      // No `pool.catalog` shortcut: the dropdown's global option carries the
      // rate from the full `models` snapshot (promotion-aware).
      const select = m.container.querySelector<HTMLSelectElement>('[data-setting=targetModel] select[aria-label^=global]')!
      expect(select).not.toBeNull()
      const labels = Array.from(select.querySelectorAll('option')).map(o => o.textContent ?? '')
      expect(labels.some(text => /\(x\d+\.\d{2}\)/.test(text))).toBe(true)
    } finally {
      await m.unmount()
    }
  })

  it('gives target model, probe size and credit floor titles hover explanations of their purpose', async () => {
    const { m } = await mountUnified()
    const cases: [string, string][] = [
      ['targetModel', 'row.poolTargetHint'],
      ['probeSize', 'row.poolProbeSizeHint'],
      ['creditFloor', 'row.poolCreditFloorHint'],
    ]
    try {
    for (const [setting, hintKey] of cases) {
      const row = m.container.querySelector(`[data-setting=${setting}]`)!
      const wrap = row.querySelector<HTMLElement>('.dswba-hover-card-wrap')
      expect(wrap, `${setting} title is missing its HoverCard`).not.toBeNull()
      await act(async () => {
        wrap!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))
      })
      const tip = row.querySelector('[role=tooltip]')
      expect(tip?.textContent, `${setting} tooltip body`).toContain(hintKey)
      await act(async () => {
        wrap!.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }))
      })
    }
    } finally {
      await m.unmount()
    }
  })

  it('reveals the CN CLI route pickers only while the CLI bridge is on', async () => {
    const { m } = await mountUnified(fakeScope({ cliBridge: { enabled: true } }))
    const pickers = m.container.querySelectorAll('[data-setting=cliBridgePickers] select')
    expect(pickers).toHaveLength(3)
    expect(m.container.querySelector('[data-setting=cliBridgePickers] .dsm-workbuddy-cli-bridge-select')).not.toBeNull()
    await m.unmount()
  })

  it('puts SIX equal action buttons INSIDE the daily auto check-in switch card, none left in the pool bar', async () => {
    const { m, calls } = await mountUnified()
    const head = m.container.querySelector('.dswba-unified-head')
    const row = m.container.querySelector('.dswba-unified-head-switch')
    expect(head).not.toBeNull()
    expect(row).not.toBeNull()
    expect(head?.contains(row!)).toBe(false)
    expect(head?.parentElement).toBe(row?.parentElement)
    expect(row?.classList.contains('dsm-workbuddy-pool-switchrow')).toBe(true)
    expect(row?.querySelector('label.sw > input[type=checkbox] + span.sw-track')).not.toBeNull()
    expect(row?.textContent).toContain('unified.autoCheckinLabel')
    // Descriptions moved into the title hover tooltip and ⓘ click popup
    expect(row?.querySelector('.dswba-info-btn')).not.toBeNull()
    expect(row?.textContent).not.toContain('unified.autoCheckinHintGlobal')
    expect(headerSwitch(m.container).checked).toBe(true)
    // Six buttons in the same card: check-in, refresh, redeem-all, activate-all,
    // test-all, rescan-all. No separate action row.
    expect(m.container.querySelector('.dswba-unified-actions')).toBeNull()
    const actions = row?.querySelector('.dswba-unified-head-actions')
    expect(actions).not.toBeNull()
    const buttons = Array.from(actions?.querySelectorAll<HTMLButtonElement>('button') ?? [])
    expect(buttons).toHaveLength(6)
    const text = actions?.textContent ?? ''
    for (const key of [
      'unified.action.checkinAll', 'unified.action.refresh',
      'row.poolGrowthRedeemRun', 'row.poolGrowthActivityRun', 'row.poolTestAll', 'row.accountsRescan',
    ]) expect(text).toContain(key)
    // Every button sits in a hover-card wrapper and carries no native title.
    expect(actions?.querySelectorAll('.dswba-hover-card-wrap')).toHaveLength(6)
    for (const button of buttons) expect(button.getAttribute('title')).toBeNull()
    // Deleted from the member area: no "签到勾选的账号", and the other three
    // batch buttons no longer render in the pool bar.
    const poolBar = m.container.querySelector('.dsm-workbuddy-pool-actions')
    expect(poolBar?.textContent).not.toContain('row.poolCheckinAll')
    expect(poolBar?.textContent).not.toContain('row.poolGrowthRedeemRun')
    expect(poolBar?.textContent).not.toContain('row.poolGrowthActivityRun')
    expect(poolBar?.textContent).not.toContain('row.poolTestAll')
    expect(poolBar?.textContent).not.toContain('row.accountsRescan')
    // No duplicate check-in switch inside the pool settings.
    expect(m.container.querySelector('.dsm-workbuddy-pool-modebar')).toBeNull()
    expect(Array.from(m.container.querySelectorAll('.dsm-workbuddy-pool-auto-checkin .dsm-workbuddy-pool-switchrow b'))
      .some(b => b.textContent?.includes('row.poolAutoCheckin'))).toBe(false)

    await m.click(headerSwitch(m.container))
    const posted = calls.find(c => c.url.includes('global-checkin/settings') && c.init?.method === 'POST')
    expect(posted).toBeDefined()
    expect(JSON.parse(String(posted!.init.body))).toEqual({ autoCheckin: false })
    await m.unmount()
  })

  it('uses equal-width non-overflowing grid cells for the six buttons', () => {
    const css = WORKBUDDY_CARD_CSS
    expect(css).toContain('.dswba-unified-head-actions{width:100%;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px}')
    expect(css).toContain('.dswba-unified-head-actions button{width:100%;min-width:0;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:30px;min-height:30px;padding:4px 6px;font-size:12px;line-height:16px')
  })

  it('shows a hover/focus explanation card and hides it on leave/blur', async () => {
    const { m } = await mountUnified()
    const actions = m.container.querySelector('.dswba-unified-head-actions')!
    const first = actions.querySelector<HTMLElement>('.dswba-hover-card-wrap')!
    expect(m.container.querySelector('[role=tooltip]')).toBeNull()
    await m.hover?.(first)
    // The mount helper may not expose hover(); dispatch the React events directly.
    if (m.container.querySelector('[role=tooltip]') === null) {
      await act(async () => {
        first.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))
      })
    }
    const tip = m.container.querySelector('[role=tooltip]')
    expect(tip).not.toBeNull()
    expect(tip?.textContent).toContain('unified.action.checkinAll')
    expect(tip?.textContent).toContain('unified.tip.checkinAll')
    await act(async () => {
      first.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }))
    })
    expect(m.container.querySelector('[role=tooltip]')).toBeNull()
    // Keyboard focus also shows the card; blur hides it.
    const button = Array.from(actions.querySelectorAll<HTMLButtonElement>('button')).find(b => !b.disabled)!
    await act(async () => { button.focus() })
    expect(m.container.querySelector('[role=tooltip]')).not.toBeNull()
    await act(async () => { button.blur() })
    expect(m.container.querySelector('[role=tooltip]')).toBeNull()
    await m.unmount()
  })

  it('drops 全部/所有 from all six button labels in both languages', () => {
    const keys = [
      'unified.action.checkinAll', 'unified.action.refresh',
      'row.poolGrowthRedeemRun', 'row.poolGrowthActivityRun', 'row.poolTestAll', 'row.accountsRescan',
    ] as const
    for (const key of keys) {
      expect(zh[key]).not.toContain('全部')
      expect(zh[key]).not.toContain('所有')
      expect(en[key].toLowerCase()).not.toContain('all')
    }
    expect(zh['unified.action.checkinAll']).toBe('立即签到')
    expect(zh['row.poolGrowthRedeemRun']).toBe('兑换账号')
    expect(zh['row.poolGrowthActivityRun']).toBe('点亮账号')
    expect(zh['row.poolTestAll']).toBe('测试账号')
    expect(zh['row.accountsRescan']).toBe('重新检测账号')
    // Scope descriptions stay accurate: check-in covers all plugin accounts;
    // redeem/activate/test act on the checked pool members.
    expect(zh['unified.tip.checkinAll']).toContain('全部插件 OAuth 账号')
    for (const key of ['unified.tip.redeemAll', 'unified.tip.activateAll', 'unified.tip.testAll'] as const) {
      expect(zh[key]).toContain('国内版与国际版全部插件 OAuth 账号')
      expect(en[key]).toContain('both domestic and international')
    }
    expect(zh['unified.tip.checkinAll']).toContain('国内版与国际版全部插件 OAuth 账号')
  })

  it('disables batch buttons when there are no plugin accounts in either region', async () => {
    const { m } = await mountUnified(fakeScope(), { empty: true })
    const actions = m.container.querySelector('.dswba-unified-head-actions')!
    const buttons = Array.from(actions.querySelectorAll<HTMLButtonElement>('button'))
    expect(buttons).toHaveLength(6)
    expect(buttons[0]?.disabled).toBe(true)
    for (const index of [2, 3, 4]) expect(buttons[index]?.disabled).toBe(true)
    await m.unmount()
  })

  it('shows four shared summary cards combining both regions with a per-region breakdown', async () => {
    const { m } = await mountUnified()
    const cards = summaryCards(m.container)
    expect(cards).toHaveLength(4)
    const labels = cards.map(card => card.querySelector('div > span:last-child')?.textContent)
    expect(labels).toEqual([
      'unified.summary.checked',
      'unified.summary.todayCredits',
      'unified.summary.totalCredits',
      'unified.summary.auto',
    ])
    const text = cardTexts(m.container)
    // Combined: checked 2/3, today credits +150, available 1002, auto on.
    expect(text[0]).toContain('2/3')
    expect(text[0]).toContain('unified.summary.checkedBreakdown|cn=1/1|global=1/2')
    expect(text[1]).toContain('+150')
    expect(text[1]).toContain('unified.summary.todayCreditsBreakdown|cn=25|global=125')
    expect(text[2]).toContain('1002')
    expect(text[2]).toContain('unified.summary.totalCreditsBreakdown|cn=702|global=300')
    expect(text[3]).toContain('unified.autoCheckinOn')
    expect(text[3]).toContain('unified.summary.autoNextSub')
    await m.unmount()
  })

  it('refreshes BOTH regions with one click', async () => {
    const { m, calls } = await mountUnified()
    await m.click(m.button('unified.action.refresh'))
    const refreshes = calls.filter(c => c.url.includes('global-checkin/refresh') && c.init?.method === 'POST')
    expect(refreshes.map(c => c.url).sort()).toEqual([
      '/plugins/dsh-workbuddy-account/global-checkin/refresh?region=cn',
      '/plugins/dsh-workbuddy-account/global-checkin/refresh?region=global',
    ])
    await m.unmount()
  })

  it('splits shared keys into 通用设置 and region-scoped keys into ONE 分区设置 card', async () => {
    const scope = fakeScope({
      regions: {
        cn: { enabled: true, pool: { enabled: true, refreshCredentials: true, growthRedeem: false, growthActivity: false, memberAccountIds: [], orderAccountIds: [] } },
        global: { enabled: true, pool: { enabled: true, refreshCredentials: false, growthRedeem: true, growthActivity: false, memberAccountIds: [], orderAccountIds: [] } },
      },
    })
    const { m } = await mountUnified(scope)
    try {
      const general = m.container.querySelector('.dswba-unified-general')!
      const regional = m.container.querySelector('.dswba-unified-regional')!
      expect(general).not.toBeNull()
      expect(regional).not.toBeNull()
      expect(general.textContent).toContain('unified.general.title')
      expect(regional.textContent).toContain('unified.regional.title')
      // Same card surface: identical class list (minus their own identity class).
      expect(general.classList.contains('dswba-unified-settings-card')).toBe(true)
      expect(regional.classList.contains('dswba-unified-settings-card')).toBe(true)
      expect(m.container.querySelectorAll('.dswba-unified-settings-card')).toHaveLength(3)
      // Both cards live in their OWN big card outside the account card, after
      // account tools; no empty draft shell or ordering-rules disclosure remains.
      const workbuddy = m.container.querySelector('.dswba-unified-workbuddy')!
      const shell = m.container.querySelector('.dswba-unified-settings-shell')!
      expect(workbuddy.contains(general)).toBe(false)
      expect(workbuddy.contains(regional)).toBe(false)
      expect(shell.contains(general)).toBe(true)
      expect(shell.contains(regional)).toBe(true)
      expect(workbuddy.compareDocumentPosition(shell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      const tools = m.container.querySelector('.dsm-workbuddy-pool-tools')!
      expect(tools.compareDocumentPosition(shell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(general.compareDocumentPosition(regional) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(m.container.querySelector('.dsm-workbuddy-pool-order-rules')).toBeNull()
      expect(m.container.querySelector('.dsm-workbuddy-pool-save-bar')).toBeNull()
      // 通用设置 only holds shared keys (5 rows); all region keys are in 分区设置.
      expect(general.querySelectorAll('.dswba-unified-general-row')).toHaveLength(5)
      expect(general.textContent).toContain('row.channelRejectContinueLabel')
      expect(general.textContent).toContain('row.iconStyleLabel')
      expect(general.querySelector('[data-setting=targetModel]')).toBeNull()
      expect(general.querySelector('[data-setting=poolEnabled]')).toBeNull()
      const single = m.container.querySelector('.dswba-unified-single-region')!
      expect(single, 'missing 单区设置 card').not.toBeNull()
      expect(regional.compareDocumentPosition(single) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      for (const key of ['poolEnabled', 'targetModel', 'probeSize', 'creditFloor', 'creditReadout']) {
        expect(regional.querySelector(`[data-setting=${key}]`), `missing ${key} in 分区设置`).not.toBeNull()
      }
      for (const key of ['cnBase', 'videoTool', 'mediaModels']) {
        expect(regional.querySelector(`[data-setting=${key}]`), `${key} must not appear twice in 分区设置`).toBeNull()
        expect(single.querySelector(`[data-setting=${key}]`), `missing ${key} in 单区设置`).not.toBeNull()
      }
      const sharedKeys = Array.from(general.querySelectorAll('.dswba-unified-general-row')).map(r => r.getAttribute('data-setting'))
      const regionKeys = Array.from(regional.querySelectorAll('.dswba-unified-general-row')).map(r => r.getAttribute('data-setting'))
      expect(sharedKeys.some(k => regionKeys.includes(k!))).toBe(false)
    } finally {
      await m.unmount()
    }
  })

  it('writes region-scoped settings to their own region keys only', async () => {
    const { m, calls } = await mountUnified(fakeScope({
      regions: {
        cn: { enabled: true, pool: { enabled: true, refreshCredentials: true, growthRedeem: false, growthActivity: false, memberAccountIds: [], orderAccountIds: [] } },
        global: { enabled: true, pool: { enabled: true, refreshCredentials: false, growthRedeem: true, growthActivity: false, memberAccountIds: [], orderAccountIds: [] } },
      },
    }))
    const row = Array.from(m.container.querySelectorAll('.dswba-unified-general-row'))
      .find(node => node.textContent?.includes('row.poolGrowthRedeem'))
    expect(row).toBeDefined()
    const cnToggle = row!.querySelector<HTMLInputElement>('.dswba-unified-general-region-cn input[type=checkbox]')
    expect(cnToggle?.checked).toBe(false)
    await m.click(cnToggle!)
    const saves = calls.filter(c => c.url.includes('/__save') && c.init?.method === 'POST')
    expect(saves.length).toBeGreaterThan(0)
    const body = JSON.parse(String(saves[saves.length - 1]!.init.body))
    expect(body.field).toBe('regions')
    expect(body.value.cn.pool.growthRedeem).toBe(true)
    // Only the CN region's key is posted; the sibling region stays untouched.
    expect(Object.keys(body.value)).toEqual(['cn'])
    expect(body.value.cn.pool.refreshCredentials).toBe(true)
    await m.unmount()
  })

  it('keeps the CN gateway a draft in 分区设置: no writes while typing, explicit validation on Save', async () => {
    const { m, calls } = await mountUnified(fakeScope())
    const input = m.container.querySelector<HTMLInputElement>('.dswba-unified-single-region .dsm-workbuddy-cnbase-input')
    expect(input, 'the CN gateway field must live in 单区设置').not.toBeNull()
    for (const partial of ['h', 'ht', 'https', 'https://wb']) {
      await m.typeInto(input!, partial)
    }
    expect(calls.filter(c => c.url.includes('__save'))).toHaveLength(0)
    // A non-CN host is refused locally with the specific rule.
    await m.typeInto(input!, 'https://evil.example')
    const save = Array.from(m.container.querySelectorAll<HTMLButtonElement>('.dswba-unified-single-region .dsm-workbuddy-cnbase-actions button'))
      .find(btn => btn.textContent?.includes('row.poolSaved'))
    expect(save, 'the Save button did not appear for a dirty draft').toBeDefined()
    await m.click(save!)
    await m.settle()
    expect(calls.filter(c => c.url.includes('__save'))).toHaveLength(0)
    expect(m.text()).toContain('row.cnBaseInvalidHost')
    // An accepted host is written once and clears the draft.
    await m.typeInto(input!, 'https://wb.tencentbuddy.com')
    const save2 = Array.from(m.container.querySelectorAll<HTMLButtonElement>('.dswba-unified-single-region .dsm-workbuddy-cnbase-actions button'))
      .find(btn => btn.textContent?.includes('row.poolSaved'))
    await m.click(save2!)
    await m.settle()
    const writes = calls.filter(c => c.url.includes('__save'))
    expect(writes.length, 'the accepted CN host was not written').toBeGreaterThan(0)
    expect(m.container.querySelector('.dswba-unified-general .dsm-workbuddy-cnbase-actions')).toBeNull()
    await m.unmount()
  })

  it('removes the standalone OAuth guide card while keeping sign-in in account tools', async () => {
    for (const empty of [false, true]) {
      const { m } = await mountUnified(fakeScope(), { empty })
      for (const regionKey of ['row.tabCn', 'row.tabGlobal']) {
        const tab = Array.from(m.container.querySelectorAll<HTMLButtonElement>('.dsm-workbuddy-tab'))
          .find(btn => btn.textContent?.includes(regionKey))
        expect(tab).toBeDefined()
        await m.click(tab!)
        expect(m.container.querySelector('.dswba-unified-oauth-guide'), `guide for ${regionKey} empty=${empty}`).toBeNull()
        const tools = m.container.querySelector('.dsm-workbuddy-pool-tools')
        expect(tools?.textContent, `sign-in for ${regionKey} empty=${empty}`).toContain('row.oauthStart')
      }
      await m.unmount()
    }
  })

  it('clamps leftmost and rightmost hover cards inside the settings panel', async () => {
    const { m } = await mountUnified()
    const panel = m.container.querySelector('.dswba-unified-settings') as HTMLElement
    const wraps = Array.from(m.container.querySelectorAll<HTMLElement>('.dswba-unified-head-actions .dswba-hover-card-wrap'))
    expect(wraps).toHaveLength(6)
    // Simulate a 386px panel with six 60px buttons: a 250px tooltip centered on
    // the first or last button would overflow the panel by 55px without clamping.
    const panelLeft = 8
    const panelRight = 394
    const buttonWidth = 60
    const rect = (left: number, top: number, width: number, height: number) => ({
      left, right: left + width, top, bottom: top + height, width, height,
      x: left, y: top, toJSON: () => ({}),
    }) as DOMRect
    // A single prototype-level mock keyed by element identity: spying on the
    // prototype first and then on each wrap would collapse onto the same spy
    // in Vitest, so the last wrap's rect would overwrite every other element.
    const rects = new Map<HTMLElement, DOMRect>()
    rects.set(panel, rect(panelLeft, 0, panelRight - panelLeft, 800))
    wraps.forEach((wrap, index) => {
      rects.set(wrap, rect(panelLeft + index * buttonWidth, 100, buttonWidth, 44))
    })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return rects.get(this) ?? (this.classList.contains('dswba-hover-card') ? rect(0, 0, 250, 60) : rect(0, 0, 0, 0))
    })
    const tipWidth = 250
    for (const index of [0, 5]) {
      await act(async () => {
        wraps[index]!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))
      })
      const tip = m.container.querySelector<HTMLElement>('.dswba-unified-head-actions [role=tooltip]')!
      expect(tip).not.toBeNull()
      const wrapLeft = panelLeft + index * buttonWidth
      const centeredLeft = wrapLeft + buttonWidth / 2 - tipWidth / 2
      const expectedShift = Math.min(Math.max(centeredLeft, panelLeft + 4), panelRight - 4 - tipWidth) - centeredLeft
      expect(tip.style.transform).toBe(`translateX(calc(-50% + ${expectedShift}px))`)
      expect(centeredLeft + expectedShift).toBeGreaterThanOrEqual(panelLeft)
      expect(centeredLeft + expectedShift + tipWidth).toBeLessThanOrEqual(panelRight)
      await act(async () => {
        wraps[index]!.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }))
      })
    }
    await m.unmount()
  })

  it('uses a two-column grid for shared switches and single-line non-duplicated region rows', () => {
    const css = WORKBUDDY_CARD_CSS
    expect(css).toContain('.dswba-unified-general .dswba-unified-general-shared{display:grid;')
    expect(css).toContain('.dswba-unified-general-regions{display:flex;flex-direction:column;gap:6px}')
    expect(css).toContain('.dswba-unified-settings-card{display:flex;flex-direction:column;gap:6px;border:1px solid var(--dswba-border);border-radius:12px;background:var(--dswba-card);padding:8px 10px;min-width:0;container-type:inline-size}')
  })

  it('drops unused OAuth guide and duplicate provider locale keys', () => {
    for (const dict of [en, zh]) {
      for (const key of ['unified.oauthGuideTitle', 'unified.oauthGuideStep1', 'unified.oauthGuideStep2', 'unified.oauthGuideStep3', 'unified.general.provider']) {
        expect(key in dict).toBe(false)
      }
    }
  })

  it('keeps all original WorkBuddy feature entries in the one page', async () => {
    const { m } = await mountUnified()
    expect(m.container.querySelectorAll('.dsm-workbuddy-tab')).toHaveLength(2)
    expect(m.container.querySelectorAll('.dsm-workbuddy-panel-tab')).toHaveLength(5)
    expect(m.container.querySelector('.dswba-unified-head')).not.toBeNull()
    expect(m.container.querySelector('.dsm-workbuddy-settings-head')).toBeNull()
    expect(m.container.querySelector('.dsm-workbuddy-pool')).not.toBeNull()
    expect(m.container.querySelector('.dsm-workbuddy-models')).not.toBeNull()
    expect(m.container.querySelector('[id="dsm-workbuddy-panel-capabilities"]')).toBeNull()
    expect(m.container.querySelector('[id="dsm-workbuddy-panel-diag"]')).not.toBeNull()
    expect(m.container.querySelector('[id="dsm-workbuddy-panel-ledger"]')).not.toBeNull()
    expect(m.container.querySelector('[id="dsm-workbuddy-panel-sdk"]')).not.toBeNull()
    await m.unmount()
  })

  it('styles the screenshot statistics row, option rows and bottom action bar', () => {
    const css = WORKBUDDY_CARD_CSS
    const start = css.indexOf('/* ---- 单一设置入口的整体签到风格')
    expect(start).toBeGreaterThanOrEqual(0)
    const seriesMarker = '.dsm-workbuddy-page.dsm-workbuddy-page:not(.dsm-workbuddy-settings)'
    expect(start).toBeGreaterThan(css.indexOf(seriesMarker))
    const overrides = css.slice(start)
    for (const expected of [
      '.dswba-unified-workbuddy .dsm-workbuddy-turn-credits{margin:0 0 4px;padding:0;border:0;border-radius:0;background:transparent;font-size:13.5px;font-weight:600;color:var(--dswba-sub)}',
      '.dswba-unified-workbuddy .dsm-workbuddy-pool-head{',
      '.dswba-unified-workbuddy .dsm-workbuddy-pool-account-select{',
      '.dswba-unified-workbuddy .dsm-workbuddy-usage .dsm-workbuddy-pool-settings.dsm-workbuddy-pool-modebar{',
      '.dswba-unified-workbuddy .dsm-workbuddy-pool-switchrow{',
      '.dswba-unified-workbuddy .dsm-workbuddy-model-actions{',
      '.dswba-unified-workbuddy .dsm-btn-primary{',
      '.dswba-unified-workbuddy .dsm-btn-outline{',
      '.dswba-unified-settings .dswba-unified-head-switch{',
    ]) {
      expect(overrides, `${expected} is missing from the check-in style overrides`).toContain(expected)
    }
    expect(overrides).toContain('display:flex;flex-direction:column;gap:8px;width:100%;box-sizing:border-box;color:inherit;padding-bottom:20px')
    expect(overrides).toContain('margin:8px 0 4px;padding:8px 10px')
  })

  it('applies the check-in visual language to all five sub-pages', () => {
    const css = WORKBUDDY_CARD_CSS.slice(WORKBUDDY_CARD_CSS.indexOf('/* ---- 单一设置入口的整体签到风格'))
    for (const selector of [
      '.dswba-unified-workbuddy .dsm-workbuddy-pool-row{',
      ':is(.dswba-unified-workbuddy, .dsm-workbuddy-page) .dsm-workbuddy-model{',
      '.dswba-unified-workbuddy .dsm-workbuddy-pref{',
      '.dswba-unified-workbuddy .dsm-workbuddy-diag{',
      '.dswba-unified-workbuddy .dsm-workbuddy-ledger-summary-cell{',
      '.dswba-unified-workbuddy .dsm-workbuddy-sdk-master{',
      '.dswba-unified-workbuddy .dsm-workbuddy-panel-tab-active{',
    ]) {
      expect(css, `${selector} is missing`).toContain(selector)
    }
  })

  it('makes the selected region tab obvious and removes the sub-tab black bottom edge', () => {
    const css = WORKBUDDY_CARD_CSS
    // Region tabs: only the border colour/width distinguishes selected from
    // unselected; neither state paints a cell background.
    expect(css).toContain('.dswba-unified-workbuddy .dsm-workbuddy-tab-cell{border-radius:10px;padding:6px 10px;background:transparent;border:1px solid var(--dswba-border)}')
    expect(css).toContain('.dswba-unified-workbuddy .dsm-workbuddy-tab-cell:has(.dsm-workbuddy-tab-active){border:2px solid var(--dswba-brand);background:transparent;opacity:1}')
    expect(css).not.toContain('background:rgba(47,124,246,.14)')
    expect(css).not.toContain('box-shadow:0 2px 10px rgba(47,124,246,.16)')
    expect(css).toContain('.dswba-unified-workbuddy .dsm-workbuddy-tab-cell:not(:has(.dsm-workbuddy-tab-active)){opacity:.62}')
    expect(css).toContain('.dswba-unified-workbuddy .dsm-workbuddy-tab-active{color:var(--dswba-brand);font-weight:700}')
    // Sub-tabs: no inherited negative margin / bottom border on the active pill.
    expect(css).toContain('.dswba-unified-workbuddy .dsm-workbuddy-panel-tab{margin-bottom:0;border:0;border-bottom:0;')
    expect(css).toContain('.dswba-unified-workbuddy .dsm-workbuddy-panel-tab-active{margin-bottom:0;border:0;border-bottom:0;background:rgba(47,124,246,.12);color:var(--dswba-brand);border-radius:9px}')
  })

  it('drives both regions from one engine scheduler per region — no legacy CN check-in timer or writer', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/index.ts'), 'utf8')
    // Exactly two engines, one per region, both built by the same factory.
    expect((source.match(/createGlobalCheckinEngine\(\{/g) ?? []).length).toBe(2)
    expect(source).toContain("region: 'cn',")
    expect(source).toContain("region: 'global',")
    // ONE timer map keyed by region, and the tick delegates to the engine.
    expect(source).toContain('const autoCheckinTimers: Partial<Record<WorkBuddyRegion, ReturnType<typeof setTimeout>>> = {}')
    expect(source).toContain('alignedRegionTick(')
    expect(source).toContain('alignSharedCheckinSettings,')
    // The legacy pool check-in batch (a second writer/claim path) is gone.
    expect(source).not.toMatch(/\bcheckinAllAccounts\s*\(/)
    // The pool action and the Settings page both drive the SAME engine.
    expect(source).toContain("checkinEngines[region].runCheckin({ trigger: 'manual', accountIds: memberIds })")
    // No separate setInterval daemon for check-in; timers are one-shot setTimeout.
    expect(source).not.toMatch(/setInterval\([^)]*checkin/i)
  })

  it('puts 「账号池」 h3 before its nested 「本池包含的账号」 h4', async () => {
    const { m } = await mountUnified()
    try {
    const pool = m.container.querySelector('.dsm-workbuddy-pool')!
    const children = Array.from(pool.children)
    const members = children.findIndex(node => node.classList.contains('dsm-workbuddy-pool-members'))
    const head = children.findIndex(node => node.classList.contains('dsm-workbuddy-pool-head'))
    expect(members).toBeGreaterThanOrEqual(0)
    expect(head).toBeGreaterThanOrEqual(0)
    expect(head).toBeLessThan(members)
    const h3 = pool.querySelector<HTMLHeadingElement>('h3.dsm-workbuddy-pool-title')!
    const h4 = pool.querySelector<HTMLHeadingElement>('h4.dsm-workbuddy-pool-members-title')!
    expect(h3).not.toBeNull()
    expect(h4).not.toBeNull()
    expect(h3.compareDocumentPosition(h4) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(m.container.textContent).toContain('row.poolMembersTitle')
    } finally {
    await m.unmount()
    }
  })

  it('removes the per-region 「国际版账号 N 个」 card', async () => {
    const { m } = await mountUnified()
    expect(m.container.querySelector('.dswba-unified-accounts')).toBeNull()
    expect(m.container.textContent).not.toContain('accounts.count')
    // Account management is still present in the pool sub-tab.
    expect(m.container.querySelector('.dsm-workbuddy-pool-table')).not.toBeNull()
    await m.unmount()
  })

  it('shows check-in history from BOTH regions with region tags', async () => {
    const { m } = await mountUnified(fakeScope(), {
      history: {
        cn: [{ atMs: 1_700_000_000_000, trigger: 'auto', summary: { claimed: 1, already: 0, failed: 0, creditsGained: 25 } }],
        global: [{ atMs: 1_700_000_060_000, trigger: 'manual', summary: { claimed: 2, already: 1, failed: 0, creditsGained: 125 } }],
      },
    })
    const card = m.container.querySelector('.dswba-unified-history')
    expect(card).not.toBeNull()
    expect(card?.textContent).toContain('unified.history.title')
    const rows = Array.from(card?.querySelectorAll('.dswba-unified-history-row') ?? [])
    expect(rows).toHaveLength(2)
    expect(rows[0]?.textContent).toContain('unified.region.global')
    expect(rows[1]?.textContent).toContain('unified.region.cn')
    await m.unmount()
  })

  it('E: places model discard/save in the models head row, drops the empty hoisted pool draft bar, and puts one cheer+author card last', async () => {
    const scope = fakeScope({})
    const { m } = await mountUnified(scope)

    // (a) Model discard/save live inside `.dsm-workbuddy-models-head-actions`.
    const headActions = m.container.querySelector('.dsm-workbuddy-models-head-actions')!
    expect(headActions).not.toBeNull()
    const findHeadBtn = (label: string): HTMLButtonElement =>
      Array.from(headActions.querySelectorAll('button')).find(b => b.textContent?.includes(label))!
    expect(findHeadBtn('row.modelsRefresh')).not.toBeNull()
    const discardBtn = findHeadBtn('row.discard')
    const saveBtn = findHeadBtn('row.save')
    expect(discardBtn).not.toBeNull()
    expect(saveBtn).not.toBeNull()
    expect(m.container.querySelector('.dsm-workbuddy-model-actions')).toBeNull()
    expect(discardBtn.disabled).toBe(true)
    expect(saveBtn.disabled).toBe(true)

    // Edit model draft -> both enabled; discard -> dirty cleared -> disabled again.
    const modelCheckbox = m.container.querySelector<HTMLInputElement>('.dsm-workbuddy-model-enabled input[type=checkbox]')!
    expect(modelCheckbox).not.toBeNull()
    await m.click(modelCheckbox)
    expect(findHeadBtn('row.discard').disabled).toBe(false)
    expect(findHeadBtn('row.save').disabled).toBe(false)
    await m.click(findHeadBtn('row.discard'))
    expect(findHeadBtn('row.discard').disabled).toBe(true)
    // Save also runs its real save path without throwing when re-dirtied.
    await m.click(modelCheckbox)
    await m.click(findHeadBtn('row.save'))
    await m.settle()

    // (b) Pool preferences are hoisted to 通用设置 and commit on the click, so
    // the old draft shell (note + permanently disabled discard/save bar) must
    // not render an empty block.
    expect(m.container.querySelector('.dsm-workbuddy-pool-save-bar')).toBeNull()

    // (c) Exactly ONE cheer link on the settings page, in the bottom card, author on right.
    const root = m.container.querySelector('.dswba-unified-settings')!
    const cheerLinks = root.querySelectorAll('a.dsm-workbuddy-usage-cheer')
    expect(cheerLinks).toHaveLength(1)
    const lastCard = root.lastElementChild!
    expect(lastCard.classList.contains('dswba-unified-cheer-card')).toBe(true)
    expect(lastCard.querySelectorAll('a.dsm-workbuddy-usage-cheer')).toHaveLength(1)
    const link = lastCard.querySelector<HTMLAnchorElement>('a.dsm-workbuddy-usage-cheer')!
    expect(link.getAttribute('href')).toBe('https://github.com/byteat/dsh-workbuddy-account')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    const author = lastCard.querySelector('.dswba-unified-author')!
    expect(author).not.toBeNull()
    expect(author.textContent).toBe('unified.author')
    expect(zh['unified.author']).toBe('作者：byteat')
    expect(en['unified.author']).toBe('Author: byteat')
    expect(zh['unified.author']).toContain('byteat')
    expect(en['unified.author']).toContain('byteat')
    // Version sits on the SAME cheer row, AFTER the author, and is the
    // build-time injected constant prefixed with "v" (never hard-coded).
    const version = lastCard.querySelector('.dswba-unified-version')!
    expect(version).not.toBeNull()
    expect(version.textContent).toBe(`v${WORKBUDDY_ACCOUNT_VERSION}`)
    expect(author.compareDocumentPosition(version) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(link.compareDocumentPosition(author) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(lastCard.contains(version)).toBe(true)
    expect(version.parentElement?.contains(author)).toBe(true)
    const versionStyle = version.getAttribute('style') ?? ''
    expect(versionStyle).toContain('font-size: 12px')
    expect(versionStyle).toContain('color:')
    expect(WORKBUDDY_CARD_CSS).toContain('.dswba-unified-cheer-card .dswba-unified-version{font-size:12px;color:var(--dswba-sub);font-variant-numeric:tabular-nums;white-space:nowrap}')
    expect(WORKBUDDY_CARD_CSS).toContain('.dswba-unified-cheer-card .dswba-unified-cheer-meta{display:inline-flex;align-items:center;gap:28px;min-width:0;white-space:nowrap}')
    expect(WORKBUDDY_CARD_CSS).toContain('.dswba-unified-cheer-card .dsm-workbuddy-usage-cheer{color:var(--dswba-brand);font-size:13px;font-weight:550;text-decoration:none}')
    // Bottom card sits after both the model pool area and the check-in history card.
    expect(lastCard.compareDocumentPosition(m.container.querySelector('.dswba-unified-history')!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    await m.unmount()
  })

  it('always renders exactly ONE merged check-in history card (even when empty) with scroll-bounded body', async () => {
    const { m } = await mountUnified()
    const cards = m.container.querySelectorAll('.dswba-unified-settings .dswba-unified-history')
    expect(cards).toHaveLength(1)
    expect(cards[0]?.textContent).toMatch(/No check-in records yet|还没有签到记录/)
    expect(cards[0]?.querySelectorAll('.dswba-unified-history-row')).toHaveLength(0)
    expect(cards[0]?.querySelector<HTMLButtonElement>('.dsm-workbuddy-pool-log-clear')?.disabled).toBe(true)
    expect(m.container.querySelectorAll('.dswba-checkin-panel')).toHaveLength(0)
    await m.unmount()

    const withRows = await mountUnified(fakeScope(), {
      history: {
        cn: [{ atMs: 1_700_000_000_000, trigger: 'auto', summary: { claimed: 1, already: 0, failed: 0, creditsGained: 25 } }],
        global: [{ atMs: 1_700_000_060_000, trigger: 'manual', summary: { claimed: 2, already: 0, failed: 0, creditsGained: 50 } }],
      },
    })
    const cards2 = withRows.m.container.querySelectorAll('.dswba-unified-settings .dswba-unified-history')
    expect(cards2).toHaveLength(1)
    const body = cards2[0]?.querySelector('.dswba-unified-history-body')
    expect(body).not.toBeNull()
    expect(body?.querySelectorAll('.dswba-unified-history-row')).toHaveLength(2)
    expect(WORKBUDDY_CARD_CSS).toContain('.dswba-unified-history-body{max-height:186px;overflow-y:auto}')
    expect(WORKBUDDY_CARD_CSS).toContain('.dsm-workbuddy-pool-log-body{max-height:186px;overflow-y:auto}')
    await withRows.m.unmount()
  })

  it('clear button posts to Host clear-history and reloads persisted empty history (not just local state)', async () => {
    const { m, calls } = await mountUnified(fakeScope(), {
      history: {
        cn: [{ atMs: 1_700_000_000_000, trigger: 'auto', summary: { claimed: 1, already: 0, failed: 0, creditsGained: 25 } }],
        global: [{ atMs: 1_700_000_060_000, trigger: 'manual', summary: { claimed: 2, already: 0, failed: 0, creditsGained: 50 } }],
      },
    })
    expect(m.container.querySelectorAll('.dswba-unified-history-row')).toHaveLength(2)
    const clearBtn = m.container.querySelector<HTMLButtonElement>('.dswba-unified-history .dsm-workbuddy-pool-log-clear')!
    expect(clearBtn).not.toBeNull()
    expect(clearBtn.disabled).toBe(false)

    await m.click(clearBtn)
    await m.settle()

    const clearPosts = calls.filter(c => c.url.includes('global-checkin/clear-history') && c.init?.method === 'POST')
    expect(clearPosts).toHaveLength(1)
    expect(clearPosts[0]?.url).toContain('clear-history?region=all')
    // Reloaded from the Host's cleared state: rows gone, card still present.
    expect(m.container.querySelectorAll('.dswba-unified-history')).toHaveLength(1)
    expect(m.container.querySelectorAll('.dswba-unified-history-row')).toHaveLength(0)
    expect(m.text()).toContain('unified.notice.historyCleared')
    await m.unmount()
  })

  it('keeps the done-state label 已全部签到 on one line without overflowing its equal-width cell', async () => {
    const { m } = await mountUnified(fakeScope(), { allChecked: true })
    const actions = m.container.querySelector('.dswba-unified-head-actions')!
    const buttons = Array.from(actions.querySelectorAll<HTMLButtonElement>('button'))
    expect(buttons).toHaveLength(6)
    expect(buttons[0]?.textContent).toContain('unified.action.checkinAllDone')
    expect(zh['unified.action.checkinAllDone']).toBe('已全部签到')
    expect(en['unified.action.checkinAllDone']).toBe('All checked in')
    // Six equal-width grid cells with enough minimum width for the longest label.
    const css = WORKBUDDY_CARD_CSS
    expect(css).toContain('grid-template-columns:repeat(6,minmax(0,1fr))')
    expect(css).toContain('.dswba-unified-head-actions button{width:100%;min-width:0;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:4px;height:30px;min-height:30px;padding:4px 6px;font-size:12px;line-height:16px')
    expect(actions.querySelectorAll('.dswba-hover-card-wrap')).toHaveLength(6)
    await m.unmount()
  })

  it('gives every switch in 通用设置 its own hover explanation card', async () => {
    const { m } = await mountUnified()
    const cards = m.container.querySelector('.dswba-unified-settings-cards')!
    // 8 shared + 6 region toggles x 2 regions + 4 CN-only switches in 单区设置.
    const toggles = Array.from(cards.querySelectorAll('.dswba-unified-general-toggle'))
    expect(toggles).toHaveLength(25)
    const wraps = Array.from(cards.querySelectorAll<HTMLElement>('.dswba-hover-card-wrap'))
    expect(wraps.length).toBeGreaterThanOrEqual(toggles.length)
    // Every toggle is inside a hover card whose body is its own hint, not a shared placeholder.
    const hintKeys = [
      'row.cliBridgeHint', 'row.webSearchHint', 'row.sidebarPanelHint', 'row.usageIdentityHint',
      'row.keepPromptLastHint', 'row.sessionTitleHint', 'row.dropAllThinkingHint',
      'row.channelRejectContinueHint',
      'row.poolEnabledHint', 'row.poolRefreshCredentialsHint', 'row.poolGrowthRedeemHint',
      'row.poolGrowthActivityHint', 'row.imageToolHint', 'row.showNewModelsHint',
      'row.showCreditsCnHint', 'row.showCreditsGlobalHint', 'row.videoToolHint',
      'row.poolCascadeGuardHint', 'row.poolAutoWaitForResetHint',
    ]
    const texts = wraps.map(wrap => wrap.querySelector('[role=tooltip]')?.textContent ?? '')
    // Hover each distinct toggle and confirm a specific hint appears, then hides.
    const checked = new Set<string>()
    for (const wrap of wraps) {
      if (!wrap.querySelector('.dswba-unified-general-toggle')) continue
      await act(async () => {
        wrap.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))
      })
      const tip = wrap.querySelector('[role=tooltip]')
      expect(tip).not.toBeNull()
      const matched = hintKeys.find(key => tip?.textContent?.includes(key))
      expect(matched, `tip missing a specific hint: ${tip?.textContent}`).toBeDefined()
      checked.add(matched!)
      await act(async () => {
        wrap.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }))
      })
      expect(wrap.querySelector('[role=tooltip]')).toBeNull()
    }
    expect(checked.size).toBe(hintKeys.length)
    void texts
    await m.unmount()
  })

  it('flips a top-edge hover card below the trigger instead of escaping the panel', async () => {
    const { m } = await mountUnified()
    const general = m.container.querySelector('.dswba-unified-general')!
    const wrap = general.querySelector('.dswba-unified-general-toggle')!.closest<HTMLElement>('.dswba-hover-card-wrap')!
    const rect = (left: number, top: number, width: number, height: number) => ({
      left, right: left + width, top, bottom: top + height, width, height,
      x: left, y: top, toJSON: () => ({}),
    }) as DOMRect
    // Panel starts at y=0; the first switch sits at y=10 with a 60px-tall card
    // above it, so an upward card would cross the top edge by 50px.
    const rects = new Map<HTMLElement, DOMRect>()
    rects.set(general, rect(0, 0, 520, 800))
    rects.set(wrap, rect(20, 10, 80, 22))
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return rects.get(this) ?? (this.classList.contains('dswba-hover-card') ? rect(0, 0, 250, 60) : rect(0, 0, 0, 0))
    })
    await act(async () => {
      wrap.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))
    })
    const tip = wrap.querySelector<HTMLElement>('[role=tooltip]')!
    expect(tip).not.toBeNull()
    expect(tip.style.top).toBe('calc(100% + 8px)')
    expect(tip.style.bottom).toBe('auto')
    expect(wrap.classList.contains('dswba-hover-card-below')).toBe(true)
    await m.unmount()
  })

  it('renders six compact 30px buttons with matching 14px linear icons (stroke 1.8)', async () => {
    const { m } = await mountUnified()
    const actions = m.container.querySelector('.dswba-unified-head-actions')!
    const buttons = Array.from(actions.querySelectorAll<HTMLButtonElement>('button'))
    expect(buttons).toHaveLength(6)
    const icons = actions.querySelectorAll('svg.dswba-action-icon')
    expect(icons).toHaveLength(6)
    for (const svg of Array.from(icons)) {
      expect(svg.getAttribute('width')).toBe('14')
      expect(svg.getAttribute('height')).toBe('14')
      expect(svg.getAttribute('fill')).toBe('none')
      for (const path of Array.from(svg.querySelectorAll('path'))) {
        expect(path.getAttribute('stroke')).toBe('currentColor')
        expect(path.getAttribute('stroke-width')).toBe('1.8')
      }
    }
    for (const button of buttons) {
      expect(button.style.height).toBe('30px')
      expect(button.style.padding).toBe('4px 6px')
      expect(button.style.fontSize).toBe('12px')
      expect(button.style.flexWrap !== 'wrap').toBe(true)
    }
    // CSS single row of 6 equal columns + narrow card fallback to clean 3 columns.
    expect(WORKBUDDY_CARD_CSS).toContain('grid-template-columns:repeat(6,minmax(0,1fr))')
    expect(WORKBUDDY_CARD_CSS).toContain('@container (max-width: 639px)')
    await m.unmount()
  })

  it('keeps the sub-tab bar non-sticky and unclipped inside the unified surface', () => {
    const css = WORKBUDDY_CARD_CSS
    expect(css).toContain('.dswba-unified-workbuddy .dsm-workbuddy-panels{position:relative;top:auto;')
    expect(css).toContain('.dswba-unified-workbuddy,.dswba-unified-workbuddy .dsm-workbuddy-page,.dswba-unified-workbuddy .dsm-workbuddy-page-body{overflow:visible}')
    expect(css).toContain('.dswba-unified-workbuddy .dsm-workbuddy-usage{overflow:visible;')
  })

  it('renders each region setting once in its own row (no duplicate identical switch blocks)', async () => {
    const { m } = await mountUnified()
    const container = m.container.querySelector('.dswba-unified-regional .dswba-unified-general-regions')!
    const rows = Array.from(container.querySelectorAll('.dswba-unified-general-row'))
    expect(rows.length).toBeGreaterThanOrEqual(6)
    const keys = rows.map(r => r.getAttribute('data-setting'))
    expect(new Set(keys).size).toBe(keys.length)
    for (const row of rows.filter(r => r.querySelectorAll('.dswba-unified-general-toggle').length === 2)) {
      expect(row.querySelectorAll('.dswba-unified-general-tag.dswba-unified-general-region-cn')).toHaveLength(1)
      expect(row.querySelectorAll('.dswba-unified-general-tag.dswba-unified-general-region-global')).toHaveLength(1)
      expect(row.querySelectorAll('input[type=checkbox]')).toHaveLength(2)
    }
    await m.unmount()
  })

  it('manual check-in posts region=all (both regions together) and uses the shared done label', async () => {
    const { m, calls } = await mountUnified()
    const checkinBtn = m.container.querySelector<HTMLButtonElement>('button[data-action=checkinAll]')!
    expect(checkinBtn).not.toBeNull()
    expect(checkinBtn.disabled).toBe(false)
    await m.click(checkinBtn)
    const posts = calls.filter(c => c.url.includes('global-checkin/checkin') && c.init?.method === 'POST')
    expect(posts.length).toBeGreaterThanOrEqual(1)
    expect(posts[0]!.url).toContain('region=all')
    await m.unmount()
  })

  it('lists target model options from enabledModelIds in settingsScope without catalog refresh', async () => {
    const scope = fakeScope({
      regions: {
        cn: {
          enabled: true,
          enabledModelIds: ['local-model-1', 'local-model-2'],
          pool: { enabled: true, targetModelId: 'local-model-2', memberAccountIds: [], orderAccountIds: [] },
        },
        global: { enabled: true, enabledModelIds: [], pool: { enabled: true, memberAccountIds: [], orderAccountIds: [] } },
      },
    })
    const { m } = await mountUnified(scope)
    const row = m.container.querySelector('.dswba-unified-general-row[data-setting=targetModel]')!
    const cnSelect = row.querySelector<HTMLSelectElement>('select[aria-label*="cn"]')!
    expect(cnSelect).not.toBeNull()
    const values = Array.from(cnSelect.querySelectorAll('option')).map(o => o.value)
    expect(values).toEqual(['', 'local-model-1', 'local-model-2'])
    expect(cnSelect.value).toBe('local-model-2')
    await m.unmount()
  })

  it('renames the hour setting to 自动签到时间 and updates descriptions for unified logic', async () => {
    const source = readFileSync(resolve(process.cwd(), 'src/client/GlobalCheckinPanel.tsx'), 'utf8')
    expect(source).toContain('"settings.hour": "自动签到时间"')
    expect(source).not.toContain('"settings.hour": "每日目标时间"')
    expect(source).not.toContain('"accounts.title": "国际版账号"')
    expect(source).not.toContain('为全部国际版账号签到一次')
    expect(zh['unified.autoCheckinHintGlobal']).toContain('手动与自动签到都会同时处理两区全部插件 OAuth 账号')
    expect(zh['unified.tip.checkinAll']).toContain('自动跳过')
    await mountUnified().then(r => r.m.unmount())
  })
})
