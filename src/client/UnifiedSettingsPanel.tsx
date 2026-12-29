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
 *   - the shared area below all five section panels: the 网页登录/导出导入 row;
 *   - a separate big card holding the "通用设置" card (shared keys only) and
 *     the "分区设置" card (region-scoped keys with 国内版 / 国际版 labels);
 *   - the one merged 活动记录 card above 签到记录, both outside the big cards.
 *   - the "可用积分合计" total auto-refreshes from `/usage` credits read and
 *     a pollIntervalMs-throttled backstop, without pressing 「刷新状态」.
 *
 * What stays PER REGION (selected with the region tabs):
 *   - the account list and pool controls (check-in history itself is ONE merged
 *     card below, combining both regions).
 *
 * Sign-in lives in the account pool's account tools (OAuthSignIn), which stay
 * available in both signed-in and signed-out states; sessions are saved with
 * deduplication and older logins are kept.
 *
 * @module dsh-workbuddy-account/client/UnifiedSettingsPanel
 */

import { Fragment, createElement as h, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { WorkBuddyCardInjected } from './WorkBuddyCard.tsx'
import { WorkBuddyCard } from './WorkBuddyCard.tsx'
import { renderLog, usePoolLog } from './AccountPool.tsx'
import { GeneralSettings } from './GeneralSettings.tsx'
import { RegionalSettings } from './RegionalSettings.tsx'
import { SingleRegionSettings } from './SingleRegionSettings.tsx'
import { DescriptionTooltips } from './DescriptionTooltips.tsx'
import { HoverCard, InfoButton } from './HoverCard.tsx'
import {
  API, C, CheckGlyph, LockGlyph,
  cardStyle, disabledStyle, formatDateTime,
  formatNext, formatNumber, makeTranslator, pad2, primaryButton,
  secondaryButton, subStyle, triggerLabel,
} from './GlobalCheckinPanel.tsx'
import {
  WORKBUDDY_GITHUB_URL, WORKBUDDY_REGIONS, WORKBUDDY_USAGE_PATH,
  WORKBUDDY_DEFAULT_POLL_INTERVAL_MS, WORKBUDDY_POLL_INTERVALS_MS,
  type WorkBuddyWebRegion, type WorkBuddyWebUsage,
} from '../status-paths.ts'
import { resolveRequestUrl } from './request-url.ts'
import { WORKBUDDY_ACCOUNT_VERSION } from '../version.ts'

export type UnifiedSettingsPanelProps = WorkBuddyCardInjected & {
  /** Translator bound to the check-in locale namespace. */
  checkinT: (key: string, params?: Record<string, unknown>) => string
  surface?: 'settings'
}

const React = { createElement: h, Fragment }

/** Six matching 14px linear icons for the action row (same 1.8 stroke, currentColor). */
function ActionIcon({ kind }: { kind: 'checkin' | 'done' | 'refresh' | 'redeem' | 'activate' | 'test' | 'rescan' }) {
  const paths: Record<string, string[]> = {
    checkin: ['M13 2.5 4.8 13.2h5.4L11.2 21.5l8.2-10.7h-5.4L13 2.5z'],
    done: ['M4 12.5l5 5L20 6.5'],
    refresh: ['M19.5 8.5A8 8 0 1 0 20 14.5', 'M19.5 3.5v5h-5'],
    redeem: [
      'M4 11h16v9.5H4z', 'M3 7.5h18v3.5H3z', 'M12 7.5v13',
      'M12 7.5c-2.6 0-4.5-1.2-4.5-2.9C7.5 3.3 8.7 2.6 10 2.8c1.2.2 2 1.8 2 4.7z',
      'M12 7.5c2.6 0 4.5-1.2 4.5-2.9 0-1.3-1.2-2-2.5-1.8-1.2.2-2 1.8-2 4.7z',
    ],
    activate: ['M12 2.8l2.7 6.1 6.6.7-4.9 4.4 1.4 6.5L12 17.2l-5.8 3.3 1.4-6.5-4.9-4.4 6.6-.7L12 2.8z'],
    test: ['M9.5 3h5', 'M10.5 3v6l-5.6 9.3A1.6 1.6 0 0 0 6.3 21h11.4a1.6 1.6 0 0 0 1.4-2.7L13.5 9V3', 'M8 15h8'],
    rescan: ['M21 11a9 9 0 1 1-2.8-6.5', 'M21 3.5V9h-5.5', 'M8.5 12.5h.01M15.5 12.5h.01'],
  }
  return h('svg', {
    width: 14, height: 14, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true',
    className: `dswba-action-icon dswba-action-icon-${kind}`, style: { flex: '0 0 auto' },
  }, ...(paths[kind] ?? []).map((d, i) => h('path', {
    key: i, d, stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
  })))
}

type RegionState = any

function resolveUrl(path: string): string {
  return resolveRequestUrl(`/${String(path).replace(/^\/+/, '')}`)
}

function withRegion(path: string, region: WorkBuddyWebRegion | 'all'): string {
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

/**
 * Credit balances `/usage` already read from the SAME upstream billing route
 * as `global-checkin`'s `readBalance`. Forwarding them to the check-in engine
 * keeps 「可用积分合计」 fresh with ZERO extra upstream requests.
 *
 * Absent `credits` means the balance was not measured — never coerce to 0.
 */
function observedCreditsOf(usage: WorkBuddyWebUsage | undefined): { accountId: string, availableCredits: number }[] {
  if (usage === undefined || usage.status !== 'signed-in') return []
  const byAccount = new Map<string, number>()
  for (const row of usage.pool?.accounts ?? []) {
    if (typeof row.credits === 'number' && Number.isFinite(row.credits)) {
      byAccount.set(row.accountId, row.credits)
    }
  }
  // The selected account's `credits` is the live read of this document;
  // prefer it over a possibly older cached pool measurement.
  if (usage.credits !== undefined && Number.isFinite(usage.credits.total)) {
    byAccount.set(usage.accountId, usage.credits.total)
  }
  return Array.from(byAccount, ([accountId, availableCredits]) => ({ accountId, availableCredits }))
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
  const [usageByRegion, setUsageByRegion] = useState<Partial<Record<WorkBuddyWebRegion, WorkBuddyWebUsage>>>({})
  const [batchControl, setBatchControl] = useState<{ run: (action: 'growth-redeem' | 'growth-activity' | 'test', scopeAll?: boolean) => void, busy: string | undefined, hasMembers: boolean } | undefined>(undefined)
  const [rescanControl, setRescanControl] = useState<{ run: () => void, busy: boolean } | undefined>(undefined)
  const onUsageSnapshot = useCallback((usage: WorkBuddyWebUsage | undefined) => {
    if (usage !== undefined) setUsageByRegion(previous => ({ ...previous, [regionRef.current]: usage }))
  }, [])
  // The check-in summary's `availableCredits` lives in the check-in engine's
  // persisted cache, which used to move only on manual 「刷新状态」 or a daily
  // check-in. `/usage` (and its pollIntervalMs cadence) already reads the same
  // upstream billing figures, so feed those into the engine and let the 15s
  // `/state` poll pick them up — no extra upstream call for the active region.
  const pollIntervalMs = (() => {
    const raw = usageByRegion.cn && 'pollIntervalMs' in usageByRegion.cn
      ? usageByRegion.cn.pollIntervalMs
      : usageByRegion.global && 'pollIntervalMs' in usageByRegion.global
        ? usageByRegion.global.pollIntervalMs
        : undefined
    return typeof raw === 'number' && WORKBUDDY_POLL_INTERVALS_MS.includes(raw)
      ? raw : WORKBUDDY_DEFAULT_POLL_INTERVAL_MS
  })()
  const lastPostedBalance = useRef(new Map<string, number>())
  useEffect(() => {
    for (const target of WORKBUDDY_REGIONS) {
      const entries = observedCreditsOf(usageByRegion[target])
      if (entries.length === 0) continue
      const changed = entries.filter(entry =>
        lastPostedBalance.current.get(`${target}:${entry.accountId}`) !== entry.availableCredits)
      if (changed.length === 0) continue
      for (const entry of changed) lastPostedBalance.current.set(`${target}:${entry.accountId}`, entry.availableCredits)
      const atMs = Date.now()
      void request(withRegion(API.balances, target), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: changed.map(entry => ({ ...entry, atMs })) }),
      }).then(body => {
        if (body && body.state && body.state.plugin) {
          setStates(previous => ({ ...previous, [target]: body.state }))
        }
      }).catch(() => {
        for (const entry of changed) lastPostedBalance.current.delete(`${target}:${entry.accountId}`)
      })
    }
  }, [usageByRegion])
  // The target-model dropdowns need BOTH regions' full `models` (with
  // `creditMultiplier` and `promos`), not the trimmed `pool.catalog` and not
  // just whichever tab the card happens to be showing. Fill any missing region
  // directly from `/usage`; the card's own snapshot then keeps it fresh.
  const loadUsage = useCallback(async (target: WorkBuddyWebRegion) => {
    try {
      const usage = await request(withRegion(WORKBUDDY_USAGE_PATH, target), { method: 'GET' })
      if (usage !== undefined) setUsageByRegion(previous => ({ ...previous, [target]: usage }))
    } catch { /* an unavailable region leaves its rows without a rate, never a fabricated one */ }
  }, [])
  useEffect(() => {
    for (const target of WORKBUDDY_REGIONS) {
      if (usageByRegion[target] === undefined) void loadUsage(target)
    }
  }, [usageByRegion, loadUsage])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const regionRef = useRef(region)
  useEffect(() => { regionRef.current = region }, [region])
  /** Last check-in state signature; a change triggers an immediate usage re-read. */
  const lastCheckinSignature = useRef<string | undefined>(undefined)

  const loadCheckin = useCallback(async (silent: boolean) => {
    if (!silent) setLoading(true)
    try {
      const [cn, global] = await Promise.all([
        request(withRegion(API.state, 'cn'), { method: 'GET' }).catch(() => undefined),
        request(withRegion(API.state, 'global'), { method: 'GET' }).catch(() => undefined),
      ])
      if ((cn && cn.plugin) || (global && global.plugin)) {
        // An automatic check-in runs inside the Host process; without a push,
        // the account list's checked-in badges and credits stayed stale until
        // the next 60s /usage poll. Detect a new run in the check-in state and
        // immediately re-read both regions' usage + notify the card.
        const signatureOf = (body: any): string => {
          const s = body?.summary ?? {}
          const sched = body?.scheduler ?? {}
          return `${sched.lastTickAtMs ?? 0}|${s.checkedIn ?? 0}|${s.todayCredits ?? 0}|${s.availableCredits ?? 0}`
        }
        const nextSignature = `${signatureOf(cn)}#${signatureOf(global)}`
        if (lastCheckinSignature.current !== undefined && lastCheckinSignature.current !== nextSignature) {
          void loadUsage('cn')
          void loadUsage('global')
          window.dispatchEvent(new CustomEvent('dsh-workbuddy-account:usage-refresh'))
        }
        lastCheckinSignature.current = nextSignature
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
  }, [loadUsage, t])

  useEffect(() => {
    let alive = true
    void loadCheckin(false)
    const timer = setInterval(() => {
      if (alive && typeof document !== 'undefined' && !document.hidden) void loadCheckin(true)
    }, 15000)
    return () => { alive = false; clearInterval(timer) }
  }, [loadCheckin])

  const busyRef = useRef('')
  const statesRef = useRef(states)
  useEffect(() => { busyRef.current = busy }, [busy])
  useEffect(() => { statesRef.current = states }, [states])
  const creditRefreshInFlight = useRef(false)
  const autoRefreshCredits = useCallback(async () => {
    if (busyRef.current !== '' || creditRefreshInFlight.current) return
    if (typeof document !== 'undefined' && document.hidden) return
    if (statesRef.current.cn?.scheduler?.running || statesRef.current.global?.scheduler?.running) return
    creditRefreshInFlight.current = true
    try {
      // `freshWindowMs` lets the engine skip accounts whose balance /usage
      // already read within this cadence; only accounts nobody measured
      // recently (e.g. the other region) pay one read-only billing query.
      await request(withRegion(API.refresh, 'all'), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ freshWindowMs: pollIntervalMs }),
      })
      await loadCheckin(true)
    } catch { /* keep the last known total; the next tick retries */ }
    finally { creditRefreshInFlight.current = false }
  }, [loadCheckin, pollIntervalMs])
  useEffect(() => {
    // Delay the first backstop pass so the mount-time /usage reads can land
    // and populate the engine cache before any upstream refresh is considered.
    const first = setTimeout(() => { void autoRefreshCredits() }, Math.min(3_000, pollIntervalMs))
    const timer = setInterval(() => { void autoRefreshCredits() }, pollIntervalMs)
    return () => { clearTimeout(first); clearInterval(timer) }
  }, [autoRefreshCredits, pollIntervalMs])

  const runAction = useCallback(
    async (kind: 'checkin' | 'refresh' | 'settings' | 'clearHistory', payload: Record<string, unknown>, busyKey: string) => {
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
          // Manual check-in checks in ALL plugin OAuth accounts across BOTH
          // regions (already checked-in accounts are skipped by the engine).
          // A single-account click still passes its explicit accountId and
          // region for the current region only.
          const targetUrl = payload['accountId'] === undefined
            ? withRegion(API.checkin, 'all')
            : withRegion(API.checkin, currentRegion)
          const body = await request(targetUrl, {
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
        } else if (kind === 'clearHistory') {
          // Persistent clear on the Host for BOTH regions (`region=all`), then
          // reload below so the 15s poll cannot resurrect stale history.
          await request(withRegion(API.clearHistory, 'all'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
          })
          setNotice(t('unified.notice.historyCleared'))
        } else {
          // Settings are shared: the host applies the patch to BOTH engines.
          await request(withRegion(API.settings, currentRegion), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload ?? {}),
          })
          setNotice(t('unified.notice.settingsSaved'))
        }
        if (kind === 'refresh' || kind === 'checkin') {
          // The refresh/check-in just updated both engines' balances and pool
          // probe timestamps; re-read usage now so the account rows show the
          // new credits and visible "tested at" time without waiting for the poll.
          void loadUsage('cn')
          void loadUsage('global')
          window.dispatchEvent(new CustomEvent('dsh-workbuddy-account:usage-refresh'))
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

  const settings = (checkinState && checkinState.settings) || { autoCheckin: true, checkinHour: 8, retryMinutes: 30 }
  const nowMs = (checkinState && checkinState.serverNowMs) || Date.now()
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

  // "Check in all now" acts on the SELECTED region; "Refresh status" is shared
  // and refreshes both regions in one click. Both buttons live INSIDE the same
  // card as the daily auto check-in switch (no separate action row).
  // Both regions share the check-in action: "已全部签到" only when every
  // plugin OAuth account in BOTH regions is checked in today.
  const allChecked = summary.total > 0 && summary.checkedIn === summary.total
  const checkinDisabled = Boolean(busy) || loading || summary.total === 0 || allChecked
  const refreshDisabled = Boolean(busy) || loading || summary.total === 0
  const batchDisabled = batchControl === undefined || Boolean(batchControl.busy) || Boolean(busy) || loading || summary.total === 0
  const rescanDisabled = rescanControl === undefined || rescanControl.busy || Boolean(busy) || loading
  const actionButton = (key: string, label: string, tipTitle: string, tipBody: string, params: {
    onClick: () => void, disabled: boolean, primary?: boolean, done?: boolean, busy?: boolean, iconKind: 'checkin' | 'done' | 'refresh' | 'redeem' | 'activate' | 'test' | 'rescan', title?: string | undefined
  }) => h(
    HoverCard,
    { key, title: tipTitle, body: tipBody },
    h(
      'button',
      {
        type: 'button',
        onClick: params.onClick,
        disabled: params.disabled,
        'data-action': key,
        className: params.primary ? 'dswba-action-primary' : undefined,
        style: Object.assign(
          {},
          params.primary ? primaryButton : secondaryButton,
          {
            height: 30, minHeight: 30, padding: '4px 6px', fontSize: 12, lineHeight: '16px',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4,
            borderRadius: 9, boxSizing: 'border-box',
          },
          params.disabled ? disabledStyle : {},
          params.done ? { background: 'rgba(18,161,80,.14)', color: C.green, border: '1px solid rgba(18,161,80,.3)', opacity: 1, cursor: 'default' } : {},
        ),
      },
      h(ActionIcon, { kind: params.iconKind }),
      h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, params.busy ? `${label}…` : label),
    ),
  )

  const actionButtons = h(
    'div',
    { className: 'dswba-unified-head-actions' },
    actionButton('checkinAll', busy === 'all' ? t('unified.action.checkinAllBusy') : allChecked ? t('unified.action.checkinAllDone') : t('unified.action.checkinAll'),
      t('unified.action.checkinAll'), t('unified.tip.checkinAll'), {
        onClick: () => void runAction('checkin', {}, 'all'),
        disabled: checkinDisabled,
        primary: !allChecked,
        done: allChecked,
        iconKind: allChecked ? 'done' : 'checkin',
      }),
    actionButton('refresh', busy === 'refresh' ? t('unified.action.refreshBusy') : t('unified.action.refresh'),
      t('unified.action.refresh'), t('unified.tip.refresh'), {
        onClick: () => void runAction('refresh', {}, 'refresh'),
        disabled: refreshDisabled,
        iconKind: 'refresh',
      }),
    actionButton('redeem', batchControl?.busy === 'growth-redeem' ? t('row.poolGrowthRedeemRunning') : t('row.poolGrowthRedeemRun'),
      t('row.poolGrowthRedeemRun'), t('unified.tip.redeemAll'), {
        onClick: () => batchControl?.run('growth-redeem', true),
        disabled: batchDisabled,
        iconKind: 'redeem',
      }),
    actionButton('activate', batchControl?.busy === 'growth-activity' ? t('row.poolGrowthActivityRunning') : t('row.poolGrowthActivityRun'),
      t('row.poolGrowthActivityRun'), t('unified.tip.activateAll'), {
        onClick: () => batchControl?.run('growth-activity', true),
        disabled: batchDisabled,
        iconKind: 'activate',
      }),
    actionButton('test', batchControl?.busy === 'test' ? t('row.poolTesting') : t('row.poolTestAll'),
      t('row.poolTestAll'), t('unified.tip.testAll'), {
        onClick: () => batchControl?.run('test', true),
        disabled: batchDisabled,
        iconKind: 'test',
      }),
    actionButton('rescan', t('row.accountsRescan'), t('row.accountsRescan'), t('unified.tip.rescanAll'), {
      onClick: () => rescanControl?.run(),
      disabled: rescanDisabled,
      iconKind: 'rescan',
    }),
  )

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
    h(
      HoverCard,
      { title: t('unified.info.autoCheckinTitle'), body: t('unified.info.autoCheckinBody') },
      h('b', { className: 'dsm-workbuddy-pool-modebar-label' }, t('unified.autoCheckinLabel')),
    ),
    h(InfoButton, { title: t('unified.info.autoCheckinTitle'), body: t('unified.info.autoCheckinBody'), label: t('unified.autoCheckinLabel') }),
    h('span', { className: 'dsm-workbuddy-pool-modebar-state' },
      auto ? t('unified.autoCheckinOn') : t('unified.autoCheckinOff')),
    actionButtons,
  )

  const summaryGrid = h(
    'div',
    { className: 'dswba-unified-summary', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 6 } },
    summaryCards.map(card =>
      h(
        'div',
        {
          key: card.key,
          className: 'dswba-unified-summary-card',
          style: { border: `1px solid ${C.border}`, borderRadius: 10, background: C.card, padding: '7px 10px', minWidth: 0 },
        },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: C.sub } },
          h('span', { style: { width: 6, height: 6, borderRadius: 999, background: card.accent, display: 'inline-block', flex: '0 0 auto' } }),
          h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, card.label),
        ),
        h('div', { style: { fontSize: 19, fontWeight: 680, lineHeight: 1.3, marginTop: 2, letterSpacing: '-0.01em' } }, card.value),
        h('div', { style: Object.assign({}, subStyle, { marginTop: 2 }) }, card.sub),
      ),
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

  // Two independent cards in their OWN big card, outside `.dswba-unified-workbuddy`
  // so the hierarchy is obvious: account operations first, then settings, then
  // activity/history. Both stay visible from every one of the five sections.
  const catalogByRegion = {
    cn: usageByRegion.cn?.status === 'signed-in' ? usageByRegion.cn.models ?? [] : [],
    global: usageByRegion.global?.status === 'signed-in' ? usageByRegion.global.models ?? [] : [],
  }
  const generalSettings = h(GeneralSettings, {
    t: t as unknown as (key: string, params?: Record<string, unknown>) => string,
    ct,
    ...settingsScope === undefined ? {} : { settingsScope },
    checkinState,
    catalogByRegion,
    onCheckinSettings: patch => { void runAction('settings', patch, 'general') },
    onChanged: () => { void loadCheckin(true) },
    onError: setError,
    busy: Boolean(busy),
    loading,
  })
  const regionalSettings = h(RegionalSettings, {
    t: t as unknown as (key: string, params?: Record<string, unknown>) => string,
    ...settingsScope === undefined ? {} : { settingsScope },
    catalogByRegion,
    onChanged: () => { void loadCheckin(true) },
    onError: setError,
    busy: Boolean(busy),
    loading,
  })
  const singleRegionSettings = h(SingleRegionSettings, {
    t: t as unknown as (key: string, params?: Record<string, unknown>) => string,
    ...settingsScope === undefined ? {} : { settingsScope },
    ...usageByRegion.cn?.status !== 'signed-in' || usageByRegion.cn.pool === undefined
      ? {} : { pool: usageByRegion.cn.pool },
    onChanged: () => { void loadCheckin(true) },
    onError: setError,
    busy: Boolean(busy),
    loading,
  })
  const settingsCards = h('div', { className: 'dswba-unified-settings-cards' }, generalSettings, regionalSettings, singleRegionSettings)
  const settingsShell = h('div', { className: 'dswba-unified-settings-shell' }, settingsCards)

  // ONE merged activity log for both regions, lifted out of AccountPool into
  // its own card directly above 签到记录. `usePoolLog` shares the same store
  // that AccountPool appends to; clearing it never touches check-in history.
  const { log, clearLog } = usePoolLog()
  const activityLogCard = h(
    'div',
    { className: 'dswba-unified-activity-log', style: Object.assign({}, cardStyle, { padding: '10px 12px', borderRadius: 12 }) },
    renderLog({
      t,
      log,
      busy: Boolean(busy) || batchControl?.busy !== undefined,
      onClear: clearLog,
    }),
  )

  // ONE check-in history card for BOTH regions, sorted newest first, each row
  // tagged 国内版 / 国际版. Always rendered (even when empty) and scroll-bounded
  // via `.dswba-unified-history-body` instead of growing without limit.
  const mergedHistory = [
    ...((cnState && cnState.history) || []).map((item: any) => ({ ...item, region: 'cn' as const })),
    ...((globalState && globalState.history) || []).map((item: any) => ({ ...item, region: 'global' as const })),
  ].sort((a: any, b: any) => Number(b.atMs || 0) - Number(a.atMs || 0))

  const historyClearDisabled = Boolean(busy) || mergedHistory.length === 0
  const historyCard = h(
    'div',
    { className: 'dswba-unified-history', style: Object.assign({}, cardStyle, { padding: '10px 12px', borderRadius: 12 }) },
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 } },
      h('span', { style: { fontSize: 14, fontWeight: 600 } }, t('unified.history.title')),
      h('button', {
        type: 'button',
        className: 'dsm-btn dsm-btn-outline dsm-workbuddy-pool-log-clear',
        disabled: historyClearDisabled,
        'aria-label': t('row.poolLogClearHistory'),
        onClick: () => { void runAction('clearHistory', {}, 'clearHistory') },
      }, t('row.poolLogClearHistory')),
    ),
    mergedHistory.length === 0
      ? h('div', { style: subStyle }, ct('history.empty'))
      : h('div', { className: 'dswba-unified-history-body', style: { display: 'flex', flexDirection: 'column' } },
          // `/state` already bounds each region to its newest 12 runs; render
          // all of the merged pair inside the fixed-height scroll container.
          mergedHistory.map((item: any, index: number) => {
            const s = item.summary || {}
            return h('div', {
              key: `${item.region}-${item.atMs || index}-${index}`,
              className: 'dswba-unified-history-row',
              style: {
                display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '6px 0',
                borderTop: index === 0 ? 'none' : `1px solid ${C.borderSoft}`, fontSize: 12.5,
              },
            },
              h('span', { style: { color: C.sub, minWidth: 84, fontVariantNumeric: 'tabular-nums' } }, formatDateTime(item.atMs)),
              h('span', {
                className: 'dswba-unified-history-region',
                style: { fontSize: 11, fontWeight: 600, color: item.region === 'cn' ? C.brand : C.green, background: item.region === 'cn' ? 'rgba(47,124,246,.12)' : 'rgba(18,161,80,.12)', borderRadius: 999, padding: '2px 8px', whiteSpace: 'nowrap' },
              }, item.region === 'cn' ? t('unified.region.cn') : t('unified.region.global')),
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
    h(
      HoverCard,
      { title: t('unified.info.footerTitle'), body: ct('footer.note') },
      h('span', null, t('unified.info.footerTitle')),
    ),
    h(InfoButton, { title: t('unified.info.footerTitle'), body: ct('footer.note'), label: t('unified.info.footerTitle') }),
  )

  // Single encouragement entry for the whole settings page, anchored at the
  // bottom with the author and the build version on the right. The version is
  // the build-time injected constant (never hard-coded, never read from
  // package.json at runtime) and sits AFTER the author, as the user asked.
  const cheerFooterCard = h(
    'div',
    {
      className: 'dswba-unified-cheer-card',
      style: Object.assign({}, cardStyle, {
        padding: '10px 12px',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8,
      }),
    },
    h('a', {
      className: 'dsm-workbuddy-usage-cheer',
      href: WORKBUDDY_GITHUB_URL,
      target: '_blank',
      rel: 'noopener noreferrer',
    },
      t('row.cheer'),
      h('span', { className: 'dsm-workbuddy-usage-cheer-star', 'aria-hidden': 'true' }, '★'),
    ),
    h('span', { className: 'dswba-unified-cheer-meta' },
      h('span', { className: 'dswba-unified-author', style: { fontSize: 12, color: C.sub } }, t('unified.author')),
      h('span', { className: 'dswba-unified-version', style: { fontSize: 12, color: C.sub } }, `v${WORKBUDDY_ACCOUNT_VERSION}`),
    ),
  )

  return h(
    'div',
    {
      className: 'dswba-unified-settings',
      style: { display: 'flex', flexDirection: 'column', gap: 6, color: 'inherit', width: '100%', boxSizing: 'border-box', paddingBottom: 4 },
    },
    header,
    summaryGrid,
    switchRow,
    banner,
    h(
      'div',
      { className: 'dswba-unified-workbuddy' },
      h(WorkBuddyCard, {
        t,
        surface: surface ?? 'settings',
        ...settingsScope === undefined ? {} : { settingsScope },
        autoCheckinHoisted: true,
        generalSettingsHoisted: true,
        settingsCardsHoisted: true,
        onRegionChange,
        onUsageSnapshot,
        onBatchControl: setBatchControl,
        onRescanControl: setRescanControl,
      }),
    ),
    settingsShell,
    activityLogCard,
    historyCard,
    checkinState ? footer : null,
    cheerFooterCard,
    h(DescriptionTooltips, { key: 'native-description-tooltips' }),
  )
}
