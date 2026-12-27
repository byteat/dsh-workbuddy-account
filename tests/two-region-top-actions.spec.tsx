// @vitest-environment jsdom
/**
 * 用户要求（v1.5.3）：顶部操作行的六个按钮——已全部签到 / 刷新状态 / 兑换账号 /
 * 点亮账号 / 测试账号 / 重新检测账号——必须对国内版（cn）与国际版（global）的
 * 账号都生效，不能只作用于当前激活的 region tab；操作完成后的日志、提示与禁用态
 * 要反映两区。
 *
 * 这里用真实的 UnifiedSettingsPanel + WorkBuddyCard 渲染（jsdom），驱动六个按钮，
 * 断言实际发出的请求与写入活动日志的区域标签。另收拢三条布局要求：会话账号块
 * 位于账号列表与提示行之间、不属于账号池标题块、展开内容不再套一层卡片边框。
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UnifiedSettingsPanel } from '../src/client/UnifiedSettingsPanel.tsx'
import { WORKBUDDY_CARD_CSS } from '../src/client/styles.ts'
import { en, zh } from '../src/client/locales.ts'
import { WorkBuddyCard } from '../src/client/WorkBuddyCard.tsx'
import { fakeScope, mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

const NOW = Date.now()

function accountRow(region: 'cn' | 'global', index: number) {
  const id = `${region}-acc-${index}`
  return {
    id,
    accountId: id,
    accountName: region === 'cn' ? `国内账号${index}` : `国际账号${index}`,
    domain: region === 'cn' ? 'www.workbuddy.cn' : 'www.workbuddy.ai',
    source: 'dsh',
    credentialOwner: 'plugin',
    tokenExpiresAtMs: NOW + 86_400_000,
    selected: index === 1,
    ordinal: index,
  }
}

/** A usage document for one region; `signedIn=false` models a signed-out tab. */
function usageOf(region: 'cn' | 'global', signedIn: boolean): Record<string, any> {
  if (!signedIn) {
    return {
      status: 'signed-out', region, accounts: [], models: [], enabledModelIds: [],
      imageModelIds: [], offModelIds: [], contextBudgets: {}, selectionExplicit: false,
    }
  }
  const rows = [accountRow(region, 1), accountRow(region, 2)]
  return {
    status: 'signed-in',
    region,
    domain: region === 'cn' ? 'www.workbuddy.cn' : 'www.workbuddy.ai',
    accountId: rows[0]!.id,
    accountName: rows[0]!.accountName,
    tokenExpiresAtMs: NOW + 86_400_000,
    selectionExplicit: true,
    accounts: rows,
    models: [{ id: 'free-1', name: 'Free One', creditMultiplier: 0 }],
    enabledModelIds: ['free-1'],
    imageModelIds: [],
    contextBudgets: {},
    offModelIds: [],
    credits: { total: 100, expiringSoon: 0, packages: [] },
    pool: {
      enabled: true,
      autoCheckin: true,
      checkinSupported: true,
      targetModelSource: 'free',
      targetModelId: 'free-1',
      memberAccountIds: [rows[0]!.id],
      effectiveMemberAccountIds: [rows[0]!.id],
      catalog: [{ id: 'free-1', name: 'Free One', creditMultiplier: 0 }],
      accounts: rows.map((row, index) => ({
        accountId: row.accountId,
        accountName: row.accountName,
        credits: 100 - index * 10,
        checkedInToday: false,
        member: index === 0,
        current: index === 0,
      })),
    },
  }
}

function checkinState(region: 'cn' | 'global', total: number): Record<string, any> {
  return {
    region,
    plugin: 'dsh-workbuddy-account',
    summary: { total, checkedIn: 0, pending: total, failed: 0, todayCredits: 0, availableCredits: 0, availableCreditsKnown: 0 },
    settings: { autoCheckin: true, checkinHour: 8, retryMinutes: 30 },
    scheduler: { nextRunAtMs: NOW + 3_600_000 },
    accounts: [],
    history: [],
    serverNowMs: NOW,
    source: { exists: true, readErrors: 0 },
  }
}

