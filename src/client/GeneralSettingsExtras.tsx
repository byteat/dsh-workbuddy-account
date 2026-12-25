/**
 * The CN-side controls that used to live on the removed 「能力」 tab.
 *
 * General Settings owns all of them now so the unified settings page keeps every
 * domestic feature without a separate tab; the optional standalone page surface
 * renders the original preference block instead. Only CN controls appear here:
 * the international gateway has no settings surface, and an empty global row
 * would be a control that can never do anything.
 *
 * All writes go through the same landed-checked helpers as the card, so a silent
 * mirror write or a half-merged region slot cannot leave a picker claiming a
 * choice the Host never stored.
 *
 * @module dsh-workbuddy-account/client/GeneralSettingsExtras
 */
import { createElement as h } from 'react'
import { useEffect, useRef, useState } from 'react'
import { HoverCard } from './HoverCard.tsx'
import {
  cliBridgeEffortOf,
  cliBridgeEnabledOf,
  cliBridgeModelOf,
  cliBridgeRegionOrderOf,
  writeCliBridgeEffort,
  writeCliBridgeModel,
  writeCliBridgeRegionOrder,
  writeRegionCreditPosition,
  writeRegionCreditsShown,
  writeRegionPreferredImageModel,
  writeRegionPreferredVideoModels,
  writeRegionVideoToolEnabled,
} from './account-selection.ts'
import type { WorkBuddyAccountScope } from './account-selection.ts'
import { C } from './GlobalCheckinPanel.tsx'
import { IMAGE_MODEL_NO_WATERMARK } from '../image-gen.ts'
import {
  WORKBUDDY_MEDIA_MODELS_PATH,
  nextRegionCreditsShown,
  nextRegionCreditPosition,
  nextRegionImageToolEnabled,
  nextRegionPreferredImageModel,
  nextRegionPreferredVideoModels,
  nextRegionVideoToolEnabled,
  regionCreditsShownOf,
  regionCreditPositionOf,
  regionEnabledOf,
  regionImageToolEnabledOf,
  regionPreferredImageModelOf,
  regionPreferredVideoModelsOf,
  regionVideoToolEnabledOf,
  regionsMapOf,
  withWorkBuddyRegion,
} from '../status-paths.ts'
import type { WorkBuddyCreditPosition, WorkBuddyWebMediaModel, WorkBuddyWebRegion } from '../status-paths.ts'
import { resolveRequestUrl } from './request-url.ts'

const CLI_BRIDGE_EFFORT_LEVELS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
const CLI_BRIDGE_REGION_ORDERS = ['cn,global', 'global,cn', 'cn', 'global'] as const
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

function regionSlotOf(value: unknown, region: WorkBuddyWebRegion): Record<string, unknown> {
  const slot = regionsMapOf(value)[region]
  return slot !== null && typeof slot === 'object' && !Array.isArray(slot)
    ? slot as Record<string, unknown> : {}
}

/** One compact General Settings row, matching `GeneralSettings.tsx`'s rhythm. */
function row(key: string, label: string, hint: string, controls: ReturnType<typeof h>[], tip?: string, inline = false) {
  return h('div', {
    key,
    className: 'dswba-unified-general-row',
    'data-setting': key,
    style: inline
      ? { display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '4px 0', borderTop: `1px solid ${C.borderSoft}` }
      : { display: 'flex', flexDirection: 'column', gap: 4, padding: '5px 0', borderTop: `1px solid ${C.borderSoft}` },
  },
    label === '' && hint === '' ? null : h('div', { style: inline ? { flex: '1 1 170px', minWidth: 0 } : undefined },
      tip === undefined
        ? h('div', { style: { fontSize: 13, fontWeight: 550 } }, label)
        : h(HoverCard, { title: label, body: tip }, h('div', { style: { fontSize: 13, fontWeight: 550, cursor: 'help' } }, label)),
      hint ? h('div', { style: { fontSize: 12, color: C.sub, marginTop: 2 } }, hint) : null,
    ),
    h('div', { className: 'dswba-unified-general-controls', style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } }, controls),
  )
}

export interface GeneralSettingsExtrasProps {
  t: (key: string, params?: Record<string, unknown>) => string
  settingsScope?: WorkBuddyAccountScope
  catalogByRegion: Partial<Record<WorkBuddyWebRegion, readonly { id: string, name: string, creditMultiplier?: number }[]>>
  disabled: boolean
  onChanged: () => void
  onError: (message: string) => void
}

