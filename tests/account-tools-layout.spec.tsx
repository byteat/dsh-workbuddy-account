// @vitest-environment jsdom
/**
 * The shared account-tools row must not move when a dialog opens, finishes,
 * fails or is cancelled.
 *
 * The defect was structural: each tool section was itself the flex row and
 * rendered its dialog as a normal flex child next to the buttons. Opening a
 * dialog therefore squeezed the buttons, and OAuth's permanent 「cancelled」
 * status kept the row widened after cancel. These tests pin the DOM contract
 * that makes the layout stable (dialogs are direct children of the wrapping
 * toolbar, after both button rows, never descendants of a bar), the CSS rule
 * that gives a dialog its own full-width line, and the state resets.
 */
import * as React from 'react'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { OAuthSignIn } from '../src/client/OAuthSignIn.tsx'
import { AccountTransfer } from '../src/client/AccountTransfer.tsx'
import { en, zh } from '../src/client/locales.ts'
import { mount, stubFetch, t } from './pool-render-helpers.tsx'

const here = dirname(fileURLToPath(import.meta.url))
const originalCreateObjectURL = URL.createObjectURL
const originalRevokeObjectURL = URL.revokeObjectURL

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
  URL.createObjectURL = originalCreateObjectURL
  URL.revokeObjectURL = originalRevokeObjectURL
})

const ACCOUNTS = [{ id: 'acc-1', accountName: '账号A' }]
const ALL_ACCOUNTS = [
  { id: 'acc-1', accountName: '账号A', region: 'cn' as const },
  { id: 'acc-2', accountName: '账号B', region: 'global' as const },
]

/** The account tools exactly as WorkBuddyCard assembles them. */
function Tools({ onAdded = async () => {}, onChanged = async () => {} }: {
  onAdded?: () => void | Promise<unknown>
  onChanged?: () => void | Promise<unknown>
}): React.ReactElement {
  return React.createElement('div', { className: 'dsm-workbuddy-pool-tools' },
    React.createElement(OAuthSignIn, { t, region: 'cn', onAdded }),
    React.createElement(AccountTransfer, {
      t,
      region: 'cn',
      accounts: ACCOUNTS,
      allAccounts: ALL_ACCOUNTS,
      settingsCategories: ['shared', 'regions', 'accounts', 'checkin'],
      onChanged,
    }),
  )
}

function toolsOf(view: { container: HTMLElement }): HTMLElement {
  const node = view.container.querySelector<HTMLElement>('.dsm-workbuddy-pool-tools')
  if (node === null) throw new Error('tools container was not rendered')
  return node
}

function directChildren(view: { container: HTMLElement }, selector: string): HTMLElement[] {
  return Array.from(toolsOf(view).children).filter((node): node is HTMLElement => node instanceof HTMLElement && node.matches(selector))
}

function buttonTexts(view: { container: HTMLElement }): string[] {
  return Array.from(toolsOf(view).querySelectorAll<HTMLButtonElement>('.dsm-workbuddy-bar > .dsm-workbuddy-bar-actions button')).map(button => button.textContent ?? '')
}

function assertRestingRow(view: { container: HTMLElement }): void {
  const tools = toolsOf(view)
  const bars = directChildren(view, '.dsm-workbuddy-bar')
  expect(bars).toHaveLength(2)
  expect(directChildren(view, '.dsm-workbuddy-transfer-dialog')).toHaveLength(0)
  expect(tools.querySelectorAll('.dsm-workbuddy-bar-status')).toHaveLength(0)
  // The toolbar row holds only the two action sections (plus the hidden file input).
  for (const bar of bars) {
    expect(bar.querySelector('.dsm-workbuddy-transfer-dialog')).toBeNull()
    expect(bar.querySelector('.dsm-workbuddy-bar-status')).toBeNull()
    expect(bar.children).toHaveLength(1)
    expect(bar.firstElementChild?.classList.contains('dsm-workbuddy-bar-actions')).toBe(true)
  }
  expect(buttonTexts(view)).toEqual(['row.oauthStart', 'row.transferExport（2）', 'row.transferImport'])
}

