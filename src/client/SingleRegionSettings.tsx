/**
 * The single-region settings card: options that exist for ONE region only
 * (currently 国内版 / cn). Rendered directly below the two-region
 * 「分区设置」 card in the unified settings panel.
 *
 * Every item carries its 国内版 tag, a title HoverCard + ⓘ click popup for the
 * description (never a body paragraph), and its control. Two items sit in each
 * row on wide viewports, collapsing to one on narrow ones. Options shared by
 * both regions stay in {@link RegionalSettings}.
 *
 * @module dsh-workbuddy-account/client/SingleRegionSettings
 */
import { createElement as h } from 'react'
import { useEffect, useRef, useState } from 'react'
import { HoverCard, InfoButton } from './HoverCard.tsx'
import {
  writePoolPreferences,
  writeRegionCnBase,
  writeRegionImageToolEnabled,
  writeRegionPreferredImageModel,
  writeRegionPreferredVideoModels,
  writeRegionVideoToolEnabled,
} from './account-selection.ts'
import type { WorkBuddyAccountScope } from './account-selection.ts'
import {
  WORKBUDDY_MEDIA_MODELS_PATH,
  nextRegionCnBase,
  nextRegionImageToolEnabled,
  nextRegionPreferredImageModel,
  nextRegionPreferredVideoModels,
  nextRegionVideoToolEnabled,
  regionCnBaseOf,
  regionEnabledOf,
  regionImageToolEnabledOf,
  regionPreferredImageModelOf,
  regionPreferredVideoModelsOf,
  regionVideoToolEnabledOf,
  withWorkBuddyRegion,
} from '../status-paths.ts'
import type { WorkBuddyWebMediaModel, WorkBuddyWebPool } from '../status-paths.ts'
import { resolveCnGateway } from '../cn-gateway.ts'
import { resolveRequestUrl } from './request-url.ts'
import { IMAGE_MODEL_NO_WATERMARK } from '../image-gen.ts'
import { regionPoolPrefs, regionSlot, regionTag, switchControl } from './settings-ui.tsx'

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
    rows.push({ id: record.id, name: typeof record.name === 'string' && record.name !== '' ? record.name : record.id, tags })
  }
  return rows
}

export interface SingleRegionSettingsProps {
  t: (key: string, params?: Record<string, unknown>) => string
  settingsScope?: WorkBuddyAccountScope
  /** CN usage pool snapshot: tells which CN-only features the Host supports. */
  pool?: WorkBuddyWebPool
  onChanged: () => void
  onError: (message: string) => void
  busy: boolean
  loading: boolean
}

