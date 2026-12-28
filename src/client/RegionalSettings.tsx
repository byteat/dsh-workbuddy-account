/**
 * The single "分区设置" card: every region-scoped key (`regions.cn.*` /
 * `regions.global.*`) in one place, with 国内版 / 国际版 tags on each row.
 *
 * Shared keys live in {@link GeneralSettings}. The composer credit readout and
 * its position apply to both regions; CN-only features (CN gateway, video
 * tools, image watermark-free choice, media roster) carry a 国内版 tag and
 * render no placeholder for the international region — an absent control is
 * honest, a disabled fake switch is not. Every toggle commits on the click
 * through the verified landed-write helpers; the CN gateway is the one draft
 * field with its own Save/Discard because a half-typed host must never become
 * the live one.
 *
 * Target-model option rates use the SAME full `models` + promotion rule as the
 * model list and the picker label (`effectiveCreditMultiplier`), NOT the
 * trimmed `pool.catalog` that drops `promos`.
 *
 * @module dsh-workbuddy-account/client/RegionalSettings
 */
import { createElement as h } from 'react'
import { useEffect, useRef, useState } from 'react'
import { HoverCard, InfoButton } from './HoverCard.tsx'
import {
  writePoolPreferences,
  writeRegionCnBase,
  writeRegionCreditPosition,
  writeRegionCreditsShown,
  writeRegionImageToolEnabled,
  writeRegionNewModelsShown,
  writeRegionPreferredImageModel,
  writeRegionPreferredVideoModels,
  writeRegionVideoToolEnabled,
} from './account-selection.ts'
import type { WorkBuddyAccountScope } from './account-selection.ts'
import { C, subStyle } from './GlobalCheckinPanel.tsx'
import { PROBE_INPUT_TOKEN_CHOICES } from '../probe.ts'
import { effectiveCreditMultiplier } from '../promo.ts'
import { resolveCnGateway } from '../cn-gateway.ts'
import {
  WORKBUDDY_MEDIA_MODELS_PATH,
  nextRegionCnBase,
  nextRegionCreditsShown,
  nextRegionCreditPosition,
  nextRegionImageToolEnabled,
  nextRegionNewModelsShown,
  nextRegionPreferredImageModel,
  nextRegionPreferredVideoModels,
  nextRegionVideoToolEnabled,
  regionCreditsShownOf,
  regionCreditPositionOf,
  regionEnabledOf,
  regionImageToolEnabledOf,
  regionNewModelsShownOf,
  regionPreferredImageModelOf,
  regionPreferredVideoModelsOf,
  regionVideoToolEnabledOf,
  regionCnBaseOf,
  withWorkBuddyRegion,
} from '../status-paths.ts'
import type { WorkBuddyCreditPosition, WorkBuddyWebMediaModel } from '../status-paths.ts'
import { resolveRequestUrl } from './request-url.ts'
import { IMAGE_MODEL_NO_WATERMARK } from '../image-gen.ts'
import {
  REGIONS, regionCell, regionPoolPrefs, regionSlot, regionToggle,
  settingsRow, settingsToggle,
} from './settings-ui.tsx'
import type { SettingsCatalogModel } from './settings-ui.tsx'

const VIDEO_MODEL_TAGS = ['text-to-video', 'image-to-video'] as const
const MEDIA_TAG_LABELS: Record<string, string> = {
  'text-to-image': 'row.mediaTagTextToImage',
  'image-to-image': 'row.mediaTagImageToImage',
  'text-to-video': 'row.mediaTagTextToVideo',
  'image-to-video': 'row.mediaTagImageToVideo',
}