function assertDialogIsOwnFullRow(view: { container: HTMLElement }, dialog: HTMLElement): void {
  const tools = toolsOf(view)
  const bars = directChildren(view, '.dsm-workbuddy-bar')
  expect(dialog.parentElement).toBe(tools)
  expect(dialog.closest('.dsm-workbuddy-bar')).toBeNull()
  // As a direct child of the wrapping toolbar the dialog is a flex item of
  // the toolbar; CSS `order:10` places it after BOTH button rows on its own
  // full-width line. It is never a descendant of a bar.
  expect(bars.length).toBe(2)
  expect(bars[0]!.compareDocumentPosition(dialog) & Node.DOCUMENT_POSITION_FOLLOWING)
    .toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  expect(tools.querySelectorAll('.dsm-workbuddy-bar-status')).toHaveLength(0)
}

async function flushFakeTimers(): Promise<void> {
  await act(async () => { await vi.advanceTimersByTimeAsync(0) })
}

describe('dialogs are full-width rows below the button row', () => {
  it('starts as two action-only bars with no dialog and no status text', async () => {
    stubFetch(() => ({ body: {} }))
    const view = await mount(Tools, {})
    assertRestingRow(view)
    await view.unmount()
  })

  it('opens export below both bars and restores the exact resting DOM on cancel', async () => {
    stubFetch(() => ({ body: {} }))
    const view = await mount(Tools, {})
    const before = buttonTexts(view)
    await view.click(view.button('row.transferExport'))
    const dialog = directChildren(view, '.dsm-workbuddy-transfer-dialog')[0]
    expect(dialog).toBeDefined()
    assertDialogIsOwnFullRow(view, dialog!)
    expect(dialog!.getAttribute('role')).toBe('dialog')
    expect(dialog!.textContent).toContain('row.transferExportPick')
    expect(buttonTexts(view)).toEqual(before)
    expect(directChildren(view, '.dsm-workbuddy-bar')).toHaveLength(2)

    await view.click(view.button('row.transferCancel'))
    assertRestingRow(view)
    expect(buttonTexts(view)).toEqual(before)
    await view.unmount()
  })

  it('opens OAuth below both bars and cancel clears the dialog and all status text', async () => {
    vi.stubGlobal('open', vi.fn(() => null))
    const calls = stubFetch(url => url.includes('action=start')
      ? { body: { loginId: 'L1', verificationUri: 'https://www.codebuddy.cn/login?state=st-1', expiresIn: 600 } }
      : { body: { done: false } })
    const view = await mount(Tools, {})
    const before = buttonTexts(view)
    await view.click(view.button('row.oauthStart'))
    await view.settle()
    const dialog = directChildren(view, '.dsm-workbuddy-transfer-dialog')[0]
    expect(dialog).toBeDefined()
    assertDialogIsOwnFullRow(view, dialog!)
    expect(dialog!.textContent).toContain('row.oauthWaiting')
    expect(buttonTexts(view)).toEqual(before)
    // The waiting message is inside the dialog, never a row-widening status.
    expect(directChildren(view, '.dsm-workbuddy-bar')[0]!.textContent).toBe('row.oauthStart')

    const pollsBeforeCancel = calls.filter(call => call.url.includes('action=poll')).length
    await view.click(view.button('row.oauthCancel'))
    assertRestingRow(view)
    expect(view.text()).not.toContain('row.oauthError')
    expect(view.text()).not.toContain('row.oauthDone')
    expect(buttonTexts(view)).toEqual(before)
    // Cancel must reset to idle, which also stops the poll loop: a phase left
    // at waiting would keep polling silently even though the dialog is gone.
    await new Promise(resolve => setTimeout(resolve, 2_300))
    expect(calls.filter(call => call.url.includes('action=poll')).length).toBe(pollsBeforeCancel)
    // A cancelled sign-in can be started again: cancel reset to idle rather
    // than leaving a terminal phase behind.
    await view.click(view.button('row.oauthStart'))
    await view.settle()
    expect(directChildren(view, '.dsm-workbuddy-transfer-dialog')).toHaveLength(1)
    expect(calls.filter(call => call.url.includes('action=start'))).toHaveLength(2)
    await view.unmount()
  })

  it('closing a failed sign-in dialog resets the button and leaves no residual line', async () => {
    vi.stubGlobal('open', vi.fn(() => null))
    stubFetch(url => url.includes('action=start')
      ? { status: 500, body: { error: 'boom' } }
      : { body: { done: false } })
    const view = await mount(Tools, {})
    const before = buttonTexts(view)
    await view.click(view.button('row.oauthStart'))
    await view.settle()
    const dialog = directChildren(view, '.dsm-workbuddy-transfer-dialog')[0]
    expect(dialog!.textContent).toContain('row.oauthError')
    assertDialogIsOwnFullRow(view, dialog!)
    await view.click(view.button('row.oauthDialogClose'))
    assertRestingRow(view)
    expect(buttonTexts(view)).toEqual(before)
    await view.unmount()
  })

  it('closing a successful sign-in dialog resets the toolbar to its resting state', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('open', vi.fn(() => null))
    let polled = false
    stubFetch(url => {
      if (url.includes('action=start')) {
        return { body: { loginId: 'L1', verificationUri: 'https://www.codebuddy.cn/login?state=st-1', expiresIn: 600 } }
      }
      if (polled) return { body: { done: false } }
      polled = true
      return { body: { done: true, accountName: '账号A' } }
    })
    const view = await mount(Tools, { onAdded: async () => {} })
    const before = buttonTexts(view)
    await view.click(view.button('row.oauthStart'))
    await flushFakeTimers()
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000) })
    await flushFakeTimers()
    expect(view.text()).toContain('row.oauthDone')
    const dialog = directChildren(view, '.dsm-workbuddy-transfer-dialog')[0]
    expect(dialog).toBeDefined()
    assertDialogIsOwnFullRow(view, dialog!)
    await view.click(view.button('row.oauthDialogClose'))
    assertRestingRow(view)
    expect(buttonTexts(view)).toEqual(before)
    await view.unmount()
  })
})

