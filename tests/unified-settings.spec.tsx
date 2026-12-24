// @vitest-environment jsdom
/**
 * The single Settings entry: check-in + WorkBuddy in one section.
 *
 * Two regressions this suite pins:
 *
 *   1. ONE `settings.section` and ONE `settings.section.icon` in the real
 *      `src/client/index.tsx` — the previous build registered a second nav row
 *      for `CheckinPanel` under `dsh-workbuddy-account-checkin`.
 *   2. BOTH feature sets survive the merge: the international check-in summary,
 *      action bar, account cards, settings and history, AND the WorkBuddy card's
 *      region tabs, six sub-tabs, account pool, catalog and diagnostics.
 *
 * The check-in panel is styled with its own inline tokens, so the WorkBuddy half
 * is wrapped in `.dswba-unified-workbuddy` and restyled from the same palette
 * in `WORKBUDDY_CARD_CSS` — without changing any `dsm-workbuddy-*` class or
 * breaking `WorkBuddyCard`'s own sub-tab logic.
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
    settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30, allowDesktopGlobalCheckin: true },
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

async function mountUnified() {
  // CheckinPanel reads `response.text()`, WorkBuddyCard reads `response.json()`;
  // both must exist on the stub for the two halves to load together.
  vi.stubGlobal('fetch', vi.fn(async (url: any) => {
    const target = String(url)
    const body = target.includes('global-checkin/state')
      ? checkinState()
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
    settingsScope: fakeScope(),
    surface: 'settings',
  })
  await m.settle()
  return m
}

function checkinSectionPanel(container: HTMLElement): HTMLElement {
  const panel = container.querySelector<HTMLElement>('#dswba-unified-panel-checkin')
  if (panel === null) throw new Error('check-in panel is missing')
  return panel
}

function workbuddySectionPanel(container: HTMLElement): HTMLElement {
  const panel = container.querySelector<HTMLElement>('#dswba-unified-panel-workbuddy')
  if (panel === null) throw new Error('WorkBuddy panel is missing')
  return panel
}

describe('the single settings entry', () => {
  it('registers exactly ONE section and ONE icon in the real client entry', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/client/index.tsx'), 'utf8')
    expect(source.match(/name:\s*'settings\.section'/g) ?? []).toHaveLength(1)
    expect(source.match(/name:\s*'settings\.section\.icon'/g) ?? []).toHaveLength(1)
    expect(source).not.toContain('globalCheckinSectionId')
    expect(source).not.toMatch(/id:\s*['"]dsh-workbuddy-account-checkin['"]/)
    expect(source).toContain('WORKBUDDY_SETTINGS_SECTION_ID')
    expect(source).toContain('UnifiedSettingsPanel')
  })

  it('keeps the shared settings.workbuddy locale namespace and bilingual labels', () => {
    for (const key of ['unified.tabsAria', 'unified.tabCheckin', 'unified.tabWorkBuddy'] as const) {
      expect(zh[key]).toBeTruthy()
      expect(en[key]).toBeTruthy()
      expect(zh[key]).not.toBe(en[key])
    }
  })

  it('renders two section tabs with check-in selected by default', async () => {
    const m = await mountUnified()
    const tabs = Array.from(m.container.querySelectorAll<HTMLButtonElement>('.dswba-unified-tab'))
    expect(tabs.map(tab => tab.getAttribute('aria-selected'))).toEqual(['true', 'false'])
    expect(checkinSectionPanel(m.container).hidden).toBe(false)
    expect(workbuddySectionPanel(m.container).hidden).toBe(true)
    await m.unmount()
  })

  it('mounts BOTH feature sets in the one section', async () => {
    const m = await mountUnified()
    const checkin = checkinSectionPanel(m.container)
    const workbuddy = workbuddySectionPanel(m.container)

    // Check-in: header + auto toggle, summary grid, action bar, account card,
    // collapsible settings and history.
    expect(checkin.querySelector('.dswba-checkin-panel')).not.toBeNull()
    expect(checkin.querySelectorAll('.dswba-checkin-panel button').length).toBeGreaterThanOrEqual(4)
    expect(checkin.textContent).toContain('125')
    expect(checkin.textContent).toContain('702')

    // WorkBuddy: region tabs, six sub-tabs, page head and account pool.
    expect(workbuddy.querySelector('.dsm-workbuddy-settings-head')).not.toBeNull()
    expect(workbuddy.querySelectorAll('.dsm-workbuddy-tab').length).toBe(2)
    expect(workbuddy.querySelectorAll('.dsm-workbuddy-panel-tab').length).toBe(6)
    expect(workbuddy.querySelector('.dsm-workbuddy-usage')).not.toBeNull()
    await m.unmount()
  })

  it('switches between the two blocks without unmounting either', async () => {
    const m = await mountUnified()
    const workbuddyTab = Array.from(m.container.querySelectorAll<HTMLButtonElement>('.dswba-unified-tab'))[1]
    if (workbuddyTab === undefined) throw new Error('WorkBuddy tab is missing')
    await m.click(workbuddyTab)
    expect(workbuddyTab.getAttribute('aria-selected')).toBe('true')
    expect(checkinSectionPanel(m.container).hidden).toBe(true)
    expect(workbuddySectionPanel(m.container).hidden).toBe(false)
    // The check-in panel stays mounted so its state and polling survive a switch.
    expect(checkinSectionPanel(m.container).querySelector('.dswba-checkin-panel')).not.toBeNull()
    await m.unmount()
  })

  it('styles the unified shell with the check-in palette', () => {
    for (const selector of [
      '.dswba-unified-tabs{',
      '.dswba-unified-tab-active{',
      '.dswba-unified-workbuddy{',
      '.dswba-unified-workbuddy .dsm-workbuddy-settings-head{',
    ]) {
      expect(WORKBUDDY_CARD_CSS).toContain(selector)
    }
    expect(WORKBUDDY_CARD_CSS).toContain('border-radius:14px')
  })
})
