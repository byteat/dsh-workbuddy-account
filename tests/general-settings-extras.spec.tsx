// @vitest-environment jsdom
/**
 * The "分区设置" card (region-scoped keys) and the shared CLI route pickers.
 *
 * Every region-scoped control from the removed 「能力」 tab must stay reachable
 * in ONE regional card with 国内版 / 国际版 labels, while shared CLI pickers
 * live on the shared 「通用设置」 card. Target-model rates must use the full
 * catalog with active promotions, not a trimmed `pool.catalog`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RegionalSettings } from '../src/client/RegionalSettings.tsx'
import { SingleRegionSettings } from '../src/client/SingleRegionSettings.tsx'
import { CliBridgePickers } from '../src/client/GeneralSettingsExtras.tsx'
import { fakeScope, mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

const MEDIA = {
  models: [
    { id: 'hunyuan-image-alpha', name: 'Hunyuan Image', tags: ['text-to-image'] },
    { id: 'kling-video-v3', name: 'Kling V3', tags: ['text-to-video'] },
    { id: 'minimax-video-h3', name: 'Minimax H3', tags: ['text-to-video', 'image-to-video'] },
  ],
}

async function renderRegional(scopeValue: Record<string, unknown> = {}, catalogByRegion: any = {}) {
  const calls = stubFetch(url => ({
    body: String(url).includes('media-models') ? MEDIA : {},
  }))
  const onChanged = vi.fn()
  const onError = vi.fn()
  const m = await mount(RegionalSettings, {
    t,
    settingsScope: fakeScope(scopeValue),
    catalogByRegion,
    disabled: false,
    onChanged,
    onError,
    busy: false,
    loading: false,
  })
  await m.settle()
  return { m, calls, onChanged, onError }
}

async function renderSingle(scopeValue: Record<string, unknown> = {}) {
  const calls = stubFetch(url => ({
    body: String(url).includes('media-models') ? MEDIA : {},
  }))
  const onChanged = vi.fn()
  const onError = vi.fn()
  const m = await mount(SingleRegionSettings, {
    t,
    settingsScope: fakeScope(scopeValue),
    onChanged,
    onError,
    busy: false,
    loading: false,
  })
  await m.settle()
  return { m, calls, onChanged, onError }
}

describe('the single 分区设置 card', () => {
  it('renders region-scoped rows with 国内版 / 国际版 labels; CN-only controls live in the separate 单区设置 card', async () => {
    const { m } = await renderRegional({ regions: { cn: { enabled: true }, global: { enabled: true } } })
    const { m: single } = await renderSingle({ regions: { cn: { enabled: true }, global: { enabled: true } } })
    expect(m.container.querySelector('.dswba-unified-regional')).not.toBeNull()
    expect(single.container.querySelector('.dswba-unified-single-region')).not.toBeNull()
    for (const key of ['poolEnabled', 'targetModel', 'probeSize', 'creditFloor', 'creditReadout']) {
      expect(m.container.querySelector(`[data-setting=${key}]`), `missing ${key}`).not.toBeNull()
    }
    for (const key of ['cnBase', 'videoTool', 'mediaModels']) {
      expect(m.container.querySelector(`[data-setting=${key}]`), `${key} must not be in 分区设置`).toBeNull()
      expect(single.container.querySelector(`[data-setting=${key}]`), `missing ${key} in 单区设置`).not.toBeNull()
    }
    // Every region row carries a 国内版 tag; shared-only rows are absent here.
    expect(m.container.querySelector('[data-setting=sharedSwitches]')).toBeNull()
    expect(m.container.querySelector('[data-setting=cliBridgePickers]')).toBeNull()
    const creditRow = m.container.querySelector('[data-setting=creditReadout]')!
    expect(creditRow.querySelectorAll('.dswba-unified-general-tag.dswba-unified-general-region-cn')).toHaveLength(1)
    expect(creditRow.querySelectorAll('.dswba-unified-general-tag.dswba-unified-general-region-global')).toHaveLength(1)
    const videoRow = single.container.querySelector('[data-setting=videoTool]')!
    expect(videoRow.querySelectorAll('.dswba-unified-general-tag.dswba-unified-general-region-cn')).toHaveLength(1)
    expect(videoRow.querySelectorAll('.dswba-unified-general-tag.dswba-unified-general-region-global')).toHaveLength(0)
    await m.unmount()
    await single.unmount()
  })

  it('shows the promotion rate over the catalog rate in the target-model dropdown', async () => {
    const now = Date.now()
    const { m } = await renderRegional({ regions: { cn: { enabledModelIds: ['m1', 'm2'] } } }, {
      cn: [
        { id: 'm1', name: 'Model One', creditMultiplier: 0.79 },
        { id: 'm2', name: 'Model Two', creditMultiplier: 0.4, promos: [
          { id: 'p1', label: 'Night', priority: 1, source: 'promotion',
            schedule: { daily: [{ start: '00:00', end: '23:59' }] },
            discount: { multiplier: 0.1, displayMode: 'replace' } },
        ] },
      ],
    })
    void now
    const select = m.container.querySelector<HTMLSelectElement>('[data-setting=targetModel] select[aria-label^=cn]')!
    const labels = Array.from(select.querySelectorAll('option')).map(o => o.textContent ?? '')
    expect(labels).toContain('Model One (x0.79)')
    expect(labels).toContain('Model Two (x0.10)')
    await m.unmount()
  })

  it('writes the credit position as a minimal server-merged patch', async () => {
    const { m, calls } = await renderRegional({ regions: { cn: { enabled: true, cnBase: 'https://wb.tencentbuddy.com' } } })
    const select = m.container.querySelector<HTMLSelectElement>('[data-setting=creditReadout] .dsm-workbuddy-credit-position')!
    await m.choose(select, 'stats')
    const saves = calls.filter(c => String(c.url).includes('/__save'))
    expect(saves.length).toBeGreaterThan(0)
    const body = JSON.parse(String(saves[saves.length - 1]!.init.body))
    expect(body.field).toBe('regions')
    expect(body.value.cn).toEqual({ creditPosition: 'stats' })
    await m.unmount()
  })

  it('loads the media roster and shows the CN image/video pickers when their tools are on', async () => {
    const { m, calls } = await renderSingle({
      regions: { cn: { enabled: true, imageToolEnabled: true, videoToolEnabled: true } },
    })
    expect(calls.some(c => String(c.url).includes('media-models'))).toBe(true)
    expect(m.container.querySelector('.dsm-workbuddy-image-model-select')).not.toBeNull()
    expect(m.container.querySelectorAll('.dsm-workbuddy-video-model-select')).toHaveLength(2)
    await m.unmount()
  })

  it('does not request the media roster while both CN media tools are off', async () => {
    const { m, calls } = await renderRegional({ regions: { cn: { enabled: true } } })
    expect(calls.some(c => String(c.url).includes('media-models'))).toBe(false)
    await m.unmount()
  })
})

describe('shared CLI route pickers', () => {
  it('shows the three selectors with catalog options', async () => {
    stubFetch(() => ({ body: {} }))
    const m = await mount(CliBridgePickers, {
      t,
      settingsScope: fakeScope({ cliBridge: { enabled: true } }),
      catalogByRegion: { cn: [{ id: 'glm-5.3', name: 'GLM-5.3' }], global: [{ id: 'hy3', name: 'Hunyuan3' }] },
      disabled: false,
      onChanged: () => {},
      onError: () => {},
    })
    await m.settle()
    expect(m.container.querySelectorAll('[data-setting=cliBridgePickers] select')).toHaveLength(3)
    await m.unmount()
  })
})
