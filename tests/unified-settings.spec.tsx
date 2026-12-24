// @vitest-environment jsdom
/**
 * The redesigned single Settings page: check-in-style UI for BOTH regions.
 *
 * Pins the user's clarification (no "two pages glued together"):
 *
 *   1. ONE `settings.section` and ONE `settings.section.icon` in the real
 *      `src/client/index.tsx`; no top-level two-page segmented buttons.
 *   2. ONE daily auto check-in switch in the unified header, in the SAME DOM
 *      shape as AccountPool's domestic switch (`dsm-workbuddy-pool-switchrow`
 *      > `label.sw` > `input` + `span.sw-track`), with the same position for
 *      domestic and global. Global writes to `/global-checkin/settings`;
 *      domestic edits the pool draft (saved by the pool's Save button).
 *   3. BOTH regions render the check-in-style summary card grid (rounded card +
 *      colored dot + label + big value + subtext), using only real fields:
 *      global from `/global-checkin/state`, domestic from `pool.autoCheckinToday`
 *      and `pool.accounts[].credits` (no invented daily credits / next run).
 *   4. All original WorkBuddy features stay in the DOM: CN/global region tabs,
 *      six sub-tabs, account pool, model catalog, capabilities, diagnostics,
 *      ledger and SDK; global check-in settings, account cards and history.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UnifiedSettingsPanel } from '../src/client/UnifiedSettingsPanel.tsx'
import { WORKBUDDY_CARD_CSS } from '../src/client/styles.ts'
import { en, zh } from '../src/client/locales.ts'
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
      autoCheckinToday: { done: 1, total: 2, pending: 1 },
    },
  }
}

function checkinState(): Record<string, unknown> {
  return {
    plugin: 'dsh-workbuddy-account',
    summary: {
      total: 1,
      checkedIn: 1,
      pending: 0,
      failed: 0,
      todayCredits: 125,
      availableCredits: 702,
      availableCreditsKnown: 1,
    },
    settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30 },
    scheduler: { nextRunAtMs: Date.now() + 3_600_000 },
    accounts: [{
      id: 'acc-1',
      name: '账号A',
      owner: 'desktop',
      expiresAtMs: Date.now() + 86_400_000,
      cached: { todayCheckedIn: true, todayCredit: 125, availableCredits: 702, streakDays: 3, cumulativeDays: 9 },
    }],
    history: [],
    serverNowMs: Date.now(),
    source: { exists: true, readErrors: 0 },
  }
}

async function mountUnified(scope = fakeScope(), options: { emptyGlobal?: boolean } = {}) {
  const calls: { url: string, init: any }[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: any, init: any) => {
    const target = String(url)
    calls.push({ url: target, init })
    const body = target.includes('global-checkin/state')
      ? options.emptyGlobal === true
        ? { ...checkinState(), accounts: [], summary: { total: 0, checkedIn: 0, pending: 0, failed: 0, todayCredits: 0, availableCredits: 0, availableCreditsKnown: 0 } }
        : checkinState()
      : target.includes('/usage')
        ? usageOf()
        : {}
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
  if (input === null) throw new Error('unified header auto check-in switch is missing')
  return input
}

function summaryCards(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.dswba-unified-summary-card'))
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

  it('gives both regions the same switch DOM shape in its own row', async () => {
    const { m, calls } = await mountUnified()
    // The switch row is a SIBLING of the header, never inside its title line.
    const head = m.container.querySelector('.dswba-unified-head')
    const row = m.container.querySelector('.dswba-unified-head-switch')
    expect(head).not.toBeNull()
    expect(row).not.toBeNull()
    expect(head?.contains(row!)).toBe(false)
    expect(head?.parentElement).toBe(row?.parentElement)
    // CN: the domestic switch is hoisted to the header (no duplicate in the pool).
    const cnRow = m.container.querySelector('.dswba-unified-head-switch')
    expect(cnRow?.classList.contains('dsm-workbuddy-pool-switchrow')).toBe(true)
    expect(cnRow?.querySelector('label.sw > input[type=checkbox] + span.sw-track')).not.toBeNull()
    expect(headerSwitch(m.container).checked).toBe(true)
    expect(Array.from(m.container.querySelectorAll('.dsm-workbuddy-pool-auto-checkin .dsm-workbuddy-pool-switchrow b')).some(b => b.textContent?.includes('row.poolAutoCheckin'))).toBe(false)

    // Switch to global region: same shape, same position, and it writes the
    // global check-in setting (not the pool draft).
    const globalTab = Array.from(m.container.querySelectorAll<HTMLButtonElement>('.dsm-workbuddy-tab'))
      .find(btn => btn.textContent?.includes('row.tabGlobal'))
    expect(globalTab).toBeDefined()
    await m.click(globalTab!)
    const globalRow = m.container.querySelector('.dswba-unified-head-switch')
    expect(globalRow?.classList.contains('dsm-workbuddy-pool-switchrow')).toBe(true)
    expect(globalRow?.querySelector('label.sw > input[type=checkbox] + span.sw-track')).not.toBeNull()
    await m.click(headerSwitch(m.container))
    const posted = calls.find(c => c.url.includes('global-checkin/settings') && c.init?.method === 'POST')
    expect(posted).toBeDefined()
    expect(JSON.parse(String(posted!.init.body))).toEqual({ autoCheckin: false })
    await m.unmount()
  })

  it('persists the domestic auto check-in switch through the pool Save button', async () => {
    const { m, calls } = await mountUnified()
    const save = m.container.querySelector<HTMLButtonElement>('.dsm-workbuddy-pool-save-buttons .dsm-btn-primary')
    expect(save?.disabled).toBe(true)
    await m.click(headerSwitch(m.container))
    expect(headerSwitch(m.container).checked).toBe(false)
    expect(m.container.textContent).toContain('unified.autoCheckinUnsaved')
    expect(save?.disabled).toBe(false)
    await m.click(m.button('row.poolSaved'))
    const saved = calls.find(c => c.url.includes('/__save') && c.init?.method === 'POST')
    expect(saved).toBeDefined()
    expect(JSON.parse(String(saved!.init.body)).value.cn.pool.autoCheckin).toBe(false)
    await m.unmount()
  })

  it('renders check-in-style summary cards for domestic with real fields only', async () => {
    const { m } = await mountUnified()
    const cards = summaryCards(m.container)
    expect(cards).toHaveLength(4)
    const text = cards.map(card => card.textContent ?? '')
    expect(text[0]).toContain('1/2') // pool.autoCheckinToday done/total
    expect(text[1]).toContain('unified.summary.todayCreditsUnavailable') // no invented CN daily credits
    expect(text[2]).toContain('702') // 400 + 302
    expect(text[3]).toContain('unified.autoCheckinOn')
    await m.unmount()
  })

  it('renders check-in-style summary cards and extras for global', async () => {
    const { m } = await mountUnified()
    const globalTab = Array.from(m.container.querySelectorAll<HTMLButtonElement>('.dsm-workbuddy-tab'))
      .find(btn => btn.textContent?.includes('row.tabGlobal'))
    await m.click(globalTab!)
    const cards = summaryCards(m.container)
    expect(cards).toHaveLength(4)
    const text = cards.map(card => card.textContent ?? '')
    expect(text[0]).toContain('1/1')
    expect(text[1]).toContain('125')
    expect(text[2]).toContain('702')
    expect(text[3]).toContain('unified.summary.autoNextSub') // real scheduler, no CN fabricated time
    // Global check-in account cards, history and settings fold use the same UI.
    expect(m.container.querySelector('.dswba-unified-accounts .dswba-unified-accounts')).toBeNull()
    expect(m.container.querySelector('.dswba-unified-accounts')).not.toBeNull()
    expect(m.container.querySelector('.dswba-unified-history')).not.toBeNull()
    const settingsButton = m.button('unified.action.settings')
    await m.click(settingsButton)
    expect(m.container.querySelector('.dswba-unified-fold')).not.toBeNull()
    await m.unmount()
  })

  it('keeps all original WorkBuddy feature entries in the one page', async () => {
    const { m } = await mountUnified()
    expect(m.container.querySelectorAll('.dsm-workbuddy-tab')).toHaveLength(2)
    expect(m.container.querySelectorAll('.dsm-workbuddy-panel-tab')).toHaveLength(6)
    expect(m.container.querySelector('.dswba-unified-head')).not.toBeNull()
    expect(m.container.querySelector('.dsm-workbuddy-settings-head')).toBeNull()
    expect(m.container.querySelector('.dsm-workbuddy-pool')).not.toBeNull()
    expect(m.container.querySelector('.dsm-workbuddy-models')).not.toBeNull()
    expect(m.container.querySelector('[id="dsm-workbuddy-panel-capabilities"]')).not.toBeNull()
    expect(m.container.querySelector('[id="dsm-workbuddy-panel-diag"]')).not.toBeNull()
    expect(m.container.querySelector('[id="dsm-workbuddy-panel-ledger"]')).not.toBeNull()
    expect(m.container.querySelector('[id="dsm-workbuddy-panel-sdk"]')).not.toBeNull()
    await m.unmount()
  })

  it('styles the screenshot statistics row, option rows and bottom action bar', () => {
    const css = WORKBUDDY_CARD_CSS
    const start = css.indexOf('/* ---- 单一设置入口的整体签到风格')
    expect(start).toBeGreaterThanOrEqual(0)
    // The override block is appended AFTER seriesLayoutCss so its declarations
    // actually win in the cascade for all six sub-pages.
    const seriesMarker = '.dsm-workbuddy-page.dsm-workbuddy-page:not(.dsm-workbuddy-settings)'
    expect(start).toBeGreaterThan(css.indexOf(seriesMarker))
    const overrides = css.slice(start)
    for (const expected of [
      // 「本区已计价 12 轮，共 0 积分 · 最近一次计价 0」
      '.dswba-unified-workbuddy .dsm-workbuddy-turn-credits{',
      '.dswba-unified-workbuddy .dsm-workbuddy-turn-credits::before{',
      // 「账号池」标题与「使用哪个账号」下拉
      '.dswba-unified-workbuddy .dsm-workbuddy-pool-head{',
      '.dswba-unified-workbuddy .dsm-workbuddy-pool-account-select{',
      // 「启用账号池 / 每天自动签到 / 自动刷新即将过期的登录」开关行
      '.dswba-unified-workbuddy .dsm-workbuddy-usage .dsm-workbuddy-pool-settings.dsm-workbuddy-pool-modebar{',
      '.dswba-unified-workbuddy .dsm-workbuddy-pool-switchrow{',
      // 底部「鼓励一下 ★ / 放弃修改 / 保存」
      '.dswba-unified-workbuddy .dsm-workbuddy-model-actions{',
      '.dswba-unified-workbuddy .dsm-btn-primary{',
      '.dswba-unified-workbuddy .dsm-btn-outline{',
      '.dswba-unified-settings .dswba-unified-head-switch{',
    ]) {
      expect(overrides, `${expected} is missing from the check-in style overrides`).toContain(expected)
    }
    // Bottom action bar must not be clipped by the settings column.
    expect(overrides).toContain('display:flex;flex-direction:column;gap:12px;width:100%;box-sizing:border-box;color:inherit;padding-bottom:24px')
    expect(overrides).toContain('margin:12px 0 16px;padding:12px 14px')
    // Every rule in the override block is scoped: plugin/page surfaces untouched.
    for (const line of overrides.split('\n')) {
      const at = line.indexOf('{')
      if (at === -1 || line.trimStart().startsWith('/*') || line.trimStart().startsWith('*')) continue
      expect(line.slice(0, at), 'override rules must stay inside .dswba-unified-*').toMatch(/^\.dswba-unified-/u)
    }
  })

  it('applies the check-in visual language to all six sub-pages', async () => {
    const { m } = await mountUnified()
    const css = WORKBUDDY_CARD_CSS.slice(WORKBUDDY_CARD_CSS.indexOf('/* ---- 单一设置入口的整体签到风格'))
    // 账号 / 模型 / 能力 / 诊断 / 统计 / SDK — each has its own scoped rules.
    for (const selector of [
      '.dswba-unified-workbuddy .dsm-workbuddy-pool-row{',
      '.dswba-unified-workbuddy .dsm-workbuddy-model{',
      '.dswba-unified-workbuddy .dsm-workbuddy-pref{',
      '.dswba-unified-workbuddy .dsm-workbuddy-diag{',
      '.dswba-unified-workbuddy .dsm-workbuddy-ledger-summary-cell{',
      '.dswba-unified-workbuddy .dsm-workbuddy-sdk-master{',
      '.dswba-unified-workbuddy .dsm-workbuddy-panel-tab-active{',
    ]) {
      expect(css, `${selector} is missing`).toContain(selector)
    }
    // The DOM really renders the six sub-tabs and the statistics/action rows.
    expect(m.container.querySelectorAll('.dsm-workbuddy-panel-tab')).toHaveLength(6)
    expect(m.container.querySelector('.dsm-workbuddy-model-actions')).not.toBeNull()
    await m.unmount()
  })

  it('uses the same four summary card labels in both regions', async () => {
    const { m } = await mountUnified()
    const labelsOf = () => Array.from(m.container.querySelectorAll('.dswba-unified-summary-card'))
      .map(card => card.querySelector('div > span:last-child')?.textContent)
    const cn = labelsOf()
    expect(cn).toEqual([
      'unified.summary.checked',
      'unified.summary.todayCredits',
      'unified.summary.totalCredits',
      'unified.summary.auto',
    ])
    // CN card 4 sub describes pool scheduling.
    expect(m.container.textContent).toContain('unified.summary.autoOn')
    const globalTab = Array.from(m.container.querySelectorAll<HTMLButtonElement>('.dsm-workbuddy-tab'))
      .find(btn => btn.textContent?.includes('row.tabGlobal'))
    await m.click(globalTab!)
    expect(labelsOf()).toEqual(cn)
    // Global card 4 sub describes the next run time.
    expect(m.container.textContent).toContain('unified.summary.autoNextSub')
    await m.unmount()
  })

  for (const emptyGlobal of [false, true]) {
    it(`shows the 3-step OAuth guide ${emptyGlobal ? 'without' : 'with'} plugin-owned international accounts`, async () => {
      const { m } = await mountUnified(fakeScope(), { emptyGlobal })
      const globalTab = Array.from(m.container.querySelectorAll<HTMLButtonElement>('.dsm-workbuddy-tab'))
        .find(btn => btn.textContent?.includes('row.tabGlobal'))
      await m.click(globalTab!)
      const guide = m.container.querySelector('.dswba-unified-oauth-guide')
      expect(guide).not.toBeNull()
      expect(guide?.textContent).toContain('unified.oauthGuideStep1')
      expect(guide?.textContent).toContain('unified.oauthGuideStep2')
      expect(guide?.textContent).toContain('unified.oauthGuideStep3')
      // Reuses the existing OAuthSignIn action, not a new login flow.
      expect(guide?.querySelector('button')?.textContent).toContain('row.oauth')
      // No desktop/import exception switch anywhere in the settings fold.
      expect(m.container.querySelector('input[aria-label="settings.desktop"]')).toBeNull()
      const settingsButton = m.button('unified.action.settings')
      await m.click(settingsButton)
      expect(m.container.textContent).toContain('Plugin OAuth accounts only')
      expect(m.text()).not.toContain('allowDesktopGlobalCheckin')
      await m.unmount()
    })
  }
})