interface MountOptions {
  /** When false, the cn tab (the default active region) is signed out. */
  cnSignedIn?: boolean
  /** Overrides the POST /pool answer; `action` is the query action. */
  poolReply?: (action: string, url: string, init: any) => { body: unknown, contentType?: string }
  /** Overrides one region's POST /accounts/refresh answer. */
  rescanReply?: (region: 'cn' | 'global', url: string) => unknown
}

async function mountUnified(options: MountOptions = {}) {
  const calls: { url: string, init: any }[] = []
  const cnSignedIn = options.cnSignedIn !== false
  vi.stubGlobal('fetch', vi.fn(async (url: any, init: any) => {
    const target = String(url)
    const region: 'cn' | 'global' = target.includes('region=cn') ? 'cn' : 'global'
    const method = String(init?.method ?? 'GET')
    calls.push({ url: target, init: init ?? {} })
    let body: unknown = {}
    let contentType = 'application/json'
    if (target.includes('/usage')) {
      body = usageOf(region, region === 'global' || cnSignedIn)
    } else if (target.includes('global-checkin/state')) {
      body = checkinState(region, region === 'global' || cnSignedIn ? 2 : 0)
    } else if (target.includes('global-checkin/checkin') || target.includes('global-checkin/refresh')) {
      body = {
        ok: true,
        run: { summary: { ok: 2, failed: 0, claimed: 0, already: 2, skipped: 0, creditsGained: 0 } },
        state: checkinState(region, region === 'global' || cnSignedIn ? 2 : 0),
      }
    } else if (target.includes('accounts/refresh') && method === 'POST') {
      body = options.rescanReply?.(region, target) ?? {
        accounts: (region === 'global' || cnSignedIn ? [accountRow(region, 1), accountRow(region, 2)] : [])
          .map(row => ({ id: row.id, accountName: row.accountName })),
        dismissalsCleared: true,
      }
    } else if (target.includes('/pool?') && method === 'POST') {
      const action = new URL(target, 'http://127.0.0.1').searchParams.get('action') ?? ''
      const reply = options.poolReply?.(action, target, init)
      if (reply !== undefined) {
        body = reply.body
        contentType = reply.contentType ?? 'application/json'
      }
    } else if (target.includes('session-account')) {
      body = { accounts: [], choice: 'follow', pool: false, main: 'follow', child: 'inherit' }
    }
    const text = typeof body === 'string' ? body : JSON.stringify(body)
    return {
      ok: true,
      status: 200,
      headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? contentType : null },
      text: async () => text,
      json: async () => JSON.parse(text) as unknown,
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(text))
          controller.close()
        },
      }),
    }
  }))
  const m = await mount(UnifiedSettingsPanel as never, {
    t,
    checkinT: t,
    settingsScope: fakeScope({}),
    surface: 'settings',
  })
  await m.settle()
  return { m, calls }
}

type Mounted = Awaited<ReturnType<typeof mountUnified>>['m']

async function clearLog(m: Mounted): Promise<void> {
  const clear = m.container.querySelector<HTMLButtonElement>('button.dsm-workbuddy-pool-log-clear')
  if (clear !== null && !clear.disabled) {
    await m.click(clear)
    await m.settle()
  }
}

function actionButton(m: Mounted, action: string): HTMLButtonElement {
  const button = m.container.querySelector<HTMLButtonElement>(`.dswba-unified-head-actions button[data-action="${action}"]`)
  if (button === null) throw new Error(`top action row button ${action} is missing`)
  return button
}

function postCalls(calls: { url: string, init: any }[], fragment: string) {
  return calls.filter(call => call.url.includes(fragment) && call.init?.method === 'POST')
}

function poolPosts(calls: { url: string, init: any }[]) {
  return postCalls(calls, '/plugins/dsh-workbuddy-account/pool?')
}

