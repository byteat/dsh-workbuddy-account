/**
 * The shared CodeBuddy-CLI route pickers, shown inside 「通用设置」 only while
 * the CLI bridge switch is on.
 *
 * `cliBridge*` keys are GLOBAL (one value serves both regions), so they belong
 * on the shared card, not on 「分区设置」. Options come from the live catalog
 * passed in by UnifiedSettingsPanel; a pinned value the catalog no longer lists
 * is still offered so clearing it remains possible.
 *
 * @module dsh-workbuddy-account/client/GeneralSettingsExtras
 */
import { createElement as h } from 'react'
import {
  cliBridgeEffortOf,
  cliBridgeModelOf,
  cliBridgeRegionOrderOf,
  writeCliBridgeEffort,
  writeCliBridgeModel,
  writeCliBridgeRegionOrder,
} from './account-selection.ts'
import type { WorkBuddyAccountScope } from './account-selection.ts'
import { C } from './GlobalCheckinPanel.tsx'
import { settingsRow } from './settings-ui.tsx'
import type { SettingsCatalogModel } from './settings-ui.tsx'

const CLI_BRIDGE_EFFORT_LEVELS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
const CLI_BRIDGE_REGION_ORDERS = ['cn,global', 'global,cn', 'cn', 'global'] as const

export interface CliBridgePickersProps {
  t: (key: string, params?: Record<string, unknown>) => string
  settingsScope?: WorkBuddyAccountScope
  catalogByRegion: Partial<Record<'cn' | 'global', readonly SettingsCatalogModel[]>>
  disabled: boolean
  onChanged: () => void
  onError: (message: string) => void
}

export function CliBridgePickers(props: CliBridgePickersProps) {
  const { t, settingsScope, catalogByRegion, disabled, onChanged, onError } = props
  const config = settingsScope?.getSnapshot().value
  const commit = async (run: () => Promise<void>): Promise<void> => {
    if (settingsScope === undefined || disabled) return
    try {
      await run()
      onChanged()
    } catch (error: unknown) {
      onError(error instanceof Error ? error.message : String(error))
    }
  }

  const pinnedModel = cliBridgeModelOf(config)
  const cnModels = catalogByRegion['cn'] ?? []
  const visibleModels = [...cnModels, ...(catalogByRegion['global'] ?? []).filter(model => !cnModels.some(cn => cn.id === model.id))]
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

  const pick = (key: string, labelKey: string, ariaKey: string, className: string, value: string, options: { value: string, label: string }[], onChange: (next: string) => void) =>
    h('label', { key, className: 'dswba-unified-cli-pick', style: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 } },
      h('span', { style: { fontSize: 12, color: C.sub, whiteSpace: 'nowrap' } }, t(labelKey)),
      h('select', {
        className,
        disabled,
        'aria-label': t(ariaKey),
        value,
        onChange: (event: { currentTarget: { value: string } }) => onChange(event.currentTarget.value),
      }, ...options.map(option => h('option', { key: option.value, value: option.value }, option.label))),
    )

  return settingsRow('cliBridgePickers', t('row.cliBridgePickersHint'), '', [
    pick('model', 'row.cliBridgeModelLabel', 'row.cliBridgeModelAria', 'dsm-workbuddy-cli-bridge-select', pinnedModel,
      [{ value: '', label: t('row.cliBridgeModelDefault') }, ...modelOptions],
      next => void commit(() => writeCliBridgeModel(settingsScope!, next))),
    pick('effort', 'row.cliBridgeEffortLabel', 'row.cliBridgeEffortAria', 'dsm-workbuddy-cli-bridge-select', pinnedEffort,
      [{ value: '', label: t('row.cliBridgeEffortDefault') }, ...effortLevels.map(level => ({ value: level, label: level }))],
      next => void commit(() => writeCliBridgeEffort(settingsScope!, next))),
    pick('order', 'row.cliBridgeRegionOrderLabel', 'row.cliBridgeRegionOrderAria', 'dsm-workbuddy-cli-bridge-select', pinnedOrder,
      orderOptions,
      next => void commit(() => writeCliBridgeRegionOrder(settingsScope!, next))),
  ], undefined, true)
}