export function SingleRegionSettings(props: SingleRegionSettingsProps) {
  const { t, settingsScope, pool, onChanged, onError, busy, loading } = props
  const config = settingsScope?.getSnapshot().value
  const disabled = busy || loading || settingsScope === undefined
  const cnOn = regionEnabledOf(config, 'cn')
  const imageToolOn = regionImageToolEnabledOf(config, 'cn')
  const videoToolOn = regionVideoToolEnabledOf(config, 'cn')
  const travelSupported = pool?.travelSupported === true

  // CN gateway host is a draft with its own Save/Discard.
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

  const cnPoolPrefs = regionPoolPrefs(config, 'cn')
  // Optimistic selection pins: keep the user's choice visible immediately and
  // do NOT bounce back to the default option while the host mirror lags (or an
  // older host answers `{ok:true}` without refreshing its mirror). Released
  // once the mirror catches up; rolled back if the write fails.
  const [localVideoPins, setLocalVideoPins] = useState<Record<string, string>>({})
  const [localImagePin, setLocalImagePin] = useState<string | undefined>(undefined)
  const savedImagePins = regionPreferredImageModelOf(config, 'cn')
  const savedVideoPins = regionPreferredVideoModelsOf(config, 'cn')

  // While a local pin is awaiting the settings mirror to catch up (or on an
  // older Host whose mirror does not refresh after `{ok:true}`), poll the
  // mirror briefly. The pin stays visible until the mirror matches it, so the
  // select never bounces back to the default option.
  const hasLocalPins = localImagePin !== undefined || Object.keys(localVideoPins).length > 0
  useEffect(() => {
    if (!hasLocalPins) return
    const timer = setInterval(() => setMirrorTick(n => n + 1), 600)
    return () => clearInterval(timer)
  }, [hasLocalPins])
  const [, setMirrorTick] = useState(0)

  useEffect(() => {
    setLocalVideoPins(current => {
      const keys = Object.keys(current)
      if (keys.length === 0) return current
      let changed = false
      const next = { ...current }
      for (const tag of keys) {
        if (savedVideoPins[tag] === current[tag]) { delete next[tag]; changed = true }
      }
      return changed ? next : current
    })
  }, [savedVideoPins, JSON.stringify(localVideoPins)])

  useEffect(() => {
    if (localImagePin !== undefined && savedImagePins === localImagePin) setLocalImagePin(undefined)
  }, [localImagePin, savedImagePins])
  const cnPoolRaw = (() => {
    const pool = regionSlot(config, 'cn')['pool']
    return pool !== null && typeof pool === 'object' && !Array.isArray(pool)
      ? pool as Record<string, unknown> : {}
  })()
  const patchCnPool = (patch: {
    growthTravel?: boolean
    cascadeGuard?: boolean
    autoWaitForReset?: boolean
  }) => void commit(async () => {
    if (settingsScope === undefined) return
    await writePoolPreferences(settingsScope, 'cn', { ...cnPoolPrefs, ...patch })
  })

  /** One cell: label + ⓘ, 国内版 tag, and its control. */
  const cell = (
    key: string,
    label: string,
    tip: string,
    control: ReturnType<typeof h>,
    fullWidth = false,
  ) => {
    return h('div', {
      key,
      className: `dswba-unified-single-item${fullWidth ? ' dswba-unified-single-item-full' : ''}`,
      'data-setting': key,
    },
      h('span', { className: 'dswba-unified-single-item-copy' },
        h(HoverCard, { title: label, body: tip },
          h('span', { className: 'dswba-unified-card-row-title dswba-unified-card-row-title-hint' }, label)),
        h(InfoButton, { title: label, body: tip, label }),
      ),
      h('span', { className: 'dswba-unified-single-item-tag' }, regionTag('cn', t)),
      h('span', { className: 'dswba-unified-single-item-control' }, control),
    )
  }

  const toggle = (
    key: string,
    label: string,
    tip: string,
    checked: boolean,
    onChange: (next: boolean) => void,
    itemDisabled = false,
  ) => cell(key, label, tip, switchControl(checked, onChange, `${key}-cn`, disabled || itemDisabled))

  const items: ReturnType<typeof h>[] = [
    toggle('videoTool', t('row.videoToolLabel'), t('row.videoToolHint'), cnOn ? videoToolOn : false, next => void commit(async () => {
      const regions = nextRegionVideoToolEnabled(settingsScope!.getSnapshot().value, 'cn', next)
      await writeRegionVideoToolEnabled(settingsScope!, 'cn', next, regionSlot(regions, 'cn'))
    }), !cnOn),
    ...travelSupported ? [
      toggle('growthTravel', t('row.poolGrowthTravel'), t('row.poolGrowthTravelHint'),
        cnPoolRaw['growthTravel'] === true, next => patchCnPool({ growthTravel: next })),
    ] : [],
    toggle('cascadeGuard', t('row.poolCascadeGuard'), t('row.poolCascadeGuardHint'),
      cnPoolRaw['cascadeGuard'] !== false, next => patchCnPool({ cascadeGuard: next })),
    toggle('autoWaitForReset', t('row.poolAutoWaitForReset'), t('row.poolAutoWaitForResetHint'),
      cnPoolRaw['autoWaitForReset'] === true, next => patchCnPool({ autoWaitForReset: next })),
  ]

  if (cnOn && imageToolOn && mediaByCn !== undefined) {
    const picked = localImagePin ?? savedImagePins
    const fromCatalog = mediaByCn.filter(model => model.tags.includes('text-to-image')).map(model => ({ id: model.id, name: model.name }))
    const options = fromCatalog.some(option => option.id === IMAGE_MODEL_NO_WATERMARK)
      ? fromCatalog
      : [...fromCatalog, { id: IMAGE_MODEL_NO_WATERMARK, name: t('row.imageModelWatermarkFree') }]
    if (options.length >= 2) {
      items.push(cell('imageModel', t('row.imageModelLabel'), t('row.imageModelHint'), h('select', {
        className: 'dsm-workbuddy-image-model-select',
        disabled,
        'aria-label': t('row.imageModelLabel'),
        value: options.some(option => option.id === picked) ? picked : '',
        onChange: (event: { currentTarget: { value: string } }) => void commit(async () => {
          const raw = event.currentTarget.value
          const next = raw === '' ? undefined : raw
          setLocalImagePin(raw)
          try {
          const regions = nextRegionPreferredImageModel(settingsScope!.getSnapshot().value, 'cn', next)
          await writeRegionPreferredImageModel(settingsScope!, 'cn', next, regionSlot(regions, 'cn'))
          } catch (error) { setLocalImagePin(undefined); throw error }
        }),
      },
        h('option', { value: '' }, t('row.imageModelDefault')),
        ...options.map(option => h('option', { key: option.id, value: option.id }, option.name)),
      ), true))
    }
  }

  if (cnOn && videoToolOn && mediaByCn !== undefined) {
    const pins: Record<string, string> = { ...savedVideoPins, ...localVideoPins }
    const cells = VIDEO_MODEL_TAGS.map(tag => {
      const group = mediaByCn.filter(model => model.tags.includes(tag))
      if (group.length === 0) return null
      return h('label', { key: tag, className: 'dsm-workbuddy-media-row', style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
        h('span', { className: 'dsm-workbuddy-media-tag' }, t(MEDIA_TAG_LABELS[tag] ?? tag)),
        h('select', {
          className: 'dsm-workbuddy-video-model-select',
          disabled,
          'aria-label': t(MEDIA_TAG_LABELS[tag] ?? tag),
          value: group.some(model => model.id === pins[tag]) ? pins[tag] : '',
          onChange: (event: { currentTarget: { value: string } }) => void commit(async () => {
            const next = event.currentTarget.value === '' ? undefined : event.currentTarget.value
            const chosen = event.currentTarget.value
            setLocalVideoPins(prev => ({ ...prev, [tag]: chosen }))
            try {
              const regions = nextRegionPreferredVideoModels(settingsScope!.getSnapshot().value, 'cn', tag, next)
              await writeRegionPreferredVideoModels(settingsScope!, 'cn', tag, next, regionSlot(regions, 'cn'))
            } catch (error) {
              setLocalVideoPins(prev => { const n = { ...prev }; delete n[tag]; return n })
              throw error
            }
          }),
        },
          h('option', { value: '' }, t('row.videoModelDefault')),
          ...group.map(model => h('option', { key: model.id, value: model.id }, model.name)),
        ),
      )
    }).filter(entry => entry !== null)
    if (cells.length > 0) {
      items.push(cell('videoModel', t('row.videoModelLabel'), t('row.videoModelHint'),
          h('span', { className: 'dswba-single-video-picks', style: { display: 'flex', gap: 12, flexWrap: 'wrap', width: '100%' } }, ...cells), true))
    }
  }

  items.push(cell('cnBase', t('row.cnBaseLabel'), t('row.cnBaseHint'),
    h('div', { className: 'dsm-workbuddy-cnbase' },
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
    ), true))

  // Full-width media roster: one heading row (no duplicate <summary> title)
  // and a tidy two-column list below it, so nothing squeezes into a side track.
  items.push(h('div', {
    key: 'mediaModels',
    className: 'dswba-unified-single-item dswba-unified-single-item-full dswba-single-media-panel',
    'data-setting': 'mediaModels',
  },
    h('div', { className: 'dswba-single-media-head' },
      h('span', { className: 'dswba-unified-single-item-copy' },
        h(HoverCard, { title: t('row.mediaModelsLabel'), body: t('row.mediaModelsHint') },
          h('span', { className: 'dswba-unified-card-row-title dswba-unified-card-row-title-hint' }, t('row.mediaModelsLabel'))),
        h(InfoButton, { title: t('row.mediaModelsLabel'), body: t('row.mediaModelsHint'), label: t('row.mediaModelsLabel') }),
      ),
      h('span', { className: 'dswba-unified-single-item-tag' },
        regionTag('cn', t),
      ),
      h('div', { className: 'dswba-unified-single-item-control' },
        h('button', {
          type: 'button',
          className: 'dsm-btn dsm-btn-outline dsm-workbuddy-pool-small-btn',
          disabled: mediaBusy || !cnOn,
          onClick: () => { void loadMediaModels(true) },
        }, mediaBusy ? t('row.mediaModelsRefreshing') : t('row.mediaModelsRefresh')),
      ),
    ),
    h('div', { className: 'dswba-single-media-body' },
      mediaError === undefined ? null : h('span', { className: 'dsm-workbuddy-media-error', role: 'alert' }, t('row.mediaModelsError', { message: mediaError })),
      mediaByCn === undefined
        ? h('span', { className: 'dsm-workbuddy-media-empty' }, mediaBusy ? t('row.mediaModelsRefreshing') : '')
        : mediaByCn.length === 0
          ? h('span', { className: 'dsm-workbuddy-media-empty' }, t('row.mediaModelsEmpty'))
          : h('ul', { className: 'dswba-single-media-list' }, ...mediaByCn.map(model =>
              h('li', { key: model.id, className: 'dswba-single-media-row' },
                h('span', { className: 'dsm-workbuddy-media-name' }, model.name),
                h('span', { className: 'dsm-workbuddy-media-id' }, model.id),
                h('span', { className: 'dswba-single-media-tags' }, ...model.tags.map(tag =>
                  h('span', { key: tag, className: 'dsm-workbuddy-media-tag' }, t(MEDIA_TAG_LABELS[tag] ?? tag)),
                )),
              ),
            )),
    ),
  ))

  return h(
    'div',
    { className: 'dswba-unified-single-region dswba-unified-settings-card dswba-hover-bound' },
    h('div', { className: 'dswba-unified-settings-card-head' },
      h('span', { className: 'dswba-unified-settings-card-title-wrap' },
        h(HoverCard, { title: t('unified.singleRegion.title'), body: t('unified.singleRegion.subtitle') },
          h('div', { className: 'dswba-unified-settings-card-title' }, t('unified.singleRegion.title'))),
        h(InfoButton, { title: t('unified.singleRegion.title'), body: t('unified.singleRegion.subtitle'), label: t('unified.singleRegion.title') }),
      ),
    ),
    h('div', { className: 'dswba-unified-single-grid' }, ...items),
  )
}
