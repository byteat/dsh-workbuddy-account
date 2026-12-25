// @vitest-environment jsdom
/**
 * Two settings-page regressions pinned together:
 *
 *  1. A vertical row's title container used to inherit `flex:1 1 170px` — a
 *     WIDTH basis written for horizontal rows. In a column flex it became a
 *     170px HEIGHT basis, pushing the select 150–250px below its own caption.
 *  2. "Show credits in the composer toolbar" was hardcoded to CN although
 *     both regions support the readout and its position.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RegionalSettings } from '../src/client/RegionalSettings.tsx'
import { GeneralSettings } from '../src/client/GeneralSettings.tsx'
import { WORKBUDDY_CARD_CSS } from '../src/client/styles.ts'
import { en, zh } from '../src/client/locales.ts'
import { fakeScope, mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

function ruleBody(css: string, selector: string): string {
  const at = css.indexOf(`${selector}{`)
  return at < 0 ? '' : css.slice(at + selector.length + 1, css.indexOf('}', at))
}

async function render(scopeValue: Record<string, unknown> = {}) {
  const calls = stubFetch(() => ({ body: {} }))
  const m = await mount(RegionalSettings, {
    t,
    settingsScope: fakeScope(scopeValue),
    catalogByRegion: {},
    disabled: false,
    onChanged: () => {},
    onError: () => {},
    busy: false,
    loading: false,
  })
  await m.settle()
  return { m, calls }
}

describe('settings row layout does not inflate vertical gap', () => {
  it('scopes the 170px flex basis to horizontal rows, never to vertical rows', () => {
    const vertical = ruleBody(WORKBUDDY_CARD_CSS, '.dswba-unified-card-row-copy')
    expect(vertical, 'vertical row copy rule missing').not.toBe('')
    expect(vertical).toContain('flex:0 0 auto')
    expect(vertical).not.toContain('170px')
    expect(ruleBody(WORKBUDDY_CARD_CSS, '.dswba-unified-card-row-inline>.dswba-unified-card-row-copy')).toContain('flex:1 1 170px')
    expect(ruleBody(WORKBUDDY_CARD_CSS, '.dswba-unified-card-row')).toContain('gap:4px')
    expect(ruleBody(WORKBUDDY_CARD_CSS, '.dswba-unified-card-row-compact')).toContain('flex-direction:row')
  })

  it('uses a compact horizontal row for single-select settings', async () => {
    const css = WORKBUDDY_CARD_CSS
    expect(css).toContain('.dswba-unified-general .dswba-unified-general-shared>[data-setting]{grid-column:1 / -1}')
    stubFetch(() => ({ body: {} }))
    const m = await mount(GeneralSettings as never, {
      t,
      ct: t,
      settingsScope: fakeScope(),
      checkinState: { settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30 } },
      catalogByRegion: {},
      onCheckinSettings: () => {},
      onChanged: () => {},
      onError: () => {},
      busy: false,
      loading: false,
    })
    try {
      for (const key of ['checkinHour', 'retryMinutes', 'pollInterval']) {
        const row = m.container.querySelector(`[data-setting=${key}]`)!
        expect(row.classList.contains('dswba-unified-card-row-compact'), `${key} should be a compact horizontal row`).toBe(true)
      }
    } finally {
      await m.unmount()
    }
  })
})

describe('composer credit readout and position are per-region settings', () => {
  it('uses a neutral title with region-specific hover hints in both locales', async () => {
    expect(zh['row.showCreditsLabel']).toBe('在输入框工具栏显示积分读数')
    expect(en['row.showCreditsLabel']).toBe('Show credits in the composer toolbar')
    expect(zh['row.showCreditsLabelHint']).toContain('按区域')
    expect(en['row.showCreditsLabelHint']).toContain('Per-region')
    const { m } = await render({ regions: { cn: { enabled: true }, global: { enabled: true } } })
    try {
      const row = m.container.querySelector('[data-setting=creditReadout]')!
      expect(row.querySelector('.dswba-unified-card-row-title')?.textContent).toBe('row.showCreditsLabel')
      expect(row.querySelectorAll('.dswba-unified-general-tag.dswba-unified-general-region-cn')).toHaveLength(1)
      expect(row.querySelectorAll('.dswba-unified-general-tag.dswba-unified-general-region-global')).toHaveLength(1)
      expect(row.querySelectorAll('input[type=checkbox]')).toHaveLength(2)
      expect(row.querySelectorAll('select')).toHaveLength(2)
      expect(row.querySelector<HTMLSelectElement>('select[aria-label*="row.tabCn"]')).not.toBeNull()
      expect(row.querySelector<HTMLSelectElement>('select[aria-label*="row.tabGlobal"]')).not.toBeNull()
    } finally {
      await m.unmount()
    }
  })

  it('writes each region switch and position only to its own region slot', async () => {
    const { m, calls } = await render({
      regions: {
        cn: { enabled: true, showCreditsInMainUi: false, creditPosition: 'composer' },
        global: { enabled: true, showCreditsInMainUi: false, creditPosition: 'composer' },
      },
    })
    try {
      const cnBox = m.container.querySelector<HTMLInputElement>('input[data-setting=showCredits-cn]')!
      const globalBox = m.container.querySelector<HTMLInputElement>('input[data-setting=showCredits-global]')!
      expect(cnBox.checked).toBe(false)
      expect(globalBox.checked).toBe(false)

      await m.click(globalBox)
      let saves = calls.filter(c => String(c.url).includes('/__save'))
      let body = JSON.parse(String(saves[saves.length - 1]!.init.body))
      expect(body.field).toBe('regions')
      expect(Object.keys(body.value)).toEqual(['global'])
      expect(body.value.global).toEqual({ showCreditsInMainUi: true })

      await m.click(cnBox)
      saves = calls.filter(c => String(c.url).includes('/__save'))
      body = JSON.parse(String(saves[saves.length - 1]!.init.body))
      expect(Object.keys(body.value)).toEqual(['cn'])
      expect(body.value.cn).toEqual({ showCreditsInMainUi: true })

      const globalSelect = m.container.querySelector<HTMLSelectElement>('select[aria-label*="row.tabGlobal"]')!
      await m.choose(globalSelect, 'stats')
      saves = calls.filter(c => String(c.url).includes('/__save'))
      body = JSON.parse(String(saves[saves.length - 1]!.init.body))
      expect(Object.keys(body.value)).toEqual(['global'])
      expect(body.value.global).toEqual({ creditPosition: 'stats' })

      const cnSelect = m.container.querySelector<HTMLSelectElement>('select[aria-label*="row.tabCn"]')!
      expect(cnSelect.value).toBe('composer')
    } finally {
      await m.unmount()
    }
  })

  it('disables only the switched-off region controls', async () => {
    const { m } = await render({ regions: { cn: { enabled: true }, global: { enabled: false } } })
    try {
      const cnBox = m.container.querySelector<HTMLInputElement>('input[data-setting=showCredits-cn]')!
      const globalBox = m.container.querySelector<HTMLInputElement>('input[data-setting=showCredits-global]')!
      expect(cnBox.disabled).toBe(false)
      expect(globalBox.disabled).toBe(true)
      const cnSelect = m.container.querySelector<HTMLSelectElement>('select[aria-label*="row.tabCn"]')!
      const globalSelect = m.container.querySelector<HTMLSelectElement>('select[aria-label*="row.tabGlobal"]')!
      expect(cnSelect.disabled).toBe(false)
      expect(globalSelect.disabled).toBe(true)
    } finally {
      await m.unmount()
    }
  })
})
