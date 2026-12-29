/**
 * The "通用设置" card: shared keys only.
 *
 * Every control here reads and writes ONE top-level key (or one
 * `/global-checkin/settings` key) that both regions share. Region-scoped keys
 * (`regions.cn.*` / `regions.global.*`) live in the separate "分区设置" card
 * rendered by {@link RegionalSettings}, so a user never has to guess whether a
 * toggle affects one region or both.
 *
 * All writes reuse the verified helpers from `account-selection.ts`, so the
 * Host's validation, contention handling and read-back checks stay the same as
 * on the original sub-pages.
 *
 * @module dsh-workbuddy-account/client/GeneralSettings
 */
import { createElement as h } from 'react'
import { HoverCard, InfoButton } from './HoverCard.tsx'
import { IconStylePreference } from './plugin-icon.tsx'
import { CliBridgePickers } from './GeneralSettingsExtras.tsx'
import {
  channelRejectContinueOf,
  cliBridgeEnabledOf,
  pollIntervalMsOf,
  sidebarPanelEnabledOf,
  upstreamSwitchOf,
  webSearchEnabledOf,
  writeCliBridgeEnabled,
  writePollIntervalMs,
  writeSidebarPanelEnabled,
  writeUpstreamSwitch,
  writeWebSearchEnabled,
  sessionTitleOf,
} from './account-selection.ts'
import type { WorkBuddyAccountScope } from './account-selection.ts'
import { WORKBUDDY_POLL_INTERVALS_MS } from '../status-paths.ts'
import { settingsRow, settingsToggle } from './settings-ui.tsx'
import type { SettingsCatalogModel } from './settings-ui.tsx'

export interface GeneralSettingsProps {
  t: (key: string, params?: Record<string, unknown>) => string
  ct: (key: string, params?: Record<string, unknown>) => string
  settingsScope?: WorkBuddyAccountScope
  checkinState: any
  /** Full per-region catalogs (with creditMultiplier and promos) for the CLI model picker. */
  catalogByRegion: Partial<Record<'cn' | 'global', readonly SettingsCatalogModel[]>>
  /** Shared check-in settings (checkinHour / retryMinutes) go through the engine route. */
  onCheckinSettings: (patch: Record<string, unknown>) => void
  onChanged: () => void
  onError: (message: string) => void
  busy: boolean
  loading: boolean
}