function logRows(m: Mounted): { text: string, region: string }[] {
  return Array.from(m.container.querySelectorAll<HTMLElement>('.dsm-workbuddy-pool-log-row')).map(row => ({
    text: row.querySelector('.dsm-workbuddy-pool-log-text')?.textContent ?? '',
    region: row.querySelector('.dsm-workbuddy-pool-log-region')?.textContent ?? '',
  }))
}

const bothRegionRows = (action: string) => {
  if (action === 'test') {
    // The test route answers NDJSON: a header line, one row per account, a done line.
    return {
      contentType: 'application/x-ndjson',
      body: [
        JSON.stringify({ action: 'test', modelId: 'free-1' }),
        JSON.stringify({ row: { accountId: 'cn-acc-1', accountName: '国内账号1', region: 'cn', result: { modelId: 'free-1', outcome: 'ok' } } }),
        JSON.stringify({ row: { accountId: 'global-acc-1', accountName: '国际账号1', region: 'global', result: { modelId: 'free-1', outcome: 'ok' } } }),
        JSON.stringify({ done: true }),
        '',
      ].join('\n'),
    }
  }
  return {
    body: {
      action,
      rows: [
        { accountId: 'cn-acc-1', accountName: '国内账号1', region: 'cn', status: 'claimed', credit: 5 },
        { accountId: 'global-acc-1', accountName: '国际账号1', region: 'global', status: 'claimed', credit: 7 },
      ],
    },
  }
}

