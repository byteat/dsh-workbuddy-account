/**
 * Host wiring for the merged international check-in: loopback routes, the
 * agent tool, and shared helpers.
 *
 * Routes all live under `/plugins/dsh-workbuddy-account/global-checkin/*` and
 * reuse `requireLoopback` / `json` from `src/web-status.ts`, so their browser
 * fence and trusted-host list are identical to the rest of this plugin.
 *
 * @module dsh-workbuddy-account/global-checkin-host
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { BridgeToolDefinition } from './cli-bridge/services.ts'
import {
  GlobalCheckinError,
  PLUGIN_ID,
  redact,
  type GlobalCheckinEngine,
  type GlobalCheckinRow,
} from './global-checkin.ts'
import { json, requireLoopback, type WorkBuddyStatusRouteOptions } from './web-status.ts'
import { WORKBUDDY_ACCOUNT_VERSION } from './version.ts'
import type { WorkBuddyRegion } from './upstream.ts'

type EngineSelector = GlobalCheckinEngine | Record<WorkBuddyRegion, GlobalCheckinEngine>

function regionOfUrl(url: string | null | undefined): WorkBuddyRegion {
  try {
    const raw = String(url ?? '')
    const query = raw.slice(raw.indexOf('?') + 1)
    return new URLSearchParams(query).get('region') === 'cn' ? 'cn' : 'global'
  } catch {
    return 'global'
  }
}

function engineOf(selector: EngineSelector, region: WorkBuddyRegion): GlobalCheckinEngine {
  return 'runCheckin' in selector ? selector : selector[region]
}

function isAllRegions(url: string | null | undefined): boolean {
  try {
    const raw = String(url ?? '')
    const query = raw.slice(raw.indexOf('?') + 1)
    return new URLSearchParams(query).get('region') === 'all'
  } catch {
    return false
  }
}

function enginesOf(selector: EngineSelector): GlobalCheckinEngine[] {
  return 'runCheckin' in selector ? [selector] : [selector.cn, selector.global]
}

/** Combine two regions' runs into one summary for the shared button's notice. */
function mergeRuns(runs: readonly unknown[]) {
  const present = runs.filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null)
  const rows = present.flatMap(r => Array.isArray(r['rows']) ? r['rows'] as unknown[] : [])
  const summary: Record<string, number> = {}
  for (const key of ['total', 'claimed', 'already', 'failed', 'skipped', 'ok', 'creditsGained', 'todayCredits', 'totalCredits', 'availableCredits', 'availableCreditsKnown']) {
    summary[key] = present.reduce((sum, r) => {
      const s = r['summary']
      return sum + (s && typeof s === 'object' ? Number((s as Record<string, unknown>)[key]) || 0 : 0)
    }, 0)
  }
  const first = present[0] ?? {}
  return { ...first, scope: 'both-regions', rows, summary, accountCount: summary['total'] ?? 0 }
}

export const GLOBAL_CHECKIN_BASE_PATH = `/plugins/${PLUGIN_ID}/global-checkin`
export const GLOBAL_CHECKIN_ROUTES = Object.freeze({
  health: `${GLOBAL_CHECKIN_BASE_PATH}/health`,
  state: `${GLOBAL_CHECKIN_BASE_PATH}/state`,
  checkin: `${GLOBAL_CHECKIN_BASE_PATH}/checkin`,
  refresh: `${GLOBAL_CHECKIN_BASE_PATH}/refresh`,
  balances: `${GLOBAL_CHECKIN_BASE_PATH}/balances`,
  settings: `${GLOBAL_CHECKIN_BASE_PATH}/settings`,
  clearHistory: `${GLOBAL_CHECKIN_BASE_PATH}/clear-history`,
})

const BODY_LIMIT = 64 * 1024

