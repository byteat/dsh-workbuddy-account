/**
 * Desktop accounts are never listed (so never come back), and plugin-account
 * removal/dismissal semantics.
 *
 * Replaces the old desktop-removal tests: `owner: 'desktop'` accounts are no
 * longer saved into the vault or returned by `accounts()`, so dismissing them
 * is unnecessary and manual 「Detect accounts again」 never resurrects them.
 * The desktop app files themselves stay read-only and untouched.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WorkBuddyCredentialStore } from '../src/auth.ts'

describe('desktop accounts are never listed and never resurrected', () => {
  let root = ''
  let authDir = ''
  let vaultDir = ''

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'wb-dismiss-'))
    authDir = join(root, 'auth')
    vaultDir = join(root, 'vault')
    await mkdir(authDir, { recursive: true })
  })
  afterEach(async () => { await rm(root, { recursive: true, force: true }) })

  async function writeDesktop(uid: string, nickname: string, suffix = ''): Promise<string> {
    const path = join(authDir, `workbuddy-desktop${suffix}.info`)
    await writeFile(path, JSON.stringify({
      auth: {
        accessToken: `tok-${uid}`,
        refreshToken: `ref-${uid}`,
        expiresAt: Date.now() + 3_600_000,
        domain: 'www.codebuddy.cn',
      },
      account: { uid, uin: `100${uid}`, nickname },
    }))
    return path
  }

  function store(): WorkBuddyCredentialStore {
    return new WorkBuddyCredentialStore({
      refresh: async (credential: unknown) => credential,
      region: 'cn',
      authDirs: [authDir],
      vaultDir,
      ownPath: join(root, 'nonexistent-own.json'),
      legacyOwnPath: join(root, 'nonexistent-legacy.json'),
    } as never)
  }

  it('never lists desktop sign-ins, never writes them to the vault, and leaves desktop files untouched', async () => {
    const desktopPath = await writeDesktop('A', 'Alpha')
    await writeDesktop('B', 'Beta', '.1')
    expect(await store().accounts()).toEqual([])
    // Neither manual rescan nor a fresh store instance brings desktop accounts back.
    await store().clearDismissals()
    expect(await store().accounts()).toEqual([])
    const files = await readdir(vaultDir).catch(() => [] as string[])
    expect(files).toEqual([])
    expect(JSON.parse(await readFile(desktopPath, 'utf8')).account.nickname).toBe('Alpha')
  })

  it('keeps plugin accounts removable without affecting desktop source files or other plugin accounts', async () => {
    const desktopPath = await writeDesktop('H', 'ThetaDesktop')
    const first = store()
    await first.addOAuthAccount({
      accessToken: 'tok-1', refreshToken: 'ref-1', expiresAtMs: Date.now() + 3_600_000,
      domain: 'www.codebuddy.cn', uid: 'H', uin: '100H1', nickname: 'Theta',
    })
    await first.addOAuthAccount({
      accessToken: 'tok-2', refreshToken: 'ref-2', expiresAtMs: Date.now() + 3_600_000,
      domain: 'www.codebuddy.cn', uid: 'I', uin: '100I1', nickname: 'Iota',
    })
    const before = await first.accounts()
    expect(before.length).toBe(2)
    const target = before.find(account => account.accountName === 'Theta')!
    await first.removeAccount(target.id)
    expect((await store().accounts()).map(a => a.accountName)).toEqual(['Iota'])
    expect(await store().clearDismissals()).toBe(true)
    // Clear-dismissals does not re-create a deleted plugin vault file, nor does
    // it resurrect any desktop account.
    expect((await store().accounts()).map(a => a.accountName)).toEqual(['Iota'])
    expect(JSON.parse(await readFile(desktopPath, 'utf8')).account.nickname).toBe('ThetaDesktop')
  })
})
