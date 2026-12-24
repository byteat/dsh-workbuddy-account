/**
 * The single Settings page for this plugin — full check-in-style redesign.
 *
 * 不再是「两个页面用分段按钮拼在一起」。整个设置页只有一套界面体系：
 *
 *   - 顶部统一的页头（标题 + 副标题 + 与国内版同形态的「每天自动签到」开关）；
 *   - 圆角信息卡片网格：国内版与国际版使用同一种卡片形式呈现当日签到进度、
 *     今日积分、可用积分合计与自动签到状态/下次运行；
 *   - 统一操作按钮行、错误/提示条、自动签到设置折叠区；
 *   - 下方保留 `WorkBuddyCard` 的国内版/国际版区域 tab 与全部子分区，
 *     并用签到面板的配色/圆角/间距 token 统一改造；
 *   - 国际版的账号卡片列表与签到记录接在同一套视觉语言里。
 *
 * 国内版「每天自动签到」开关仍走 `AccountPool` 的草稿 + 保存语义：本页通过
 * `autoCheckinHoisted` / `onAutoCheckinDraft` / `onSetAutoCheckinDraft` 把同一个
 * 草稿提升到页头，绝不引入第二个写入者。国际版开关走
 * `POST /plugins/dsh-workbuddy-account/global-checkin/settings`。
 *
 * @module dsh-workbuddy-account/client/UnifiedSettingsPanel
 */

