/**
 * Regression tests for dropping `owner: 'desktop'` accounts:
 *
 * 1. Desktop auth files are never copied into the plugin vault; legacy
 *    `owner: 'desktop'` vault files (and unproven ownerless vault files) are
 *    deleted from disk on scan while `.dismissed.json` and `.tmp` files and the
 *    desktop app's own `.info` files are left untouched.
 * 2. `store.accounts()`, usage `status.accounts` and `exportAccounts` (full,
 *    explicit subset, and single-region) all report the same 5 plugin accounts
 *    (2 CN + 3 Global) even when a desktop file shares its `uid` with one of
 *    them and has a different derived `accountId` (no `uin`).
 * 3. Export → import round-trip keeps `owner: 'plugin'` (not downgraded to
 *    read-only `import`), every exported record carries `region`, and a
 *    `owner: 'desktop'` record in an old export file is skipped, never stored.
 */
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as WorkBuddy from '../src/index.ts'
import { WorkBuddyCredentialStore, workbuddyAccountId } from '../src/auth.ts'
import { WORKBUDDY_TRANSFER_PATH, WORKBUDDY_USAGE_PATH } from '../src/status-paths.ts'

interface Route { path: string, handler: (req: never, res: never) => Promise<void> | void }
let routes: Route[] = []
let context: Context | undefined
let liveConfig: Record<string, unknown> = {}
let root = ''
let previousHome: string | undefined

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

async function callRoute(path: string, fullUrl: string, body: Record<string, unknown>, method: 'GET' | 'POST' = 'POST'): Promise<{ status: number, body: Record<string, unknown> }> {
  const route = routes.find(entry => entry.path === path)
  if (route === undefined) throw new Error('route not mounted: ' + path)
  let statusCode = 0
  let payload = ''
  const req = Object.assign(
    Readable.from(method === 'GET' ? [] : [Buffer.from(JSON.stringify(body))]),
    { method, url: fullUrl, headers: { host: '127.0.0.1:62283' } },
  )
  await route.handler(req as never, {
    writeHead: (s: number) => { statusCode = s },
    setHeader: () => {},
    end: (b?: string) => { payload = b ?? '' },
  } as never)
  return { status: statusCode, body: JSON.parse(payload || '{}') as Record<string, unknown> }
}

function storeFor(region: 'cn' | 'global'): WorkBuddyCredentialStore {
  return new WorkBuddyCredentialStore({
    region,
    vaultDir: join(root, 'workbuddy-vault', region),
    authDirs: [join(root, 'auth')],
    refresh: async () => { throw new Error('no network refresh expected in these fixtures') },
  })
}

async function seedPlugin(region: 'cn' | 'global', suffix: string, uid: string, uin: string, domain: string): Promise<string> {
  return storeFor(region).addOAuthAccount({
    accessToken: `at-${suffix}`,
    refreshToken: `rt-${suffix}`,
    expiresAtMs: Date.now() + 10 * 86_400_000,
    domain,
    uid,
    uin,
    nickname: `账号${suffix}`,
  }, 'plugin')
}

async function writeVaultOwnerFile(region: 'cn' | 'global', identity: { uid: string, uin?: string }, owner: string | undefined, nameSuffix = ''): Promise<string> {
  const dir = join(root, 'workbuddy-vault', region)
  await mkdir(dir, { recursive: true })
  const id = workbuddyAccountId(identity) + nameSuffix
  const file = join(dir, `${id}.json`)
  await writeFile(file, JSON.stringify({
    version: 1,
    accountId: workbuddyAccountId(identity),
    ...(owner === undefined ? {} : { owner }),
    refreshedAtMs: Date.now(),
    auth: {
      accessToken: 'desktop-cache-token', refreshToken: 'desktop-cache-refresh',
      expiresAt: Math.floor((Date.now() + 10 * 86_400_000) / 1000),
      domain: region === 'cn' ? 'www.codebuddy.cn' : 'www.workbuddy.ai',
    },
    account: identity,
  }), 'utf8')
  return file
}