async function readJsonBody(req: IncomingMessage, limit = BODY_LIMIT): Promise<Record<string, unknown>> {
  const declared = Number(req.headers['content-length'] ?? 0)
  if (Number.isFinite(declared) && declared > limit) throw new GlobalCheckinError('INVALID_ARGS', '请求体过大')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string)
    size += part.length
    if (size > limit) throw new GlobalCheckinError('INVALID_ARGS', '请求体过大')
    chunks.push(part)
  }
  if (size === 0) return {}
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new GlobalCheckinError('INVALID_ARGS', '请求体不是合法的 JSON')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new GlobalCheckinError('INVALID_ARGS', '请求体必须是 JSON 对象')
  }
  return parsed as Record<string, unknown>
}

function accountForTool(account: {
  id: string, name: string, status: string, needsRelogin: boolean,
  cached: { todayCheckedIn: boolean, lastClaimCredit: number, todayCredit: number, totalCredits: number,
    streakDays: number, cumulativeDays: number, availableCredits: number | null, lastError: string } | null,
}): Record<string, unknown> {
  const cached = account.cached ?? {
    todayCheckedIn: false, lastClaimCredit: 0, todayCredit: 0, totalCredits: 0,
    streakDays: 0, cumulativeDays: 0, availableCredits: null, lastError: '',
  }
  const out: Record<string, unknown> = {
    id: account.id,
    name: account.name,
    status: account.status,
    todayCheckedIn: cached.todayCheckedIn === true,
    credit: Number(cached.lastClaimCredit) || 0,
    todayCredit: Number(cached.todayCredit) || 0,
    totalCredits: Number(cached.totalCredits) || 0,
    streakDays: Number(cached.streakDays) || 0,
    cumulativeDays: Number(cached.cumulativeDays) || 0,
    message: account.needsRelogin
      ? '登录态失效，请在插件的 WorkBuddy 设置中重新登录该账号'
      : typeof cached.lastError === 'string' ? cached.lastError : '',
  }
  if (Number.isFinite(cached.availableCredits)) out['availableCredits'] = Number(cached.availableCredits)
  return out
}

function rowForTool(row: GlobalCheckinRow): Record<string, unknown> {
  const checked = row.status === 'claimed' || row.status === 'already'
  const out: Record<string, unknown> = {
    id: row.accountId,
    name: row.accountName,
    status: row.status,
    todayCheckedIn: checked,
    credit: Number(row.credit) || 0,
    todayCredit: Number(row.todayCredit) || 0,
    totalCredits: Number(row.totalCredits) || 0,
    streakDays: Number(row.streakDays) || 0,
    cumulativeDays: Number(row.cumulativeDays) || 0,
    message: typeof row.message === 'string' ? row.message : '',
  }
  if (typeof row.availableCredits === 'number' && Number.isFinite(row.availableCredits)) {
    out['availableCredits'] = row.availableCredits
  }
  return out
}

function describeAccounts(accounts: readonly Record<string, unknown>[]): string[] {
  const creditsText = (account: Record<string, unknown>) =>
    typeof account['availableCredits'] === 'number' ? `，可用 ${account['availableCredits']}` : ''
  const lines: string[] = []
  for (const account of accounts) {
    const name = String(account['name'] ?? '')
    const status = String(account['status'] ?? '')
    const todayCredit = Number(account['todayCredit']) || 0
    if (status === 'claimed') {
      lines.push(`- ${name}：新签成功 +${Number(account['credit']) || 0}（今日共 +${todayCredit}${creditsText(account)}）`)
    } else if (status === 'already' || status === 'checked') {
      lines.push(`- ${name}：今日已签（今日 +${todayCredit}${creditsText(account)}）`)
    } else if (status === 'skipped') {
      lines.push(`- ${name}：已跳过${account['message'] ? `（${account['message']}）` : ''}`)
    } else if (status === 'failed') {
      lines.push(`- ${name}：失败${account['message'] ? `（${account['message']}）` : ''}`)
    } else if (status === 'pending') {
      lines.push(`- ${name}：今日待签（可用 ${typeof account['availableCredits'] === 'number' ? account['availableCredits'] : '未知'}）`)
    } else {
      lines.push(`- ${name}：${account['message'] || '状态未知'}`)
    }
  }
  return lines
}