import { Fragment, createElement as h, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { WorkBuddyCardInjected } from './WorkBuddyCard.tsx'
import { WorkBuddyCard } from './WorkBuddyCard.tsx'
import { OAuthSignIn } from './OAuthSignIn.tsx'
import {
  API, C, BoltGlyph, CheckGlyph, GearGlyph, LockGlyph, RefreshGlyph,
  badgeFor, buttonBase, cardStyle, disabledStyle, formatDate, formatDateTime,
  formatNext, formatNumber, makeTranslator, ownerLabel, pad2, primaryButton,
  secondaryButton, selectStyle, subStyle, triggerLabel, zh as checkinZh, en as checkinEn,
} from './GlobalCheckinPanel.tsx'
import { WORKBUDDY_USAGE_PATH, withWorkBuddyRegion } from '../status-paths.ts'
import type { WorkBuddyWebRegion, WorkBuddyWebUsage } from '../status-paths.ts'
import { resolveRequestUrl } from './request-url.ts'

export type UnifiedSettingsPanelProps = WorkBuddyCardInjected & {
  /** Translator bound to the check-in locale namespace. */
  checkinT: (key: string, params?: Record<string, unknown>) => string
  surface?: 'settings'
}

const React = { createElement: h, Fragment }

function resolveUrl(path: string): string {
  return resolveRequestUrl(`/${String(path).replace(/^\/+/, '')}`)
}

async function request(path: string, options?: { method?: string, headers?: Record<string, string>, body?: string }): Promise<any> {
  const opts = options ?? {}
  const headers = Object.assign({ Accept: 'application/json' }, opts.headers ?? {})
  let response: Response
  try {
    response = await fetch(resolveUrl(path), Object.assign({ credentials: 'same-origin' } as RequestInit, opts, { headers }))
  } catch (error: unknown) {
    throw new Error(`网络请求失败：${error instanceof Error ? error.message : String(error)}`)
  }
  const text = await response.text()
  let body: any = null
  if (text) {
    try { body = JSON.parse(text) } catch { body = null }
  }
  if (!response.ok || (body && body.ok === false)) {
    const message = body && typeof body.error === 'string' && body.error !== '' ? body.error : `HTTP ${response.status}`
    const error = new Error(message) as Error & { status?: number, body?: unknown }
    error.status = response.status
    error.body = body
    throw error
  }
  if (body === null) throw new Error('本地服务返回了无法解析的响应')
  return body
}

export function UnifiedSettingsPanel(props: UnifiedSettingsPanelProps) {
  const { t, checkinT, settingsScope, surface } = props
  const ct = useMemo(() => {
    const raw = makeTranslator(checkinT) as (key: string, params?: Record<string, unknown>) => string
    return (key: string, params?: Record<string, unknown>): string =>
      params === undefined ? raw(key, {}) : raw(key, params)
  }, [checkinT])
  const [region, setRegion] = useState<WorkBuddyWebRegion>('cn')
  const [usage, setUsage] = useState<WorkBuddyWebUsage | undefined>(undefined)
  const [cnAutoState, setCnAutoState] = useState<{ checked: boolean, dirty: boolean, disabled: boolean } | undefined>(undefined)
  const cnDraftControl = useRef<((checked: boolean) => void) | undefined>(undefined)
  const [checkinState, setCheckinState] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [showSettings, setShowSettings] = useState(false)

  const loadCheckin = useCallback(async (silent: boolean) => {
    if (!silent) setLoading(true)
    try {
      const body = await request(API.state, { method: 'GET' })
      if (body && body.plugin) {
        setCheckinState(body)
        setError('')
      }
    } catch (err: unknown) {
      if (!silent) setError(t('unified.error.load', { msg: err instanceof Error ? err.message : String(err) }))
    } finally {
      if (!silent) setLoading(false)
    }
  }, [t])

  useEffect(() => {
    let alive = true
    void loadCheckin(false)
    const timer = setInterval(() => {
      if (alive && typeof document !== 'undefined' && !document.hidden) void loadCheckin(true)
    }, 15000)
    return () => { alive = false; clearInterval(timer) }
  }, [loadCheckin])

  const runGlobalAction = useCallback(
    async (kind: 'checkin' | 'refresh' | 'settings', payload: Record<string, unknown>, busyKey: string) => {
      if (busy) return
      setBusy(busyKey)
      setError('')
      setNotice('')
      const path = kind === 'checkin' ? API.checkin : kind === 'refresh' ? API.refresh : API.settings
      try {
        const body = await request(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload ?? {}),
        })
        if (body && body.state) setCheckinState(body.state)
        if (kind === 'checkin') {
          const s = (body && body.run && body.run.summary) || {}
          setNotice(t('unified.notice.checkinDone', {
            claimed: s.claimed || 0,
            already: s.already || 0,
            failed: s.failed || 0,
            gained: formatNumber(s.creditsGained || 0),
          }))
        } else if (kind === 'refresh') {
          const s = (body && body.run && body.run.summary) || {}
          setNotice(t('unified.notice.refreshDone', { ok: s.ok || 0, failed: s.failed || 0 }))
        } else {
          setNotice(t('unified.notice.settingsSaved'))
        }
      } catch (err: unknown) {
        const e = err as Error & { status?: number, body?: any }
        if (e.body && e.body.state) setCheckinState(e.body.state)
        if (e.status === 409) setNotice(t('unified.notice.busy'))
        else setError(t('unified.error.action', { msg: e.message || String(e) }))
      } finally {
        setBusy('')
      }
    },
    [busy, t],
  )

  const onUsageSnapshot = useCallback((next: WorkBuddyWebUsage | undefined) => {
    setUsage(previous => previous === next ? previous : next)
  }, [])
  const onRegionChange = useCallback((next: WorkBuddyWebRegion) => {
    setRegion(previous => previous === next ? previous : next)
  }, [])
  const onAutoCheckinDraft = useCallback((next: { checked: boolean, dirty: boolean, disabled: boolean }) => {
    setCnAutoState(previous => previous !== undefined
      && previous.checked === next.checked
      && previous.dirty === next.dirty
      && previous.disabled === next.disabled ? previous : next)
  }, [])
  const onAutoCheckinDraftControl = useCallback((control: ((checked: boolean) => void) | undefined) => {
    cnDraftControl.current = control
  }, [])
  const onHoistedAutoCheckinChange = useCallback((checked: boolean) => {
    // Write into AccountPool's OWN draft so `dirty` and the pool's Save button
    // persist the value; the reported state then flows back via onAutoCheckinDraft.
    cnDraftControl.current?.(checked)
  }, [])

  const refreshCn = useCallback(async () => {
    if (busy) return
    setBusy('cn-refresh')
    setError('')
    setNotice('')
    try {
      const body = await request(withWorkBuddyRegion(WORKBUDDY_USAGE_PATH, 'cn'), { method: 'GET' })
      if (body) setUsage(body as WorkBuddyWebUsage)
      setNotice(t('unified.notice.refreshCn'))
    } catch (err: unknown) {
      setError(t('unified.error.load', { msg: err instanceof Error ? err.message : String(err) }))
    } finally {
      setBusy('')
    }
  }, [busy, t])

  const isGlobal = region === 'global'
  const summary = (checkinState && checkinState.summary) || {
    total: 0, checkedIn: 0, pending: 0, failed: 0, todayCredits: 0,
    availableCredits: 0, availableCreditsKnown: 0,
  }
  const settings = (checkinState && checkinState.settings) || { autoCheckin: true, checkinHour: 8, retryMinutes: 30 }
  const scheduler = (checkinState && checkinState.scheduler) || {}
  const accounts = (checkinState && checkinState.accounts) || []
  const history = (checkinState && checkinState.history) || []
  const nowMs = (checkinState && checkinState.serverNowMs) || Date.now()
  const source = (checkinState && checkinState.source) || { exists: false, readErrors: 0 }
  const globalAuto = settings.autoCheckin === true

  const pool = usage !== undefined && usage.status === 'signed-in' ? usage.pool : undefined
  const today = pool?.autoCheckinToday
  const cnAccounts = pool?.accounts ?? []
  const cnKnown = cnAccounts.filter(a => typeof a.credits === 'number' && Number.isFinite(a.credits))
  const cnCredits = cnKnown.reduce((sum, a) => sum + (Number(a.credits) || 0), 0)
  const cnAuto = cnAutoState?.checked ?? pool?.autoCheckin ?? false
  const cnAutoDirty = cnAutoState?.dirty ?? false
  const cnAutoDisabled = cnAutoState?.disabled ?? true

  const summaryCards = isGlobal
    ? (() => {
        const availableKnown = Number(summary.availableCreditsKnown) || 0
        const hasAvailable = availableKnown > 0 && typeof summary.availableCredits === 'number'
        const availableSub = hasAvailable
          ? availableKnown < summary.total
            ? ct('summary.totalCreditsPartial', { known: availableKnown, total: summary.total })
            : ct('summary.totalCreditsSub')
          : ct('summary.totalCreditsUnknown')
        return [
          {
            key: 'checked',
            label: t('unified.summary.checked'),
            value: `${summary.checkedIn}/${summary.total}`,
            sub: t('unified.summary.checkedSub', { pending: summary.pending, failed: summary.failed }),
            accent: summary.total > 0 && summary.checkedIn === summary.total ? C.green : C.brand,
          },
          {
            key: 'today',
            label: t('unified.summary.todayCredits'),
            value: `+${formatNumber(summary.todayCredits)}`,
            sub: ct('summary.todayCreditsSub'),
            accent: C.amber,
          },
          {
            key: 'total',
            label: t('unified.summary.totalCredits'),
            value: hasAvailable ? formatNumber(summary.availableCredits) : '—',
            sub: availableSub,
            accent: C.green,
          },
          {
            key: 'auto',
            label: t('unified.summary.auto'),
            value: globalAuto ? t('unified.autoCheckinOn') : t('unified.autoCheckinOff'),
            sub: globalAuto
              ? t('unified.summary.autoNextSub', {
                  next: formatNext(scheduler.nextRunAtMs, nowMs, ct),
                  hour: pad2(settings.checkinHour),
                })
              : t('unified.summary.autoOff'),
            accent: globalAuto ? C.brand : C.gray,
          },
        ]
      })()
    : [
        {
          key: 'checked',
          label: t('unified.summary.checked'),
          value: today === undefined ? '—' : `${today.done}/${today.total}`,
          sub: today === undefined
            ? t('unified.cnSettings.noStatus')
            : t('unified.summary.checkedSubCn', { pending: today.pending }),
          accent: today !== undefined && today.pending === 0 && today.done === today.total ? C.green : C.brand,
        },
        {
          key: 'today',
          label: t('unified.summary.todayCredits'),
          value: '—',
          sub: t('unified.summary.todayCreditsUnavailable'),
          accent: C.amber,
        },
        {
          key: 'total',
          label: t('unified.summary.totalCredits'),
          value: cnKnown.length > 0 ? formatNumber(cnCredits) : '—',
          sub: cnKnown.length === 0
            ? t('unified.summary.totalCreditsUnknown')
            : cnKnown.length < cnAccounts.length
              ? t('unified.summary.totalCreditsPartial', { known: cnKnown.length, total: cnAccounts.length })
              : t('unified.summary.totalCreditsSub'),
          accent: C.green,
        },
        {
          key: 'auto',
          label: t('unified.summary.auto'),
          value: cnAuto ? t('unified.autoCheckinOn') : t('unified.autoCheckinOff'),
          sub: cnAuto ? t('unified.summary.autoOn') : t('unified.summary.autoOff'),
          accent: cnAuto ? C.brand : C.gray,
        },
      ]

  const autoChecked = isGlobal ? globalAuto : cnAuto
  const autoDisabled = isGlobal ? Boolean(busy) || loading : cnAutoDisabled
  const autoOnChange = (checked: boolean) => {
    if (isGlobal) void runGlobalAction('settings', { autoCheckin: checked }, 'auto')
    else onHoistedAutoCheckinChange(checked)
  }

  // The header introduces the page; the daily auto check-in switch and its
  // description sit in their OWN row directly below, so label, status and hint
  // never compete with the title for width.
  const header = h(
    'div',
    { className: 'dswba-unified-head' },
    h(
      'div',
      {
        style: {
          width: 44, height: 44, borderRadius: 13, flex: '0 0 auto',
          background: 'linear-gradient(135deg, #2F7CF6 0%, #12B76A 100%)',
          color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 4px 14px rgba(47,124,246,.22)',
        },
      },
      h(CheckGlyph, { size: 27 }),
    ),
    h(
      'div',
      { className: 'dswba-unified-head-copy', style: { flex: '1 1 260px', minWidth: 0 } },
      h('div', { style: { fontSize: 18, fontWeight: 650, lineHeight: 1.35 } }, t('unified.headerTitle')),
      h('div', { style: { color: C.sub, fontSize: 13, lineHeight: 1.55, marginTop: 3 } }, t('unified.headerSubtitle')),
    ),
  )

  // One switch DOM shape for both regions: `dsm-workbuddy-pool-switchrow` +
  // `label.sw > input + span.sw-track`, identical to AccountPool's domestic switch.
  const switchRow = h(
    'div',
    { className: 'dswba-unified-head-switch dsm-workbuddy-pool-switchrow' },
    h('label', { className: 'sw' },
      h('input', {
        type: 'checkbox',
        checked: autoChecked,
        disabled: autoDisabled,
        'aria-label': t('unified.autoCheckinLabel'),
        onChange: (event: { currentTarget: { checked: boolean } }) => autoOnChange(event.currentTarget.checked),
      }),
      h('span', { className: 'sw-track' }),
    ),
    h('b', { className: 'dsm-workbuddy-pool-modebar-label' }, t('unified.autoCheckinLabel')),
    h('span', { className: 'dsm-workbuddy-pool-modebar-state' },
      autoChecked ? t('unified.autoCheckinOn') : t('unified.autoCheckinOff')),
    !isGlobal && cnAutoDirty
      ? h('span', { className: 'dsm-workbuddy-pool-dirty' }, t('unified.autoCheckinUnsaved'))
      : null,
    h('p', { className: 'dsm-workbuddy-pool-note dswba-unified-head-hint' },
      isGlobal ? t('unified.autoCheckinHintGlobal') : t('unified.autoCheckinHintCn')),
  )

  const summaryGrid = h(
    'div',
    { className: 'dswba-unified-summary', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 } },
    summaryCards.map(card =>
      h(
        'div',
        {
          key: card.key,
          className: 'dswba-unified-summary-card',
          style: { border: `1px solid ${C.border}`, borderRadius: 13, background: C.card, padding: '12px 14px', minWidth: 0 },
        },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: C.sub } },
          h('span', { style: { width: 6, height: 6, borderRadius: 999, background: card.accent, display: 'inline-block', flex: '0 0 auto' } }),
          h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, card.label),
        ),
        h('div', { style: { fontSize: 23, fontWeight: 680, lineHeight: 1.3, marginTop: 5, letterSpacing: '-0.01em' } }, card.value),
        h('div', { style: Object.assign({}, subStyle, { marginTop: 2 }) }, card.sub),
      ),
    ),
  )

  const allChecked = summary.total > 0 && summary.checkedIn === summary.total
  const globalCheckinDisabled = Boolean(busy) || loading || summary.total === 0 || allChecked
  const actionBar = h(
    'div',
    { className: 'dswba-unified-actions', style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
    isGlobal
      ? h(
          'button',
          {
            type: 'button',
            onClick: () => void runGlobalAction('checkin', {}, 'all'),
            disabled: globalCheckinDisabled,
            title: allChecked ? t('unified.action.checkinAllDone') : undefined,
            style: Object.assign({}, primaryButton, globalCheckinDisabled ? disabledStyle : {},
              allChecked ? { background: 'rgba(18,161,80,.14)', color: C.green, border: '1px solid rgba(18,161,80,.3)', opacity: 1, cursor: 'default' } : {}),
          },
          allChecked ? h(CheckGlyph, { size: 14 }) : h(BoltGlyph, { size: 14 }),
          busy === 'all' ? t('unified.action.checkinAllBusy') : allChecked ? t('unified.action.checkinAllDone') : t('unified.action.checkinAll'),
        )
      : null,
    h(
      'button',
      {
        type: 'button',
        onClick: () => { if (isGlobal) void runGlobalAction('refresh', {}, 'refresh'); else void refreshCn() },
        disabled: Boolean(busy) || loading || (isGlobal && summary.total === 0),
        style: Object.assign({}, secondaryButton, Boolean(busy) || loading || (isGlobal && summary.total === 0) ? disabledStyle : {}),
      },
      h(RefreshGlyph, { size: 14 }),
      busy === 'refresh' || busy === 'cn-refresh' ? t('unified.action.refreshBusy') : t('unified.action.refresh'),
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () => setShowSettings(value => !value),
        style: Object.assign({}, secondaryButton, { marginLeft: 'auto', color: C.sub }),
      },
      h(GearGlyph, { size: 14 }),
      showSettings ? t('unified.action.hideSettings') : t('unified.action.settings'),
    ),
  )

  const banner = error
    ? h('div', {
        role: 'alert',
        style: { border: '1px solid rgba(229,72,77,.3)', background: 'rgba(229,72,77,.1)', color: C.red, borderRadius: 10, padding: '9px 12px', fontSize: 13, lineHeight: 1.5 },
      }, error)
    : notice
      ? h('div', {
          role: 'status',
          style: { border: '1px solid rgba(18,161,80,.28)', background: 'rgba(18,161,80,.1)', color: C.green, borderRadius: 10, padding: '9px 12px', fontSize: 13, lineHeight: 1.5 },
        }, notice)
      : null

  const settingsFold = showSettings
    ? isGlobal
      ? h(
          'div',
          { className: 'dswba-unified-fold', style: Object.assign({}, cardStyle, { display: 'flex', flexDirection: 'column', gap: 12 }) },
          h('div', { style: { fontSize: 14, fontWeight: 600 } }, ct('settings.title')),
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
            h('div', { style: { fontSize: 13, fontWeight: 550, minWidth: 96 } }, ct('settings.hour')),
            h('select', {
              value: settings.checkinHour,
              disabled: Boolean(busy) || loading,
              onChange: (event: { currentTarget: { value: string } }) => void runGlobalAction('settings', { checkinHour: Number(event.currentTarget.value) }, 'hour'),
              style: selectStyle,
              'aria-label': ct('settings.hour'),
            }, Array.from({ length: 24 }, (_, hour) => h('option', { key: hour, value: hour }, `${pad2(hour)}:00`))),
            h('div', { style: Object.assign({}, subStyle, { flex: '1 1 240px' }) }, ct('settings.hourHint')),
          ),
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
            h('div', { style: { fontSize: 13, fontWeight: 550, minWidth: 96 } }, ct('settings.retry')),
            h('select', {
              value: settings.retryMinutes,
              disabled: Boolean(busy) || loading,
              onChange: (event: { currentTarget: { value: string } }) => void runGlobalAction('settings', { retryMinutes: Number(event.currentTarget.value) }, 'retry'),
              style: selectStyle,
              'aria-label': ct('settings.retry'),
            }, [10, 30, 60, 120].map(minutes =>
              h('option', { key: minutes, value: minutes }, ct('settings.minutes', { n: minutes })))),
            h('div', { style: Object.assign({}, subStyle, { flex: '1 1 240px' }) }, ct('settings.retryHint')),
          ),
          h(
            'div',
            { style: { display: 'flex', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' } },
            h('div', { style: { fontSize: 13, fontWeight: 550, minWidth: 96 } }, ct('settings.scope')),
            h('div', { style: { flex: '1 1 260px', minWidth: 0 } },
              h('div', { style: { fontSize: 13 } }, ct('settings.scopeValue', { count: summary.total })),
              h('div', { style: Object.assign({}, subStyle, { marginTop: 2 }) }, ct('settings.scopeHint'))),
          ),
          h(
            'div',
            { style: { display: 'flex', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' } },
            h('div', { style: { fontSize: 13, fontWeight: 550, minWidth: 96 } }, ct('settings.pluginOnly')),
            h('div', { style: Object.assign({}, subStyle, { flex: '1 1 240px' }) }, ct('settings.pluginOnlyHint')),
          ),
        )
      : h(
          'div',
          { className: 'dswba-unified-fold', style: Object.assign({}, cardStyle, { display: 'flex', flexDirection: 'column', gap: 8 }) },
          h('div', { style: { fontSize: 14, fontWeight: 600 } }, t('unified.cnSettings.title')),
          h('div', { style: subStyle }, t('unified.cnSettings.hint')),
          h('div', { style: { fontSize: 13 } }, today === undefined
            ? t('unified.cnSettings.noStatus')
            : t('unified.cnSettings.status', { done: today.done, total: today.total, pending: today.pending })),
          today === undefined || today.lastError === undefined
            ? null
            : h('div', { style: { color: C.red, fontSize: 12 } }, String(today.lastError)),
        )
    : null

  const accountRows = accounts.map((account: any, index: number) => {
    const cached = account.cached || {}
    const badge = badgeFor(account, ct)
    const initial = String(account.name || '?').trim().slice(0, 1).toUpperCase() || '?'
    const checked = cached.todayCheckedIn === true
    const isBusy = busy === account.id || busy === 'all'
    const hasAvailableCredits = typeof cached.availableCredits === 'number' && Number.isFinite(cached.availableCredits)
    const meta = hasAvailableCredits
      ? ct('row.meta', { total: formatNumber(cached.availableCredits), streak: cached.streakDays || 0, cumulative: cached.cumulativeDays || 0 })
      : ct('row.metaNoCredits', { streak: cached.streakDays || 0, cumulative: cached.cumulativeDays || 0 })
    const expiry = account.expiresAtMs > 0
      ? account.needsRelogin ? ct('row.expired') : ct('row.expires', { date: formatDate(account.expiresAtMs) })
      : ''
    const message = account.needsRelogin ? '' : cached.lastError && !checked ? String(cached.lastError) : ''
    return h(
      'div',
      {
        key: account.id,
        style: {
          display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 14px',
          borderTop: index === 0 ? 'none' : `1px solid ${C.borderSoft}`,
        },
      },
      h('div', {
        style: {
          width: 36, height: 36, borderRadius: 11, flex: '0 0 auto',
          background: checked ? 'rgba(18,161,80,.14)' : 'rgba(47,124,246,.14)',
          color: checked ? C.green : C.brand, display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 14, fontWeight: 650,
        },
      }, initial),
      h('div', { style: { flex: '1 1 210px', minWidth: 0 } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
          h('div', {
            style: { fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' },
            title: account.name,
          }, account.name),
          h('span', {
            style: { fontSize: 11, color: C.sub, border: `1px solid ${C.borderSoft}`, borderRadius: 999, padding: '1px 7px', lineHeight: 1.6, whiteSpace: 'nowrap' },
          }, ownerLabel(account.owner, ct)),
        ),
        h('div', { style: Object.assign({}, subStyle, { marginTop: 3 }) }, `${meta}${expiry ? ` · ${expiry}` : ''}`),
        message ? h('div', { style: { color: C.red, fontSize: 12, lineHeight: 1.5, marginTop: 3, wordBreak: 'break-word' } }, message) : null,
      ),
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginLeft: 'auto' } },
        h('span', {
          style: {
            fontSize: 12, fontWeight: 550, color: badge.color, background: badge.bg,
            border: `1px solid ${badge.border}`, borderRadius: 999, padding: '4px 10px', lineHeight: 1.4, whiteSpace: 'nowrap',
          },
        }, badge.label),
        account.needsRelogin ? null : h(
          'button',
          {
            type: 'button',
            onClick: () => void runGlobalAction('checkin', { accountId: account.id }, account.id),
            disabled: Boolean(busy) || loading || checked || cached.active === false,
            style: Object.assign({}, secondaryButton, { padding: '6px 11px', fontSize: 12.5 },
              Boolean(busy) || loading || checked || cached.active === false ? disabledStyle : {}),
          },
          isBusy ? ct('row.checking') : checked ? ct('row.checked') : ct('row.checkin'),
        ),
      ),
    )
  })

  const globalAccountsCard = h(
    'div',
    { className: 'dswba-unified-accounts', style: Object.assign({}, cardStyle, { padding: 0, overflow: 'hidden' }) },
    h('div', {
      style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', padding: '12px 14px' },
    },
      h('div', null,
        h('div', { style: { fontSize: 14, fontWeight: 600 } }, `${ct('accounts.title')} · ${ct('accounts.count', { count: summary.total })}`),
        h('div', { style: Object.assign({}, subStyle, { marginTop: 2 }) }, ct('accounts.source'))),
      source.readErrors > 0 ? h('span', { style: { fontSize: 12, color: C.amber } }, `读取异常 ${source.readErrors} 个文件`) : null,
    ),
    loading && !checkinState
      ? h('div', { style: { padding: '20px 14px', color: C.sub, fontSize: 13, borderTop: `1px solid ${C.borderSoft}` } }, ct('accounts.loading'))
      : accounts.length === 0
        ? h('div', {
            style: { padding: '24px 18px', borderTop: `1px solid ${C.borderSoft}`, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 6 },
          },
            h('div', {
              style: { width: 38, height: 38, borderRadius: 12, background: 'rgba(47,124,246,.12)', color: C.brand, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
            }, h(CheckGlyph, { size: 22 })),
            h('div', { style: { fontSize: 14, fontWeight: 600 } }, ct('accounts.empty')),
            h('div', { style: Object.assign({}, subStyle, { maxWidth: 460 }) }, ct('accounts.emptyHint')),
          )
        : h('div', { style: { borderTop: `1px solid ${C.borderSoft}` } }, accountRows),
  )

  const globalHistoryCard = h(
    'div',
    { className: 'dswba-unified-history', style: cardStyle },
    h('div', { style: { fontSize: 14, fontWeight: 600, marginBottom: 8 } }, ct('history.title')),
    history.length === 0
      ? h('div', { style: subStyle }, ct('history.empty'))
      : h('div', { style: { display: 'flex', flexDirection: 'column' } },
          history.slice(0, 8).map((item: any, index: number) => {
            const s = item.summary || {}
            return h('div', {
              key: `${item.atMs || index}-${index}`,
              style: {
                display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '7px 0',
                borderTop: index === 0 ? 'none' : `1px solid ${C.borderSoft}`, fontSize: 12.5,
              },
            },
              h('span', { style: { color: C.sub, minWidth: 84, fontVariantNumeric: 'tabular-nums' } }, formatDateTime(item.atMs)),
              h('span', {
                style: { fontSize: 11, color: C.brand, background: 'rgba(47,124,246,.12)', borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' },
              }, triggerLabel(item.trigger, ct)),
              h('span', { style: { flex: '1 1 220px', minWidth: 0, color: s.failed > 0 ? C.red : 'inherit' } },
                ct('history.line', {
                  claimed: s.claimed || 0, already: s.already || 0, failed: s.failed || 0,
                  gained: formatNumber(s.creditsGained || 0),
                })),
            )
          }),
        ),
  )

  const footer = h(
    'div',
    { style: { display: 'flex', alignItems: 'flex-start', gap: 7, color: C.sub, fontSize: 12, lineHeight: 1.55, padding: '0 2px' } },
    h('span', { style: { flex: '0 0 auto', marginTop: 2 } }, h(LockGlyph, { size: 13 })),
    h('span', null, ct('footer.note')),
  )

  // Only plugin OAuth credentials are writable on the international side. Keep
  // the 3-step guide visible with or without existing plugin accounts so the
  // user can always add/switch accounts (dedup, older logins kept); reuse the
  // existing OAuthSignIn flow (same /oauth start|poll, addOAuthAccount).
  const oauthGuide = isGlobal && checkinState
    ? h(
        'div',
        { className: 'dswba-unified-oauth-guide', style: Object.assign({}, cardStyle, { display: 'flex', flexDirection: 'column', gap: 8 }) },
        h('div', { style: { fontSize: 14, fontWeight: 600 } }, t('unified.oauthGuideTitle')),
        h('ol', { style: { margin: 0, paddingLeft: 20, color: C.sub, fontSize: 12.5, lineHeight: 1.6 } },
          h('li', null, t('unified.oauthGuideStep1')),
          h('li', null, t('unified.oauthGuideStep2')),
          h('li', null, t('unified.oauthGuideStep3')),
        ),
        h(OAuthSignIn, { t, region: 'global', onAdded: () => { void loadCheckin(true) } }),
      )
    : null

  return h(
    'div',
    {
      className: 'dswba-unified-settings',
      style: { display: 'flex', flexDirection: 'column', gap: 12, color: 'inherit', width: '100%', boxSizing: 'border-box', paddingBottom: 8 },
    },
    header,
    switchRow,
    summaryGrid,
    actionBar,
    banner,
    settingsFold,
    h(
      'div',
      { className: 'dswba-unified-workbuddy' },
      h(WorkBuddyCard, {
        t,
        surface: surface ?? 'settings',
        ...settingsScope === undefined ? {} : { settingsScope },
        autoCheckinHoisted: true,
        onAutoCheckinDraft,
        onAutoCheckinDraftControl,
        onRegionChange,
        onUsageSnapshot,
      }),
    ),
    isGlobal && checkinState ? globalAccountsCard : null,
    oauthGuide,
    isGlobal && checkinState ? globalHistoryCard : null,
    isGlobal && checkinState ? footer : null,
  )
}
