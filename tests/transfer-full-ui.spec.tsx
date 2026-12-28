// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { AccountTransfer } from '../src/client/AccountTransfer.tsx'
import { mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

describe('full account + settings transfer dialog', () => {
  it('groups both regions and offers all settings categories on export, posting all:true', async () => {
    const calls = stubFetch(() => ({ body: { accounts: [{ access_token: 'at-1', region: 'cn' }], settings: { version: 1, shared: {} } } }))
    const view = await mount(AccountTransfer, {
      t,
      region: 'cn',
      accounts: [{ id: 'cn-1', accountName: '账号A' }],
      allAccounts: [
        { id: 'cn-1', accountName: '账号A', region: 'cn' },
        { id: 'gl-1', accountName: '账号B', region: 'global' },
      ],
      settingsCategories: ['shared', 'regions', 'accounts', 'checkin'],
    })
    await view.click(view.button('row.transferExport'))
    expect(view.text()).toContain('row.tabCn')
    expect(view.text()).toContain('row.tabGlobal')
    expect(view.text()).toContain('row.transferSettingsTitle')
    expect(view.text()).toContain('row.transferSettingsShared')
    expect(view.text()).toContain('row.transferSettingsCheckin')
    expect(view.container.querySelectorAll('.dsm-workbuddy-transfer-dialog input[type=checkbox]').length).toBeGreaterThanOrEqual(3)
    await view.click(view.button('row.transferExportConfirm'))
    await view.settle()
    const exported = calls.find(c => c.url.includes('action=export'))
    expect(exported).toBeDefined()
    expect(JSON.parse(String(exported!.init.body))).toEqual({ all: true, accountIds: ['cn-1', 'gl-1'] })
    await view.unmount()
  })

  it('shows settings categories in the import preview and posts settings:true', async () => {
    const calls = stubFetch((url, init) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
      if (url.includes('action=preview')) {
        return { body: {
          accounts: [{ index: 0, uid: 'u1', nickname: '账号A', email: '', hasToken: true, region: 'cn' }],
          total: 1,
          hasSettings: true,
          settingsCategories: ['shared', 'regions', 'checkin', 'deviceSalt'],
        } }
      }
      return { body: { imported: 1, skipped: 0, settingsApplied: ['shared'] } }
    })
    const view = await mount(AccountTransfer, { t, region: 'cn', accounts: [] })
    const input = view.container.querySelector<HTMLInputElement>('input[type=file]')!
    const file = new File(['{}'], 'backup.json', { type: 'application/json' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await act(() => { input.dispatchEvent(new window.Event('change', { bubbles: true })); return Promise.resolve() })
    await view.settle()
    expect(view.text()).toContain('row.transferSettingsTitle')
    expect(view.text()).not.toContain('row.transferSettingsSaltHint')
    const info = view.container.querySelector<HTMLElement>('.dswba-info-btn')!
    await view.click(info)
    expect(view.container.querySelector('.dswba-info-card')?.textContent).toContain('row.transferSettingsSaltHint')
    await view.click(info)
    expect(view.text()).toContain('unified.region.cn')
    await view.click(view.button('row.transferImportConfirm'))
    await view.settle()
    const imported = calls.find(c => c.url.includes('action=import'))
    expect(JSON.parse(String(imported!.init.body)).settings).toBe(true)
    expect(JSON.parse(String(imported!.init.body)).indexes).toEqual([0])
    await view.unmount()
  })

  it('uses all-accounts wording and shows the same hover explanation card on transfer buttons', async () => {
    stubFetch(() => ({ body: {} }))
    const view = await mount(AccountTransfer, {
      t, region: 'cn', accounts: [{ id: 'cn-1', accountName: '账号A' }],
      allAccounts: [{ id: 'cn-1', accountName: '账号A', region: 'cn' }],
    })
    expect(view.text()).toContain('row.transferExport')
    expect(view.text()).toContain('row.transferImport')
    const wraps = view.container.querySelectorAll('.dsm-workbuddy-bar-actions .dswba-hover-card-wrap')
    expect(wraps).toHaveLength(2)
    await act(async () => { wraps[0]!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })) })
    const tip = view.container.querySelector('[role=tooltip]')
    expect(tip?.textContent).toContain('unified.tip.export')
    await act(async () => { wraps[0]!.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })) })
    expect(view.container.querySelector('[role=tooltip]')).toBeNull()
    await view.unmount()
  })

  it('deduplicates repeated account ids in the export count and selection', async () => {
    stubFetch(() => ({ body: { accounts: [{ access_token: 'at-1' }] } }))
    const view = await mount(AccountTransfer, {
      t, region: 'cn', accounts: [{ id: 'same-1', accountName: '账号A' }],
      allAccounts: [
        { id: 'same-1', accountName: '账号A', region: 'cn' },
        { id: 'same-1', accountName: '账号A', region: 'global' },
        { id: 'other-2', accountName: '账号B', region: 'cn' },
      ],
    })
    // 2 unique accounts, not 3.
    expect(view.container.textContent).toContain('（2）')
    await view.click(view.button('row.transferExport'))
    expect(view.container.textContent).toContain('row.transferExportPick')
    const list = view.container.querySelector('.dsm-workbuddy-transfer-list')!
    expect(list.querySelectorAll('input[type=checkbox]').length).toBe(2)
    await view.unmount()
  })
})
