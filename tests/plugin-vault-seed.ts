/**
 * Seed an `owner: 'plugin'` OAuth vault document directly on disk, using the
 * real account-id rule so `readVaultEntries` accepts the file.
 *
 * Desktop auth files are no longer plugin accounts: tests for features OTHER
 * than desktop scanning seed plugin sessions here so provider, pool, export
 * and selection paths exercise the same owner production uses. Token material
 * is fictional fixture text and `expiresAt` defaults well outside the refresh
 * margin so seeding never triggers a network refresh.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { workbuddyAccountId, workbuddyVaultDir } from '../src/auth.ts'
import type { WorkBuddyRegion } from '../src/upstream.ts'

export interface PluginVaultSeedInput {
  region: WorkBuddyRegion
  accessToken: string
  refreshToken?: string
  expiresAtMs?: number
  domain: string
  uid: string
  uin?: string
  nickname?: string
  enterpriseId?: string
  owner?: 'plugin' | 'import'
  /** Override the vault directory when the test injects a store `vaultDir`. */
  vaultDir?: string
}

export async function seedPluginVaultAccount(input: PluginVaultSeedInput): Promise<string> {
  const id = workbuddyAccountId({
    uid: input.uid,
    ...(input.uin === undefined ? {} : { uin: input.uin }),
    ...(input.nickname === undefined ? {} : { nickname: input.nickname }),
  })
  const dir = input.vaultDir ?? workbuddyVaultDir(input.region)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await writeFile(join(dir, `${id}.json`), JSON.stringify({
    version: 1,
    accountId: id,
    owner: input.owner ?? 'plugin',
    refreshedAtMs: Date.now(),
    auth: {
      accessToken: input.accessToken,
      refreshToken: input.refreshToken ?? `${input.accessToken}-refresh`,
      expiresAt: Math.floor((input.expiresAtMs ?? Date.now() + 10 * 86_400_000) / 1000),
      domain: input.domain,
    },
    account: {
      uid: input.uid,
      ...(input.uin === undefined ? {} : { uin: input.uin }),
      ...(input.nickname === undefined ? {} : { nickname: input.nickname }),
      ...(input.enterpriseId === undefined ? {} : { enterpriseId: input.enterpriseId }),
    },
  }), { mode: 0o600 })
  return id
}