/** Write a legacy desktop vault file whose filename matches its uid-derived id. */
async function writeLegacyDesktopVaultFile(region: 'cn' | 'global', uid: string): Promise<string> {
  const dir = join(root, 'workbuddy-vault', region)
  await mkdir(dir, { recursive: true })
  const id = workbuddyAccountId({ uid })
  const file = join(dir, `${id}.json`)
  await writeFile(file, JSON.stringify({
    version: 1,
    accountId: id,
    owner: 'desktop',
    refreshedAtMs: Date.now(),
    auth: {
      accessToken: 'cached-desktop-token', refreshToken: 'r',
      expiresAt: Math.floor((Date.now() + 10 * 86_400_000) / 1000),
      domain: region === 'cn' ? 'www.codebuddy.cn' : 'www.workbuddy.ai',
    },
    account: { uid },
  }), 'utf8')
  return file
}

beforeEach(async () => {
  previousHome = process.env['DSH_HOME']
  root = await mkdtemp(join(tmpdir(), 'wb-desktop-drop-'))
  process.env['DSH_HOME'] = root
})

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (previousHome === undefined) delete process.env['DSH_HOME']
  else process.env['DSH_HOME'] = previousHome
  await rm(root, { force: true, recursive: true, maxRetries: 8, retryDelay: 50 })
})

