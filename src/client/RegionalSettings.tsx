/**
 * The single "分区设置" card: every region-scoped key (`regions.cn.*` /
 * `regions.global.*`) in one place, with 国内版 / 国际版 tags on each row.
 *
 * Shared keys live in {@link GeneralSettings}. The composer credit readout and
 * its position apply to both regions; single-region options live in
 * {@link SingleRegionSettings} below this card. Every toggle commits on the
 * click through the verified landed-write helpers.
 *
 * Target-model option rates use the SAME full `models` + promotion rule as the
 * model list and the picker label (`effectiveCreditMultiplier`), NOT the
 * trimmed `pool.catalog` that drops `promos`.
 *
 * @module dsh-workbuddy-account/client/RegionalSettings
 */
import { createElement as h } from 'react'
import { HoverCard, InfoButton } from './HoverCard.tsx'
import {
  writePoolPreferences,
  writeRegionCreditPosition,
  writeRegionCreditsShown,
  writeRegionImageToolEnabled,
  writeRegionNewModelsShown,
} from './account-selection.ts'
import type { WorkBuddyAccountScope } from './account-selection.ts'
import { PROBE_INPUT_TOKEN_CHOICES } from '../probe.ts'
import { effectiveCreditMultiplier } from '../promo.ts'
import {
  nextRegionCreditsShown,
  nextRegionCreditPosition,
  nextRegionImageToolEnabled,
  nextRegionNewModelsShown,
  regionCreditsShownOf,
  regionCreditPositionOf,
  regionEnabledOf,
  regionImageToolEnabledOf,
  regionNewModelsShownOf,
} from '../status-paths.ts'
import type { WorkBuddyCreditPosition } from '../status-paths.ts'
import {
  REGIONS, regionCell, regionPoolPrefs, regionSlot, regionTag, regionToggle,
  settingsRow, switchControl,
} from './settings-ui.tsx'
import type { SettingsCatalogModel } from './settings-ui.tsx'

export interface RegionalSettingsProps {
  t: (key: string, params?: Record<string, unknown>) => string
  settingsScope?: WorkBuddyAccountScope
  /** Full per-region `models` (with creditMultiplier and promos), from both regions. */
  catalogByRegion: Partial<Record<'cn' | 'global', readonly SettingsCatalogModel[]>>
  onChanged: () => void
  onError: (message: string) => void
  busy: boolean
  loading: boolean
}