/** Agent tool name, unified with the plugin id. */
export const GLOBAL_CHECKIN_TOOL_NAME = 'dsh_workbuddy_account'

export function createGlobalCheckinTool(
  selector: EngineSelector,
  logger?: { info?(message: string): void },
): BridgeToolDefinition {
  const accountSchema = {
    type: 'object',
    properties: {
      id: { type: 'string' }, name: { type: 'string' }, status: { type: 'string' },
      todayCheckedIn: { type: 'boolean' }, credit: { type: 'number' }, todayCredit: { type: 'number' },
      totalCredits: { type: 'number' }, availableCredits: { type: 'number' },
      streakDays: { type: 'number' }, cumulativeDays: { type: 'number' }, message: { type: 'string' },
    },
    required: ['id', 'name', 'status', 'todayCheckedIn', 'credit', 'todayCredit', 'totalCredits', 'streakDays', 'cumulativeDays', 'message'],
    additionalProperties: false,
  }
  return {
    name: GLOBAL_CHECKIN_TOOL_NAME,
    description:
      'WorkBuddy 国内版/国际版每日签到与账号积分查询（dsh-workbuddy-account）。两区逻辑一致，账号列表来自本插件对应区域的 OAuth 插件态凭据库；只做签到与状态查询，不切换账号、不刷新或改写登录态。' +
      '用户说「签到」「领积分」「看看今天签了没」「查一下账号积分」时使用。' +
      'action=status 只读刷新所有（或指定）账号的今日签到状态；action=checkin 会真实签到：未签的账号领取奖励，已签的账号只刷新可用积分、不重复领取。' +
      'region 选择国内版 cn 或国际版 global（默认 global）；不确定账号 ID 时先调用 action=status。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'checkin'],
          description: 'status：只读查询今日签到状态与积分；checkin：立即为全部或指定账号签到。',
        },
        accountId: {
          type: 'string',
          description: '可选。只处理这个账号（取自 status 返回的 accounts[].id）；省略则处理全部国际版账号。',
        },
        region: {
          type: 'string',
          enum: ['cn', 'global'],
          description: '可选。cn=国内版，global=国际版（默认 global）；两区使用同一套签到逻辑。',
        },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          action: { type: 'string' }, message: { type: 'string' },
          total: { type: 'number' }, checkedIn: { type: 'number' }, pending: { type: 'number' },
          failed: { type: 'number' }, claimed: { type: 'number' }, already: { type: 'number' },
          creditsGained: { type: 'number' }, accounts: { type: 'array', items: accountSchema },
        },
        required: ['action', 'message', 'accounts'],
        additionalProperties: false,
      },
      render(_args: unknown, value: unknown) {
        const body = value as { message?: string, accounts?: Record<string, unknown>[] }
        const lines = [`**WorkBuddy Ai签到**：${body.message ?? ''}`]
        lines.push(...describeAccounts(Array.isArray(body.accounts) ? body.accounts : []))
        return [{ type: 'text', text: lines.join('\n') }]
      },
    },
    timeoutMs: 120_000,
    async execute(args: unknown): Promise<unknown> {
      if (args === null || typeof args !== 'object' || Array.isArray(args)) {
        throw new Error(`${GLOBAL_CHECKIN_TOOL_NAME}: 参数必须是对象`)
      }
      const input = args as Record<string, unknown>
      const action = input['action']
      if (action !== 'status' && action !== 'checkin') {
        throw new Error(`${GLOBAL_CHECKIN_TOOL_NAME}: action 必须是 status 或 checkin`)
      }
      if (input['accountId'] !== undefined && typeof input['accountId'] !== 'string') {
        throw new Error(`${GLOBAL_CHECKIN_TOOL_NAME}: accountId 必须是字符串`)
      }
      if (input['region'] !== undefined && input['region'] !== 'cn' && input['region'] !== 'global') {
        throw new Error(`${GLOBAL_CHECKIN_TOOL_NAME}: region 必须是 cn 或 global`)
      }
      const region: WorkBuddyRegion = input['region'] === 'cn' ? 'cn' : 'global'
      const engine = engineOf(selector, region)
      const accountId = typeof input['accountId'] === 'string' && input['accountId'].trim() !== ''
        ? input['accountId'].trim() : undefined

      if (action === 'status') {
        const refreshed = await engine.refreshStatuses({ accountId })
        if (!refreshed.ok) throw new Error(`${GLOBAL_CHECKIN_TOOL_NAME}: ${refreshed.error}`)
        const state = await engine.getState()
        const summary = state.summary
        const accounts = state.accounts.map(accountForTool)
        const creditsSummary = summary.availableCreditsKnown > 0
          ? `可用积分合计 ${summary.availableCredits}${summary.availableCreditsKnown < summary.total ? `（已读取 ${summary.availableCreditsKnown}/${summary.total} 个账号）` : ''}。`
          : '可用积分暂未读取。'
        const message = summary.total === 0
          ? '没有找到国际版账号。请先在插件的 WorkBuddy 设置中登录 WorkBuddy 国际版账号。'
          : `共 ${summary.total} 个国际版账号：今日已签 ${summary.checkedIn}，待签 ${summary.pending}，异常 ${summary.failed}；${creditsSummary}`
        return {
          action, message,
          total: summary.total, checkedIn: summary.checkedIn, pending: summary.pending, failed: summary.failed,
          claimed: 0, already: summary.checkedIn, creditsGained: 0, accounts,
        }
      }

      const result = await engine.runCheckin({ accountId, trigger: 'tool' })
      if (!result.ok) throw new Error(`${GLOBAL_CHECKIN_TOOL_NAME}: ${result.error}`)
      const state = await engine.getState()
      const run = result.run
      const summary = state.summary
      const accounts = (run?.rows ?? []).map(rowForTool)
      const s = run?.summary ?? { claimed: 0, already: 0, skipped: 0, failed: 0, creditsGained: 0 }
      const message = run?.scope === 'account'
        ? `账号 ${run.rows[0]?.accountName ?? ''}：${(s.claimed ?? 0) > 0 ? `签到成功 +${s.creditsGained ?? 0}` : (s.already ?? 0) > 0 ? '今日已签' : '签到未完成'}。`
        : `本次新签 ${s.claimed ?? 0} 个（+${s.creditsGained ?? 0} 积分），已签 ${s.already ?? 0} 个，失败 ${s.failed ?? 0} 个，跳过 ${s.skipped ?? 0} 个。`
      logger?.info?.(`${PLUGIN_ID}: global check-in tool finished (${run?.scope ?? 'all'})`)
      return {
        action, message,
        total: summary.total, checkedIn: summary.checkedIn, pending: summary.pending, failed: summary.failed,
        claimed: s.claimed ?? 0, already: s.already ?? 0, creditsGained: s.creditsGained ?? 0, accounts,
      }
    },
  }
}

