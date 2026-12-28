/**
 * Full export/import end-to-end against the real `apply()` + real transfer
 * routes: both regions' accounts, all settings categories, sanitized check-in
 * state, legacy compatibility, and region-keyed write-back.
 */
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { WorkBuddyCredentialStore } from '../src/auth.ts'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as WorkBuddy from '../src/index.ts'
import { WORKBUDDY_TRANSFER_PATH } from '../src/status-paths.ts'
import { deviceSaltPath } from '../src/device-salt.ts'
import { saveGlobalCheckinState } from '../src/global-checkin.ts'

interface Route { path: string, handler: (req: never, res: never) => Promise<void> | void }
let routes: Route[] = []
let context: Context | undefined
let liveConfig: Record<string, unknown> = {}
let root = ''

const FakeWebServer = {
  name: 'webServer',
  inject: [] as const,
  apply(ctx: Context) {
    ctx.provide('webServer', {
      register: (entry: Route) => { routes.push(entry); return () => {} },
    })
  },
}

const FakeSettings = {
  name: 'settings',
  inject: [] as const,
  apply(ctx: Context) {
    ctx.provide('settings', {
      describe: () => [{ ns: 'workbuddy', value: liveConfig }],
      mutate: async (_ns: string, ops: { path: string[], value: unknown }[]) => {
        for (const op of ops) liveConfig[op.path[0] as string] = op.value
      },
      configure: () => {},
    })
  },
}

async function mount(config: Record<string, unknown> = {}): Promise<void> {
  routes = []
  liveConfig = { ...config }
  context = new Context()
  await context.plugin(FakeWebServer)
  await context.plugin(FakeSettings)
  WorkBuddy.apply(context, liveConfig as WorkBuddy.Config)
  await new Promise(resolve => setTimeout(resolve, 0))
}

async function call(action: 'export' | 'preview' | 'import', body: Record<string, unknown>): Promise<{ status: number, body: Record<string, unknown> }> {
  const route = routes.find(entry => entry.path === WORKBUDDY_TRANSFER_PATH)
  if (route === undefined) throw new Error('transfer route not mounted')
  let statusCode = 0
  let payload = ''
  const req = Object.assign(
    Readable.from([Buffer.from(JSON.stringify(body))]),
    { method: 'POST', url: `${WORKBUDDY_TRANSFER_PATH}?region=cn&action=${action}`, headers: { host: '127.0.0.1:62283' } },
  )
  const res = {
    writeHead: (s: number) => { statusCode = s },
    write: () => {},
    end: (b?: string) => { payload = b ?? '' },
  }
  await route.handler(req as never, res as never)
  return { status: statusCode, body: JSON.parse(payload || '{}') as Record<string, unknown> }
}

/** Seed one plugin OAuth credential for a region via the real store. */
async function writeVault(region: 'cn' | 'global', id: string, uid: string, domain: string, token: string): Promise<void> {
  const store = new WorkBuddyCredentialStore({
    region,
    refresh: async () => { throw new Error('no refresh in this test') },
  })
  await store.addOAuthAccount({
    accessToken: token,
    refreshToken: `${token}-refresh`,
    expiresAtMs: Date.now() + 86_400_000,
    domain,
    uid,
    uin: `1000000000${uid.slice(-3)}`,
    nickname: `账号-${region}-${uid}`,
  }, 'plugin')
  void id
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'wb-transfer-full-'))
  process.env['DSH_HOME'] = root
})
afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  delete process.env['DSH_HOME']
  // An in-flight atomic-write lock file can linger briefly after fiber dispose
  // on busy CI hosts; retry the recursive removal instead of flaking ENOTEMPTY.
  await rm(root, { force: true, recursive: true, maxRetries: 8, retryDelay: 50 })
})

