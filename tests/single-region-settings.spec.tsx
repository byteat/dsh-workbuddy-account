// @vitest-environment jsdom
/**
 * The 「单区设置」 card below 「分区设置」: options that only exist for one
 * region (currently 国内版), two per row, with a 国内版 tag, title HoverCard
 * and ⓘ click popup for each description.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { UnifiedSettingsPanel } from '../src/client/UnifiedSettingsPanel.tsx'
import { SingleRegionSettings } from '../src/client/SingleRegionSettings.tsx'
import { WORKBUDDY_CARD_CSS } from '../src/client/styles.ts'
import { fakeScope, mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

async function renderCard(pool: Record<string, unknown> = {}) {
  const calls = stubFetch(url => ({
    body: String(url).includes('global-checkin/state')
      ? { region: 'cn', plugin: 'dsh-workbuddy-account',
          summary: { total: 0, checkedIn: 0, pending: 0, failed: 0, todayCredits: 0, availableCredits: 0 },
          settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30 }, accounts: [], history: [], serverNowMs: Date.now() }
      : {},
  }))
  const onChanged = vi.fn()
  const onError = vi.fn()
  const m = await mount(SingleRegionSettings, {
    t,
    settingsScope: fakeScope({ regions: { cn: { enabled: true, pool: { enabled: true, memberAccountIds: [], orderAccountIds: [], ...pool } } } }),
    pool: { enabled: true, travelSupported: true, accounts: [] } as never,
    onChanged,
    onError,
    busy: false,
    loading: false,
  })
  await m.settle()
  return { m, calls, onChanged, onError }
}

describe('单区设置 card', () => {
  it('sits below 分区设置 with a two-column grid and 国内版 tag on every item', async () => {
    stubFetch(url => ({
      body: String(url).includes('global-checkin/state')
        ? { region: 'cn', plugin: 'dsh-workbuddy-account',
            summary: { total: 0, checkedIn: 0, pending: 0, failed: 0, todayCredits: 0, availableCredits: 0 },
            settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30 }, accounts: [], history: [], serverNowMs: Date.now() }
        : {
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
          },
    }))
    const m = await mount(UnifiedSettingsPanel as never, { t, checkinT: t, settingsScope: fakeScope(), surface: 'settings' })
    await m.settle()
    try {
      const cards = Array.from(m.container.querySelectorAll('.dswba-unified-settings-card'))
      expect(cards).toHaveLength(3)
      expect(cards[1]!.textContent).toContain('unified.regional.title')
      expect(cards[2]!.textContent).toContain('unified.singleRegion.title')
      const single = cards[2]!
      expect(single.querySelector('.dswba-unified-single-grid')).not.toBeNull()
      const items = Array.from(single.querySelectorAll('.dswba-unified-single-item'))
      expect(items.length).toBeGreaterThanOrEqual(3)
      for (const item of items) {
        expect(item.querySelector('.dswba-unified-general-tag.dswba-unified-general-region-cn')).not.toBeNull()
        expect(item.querySelector('.dswba-info-btn')).not.toBeNull()
        expect(item.querySelector('.dswba-hover-card-wrap')).not.toBeNull()
        expect(item.querySelectorAll('.dswba-info-btn')).toHaveLength(1)
      }
      expect(WORKBUDDY_CARD_CSS).toContain('.dswba-unified-single-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))')
      expect(WORKBUDDY_CARD_CSS).toContain('@container (max-width:430px)')
      // Non-toggle wide controls must span full width so they never stretch a neighbouring card.
      expect(single.querySelector('[data-setting=cnBase]')?.classList.contains('dswba-unified-single-item-full')).toBe(true)
      expect(single.querySelector('[data-setting=mediaModels]')?.classList.contains('dswba-unified-single-item-full')).toBe(true)
      expect(single.querySelector('[data-setting=videoTool]')?.classList.contains('dswba-unified-single-item-full')).toBe(false)
      const media = single.querySelector('[data-setting=mediaModels]')!
      expect(media.querySelector('summary')).toBeNull()
      expect(media.querySelectorAll('.dswba-unified-card-row-title')).toHaveLength(1)
      expect(WORKBUDDY_CARD_CSS).toContain('.dswba-unified-single-item-full{grid-column:1 / -1}')
    } finally {
      await m.unmount()
    }
  })

  it('offers CN-only pool switches (cat travel, cascade guard, auto wait) and writes each via its own key', async () => {
    const { m, calls, onChanged } = await renderCard()
    try {
      const travel = m.container.querySelector<HTMLInputElement>('[data-setting=growthTravel] input[type=checkbox]')!
      const cascade = m.container.querySelector<HTMLInputElement>('[data-setting=cascadeGuard] input[type=checkbox]')!
      const wait = m.container.querySelector<HTMLInputElement>('[data-setting=autoWaitForReset] input[type=checkbox]')!
      expect(travel).not.toBeNull()
      expect(cascade.checked).toBe(true)
      expect(wait.checked).toBe(false)
      await m.click(travel)
      expect(onChanged).toHaveBeenCalled()
      const saves = calls.filter(c => String(c.url).includes('/__save'))
      expect(saves.length).toBeGreaterThan(0)
      const body = JSON.parse(String(saves[saves.length - 1]!.init.body))
      expect(body.field).toBe('regions')
      expect(body.value.cn.pool.growthTravel).toBe(true)
      await m.click(cascade)
      const saves2 = calls.filter(c => String(c.url).includes('/__save'))
      expect(JSON.parse(String(saves2[saves2.length - 1]!.init.body)).value.cn.pool.cascadeGuard).toBe(false)
      await m.click(wait)
      const saves3 = calls.filter(c => String(c.url).includes('/__save'))
      expect(JSON.parse(String(saves3[saves3.length - 1]!.init.body)).value.cn.pool.autoWaitForReset).toBe(true)
    } finally {
      await m.unmount()
    }
  })

  it('hides cat travel when the Host does not support it, while keeping the other CN-only switches', async () => {
    const calls = stubFetch(() => ({ body: {} }))
    const m = await mount(SingleRegionSettings, {
      t,
      settingsScope: fakeScope({ regions: { cn: { enabled: true } } }),
      pool: { enabled: true, accounts: [] } as never,
      onChanged: vi.fn(), onError: vi.fn(), busy: false, loading: false,
    })
    await m.settle()
    try {
      expect(m.container.querySelector('[data-setting=growthTravel]')).toBeNull()
      expect(m.container.querySelector('[data-setting=cascadeGuard]')).not.toBeNull()
      expect(m.container.querySelector('[data-setting=autoWaitForReset]')).not.toBeNull()
      expect(calls.filter(c => String(c.url).includes('media-models'))).toHaveLength(0)
    } finally {
      await m.unmount()
    }
  })

  it('keeps the chosen video model visible on a legacy Host that does not refresh the settings mirror', async () => {
    const initial = {
      regions: {
        cn: { enabled: true, videoToolEnabled: true, imageToolEnabled: true, pool: { enabled: true, memberAccountIds: [], orderAccountIds: [] } },
      },
    }
    const legacyScope = {
      getSnapshot: () => ({ status: 'ready', value: initial, writable: true }),
      set: async () => true,
    }
    stubFetch((url) => ({
      status: 200,
      body: String(url).includes('__save')
        ? { ok: true } // legacy host: no value mirror returned
        : String(url).includes('media-models')
          ? { models: [
              { id: 'vidA', name: 'Video A', tags: ['text-to-video'] },
              { id: 'vidB', name: 'Video B', tags: ['text-to-video'] },
              { id: 'imgA', name: 'Img A', tags: ['text-to-image'] },
            ] }
          : {},
    }))
    const m = await mount(SingleRegionSettings, {
      t, settingsScope: legacyScope, pool: { enabled: true, accounts: [] } as never,
      onChanged: vi.fn(), onError: vi.fn(), busy: false, loading: false,
    })
    await m.settle()
    await act(async () => { await new Promise(r => setTimeout(r, 20)) })
    await m.settle()
    try {
      const sel = m.container.querySelector<HTMLSelectElement>('[data-setting=videoModel] select')!
      expect(sel).not.toBeNull()
      await m.choose(sel, 'vidA')
      await m.settle()
      const row = m.container.querySelector('[data-setting=videoModel]')
      expect(row, 'videoModel row must not disappear after selection').not.toBeNull()
      const selNow = m.container.querySelector<HTMLSelectElement>('[data-setting=videoModel] select')!
      expect(selNow.value).toBe('vidA')
      // Wide rows (imageModel / videoModel) render full-width, never squeezed into a side track.
      const freshRow = m.container.querySelector('[data-setting=videoModel]')!
      expect(freshRow.classList.contains('dswba-unified-single-item-full')).toBe(true)
      expect(m.container.querySelector('[data-setting=imageModel]')?.classList.contains('dswba-unified-single-item-full')).toBe(true)
    } finally {
      await m.unmount()
    }
  })

  it('shows the description when hovering the label and on clicking the single ⓘ', async () => {
    const { m } = await renderCard()
    try {
      const item = m.container.querySelector<HTMLElement>('[data-setting=growthTravel]')!
      const wrap = item.querySelector<HTMLElement>('.dswba-hover-card-wrap')!
      expect(wrap).not.toBeNull()
      // Hovering anywhere on the item — including the switch — opens the hint.
      await act(async () => {
        wrap.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))
      })
      expect(document.querySelector('[role=tooltip]')?.textContent).toContain('row.poolGrowthTravelHint')
      await act(async () => {
        wrap.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }))
      })
      // One ⓘ per item; clicking it opens the description dialog.
      const infos = Array.from(item.querySelectorAll<HTMLElement>('.dswba-info-btn'))
      expect(infos).toHaveLength(1)
      await m.click(infos[0]!)
      expect(document.body.querySelector('[role=dialog]')?.textContent).toContain('row.poolGrowthTravelHint')
      // Text comes before the switch.
      const copy = item.querySelector('.dswba-unified-single-item-copy')!
      const sw = item.querySelector('label.sw')!
      expect(copy.compareDocumentPosition(sw) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    } finally {
      await m.unmount()
    }
  })
})
