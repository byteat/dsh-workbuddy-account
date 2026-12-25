// @vitest-environment jsdom
/**
 * Activity log (`AccountPool` `.dsm-workbuddy-pool-log`) is ONE cross-region
 * card rendered from the shared `usePoolLog()` store above 签到记录:
 *
 * - Switching 国内版 / 国际版 keeps the SAME rows (never swaps or clears them).
 * - Actions on each tab append rows tagged with the originating region label.
 * - Clear empties the shared log for good across later tab switches/remounts.
 * - The log body keeps its bounded scroll style (`max-height:186px;overflow-y:auto`).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createElement as h } from 'react'
import { AccountPool, renderLog, usePoolLog } from '../src/client/AccountPool.tsx'
import { WORKBUDDY_CARD_CSS } from '../src/client/styles.ts'
import { accountOf, fakeScope, mount, poolOf, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

/** Mirrors the unified settings page: the pool owns actions, the standalone card owns the log. */
function PageLike(props: Record<string, unknown>) {
  const { log, clearLog } = usePoolLog()
  return h('div', null,
    h(AccountPool, props as never),
    h('div', { className: 'dswba-unified-activity-log' },
      renderLog({ t, log, busy: false, onClear: clearLog })),
  )
}

function propsFor(region: 'cn' | 'global'): Record<string, unknown> {
  const id = region === 'cn' ? 'cn-member-1' : 'global-member-1'
  const pending = accountOf({ accountId: id, accountName: region === 'cn' ? '国内账号A' : '国际账号B', current: true, checkedInToday: false })
  return {
    t,
    region,
    settingsScope: fakeScope({}),
    pool: poolOf({
      memberAccountIds: [id],
      effectiveMemberAccountIds: [id],
      accounts: [pending],
      checkinSupported: true,
    }),
  }
}

describe('one merged activity log across domestic and international tabs', () => {
  it('keeps one card whose content survives tab switches, tags regions, and clears for both regions', async () => {
    stubFetch((url: string) => {
      if (url.includes('checkin')) {
        return { body: { action: 'checkin', rows: [{ accountId: 'member', accountName: '账号A', status: 'claimed', credit: 25 }] } }
      }
      return { body: {} }
    })

    const props = propsFor('cn')
    const m = await mount(PageLike, props)
    expect(m.container.querySelectorAll('.dsm-workbuddy-pool-log')).toHaveLength(1)
    expect(m.container.querySelectorAll('.dsm-workbuddy-pool-log-row')).toHaveLength(0)

    // Append CN activity.
    await m.click(m.button('row.poolCheckinAll'))
    const cnRows = Array.from(m.container.querySelectorAll('.dsm-workbuddy-pool-log-row'))
    expect(cnRows.length).toBeGreaterThan(0)
    expect(cnRows.every((row: Element) => row.querySelector('.dsm-workbuddy-pool-log-region')?.textContent === 'unified.region.cn')).toBe(true)
    expect(m.container.querySelector('.dsm-workbuddy-pool-log-body')).not.toBeNull()
    const textAfterCn = m.container.querySelector('.dsm-workbuddy-pool-log-body')!.textContent

    // Switch to international tab: content must be IDENTICAL, still 1 card.
    await m.update(propsFor('global'))
    expect(m.container.querySelectorAll('.dsm-workbuddy-pool-log')).toHaveLength(1)
    expect(m.container.querySelector('.dsm-workbuddy-pool-log-body')!.textContent).toBe(textAfterCn)

    // Append Global activity: BOTH regions' tags now coexist in this one card.
    await m.click(m.button('row.poolCheckinAll'))
    expect(m.container.querySelectorAll('.dsm-workbuddy-pool-log')).toHaveLength(1)
    const allRegions = Array.from(m.container.querySelectorAll('.dsm-workbuddy-pool-log-region')).map((el: Element) => el.textContent)
    expect(allRegions).toContain('unified.region.cn')
    expect(allRegions).toContain('unified.region.global')
    expect(m.text()).toContain('row.poolLogCheckinDone')

    // Clear: shared log empties, stays empty on switch back and after remount.
    const clear = m.container.querySelector<HTMLButtonElement>('.dsm-workbuddy-pool-log-clear')!
    expect(clear.disabled).toBe(false)
    await m.click(clear)
    expect(m.container.querySelectorAll('.dsm-workbuddy-pool-log-row')).toHaveLength(0)
    expect(m.container.querySelector('.dsm-workbuddy-pool-log-empty')).not.toBeNull()
    await m.update(propsFor('cn'))
    expect(m.container.querySelectorAll('.dsm-workbuddy-pool-log-row')).toHaveLength(0)

    await m.unmount()
    const remounted = await mount(PageLike, propsFor('global'))
    expect(remounted.container.querySelectorAll('.dsm-workbuddy-pool-log')).toHaveLength(1)
    expect(remounted.container.querySelectorAll('.dsm-workbuddy-pool-log-row')).toHaveLength(0)
    await remounted.unmount()

    expect(WORKBUDDY_CARD_CSS).toContain('.dsm-workbuddy-pool-log-body{max-height:186px;overflow-y:auto}')
  })
})