export function GeneralSettings(props: GeneralSettingsProps) {
  const { t, ct, settingsScope, checkinState, catalogByRegion, onCheckinSettings, onChanged, onError, busy, loading } = props
  const config = settingsScope?.getSnapshot().value
  const disabled = busy || loading || settingsScope === undefined
  const settings = (checkinState && checkinState.settings) || { autoCheckin: true, checkinHour: 8, retryMinutes: 30 }

  const commit = async (run: () => Promise<void>): Promise<void> => {
    if (settingsScope === undefined || disabled) return
    try {
      await run()
      onChanged()
    } catch (error: unknown) {
      onError(error instanceof Error ? error.message : String(error))
    }
  }

  const sharedRows = [
    settingsRow('checkinHour', ct('settings.hour'), ct('settings.hourHint'), [
      h('select', {
        key: 'checkinHour',
        value: settings.checkinHour,
        disabled,
        onChange: (event: { currentTarget: { value: string } }) => onCheckinSettings({ checkinHour: Number(event.currentTarget.value) }),
        'aria-label': ct('settings.hour'),
      }, Array.from({ length: 24 }, (_, hour) => h('option', { key: hour, value: hour }, `${String(hour).padStart(2, '0')}:00`))),
    ], ct('settings.hourHint'), false, true),
    settingsRow('retryMinutes', ct('settings.retry'), ct('settings.retryHint'), [
      h('select', {
        key: 'retryMinutes',
        value: settings.retryMinutes,
        disabled,
        onChange: (event: { currentTarget: { value: string } }) => onCheckinSettings({ retryMinutes: Number(event.currentTarget.value) }),
        'aria-label': ct('settings.retry'),
      }, [10, 30, 60, 120].map(minutes => h('option', { key: minutes, value: minutes }, ct('settings.minutes', { n: minutes })))),
    ], ct('settings.retryHint'), false, true),
    settingsRow('sharedSwitches', t('unified.general.sharedTitle'), t('unified.general.sharedHint'), [
      settingsToggle(t('row.cliBridgeLabel'), cliBridgeEnabledOf(config), next => void commit(() => writeCliBridgeEnabled(settingsScope!, next)), 'cliBridge', t('row.cliBridgeHint'), disabled),
      settingsToggle(t('row.webSearchLabel'), webSearchEnabledOf(config), next => void commit(() => writeWebSearchEnabled(settingsScope!, next)), 'webSearch', t('row.webSearchHint'), disabled),
      settingsToggle(t('row.sidebarPanelLabel'), sidebarPanelEnabledOf(config), next => void commit(() => writeSidebarPanelEnabled(settingsScope!, next)), 'sidebarPanel', t('row.sidebarPanelHint'), disabled),
      settingsToggle(t('row.usageIdentityLabel'), upstreamSwitchOf(config, 'usageIdentity'), next => void commit(() => writeUpstreamSwitch(settingsScope!, 'usageIdentity', next)), 'usageIdentity', t('row.usageIdentityHint'), disabled),
      settingsToggle(t('row.keepPromptLastLabel'), upstreamSwitchOf(config, 'keepPromptLast'), next => void commit(() => writeUpstreamSwitch(settingsScope!, 'keepPromptLast', next)), 'keepPromptLast', t('row.keepPromptLastHint'), disabled),
      settingsToggle(t('row.sessionTitleLabel'), sessionTitleOf(config).enabled, next => void commit(() => writeUpstreamSwitch(settingsScope!, 'sessionTitle', { ...sessionTitleOf(settingsScope!.getSnapshot().value), enabled: next })), 'sessionTitle', t('row.sessionTitleHint'), disabled),
      settingsToggle(t('row.dropAllThinkingLabel'), upstreamSwitchOf(config, 'dropAllThinking'), next => void commit(() => writeUpstreamSwitch(settingsScope!, 'dropAllThinking', next)), 'dropAllThinking', t('row.dropAllThinkingHint'), disabled),
      // `channelRejectContinue` is an OBJECT field: the Host `__save` sets the
      // field path without merging, so a bare boolean would erase the tuned
      // maxConsecutive/text and flip the host's `block?.enabled` to undefined.
      settingsToggle(t('row.channelRejectContinueLabel'), channelRejectContinueOf(config).enabled, next => void commit(() => writeUpstreamSwitch(
        settingsScope!,
        'channelRejectContinue',
        { ...channelRejectContinueOf(settingsScope!.getSnapshot().value), enabled: next },
      )), 'channelRejectContinue', t('row.channelRejectContinueHint'), disabled),
    ], t('unified.general.sharedHint')),
    settingsRow('pollInterval', t('row.pollIntervalLabel'), t('row.pollIntervalHint'), [
      h('select', {
        key: 'pollInterval',
        value: String(pollIntervalMsOf(config)),
        disabled,
        'aria-label': t('row.pollIntervalLabel'),
        onChange: (event: { currentTarget: { value: string } }) => void commit(() => writePollIntervalMs(settingsScope!, Number(event.currentTarget.value))),
      }, WORKBUDDY_POLL_INTERVALS_MS.map(ms => h('option', { key: ms, value: ms }, `${Math.round(ms / 60_000)} min`))),
    ], t('row.pollIntervalHint'), false, true),
    // IconStylePreference 自带标题与说明，这里只给它一行容器，不重复渲染标签。
    settingsRow('iconStyle', t('row.iconStyleLabel'), t('row.iconStyleHint'), [
      h(IconStylePreference, { key: 'iconStyle', t: t as never, hideHeader: true }),
    ], t('row.iconStyleHint'), false, true),
  ]

  return h(
    'div',
    { className: 'dswba-unified-general dswba-unified-settings-card dswba-hover-bound' },
    h('div', { className: 'dswba-unified-settings-card-head' },
      h('span', { className: 'dswba-unified-settings-card-title-wrap' },
        h(HoverCard, { title: t('unified.general.title'), body: t('unified.general.shared') },
          h('div', { className: 'dswba-unified-settings-card-title' }, t('unified.general.title'))),
        h(InfoButton, { title: t('unified.general.title'), body: t('unified.general.shared'), label: t('unified.general.title') }),
      ),
    ),
    h('div', { className: 'dswba-unified-general-shared' }, ...sharedRows),
    cliBridgeEnabledOf(config)
      ? h(CliBridgePickers, {
          t,
          ...settingsScope === undefined ? {} : { settingsScope },
          catalogByRegion,
          disabled,
          onChanged,
          onError,
        })
      : null,
  )
}
