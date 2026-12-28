// @vitest-environment jsdom
/**
 * 只读/跳过提示必须指向唯一的「网页登录」入口（即插件 OAuth 登录），
 * 并指明先切换国内版 / 国际版区域 tab；不能留下悬空的「改用插件 OAuth」。
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { OAuthSignIn } from '../src/client/OAuthSignIn.tsx'
import { en, zh } from '../src/client/locales.ts'
import { stubFetch, mount, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

describe('read-only hint points to the single web sign-in entry', () => {
  it('zh/en copy names 「网页登录」/ "Sign in on the web" and region tab switching, with no dangling "use plugin OAuth"', () => {
    for (const dict of [zh, en]) {
      const web = dict === zh ? '网页登录' : '"Sign in on the web"'
      const tab = dict === zh ? '区域 tab' : 'region tab'
      for (const key of ['row.probeSkipped', 'row.poolLogReadonlySkipped', 'row.poolLogEmptyBatch'] as const) {
        expect(dict[key], `${key} should name web sign-in`).toContain(web)
        expect(dict[key], `${key} should tell the user to switch region tabs`).toContain(tab)
        expect(dict[key], `${key} should not leave a dangling "use plugin OAuth"`).not.toMatch(/改用插件 OAuth|Use plugin OAuth|sign in with plugin OAuth/)
      }
      expect(dict['row.oauthInfo']).toContain(web)
      expect(dict['row.oauthInfo']).toContain(tab)
    }
    expect(zh['row.oauthInfo']).toContain('即插件 OAuth 登录')
    expect(en['row.oauthInfo']).toContain('is the plugin OAuth sign-in')
  })

  it('the web sign-in button explains itself via hover tooltip', async () => {
    stubFetch(() => ({ body: {} }))
    const m = await mount(OAuthSignIn as never, { t, region: 'cn' })
    await m.settle()
    const button = m.button('row.oauthStart')
    expect(button.getAttribute('aria-label')).toBeNull()
    await act(async () => {
      button.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body }))
    })
    expect(m.container.querySelector('[role=tooltip]')?.textContent).toContain('row.oauthInfo')
    await m.unmount()
  })
})
