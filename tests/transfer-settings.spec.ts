import { describe, expect, it } from 'vitest'
import { collectTransferSettings, sanitizeCheckinState, SHARED_SETTING_TYPES, validateTransferSettings } from '../src/transfer-settings.ts'
import { parseTransferDocument, parseTransferFile, previewTransferFile } from '../src/transfer.ts'

const SALT = 'a'.repeat(64)

describe('transfer settings collection and validation', () => {
  it('collects every allowlisted shared key and both region slots, never machine-specific paths', () => {
    const doc = collectTransferSettings({
      config: {
        cliBridge: { enabled: false },
        webSearch: { enabled: true },
        sidebarPanel: true,
        usageIdentity: true,
        pollIntervalMs: 300_000,
        trustedHosts: ['example.com'],
        authFile: '/Users/someone/secret.info',
        accountId: 'legacy-id',
        regions: {
          cn: { enabled: true, pool: { enabled: true }, cnBase: 'https://www.codebuddy.cn' },
          global: { enabled: false, pool: { enabled: true, growthRedeem: true } },
        },
        accounts: { cn: 'acc-cn', global: 'acc-global' },
      },
      checkinStates: {
        cn: {
          version: 2,
          settings: { autoCheckin: true, checkinHour: 9, retryMinutes: 30 },
          cache: { 'acc-cn': { name: '昵称A', uid: 'uid-1', todayCheckedIn: true, availableCredits: 100, lastError: 'error text' } },
          history: [{ atMs: 1, trigger: 'auto', summary: { claimed: 1 } }],
        },
      },
      deviceSalt: { version: 1, salt: SALT, createdAt: '2026-01-01T00:00:00.000Z' },
    })
    expect(doc.version).toBe(1)
    expect(doc.shared).toMatchObject({ cliBridge: { enabled: false }, webSearch: { enabled: true }, sidebarPanel: true, pollIntervalMs: 300_000 })
    for (const key of Object.keys(doc.shared ?? {})) expect(SHARED_SETTING_TYPES[key]).toBeDefined()
    expect(doc.shared?.['authFile']).toBeUndefined()
    expect(doc.shared?.['accountId']).toBeUndefined()
    expect(doc.regions?.cn).toMatchObject({ enabled: true, cnBase: 'https://www.codebuddy.cn' })
    expect(doc.regions?.global?.pool).toMatchObject({ enabled: true, growthRedeem: true })
    expect(doc.accounts).toEqual({ cn: 'acc-cn', global: 'acc-global' })
    const cached = (doc.checkin?.cn?.['cache'] as Record<string, Record<string, unknown>>)?.['acc-cn']
    expect(cached).toEqual({ todayCheckedIn: true, availableCredits: 100 })
    expect(cached).not.toHaveProperty('name')
    expect(cached).not.toHaveProperty('uid')
    expect(cached).not.toHaveProperty('lastError')
    expect(doc.deviceSalt).toEqual({ version: 1, salt: SALT, createdAt: '2026-01-01T00:00:00.000Z' })
    expect(doc.categories).toEqual(['shared', 'regions', 'accounts', 'checkin', 'deviceSalt'])
  })

  it('unwraps volatile {get()} references', () => {
    const doc = collectTransferSettings({
      config: {
        regions: { get: () => ({ cn: { get: () => ({ enabled: true }) } }) },
        accounts: { get: () => ({ cn: 'acc-1' }) },
      },
    })
    expect(doc.regions?.cn).toEqual({ enabled: true })
    expect(doc.accounts).toEqual({ cn: 'acc-1' })
  })

  it('ignores unknown keys and reports wrong types without dropping valid ones', () => {
    const result = validateTransferSettings({
      shared: { sidebarPanel: true, unknownFlag: 42, pollIntervalMs: 'not a number' },
      regions: { cn: { enabled: true }, unknown: { enabled: true } },
      accounts: { cn: 'acc-1', global: 99 },
      checkin: { cn: { version: 2, settings: { checkinHour: 7 } }, bogus: {} },
      deviceSalt: { version: 1, salt: 'short' },
    })
    expect(result.errors).toHaveLength(3)
    expect(result.settings?.shared).toEqual({ sidebarPanel: true })
    expect(result.settings?.regions).toEqual({ cn: { enabled: true } })
    expect(result.settings?.accounts).toEqual({ cn: 'acc-1' })
    expect(result.settings?.checkin?.cn?.settings).toEqual({ checkinHour: 7 })
    expect(result.settings?.deviceSalt).toBeUndefined()
    expect(result.settings?.categories).toEqual(['shared', 'regions', 'accounts', 'checkin'])
  })

  it('accepts a valid device salt and rejects a malformed one', () => {
    expect(validateTransferSettings({ deviceSalt: { version: 1, salt: SALT } }).settings?.deviceSalt?.salt).toBe(SALT)
    expect(validateTransferSettings({ deviceSalt: { version: 2, salt: SALT } }).settings?.deviceSalt).toBeUndefined()
    expect(sanitizeCheckinState('not an object')).toBeUndefined()
  })

  it('parses full documents and keeps legacy files settings-free', () => {
    const full = parseTransferDocument(JSON.stringify({
      accounts: [{ access_token: 'at-1', uid: 'u-1', region: 'cn' }],
      settings: { version: 1, shared: { sidebarPanel: true } },
    }))
    expect(full.records).toHaveLength(1)
    expect(full.records[0]?.region).toBe('cn')
    expect(full.settings?.shared).toEqual({ sidebarPanel: true })
    const preview = previewTransferFile(JSON.stringify(full))
    expect(preview.hasSettings).toBe(true)
    expect(preview.settingsCategories).toEqual(['shared'])
    expect(preview.accounts[0]).toMatchObject({ uid: 'u-1', hasToken: true, region: 'cn' })

    const legacy = parseTransferDocument(JSON.stringify([{ access_token: 'at-1' }]))
    expect(legacy.records).toHaveLength(1)
    expect(legacy.settings).toBeUndefined()
    expect(previewTransferFile(JSON.stringify([{ access_token: 'at-1' }])).hasSettings).toBeUndefined()
    expect(parseTransferFile(JSON.stringify({ accounts: [{ access_token: 'at-1' }] }))).toHaveLength(1)
  })
})
