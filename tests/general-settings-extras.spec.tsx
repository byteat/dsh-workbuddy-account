// @vitest-environment jsdom
/**
 * The CN-only controls migrated from the removed 「能力」 tab into 「通用设置」.
 *
 * The unified settings page hoists GeneralSettings, so without these tests a
 * controls-only refactor could silently drop the domestic CLI, image/video and
 * credit-readout choices while all tab-count assertions stayed green.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GeneralSettingsExtras } from '../src/client/GeneralSettingsExtras.tsx'
import { fakeScope, mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

const MEDIA = {
  models: [
    { id: 'hunyuan-image-alpha', name: 'Hunyuan Image', tags: ['text-to-image'] },
    { id: 'kling-video-v3', name: 'Kling V3', tags: ['text-to-video'] },
    { id: 'minimax-video-h3', name: 'Minimax H3', tags: ['text-to-video', 'image-to-video'] },
  ],
}

async function render(scopeValue: Record<string, unknown> = {}) {
  const calls = stubFetch(url => ({
    body: String(url).includes('media-models') ? MEDIA : {},
  }))
  const onChanged = vi.fn()
  const onError = vi.fn()
  const m = await mount(GeneralSettingsExtras, {
    t,
    settingsScope: fakeScope(scopeValue),
    catalogByRegion: { cn: [{ id: 'glm-5.3', name: 'GLM-5.3' }], global: [{ id: 'hy3', name: 'Hunyuan3' }] },
    disabled: false,
    onChanged,
    onError,
  })
  await m.settle()
  return { m, calls, onChanged, onError }
}

describe('CN-only controls in 通用设置', () => {
  it('renders the CN credit readout and position without any global counterpart', async () => {
    const { m } = await render({ regions: { cn: { enabled: true }, global: { enabled: true } } })
    const readout = m.container.querySelector('[data-setting=creditReadout]')
    expect(readout).not.toBeNull()
    expect(readout?.querySelector('.dsm-workbuddy-pref-check')).not.toBeNull()
    expect(readout?.querySelector('.dsm-workbuddy-credit-position')).not.toBeNull()
    // The international gateway has no settings surface in this build.
    expect(m.container.querySelectorAll('.dsm-workbuddy-pref-check')).toHaveLength(1)
    expect(m.container.querySelectorAll('.dsm-workbuddy-credit-position')).toHaveLength(1)
    await m.unmount()
  })

  it('writes the credit position as a minimal server-merged patch', async () => {
    const { m, calls } = await render({ regions: { cn: { enabled: true, cnBase: 'https://wb.tencentbuddy.com' } } })
    const select = m.container.querySelector<HTMLSelectElement>('[data-setting=creditReadout] .dsm-workbuddy-credit-position')!
    await m.choose(select, 'stats')
    const saves = calls.filter(c => String(c.url).includes('/__save'))
    expect(saves.length).toBeGreaterThan(0)
    const body = JSON.parse(String(saves[saves.length - 1]!.init.body))
    expect(body.field).toBe('regions')
    expect(body.value.cn).toEqual({ creditPosition: 'stats' })
    await m.unmount()
  })

  it('shows the three CLI route pickers only while the CLI bridge is on', async () => {
    const off = await render({})
    expect(off.m.container.querySelector('[data-setting=cliBridgePickers]')).toBeNull()
    await off.m.unmount()
    const on = await render({ cliBridge: { enabled: true } })
    expect(on.m.container.querySelectorAll('[data-setting=cliBridgePickers] select')).toHaveLength(3)
    await on.m.unmount()
  })

  it('loads the media roster and shows the CN image/video pickers when their tools are on', async () => {
    const { m, calls } = await render({
      regions: { cn: { enabled: true, imageToolEnabled: true, videoToolEnabled: true } },
    })
    expect(calls.some(c => String(c.url).includes('media-models'))).toBe(true)
    expect(m.container.querySelector('.dsm-workbuddy-image-model-select')).not.toBeNull()
    expect(m.container.querySelectorAll('.dsm-workbuddy-video-model-select')).toHaveLength(2)
    expect(m.container.querySelector('[data-setting=mediaModels]')).not.toBeNull()
    await m.unmount()
  })

  it('does not request the media roster while both CN media tools are off', async () => {
    const { m, calls } = await render({ regions: { cn: { enabled: true } } })
    expect(calls.some(c => String(c.url).includes('media-models'))).toBe(false)
    await m.unmount()
  })
})
