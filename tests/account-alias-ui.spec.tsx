// @vitest-environment jsdom
/**
 * #541 — user-visible alias behaviour, rendered through the real components
 * and the real zh/en copy: account page editor (save/clear/validation),
 * 「alias · full name」 labels, unmasked upstream names, numbered fallback in
 * management order, and the session/subtask account menus.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AccountPool } from '../src/client/AccountPool.tsx'
import { WORKBUDDY_CARD_CSS } from '../src/client/styles.ts'
import { AccountChoices, AccountMenu } from '../src/client/SessionAccount.tsx'
import { en, zh } from '../src/client/locales.ts'
import { accountOf, fakeScope, mount, poolOf, stubFetch } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

function translator(locale: Record<string, string>): (key: string, params?: Record<string, unknown>) => string {
  return (key, params) => {
    let text = locale[key] ?? key
    for (const [name, value] of Object.entries(params ?? {})) text = text.replaceAll(`{${name}}`, String(value))
    return text
  }
}
const zhT = translator(zh as unknown as Record<string, string>)
const enT = translator(en as unknown as Record<string, string>)

const ID_1 = 'a'.repeat(24)
const ID_2 = 'b'.repeat(24)

const ACCOUNTS = [
  accountOf({ accountId: ID_1, accountName: '账号A', ordinal: 1, current: true, member: true }),
  accountOf({ accountId: ID_2, accountName: '账号B', ordinal: 2, current: false, member: true }),
]

function poolProps(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    t: zhT,
    region: 'cn',
    settingsScope: fakeScope({}),
    pool: poolOf({
      enabled: false,
      memberAccountIds: [ID_1, ID_2],
      effectiveMemberAccountIds: [ID_1, ID_2],
      accounts: ACCOUNTS,
    }),
    onSelectAccount: vi.fn(),
    ...overrides,
  }
}

function rowNames(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.dsm-workbuddy-pool-account-name b')).map(node => node.textContent ?? '')
}

function aliasRows(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.dsm-workbuddy-pool-row'))
}

async function openInlineAlias(m: Awaited<ReturnType<typeof mount>>, index: number): Promise<HTMLElement> {
  const trigger = aliasRows(m.container)[index]?.querySelector<HTMLButtonElement>('.dsm-workbuddy-pool-alias-trigger')
  if (trigger === undefined || trigger === null) throw new Error('inline alias trigger missing')
  await m.click(trigger)
  await m.settle()
  const editor = aliasRows(m.container)[index]?.querySelector<HTMLElement>('.dsm-workbuddy-pool-alias-inline')
  if (editor === null || editor === undefined) throw new Error('inline alias editor did not open')
  return editor
}

describe('#541 in-place account nickname/alias editing', () => {
  it('shows full upstream names unmasked and “alias · full name” with one inline edit button per account row', async () => {
    const m = await mount(AccountPool, poolProps({
      pool: poolOf({
        enabled: false,
        memberAccountIds: [ID_2, ID_1],
        effectiveMemberAccountIds: [ID_2, ID_1],
        accounts: [
          accountOf({ accountId: ID_2, accountName: '账号B', ordinal: 2, current: false, member: true }),
          accountOf({ accountId: ID_1, accountName: '账号A', alias: '工作', ordinal: 1, current: true, member: true }),
        ],
      }),
    }))
    expect(rowNames(m.container)).toEqual(['账号B', '工作 · 账号A'])
    expect(m.text()).not.toContain('***')
    const options = Array.from(m.container.querySelectorAll<HTMLOptionElement>('.dsm-workbuddy-pool-account-select option'))
    expect(options.map(option => option.textContent)).toEqual(['账号B', '工作 · 账号A'])
    // No standalone alias block; each account row carries its own edit trigger.
    expect(m.container.querySelector('.dsm-workbuddy-pool-aliases')).toBeNull()
    const triggers = Array.from(m.container.querySelectorAll<HTMLButtonElement>('.dsm-workbuddy-pool-alias-trigger'))
    expect(triggers).toHaveLength(2)
    expect(triggers[0]?.getAttribute('aria-label')).toBe('修改“账号B”的昵称')
    expect(triggers[1]?.getAttribute('aria-label')).toBe('修改“工作 · 账号A”的昵称')
    expect(m.container.querySelectorAll('.dsm-workbuddy-pool-alias-inline')).toHaveLength(0)
    expect(m.text()).not.toContain(ID_1)
    expect(m.text()).not.toContain(ID_2)
    await m.unmount()

    const active = await mount(AccountPool, poolProps({
      pool: poolOf({
        enabled: true,
        memberAccountIds: [ID_1],
        effectiveMemberAccountIds: [ID_1],
        accounts: [accountOf({ accountId: ID_1, accountName: '账号A', alias: '工作', ordinal: 1, current: true, member: true })],
      }),
    }))
    expect(active.container.querySelector('.dsm-workbuddy-pool-current-tag')?.textContent).toBe('当前使用')
    expect(rowNames(active.container)).toContain('工作 · 账号A')
    await active.unmount()
  })

  it('opens the editor in place for the clicked row and labels numbered fallbacks', async () => {
    const m = await mount(AccountPool, poolProps({
      pool: poolOf({
        enabled: false,
        memberAccountIds: [ID_2, ID_1],
        effectiveMemberAccountIds: [ID_2, ID_1],
        accounts: [
          accountOf({ accountId: ID_2, accountName: '', ordinal: 2, current: false, member: true }),
          accountOf({ accountId: ID_1, accountName: '', ordinal: 1, current: true, member: true }),
        ],
      }),
    }))
    expect(rowNames(m.container)).toEqual(['账号 2', '账号 1'])
    const editor = await openInlineAlias(m, 0)
    expect(editor.querySelector('input')?.getAttribute('aria-label')).toBe('“账号 2”的昵称')
    expect(aliasRows(m.container)[0]?.querySelector('.dsm-workbuddy-pool-alias-trigger')?.getAttribute('aria-expanded')).toBe('true')
    expect(aliasRows(m.container)[1]?.querySelector('.dsm-workbuddy-pool-alias-inline')).toBeNull()
    await m.unmount()

    const english = await mount(AccountPool, poolProps({
      t: enT,
      pool: poolOf({
        enabled: false,
        memberAccountIds: [ID_2, ID_1],
        effectiveMemberAccountIds: [ID_2, ID_1],
        accounts: [
          accountOf({ accountId: ID_2, accountName: '', ordinal: 2, current: false, member: true }),
          accountOf({ accountId: ID_1, accountName: '', ordinal: 1, current: true, member: true }),
        ],
      }),
    }))
    expect(rowNames(english.container)).toEqual(['Account 2', 'Account 1'])
    expect(english.buttons().some(button => button.getAttribute('title') === 'Edit nickname (local only)')).toBe(true)
    const enEditor = await openInlineAlias(english, 0)
    expect(enEditor.querySelector('input')?.getAttribute('aria-label')).toBe('Nickname for Account 2')
    expect(enEditor.querySelector('.dsm-workbuddy-pool-alias-save')?.textContent).toBe('Save alias')
    expect(enEditor.querySelector('.dsm-workbuddy-pool-alias-clear')?.textContent).toBe('Clear alias')
    expect(enEditor.querySelector('.dsm-workbuddy-pool-alias-cancel')?.textContent).toBe('Cancel')
    await english.unmount()
  })

  it('saves the trimmed nickname via the protected route, updates every label and clears back to the full name', async () => {
    const onRefresh = vi.fn(async () => true)
    let mode: 'save' | 'clear' = 'save'
    const calls = stubFetch((url, init) => {
      expect(url).toContain('/plugins/dsh-workbuddy-account/account-alias')
      expect(url).toContain('region=cn')
      expect(init.method).toBe('POST')
      const body = JSON.parse(init.body)
      if (mode === 'clear') {
        expect(body).toEqual({ accountId: ID_1, alias: null })
        return { body: { accountId: ID_1, alias: null } }
      }
      expect(body).toEqual({ accountId: ID_1, alias: '工作' })
      return { body: { accountId: ID_1, alias: '工作' } }
    })
    const m = await mount(AccountPool, poolProps({ onRefresh }))
    const editor = await openInlineAlias(m, 0)
    const input = editor.querySelector<HTMLInputElement>('.dsm-workbuddy-pool-alias-input')
    if (input === null) throw new Error('alias input missing')
    expect(input.getAttribute('aria-label')).toBe('“账号A”的昵称')
    await m.typeInto(input, '  工作  ')
    await m.click(editor.querySelector('.dsm-workbuddy-pool-alias-save') as Element)
    await m.settle()
    expect(calls).toHaveLength(1)
    expect(rowNames(m.container)).toEqual(['工作 · 账号A', '账号B'])
    expect(input.value).toBe('工作')
    expect(onRefresh).toHaveBeenCalledTimes(1)
    expect(editor.textContent).toContain('别名已保存')
    const selectedOption = m.container.querySelector<HTMLOptionElement>('.dsm-workbuddy-pool-account-select option:checked')
    expect(selectedOption?.textContent).toBe('工作 · 账号A')

    mode = 'clear'
    await m.click(editor.querySelector('.dsm-workbuddy-pool-alias-clear') as Element)
    await m.settle()
    expect(calls).toHaveLength(2)
    expect(rowNames(m.container)).toEqual(['账号A', '账号B'])
    expect(input.value).toBe('')
    expect(editor.textContent).toContain('别名已清除')
    expect((editor.querySelector('.dsm-workbuddy-pool-alias-clear') as HTMLButtonElement).disabled).toBe(true)
    await m.unmount()
  })

  it('shows the stored collision number returned by the Host and allows clearing it', async () => {
    stubFetch(() => ({ body: { accountId: ID_1, alias: '工作 2' } }))
    const m = await mount(AccountPool, poolProps())
    const editor = await openInlineAlias(m, 0)
    const input = editor.querySelector<HTMLInputElement>('.dsm-workbuddy-pool-alias-input') as HTMLInputElement
    await m.typeInto(input, '工作')
    await m.click(editor.querySelector('.dsm-workbuddy-pool-alias-save') as Element)
    await m.settle()
    expect(rowNames(m.container)).toEqual(['工作 2 · 账号A', '账号B'])
    expect(input.value).toBe('工作 2')
    await m.unmount()
  })

  it('retires a local alias override when a newer Host value arrives', async () => {
    stubFetch(() => ({ body: { accountId: ID_1, alias: '工作' } }))
    const m = await mount(AccountPool, poolProps())
    const editor = await openInlineAlias(m, 0)
    const input = editor.querySelector<HTMLInputElement>('.dsm-workbuddy-pool-alias-input') as HTMLInputElement
    await m.typeInto(input, '工作')
    await m.click(editor.querySelector('.dsm-workbuddy-pool-alias-save') as Element)
    await m.settle()
    expect(rowNames(m.container)).toEqual(['工作 · 账号A', '账号B'])

    await m.update(poolProps({
      pool: poolOf({
        enabled: false,
        memberAccountIds: [ID_1, ID_2],
        effectiveMemberAccountIds: [ID_1, ID_2],
        accounts: [
          accountOf({ accountId: ID_1, accountName: '账号A', alias: '旅行', ordinal: 1, current: true, member: true }),
          accountOf({ accountId: ID_2, accountName: '账号B', ordinal: 2, current: false, member: true }),
        ],
      }),
    }))
    expect(rowNames(m.container)).toEqual(['旅行 · 账号A', '账号B'])
    await m.unmount()
  })

  it('rejects invalid input client-side with localized copy and sends no request', async () => {
    const calls = stubFetch(() => ({ body: { accountId: ID_1, alias: 'never' } }))
    const m = await mount(AccountPool, poolProps())
    const editor = await openInlineAlias(m, 1)
    const input = editor.querySelector<HTMLInputElement>('.dsm-workbuddy-pool-alias-input') as HTMLInputElement
    const save = editor.querySelector('.dsm-workbuddy-pool-alias-save') as HTMLButtonElement
    await m.typeInto(input, 'x'.repeat(33))
    await m.click(save)
    expect(calls).toHaveLength(0)
    expect(editor.querySelector('[role="alert"]')?.textContent).toBe('最多 32 个可见字符。')
    await m.typeInto(input, 'a\u202Eb')
    await m.click(save)
    expect(calls).toHaveLength(0)
    expect(editor.querySelector('[role="alert"]')?.textContent).toBe('不允许双向文本覆盖字符。')
    await m.typeInto(input, 'a\u0000b')
    await m.click(save)
    expect(calls).toHaveLength(0)
    expect(editor.querySelector('[role="alert"]')?.textContent).toBe('不允许控制字符或不可见字符。')
    await m.unmount()

    const english = await mount(AccountPool, poolProps({ t: enT }))
    const enEditor = await openInlineAlias(english, 1)
    const enInput = enEditor.querySelector<HTMLInputElement>('.dsm-workbuddy-pool-alias-input') as HTMLInputElement
    await english.typeInto(enInput, 'a\u202Eb')
    await english.click(enEditor.querySelector('.dsm-workbuddy-pool-alias-save') as Element)
    expect(enEditor.querySelector('[role="alert"]')?.textContent).toBe('Bidirectional override characters are not allowed.')
    await english.unmount()
  })

  it('maps Host validation/account errors to localized alerts', async () => {
    stubFetch((_url, init) => {
      const body = JSON.parse(init.body) as { accountId: string }
      if (body.accountId === ID_1) return { status: 400, body: { error: 'invalid-account-alias', reason: 'control' } }
      return { status: 404, body: { error: 'account-not-found' } }
    })
    const m = await mount(AccountPool, poolProps())
    const editor1 = await openInlineAlias(m, 0)
    const input1 = editor1.querySelector<HTMLInputElement>('.dsm-workbuddy-pool-alias-input') as HTMLInputElement
    await m.typeInto(input1, '工作')
    await m.click(editor1.querySelector('.dsm-workbuddy-pool-alias-save') as Element)
    await m.settle()
    expect(editor1.querySelector('[role="alert"]')?.textContent).toBe('不允许控制字符或不可见字符。')
    const editor2 = await openInlineAlias(m, 1)
    const input2 = editor2.querySelector<HTMLInputElement>('.dsm-workbuddy-pool-alias-input') as HTMLInputElement
    await m.typeInto(input2, '工作')
    await m.click(editor2.querySelector('.dsm-workbuddy-pool-alias-save') as Element)
    await m.settle()
    expect(editor2.querySelector('[role="alert"]')?.textContent).toBe('该账号已不在本机登录列表中。')
    await m.unmount()
  })

  it('cancels without residual state or layout shift and reopens cleanly', async () => {
    const calls = stubFetch(() => ({ body: { accountId: ID_1, alias: 'never' } }))
    const m = await mount(AccountPool, poolProps())
    const editor = await openInlineAlias(m, 0)
    const input = editor.querySelector<HTMLInputElement>('.dsm-workbuddy-pool-alias-input') as HTMLInputElement
    await m.typeInto(input, '草稿')
    await m.click(editor.querySelector('.dsm-workbuddy-pool-alias-cancel') as Element)
    await m.settle()
    expect(aliasRows(m.container)[0]?.querySelector('.dsm-workbuddy-pool-alias-inline')).toBeNull()
    expect(m.container.querySelectorAll('.dsm-workbuddy-pool-alias-inline')).toHaveLength(0)
    expect(calls).toHaveLength(0)
    expect(rowNames(m.container)).toEqual(['账号A', '账号B'])
    const reopened = await openInlineAlias(m, 0)
    expect(reopened.querySelector<HTMLInputElement>('.dsm-workbuddy-pool-alias-input')?.value).toBe('')
    await m.unmount()
  })
})

function menuOf(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    main: 'follow',
    child: 'inherit',
    choice: 'follow',
    pool: true,
    accounts: [
      { id: ID_1, accountName: '账号A', alias: '工作', ordinal: 1, label: 'legacy-masked' },
      { id: ID_2, accountName: '账号B', ordinal: 2, label: 'legacy-masked' },
    ],
    ...overrides,
  }
}

describe('#541 session and subtask account options', () => {
  it('shows full names and alias · full name in the main session menu and subtask defaults', async () => {
    stubFetch(() => ({ body: menuOf() }))
    const m = await mount(AccountChoices as any, { region: 'cn', t: zhT })
    await m.settle()
    const selects = Array.from(m.container.querySelectorAll('select'))
    expect(selects).toHaveLength(2)
    for (const select of selects) {
      const labels = Array.from(select.querySelectorAll('option')).map(option => option.textContent)
      expect(labels).toContain('工作 · 账号A')
      expect(labels).toContain('账号B')
      expect(labels).not.toContain('legacy-masked')
      expect(labels.join('|')).not.toContain('***')
    }
    // Subtask select still offers inheritance alongside the aliased accounts.
    expect(Array.from(selects[1]?.querySelectorAll('option') ?? []).map(option => option.textContent)).toContain('继承父会话')
    await m.unmount()
  })

  it('shows the alias-aware choice in the composer main-session menu and its radio options', async () => {
    stubFetch(() => ({ body: menuOf({ choice: ID_1, served: ID_2 }) }))
    const owner = {
      session: 'session-1',
      t: zhT,
      locked: false,
      dismiss: vi.fn(),
      reportFailure: vi.fn(),
      useProjection: () => ({ next: { provider: 'workbuddy', model: 'hy4flash-free' } }),
    }
    const m = await mount(AccountMenu as any, owner)
    await m.settle()
    const trigger = m.button('会话账号 · 工作 · 账号A')
    expect(trigger).toBeTruthy()
    await m.click(trigger)
    await m.settle()
    const items = Array.from(m.container.querySelectorAll('[role="menuitemradio"]')).map(node => node.textContent)
    expect(items).toContain('✓ 工作 · 账号A')
    expect(items).toContain('账号B')
    expect(m.text()).toContain('上次使用 · 账号B')
    await m.unmount()
  })

  it('falls back to Account N in English when the upstream name is empty', async () => {
    stubFetch(() => ({ body: menuOf({
      accounts: [
        { id: ID_1, accountName: '', ordinal: 1, label: 'legacy' },
        { id: ID_2, accountName: '', ordinal: 2, label: 'legacy' },
      ],
    }) }))
    const m = await mount(AccountChoices as any, { region: 'cn', t: enT })
    await m.settle()
    const labels = Array.from(m.container.querySelectorAll('select option')).map(option => option.textContent)
    expect(labels).toContain('Account 1')
    expect(labels).toContain('Account 2')
    expect(labels).toContain('Inherit parent')
    expect(labels).not.toContain('legacy')
    await m.unmount()
  })

  it('disables unavailable accounts and shows their local availability reason', async () => {
    stubFetch(() => ({ body: menuOf({
      choice: 'follow',
      accounts: [
        {
          id: ID_1,
          accountName: '账号A',
          ordinal: 1,
          available: false,
          availability: {
            available: false,
            reason: 'rate-limited',
            retryAtMs: Date.now() + 60_000,
            tokenExpiresAtMs: Date.now() + 86_400_000,
            poolMember: true,
            readOnly: false,
          },
        },
        {
          id: ID_2,
          accountName: '账号B',
          ordinal: 2,
          available: true,
          availability: {
            available: true,
            tokenExpiresAtMs: Date.now() + 86_400_000,
            credits: 42,
            poolMember: true,
            readOnly: true,
            readOnlyReason: 'desktop',
          },
        },
      ],
    }) }))
    const owner = {
      session: 'session-1',
      t: zhT,
      locked: false,
      dismiss: vi.fn(),
      reportFailure: vi.fn(),
      useProjection: () => ({ next: { provider: 'workbuddy', model: 'hy4flash-free' } }),
    }
    const m = await mount(AccountMenu as any, owner)
    await m.settle()
    await m.click(m.button('会话账号 · 跟随全局'))
    await m.settle()
    const unavailable = Array.from(m.container.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'))
      .find(button => button.textContent?.includes('账号A')) as HTMLButtonElement
    expect(unavailable.disabled).toBe(true)
    expect(unavailable.textContent).toContain('冷却至')
    const available = Array.from(m.container.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'))
      .find(button => button.textContent?.includes('账号B')) as HTMLButtonElement
    expect(available.disabled).toBe(false)
    expect(available.textContent).toContain('42 积分')
    expect(available.textContent).toContain('只读：桌面端凭据')
    await m.unmount()
  })
})

describe('layout: session account row and inline nickname editing inside the account pool card', () => {
  it('expands the session account selectors by default and supports collapse/re-expand', async () => {
    stubFetch(() => ({ body: menuOf() }))
    const m = await mount(AccountChoices as any, { region: 'cn', t: zhT })
    await m.settle()
    let panel = m.container.querySelector('.dsm-workbuddy-session-panel')
    expect(panel).toBeTruthy()
    expect(panel?.querySelector('.dsm-workbuddy-session-toggle')?.getAttribute('aria-expanded')).toBe('true')
    expect(panel?.querySelectorAll('.dsm-workbuddy-session-field')).toHaveLength(2)
    // Collapse, then re-expand.
    await m.click(panel!.querySelector('.dsm-workbuddy-session-toggle') as Element)
    await m.settle()
    expect(m.container.querySelector('.dsm-workbuddy-session-fields')).toBeNull()
    expect(m.container.querySelector('.dsm-workbuddy-session-toggle')?.getAttribute('aria-expanded')).toBe('false')
    await m.click(m.button('会话账号'))
    await m.settle()
    panel = m.container.querySelector('.dsm-workbuddy-session-panel')
    expect(panel?.querySelectorAll('.dsm-workbuddy-session-field')).toHaveLength(2)
    await m.unmount()
  })

  it('places the session account block between the account list and the notices, and opens nickname editing inline on the account row', async () => {
    stubFetch(() => ({ body: menuOf() }))
    const m = await mount(AccountPool as any, poolProps({
      sessionAccount: <AccountChoices region='cn' t={zhT} /> as any,
    }))
    const head = m.container.querySelector('.dsm-workbuddy-pool-head')
    const members = m.container.querySelector('.dsm-workbuddy-pool-members')
    const session = m.container.querySelector('.dsm-workbuddy-pool-session')
    // No longer inside the 「账号池」 heading block: it follows the account list
    // directly (and sits before the notice lines below it).
    expect(head?.querySelector('.dsm-workbuddy-pool-session')).toBeNull()
    expect(members?.nextElementSibling).toBe(session)
    expect(session?.querySelector('.dsm-workbuddy-session-toggle')?.textContent).toContain('会话账号')
    expect(session?.querySelector('.dsm-workbuddy-session-fields')).toBeTruthy()
    // Inline editing lives inside the clicked account row, spanning its full width.
    expect(m.container.querySelector('.dsm-workbuddy-pool-aliases')).toBeNull()
    const editor = await openInlineAlias(m, 0)
    const row = aliasRows(m.container)[0] as HTMLElement
    expect(row.querySelector('.dsm-workbuddy-pool-alias-inline-slot .dsm-workbuddy-pool-alias-input')).toBeTruthy()
    expect(editor.querySelector('.dsm-workbuddy-pool-alias-save')?.textContent).toBe('保存别名')
    expect(editor.querySelector('.dsm-workbuddy-pool-alias-clear')?.textContent).toBe('清除别名')
    expect(editor.querySelector('.dsm-workbuddy-pool-alias-cancel')?.textContent).toBe('取消')
    for (const selector of [
      '.dsm-workbuddy-pool-session', '.dsm-workbuddy-session-panel', '.dsm-workbuddy-session-fields',
      '.dsm-workbuddy-pool-alias-trigger', '.dsm-workbuddy-pool-alias-inline-slot', '.dsm-workbuddy-pool-alias-inline',
    ]) expect(WORKBUDDY_CARD_CSS).toContain(selector)
    await m.unmount()
  })
})
