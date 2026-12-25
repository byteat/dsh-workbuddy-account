/**
 * The single "通用设置" entry shared by the domestic and international regions.
 *
 * Two storage contracts, ONE place on the page:
 *   - shared keys (top-level settings and `/global-checkin/settings`): one
 *     control, both regions read and write the same key;
 *   - region-scoped keys (`regions.cn.*` vs `regions.global.*`): one row per
 *     setting with two explicitly marked controls (国内版 / 国际版), each
 *     reading and writing ONLY its own region's key.
 *
 * All writes reuse the existing verified helpers from `account-selection.ts`,
 * so the Host's validation, contention handling and read-back checks stay the
 * same as on the original sub-pages.
 *
 * @module dsh-workbuddy-account/client/GeneralSettings
 */

import { createElement as h } from 'react'
import { useState } from 'react'
import { HoverCard } from './HoverCard.tsx'
import { IconStylePreference } from './plugin-icon.tsx'
import { GeneralSettingsExtras } from './GeneralSettingsExtras.tsx'
import {
  channelRejectContinueOf,
  cliBridgeEnabledOf,
  pollIntervalMsOf,
  sidebarPanelEnabledOf,
  upstreamSwitchOf,
  webSearchEnabledOf,
  writeCliBridgeEnabled,
  writePollIntervalMs,
  writePoolPreferences,
  writeRegionCnBase,
  writeRegionCreditsShown,
  writeRegionImageToolEnabled,
  writeRegionNewModelsShown,
  writeSidebarPanelEnabled,
  writeUpstreamSwitch,
  writeWebSearchEnabled,
  sessionTitleOf,
} from './account-selection.ts'
import type { WorkBuddyAccountScope, UpstreamSwitchField } from './account-selection.ts'
import { C, selectStyle, subStyle } from './GlobalCheckinPanel.tsx'
import { PROBE_INPUT_TOKEN_CHOICES } from '../probe.ts'
import { resolveCnGateway } from '../cn-gateway.ts'
import {
  WORKBUDDY_POLL_INTERVALS_MS,
  nextRegionCreditsShown,
  nextRegionImageToolEnabled,
  nextRegionNewModelsShown,
  nextRegionCnBase,
  regionImageToolEnabledOf,
  regionNewModelsShownOf,
  regionCnBaseOf,
  regionsMapOf,
} from '../status-paths.ts'
import type { WorkBuddyWebRegion } from '../status-paths.ts'

export interface GeneralSettingsProps {
  t: (key: string, params?: Record<string, unknown>) => string
  ct: (key: string, params?: Record<string, unknown>) => string
  settingsScope?: WorkBuddyAccountScope
  checkinState: any
  /** Per-region catalogs for the test-target-model pickers. */
  catalogByRegion: Partial<Record<WorkBuddyWebRegion, readonly { id: string, name: string, creditMultiplier?: number }[]>>
  /** Shared check-in settings (checkinHour / retryMinutes) go through the engine route. */
  onCheckinSettings: (patch: Record<string, unknown>) => void
  onChanged: () => void
  onError: (message: string) => void
  busy: boolean
  loading: boolean
}

const REGIONS: readonly WorkBuddyWebRegion[] = ['cn', 'global']

function regionSlot(value: unknown, region: WorkBuddyWebRegion): Record<string, unknown> {
  const slot = regionsMapOf(value)[region]
  return slot !== null && typeof slot === 'object' && !Array.isArray(slot)
    ? slot as Record<string, unknown> : {}
}

function regionPoolPrefs(value: unknown, region: WorkBuddyWebRegion) {
  const pool = regionSlot(value, region)['pool']
  const p = pool !== null && typeof pool === 'object' && !Array.isArray(pool)
    ? pool as Record<string, unknown> : {}
  return {
    enabled: p['enabled'] === true,
    targetModelId: typeof p['targetModelId'] === 'string' ? p['targetModelId'] : '',
    probeInputTokens: typeof p['probeInputTokens'] === 'number' ? p['probeInputTokens'] : 0,
    memberAccountIds: Array.isArray(p['memberAccountIds']) ? p['memberAccountIds'].filter((id): id is string => typeof id === 'string') : [],
    creditFloor: typeof p['creditFloor'] === 'number' ? p['creditFloor'] : 0,
    orderAccountIds: Array.isArray(p['orderAccountIds']) ? p['orderAccountIds'].filter((id): id is string => typeof id === 'string') : [],
    refreshCredentials: p['refreshCredentials'] !== false,
    growthRedeem: p['growthRedeem'] === true,
    growthActivity: p['growthActivity'] === true,
  }
}

