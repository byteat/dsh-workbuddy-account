/**
 * The single Settings entry for this plugin.
 *
 * 合并自 `settings.workbuddy`（`WorkBuddyCard`）与
 * `settings.dsh-workbuddy-account-checkin`（`CheckinPanel`）。两者此前各占一个
 * `settings.section` 导航行；现在只保留 `WORKBUDDY_SETTINGS_SECTION_ID` 一个
 * 入口，用国际版签到面板的简洁风格作统一外壳，内部以两个分段按钮切换：
 *
 *   - 「WorkBuddy Ai签到」：完整的每日自动签到、账号卡片、设置折叠区与签到记录；
 *   - 「WorkBuddy 模型与账号」：原 `WorkBuddyCard` 的国内/国际版账号池、模型目录、
 *     能力开关、诊断、积分统计与 SDK 页，内部 tab 与交互逻辑原样保留。
 *
 * 两块都挂载在 DOM 中（用 `hidden` 切换），因此切换分区不会丢掉已填表单、轮询
 * 状态或签到记录，也便于无障碍工具一次看到完整的功能入口。
 *
 * @module dsh-workbuddy-account/client/UnifiedSettingsPanel
 */

import { createElement as h, useState } from 'react'
import type { WorkBuddyCardInjected } from './WorkBuddyCard.tsx'
import { WorkBuddyCard } from './WorkBuddyCard.tsx'
import { CheckinPanel } from './GlobalCheckinPanel.tsx'

export type UnifiedSettingsPanelProps = WorkBuddyCardInjected & {
  /** Translator bound to the check-in locale namespace. */
  checkinT: (key: string, params?: Record<string, unknown>) => string
  surface?: 'settings'
}

type Section = 'checkin' | 'workbuddy'

export function UnifiedSettingsPanel(props: UnifiedSettingsPanelProps) {
  const { t, checkinT, settingsScope, surface } = props
  const [section, setSection] = useState<Section>('checkin')
  // Bilingual strings registered under `settings.workbuddy`; never inline copy
  // so the single entry keeps the same locale contract as the rest of the card.
  const tabsAria = t('unified.tabsAria')
  const checkinLabel = t('unified.tabCheckin')
  const workbuddyLabel = t('unified.tabWorkBuddy')

  const tabButton = (key: Section, label: string) => {
    const active = section === key
    return h(
      'button',
      {
        key,
        type: 'button',
        role: 'tab',
        id: `dswba-unified-tab-${key}`,
        'aria-controls': `dswba-unified-panel-${key}`,
        'aria-selected': active,
        className: `dswba-unified-tab${active ? ' dswba-unified-tab-active' : ''}`,
        onClick: () => setSection(key),
      },
      label,
    )
  }

  return h(
    'div',
    { className: 'dswba-unified-settings' },
    h(
      'div',
      {
        className: 'dswba-unified-tabs',
        role: 'tablist',
        'aria-label': tabsAria,
      },
      tabButton('checkin', checkinLabel),
      tabButton('workbuddy', workbuddyLabel),
    ),
    h(
      'div',
      {
        className: 'dswba-unified-panel',
        role: 'tabpanel',
        id: 'dswba-unified-panel-checkin',
        'aria-labelledby': 'dswba-unified-tab-checkin',
        hidden: section !== 'checkin',
      },
      h(CheckinPanel, { t: checkinT }),
    ),
    h(
      'div',
      {
        className: 'dswba-unified-panel',
        role: 'tabpanel',
        id: 'dswba-unified-panel-workbuddy',
        'aria-labelledby': 'dswba-unified-tab-workbuddy',
        hidden: section !== 'workbuddy',
      },
      h(
        'div',
        {
          className: 'dswba-unified-workbuddy',
        },
        h(WorkBuddyCard, {
          t,
          surface: surface ?? 'settings',
          ...settingsScope === undefined ? {} : { settingsScope },
        }),
      ),
    ),
  )
}