describe('owner: desktop credentials are dropped everywhere', () => {
  it('accounts() also filters desktop entries defensively if an internal read returns them', async () => {
    const store = storeFor('cn')
    const desktopCred = {
      accessToken: 'd', refreshToken: 'r', expiresAtMs: Date.now() + 10 * 86_400_000,
      domain: 'www.codebuddy.cn', uid: 'uid-d-only', source: 'desktop' as const, owner: 'desktop' as const, filePath: '/tmp/d.info',
    }
    const pluginCred = {
      ...desktopCred, accessToken: 'p', uid: 'uid-p-only', nickname: 'PluginOnly',
      owner: 'plugin' as const, source: 'dsh' as const,
    }
    ;(store as unknown as { readAll: () => Promise<unknown[]> }).readAll = async () => [desktopCred, pluginCred]
    const list = await store.accounts()
    expect(list.map(a => a.accountName)).toEqual(['PluginOnly'])
    expect(list.every(a => a.credentialOwner !== 'desktop')).toBe(true)
  })
  it('purges desktop vault files (keeping .dismissed.json/.tmp), leaves desktop .info untouched, and gives 2+3=5 across list, status and export', async () => {
    // Desktop files: one shares uid with a Global plugin account but has NO uin
    // (the exact production duplication root cause).
    const authDir = join(root, 'auth')
    await mkdir(authDir, { recursive: true })
    const globalDesktopPath = join(authDir, 'workbuddy-desktop-ai.info')
    await writeFile(globalDesktopPath, JSON.stringify({
      account: { uid: 'uid-shared-global' },
      auth: { accessToken: 'desktop-live-tok', refreshToken: 'r', domain: 'www.workbuddy.ai', expiresAt: Date.now() + 10 * 86_400_000 },
    }), 'utf8')
    await writeFile(join(authDir, 'workbuddy-desktop.info'), JSON.stringify({
      account: { uid: 'uid-cn-desktop' },
      auth: { accessToken: 'desktop-cn-tok', refreshToken: 'r', domain: 'www.codebuddy.cn', expiresAt: Date.now() + 10 * 86_400_000 },
    }), 'utf8')

    // 2 CN plugin + 3 Global plugin accounts (one shares uid with the desktop file).
    const cn1 = await seedPlugin('cn', 'cn1', 'uid-cn-1', '100000000001', 'www.codebuddy.cn')
    const cn2 = await seedPlugin('cn', 'cn2', 'uid-cn-2', '100000000002', 'www.codebuddy.cn')
    const g1 = await seedPlugin('global', 'g1', 'uid-g1', '100000000003', 'www.workbuddy.ai')
    const g2 = await seedPlugin('global', 'g2', 'uid-shared-global', '100000000004', 'www.workbuddy.ai')
    const g3 = await seedPlugin('global', 'g3', 'uid-g3', '100000000005', 'www.workbuddy.ai')

    // Stale desktop-owned and unproven ownerless vault cache files to purge.
    const staleDesktopGlobal = await writeLegacyDesktopVaultFile('global', 'uid-shared-global')
    await writeLegacyDesktopVaultFile('cn', 'uid-cn-desktop')
    const ownerless = await writeVaultOwnerFile('cn', { uid: 'uid-ownerless', uin: '100000000006' }, undefined)
    // Non-credential neighbours in the same vault directory.
    const dismissedPath = join(root, 'workbuddy-vault', 'global', '.dismissed.json')
    await writeFile(dismissedPath, JSON.stringify({ version: 1, accountIds: [] }), 'utf8')
    const tmpSibling = join(root, 'workbuddy-vault', 'global', '0123456789abcdef01234567.json.abc123.tmp')
    await writeFile(tmpSibling, '{ half', 'utf8')

    // Direct store.accounts(): 2 CN + 3 Global, no desktop, same-uid pair appears once.
    const cnStore = storeFor('cn')
    const globalStore = storeFor('global')
    const cnAccounts = await cnStore.accounts()
    const globalAccounts = await globalStore.accounts()
    expect(cnAccounts.map(a => a.id).sort()).toEqual([cn1, cn2].sort())
    expect(globalAccounts.map(a => a.id).sort()).toEqual([g1, g2, g3].sort())
    expect(cnAccounts.every(a => a.credentialOwner === 'plugin')).toBe(true)
    expect(globalAccounts.every(a => a.credentialOwner === 'plugin')).toBe(true)

    // Desktop .info files are NOT deleted or modified.
    expect(JSON.parse(await readFile(globalDesktopPath, 'utf8')).auth.accessToken).toBe('desktop-live-tok')
    // Stale desktop / ownerless vault json files were removed on disk; bookkeeping files kept.
    for (const purged of [staleDesktopGlobal, ownerless]) {
      await expect(readFile(purged, 'utf8')).rejects.toThrow()
    }
    expect(await readFile(dismissedPath, 'utf8')).toContain('accountIds')
    expect(await readFile(tmpSibling, 'utf8')).toBe('{ half')
    for (const region of ['cn', 'global'] as const) {
      const names = (await readdir(join(root, 'workbuddy-vault', region))).filter(n => n.endsWith('.json') && !n.startsWith('.'))
      expect(names).toHaveLength(region === 'cn' ? 2 : 3)
      for (const name of names) {
        const doc = JSON.parse(await readFile(join(root, 'workbuddy-vault', region, name), 'utf8'))
        expect(doc.owner).toBe('plugin')
      }
    }

    // Mount the plugin: status.accounts via real usage route and exportAccounts must match.
    await mount({ authFile: globalDesktopPath, regions: { cn: { enabled: true }, global: { enabled: true } } })
    for (const [region, expectedIds] of [['cn', [cn1, cn2]], ['global', [g1, g2, g3]]] as const) {
      const usage = await callRoute(WORKBUDDY_USAGE_PATH, `${WORKBUDDY_USAGE_PATH}?region=${region}&detail=fast`, {}, 'GET')
      expect(usage.status).toBe(200)
      const statusAccounts = usage.body['accounts'] as { id: string, credentialOwner?: string }[]
      expect(statusAccounts.map(a => a.id).sort()).toEqual([...expectedIds].sort())
    }

    const fullExport = await callRoute(WORKBUDDY_TRANSFER_PATH, `${WORKBUDDY_TRANSFER_PATH}?region=cn&action=export`, { all: true })
    expect(fullExport.status).toBe(200)
    const exported = fullExport.body['accounts'] as { access_token: string, region: string, owner: string }[]
    expect(exported).toHaveLength(5)
    expect(exported.filter(a => a.region === 'cn')).toHaveLength(2)
    expect(exported.filter(a => a.region === 'global')).toHaveLength(3)
    expect(exported.every(a => a.owner === 'plugin')).toBe(true)

    const explicitExport = await callRoute(WORKBUDDY_TRANSFER_PATH, `${WORKBUDDY_TRANSFER_PATH}?region=cn&action=export`, { all: true, accountIds: [cn1, cn2, g1, g2, g3] })
    expect(explicitExport.status).toBe(200)
    expect(explicitExport.body['accounts']).toHaveLength(5)

    const singleRegionExport = await callRoute(WORKBUDDY_TRANSFER_PATH, `${WORKBUDDY_TRANSFER_PATH}?region=cn&action=export`, { accountIds: [cn1, cn2] })
    expect(singleRegionExport.status).toBe(200)
    const singleRecords = singleRegionExport.body['accounts'] as { region: string, owner: string }[]
    expect(singleRecords).toHaveLength(2)
    expect(singleRecords.every(r => r.region === 'cn' && r.owner === 'plugin')).toBe(true)
  })

  it('downgrades a plugin-owned import record to read-only import when refresh_token is missing', async () => {
    await mount({ regions: {} })
    const records = [
      {
        access_token: 'at-missing-rt', uid: 'uid-missing-rt', domain: 'www.codebuddy.cn',
        region: 'cn', owner: 'plugin',
        auth_raw: { account: { uid: 'uid-missing-rt', uin: '100000000001' } },
      },
      {
        access_token: 'at-full-rt', refresh_token: 'rt-present', uid: 'uid-full-rt', domain: 'www.codebuddy.cn',
        region: 'cn', owner: 'plugin',
        auth_raw: { account: { uid: 'uid-full-rt', uin: '100000000002' } },
      },
    ]
    const imported = await callRoute(
      WORKBUDDY_TRANSFER_PATH,
      `${WORKBUDDY_TRANSFER_PATH}?region=cn&action=import`,
      { text: JSON.stringify({ accounts: records }), indexes: [0, 1] },
    )
    expect(imported.status).toBe(200)
    const accounts = await storeFor('cn').accounts()
    expect(accounts).toHaveLength(2)
    const ownersByToken = new Map<string, string>()
    for (const a of accounts) {
      const cred = await storeFor('cn').credentialFor(a.id)
      const doc = JSON.parse(await readFile(join(root, 'workbuddy-vault', 'cn', `${a.id}.json`), 'utf8'))
      ownersByToken.set(cred!.accessToken, doc.owner)
      expect(a.credentialOwner).toBe(doc.owner)
    }
    expect(ownersByToken.get('at-missing-rt')).toBe('import')
    expect(ownersByToken.get('at-full-rt')).toBe('plugin')
  })

  it('round-trip import keeps owner=plugin and rejects owner=desktop records without residue', async () => {
    const cnId = await seedPlugin('cn', 'rcn', 'uid-rcn', '100000000007', 'www.codebuddy.cn')
    await seedPlugin('cn', 'rcn2', 'uid-rcn-2', '100000000008', 'www.codebuddy.cn')
    const gId = await seedPlugin('global', 'rg1', 'uid-rg1', '100000000009', 'www.workbuddy.ai')
    await seedPlugin('global', 'rg2', 'uid-rg2', '200000000003', 'www.workbuddy.ai')
    await seedPlugin('global', 'rg3', 'uid-rg3', '100', 'www.workbuddy.ai')
    void cnId
    await mount({ regions: {} })
    const exported = await callRoute(WORKBUDDY_TRANSFER_PATH, `${WORKBUDDY_TRANSFER_PATH}?region=cn&action=export`, { all: true })
    expect(exported.status).toBe(200)
    const records = exported.body['accounts'] as Record<string, unknown>[]
    expect(records).toHaveLength(5)
    expect(records.every(r => r['owner'] === 'plugin' && (r['region'] === 'cn' || r['region'] === 'global'))).toBe(true)

    // Clear vault files to simulate importing onto a fresh machine, and append
    // a legacy desktop record to the file as an old 6-account export would have.
    for (const region of ['cn', 'global']) {
      await rm(join(root, 'workbuddy-vault', region), { recursive: true, force: true })
    }
    const withDesktop = [...records, {
      ...records[0],
      access_token: 'legacy-desktop-at',
      uid: 'uid-legacy-desktop',
      owner: 'desktop',
    }]
    const imported = await callRoute(WORKBUDDY_TRANSFER_PATH, `${WORKBUDDY_TRANSFER_PATH}?region=cn&action=import`, {
      text: JSON.stringify({ accounts: withDesktop }), indexes: [0, 1, 2, 3, 4, 5],
    })
    expect(imported.status).toBe(200)
    expect(imported.body['skipped']).toBe(1)

    expect((await storeFor('cn').accounts()).map(a => a.id)).toHaveLength(2)
    expect((await storeFor('cn').accounts()).map(a => a.id)).toContain(cnId)
    const globalAccounts = await storeFor('global').accounts()
    expect(globalAccounts.map(a => a.id)).toContain(gId)
    expect(globalAccounts).toHaveLength(3)
    for (const region of ['cn', 'global'] as const) {
      for (const name of await readdir(join(root, 'workbuddy-vault', region))) {
        if (!name.endsWith('.json')) continue
        const doc = JSON.parse(await readFile(join(root, 'workbuddy-vault', region, name), 'utf8'))
        expect(doc.owner).toBe('plugin')
      }
    }
  })
})
