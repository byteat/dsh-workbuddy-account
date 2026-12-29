/**
 * Row and toggle primitives shared by the two settings cards.
 *
 * 「通用设置」 (shared keys) and 「分区设置」 (region-scoped keys) must look like
 * one system: identical card surface, identical row fill/radius, identical
 * HoverCard explanation on every title and toggle, and identical compact
 * vertical rhythm. Keeping the primitives in one module makes those guarantees
 * structural rather than a matter of remembering to copy two style objects.
 *
 * @module dsh-workbuddy-account/client/settings-ui
 */
import { createElement as h } from 'react'
import { HoverCard, InfoButton } from './HoverCard.tsx'
import { regionsMapOf } from '../status-paths.ts'
import type { WorkBuddyWebRegion } from '../status-paths.ts'
import type { WorkBuddyPromo } from '../promo.ts'

export interface SettingsCatalogModel {
  id: string
  name: string
  creditMultiplier?: number
  promos?: readonly WorkBuddyPromo[]
}

export const REGIONS: readonly WorkBuddyWebRegion[] = ['cn', 'global']

export function regionSlot(value: unknown, region: WorkBuddyWebRegion): Record<string, unknown> {
  const slot = regionsMapOf(value)[region]
  return slot !== null && typeof slot === 'object' && !Array.isArray(slot)
    ? slot as Record<string, unknown> : {}
}

export function regionPoolPrefs(value: unknown, region: WorkBuddyWebRegion) {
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

/** One compact row: title with purpose tooltip, optional hint, and its controls. */
export function settingsRow(
  key: string,
  label: string,
  hint: string,
  controls: ReturnType<typeof h>[],
  tip?: string,
  inline = false,
  compact = false,
) {
  return h('div', {
    key,
    className: `dswba-unified-general-row dswba-unified-card-row${compact ? ' dswba-unified-card-row-compact' : inline ? ' dswba-unified-card-row-inline' : ''}`,
    'data-setting': key,
  },
    label === '' && hint === '' ? null : h('div', { className: 'dswba-unified-card-row-copy' },
      // Static descriptions live in the title hover card and ⓘ click popup,
      // never as a body paragraph under the title.
      h('span', { className: 'dswba-unified-card-row-title-wrap' },
        h(HoverCard, { title: label, body: tip === undefined || tip === hint ? hint : `${hint} ${tip}` },
          h('div', { className: 'dswba-unified-card-row-title dswba-unified-card-row-title-hint' }, label)),
        hint || tip ? h(InfoButton, {
          title: label,
          body: tip === undefined || tip === hint ? hint : `${hint} ${tip}`,
          label,
        }) : null,
      ),
    ),
    h('div', { className: 'dswba-unified-general-controls' }, controls),
  )
}

/** A toggle with its own purpose tooltip; `key` is the test/state hook. */
export function settingsToggle(
  label: string,
  checked: boolean,
  onChange: (next: boolean) => void,
  key: string,
  tip: string,
  disabled: boolean,
  showText = true,
) {
  const control = h('label', { className: 'sw' },
    h('input', {
      type: 'checkbox',
      checked,
      disabled,
      'data-setting': key,
      onChange: (event: { currentTarget: { checked: boolean } }) => onChange(event.currentTarget.checked),
    }),
    h('span', { className: 'sw-track' }),
  )
  if (!showText) {
    // Region / compact rows: the row title already carries its ⓘ popup, so the
    // switch only owns the hover explanation and never duplicates the button.
    return h('span', { key, style: { display: 'inline-flex', alignItems: 'center' } },
      h(HoverCard, { title: label, body: tip },
        h('span', {
          className: 'dswba-unified-general-toggle dsm-workbuddy-pool-switchrow',
          style: { display: 'inline-flex', alignItems: 'center', gap: 6, cursor: disabled ? 'default' : 'pointer' },
        }, control)))
  }
  // Shared preference switches: text first, then ⓘ, switch last.
  return h('span', { key, className: 'dswba-unified-toggle-item', style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 } },
    h(HoverCard, { title: label, body: tip, className: 'dswba-unified-toggle-hover' },
      h('span', {
        className: 'dswba-unified-general-toggle dsm-workbuddy-pool-switchrow',
        style: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, cursor: disabled ? 'default' : 'pointer' },
      },
        h('span', { className: 'dswba-unified-general-toggle-label' }, label),
        h(InfoButton, { title: label, body: tip, label }),
        control)))
}

/**
 * A bare switch for rows whose whole item is already wrapped in one HoverCard
 * and carries one ⓘ: no nested hover card or duplicated info button.
 */
export function switchControl(
  checked: boolean,
  onChange: (next: boolean) => void,
  key: string,
  disabled: boolean,
) {
  return h('span', {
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
  )
}

/** The inline 国内版 / 国际版 badge that marks a region-scoped control. */
export function regionTag(region: WorkBuddyWebRegion, t: (key: string) => string) {
  return h('span', {
    className: `dswba-unified-general-tag dswba-unified-general-region-${region}`,
  }, region === 'cn' ? t('unified.region.cn') : t('unified.region.global'))
}

/** One region-labelled control cell for a region-scoped row. */
export function regionCell(
  region: WorkBuddyWebRegion,
  t: (key: string) => string,
  key: string,
  control: ReturnType<typeof h> | readonly ReturnType<typeof h>[],
) {
  return h('span', {
    key,
    className: `dswba-unified-general-region dswba-unified-general-region-${region}`,
  }, regionTag(region, t), control)
}

/** One line with a setting label + CN switch + global switch. */
export function regionToggle(
  t: (key: string) => string,
  label: string,
  keyOf: (region: WorkBuddyWebRegion) => boolean,
  onChange: (region: WorkBuddyWebRegion, next: boolean) => void,
  id: string,
  tip: string,
  disabled: boolean,
) {
  return settingsRow(id, label, '', REGIONS.map(region =>
    regionCell(region, t, region, settingsToggle(
      label, keyOf(region), next => onChange(region, next), `${id}-${region}`, tip, disabled, false,
    )),
  ), tip, true)
}
