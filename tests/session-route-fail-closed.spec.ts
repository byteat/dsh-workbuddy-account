/**
 * Regression for the 1.5.0 403: session routing stays authoritative (no silent
 * switch to the global account), but a session with no usable account MUST NOT
 * produce a 403 that the host renders as 「API密钥无效」. The mounted plugin is
 * driven through the real adapter -> shim path with a sessions service standing
 * in for DSH 0.3.0-rc.5.
 *
 * - explicit 「跟随全局」 preference -> legacy global selection, 200
 * - normal session with an available manual preference -> that account serves, 200
 * - unknown session / lookup throws -> pool auto selection still serves a
 *   normal account (no 409 on healthy accounts)
 * - unavailable manual preference -> fail closed 409 with actionable message
 */
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as WorkBuddy from '../src/index.ts'
import { WorkBuddyUpstreamClient } from '../src/upstream.ts'
import { seedPluginVaultAccount } from './plugin-vault-seed.ts'
import { writePoolCredits } from '../src/account-pool-store.ts'
import { SESSION_ACCOUNT_PATH } from '../src/status-paths.ts'

let context: Context | undefined
let previousDshHome: string | undefined
const adapters: Record<string, {
  stream: (options: unknown) => AsyncIterable<{ type?: string, error?: unknown, reason?: { kind?: string } }>
}> = {}
const routes: { path: string, handler: (req: never, res: never) => unknown }[] = []

const FakeWebServer = {
  name: 'webServer', inject: [] as const,
  apply(ctx: Context) { ctx.provide('webServer', { register: (entry: never) => { routes.push(entry); return () => {} } } as never) },
}
const FakeSettings = {
  name: 'settings', inject: [] as const,
  apply(ctx: Context) {
    const state: Record<string, unknown> = {}
    ctx.provide('settings', {
      describe: () => [{ ns: 'dsh-workbuddy-account', value: { ...state } }],
      mutate: async (_ns: string, ops: { path: string[], value: unknown }[]) => { for (const op of ops) state[op.path[0] as string] = op.value },
      configure: () => {},
    } as never)
  },
}
const FakeLlm = {
  name: 'llm', inject: [] as const,
  apply(ctx: Context) {
    ctx.provide('llm', new Proxy({
      registerAdapter: (providers: string[], adapter: never) => { for (const p of providers) adapters[p] = adapter; return () => {} },
      registerConfigurableProviders: () => () => {},
      registerModelDiscovery: () => () => {},
    }, { get: (t: Record<string, unknown>, k: string) => k in t ? t[k] : () => () => {} }) as never)
  },
}

function sseResponse(): Response {
  const first = { choices: [{ index: 0, delta: { content: 'hi' }, finish_reason: null }] }
  const last = { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }
  return new Response(`data: ${JSON.stringify(first)}\n\ndata: ${JSON.stringify(last)}\n\ndata: [DONE]\n\n`)
}

async function mountPlugin(config: Record<string, unknown>, sessions: unknown): Promise<void> {
  const ctx = new Context()
  await ctx.plugin(FakeWebServer)
  await ctx.plugin(FakeSettings)
  await ctx.plugin(FakeLlm)
  ctx.provide('sessions', sessions as never)
  WorkBuddy.apply(ctx, config as never)
  context = ctx
  for (let i = 0; i < 150 && adapters['workbuddy'] === undefined; i++) await new Promise(resolve => setTimeout(resolve, 20))
  expect(adapters['workbuddy'], 'adapter registered').toBeDefined()
}

async function callModel(sessionId: string): Promise<{ events: string[] }> {
  const events: string[] = []
  for await (const chunk of adapters['workbuddy']!.stream({
    provider: 'workbuddy', model: 'hy4std',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }], timestamp: 0 }],
    sessionId, signal: new AbortController().signal,
  })) {
    if (typeof chunk.type === 'string') events.push(chunk.type)
    if (chunk.type === 'finish') {
      const failure = (chunk.reason as { failure?: { code?: string, message?: string } } | undefined)?.failure
      events.push(`finish:${String(chunk.reason?.kind)}:${String(failure?.code)}`)
      if (failure?.message !== undefined) events.push(`message:${failure.message}`)
    }
    if (events.length > 40) break
  }
  return { events }
}

