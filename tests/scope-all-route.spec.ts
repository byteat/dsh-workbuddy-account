/**
 * The pool batch route's `scope: 'all'` forwarding: growth/test act on every
 * plugin OAuth account in the region and do not require any pool membership.
 */
import { Readable } from 'node:stream'
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import { registerWorkBuddyStatusRoute } from '../src/web-status.ts'
import { WORKBUDDY_POOL_PATH } from '../src/status-paths.ts'

interface CapturedEntry { path: string, handler: (req: never, res: never) => Promise<void> | void }

async function mountPoolRoute(pool: Record<string, unknown>): Promise<CapturedEntry['handler']> {
  const captured: CapturedEntry[] = []
  const FakeWebServer = {
    name: 'webServer',
    inject: [] as const,
    apply(ctx: Context) {
      ctx.provide('webServer', { register: (entry: CapturedEntry) => { captured.push(entry); return () => {} } })
    },
  }
  const ctx = new Context()
  await ctx.plugin(FakeWebServer)
  registerWorkBuddyStatusRoute(ctx, {
    store: () => ({ accounts: async () => [], credentialFor: async () => undefined }) as never,
    client: { fetchCredits: async () => ({ total: 0, packages: [], expiringSoon: 0 }) } as never,
    displayModels: () => [{ id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 1 } as never],
    enabledModelIds: () => ['glm-5.3'],
    imageModelIds: () => [],
    offModelIds: () => [],
    contextBudgets: () => ({}),
    regionEnabled: () => true,
    pool: pool as never,
  })
  await ctx.fiber.dispose()
  const route = captured.find(entry => entry.path === WORKBUDDY_POOL_PATH)
  if (route === undefined) throw new Error('pool route was not registered')
  return route.handler
}

async function post(handler: CapturedEntry['handler'], action: string, body: unknown): Promise<{ status: number, body: string }> {
  let statusCode = 0
  let payload = ''
  const req = Object.assign(
    Readable.from([Buffer.from(JSON.stringify(body))]),
    {
      method: 'POST',
      url: `${WORKBUDDY_POOL_PATH}?region=cn&action=${action}`,
      headers: { host: '127.0.0.1:62283', origin: 'http://127.0.0.1' },
    },
  )
  const res = {
    writeHead: (s: number) => { statusCode = s },
    write: (chunk: string) => { payload += chunk },
    end: (b?: string) => { if (b !== undefined) payload += b },
  }
  await handler(req as never, res as never)
  return { status: statusCode, body: payload }
}

describe('pool batch route default checked-members scope and explicit scope=all', () => {
  it('defaults to checked members (refusing an empty pool) and forwards scope all only when explicitly requested', async () => {
    const growthRun = vi.fn(async (_region: string, _action: string, _scope?: string) => [{ accountId: 'a', accountName: 'A', status: 'done', credit: 10 }])
    const handler = await mountPoolRoute({
      preferences: () => ({ enabled: true, targetModelId: '', memberAccountIds: [], orderAccountIds: [] }),
      members: async () => [],
      effectiveMemberAccountIds: async () => [],
      growthRun,
      checkinSupported: () => true,
    })
    const response = await post(handler, 'growth-redeem', { scope: 'all' })
    expect(response.status).toBe(200)
    expect(growthRun).toHaveBeenCalledWith('cn', 'growth-redeem', 'all')

    // The default (no scope) is the checked members: an empty pool is refused.
    const legacy = await post(handler, 'growth-redeem', {})
    expect(legacy.status).toBe(409)
    expect(growthRun).toHaveBeenCalledTimes(1)
  })

  it('defaults test to checked members and forwards scope all only when explicitly requested', async () => {
    const test = vi.fn(async (_region: string, _modelId: string, _onRow?: unknown, _scope?: string) => [])
    const handler = await mountPoolRoute({
      preferences: () => ({ enabled: true, targetModelId: 'glm-5.3', memberAccountIds: [], orderAccountIds: [] }),
      members: async () => [],
      effectiveMemberAccountIds: async () => [],
      catalog: () => [{ id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 1 }],
      observedModel: () => undefined,
      growthRun: async () => [],
      test,
      checkinSupported: () => true,
    })
    const response = await post(handler, 'test', { scope: 'all' })
    expect(response.status).toBe(200)
    expect(test).toHaveBeenCalledTimes(1)
    expect(test.mock.calls[0]?.[0]).toBe('cn')
    expect(test.mock.calls[0]?.[3]).toBe('all')

    const legacy = await post(handler, 'test', {})
    expect(legacy.status).toBe(409)
    expect(test).toHaveBeenCalledTimes(1)
  })

  it('scope=all test is not blocked when the REQUESTING region has no probe target (each region resolves its own)', async () => {
    // The top-row 「测试账号」 must cover the other region even when the active
    // tab's region has no free/observed/saved target. The route used to resolve
    // the target only for the requesting region and answer 409 before the host
    // ever looked at the other one. With scope=all the target gate is deferred
    // to `pool.test`, which resolves per region; the route forwards `''` (no
    // borrowed model from this region) and the explicit `all` scope.
    const test = vi.fn(async (_region: string, _modelId: string, _onRow?: unknown, _scope?: string) => [])
    const handler = await mountPoolRoute({
      preferences: () => ({ enabled: true, targetModelId: '', memberAccountIds: [], orderAccountIds: [] }),
      members: async () => [],
      effectiveMemberAccountIds: async () => [],
      catalog: () => [],
      observedModel: () => undefined,
      growthRun: async () => [],
      test,
      checkinSupported: () => true,
    })
    const response = await post(handler, 'test', { scope: 'all' })
    expect(response.status).toBe(200)
    expect(test).toHaveBeenCalledTimes(1)
    expect(test.mock.calls[0]?.[0]).toBe('cn')
    expect(test.mock.calls[0]?.[1]).toBe('')
    expect(test.mock.calls[0]?.[3]).toBe('all')
    // The header line omits modelId (JSON.stringify drops undefined) rather
    // than claiming a model this region never resolved.
    expect(response.body).toContain('"action":"test"')
    expect(response.body).not.toContain('"modelId"')

    // Without scope=all the same request is still refused by the target gate.
    const legacy = await post(handler, 'test', {})
    expect(legacy.status).toBe(409)
    expect(test).toHaveBeenCalledTimes(1)
  })
})
