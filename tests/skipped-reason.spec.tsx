// @vitest-environment jsdom
/**
 * Activity log and model-row outcome labels must reflect WHY a test was
 * skipped: CN cooldown, read-only desktop/import credentials, or unspecified.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { outcomeText, skippedTextOf } from '../src/client/account-state.ts'
import { runPoolBatch } from '../src/client/AccountPool.tsx'
import { tpsResultView } from '../src/client/WorkBuddyCard.tsx'
import { en, zh } from '../src/client/locales.ts'
import { t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

const readonlyReason = 'desktop/import credential is read-only; chat probe skipped so the WorkBuddy app is not signed out'
const cooldownReason = '国内池冷却或等待对话恢复，已跳过本次测试。'

describe('skipped reason labels', () => {
  it('outcomeText / skippedTextOf distinguish cooldown, read-only and generic skips', () => {
    expect(outcomeText(t, 'skipped', cooldownReason)).toBe('row.probeSkippedCooldown')
    expect(outcomeText(t, 'skipped', readonlyReason)).toBe('row.probeSkipped')
    expect(outcomeText(t, 'skipped')).toBe('row.probeSkippedGeneric')
    expect(skippedTextOf(key => zh[key as keyof typeof zh] ?? key, cooldownReason)).toBe(zh['row.probeSkippedCooldown'])
    expect(skippedTextOf(key => en[key as keyof typeof en] ?? key, readonlyReason)).toBe(en['row.probeSkipped'])
    expect(skippedTextOf(key => en[key as keyof typeof en] ?? key)).toBe('Skipped')
  })

  it('activity log shows the cooldown reason instead of the read-only guidance', async () => {
    const lines = [
      JSON.stringify({ action: 'test', modelId: 'free-1' }),
      JSON.stringify({ row: { accountId: 'a1', accountName: '账号A', result: { modelId: 'free-1', outcome: 'skipped', status: 0, message: cooldownReason } } }),
      JSON.stringify({ done: true }), '',
    ].join('\n')
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, status: 200,
      headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? 'application/x-ndjson' : null },
      text: async () => lines,
      body: new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode(lines)); c.close() } }),
    })))
    const logs: string[] = []
    await runPoolBatch({
      t, action: 'test', region: 'cn',
      labels: { current: new Map() },
      appendLog: text => { logs.push(text) },
      isMounted: () => true,
    })
    const rowLog = logs.find(text => text.includes('row.poolLogTestRow'))
    expect(rowLog).toContain('row.probeSkippedCooldown')
    expect(rowLog).not.toMatch(/row\.probeSkipped(?![A-Za-z])/)
  })

  it('activity log shows read-only guidance for read-only skips and neutral copy for unknown skips', async () => {
    for (const [message, expected] of [
      [readonlyReason, 'row.probeSkipped'],
      [undefined, 'row.probeSkippedGeneric'],
    ] as const) {
      const lines = [
        JSON.stringify({ action: 'test', modelId: 'free-1' }),
        JSON.stringify({ row: { accountId: 'a1', accountName: '账号A', result: { modelId: 'free-1', outcome: 'skipped', status: 0, ...message === undefined ? {} : { message } } } }),
        JSON.stringify({ done: true }), '',
      ].join('\n')
      vi.stubGlobal('fetch', vi.fn(async () => ({
        ok: true, status: 200,
        headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? 'application/x-ndjson' : null },
        text: async () => lines,
        body: new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode(lines)); c.close() } }),
      })))
      const logs: string[] = []
      await runPoolBatch({
        t, action: 'test', region: 'cn',
        labels: { current: new Map() },
        appendLog: text => { logs.push(text) },
        isMounted: () => true,
      })
      const rowLog = logs.find(text => text.includes('row.poolLogTestRow'))
      expect(rowLog).toContain(expected)
    }
  })

  it('tpsResultView splits skipped reasons the same way as model rows and the activity log', () => {
    const zhT = (key: string): string => zh[key as keyof typeof zh] ?? key
    const view = (message?: string) => tpsResultView(
      { modelId: 'm1', outcome: 'skipped', samples: 0, ...message === undefined ? {} : { message } },
      zhT, undefined,
    )
    expect(view(undefined).text).toBe('已跳过')
    expect(view(cooldownReason).text).toBe(zh['row.probeSkippedCooldown'])
    expect(view(readonlyReason).text).toBe(zh['row.probeSkipped'])
    expect(view('自定义跳过原因').text).toBe('自定义跳过原因')
    expect(view(undefined).tone).toBe('warn')
  })
})