describe('export and import dialogs actually work and reset', () => {
  it('export confirm posts all accounts, downloads the JSON blob and reports inside the dialog', async () => {
    const calls = stubFetch(() => ({ body: {
      accounts: [{ credentialMarker: 'fake-cn', region: 'cn' }, { credentialMarker: 'fake-global', region: 'global' }],
      settings: { version: 1, shared: { probeSize: 3 } },
    } }))
    const created: Blob[] = []
    URL.createObjectURL = vi.fn((blob: Blob) => { created.push(blob); return 'blob:mock-export' })
    URL.revokeObjectURL = vi.fn()
    let clicked: { download: string, href: string } | undefined
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked = { download: this.download, href: this.href }
    })
    const view = await mount(Tools, {})
    const before = buttonTexts(view)
    await view.click(view.button('row.transferExport'))
    const dialog = directChildren(view, '.dsm-workbuddy-transfer-dialog')[0]!
    expect(dialog.textContent).toContain('row.transferExportPick')
    expect(dialog.querySelectorAll('input[type=checkbox]').length).toBeGreaterThanOrEqual(3)
    await view.click(view.button('row.transferExportConfirm'))
    await view.settle()

    const exported = calls.find(call => call.url.includes('action=export'))
    expect(exported).toBeDefined()
    expect(JSON.parse(String(exported!.init.body))).toEqual({ all: true, accountIds: ['acc-1', 'acc-2'] })
    expect(clicked?.href).toBe('blob:mock-export')
    expect(clicked?.download).toMatch(/^workbuddy-backup-\d{4}-\d{2}-\d{2}\.json$/)
    expect(created).toHaveLength(1)
    const document = JSON.parse(await created[0]!.text())
    expect(document.accounts).toHaveLength(2)
    expect(document.settings).toEqual({ version: 1, shared: { probeSize: 3 } })
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-export')

    // Success is announced in the dialog; the button row never changes.
    expect(directChildren(view, '.dsm-workbuddy-bar')).toHaveLength(2)
    expect(dialog.textContent).toContain('row.transferExported')
    expect(buttonTexts(view)).toEqual(before)
    await view.click(view.button('row.transferClose'))
    assertRestingRow(view)
    expect(buttonTexts(view)).toEqual(before)
    await view.unmount()
  })

  it('export failure stays in the dialog and closing clears it', async () => {
    stubFetch(url => url.includes('action=export') ? { status: 500, body: { error: 'disk full' } } : { body: {} })
    const view = await mount(Tools, {})
    const before = buttonTexts(view)
    await view.click(view.button('row.transferExport'))
    await view.click(view.button('row.transferExportConfirm'))
    await view.settle()
    const dialog = directChildren(view, '.dsm-workbuddy-transfer-dialog')[0]!
    expect(dialog.textContent).toContain('row.transferError')
    expect(dialog.textContent).toContain('disk full')
    assertDialogIsOwnFullRow(view, dialog)
    expect(buttonTexts(view)).toEqual(before)
    await view.click(view.button('row.transferClose'))
    assertRestingRow(view)
    await view.unmount()
  })

  it('import shows the preview below the bars, confirms, reports inside the dialog and resets on close', async () => {
    const calls = stubFetch((url, init) => {
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
      if (url.includes('action=preview')) {
        return { body: {
          accounts: [{ index: 0, uid: 'u1', nickname: '账号A', email: '', hasToken: true, region: 'cn' }],
          total: 1,
          hasSettings: true,
          settingsCategories: ['shared', 'regions', 'checkin'],
        } }
      }
      if (url.includes('action=import')) {
        expect(body.settings).toBe(true)
        return { body: { imported: 1, skipped: 0, settingsApplied: ['shared'] } }
      }
      return { body: {} }
    })
    const onChanged = vi.fn(async () => {})
    const view = await mount(Tools, { onChanged })
    const before = buttonTexts(view)
    const input = toolsOf(view).querySelector<HTMLInputElement>('input[type=file]')!
    const file = new File(['{"accounts":[]}'], 'backup.json', { type: 'application/json' })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await act(() => { input.dispatchEvent(new window.Event('change', { bubbles: true })); return Promise.resolve() })
    await view.settle()
    let dialog = directChildren(view, '.dsm-workbuddy-transfer-dialog')[0]!
    assertDialogIsOwnFullRow(view, dialog)
    expect(dialog.textContent).toContain('row.transferPreviewTotal')
    expect(dialog.textContent).toContain('账号A')
    expect(buttonTexts(view)).toEqual(before)

    await view.click(view.button('row.transferImportConfirm'))
    await view.settle()
    expect(calls.find(call => call.url.includes('action=import'))).toBeDefined()
    expect(onChanged).toHaveBeenCalledTimes(1)
    dialog = directChildren(view, '.dsm-workbuddy-transfer-dialog')[0]!
    expect(dialog.textContent).toContain('row.transferImported')
    assertDialogIsOwnFullRow(view, dialog)
    expect(buttonTexts(view)).toEqual(before)

    await view.click(view.button('row.transferClose'))
    assertRestingRow(view)
    expect(buttonTexts(view)).toEqual(before)
    await view.unmount()
  })
})