describe('top action row covers BOTH regions (v1.5.3)', () => {
  it('redeem / activate / test reach the Host with scope=all and log each region truthfully', async () => {
    const { m, calls } = await mountUnified({ poolReply: action => bothRegionRows(action) })
    try {
      await clearLog(m)
      // Sanity: both regions signed in, the cn tab is the active one.
      expect(actionButton(m, 'redeem').disabled).toBe(false)
      expect(actionButton(m, 'activate').disabled).toBe(false)
      expect(actionButton(m, 'test').disabled).toBe(false)

      const usageBefore = calls.filter(call => call.url.includes('/usage')).length

      // --- 兑换账号 ---
      calls.length = 0
      await m.click(actionButton(m, 'redeem'))
      await m.settle()
      let posts = poolPosts(calls)
      expect(posts).toHaveLength(1)
      expect(posts[0]!.url).toContain('action=growth-redeem')
      expect(JSON.parse(String(posts[0]!.init.body))).toEqual({ scope: 'all' })
      // Both regions were re-read after the batch (numbers on BOTH tabs move).
      expect(calls.filter(c => c.url.includes('/usage') && c.url.includes('region=cn')).length).toBeGreaterThan(0)
      expect(calls.filter(c => c.url.includes('/usage') && c.url.includes('region=global')).length).toBeGreaterThan(0)
      // The start line announces the TWO-REGION total (2 accounts in cn + 2 in global = 4),
      // not the active region's 2.
      let rows = logRows(m)
      expect(rows.some(row => row.text.includes('row.poolLogGrowthRedeemStart|count=4'))).toBe(true)
      // Per-account lines carry their OWN region badge; summary lines are tagged 「both」.
      expect(rows.some(row => row.region === 'unified.region.cn' && row.text.includes('国内账号1'))).toBe(true)
      expect(rows.some(row => row.region === 'unified.region.global' && row.text.includes('国际账号1'))).toBe(true)
      expect(rows.some(row => row.region === 'unified.region.both')).toBe(true)

      // --- 点亮账号 ---
      await clearLog(m)
      calls.length = 0
      await m.click(actionButton(m, 'activate'))
      await m.settle()
      posts = poolPosts(calls)
      expect(posts).toHaveLength(1)
      expect(posts[0]!.url).toContain('action=growth-activity')
      expect(JSON.parse(String(posts[0]!.init.body))).toEqual({ scope: 'all' })
      rows = logRows(m)
      expect(rows.some(row => row.text.includes('row.poolLogGrowthActivityStart|count=4'))).toBe(true)
      expect(rows.some(row => row.region === 'unified.region.cn')).toBe(true)
      expect(rows.some(row => row.region === 'unified.region.global')).toBe(true)

      // --- 测试账号 (NDJSON stream) ---
      await clearLog(m)
      calls.length = 0
      await m.click(actionButton(m, 'test'))
      await m.settle()
      posts = poolPosts(calls)
      expect(posts).toHaveLength(1)
      expect(posts[0]!.url).toContain('action=test')
      expect(JSON.parse(String(posts[0]!.init.body))).toEqual({ scope: 'all' })
      rows = logRows(m)
      expect(rows.some(row => row.text.includes('row.poolLogTestStart|count=4'))).toBe(true)
      expect(rows.some(row => row.region === 'unified.region.cn' && row.text.includes('国内账号1'))).toBe(true)
      expect(rows.some(row => row.region === 'unified.region.global' && row.text.includes('国际账号1'))).toBe(true)

      // A batch re-reads both regions regardless of which tab is active.
      expect(calls.filter(c => c.url.includes('/usage') && c.url.includes('region=cn')).length).toBeGreaterThan(0)
      expect(calls.filter(c => c.url.includes('/usage') && c.url.includes('region=global')).length).toBeGreaterThan(0)
      expect(usageBefore).toBeGreaterThanOrEqual(0)
    } finally {
      await m.unmount()
    }
  })

  it('re-scan hits BOTH regions, refreshes BOTH usage documents and reports an unchanged combined list once', async () => {
    const { m, calls } = await mountUnified()
    try {
      await clearLog(m)
      calls.length = 0
      await m.click(actionButton(m, 'rescan'))
      await m.settle()
      const rescans = postCalls(calls, '/accounts/refresh')
      expect(rescans.map(call => call.url).sort()).toEqual([
        '/plugins/dsh-workbuddy-account/accounts/refresh?region=cn',
        '/plugins/dsh-workbuddy-account/accounts/refresh?region=global',
      ])
      // Both regions' usage documents were re-read so the table/list state moves
      // on whichever tab is open.
      expect(calls.filter(c => c.url.includes('/usage') && c.url.includes('region=cn')).length).toBeGreaterThan(0)
      expect(calls.filter(c => c.url.includes('/usage') && c.url.includes('region=global')).length).toBeGreaterThan(0)
      // The stub returns the same accounts as both usage documents → one notice.
      expect(m.text()).toContain('row.rescanNoChange')
    } finally {
      await m.unmount()
    }
  })

  it('re-scan reports a locked list on EITHER region (hides kept) instead of claiming success', async () => {
    const { m } = await mountUnified({
      rescanReply: (region) => ({
        accounts: [accountRow(region, 1), accountRow(region, 2)].map(row => ({ id: row.id, accountName: row.accountName })),
        // Only the OTHER (global) region fails to persist its hides.
        dismissalsCleared: region !== 'global',
      }),
    })
    try {
      await m.click(actionButton(m, 'rescan'))
      await m.settle()
      expect(m.text()).toContain('row.rescanHidesKept')
      expect(m.text()).not.toContain('row.rescanNoChange')
    } finally {
      await m.unmount()
    }
  })

  it('keeps the three batch buttons ENABLED and two-region when the active tab region is signed out', async () => {
    // The active region is cn (default) and is signed OUT; only global has accounts.
    // The old registration lived in the active region's AccountPool, which never
    // mounted here — batchControl stayed undefined and the buttons were disabled
    // even though the other region had plugin accounts.
    const { m, calls } = await mountUnified({ cnSignedIn: false, poolReply: action => bothRegionRows(action) })
    try {
      await clearLog(m)
      expect(actionButton(m, 'redeem').disabled).toBe(false)
      expect(actionButton(m, 'activate').disabled).toBe(false)
      expect(actionButton(m, 'test').disabled).toBe(false)
      expect(actionButton(m, 'rescan').disabled).toBe(false)

      await m.click(actionButton(m, 'redeem'))
      await m.settle()
      const posts = poolPosts(calls)
      expect(posts).toHaveLength(1)
      expect(JSON.parse(String(posts[0]!.init.body))).toEqual({ scope: 'all' })
      // The two-region total here is 2 (global only) — still not 0.
      const rows = logRows(m)
      expect(rows.some(row => row.text.includes('row.poolLogGrowthRedeemStart|count=2'))).toBe(true)
      // The global row is badged international, not cn (the requesting tab).
      expect(rows.some(row => row.region === 'unified.region.global' && row.text.includes('国际账号1'))).toBe(true)
      expect(rows.some(row => row.region === 'unified.region.cn' && row.text.includes('国际账号1'))).toBe(false)
      // Both regions' usage documents are refreshed after the batch.
      expect(calls.filter(c => c.url.includes('/usage') && c.url.includes('region=cn')).length).toBeGreaterThan(0)
      expect(calls.filter(c => c.url.includes('/usage') && c.url.includes('region=global')).length).toBeGreaterThan(0)
    } finally {
      await m.unmount()
    }
  })

  it('check-in and refresh stay two-region after the change (no regression)', async () => {
    const { m, calls } = await mountUnified()
    try {
      await m.click(actionButton(m, 'checkinAll'))
      await m.settle()
      const checkins = postCalls(calls, 'global-checkin/checkin')
      expect(checkins).toHaveLength(1)
      expect(checkins[0]!.url).toContain('region=all')

      calls.length = 0
      await m.click(actionButton(m, 'refresh'))
      await m.settle()
      const refreshes = postCalls(calls, 'global-checkin/refresh')
      expect(refreshes.map(call => call.url).sort()).toEqual([
        '/plugins/dsh-workbuddy-account/global-checkin/refresh?region=cn',
        '/plugins/dsh-workbuddy-account/global-checkin/refresh?region=global',
      ])
    } finally {
      await m.unmount()
    }
  })

  it('describes BOTH regions in the 重新检测账号 tooltip (zh + en)', () => {
    expect(zh['unified.tip.rescanAll']).toContain('国内版与国际版')
    expect(zh['unified.tip.rescanAll']).not.toContain('当前区域')
    expect(en['unified.tip.rescanAll']).toContain('both the domestic and international regions')
    expect(zh['unified.region.both']).toBe('两区')
    expect(en['unified.region.both']).toBe('Both')
  })
})