/** Register the loopback-only settings routes for「WorkBuddy Ai签到」. */
export function registerGlobalCheckinRoutes(
  webCtx: { webServer: { register(route: unknown): () => void }, effect(fn: () => () => void, label?: string): () => void },
  selector: EngineSelector,
  trustedHosts: () => readonly string[],
  logger?: { warn?(message: string): void },
): void {
  type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>
  const engineFor = (req: IncomingMessage): GlobalCheckinEngine =>
    engineOf(selector, regionOfUrl(req.url))
  const raw = (spec: { path: string, method: 'GET' | 'POST' }, run: Handler): void => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: spec.path,
      handler: async (req: IncomingMessage, res: ServerResponse) => {
        if (req.method !== spec.method) {
          res.setHeader?.('Allow', spec.method)
          return json(res, 405, { error: 'method not allowed' })
        }
        if (!requireLoopback(req, res, { trustedHosts } as WorkBuddyStatusRouteOptions)) return
        try {
          await run(req, res)
        } catch (error: unknown) {
          logger?.warn?.(`${PLUGIN_ID}: global-checkin route ${spec.path} failed: ${redact(error, 120)}`)
          json(res, 500, { ok: false, error: redact(error) })
        }
      },
    }), `${PLUGIN_ID}: global-checkin ${spec.path}`)
  }

  raw({ path: GLOBAL_CHECKIN_ROUTES.health, method: 'GET' }, async (_req, res) => {
    json(res, 200, { ok: true, plugin: PLUGIN_ID, version: WORKBUDDY_ACCOUNT_VERSION })
  })
  raw({ path: GLOBAL_CHECKIN_ROUTES.state, method: 'GET' }, async (_req, res) => {
    json(res, 200, await engineFor(_req).getState())
  })
  raw({ path: GLOBAL_CHECKIN_ROUTES.checkin, method: 'POST' }, async (req, res) => {
    const body = await readJsonBody(req)
    if (body['accountId'] !== undefined && typeof body['accountId'] !== 'string') {
      return json(res, 400, { ok: false, error: 'accountId 必须是字符串' })
    }
    const accountId = typeof body['accountId'] === 'string' && body['accountId'].trim() !== ''
      ? body['accountId'].trim() : undefined
    // `region=all` (and omitted accountId): check in ALL plugin OAuth accounts
    // across BOTH regions. Each engine's `checkinOne` skips accounts already
    // checked in today (`already`, no second claim).
    if (isAllRegions(req.url) && accountId === undefined) {
      const engines = enginesOf(selector)
      const results = []
      for (const target of engines) results.push(await target.runCheckin({ trigger: 'manual' }))
      const failed = results.find(r => !r.ok && !r.run)
      const run = mergeRuns(results.map(r => r.run))
      if (failed && !failed.busy && failed.code !== 'NOT_FOUND') {
        return json(res, 400, { ok: false, error: failed.error, run })
      }
      return json(res, 200, {
        ok: true,
        run,
        runs: results.map(r => r.run).filter(Boolean),
        state: await engines[0]!.getState(),
        ...'runCheckin' in selector ? {} : { states: { cn: await selector.cn.getState(), global: await selector.global.getState() } },
      })
    }
    const engine = engineFor(req)
    const result = await engine.runCheckin({ accountId, trigger: 'manual' })
    if (!result.ok) {
      return json(res, result.busy ? 409 : result.code === 'NOT_FOUND' ? 404 : 400, {
        ...result, state: await engine.getState(),
      })
    }
    json(res, 200, { ...result, state: await engine.getState() })
  })
  raw({ path: GLOBAL_CHECKIN_ROUTES.refresh, method: 'POST' }, async (req, res) => {
    const body = await readJsonBody(req)
    if (body['accountId'] !== undefined && typeof body['accountId'] !== 'string') {
      return json(res, 400, { ok: false, error: 'accountId 必须是字符串' })
    }
    const accountId = typeof body['accountId'] === 'string' && body['accountId'].trim() !== ''
      ? body['accountId'].trim() : undefined
    const freshWindowMs = typeof body['freshWindowMs'] === 'number' && Number.isFinite(body['freshWindowMs'])
      ? Math.max(0, Math.min(24 * 3_600_000, body['freshWindowMs'])) : 0
    if (isAllRegions(req.url) && accountId === undefined) {
      const engines = enginesOf(selector)
      const results = []
      for (const target of engines) results.push(await target.refreshStatuses({ freshWindowMs }))
      return json(res, 200, {
        ok: true,
        run: mergeRuns(results.map(r => r.run)),
        state: await engines[0]!.getState(),
      })
    }
    const engine = engineFor(req)
    const result = await engine.refreshStatuses({ accountId, freshWindowMs })
    if (!result.ok) {
      return json(res, result.busy ? 409 : result.code === 'NOT_FOUND' ? 404 : 400, {
        ...result, state: await engine.getState(),
      })
    }
    json(res, 200, { ...result, state: await engine.getState() })
  })
  raw({ path: GLOBAL_CHECKIN_ROUTES.balances, method: 'POST' }, async (req, res) => {
    const body = await readJsonBody(req)
    const entries = body['entries']
    if (!Array.isArray(entries) || entries.length > 200) {
      return json(res, 400, { ok: false, error: 'entries 必须是长度不超过 200 的数组' })
    }
    const clean: { accountId: string, availableCredits: number, atMs?: number }[] = []
    for (const item of entries) {
      if (item === null || typeof item !== 'object' || Array.isArray(item)) {
        return json(res, 400, { ok: false, error: 'entries 元素必须是对象' })
      }
      const row = item as Record<string, unknown>
      const id = typeof row['accountId'] === 'string' ? row['accountId'].trim() : ''
      const credits = Number(row['availableCredits'])
      if (id === '' || !Number.isFinite(credits)) {
        return json(res, 400, { ok: false, error: 'entries 元素必须包含 accountId 与有限 availableCredits' })
      }
      clean.push({
        accountId: id, availableCredits: credits,
        ...typeof row['atMs'] === 'number' && Number.isFinite(row['atMs']) ? { atMs: row['atMs'] } : {},
      })
    }
    const engine = engineFor(req)
    const result = await engine.syncBalances(clean)
    json(res, 200, { ok: true, updated: result.updated, state: await engine.getState() })
  })
  raw({ path: GLOBAL_CHECKIN_ROUTES.settings, method: 'POST' }, async (req, res) => {
    const engine = engineFor(req)
    const body = await readJsonBody(req)
    const patch = body['settings'] && typeof body['settings'] === 'object' && !Array.isArray(body['settings'])
      ? body['settings'] : body
    try {
      // Settings are SHARED by both regions: one change applies to domestic and
      // international together, so the two engines always hold the same values.
      const all: GlobalCheckinEngine[] = 'runCheckin' in selector
        ? [selector]
        : [selector.cn, selector.global]
      // Normalize the patch ONCE, then give BOTH engines the same complete
      // settings object, so a partial patch can never leave the two regions
      // holding different values.
      const merged = await all[0]!.updateSettings(patch)
      for (const target of all.slice(1)) {
        const current = (await target.getState()).settings
        if (JSON.stringify(current) !== JSON.stringify(merged)) await target.updateSettings(merged)
      }
      return json(res, 200, { ok: true, state: await engine.getState() })
    } catch (error: unknown) {
      if (error instanceof GlobalCheckinError) return json(res, 400, { ok: false, error: error.message })
      throw error
    }
  })
  raw({ path: GLOBAL_CHECKIN_ROUTES.clearHistory, method: 'POST' }, async (req, res) => {
    await readJsonBody(req)
    // `region=all` clears both regions' persistent CHECK-IN history files in one
    // click from the merged settings card (never the pool's in-memory activity
    // log, which has its own separate clear button); `region=cn|global` clears
    // only that region's engine.
    if (isAllRegions(req.url)) {
      const targets = enginesOf(selector)
      for (const target of targets) await target.clearHistory()
      return json(res, 200, {
        ok: true,
        ...'runCheckin' in selector ? { state: await targets[0]!.getState() } : {
          states: { cn: await selector.cn.getState(), global: await selector.global.getState() },
        },
      })
    }
    const engine = engineFor(req)
    await engine.clearHistory()
    json(res, 200, { ok: true, state: await engine.getState() })
  })
}