describe('full export and restore of all accounts and settings', () => {
  it('exports both regions\' accounts and every settings category, with no token in settings', async () => {
    await writeVault('cn', 'id-cn-1', 'uid-cn-1', 'www.codebuddy.cn', 'token-cn-1')
    await writeVault('global', 'id-gl-1', 'uid-gl-1', 'www.workbuddy.ai', 'token-gl-1')
    await writeFile(join(root, '.workbuddy-device.json'), JSON.stringify({ version: 1, salt: 'a'.repeat(64) }), 'utf8')
    const stateDir = join(root, 'dsh-workbuddy-account')
    await mkdir(stateDir, { recursive: true })
    await saveGlobalCheckinState(stateDir, {
      version: 2,
      settings: { autoCheckin: true, checkinHour: 9, retryMinutes: 30, minSpacingMs: 600, includeAccountIds: [], excludeAccountIds: [] },
      cache: { 'id-cn-1': { name: '昵称A', uid: 'uid-cn-1', todayCheckedIn: true, availableCredits: 100 } as never },
      history: [],
      lastRun: null,
      dailyTarget: null,
    }, 'cn-checkin.json')
    await mount({
      sidebarPanel: true,
      pollIntervalMs: 300_000,
      regions: {
        cn: { enabled: true, pool: { enabled: true, growthRedeem: true }, cnBase: 'https://www.codebuddy.cn' },
        global: { enabled: true, pool: { enabled: false } },
      },
      accounts: { cn: 'id-cn-1', global: 'id-gl-1' },
    })

    const exported = await call('export', { all: true })
    expect(exported.status).toBe(200)
    const accounts = exported.body['accounts'] as { access_token: string, region?: string }[]
    expect(accounts.map(a => a.region).sort()).toEqual(['cn', 'global'])
    expect(accounts.map(a => a.access_token).sort()).toEqual(['token-cn-1', 'token-gl-1'])

    const settings = exported.body['settings'] as Record<string, any>
    expect(settings.version).toBe(1)
    expect(settings.shared).toMatchObject({ sidebarPanel: true, pollIntervalMs: 300_000 })
    expect(settings.regions.cn).toMatchObject({ enabled: true, cnBase: 'https://www.codebuddy.cn' })
    expect(settings.regions.cn.pool).toMatchObject({ enabled: true, growthRedeem: true })
    expect(settings.regions.global.pool).toMatchObject({ enabled: false })
    expect(settings.accounts).toEqual({ cn: 'id-cn-1', global: 'id-gl-1' })
    expect(settings.checkin.cn.cache['id-cn-1']).not.toHaveProperty('name')
    expect(settings.checkin.cn.cache['id-cn-1']).not.toHaveProperty('uid')
    expect(settings.deviceSalt?.salt).toBe('a'.repeat(64))
    expect(JSON.stringify(settings)).not.toContain('token-cn-1')
    expect(JSON.stringify(settings)).not.toContain('昵称A')

    const preview = await call('preview', { text: JSON.stringify(exported.body) })
    expect(preview.status).toBe(200)
    expect(preview.body['hasSettings']).toBe(true)
    expect(preview.body['settingsCategories']).toEqual(['shared', 'regions', 'accounts', 'checkin', 'deviceSalt'])
    expect((preview.body['accounts'] as any[]).map(a => a.region).sort()).toEqual(['cn', 'global'])
  })

  it('restores accounts by region, deduplicates, and writes shared + region settings to their own keys', async () => {
    await writeVault('cn', 'id-existing', 'uid-existing', 'www.codebuddy.cn', 'token-existing')
    await mount({ sidebarPanel: false, regions: {}, accounts: {} })
    const file = {
      accounts: [
        { access_token: 'token-cn-new', uid: 'uid-cn-new', domain: 'www.codebuddy.cn', region: 'cn', auth_raw: { account: { uid: 'uid-cn-new', uin: '100000000001' } } },
        { access_token: 'token-gl-new', uid: 'uid-gl-new', domain: 'www.workbuddy.ai', region: 'global', auth_raw: { account: { uid: 'uid-gl-new', uin: '100000000002' } } },
        { access_token: 'token-cn-new', uid: 'uid-cn-new', domain: 'www.codebuddy.cn', region: 'cn', auth_raw: { account: { uid: 'uid-cn-new', uin: '100000000001' } } },
      ],
      settings: {
        version: 1,
        shared: { sidebarPanel: true, unknownKey: 'ignored' },
        regions: { cn: { pool: { enabled: true, growthRedeem: true } }, global: { enabled: true } },
        accounts: { cn: 'id-cn-new' },
        checkin: { cn: { version: 2, settings: { autoCheckin: true, checkinHour: 7, retryMinutes: 15, minSpacingMs: 600, includeAccountIds: [], excludeAccountIds: [] }, cache: {}, history: [] } },
        deviceSalt: { version: 1, salt: 'b'.repeat(64) },
      },
    }
    const imported = await call('import', { text: JSON.stringify(file), indexes: [0, 1, 2], settings: true })
    expect(imported.status).toBe(200)
    expect(imported.body['imported']).toBe(3)
    // Both regions' vaults have the restored account, and the old CN entry survives.
    const cnNames = await readdirSafe(join(root, 'workbuddy-vault', 'cn'))
    const glNames = await readdirSafe(join(root, 'workbuddy-vault', 'global'))
    expect(cnNames).toHaveLength(2)
    expect(glNames).toHaveLength(1)
    expect(liveConfig['sidebarPanel']).toBe(true)
    expect(liveConfig['unknownKey']).toBeUndefined()
    expect((liveConfig['regions'] as any).cn.pool).toMatchObject({ enabled: true, growthRedeem: true })
    expect((liveConfig['regions'] as any).global.enabled).toBe(true)
    expect((liveConfig['accounts'] as any).cn).toBe('id-cn-new')
    expect(await readFile(deviceSaltPath(), 'utf8')).toContain('b'.repeat(64))
    const cnState = JSON.parse(await readFile(join(root, 'dsh-workbuddy-account', 'cn-checkin.json'), 'utf8'))
    expect(cnState.settings).toMatchObject({ checkinHour: 7, retryMinutes: 15 })
  })

  it('accepts legacy files (bare array) without touching settings', async () => {
    await mount({ sidebarPanel: false, regions: {}, accounts: {} })
    const legacy = JSON.stringify([{ access_token: 'token-legacy', uid: 'uid-legacy', domain: 'www.codebuddy.cn', auth_raw: { account: { uid: 'uid-legacy', uin: '100000000003' } } }])
    const imported = await call('import', { text: legacy, indexes: [0], settings: true })
    expect(imported.status).toBe(200)
    expect(imported.body['imported']).toBe(1)
    expect(liveConfig['sidebarPanel']).toBe(false)
    expect(liveConfig['regions']).toEqual({})
  })

  it('reports per-category settings errors without aborting the account import', async () => {
    await mount({ regions: {}, accounts: {} })
    const file = {
      accounts: [{ access_token: 'token-ok', uid: 'uid-ok', domain: 'www.codebuddy.cn', region: 'cn', auth_raw: { account: { uid: 'uid-ok', uin: '100000000004' } } }],
      settings: { version: 1, shared: { sidebarPanel: true }, checkin: { cn: 'not-an-object' } },
    }
    const imported = await call('import', { text: JSON.stringify(file), indexes: [0], settings: true })
    expect(imported.status).toBe(200)
    expect(imported.body['imported']).toBe(1)
    expect(imported.body['settingsApplied']).toContain('sidebarPanel')
    expect((imported.body['settingsErrors'] as string[]).some(msg => msg.includes('checkin.cn'))).toBe(true)
  })

  it('full export deduplicates accounts by id across regions and respects accountIds selection', async () => {
    await writeVault('cn', 'shared-id', 'uid-shared', 'www.codebuddy.cn', 'token-cn-shared')
    await mount({})
    const first = await call('export', { all: true })
    expect(first.status).toBe(200)
    const accounts = first.body['accounts'] as { access_token: string }[]
    const ids = accounts.map(a => a.access_token)
    expect(ids.length).toBe(1)
    // Explicit selection filter also applies in full export.
    const none = await call('export', { all: true, accountIds: ['missing-id'] })
    expect(none.status).toBe(409)
  })

})

async function readdirSafe(dir: string): Promise<string[]> {
  try { return (await import('node:fs/promises')).readdir(dir) } catch { return [] }
}
