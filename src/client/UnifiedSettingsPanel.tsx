/**
 * The single Settings page for this plugin — one check-in-style UI for both
 * domestic (cn) and international (global) regions.
 *
 * Both regions are driven by the SAME check-in engine through
 * `/plugins/dsh-workbuddy-account/global-checkin/*?region=cn|global`.
 *
 * What is SHARED between the two regions (one copy on the page, one change
 * applies to both):
 *   - the daily auto check-in switch row;
 *   - the four summary cards (combined totals with a per-region breakdown);
 *   - the "refresh status" button (refreshes both regions in one click);
 *   - the "通用设置" (general settings) block: target hour, retry interval,
 *     account scope — identical settings merged into one place lower on the page.
 *
 * What stays PER REGION (selected with the region tabs):
 *   - the account list, check-in history and "check in all now" action.
 *
 * The 1→2→3 OAuth guide and embedded OAuthSignIn are ALWAYS visible, so the
 * user can add or switch plugin OAuth accounts at any time; sessions are saved
 * with deduplication and older logins are kept.
 *
 * @module dsh-workbuddy-account/client/UnifiedSettingsPanel
 */

import { Fragment, createElement as h, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { WorkBuddyCardInjected } from './WorkBuddyCard.tsx'
import { WorkBuddyCard } from './WorkBuddyCard.tsx'
import { OAuthSignIn } from './OAuthSignIn.tsx'
import {
  API, C, BoltGlyph, CheckGlyph, LockGlyph, RefreshGlyph,
  badgeFor, cardStyle, disabledStyle, formatDate, formatDateTime,
  formatNext, formatNumber, makeTranslator, ownerLabel, pad2, primaryButton,
  secondaryButton, selectStyle, subStyle, triggerLabel,
} from './GlobalCheckinPanel.tsx'
import type { WorkBuddyWebRegion } from '../status-paths.ts'
import { resolveRequestUrl } from './request-url.ts'

export type UnifiedSettingsPanelProps = WorkBuddyCardInjected & {
  /** Translator bound to the check-in locale namespace. */
  checkinT: (key: string, params?: Record<string, unknown>) => string
  surface?: 'settings'
}

const React = { createElement: h, Fragment }

type RegionState = any

function resolveUrl(path: string): string {
  return resolveRequestUrl(`/${String(path).replace(/^\/+/, '')}`)
}

function withRegion(path: string, region: WorkBuddyWebRegion): string {
  return `${path}?region=${region}`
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

const EMPTY_SUMMARY = {
  total: 0, checkedIn: 0, pending: 0, failed: 0, todayCredits: 0,
  availableCredits: 0, availableCreditsKnown: 0,
}

export function UnifiedSettingsPanel(props: UnifiedSettingsPanelProps) {
  const { t, checkinT, settingsScope, surface } = props
  const ct = useMemo(() => {
    const raw = makeTranslator(checkinT) as (key: string, params?: Record<string, unknown>) => string
    return (key: string, params?: Record<string, unknown>): string =>
      params === undefined ? raw(key, {}) : raw(key, params)
  }, [checkinT])
  const [region, setRegion] = useState<WorkBuddyWebRegion>('cn')
  const [states, setStates] = useState<{ cn?: RegionState, global?: RegionState }>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const regionRef = useRef(region)
  useEffect(() => { regionRef.current = region }, [region])

  const loadCheckin = useCallback(async (silent: boolean) => {
    if (!silent) setLoading(true)
    try {
      const [cn, global] = await Promise.all([
        request(withRegion(API.state, 'cn'), { method: 'GET' }).catch(() => undefined),
        request(withRegion(API.state, 'global'), { method: 'GET' }).catch(() => undefined),
      ])
      if ((cn && cn.plugin) || (global && global.plugin)) {
        setStates(previous => ({
          cn: cn && cn.plugin ? cn : previous.cn,
          global: global && global.plugin ? global : previous.global,
        }))
        setError('')
      } else if (!silent) {
        setError(t('unified.error.load', { msg: 'unavailable' }))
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

  const runAction = useCallback(
    async (kind: 'checkin' | 'refresh' | 'settings', payload: Record<string, unknown>, busyKey: string) => {
      if (busy) return
      setBusy(busyKey)
      setError('')
      setNotice('')
      const currentRegion = regionRef.current
      try {
        if (kind === 'refresh') {
          // One refresh click refreshes BOTH regions.
          const results = await Promise.all([
            request(withRegion(API.refresh, 'cn'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
            request(withRegion(API.refresh, 'global'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
          ])
          let ok = 0
          let failed = 0
          for (const body of results) {
            const s = (body && body.run && body.run.summary) || {}
            ok += Number(s.ok) || 0
            failed += Number(s.failed) || 0
          }
          setNotice(t('unified.notice.refreshDone', { ok, failed }))
        } else if (kind === 'checkin') {
          const body = await request(withRegion(API.checkin, currentRegion), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload ?? {}),
          })
          const s = (body && body.run && body.run.summary) || {}
          setNotice(t('unified.notice.checkinDone', {
            claimed: s.claimed || 0,
            already: s.already || 0,
            failed: s.failed || 0,
            gained: formatNumber(s.creditsGained || 0),
          }))
        } else {
          // Settings are shared: the host applies the patch to BOTH engines.
          await request(withRegion(API.settings, currentRegion), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload ?? {}),
          })
          setNotice(t('unified.notice.settingsSaved'))
        }
        await loadCheckin(true)
      } catch (err: unknown) {
        const e = err as Error & { status?: number }
        if (e.status === 409) setNotice(t('unified.notice.busy'))
        else setError(t('unified.error.action', { msg: e.message || String(e) }))
      } finally {
        setBusy('')
      }
    },
    [busy, loadCheckin, t],
  )

  const onRegionChange = useCallback((next: WorkBuddyWebRegion) => {
    setRegion(previous => previous === next ? previous : next)
  }, [])

  const cnState: RegionState = states.cn
  const globalState: RegionState = states.global
  const checkinState: RegionState = states[region] ?? states.cn ?? states.global
  const stateRegion: WorkBuddyWebRegion = region

  const settings = (checkinState && checkinState.settings) || { autoCheckin: true, checkinHour: 8, retryMinutes: 30 }
  const accounts = (checkinState && checkinState.accounts) || []
  const history = (checkinState && checkinState.history) || []
  const nowMs = (checkinState && checkinState.serverNowMs) || Date.now()
  const source = (checkinState && checkinState.source) || { exists: false, readErrors: 0 }
  const auto = settings.autoCheckin === true

  const cnSummary = (cnState && cnState.summary) || EMPTY_SUMMARY
  const globalSummary = (globalState && globalState.summary) || EMPTY_SUMMARY
  const summary = {
    total: (Number(cnSummary.total) || 0) + (Number(globalSummary.total) || 0),
    checkedIn: (Number(cnSummary.checkedIn) || 0) + (Number(globalSummary.checkedIn) || 0),
    pending: (Number(cnSummary.pending) || 0) + (Number(globalSummary.pending) || 0),
    failed: (Number(cnSummary.failed) || 0) + (Number(globalSummary.failed) || 0),
    todayCredits: (Number(cnSummary.todayCredits) || 0) + (Number(globalSummary.todayCredits) || 0),
    availableCredits: (Number(cnSummary.availableCredits) || 0) + (Number(globalSummary.availableCredits) || 0),
    availableCreditsKnown: (Number(cnSummary.availableCreditsKnown) || 0) + (Number(globalSummary.availableCreditsKnown) || 0),
  }
  const availableKnown = summary.availableCreditsKnown
  const hasAvailable = availableKnown > 0
  const cnAvailable = (Number(cnSummary.availableCreditsKnown) || 0) > 0 ? formatNumber(cnSummary.availableCredits) : '—'
  const globalAvailable = (Number(globalSummary.availableCreditsKnown) || 0) > 0 ? formatNumber(globalSummary.availableCredits) : '—'
  const nextRuns = [cnState?.scheduler?.nextRunAtMs, globalState?.scheduler?.nextRunAtMs]
    .filter((value): value is number => typeof value === 'number' && value > 0)
  const earliestNextRun = nextRuns.length > 0 ? Math.min(...nextRuns) : undefined

  // Identical 4 shared cards for both regions, combined with a per-region breakdown.
  const summaryCards = [
    {
      key: 'checked',
      label: t('unified.summary.checked'),
      value: `${summary.checkedIn}/${summary.total}`,
      sub: `${t('unified.summary.checkedBreakdown', {
        cn: `${cnSummary.checkedIn}/${cnSummary.total}`,
        global: `${globalSummary.checkedIn}/${globalSummary.total}`,
      })} · ${t('unified.summary.checkedSub', { pending: summary.pending, failed: summary.failed })}`,
      accent: summary.total > 0 && summary.checkedIn === summary.total ? C.green : C.brand,
    },
    {
      key: 'today',
      label: t('unified.summary.todayCredits'),
      value: `+${formatNumber(summary.todayCredits)}`,
      sub: t('unified.summary.todayCreditsBreakdown', {
        cn: formatNumber(cnSummary.todayCredits),
        global: formatNumber(globalSummary.todayCredits),
      }),
      accent: C.amber,
    },
    {
      key: 'total',
      label: t('unified.summary.totalCredits'),
      value: hasAvailable ? formatNumber(summary.availableCredits) : '—',
      sub: hasAvailable
        ? t('unified.summary.totalCreditsBreakdown', { cn: cnAvailable, global: globalAvailable })
        : ct('summary.totalCreditsUnknown'),
      accent: C.green,
    },
    {
      key: 'auto',
      label: t('unified.summary.auto'),
      value: auto ? t('unified.autoCheckinOn') : t('unified.autoCheckinOff'),
      sub: auto
        ? t('unified.summary.autoNextSub', {
            next: formatNext(earliestNextRun, nowMs, ct),
            hour: pad2(settings.checkinHour),
          })
        : t('unified.summary.autoOff'),
      accent: auto ? C.brand : C.gray,
    },
  ]

  const autoDisabled = Boolean(busy) || loading
  const header = h(
    'div',
    { className: 'dswba-unified-head' },
    h(
      'div',
      {
        style: {
          width: 40, height: 40, borderRadius: 12, flex: '0 0 auto',
          background: 'linear-gradient(135deg, #2F7CF6 0%, #12B76A 100%)',
          color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 4px 14px rgba(47,124,246,.22)',
        },
      },
      h(CheckGlyph, { size: 24 }),
    ),
    h(
      'div',
      { className: 'dswba-unified-head-copy', style: { flex: '1 1 260px', minWidth: 0 } },
      h('div', { style: { fontSize: 17, fontWeight: 650, lineHeight: 1.35 } }, t('unified.headerTitle')),
      h('div', { style: { color: C.sub, fontSize: 12.5, lineHeight: 1.5, marginTop: 2 } }, t('unified.headerSubtitle')),
    ),
  )

  // The switch row keeps ONLY the switch, its state and description; refresh
  // and the shared settings moved to their own places (see below).
  const switchRow = h(
    'div',
    { className: 'dswba-unified-head-switch dsm-workbuddy-pool-switchrow' },
    h('label', { className: 'sw' },
      h('input', {
        type: 'checkbox',
        checked: auto,
        disabled: autoDisabled,
        'aria-label': t('unified.autoCheckinLabel'),
        onChange: (event: { currentTarget: { checked: boolean } }) =>
          void runAction('settings', { autoCheckin: event.currentTarget.checked }, 'auto'),
      }),
      h('span', { className: 'sw-track' }),
    ),
    h('b', { className: 'dsm-workbuddy-pool-modebar-label' }, t('unified.autoCheckinLabel')),
    h('span', { className: 'dsm-workbuddy-pool-modebar-state' },
      auto ? t('unified.autoCheckinOn') : t('unified.autoCheckinOff')),
    h('p', { className: 'dsm-workbuddy-pool-note dswba-unified-head-hint' }, t('unified.autoCheckinHintGlobal')),
  )

  const summaryGrid = h(
    'div',
    { className: 'dswba-unified-summary', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 } },
    summaryCards.map(card =>
      h(
        'div',
        {
          key: card.key,
          className: 'dswba-unified-summary-card',
          style: { border: `1px solid ${C.border}`, borderRadius: 12, background: C.card, padding: '10px 12px', minWidth: 0 },
        },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: C.sub } },
          h('span', { style: { width: 6, height: 6, borderRadius: 999, background: card.accent, display: 'inline-block', flex: '0 0 auto' } }),
          h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, card.label),
        ),
        h('div', { style: { fontSize: 21, fontWeight: 680, lineHeight: 1.3, marginTop: 4, letterSpacing: '-0.01em' } }, card.value),
        h('div', { style: Object.assign({}, subStyle, { marginTop: 2 }) }, card.sub),
      ),
    ),
  )

  // "Check in all now" acts on the SELECTED region; "Refresh status" is shared
  // and refreshes both regions in one click.
  const regionSummary = (checkinState && checkinState.summary) || EMPTY_SUMMARY
  const allChecked = regionSummary.total > 0 && regionSummary.checkedIn === regionSummary.total
  const checkinDisabled = Boolean(busy) || loading || regionSummary.total === 0 || allChecked
  const refreshDisabled = Boolean(busy) || loading || summary.total === 0
  const actionBar = h(
    'div',
    { className: 'dswba-unified-actions', style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
    h(
      'button',
      {
        type: 'button',
        onClick: () => void runAction('checkin', {}, 'all'),
        disabled: checkinDisabled,
        title: allChecked ? t('unified.action.checkinAllDone') : undefined,
        style: Object.assign({}, primaryButton, checkinDisabled ? disabledStyle : {},
          allChecked ? { background: 'rgba(18,161,80,.14)', color: C.green, border: '1px solid rgba(18,161,80,.3)', opacity: 1, cursor: 'default' } : {}),
      },
      allChecked ? h(CheckGlyph, { size: 14 }) : h(BoltGlyph, { size: 14 }),
      busy === 'all' ? t('unified.action.checkinAllBusy') : allChecked ? t('unified.action.checkinAllDone') : t('unified.action.checkinAll'),
    ),
    h(
      'button',
      {
        type: 'button',
        onClick: () => void runAction('refresh', {}, 'refresh'),
        disabled: refreshDisabled,
        title: t('unified.action.refreshBothHint'),
        style: Object.assign({}, secondaryButton, refreshDisabled ? disabledStyle : {}),
      },
      h(RefreshGlyph, { size: 14 }),
      busy === 'refresh' ? t('unified.action.refreshBusy') : t('unified.action.refresh'),
    ),
  )

  const banner = error
    ? h('div', {
        role: 'alert',
        style: { border: '1px solid rgba(229,72,77,.3)', background: 'rgba(229,72,77,.1)', color: C.red, borderRadius: 10, padding: '8px 11px', fontSize: 13, lineHeight: 1.5 },
      }, error)
    : notice
      ? h('div', {
          role: 'status',
          style: { border: '1px solid rgba(18,161,80,.28)', background: 'rgba(18,161,80,.1)', color: C.green, borderRadius: 10, padding: '8px 11px', fontSize: 13, lineHeight: 1.5 },
        }, notice)
      : null

  // General settings: identical settings merged into ONE block shared by both
  // regions, placed lower on the page. Changing anything applies to both engines.
  const generalSettings = h(
    'div',
    { className: 'dswba-unified-general', style: Object.assign({}, cardStyle, { display: 'flex', flexDirection: 'column', gap: 8 }) },
    h(
      'div',
      { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
      h('div', { style: { fontSize: 14, fontWeight: 600 } }, t('unified.general.title')),
      h('div', { style: Object.assign({}, subStyle, { fontSize: 12 }) }, t('unified.general.shared')),
    ),
    h(
      'div',
      { style: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } },
      h('div', { style: { fontSize: 13, fontWeight: 550, minWidth: 96 } }, ct('settings.hour')),
      h('select', {
        value: settings.checkinHour,
        disabled: Boolean(busy) || loading,
        onChange: (event: { currentTarget: { value: string } }) => void runAction('settings', { checkinHour: Number(event.currentTarget.value) }, 'hour'),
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
        onChange: (event: { currentTarget: { value: string } }) => void runAction('settings', { retryMinutes: Number(event.currentTarget.value) }, 'retry'),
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
          display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 12px',
          borderTop: index === 0 ? 'none' : `1px solid ${C.borderSoft}`,
        },
      },
      h('div', {
        style: {
          width: 32, height: 32, borderRadius: 10, flex: '0 0 auto',
          background: checked ? 'rgba(18,161,80,.14)' : 'rgba(47,124,246,.14)',
          color: checked ? C.green : C.brand, display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 13, fontWeight: 650,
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
        h('div', { style: Object.assign({}, subStyle, { marginTop: 2 }) }, `${meta}${expiry ? ` · ${expiry}` : ''}`),
        message ? h('div', { style: { color: C.red, fontSize: 12, lineHeight: 1.5, marginTop: 2, wordBreak: 'break-word' } }, message) : null,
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
            onClick: () => void runAction('checkin', { accountId: account.id }, account.id),
            disabled: Boolean(busy) || loading || checked || cached.active === false,
            style: Object.assign({}, secondaryButton, { padding: '5px 10px', fontSize: 12.5 },
              Boolean(busy) || loading || checked || cached.active === false ? disabledStyle : {}),
          },
          isBusy ? ct('row.checking') : checked ? ct('row.checked') : ct('row.checkin'),
        ),
      ),
    )
  })

  const accountsCard = h(
    'div',
    { className: 'dswba-unified-accounts', style: Object.assign({}, cardStyle, { padding: 0, overflow: 'hidden' }) },
    h('div', {
      style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', padding: '10px 12px' },
    },
      h('div', null,
        h('div', { style: { fontSize: 14, fontWeight: 600 } }, `${ct('accounts.title')} · ${ct('accounts.count', { count: regionSummary.total })}`),
        h('div', { style: Object.assign({}, subStyle, { marginTop: 2 }) }, ct('accounts.source'))),
      source.readErrors > 0 ? h('span', { style: { fontSize: 12, color: C.amber } }, `读取异常 ${source.readErrors} 个文件`) : null,
    ),
    loading && !checkinState
      ? h('div', { style: { padding: '16px 12px', color: C.sub, fontSize: 13, borderTop: `1px solid ${C.borderSoft}` } }, ct('accounts.loading'))
      : accounts.length === 0
        ? h('div', {
            style: { padding: '18px 14px', borderTop: `1px solid ${C.borderSoft}`, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 6 },
          },
            h('div', {
              style: { width: 34, height: 34, borderRadius: 11, background: 'rgba(47,124,246,.12)', color: C.brand, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
            }, h(CheckGlyph, { size: 20 })),
            h('div', { style: { fontSize: 14, fontWeight: 600 } }, ct('accounts.empty')),
            h('div', { style: Object.assign({}, subStyle, { maxWidth: 460 }) }, ct('accounts.emptyHint')),
          )
        : h('div', { style: { borderTop: `1px solid ${C.borderSoft}` } }, accountRows),
  )

  const historyCard = h(
    'div',
    { className: 'dswba-unified-history', style: Object.assign({}, cardStyle, { padding: '10px 12px' }) },
    h('div', { style: { fontSize: 14, fontWeight: 600, marginBottom: 6 } }, ct('history.title')),
    history.length === 0
      ? h('div', { style: subStyle }, ct('history.empty'))
      : h('div', { style: { display: 'flex', flexDirection: 'column' } },
          history.slice(0, 8).map((item: any, index: number) => {
            const s = item.summary || {}
            return h('div', {
              key: `${item.atMs || index}-${index}`,
              style: {
                display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '6px 0',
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

  // Always visible on BOTH regions: step 1→2→3 OAuth guide + existing sign-in
  // flow so the user can add/switch plugin OAuth accounts at any time.
  const oauthGuide = checkinState
    ? h(
        'div',
        { className: 'dswba-unified-oauth-guide', style: Object.assign({}, cardStyle, { display: 'flex', flexDirection: 'column', gap: 6 }) },
        h('div', { style: { fontSize: 14, fontWeight: 600 } }, t('unified.oauthGuideTitle')),
        h('ol', { style: { margin: 0, paddingLeft: 20, color: C.sub, fontSize: 12.5, lineHeight: 1.55 } },
          h('li', null, t('unified.oauthGuideStep1')),
          h('li', null, t('unified.oauthGuideStep2')),
          h('li', null, t('unified.oauthGuideStep3')),
        ),
        h(OAuthSignIn, { t, region: stateRegion, onAdded: () => { void loadCheckin(true) } }),
      )
    : null

  return h(
    'div',
    {
      className: 'dswba-unified-settings',
      style: { display: 'flex', flexDirection: 'column', gap: 8, color: 'inherit', width: '100%', boxSizing: 'border-box', paddingBottom: 8 },
    },
    header,
    switchRow,
    summaryGrid,
    actionBar,
    banner,
    h(
      'div',
      { className: 'dswba-unified-workbuddy' },
      h(WorkBuddyCard, {
        t,
        surface: surface ?? 'settings',
        ...settingsScope === undefined ? {} : { settingsScope },
        autoCheckinHoisted: true,
        onRegionChange,
      }),
    ),
    checkinState ? accountsCard : null,
    checkinState ? historyCard : null,
    generalSettings,
    oauthGuide,
    checkinState ? footer : null,
  )
}