function readMediaRoster(value: unknown): readonly WorkBuddyWebMediaModel[] | undefined {
  const models = (value as { models?: unknown } | null | undefined)?.models
  if (!Array.isArray(models)) return undefined
  const rows: WorkBuddyWebMediaModel[] = []
  for (const entry of models as readonly unknown[]) {
    const record = entry as { id?: unknown, name?: unknown, tags?: unknown } | null
    if (record === null || typeof record !== 'object') continue
    if (typeof record.id !== 'string' || record.id === '') continue
    const tags = Array.isArray(record.tags)
      ? (record.tags as readonly unknown[]).filter((tag): tag is string => typeof tag === 'string')
      : []
    rows.push({ id: record.id, name: typeof record.name === 'string' ? record.name : record.id, tags })
  }
  return rows
}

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
  const cnOn = regionEnabledOf(config, 'cn')
  const imageToolOn = regionImageToolEnabledOf(config, 'cn')
  const videoToolOn = regionVideoToolEnabledOf(config, 'cn')

  // CN gateway host is a draft, not a per-keystroke write.
  const [cnBaseDraft, setCnBaseDraft] = useState<string | undefined>(undefined)
  const [cnBaseSaving, setCnBaseSaving] = useState(false)
  const [cnBaseError, setCnBaseError] = useState<string | undefined>(undefined)
  const [cnBaseNotice, setCnBaseNotice] = useState<string | undefined>(undefined)
  const cnBaseSaved = regionCnBaseOf(config, 'cn')
  const cnBaseDraftValue = cnBaseDraft ?? cnBaseSaved
  const cnBaseDirty = cnBaseDraft !== undefined && cnBaseDraft.trim() !== cnBaseSaved.trim()
  const saveCnBase = async (): Promise<void> => {
    if (settingsScope === undefined || cnBaseSaving) return
    const resolved = resolveCnGateway(cnBaseDraftValue)
    if (!resolved.ok) {
      setCnBaseError(
        resolved.reason === 'malformed'
          ? t('row.cnBaseInvalidMalformed')
          : resolved.reason === 'insecure' ? t('row.cnBaseInvalidInsecure') : t('row.cnBaseInvalidHost'),
      )
      return
    }
    setCnBaseSaving(true)
    setCnBaseError(undefined)
    try {
      const next = resolved.overridden ? resolved.base : ''
      await writeRegionCnBase(settingsScope, 'cn', next, nextRegionCnBase(settingsScope.getSnapshot().value, 'cn', next))
      setCnBaseDraft(undefined)
      setCnBaseNotice(t(next === '' ? 'row.cnBaseCleared' : 'row.cnBaseSaved'))
      onChanged()
    } catch (error: unknown) {
      setCnBaseError(error instanceof Error ? error.message : t('row.requestFailed'))
    } finally {
      setCnBaseSaving(false)
    }
  }

  const [mediaByCn, setMediaByCn] = useState<readonly WorkBuddyWebMediaModel[] | undefined>(undefined)
  const [mediaBusy, setMediaBusy] = useState(false)
  const [mediaError, setMediaError] = useState<string | undefined>(undefined)
  const mediaRequested = useRef(false)
  const loadMediaModels = async (refresh: boolean): Promise<void> => {
    if (settingsScope === undefined || mediaBusy) return
    setMediaBusy(true)
    try {
      const base = withWorkBuddyRegion(WORKBUDDY_MEDIA_MODELS_PATH, 'cn')
      const url = resolveRequestUrl(refresh ? `${base}&refresh=1` : base)
      const response = await fetch(url, { method: 'POST', headers: { accept: 'application/json' }, credentials: 'same-origin' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const models = readMediaRoster(await response.json().catch(() => undefined))
      if (models === undefined) throw new Error(`HTTP ${response.status}`)
      setMediaByCn(models)
      setMediaError(undefined)
    } catch (error: unknown) {
      setMediaError(error instanceof Error ? error.message : t('row.requestFailed'))
    } finally {
      setMediaBusy(false)
    }
  }
  // Only load the CN media roster when a CN media tool actually needs it.
  useEffect(() => {
    if (!cnOn || !(imageToolOn || videoToolOn) || mediaRequested.current) return
    mediaRequested.current = true
    void loadMediaModels(false)
  }, [cnOn, imageToolOn, videoToolOn])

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
      const regionTip = region === 'cn' ? t('row.showCreditsCnHint') : t('row.showCreditsGlobalHint')
      // Two compact lines per region: tag + switch on line 1, position picker
      // on line 2 aligned to the switch's left edge (CSS grid in styles.ts).
      return regionCell(region, t, region, [
        settingsToggle(
          t('row.showCreditsLabel'),
          // key is supplied by HoverCard's parent wrapper; React needs a key on
          // each element of this two-line array.
          regionOn ? regionCreditsShownOf(config, region) : false,
          next => void commit(async () => {
            const regions = nextRegionCreditsShown(settingsScope!.getSnapshot().value, region, next)
            await writeRegionCreditsShown(settingsScope!, region, next, regionSlot(regions, region))
          }),
          `showCredits-${region}`,
          regionTip,
          disabled || !regionOn,
          false,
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
    // ---- CN-only rows: tagged 国内版, no fake global placeholder ----
    settingsRow('videoTool', t('row.videoToolLabel'), '', [
      regionCell('cn', t, 'videoTool', settingsToggle(
        t('row.videoToolLabel'), cnOn ? videoToolOn : false, next => void commit(async () => {
          const regions = nextRegionVideoToolEnabled(settingsScope!.getSnapshot().value, 'cn', next)
          await writeRegionVideoToolEnabled(settingsScope!, 'cn', next, regionSlot(regions, 'cn'))
        }), 'videoToolCn', t('row.videoToolHint'), disabled || !cnOn, false,
      )),
    ], t('row.videoToolHint'), true),
  ]

  if (cnOn && imageToolOn && mediaByCn !== undefined) {
    const picked = regionPreferredImageModelOf(config, 'cn')
    const fromCatalog = mediaByCn.filter(model => model.tags.includes('text-to-image')).map(model => ({ id: model.id, name: model.name }))
    const options = fromCatalog.some(option => option.id === IMAGE_MODEL_NO_WATERMARK)
      ? fromCatalog
      : [...fromCatalog, { id: IMAGE_MODEL_NO_WATERMARK, name: t('row.imageModelWatermarkFree') }]
    if (options.length >= 2) {
      rows.push(settingsRow('imageModel', t('row.imageModelLabel'), '', [
        regionCell('cn', t, 'imageModel', h('select', {
          className: 'dsm-workbuddy-image-model-select',
          disabled,
          value: options.some(option => option.id === picked) ? picked : '',
          onChange: (event: { currentTarget: { value: string } }) => void commit(async () => {
            const next = event.currentTarget.value === '' ? undefined : event.currentTarget.value
            const regions = nextRegionPreferredImageModel(settingsScope!.getSnapshot().value, 'cn', next)
            await writeRegionPreferredImageModel(settingsScope!, 'cn', next, regionSlot(regions, 'cn'))
          }),
        },
          h('option', { value: '' }, t('row.imageModelDefault')),
          ...options.map(option => h('option', { key: option.id, value: option.id }, option.name)),
        )),
      ], t('row.imageModelHint'), true))
    }
  }

  if (cnOn && videoToolOn && mediaByCn !== undefined) {
    const pins = regionPreferredVideoModelsOf(config, 'cn')
    const cells = VIDEO_MODEL_TAGS.map(tag => {
      const group = mediaByCn.filter(model => model.tags.includes(tag))
      if (group.length === 0) return null
      return h('label', { key: tag, className: 'dsm-workbuddy-media-row', style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
        h('span', { className: 'dsm-workbuddy-media-tag' }, t(MEDIA_TAG_LABELS[tag] ?? tag)),
        h('select', {
          className: 'dsm-workbuddy-video-model-select',
          disabled,
          value: group.some(model => model.id === pins[tag]) ? pins[tag] : '',
          onChange: (event: { currentTarget: { value: string } }) => void commit(async () => {
            const next = event.currentTarget.value === '' ? undefined : event.currentTarget.value
            const regions = nextRegionPreferredVideoModels(settingsScope!.getSnapshot().value, 'cn', tag, next)
            await writeRegionPreferredVideoModels(settingsScope!, 'cn', tag, next, regionSlot(regions, 'cn'))
          }),
        },
          h('option', { value: '' }, t('row.videoModelDefault')),
          ...group.map(model => h('option', { key: model.id, value: model.id }, model.name)),
        ),
      )
    }).filter(cell => cell !== null)
    if (cells.length > 0) {
      rows.push(settingsRow('videoModel', t('row.videoModelLabel'), '', [
        regionCell('cn', t, 'videoModel', h('span', { style: { display: 'inline-flex', gap: 8, flexWrap: 'wrap' } }, ...cells)),
      ], t('row.videoModelHint'), true))
    }
  }

  rows.push(
    settingsRow('cnBase', t('row.cnBaseLabel'), '', [
      regionCell('cn', t, 'cnBase', h('div', { className: 'dsm-workbuddy-cnbase' },
        h('input', {
          type: 'url',
          className: 'dsm-workbuddy-cnbase-input',
          value: cnBaseDraftValue,
          placeholder: t('row.cnBasePlaceholder'),
          disabled: disabled || cnBaseSaving,
          spellCheck: false,
          autoComplete: 'off',
          'aria-label': t('row.cnBaseLabel'),
          onChange: (event: { currentTarget: { value: string } }) => {
            setCnBaseDraft(event.currentTarget.value)
            setCnBaseError(undefined)
            setCnBaseNotice(undefined)
          },
        }),
        cnBaseError === undefined && cnBaseNotice !== undefined
          ? h('span', { className: 'dsm-workbuddy-cnbase-notice', role: 'status' }, cnBaseNotice)
          : null,
        cnBaseDirty
          ? h('span', { className: 'dsm-workbuddy-cnbase-actions' },
              h('button', {
                type: 'button',
                className: 'dsm-btn dsm-btn-outline dsm-workbuddy-pool-small-btn',
                disabled: cnBaseSaving,
                onClick: () => { setCnBaseDraft(undefined); setCnBaseError(undefined); setCnBaseNotice(undefined) },
              }, t('row.poolDiscard')),
              h('button', {
                type: 'button',
                className: 'dsm-btn dsm-btn-primary dsm-workbuddy-pool-small-btn',
                disabled: cnBaseSaving,
                onClick: () => { void saveCnBase() },
              }, cnBaseSaving ? t('row.poolSaving') : t('row.poolSaved')),
            )
          : null,
        cnBaseError === undefined ? null : h('span', { className: 'dsm-workbuddy-cnbase-error', role: 'alert' }, cnBaseError),
      )),
    ], t('row.cnBaseHint'), true),
    h('details', { key: 'mediaModels', className: 'dswba-unified-media-details', 'data-setting': 'mediaModels' },
      h('summary', null,
        h(HoverCard, { title: t('row.mediaModelsLabel'), body: t('row.mediaModelsHint') },
          h('span', { style: { cursor: 'help' } }, t('row.mediaModelsLabel')))),
      h('div', { className: 'dswba-unified-media-body' },
        h('button', {
          type: 'button',
          className: 'dsm-btn dsm-btn-outline dsm-workbuddy-pool-small-btn',
          disabled: mediaBusy || !cnOn,
          onClick: () => { void loadMediaModels(true) },
        }, mediaBusy ? t('row.mediaModelsRefreshing') : t('row.mediaModelsRefresh')),
        mediaError === undefined ? null : h('span', { className: 'dsm-workbuddy-media-error', role: 'alert' }, t('row.mediaModelsError', { message: mediaError })),
        mediaByCn === undefined ? null : mediaByCn.length === 0
          ? h('span', { className: 'dsm-workbuddy-media-empty' }, t('row.mediaModelsEmpty'))
          : h('ul', { className: 'dsm-workbuddy-media-list' }, ...mediaByCn.map(model =>
              h('li', { key: model.id, className: 'dsm-workbuddy-media-row' },
                h('span', { className: 'dsm-workbuddy-media-name' }, model.name),
                h('span', { className: 'dsm-workbuddy-media-id' }, model.id),
                h('span', { className: 'dsm-workbuddy-media-tags' }, ...model.tags.map(tag =>
                  h('span', { key: tag, className: 'dsm-workbuddy-media-tag' }, t(MEDIA_TAG_LABELS[tag] ?? tag)),
                )),
              ),
            )),
      ),
    ),
  )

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