describe('layout contract and wording', () => {
  it('pins the CSS that puts a toolbar dialog on its own full-width line below the buttons', () => {
    const css = readFileSync(join(here, '..', 'src', 'client', 'styles.ts'), 'utf8')
    expect(css).toContain('.dsm-workbuddy-pool-tools>.dsm-workbuddy-transfer-dialog{flex:1 0 100%;width:100%;box-sizing:border-box;order:10;margin-top:0}')
    expect(css).toMatch(/\.dsm-workbuddy-pool-tools\{[^}]*display:flex[^}]*flex-wrap:wrap/)
    expect(css).toMatch(/\.dsm-workbuddy-pool-tools \.dsm-workbuddy-bar\{[^}]*flex:0 1 auto/)
  })

  it('uses web sign-in wording on both regions and never says QR / 扫码', () => {
    expect(zh['row.oauthTitle']).toBe('网页登录添加账号')
    expect(zh['row.oauthStart']).toBe('网页登录')
    expect(en['row.oauthTitle']).toBe('Add an account by web sign-in')
    expect(en['row.oauthStart']).toBe('Sign in on the web')
    for (const [key, value] of Object.entries(zh)) {
      expect(value, `zh ${key}`).not.toMatch(/扫码|二维码/)
    }
    for (const [key, value] of Object.entries(en)) {
      expect(value, `en ${key}`).not.toMatch(/\bQR\b|QR code|scan a QR/i)
    }
    const checkinSource = readFileSync(join(here, '..', 'src', 'client', 'GlobalCheckinPanel.tsx'), 'utf8')
    expect(checkinSource).not.toContain('扫码')
    expect(checkinSource).toContain('请重新点击「网页登录」')
    expect(checkinSource).toContain('run 「网页登录」 (Web sign-in) again')
  })
})
