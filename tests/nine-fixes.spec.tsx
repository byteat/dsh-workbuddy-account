// @vitest-environment jsdom
/**
 * v1.5.5 九项行为回归：自动签到窗口防漂移、自动签到后即时同步、刷新积分更新
 * 已限流账户时间、文案与布局精简。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { UnifiedSettingsPanel } from '../src/client/UnifiedSettingsPanel.tsx'
import { DeviceProfileDialog } from '../src/client/DeviceProfileDialog.tsx'
import { WorkBuddyCard } from '../src/client/WorkBuddyCard.tsx'
import { WORKBUDDY_CARD_CSS } from '../src/client/styles.ts'
import { en, zh } from '../src/client/locales.ts'
import { decideScheduler, randomCheckinTargetFor } from '../src/global-checkin.ts'
import { probeTimeUpdatesOf } from '../src/account-pool-store.ts'
import { fakeScope, mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const NOW = Date.now()
const stateOf = (region: 'cn' | 'global', checkedIn = 1, atMs = NOW) => ({
  region,
  plugin: 'dsh-workbuddy-account',
  summary: { total: 2, checkedIn, pending: 2 - checkedIn, failed: 0, todayCredits: checkedIn * 25, availableCredits: 200, availableCreditsKnown: 2 },
  settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30 },
  scheduler: { nextRunAtMs: NOW + 3_600_000, lastTickAtMs: atMs, checkinHour: 8 },
  accounts: [], history: [], serverNowMs: NOW, source: { exists: true, readErrors: 0 },
})

function usageOf(region: 'cn' | 'global', credits = 100) {
  return {
    status: 'signed-in', region, accountId: 'a1', accountName: '账号A',
    domain: 'www.workbuddy.cn', tokenExpiresAtMs: NOW + 86_400_000,
    selectionExplicit: true, accounts: [
      { id: 'a1', accountName: '账号A', domain: 'www.workbuddy.cn', source: 'dsh', credentialOwner: 'plugin', tokenExpiresAtMs: NOW + 86_400_000, selected: true },
    ],
    models: [{ id: 'free-1', name: 'Free', creditMultiplier: 0 }],
    enabledModelIds: ['free-1'], imageModelIds: [], offModelIds: [], contextBudgets: {},
    credits: { total: credits, expiringSoon: 0, packages: [] },
    pool: {
      enabled: true, checkinSupported: true, targetModelId: 'free-1', targetModelSource: 'free',
      memberAccountIds: ['a1'], effectiveMemberAccountIds: ['a1'],
      catalog: [{ id: 'free-1', name: 'Free', creditMultiplier: 0 }],
      accounts: [{ accountId: 'a1', accountName: '账号A', credits, checkedInToday: false, member: true, current: true, excludedBy: 'rate-limited' }],
    },
  }
}

describe('v1.5.5 nine-item regression', () => {
  it('1. CN check-in cannot run outside the shared checkinHour ±30m window', () => {
    const settings = { autoCheckin: true, checkinHour: 8, retryMinutes: 30, minSpacingMs: 0, includeAccountIds: [], excludeAccountIds: [] }
    const midnight = new Date(2026, 11, 28, 0, 5, 0).getTime()
    const target = randomCheckinTargetFor(midnight, settings.checkinHour, 'dsh-workbuddy-account')
    expect(decideScheduler(midnight, settings, null, 2, target).action).toBe('idle')
    expect(decideScheduler(midnight, settings, null, 2, target).reason).toBe('before-window')
    // A stale checkinHour=0 state must be aligned before scheduling on both regions.
    const src = readFileSync(resolve(process.cwd(), 'src/index.ts'), 'utf8')
    expect(src).toContain('await alignSharedCheckinSettings()')
    expect(src).toContain('async function syncAutoCheckin()')
    expect(src).toContain('await alignSharedCheckinSettings()\n    if (!await checkinEngines[region].shouldSchedule())')
  })

  it('2. a new automatic check-in run immediately re-reads both regions usage', async () => {
    vi.useFakeTimers()
    let checkedIn = 0
    const calls: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: any, init: any) => {
      const target = String(url)
      calls.push(`${init?.method ?? 'GET'} ${target}`)
      const region = target.includes('region=cn') ? 'cn' : 'global'
      let body: unknown = {}
      if (target.includes('global-checkin/state')) body = stateOf(region, checkedIn)
      else if (target.includes('/usage')) body = usageOf(region)
      const text = JSON.stringify(body)
      return {
        ok: true, status: 200,
        headers: { get: () => 'application/json' },
        text: async () => text, json: async () => JSON.parse(text),
      }
    }))
    const m = await mount(UnifiedSettingsPanel as never, { t, checkinT: t, settingsScope: fakeScope({}), surface: 'settings' })
    // Fake timers: advance instead of m.settle() (which awaits setTimeout(0)).
    await vi.advanceTimersByTimeAsync(50)
    calls.length = 0
    // Simulate the Host's automatic check-in finishing: state reports a new run.
    checkedIn = 2
    const events: string[] = []
    const listener = () => events.push('usage-refresh')
    window.addEventListener('dsh-workbuddy-account:usage-refresh', listener)
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    // The check-in state poll that follows the run must immediately re-read
    // both regions' usage and notify the card instead of waiting 60s.
    const usageReads = calls.filter(c => c.includes('GET /plugins/dsh-workbuddy-account/usage'))
    expect(usageReads.some(c => c.includes('region=cn'))).toBe(true)
    expect(usageReads.some(c => c.includes('region=global'))).toBe(true)
    expect(events).toEqual(['usage-refresh'])
    window.removeEventListener('dsh-workbuddy-account:usage-refresh', listener)
    await m.unmount()
    vi.useRealTimers()
  })

  it('3. manual credit refresh updates visible probe atMs for rate-limited accounts while keeping cooldown', async () => {
    const src = readFileSync(resolve(process.cwd(), 'src/global-checkin.ts'), 'utf8')
    expect(src).toContain('if (row.balanceOnly === true && Number.isFinite(row.availableCredits))')
    expect(src).toContain('balanceAtMs: row.atMs')
    const idx = readFileSync(resolve(process.cwd(), 'src/index.ts'), 'utf8')
    expect(idx).toContain('onBalanceRefreshed: async run => { await refreshVisibleProbeTimes(')

    const oldAt = NOW - 3_600_000
    const retryAt = NOW + 8 * 3_600_000
    const before = {
      a1: { outcome: 'rate-limited' as const, atMs: oldAt, source: 'live-request' as const, retryAtMs: retryAt, modelId: 'm1' },
    }
    const updates = probeTimeUpdatesOf(before, NOW)
    expect(updates['a1']?.atMs).toBe(NOW)
    expect(updates['a1']?.retryAtMs).toBe(retryAt)
    expect(updates['a1']?.outcome).toBe('rate-limited')
    expect(updates['a1']?.source).toBe('live-request')
  })

  it('4/6/7. copy is refreshed and pool description fits one line', () => {
    expect(zh['unified.action.refresh']).toBe('刷新积分')
    expect(en['unified.action.refresh']).toBe('Refresh credits')
    expect(zh['unified.action.refreshBusy']).toContain('刷新积分')
    expect(zh['unified.tip.refresh']).toContain('积分')
    expect(zh['row.tabHint'].length).toBeLessThanOrEqual(20)
    expect(en['row.tabHint'].length).toBeLessThanOrEqual(60)
    expect(zh['row.poolRegionNote'].length).toBeLessThanOrEqual(18)
    expect(WORKBUDDY_CARD_CSS).toContain('.dsm-workbuddy-pool-note-inline{white-space:nowrap')
  })

  it('5. summary status card renders BEFORE the daily auto-checkin switch card', async () => {
    stubFetch(url => ({
      body: url.includes('global-checkin/state') ? stateOf(url.includes('region=cn') ? 'cn' : 'global')
        : url.includes('/usage') ? usageOf(url.includes('region=cn') ? 'cn' : 'global') : {},
    }))
    const m = await mount(UnifiedSettingsPanel as never, { t, checkinT: t, settingsScope: fakeScope({}), surface: 'settings' })
    await m.settle()
    const summary = m.container.querySelector('.dswba-unified-summary')
    const auto = m.container.querySelector('.dswba-unified-head-switch')
    expect(summary).not.toBeNull()
    expect(auto).not.toBeNull()
    expect(summary!.compareDocumentPosition(auto!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await m.unmount()
  })

  it('8/9. descriptions live in tooltips/popups, credits text is larger, author-version gap is wider', () => {
    expect(WORKBUDDY_CARD_CSS).toContain('.dswba-unified-workbuddy .dsm-workbuddy-turn-credits{margin:0 0 4px;padding:0;border:0;border-radius:0;background:transparent;font-size:13.5px;font-weight:600')
    expect(WORKBUDDY_CARD_CSS).toContain('.dswba-unified-cheer-card .dswba-unified-cheer-meta{display:inline-flex;align-items:center;gap:28px')
    expect(zh['unified.info.autoCheckinBody']).toContain('插件 OAuth')
    expect(zh['unified.info.poolBody']).toContain('免费模型并非无限量')
    expect(zh['unified.info.poolBody']).toContain('账号池完全独立')
    const poolSrc = readFileSync(resolve(process.cwd(), 'src/client/AccountPool.tsx'), 'utf8')
    // No remaining static descriptive <p> other than the single-line pool note
    // and the dynamic "serving outside pool" status line.
    const noteLines = poolSrc.split('\n').filter(l => l.includes('dsm-workbuddy-pool-note'))
    expect(noteLines.length).toBeLessThanOrEqual(2)
    expect(poolSrc).toContain('ⓘ')
    expect(poolSrc).toContain('labelWithInfo(')
    const unifiedSrc = readFileSync(resolve(process.cwd(), 'src/client/UnifiedSettingsPanel.tsx'), 'utf8')
    expect(unifiedSrc).toContain("body: ct('footer.note')")
    expect(unifiedSrc).not.toContain("h('span', null, ct('footer.note'))")
  })

  it('8b. only the three screenshot-exempt cards keep body descriptions; status hints stay', async () => {
    stubFetch(url => ({
      body: url.includes('global-checkin/state') ? stateOf(url.includes('region=cn') ? 'cn' : 'global')
        : url.includes('/usage') ? usageOf(url.includes('region=cn') ? 'cn' : 'global') : {},
    }))
    const m = await mount(UnifiedSettingsPanel as never, { t, checkinT: t, settingsScope: fakeScope({}), surface: 'settings' })
    await m.settle()
    // The three exempt cards keep their copy verbatim.
    expect(m.text()).toContain('unified.headerSubtitle')
    expect(m.text()).toContain('unified.summary.checkedBreakdown')
    expect(m.text()).toContain('unified.autoCheckinLabel')
    // Static descriptions elsewhere are no longer rendered as body text.
    expect(m.text()).not.toContain('row.poolRegionNote')
    expect(m.text()).not.toContain('row.tabHint')
    expect(m.container.querySelector('.dswba-unified-card-row-hint')).toBeNull()
    // The corresponding ⓘ popup carries the pooled description.
    const popups: string[] = []
    for (const btn of Array.from(m.container.querySelectorAll<HTMLElement>('.dswba-info-btn'))) {
      await m.click(btn)
      popups.push(document.body.querySelector('.dswba-info-card')?.textContent ?? '')
      await m.click(btn)
    }
    expect(popups.join('|')).toContain('unified.info.poolBody')
    // Status / warning / feedback copy stays in its original place.
    const poolSrc = readFileSync(resolve(process.cwd(), 'src/client/AccountPool.tsx'), 'utf8')
    expect(poolSrc).toContain("t('row.poolServingOutside'")
    expect(poolSrc).toContain("t('row.poolNoCandidateHint')")
    await m.unmount()
  })

  it('8c. card subtitles, icon style and device mode descriptions live in hover/ⓘ popups', async () => {
    stubFetch(url => ({
      body: url.includes('global-checkin/state') ? stateOf(url.includes('region=cn') ? 'cn' : 'global')
        : url.includes('/usage') ? usageOf(url.includes('region=cn') ? 'cn' : 'global') : {},
    }))
    const m = await mount(UnifiedSettingsPanel as never, { t, checkinT: t, settingsScope: fakeScope({}), surface: 'settings' })
    await m.settle()
    expect(m.container.querySelector('.dswba-unified-settings-card-sub'), 'card subtitles should be in popups').toBeNull()
    expect(m.text()).not.toContain('unified.regional.subtitle')
    expect(m.text()).not.toContain('row.iconStyleHint')
    const popups: string[] = []
    for (const btn of Array.from(m.container.querySelectorAll<HTMLElement>('.dswba-info-btn'))) {
      await m.click(btn)
      popups.push(document.body.querySelector('.dswba-info-card')?.textContent ?? '')
      await m.click(btn)
    }
    const joined = popups.join('|')
    expect(joined).toContain('unified.general.shared')
    expect(joined).toContain('unified.regional.subtitle')
    expect(joined).toContain('row.iconStyleHint')
    // Device mode's static description is in the title hover/ⓘ too; the
    // blocked/unsupported STATUS hint stays visible.
    const poolSrc = readFileSync(resolve(process.cwd(), 'src/client/AccountPool.tsx'), 'utf8')
    expect(poolSrc).toContain("title: t('row.deviceModeTitle'), body: `${t('row.deviceModeHintVirtual')} ${t('row.deviceModeHintReal')}`")
    expect(poolSrc).toContain("modeHintBlocked\n              ? h('span', { className: 'dsm-workbuddy-hint' }, t('row.deviceModeRealUnsupported'))")
    await m.unmount()
  })

  it('8d. global pages move static descriptions into popups and keep status hints', async () => {
    const m = await mount(DeviceProfileDialog as never, {
      t, accountName: '账号A', saved: { machineId: '', sessionId: '' },
      derived: undefined, derivedNote: undefined, saving: false, error: undefined,
      onCancel: () => {}, onSave: () => {},
    })
    await m.settle()
    for (const key of ['row.deviceDialogIntro', 'row.deviceRandomHint', 'row.deviceDialogP3Hint']) {
      expect(m.text(), `${key} should not be in body`).not.toContain(key)
    }
    const popups: string[] = []
    for (const btn of Array.from(m.container.querySelectorAll<HTMLElement>('.dswba-info-btn'))) {
      await m.click(btn)
      popups.push(document.body.querySelector('.dswba-info-card')?.textContent ?? '')
      await m.click(btn)
    }
    const joined = popups.join('|')
    expect(joined).toContain('row.deviceDialogIntro')
    expect(joined).toContain('row.deviceRandomHint')
    expect(joined).toContain('row.deviceDialogP3Hint')
    await m.unmount()

    const read = (file: string) => readFileSync(resolve(process.cwd(), 'src/client', file), 'utf8')
    // Removed body paragraphs on SDK / transfer / composer / models / diagnostics.
    expect(read('DeviceSdkPanel.tsx')).not.toContain(`<p className="dsm-workbuddy-hint">{t('sdk.masterHint')}</p>`)
    expect(read('DeviceSdkPanel.tsx')).not.toContain(`<p className="dsm-workbuddy-panel-note">{t('sdk.hint')}</p>`)
    expect(read('DeviceSdkPanel.tsx')).not.toContain(`<p className="dsm-workbuddy-hint">{t('sdk.fallbackHint')}</p>`)
    expect(read('AccountTransfer.tsx')).not.toContain(`<p className="dsm-workbuddy-hint">{t('row.transferHint')}</p>`)
    expect(read('AccountTransfer.tsx')).not.toContain(`<p className="dsm-workbuddy-hint">{t('row.transferSettingsSaltHint')}</p>`)
    expect(read('ComposerCredits.tsx')).not.toContain(`<p className="dsm-workbuddy-composer-panel-note">{t('composer.newModelsNote')}</p>`)
    expect(read('WorkBuddyCard.tsx')).not.toContain(`<p className="dsm-workbuddy-pool-note">{t('row.multiplierRefreshNote')}</p>`)
    expect(read('WorkBuddyCard.tsx')).not.toContain(`<p className="dsm-workbuddy-diag-hint">{t('row.diagHint')}</p>`)
    for (const file of ['DeviceSdkPanel.tsx', 'DeviceProfileDialog.tsx', 'AccountTransfer.tsx', 'ComposerCredits.tsx', 'WorkBuddyCard.tsx']) {
      expect(read(file), `${file} uses InfoButton`).toContain('InfoButton')
    }
    // Status / warning / feedback stays visible.
    expect(read('DeviceSdkPanel.tsx')).toContain(`{t('sdk.loading')}`)
    expect(read('DeviceSdkPanel.tsx')).toContain(`{t('sdk.unavailable')}`)
    expect(read('DeviceProfileDialog.tsx')).toContain(`{t('row.deviceModeRealBlocked')}`)
    expect(read('OAuthSignIn.tsx')).toContain(`{t('row.oauthWaiting',`)
  })

  it('8e. ledger and standalone preference descriptions live in popups; status hints stay', async () => {
    stubFetch(url => ({
      body: String(url).includes('/usage') ? usageOf('cn')
        : String(url).includes('/device') ? { mode: 'virtual' }
          : {},
    }))
    const m = await mount(WorkBuddyCard as never, {
      t, settingsScope: fakeScope({ regions: { cn: {} } }), view: 'page',
    })
    await m.settle()
    const source = readFileSync(resolve(process.cwd(), 'src/client/WorkBuddyCard.tsx'), 'utf8')
    expect(source).toContain("HoverCard title={t('row.creditLedgerLabel')} body={t('row.creditLedgerHint')}")
    expect(source).toContain("InfoButton title={t('row.creditLedgerLabel')} body={t('row.creditLedgerHint')}")
    // No static description keys remain as pref-hint body paragraphs.
    const hintLines = source.split('\n').filter(l => l.includes('dsm-workbuddy-pref-hint'))
    const staticKeys = [
      'row.imageToolHint', 'row.videoToolHint', 'row.videoModelHint', 'row.imageModelHint',
      'row.mediaModelsHint', 'row.cliBridgeHint', 'row.webSearchHint', 'row.cnBaseHint',
      'row.pollIntervalLead', 'row.sidebarPanelLead', 'row.dropAllThinkingLead', 'row.iconStyleLead',
      'row.upstreamHint', 'row.channelRejectHint', 'row.modelToolsHint', 'row.showCreditsHintInline',
      'row.showNewModelsHintInline', 'row.creditLedgerHint', 'row.creditPositionHintInline',
    ]
    for (const key of staticKeys) {
      expect(hintLines.some(l => l.includes(key)), `${key} should not be a pref-hint body`).toBe(false)
    }
    // Status / configuration value hints stay visible.
    expect(hintLines.some(l => l.includes('row.sessionTitleModel'))).toBe(true)
    expect(hintLines.some(l => l.includes('row.extraPrefixesCount'))).toBe(true)
    expect(source).toContain('{activeRegionOn ? null : creditPositionDisabledCaption}')
    await m.unmount()
  })
})
