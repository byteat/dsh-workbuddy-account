/**
 * ISSUE #385 — the three auto switches on the card must read the same gate.
 * `autoCheckin` never looked at `pool.enabled`; the growth redeem/activity
 * switches did, so with the pool OFF they silently never ran while the card
 * showed them ON. The member list is independent of `enabled`, so the gate
 * protected nothing. This pins that `growthEnabled` no longer has that gate.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const src = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8')

function functionBody(name: string): string {
  const at = src.indexOf(`function ${name}(`)
  expect(at, `${name} moved — update this guard`).toBeGreaterThan(-1)
  const rest = src.slice(at)
  const end = rest.indexOf('\n  }')
  expect(end).toBeGreaterThan(-1)
  return rest.slice(0, end)
}

describe('growth auto switches do not depend on pool.enabled (#385)', () => {
  it('growthEnabled has no enabled gate, matching the shared check-in engine switch', () => {
    const growth = functionBody('growthEnabled')
    expect(growth).not.toMatch(/prefs\.enabled\s*===\s*false|!prefs\.enabled|!poolPreferences[^\n]*\.enabled/u)
    // Both switches are decided by their own opt-in alone.
    expect(growth).toContain('prefs.growthRedeem')
    expect(growth).toContain('prefs.growthActivity')
    // Auto check-in is now the shared engine's own `autoCheckin` setting (no
    // pool.enabled gate anywhere); the old pool-backed predicate is gone.
    const engine = readFileSync(new URL('../src/global-checkin.ts', import.meta.url), 'utf8')
    expect(engine).toContain('state.settings.autoCheckin &&')
    expect(src).not.toContain('function autoCheckinEnabled')
  })

  it('poolMemberAccounts remains independent of enabled (the reason the gate was wrong)', () => {
    const members = functionBody('poolMemberAccounts')
    expect(members).toContain('memberAccountIds')
    expect(members).not.toMatch(/\.enabled/u)
  })
})
