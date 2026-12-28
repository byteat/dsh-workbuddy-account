// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { ProbeResultLine, probeResultView } from '../src/client/WorkBuddyCard.tsx'
import { en, zh } from '../src/client/locales.ts'
import type { WorkBuddyWebProbeResult } from '../src/status-paths.ts'
import { mount } from './pool-render-helpers.tsx'

/**
 * A skipped probe has several causes. The model row and the activity log must
 * show the actual reason: read-only desktop/import credentials get the
 * localized web sign-in guidance, the domestic cooldown guard gets its own
 * reason, and an unspecific skip gets a neutral "Skipped" — never a blanket
 * "desktop/import credentials are read-only" for every skip.
 */

const zhT = (key: string): string => zh[key as keyof typeof en] ?? key
const enT = (key: string): string => en[key as keyof typeof en] ?? key

const readonlyReason = 'desktop/import credential is read-only; chat probe skipped so the WorkBuddy app is not signed out'
const cooldownReason = '国内池冷却或等待对话恢复，已跳过本次测试。'

describe('skipped probe copy follows the actual reason', () => {
  it('maps read-only credentials to the localized web sign-in guidance, not raw English', () => {
    const result: WorkBuddyWebProbeResult = { modelId: 'hy4flash-free', outcome: 'skipped', message: readonlyReason }
    const view = probeResultView(result, zhT)
    expect(view.tone).toBe('warn')
    expect(view.text).toBe(zh['row.probeSkipped'])
    expect(view.text).toContain('普通聊天不受影响')
    expect(view.text).toContain('网页登录')
    expect(view.text).not.toContain(readonlyReason)
  })

  it('renders the localized read-only guidance once in the actual DOM', async () => {
    const result: WorkBuddyWebProbeResult = { modelId: 'hy4flash-free', outcome: 'skipped', message: readonlyReason }
    const m = await mount(ProbeResultLine, { result, t: zhT })
    const text = m.text()
    expect(text).toContain('普通聊天不受影响')
    expect(text.split(zh['row.probeSkipped'])).toHaveLength(2)
    expect(text).not.toContain(readonlyReason)
    await m.unmount()
  })

  it('shows the domestic cooldown reason without read-only guidance', () => {
    const result: WorkBuddyWebProbeResult = { modelId: 'hy4flash-free', outcome: 'skipped', message: cooldownReason }
    const zhView = probeResultView(result, zhT)
    expect(zhView.text).toBe(zh['row.probeSkippedCooldown'])
    expect(zhView.text).not.toContain('普通聊天不受影响')
    expect(zhView.text).not.toContain('网页登录')
    const enView = probeResultView(result, enT)
    expect(enView.text).toBe(en['row.probeSkippedCooldown'])
  })

  it('falls back to a neutral localized "Skipped" when no message is given', () => {
    const result: WorkBuddyWebProbeResult = { modelId: 'hy4flash-free', outcome: 'skipped' }
    expect(probeResultView(result, zhT).text).toBe('已跳过')
    expect(probeResultView(result, enT).text).toBe('Skipped')
  })
})