describe('session account block placement and flat layout (v1.5.3)', () => {
  function cardUsage(cnPool: Record<string, unknown>): Record<string, any> {
    const base = usageOf('cn', true)
    return { ...base, pool: { ...base.pool, ...cnPool } }
  }

  async function renderCard(options: { unusable: boolean }) {
    stubFetch(url => {
      if (url.includes('session-account')) {
        return {
          body: {
            accounts: [{ id: 'cn-acc-1', accountName: '国内账号1', available: true }],
            choice: 'follow', pool: true, main: 'follow', child: 'inherit',
          },
        }
      }
      if (url.includes('region=global')) {
        return { body: { ...usageOf('global', false) } }
      }
      // When unusable, the single member is rate-limited → the amber
      // "no usable account in the pool" line renders (the user's screenshot).
      return {
        body: options.unusable
          ? cardUsage({
              memberAccountIds: ['cn-acc-1'],
              effectiveMemberAccountIds: ['cn-acc-1'],
              accounts: [{ accountId: 'cn-acc-1', accountName: '国内账号1', credits: 10, checkedInToday: false, member: true, current: true, excludedBy: 'rate-limited' }],
            })
          : cardUsage({}),
      }
    })
    return mount(WorkBuddyCard, {
      t,
      settingsScope: fakeScope({ regions: { cn: { enabled: true }, global: { enabled: false } } }),
      view: 'page',
    })
  }

  it('sits between the account list and the amber notice, not inside the pool heading', async () => {
    const m = await renderCard({ unusable: true })
    try {
      const session = m.container.querySelector('.dsm-workbuddy-pool-session')
      const members = m.container.querySelector('.dsm-workbuddy-pool-members')
      const head = m.container.querySelector('.dsm-workbuddy-pool-head')
      const warning = Array.from(m.container.querySelectorAll<HTMLElement>('.dsm-workbuddy-pool-warn'))
        .find(el => (el.textContent ?? '').includes('row.poolNoCandidate'))
      expect(session).not.toBeNull()
      expect(members).not.toBeNull()
      expect(warning).toBeDefined()
      // Not part of the 「账号池」 heading block any more.
      expect(head?.contains(session!)).toBe(false)
      // Order: account list → session account → the amber "no usable account" notice.
      expect(members!.compareDocumentPosition(session!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(session!.compareDocumentPosition(warning!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      // The expanded pickers live directly in the session block (no extra wrapper card).
      const fields = session!.querySelector('.dsm-workbuddy-session-fields')
      expect(fields).not.toBeNull()
      expect(session!.querySelectorAll('.dsm-workbuddy-session-field')).toHaveLength(2)
      expect(fields!.querySelectorAll('.dsm-workbuddy-session-field-label').length).toBeGreaterThan(0)
      // One outer card wraps the whole block (toggle + both fields); there is no
      // second .dsm-workbuddy-session-panel nested inside it in the DOM.
      expect(session!.querySelector('.dsm-workbuddy-session-toggle')).not.toBeNull()
      expect(session!.querySelectorAll('.dsm-workbuddy-session-panel')).toHaveLength(1)
      expect(session!.querySelector('.dsm-workbuddy-session-panel .dsm-workbuddy-session-panel')).toBeNull()
    } finally {
      await m.unmount()
    }
  })

  it('keeps that position stable when the empty-pool notice is not shown', async () => {
    const m = await renderCard({ unusable: false })
    try {
      const session = m.container.querySelector('.dsm-workbuddy-pool-session')
      const members = m.container.querySelector('.dsm-workbuddy-pool-members')
      expect(session).not.toBeNull()
      expect(members).not.toBeNull()
      expect(m.text()).not.toContain('row.poolNoCandidate')
      // Immediately after the list block, before the rest of the pool section.
      expect(members!.nextElementSibling).toBe(session)
      expect(m.container.querySelector('.dsm-workbuddy-pool-head .dsm-workbuddy-pool-session')).toBeNull()
    } finally {
      await m.unmount()
    }
  })

  it('draws ONE outer card around the session block; expanded content stays flat inside it', () => {
    const css = WORKBUDDY_CARD_CSS
    // The outer wrapper is the card: border, radius, background and padding.
    expect(css).toContain('.dsm-workbuddy-pool-session{display:flex;flex-direction:column;gap:8px;width:100%;min-width:0;box-sizing:border-box;padding:8px 10px;border:1px solid var(--dswba-border,var(--dsw-alias-border-l2,#36373b));border-radius:12px;background:var(--dswba-card,var(--dsw-alias-bg-layer-2,#232529))}')
    // Inside the card nothing draws a second card: the panel is a plain layout column.
    expect(css).toContain('.dsm-workbuddy-session-panel{display:flex;flex-direction:column;gap:8px;width:100%;min-width:0;box-sizing:border-box;padding:0;border:0;border-radius:0;background:transparent}')
    // The toggle is a plain header row (no border / background / radius).
    expect(css).toContain('.dsm-workbuddy-session-toggle{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-width:0;box-sizing:border-box;padding:4px 0;border:0;border-radius:0;background:transparent;')
    // The old nested-card border/background/padding on the inner panel must be gone.
    expect(css).not.toContain('.dsm-workbuddy-session-panel{display:flex;flex-direction:column;gap:8px;width:100%;min-width:0;box-sizing:border-box;padding:8px 10px;border:1px solid')
    // The two selects keep their own input border (they are inputs, not a card).
    expect(css).toContain('.dsm-workbuddy-session-select{')
    expect(css).toContain('.dsm-workbuddy-session-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 12px')
  })
})