export function RegionalSettings(props: RegionalSettingsProps) {
  const { t, settingsScope, catalogByRegion, onChanged, onError, busy, loading } = props
  const config = settingsScope?.getSnapshot().value
  const disabled = busy || loading || settingsScope === undefined

  const commit = async (run: () => Promise<void>): Promise<void> => {
    if (settingsScope === undefined || disabled) return
    try {
      await run()
      onChanged()
    } catch (error: unknown) {
      onError(error instanceof Error ? error.message : String(error))
    }
  }

  const patchPool = (region: 'cn' | 'global', patch: Partial<ReturnType<typeof regionPoolPrefs>>) =>
    commit(async () => {
      if (settingsScope === undefined) return
      await writePoolPreferences(settingsScope, region, { ...regionPoolPrefs(settingsScope.getSnapshot().value, region), ...patch })
    })

  const rows: ReturnType<typeof h>[] = [
    regionToggle(t, t('row.poolEnabled'), r => regionPoolPrefs(config, r).enabled, (r, v) => void patchPool(r, { enabled: v }), 'poolEnabled', t('row.poolEnabledHint'), disabled),
    regionToggle(t, t('row.poolRefreshCredentials'), r => regionPoolPrefs(config, r).refreshCredentials, (r, v) => void patchPool(r, { refreshCredentials: v }), 'refreshCredentials', t('row.poolRefreshCredentialsHint'), disabled),
    regionToggle(t, t('row.poolGrowthRedeem'), r => regionPoolPrefs(config, r).growthRedeem, (r, v) => void patchPool(r, { growthRedeem: v }), 'growthRedeem', t('row.poolGrowthRedeemHint'), disabled),
    regionToggle(t, t('row.poolGrowthActivity'), r => regionPoolPrefs(config, r).growthActivity, (r, v) => void patchPool(r, { growthActivity: v }), 'growthActivity', t('row.poolGrowthActivityHint'), disabled),
    regionToggle(t, t('row.imageToolLabel'), r => regionImageToolEnabledOf(config, r), (r, v) => void commit(async () => {
      const regions = nextRegionImageToolEnabled(settingsScope!.getSnapshot().value, r, v)
      await writeRegionImageToolEnabled(settingsScope!, r, v, regionSlot(regions, r))
    }), 'imageTool', t('row.imageToolHint'), disabled),
    regionToggle(t, t('row.showNewModels'), r => regionNewModelsShownOf(config, r), (r, v) => void commit(async () => {
      const regions = nextRegionNewModelsShown(settingsScope!.getSnapshot().value, r, v)
      await writeRegionNewModelsShown(settingsScope!, r, v, regionSlot(regions, r))
    }), 'showNewModels', t('row.showNewModelsHint'), disabled),
    settingsRow('targetModel', t('row.poolTargetLabel'), '', REGIONS.map(region => {
      const current = regionPoolPrefs(config, region).targetModelId
      const catalog = catalogByRegion[region] ?? []
      const slot = regionSlot(config, region)
      const enabledRaw = slot['enabledModelIds']
      const enabledIds = Array.isArray(enabledRaw)
        ? enabledRaw.filter((id): id is string => typeof id === 'string' && id !== '')
        : []
      const byId = new Map(catalog.map(model => [model.id, model]))
      const base = enabledIds.length > 0
        ? enabledIds.map(id => byId.get(id) ?? { id, name: id })
        : catalog
      const options = base.some(model => model.id === current) || current === ''
        ? base : [...base, { id: current, name: current }]
      return regionCell(region, t, region, h('select', {
        disabled,
        'aria-label': `${region} ${t('row.poolTargetLabel')}`,
        value: current,
        onChange: (event: { currentTarget: { value: string } }) => void patchPool(region, { targetModelId: event.currentTarget.value }),
      },
        h('option', { value: '' }, t('row.poolTargetAutoOption')),
        ...options.map(model => {
          // Same full-catalog + promotion rule as the model list and the
          // picker label. Undefined means upstream published no rate at all.
          const rate = effectiveCreditMultiplier(model)
          return h('option', { key: model.id, value: model.id },
            rate === undefined ? model.name : `${model.name} (x${rate.toFixed(2)})`)
        }),
      ))
    }), t('row.poolTargetHint'), true),
    settingsRow('probeSize', t('row.poolProbeSizeLabel'), '', REGIONS.map(region =>
      regionCell(region, t, region, h('select', {
        disabled,
        'aria-label': `${region} ${t('row.poolProbeSizeLabel')}`,
        value: String(regionPoolPrefs(config, region).probeInputTokens),
        onChange: (event: { currentTarget: { value: string } }) => void patchPool(region, { probeInputTokens: Number.parseInt(event.currentTarget.value, 10) || 0 }),
      },
        h('option', { value: '0' }, t('row.poolProbeSizeDefault')),
        ...PROBE_INPUT_TOKEN_CHOICES.map(tokens => h('option', { key: tokens, value: String(tokens) },
          t('row.poolProbeSizeOption', { tokens: String(tokens / 1000) }))),
      )),
    ), t('row.poolProbeSizeHint'), true),
    settingsRow('creditFloor', t('row.poolCreditFloorLabel'), '', REGIONS.map(region =>
      regionCell(region, t, region, h('input', {
        className: 'dsm-workbuddy-pool-num',
        type: 'number',
        min: '0',
        step: '1',
        value: String(regionPoolPrefs(config, region).creditFloor),
        disabled,
        'aria-label': `${region} ${t('row.poolCreditFloorLabel')}`,
        onChange: (event: { currentTarget: { value: string } }) => {
          const n = Number.parseInt(event.currentTarget.value, 10)
          void patchPool(region, { creditFloor: Number.isFinite(n) && n > 0 ? n : 0 })
        },
      })),
    ), t('row.poolCreditFloorHint'), true),
    // Both regions support the composer credit readout and its position; each
    // toggle/picker reads and writes ONLY its own region slot, and a region
    // that is switched off disables its own controls alone.
    settingsRow('creditReadout', t('row.showCreditsLabel'), '', REGIONS.map(region => {
      const regionOn = regionEnabledOf(config, region)
      const regionName = region === 'cn' ? t('row.tabCn') : t('row.tabGlobal')
      // Two explicit lines per region: [tag + switch] on line 1, the position
      // select spanning full cell width on line 2. Use a bare switch (no hover
      // card) because the leading 「显示积分」 title owns hover and ⓘ.
      return h('div', {
        key: region,
        className: `dswba-unified-general-region dswba-unified-general-region-${region} dswba-credit-readout-cell`,
      }, [
        h('div', { key: 'creditToggleLine', className: 'dswba-credit-readout-line' },
          regionTag(region, t),
          switchControl(
          regionOn ? regionCreditsShownOf(config, region) : false,
          next => void commit(async () => {
            const regions = nextRegionCreditsShown(settingsScope!.getSnapshot().value, region, next)
            await writeRegionCreditsShown(settingsScope!, region, next, regionSlot(regions, region))
          }),
          `showCredits-${region}`,
          disabled || !regionOn,
          ),
        ),
        h('select', {
          key: 'creditPosition',
          className: 'dsm-workbuddy-credit-position',
          disabled: disabled || !regionOn,
          'aria-label': t('row.creditPositionAria', { region: regionName }),
          value: regionCreditPositionOf(config, region),
          onChange: (event: { currentTarget: { value: string } }) => void commit(async () => {
            const position: WorkBuddyCreditPosition = event.currentTarget.value === 'stats' ? 'stats' : 'composer'
            const regions = nextRegionCreditPosition(settingsScope!.getSnapshot().value, region, position)
            await writeRegionCreditPosition(settingsScope!, region, position, regionSlot(regions, region))
          }),
        },
          h('option', { value: 'composer' }, t('row.creditPositionComposer')),
          h('option', { value: 'stats' }, t('row.creditPositionStats')),
        ),
      ])
    }), t('row.showCreditsLabelHint'), true),
  ]

  return h(
    'div',
    { className: 'dswba-unified-regional dswba-unified-settings-card dswba-hover-bound' },
    h('div', { className: 'dswba-unified-settings-card-head' },
      h('span', { className: 'dswba-unified-settings-card-title-wrap' },
        h(HoverCard, { title: t('unified.regional.title'), body: t('unified.regional.subtitle') },
          h('div', { className: 'dswba-unified-settings-card-title' }, t('unified.regional.title'))),
        h(InfoButton, { title: t('unified.regional.title'), body: t('unified.regional.subtitle'), label: t('unified.regional.title') }),
      ),
    ),
    h('div', { className: 'dswba-unified-general-regions' }, ...rows),
  )
}