export function GeneralSettings(props: GeneralSettingsProps) {
  const { t, ct, settingsScope, checkinState, catalogByRegion, onCheckinSettings, onChanged, onError, busy, loading } = props
  const config = settingsScope?.getSnapshot().value
  const disabled = busy || loading || settingsScope === undefined
  const settings = (checkinState && checkinState.settings) || { autoCheckin: true, checkinHour: 8, retryMinutes: 30 }
  // CN 网关主机是草稿：逐字写盘会把打到一半的主机名变成生效值，且 Host 只会静默
  // 回落到内置网关；因此这里本地校验后由明确的「保存」按钮一次写入。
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
      await writeRegionCnBase(
        settingsScope,
        'cn',
        next,
        nextRegionCnBase(settingsScope.getSnapshot().value, 'cn', next),
      )
      setCnBaseDraft(undefined)
      setCnBaseNotice(t(next === '' ? 'row.cnBaseCleared' : 'row.cnBaseSaved'))
      onChanged()
    } catch (error: unknown) {
      setCnBaseError(error instanceof Error ? error.message : t('row.requestFailed'))
    } finally {
      setCnBaseSaving(false)
    }
  }

  const commit = async (run: () => Promise<void>): Promise<void> => {
    if (settingsScope === undefined || disabled) return
    try {
      await run()
      onChanged()
    } catch (error: unknown) {
      onError(error instanceof Error ? error.message : String(error))
    }
  }

  const patchPool = (region: WorkBuddyWebRegion, patch: Partial<ReturnType<typeof regionPoolPrefs>>) =>
    commit(async () => {
      if (settingsScope === undefined) return
      const current = regionPoolPrefs(settingsScope.getSnapshot().value, region)
      await writePoolPreferences(settingsScope, region, { ...current, ...patch })
    })

  const patchRegionSlot = <T,>(
    region: WorkBuddyWebRegion,
    writer: (scope: WorkBuddyAccountScope, region: WorkBuddyWebRegion, value: T, slot: Record<string, unknown>) => Promise<void>,
    next: (value: unknown, region: WorkBuddyWebRegion, field: T) => Record<string, unknown>,
    field: T,
  ) => commit(async () => {
    if (settingsScope === undefined) return
    const current = settingsScope.getSnapshot().value
    await writer(settingsScope, region, field, next(current, region, field))
  })

  const row = (key: string, label: string, hint: string, controls: ReturnType<typeof h>[], tip?: string, inline = false) =>
    h('div', {
      key,
      className: 'dswba-unified-general-row',
      'data-setting': key,
      style: inline
        ? { display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '4px 0', borderTop: `1px solid ${C.borderSoft}` }
        : { display: 'flex', flexDirection: 'column', gap: 4, padding: '5px 0', borderTop: `1px solid ${C.borderSoft}` },
    },
      h('div', { style: inline ? { flex: '1 1 170px', minWidth: 0 } : undefined },
        tip === undefined
          ? h('div', { style: { fontSize: 13, fontWeight: 550 } }, label)
          : h(HoverCard, { title: label, body: tip }, h('div', { style: { fontSize: 13, fontWeight: 550, cursor: 'help' } }, label)),
        hint ? h('div', { style: Object.assign({}, subStyle, { marginTop: 2 }) }, hint) : null,
      ),
      h('div', { className: 'dswba-unified-general-controls', style: { display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' } }, controls),
    )

  const toggle = (label: string, checked: boolean, onChange: (next: boolean) => void, key: string, tip: string, showText = true) =>
    h(HoverCard, { key, title: label, body: tip },
      h('span', {
        className: 'dswba-unified-general-toggle dsm-workbuddy-pool-switchrow',
        style: { display: 'inline-flex', alignItems: 'center', gap: 6, cursor: disabled ? 'default' : 'pointer' },
      },
        h('label', { className: 'sw' },
          h('input', {
            type: 'checkbox',
            checked,
            disabled,
            'data-setting': key,
            onChange: (event: { currentTarget: { checked: boolean } }) => onChange(event.currentTarget.checked),
          }),
          h('span', { className: 'sw-track' }),
        ),
        showText ? h('span', { style: { fontSize: 12.5, fontWeight: 550 } }, label) : null,
      ))

  /** One compact line per setting: setting name + CN switch + global switch. */
  const regionToggle = (
    label: string,
    key: (region: WorkBuddyWebRegion) => boolean,
    onChange: (region: WorkBuddyWebRegion, next: boolean) => void,
    id: string,
    tip: string,
  ) => row(id, label, '', REGIONS.map(region => {
      const tag = region === 'cn' ? t('unified.region.cn') : t('unified.region.global')
      return h('span', {
        key: region,
        className: `dswba-unified-general-region dswba-unified-general-region-${region}`,
        style: { display: 'inline-flex', alignItems: 'center', gap: 6 },
      },
        h('span', { className: 'dswba-unified-general-tag', style: { fontSize: 12, fontWeight: 600, color: region === 'cn' ? C.brand : C.green } }, tag),
        toggle(label, key(region), next => onChange(region, next), `${id}-${region}`, tip, false),
      )
    }), tip, true)

  // ---- Shared keys: one control, both regions read/write the same key ----
  const sharedRows = [
    row('checkinHour', ct('settings.hour'), ct('settings.hourHint'), [
      h('select', {
        key: 'checkinHour',
        value: settings.checkinHour,
        disabled,
        onChange: (event: { currentTarget: { value: string } }) => onCheckinSettings({ checkinHour: Number(event.currentTarget.value) }),
        style: selectStyle,
        'aria-label': ct('settings.hour'),
      }, Array.from({ length: 24 }, (_, hour) => h('option', { key: hour, value: hour }, `${String(hour).padStart(2, '0')}:00`))),
    ]),
    row('retryMinutes', ct('settings.retry'), ct('settings.retryHint'), [
      h('select', {
        key: 'retryMinutes',
        value: settings.retryMinutes,
        disabled,
        onChange: (event: { currentTarget: { value: string } }) => onCheckinSettings({ retryMinutes: Number(event.currentTarget.value) }),
        style: selectStyle,
        'aria-label': ct('settings.retry'),
      }, [10, 30, 60, 120].map(minutes => h('option', { key: minutes, value: minutes }, ct('settings.minutes', { n: minutes })))),
    ]),
    row('sharedSwitches', t('unified.general.sharedTitle'), t('unified.general.sharedHint'), [
      toggle(t('row.cliBridgeLabel'), cliBridgeEnabledOf(config), next => void commit(() => writeCliBridgeEnabled(settingsScope!, next)), 'cliBridge', t('row.cliBridgeHint')),
      toggle(t('row.webSearchLabel'), webSearchEnabledOf(config), next => void commit(() => writeWebSearchEnabled(settingsScope!, next)), 'webSearch', t('row.webSearchHint')),
      toggle(t('row.sidebarPanelLabel'), sidebarPanelEnabledOf(config), next => void commit(() => writeSidebarPanelEnabled(settingsScope!, next)), 'sidebarPanel', t('row.sidebarPanelHint')),
      toggle(t('row.usageIdentityLabel'), upstreamSwitchOf(config, 'usageIdentity'), next => void commit(() => writeUpstreamSwitch(settingsScope!, 'usageIdentity', next)), 'usageIdentity', t('row.usageIdentityHint')),
      toggle(t('row.keepPromptLastLabel'), upstreamSwitchOf(config, 'keepPromptLast'), next => void commit(() => writeUpstreamSwitch(settingsScope!, 'keepPromptLast', next)), 'keepPromptLast', t('row.keepPromptLastHint')),
      toggle(t('row.sessionTitleLabel'), sessionTitleOf(config).enabled, next => void commit(() => writeUpstreamSwitch(settingsScope!, 'sessionTitle', { ...sessionTitleOf(settingsScope!.getSnapshot().value), enabled: next })), 'sessionTitle', t('row.sessionTitleHint')),
      toggle(t('row.dropAllThinkingLabel'), upstreamSwitchOf(config, 'dropAllThinking'), next => void commit(() => writeUpstreamSwitch(settingsScope!, 'dropAllThinking', next)), 'dropAllThinking', t('row.dropAllThinkingHint')),
      // `channelRejectContinue` is an OBJECT field: the Host `__save` sets the
      // field path without merging, so a bare boolean would erase the tuned
      // maxConsecutive/text and flip the host's `block?.enabled` to undefined.
      toggle(t('row.channelRejectContinueLabel'), channelRejectContinueOf(config).enabled, next => void commit(() => writeUpstreamSwitch(
        settingsScope!,
        'channelRejectContinue',
        { ...channelRejectContinueOf(settingsScope!.getSnapshot().value), enabled: next },
      )), 'channelRejectContinue', t('row.channelRejectContinueHint')),
    ]),
    row('pollInterval', t('row.pollIntervalLabel'), t('row.pollIntervalHint'), [
      h('select', {
        key: 'pollInterval',
        value: String(pollIntervalMsOf(config)),
        disabled,
        style: selectStyle,
        'aria-label': t('row.pollIntervalLabel'),
        onChange: (event: { currentTarget: { value: string } }) => void commit(() => writePollIntervalMs(settingsScope!, Number(event.currentTarget.value))),
      }, WORKBUDDY_POLL_INTERVALS_MS.map(ms => h('option', { key: ms, value: ms }, `${Math.round(ms / 60_000)} min`))),
    ]),
  ]

  // ---- Region-scoped keys: one entry, two explicitly marked controls ----
  const regionRows = [
    regionToggle(t('row.poolEnabled'), r => regionPoolPrefs(config, r).enabled, (r, v) => void patchPool(r, { enabled: v }), 'poolEnabled', t('row.poolEnabledHint')),
    regionToggle(t('row.poolRefreshCredentials'), r => regionPoolPrefs(config, r).refreshCredentials, (r, v) => void patchPool(r, { refreshCredentials: v }), 'refreshCredentials', t('row.poolRefreshCredentialsHint')),
    regionToggle(t('row.poolGrowthRedeem'), r => regionPoolPrefs(config, r).growthRedeem, (r, v) => void patchPool(r, { growthRedeem: v }), 'growthRedeem', t('row.poolGrowthRedeemHint')),
    regionToggle(t('row.poolGrowthActivity'), r => regionPoolPrefs(config, r).growthActivity, (r, v) => void patchPool(r, { growthActivity: v }), 'growthActivity', t('row.poolGrowthActivityHint')),
    regionToggle(t('row.imageToolLabel'), r => regionImageToolEnabledOf(config, r), (r, v) => void patchRegionSlot(r, writeRegionImageToolEnabled, nextRegionImageToolEnabled, v), 'imageTool', t('row.imageToolHint')),
    regionToggle(t('row.showNewModels'), r => regionNewModelsShownOf(config, r), (r, v) => void patchRegionSlot(r, writeRegionNewModelsShown, nextRegionNewModelsShown, v), 'showNewModels', t('row.showNewModelsHint')),
    row('targetModel', t('row.poolTargetLabel'), '', REGIONS.map(region => {
      const current = regionPoolPrefs(config, region).targetModelId
      const catalog = catalogByRegion[region] ?? []
      // Options come straight from this region's enabledModelIds in the
      // settings snapshot so the dropdown is populated immediately without
      // waiting for an upstream catalog refresh. When enabledModelIds is empty
      // (meaning "all models enabled"), fall back to the known catalog.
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
      return h('span', { key: region, className: `dswba-unified-general-region dswba-unified-general-region-${region}`, style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
        h('span', { className: 'dswba-unified-general-tag', style: { fontSize: 11, fontWeight: 600, color: region === 'cn' ? C.brand : C.green } },
          region === 'cn' ? t('unified.region.cn') : t('unified.region.global')),
        h('select', {
          value: current,
          disabled,
          style: selectStyle,
          'aria-label': `${region} ${t('row.poolTargetLabel')}`,
          onChange: (event: { currentTarget: { value: string } }) => void patchPool(region, { targetModelId: event.currentTarget.value }),
        },
          h('option', { value: '' }, t('row.poolTargetAutoOption')),
          ...options.map(model => h('option', { key: model.id, value: model.id },
            // The international upstream catalog does not publish credits;
            // never invent a price or read a missing multiplier as free.
            model.creditMultiplier === undefined
              ? `${model.name} · ${t('row.multiplierUnavailable')}`
              : `${model.name} (x${model.creditMultiplier.toFixed(2)})`))),
      )
    }), t('row.poolTargetHint'), true),
    row('probeSize', t('row.poolProbeSizeLabel'), '', REGIONS.map(region =>
      h('span', { key: region, className: `dswba-unified-general-region dswba-unified-general-region-${region}`, style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
        h('span', { className: 'dswba-unified-general-tag', style: { fontSize: 11, fontWeight: 600, color: region === 'cn' ? C.brand : C.green } },
          region === 'cn' ? t('unified.region.cn') : t('unified.region.global')),
        h('select', {
          value: String(regionPoolPrefs(config, region).probeInputTokens),
          disabled,
          style: selectStyle,
          'aria-label': `${region} ${t('row.poolProbeSizeLabel')}`,
          onChange: (event: { currentTarget: { value: string } }) => void patchPool(region, { probeInputTokens: Number.parseInt(event.currentTarget.value, 10) || 0 }),
        },
          h('option', { value: '0' }, t('row.poolProbeSizeDefault')),
          ...PROBE_INPUT_TOKEN_CHOICES.map(tokens => h('option', { key: tokens, value: String(tokens) },
            t('row.poolProbeSizeOption', { tokens: String(tokens / 1000) })))),
      )), t('row.poolProbeSizeHint'), true),
    row('creditFloor', t('row.poolCreditFloorLabel'), '', REGIONS.map(region =>
      h('span', { key: region, className: `dswba-unified-general-region dswba-unified-general-region-${region}`, style: { display: 'inline-flex', alignItems: 'center', gap: 6 } },
        h('span', { className: 'dswba-unified-general-tag', style: { fontSize: 11, fontWeight: 600, color: region === 'cn' ? C.brand : C.green } },
          region === 'cn' ? t('unified.region.cn') : t('unified.region.global')),
        h('input', {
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
        }),
      )), t('row.poolCreditFloorHint'), true),
    // CN 网关主机只对国内区有意义（国际区令牌与品牌域名绑定），因此只给国内版一行。
    row('cnBase', t('row.cnBaseLabel'), t('row.cnBaseHint'), [
      h('div', { key: 'cnBase', className: 'dsm-workbuddy-cnbase' },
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
      ),
    ], '', true),
    // IconStylePreference 自带标题与说明，这里只给它一行容器，不重复渲染标签。
    row('iconStyle', '', '', [
      h(IconStylePreference, { key: 'iconStyle', t: t as never }),
    ]),
  ]

  return h(
    'div',
    { className: 'dswba-unified-general dswba-hover-bound', style: { display: 'flex', flexDirection: 'column', gap: 6, border: `1px solid ${C.border}`, borderRadius: 14, background: C.card, padding: '12px 14px' } },
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
      h('div', { style: { fontSize: 14, fontWeight: 600 } }, t('unified.general.title')),
      h('div', { style: Object.assign({}, subStyle, { fontSize: 12 }) }, t('unified.general.shared')),
    ),
    h('div', { className: 'dswba-unified-general-shared' }, ...sharedRows),
    h('div', { className: 'dswba-unified-general-regions' }, ...regionRows),
    h(GeneralSettingsExtras, {
      t,
      ...settingsScope === undefined ? {} : { settingsScope },
      catalogByRegion,
      disabled,
      onChanged,
      onError,
    }),
  )
}