export function GeneralSettingsExtras(props: GeneralSettingsExtrasProps) {
  const { t, settingsScope, catalogByRegion, disabled, onChanged, onError } = props
  const config = settingsScope?.getSnapshot().value
  const cnOn = regionEnabledOf(config, 'cn')
  const cliBridgeOn = cliBridgeEnabledOf(config)
  const imageToolOn = regionImageToolEnabledOf(config, 'cn')
  const videoToolOn = regionVideoToolEnabledOf(config, 'cn')

  const [mediaByRegion, setMediaByRegion] = useState<Partial<Record<WorkBuddyWebRegion, readonly WorkBuddyWebMediaModel[]>>>({})
  const [mediaBusy, setMediaBusy] = useState(false)
  const [mediaError, setMediaError] = useState<string | undefined>(undefined)
  const mediaRequested = useRef(new Set<WorkBuddyWebRegion>())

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
      setMediaByRegion(prev => ({ ...prev, cn: models }))
      setMediaError(undefined)
    } catch (error: unknown) {
      setMediaError(error instanceof Error ? error.message : t('row.requestFailed'))
    } finally {
      setMediaBusy(false)
    }
  }

  // Only request the media roster when a CN media tool actually needs it — an
  // accounts page with both tools off must not spend a request on a catalog
  // nobody can see.
  useEffect(() => {
    if (!cnOn || !(imageToolOn || videoToolOn) || mediaRequested.current.has('cn')) return
    mediaRequested.current.add('cn')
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

  const activeMedia = mediaByRegion['cn']
  const mediaTagLabel = (tag: string) => t(MEDIA_TAG_LABELS[tag] ?? tag)

  // ---- CN-only credit readout, position, media tools and media roster ----
  const cnRows = [
    row('creditReadout', t('row.showCreditsCn'), '', [
      h(HoverCard, { key: 'showCredits', title: t('row.showCreditsCn'), body: t('row.showCreditsCnHint') },
      h('label', { className: 'dswba-unified-general-toggle', style: { display: 'inline-flex', alignItems: 'center', gap: 6, cursor: disabled ? 'default' : 'pointer' } },
        h('input', {
          type: 'checkbox',
          className: 'dsm-workbuddy-pref-check',
          checked: cnOn ? regionCreditsShownOf(config, 'cn') : false,
          disabled: disabled || !cnOn,
          onChange: (event: { currentTarget: { checked: boolean } }) => void commit(async () => {
            const shown = event.currentTarget.checked
            await writeRegionCreditsShown(settingsScope!, 'cn', shown, nextRegionCreditsShown(settingsScope!.getSnapshot().value, 'cn', shown)['cn'] as Record<string, unknown>)
          }),
        }),
        h('span', { style: { fontSize: 12.5, fontWeight: 550 } }, t('row.showCreditsCn')),
      ),
      ),
      h('span', { key: 'creditPosition', className: 'dswba-unified-credit-position', style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
        h('span', { style: { fontSize: 12, color: C.sub } }, t('row.creditPositionLabel')),
        h('select', {
          className: 'dsm-workbuddy-credit-position',
          disabled: disabled || !cnOn,
          'aria-label': t('row.creditPositionAria', { region: t('row.tabCn') }),
          value: regionCreditPositionOf(config, 'cn'),
          onChange: (event: { currentTarget: { value: string } }) => void commit(async () => {
            const position: WorkBuddyCreditPosition = event.currentTarget.value === 'stats' ? 'stats' : 'composer'
            await writeRegionCreditPosition(settingsScope!, 'cn', position, nextRegionCreditPosition(settingsScope!.getSnapshot().value, 'cn', position)['cn'] as Record<string, unknown>)
          }),
        },
          h('option', { value: 'composer' }, t('row.creditPositionComposer')),
          h('option', { value: 'stats' }, t('row.creditPositionStats')),
        ),
      ),
    ], t('row.showCreditsCnHint'), true),
    row('videoTool', t('row.videoToolLabel'), '', [
      h(HoverCard, { key: 'videoTool', title: t('row.videoToolLabel'), body: t('row.videoToolHint') },
      h('label', { className: 'dswba-unified-general-toggle', style: { display: 'inline-flex', alignItems: 'center', gap: 6, cursor: disabled ? 'default' : 'pointer' } },
        h('input', {
          type: 'checkbox',
          className: 'dsm-workbuddy-video-tool-check',
          checked: cnOn ? videoToolOn : false,
          disabled: disabled || !cnOn,
          onChange: (event: { currentTarget: { checked: boolean } }) => void commit(async () => {
            const next = event.currentTarget.checked
            const regions = nextRegionVideoToolEnabled(settingsScope!.getSnapshot().value, 'cn', next)
            await writeRegionVideoToolEnabled(settingsScope!, 'cn', next, regions['cn'] as Record<string, unknown>)
          }),
        }),
        h('span', { style: { fontSize: 12.5, fontWeight: 550 } }, t('row.videoToolLabel')),
      ),
      ),
    ], t('row.videoToolHint'), true),
    // Conditional pickers: only rendered when the corresponding tool is ON and
    // the media roster has arrived, so a disabled switch never shows a dead
    // dropdown and an empty global row never appears.
    ...(cnOn && imageToolOn && activeMedia !== undefined ? (() => {
      const picked = regionPreferredImageModelOf(config, 'cn')
      const fromCatalog = activeMedia.filter(model => model.tags.includes('text-to-image'))
        .map(model => ({ id: model.id, name: model.name }))
      const options = fromCatalog.some(option => option.id === IMAGE_MODEL_NO_WATERMARK)
        ? fromCatalog
        : [...fromCatalog, { id: IMAGE_MODEL_NO_WATERMARK, name: t('row.imageModelWatermarkFree') }]
      if (options.length < 2) return []
      return [row('imageModel', t('row.imageModelLabel'), '', [
        h('select', {
          key: 'imageModel',
          className: 'dsm-workbuddy-image-model-select',
          value: options.some(option => option.id === picked) ? picked : '',
          disabled,
          onChange: (event: { currentTarget: { value: string } }) => void commit(async () => {
            const next = event.currentTarget.value === '' ? undefined : event.currentTarget.value
            const regions = nextRegionPreferredImageModel(settingsScope!.getSnapshot().value, 'cn', next)
            await writeRegionPreferredImageModel(settingsScope!, 'cn', next, regions['cn'] as Record<string, unknown>)
          }),
        },
          h('option', { value: '' }, t('row.imageModelDefault')),
          ...options.map(option => h('option', { key: option.id, value: option.id }, option.name)),
        ),
      ], t('row.imageModelHint'), true)]
    })() : []),
    ...(cnOn && videoToolOn && activeMedia !== undefined ? (() => {
      const pins = regionPreferredVideoModelsOf(config, 'cn')
      const rows = VIDEO_MODEL_TAGS.map(tag => {
        const group = activeMedia.filter(model => model.tags.includes(tag))
        if (group.length === 0) return null
        return h('label', { key: tag, className: 'dsm-workbuddy-media-row', style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
          h('span', { className: 'dsm-workbuddy-media-tag' }, mediaTagLabel(tag)),
          h('select', {
            className: 'dsm-workbuddy-video-model-select',
            value: group.some(model => model.id === pins[tag]) ? pins[tag] : '',
            disabled,
            onChange: (event: { currentTarget: { value: string } }) => void commit(async () => {
              const next = event.currentTarget.value === '' ? undefined : event.currentTarget.value
              const regions = nextRegionPreferredVideoModels(settingsScope!.getSnapshot().value, 'cn', tag, next)
              await writeRegionPreferredVideoModels(settingsScope!, 'cn', tag, next, regionSlotOf(regions, 'cn'))
            }),
          },
            h('option', { value: '' }, t('row.videoModelDefault')),
            ...group.map(model => h('option', { key: model.id, value: model.id }, model.name)),
          ),
        )
      }).filter(node => node !== null)
      return rows.length === 0 ? [] : [row('videoModel', t('row.videoModelLabel'), '', rows, t('row.videoModelHint'), true)]
    })() : []),
    h('details', { key: 'mediaModels', className: 'dswba-unified-media-details', 'data-setting': 'mediaModels' },
      h('summary', { style: { fontSize: 13, fontWeight: 550, cursor: 'pointer' } },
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
        activeMedia === undefined ? null : activeMedia.length === 0
          ? h('span', { className: 'dsm-workbuddy-media-empty' }, t('row.mediaModelsEmpty'))
          : h('ul', { className: 'dsm-workbuddy-media-list' }, ...activeMedia.map(model =>
              h('li', { key: model.id, className: 'dsm-workbuddy-media-row' },
                h('span', { className: 'dsm-workbuddy-media-name' }, model.name),
                h('span', { className: 'dsm-workbuddy-media-id' }, model.id),
                h('span', { className: 'dsm-workbuddy-media-tags' }, ...model.tags.map(tag =>
                  h('span', { key: tag, className: 'dsm-workbuddy-media-tag' }, mediaTagLabel(tag)),
                )),
              ),
            )),
      ),
    ),
  ]

  // ---- Shared CLI route pickers, visible only while the CLI bridge is ON ----
  const cliRows = !cliBridgeOn ? [] : (() => {
    const pinnedModel = cliBridgeModelOf(config)
    const visibleModels = [
      ...(catalogByRegion['cn'] ?? []),
      ...(catalogByRegion['global'] ?? []).filter(model => !(catalogByRegion['cn'] ?? []).some(cn => cn.id === model.id)),
    ]
    const modelOptions = visibleModels.map(model => ({ value: model.id, label: model.name !== model.id ? model.name : model.id }))
    if (pinnedModel !== '' && !modelOptions.some(option => option.value === pinnedModel)) {
      modelOptions.push({ value: pinnedModel, label: pinnedModel })
    }
    const pinnedEffort = cliBridgeEffortOf(config)
    const effortLevels = [...CLI_BRIDGE_EFFORT_LEVELS]
    if (pinnedEffort !== '' && !effortLevels.includes(pinnedEffort as typeof effortLevels[number])) {
      effortLevels.push(pinnedEffort as typeof effortLevels[number])
    }
    const pinnedOrder = cliBridgeRegionOrderOf(config) || 'cn,global'
    const orderOptions = CLI_BRIDGE_REGION_ORDERS.map(order => ({
      value: order as string,
      label: order === 'cn,global' ? t('row.cliBridgeRegionOrderCnFirst')
        : order === 'global,cn' ? t('row.cliBridgeRegionOrderGlobalFirst')
          : order === 'cn' ? t('row.cliBridgeRegionOrderCnOnly') : t('row.cliBridgeRegionOrderGlobalOnly'),
    }))
    if (!orderOptions.some(option => option.value === pinnedOrder)) orderOptions.push({ value: pinnedOrder, label: pinnedOrder })

    return [row('cliBridgePickers', t('row.cliBridgeModelLabel'), '', [
      h('label', { key: 'model', className: 'dswba-unified-cli-pick', style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
        h('span', { style: { fontSize: 12, color: C.sub } }, t('row.cliBridgeModelLabel')),
        h('select', {
          className: 'dsm-workbuddy-cli-bridge-select',
          disabled,
          'aria-label': t('row.cliBridgeModelAria'),
          value: pinnedModel,
          onChange: (event: { currentTarget: { value: string } }) => void commit(() => writeCliBridgeModel(settingsScope!, event.currentTarget.value)),
        },
          h('option', { value: '' }, t('row.cliBridgeModelDefault')),
          ...modelOptions.map(option => h('option', { key: option.value, value: option.value }, option.label)),
        ),
      ),
      h('label', { key: 'effort', className: 'dswba-unified-cli-pick', style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
        h('span', { style: { fontSize: 12, color: C.sub } }, t('row.cliBridgeEffortLabel')),
        h('select', {
          className: 'dsm-workbuddy-cli-bridge-select',
          disabled,
          'aria-label': t('row.cliBridgeEffortAria'),
          value: pinnedEffort,
          onChange: (event: { currentTarget: { value: string } }) => void commit(() => writeCliBridgeEffort(settingsScope!, event.currentTarget.value)),
        },
          h('option', { value: '' }, t('row.cliBridgeEffortDefault')),
          ...effortLevels.map(level => h('option', { key: level, value: level }, level)),
        ),
      ),
      h('label', { key: 'order', className: 'dswba-unified-cli-pick', style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
        h('span', { style: { fontSize: 12, color: C.sub } }, t('row.cliBridgeRegionOrderLabel')),
        h('select', {
          className: 'dsm-workbuddy-cli-bridge-select',
          disabled,
          'aria-label': t('row.cliBridgeRegionOrderAria'),
          value: pinnedOrder,
          onChange: (event: { currentTarget: { value: string } }) => void commit(() => writeCliBridgeRegionOrder(settingsScope!, event.currentTarget.value)),
        }, ...orderOptions.map(option => h('option', { key: option.value, value: option.value }, option.label))),
      ),
    ], t('row.cliBridgePickersHint'), true)]
  })()

  return h('div', { className: 'dswba-unified-general-extras' }, ...cliRows, ...cnRows)
}