async function postSessionAccount(body: Record<string, unknown>): Promise<{ status: number, payload: string }> {
  const route = routes.find(entry => entry.path === SESSION_ACCOUNT_PATH)
  expect(route, 'session-account route registered').toBeDefined()
  let statusCode = 0
  let payload = ''
  const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), {
    method: 'POST', url: `${SESSION_ACCOUNT_PATH}?region=cn`, headers: { host: '127.0.0.1:62283', 'content-type': 'application/json' },
  })
  const res = { writeHead: (s: number) => { statusCode = s }, write: () => {}, end: (b?: string) => { payload += b ?? '' } }
  await route!.handler(req as never, res as never)
  return { status: statusCode, payload }
}

beforeEach(async () => {
  for (const key of Object.keys(adapters)) delete adapters[key]
  routes.length = 0
  previousDshHome = process.env['DSH_HOME']
  process.env['DSH_HOME'] = await mkdtemp(join(tmpdir(), 'wb-session-fallback-home-'))
})
afterEach(async () => {
  vi.restoreAllMocks()
  await context?.fiber.dispose()
  context = undefined
  if (previousDshHome === undefined) delete process.env['DSH_HOME']
  else process.env['DSH_HOME'] = previousDshHome
})

describe('session account routing stays authoritative without blocking healthy accounts', () => {
  it('routes a live session with an available manual preference to that exact account', async () => {
    const firstId = await seedPluginVaultAccount({ region: 'cn', uid: 'uid-1', uin: '100000000001', nickname: 'Alpha', accessToken: 'fixture-alpha', domain: 'www.codebuddy.cn' })
    await seedPluginVaultAccount({ region: 'cn', uid: 'uid-2', uin: '100000000002', nickname: 'Beta', accessToken: 'fixture-beta', domain: 'www.codebuddy.cn' })
    const used: string[] = []
    vi.spyOn(WorkBuddyUpstreamClient.prototype, 'chatStream').mockImplementation(async credential => {
      used.push(credential.uid ?? '')
      return { ok: true, response: sseResponse() } as never
    })
    const session = { id: 'sess-manual-ok', header: { createdAt: Date.now() } }
    await mountPlugin({ regions: { cn: { pool: { enabled: true, memberAccountIds: [firstId] } } } }, { get: (id: string) => id === session.id ? session : undefined })
    expect((await postSessionAccount({ session: session.id, field: 'choice', value: firstId })).status).toBe(200)
    const result = await callModel(session.id)
    expect(result.events).toContain('text-delta')
    expect(used).toEqual(['uid-1'])
  }, 30_000)

  it('follows the global selection when the session explicitly chooses 「跟随全局」', async () => {
    await seedPluginVaultAccount({ region: 'cn', uid: 'uid-1', uin: '100000000001', nickname: 'Alpha', accessToken: 'fixture-alpha', domain: 'www.codebuddy.cn' })
    let upstream = 0
    vi.spyOn(WorkBuddyUpstreamClient.prototype, 'chatStream').mockImplementation(async () => {
      upstream++
      return { ok: true, response: sseResponse() } as never
    })
    const session = { id: 'sess-follow', header: { createdAt: Date.now() } }
    await mountPlugin({}, { get: (id: string) => id === session.id ? session : undefined })
    expect((await postSessionAccount({ session: session.id, field: 'choice', value: 'follow' })).status).toBe(200)
    const result = await callModel(session.id)
    expect(result.events).toContain('text-delta')
    expect(upstream).toBe(1)
  }, 30_000)

  it('serves a healthy account via pool auto selection when the session is not in the host store', async () => {
    await seedPluginVaultAccount({ region: 'cn', uid: 'uid-1', uin: '100000000001', nickname: 'Alpha', accessToken: 'fixture-alpha', domain: 'www.codebuddy.cn' })
    let upstream = 0
    vi.spyOn(WorkBuddyUpstreamClient.prototype, 'chatStream').mockImplementation(async () => {
      upstream++
      return { ok: true, response: sseResponse() } as never
    })
    // Real DSH 0.3 host case: session lookup returns undefined for this id.
    await mountPlugin({ regions: { cn: { pool: { enabled: true, memberAccountIds: ['a'.repeat(24)] } } } }, { get: () => undefined })
    const result = await callModel('unknown-session')
    expect(result.events).toContain('text-delta')
    expect(result.events.join(' ')).not.toContain('会话账号')
    expect(upstream).toBe(1)
  }, 30_000)

  it('serves a healthy account via pool auto selection when the sessions lookup throws', async () => {
    await seedPluginVaultAccount({ region: 'cn', uid: 'uid-1', uin: '100000000001', nickname: 'Alpha', accessToken: 'fixture-alpha', domain: 'www.codebuddy.cn' })
    let upstream = 0
    vi.spyOn(WorkBuddyUpstreamClient.prototype, 'chatStream').mockImplementation(async () => {
      upstream++
      return { ok: true, response: sseResponse() } as never
    })
    await mountPlugin({}, { get: () => { throw new Error('session store unavailable') } })
    const result = await callModel('any-session')
    expect(result.events).toContain('text-delta')
    expect(upstream).toBe(1)
  }, 30_000)

  it('serves via pool auto selection when auto session availability sees a stale membership snapshot', async () => {
    const accountId = await seedPluginVaultAccount({ region: 'cn', uid: 'uid-1', uin: '100000000001', nickname: 'Alpha', accessToken: 'fixture-alpha', domain: 'www.codebuddy.cn' })
    let upstream = 0
    vi.spyOn(WorkBuddyUpstreamClient.prototype, 'chatStream').mockImplementation(async () => {
      upstream++
      return { ok: true, response: sseResponse() } as never
    })
    const session = { id: 'sess-auto-stale', header: { createdAt: Date.now() } }
    // Pool membership is correct, but the availability view uses a stale id:
    // the stricter session candidate list is empty while the pool itself is healthy.
    await mountPlugin({ regions: { cn: { pool: { enabled: true, memberAccountIds: [accountId, 'f'.repeat(24)] } } } }, { get: (id: string) => id === session.id ? session : undefined })
    expect((await postSessionAccount({ session: session.id, field: 'choice', value: 'auto' })).status).toBe(200)
    const result = await callModel(session.id)
    expect(result.events).toContain('text-delta')
    expect(upstream).toBe(1)
  }, 30_000)

  it('fails closed with an actionable 409 when an explicit manual preference is unavailable', async () => {
    const accountId = await seedPluginVaultAccount({ region: 'cn', uid: 'uid-1', uin: '100000000001', nickname: 'Alpha', accessToken: 'fixture-alpha', domain: 'www.codebuddy.cn' })
    let upstream = 0
    vi.spyOn(WorkBuddyUpstreamClient.prototype, 'chatStream').mockImplementation(async () => {
      upstream++
      return { ok: true, response: sseResponse() } as never
    })
    const session = { id: 'sess-manual', header: { createdAt: Date.now() } }
    await mountPlugin({ regions: { cn: { pool: { enabled: true, memberAccountIds: [accountId], creditFloor: 1000 } } } }, { get: (id: string) => id === session.id ? session : undefined })
    expect((await postSessionAccount({ session: session.id, field: 'choice', value: accountId })).status).toBe(200)
    await writePoolCredits('cn', [{ accountId, atMs: Date.now(), credits: { total: 10, expiringSoon: 0 } }])
    const result = await callModel(session.id)
    expect(result.events).toContain('finish:error:PI_AI_ERROR')
    expect(result.events.join(' ')).toContain('会话账号')
    expect(upstream).toBe(0)
  }, 30_000)
})
