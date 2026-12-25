// @vitest-environment jsdom
/**
 * User rule (2026-12-25): "新增模型或者勾选模型的时候，模型如果支持图片，则
 * 默认勾选图片" — a model that declares `supportsImages: true` gets image input
 * pre-checked when the user enables it or when a directory refresh introduces
 * it, while an existing model's manual image untick is never overwritten.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WorkBuddyCard } from '../src/client/WorkBuddyCard.tsx'
import { fakeScope, mount, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

function usageOf(models: readonly Record<string, unknown>[], enabled: readonly string[], imageIds: readonly string[] = []) {
  return {
    status: 'signed-in', region: 'cn', domain: 'www.workbuddy.cn',
    accountId: 'acc-1', accountName: '账号A', tokenExpiresAtMs: Date.now() + 86_400_000,
    selectionExplicit: true, accounts: [{ accountId: 'acc-1', accountName: '账号A' }],
    models, enabledModelIds: enabled, imageModelIds: imageIds, contextBudgets: {},
    credits: { total: 100, expiringSoon: 0, packages: [] },
  }
}

async function render(models: readonly Record<string, unknown>[], enabled: readonly string[], imageIds: readonly string[] = []) {
  const calls = stubFetch(url => ({
    body: String(url).includes('models/refresh')
      ? { models }
      : usageOf(models, enabled, imageIds),
  }))
  const m = await mount(WorkBuddyCard, { t, settingsScope: fakeScope({}), view: 'page' })
  await m.settle()
  const modelsTab = m.container.querySelector<HTMLElement>('#dsm-workbuddy-tab-models')!
  await m.click(modelsTab)
  await m.settle()
  return { m, calls }
}

const rowOf = (m: Awaited<ReturnType<typeof mount>>, id: string) =>
  Array.from(m.container.querySelectorAll<HTMLElement>('.dsm-workbuddy-model'))
    .find(row => (row.querySelector('.dsm-workbuddy-model-name')?.textContent ?? '').includes(id))!

const enabledBox = (row: HTMLElement) => row.querySelector<HTMLInputElement>('.dsm-workbuddy-model-enabled input')!
const imageBox = (row: HTMLElement) => row.querySelector<HTMLInputElement>('.dsm-workbuddy-model-image input')!

describe('image input defaults for supportsImages models', () => {
  it('pre-checks image input when enabling a supportsImages model, and keeps a manual untick', async () => {
    const models = [
      { id: 'm-vision', name: 'Vision Model', supportsImages: true },
      { id: 'm-text', name: 'Text Model', supportsImages: false },
    ]
    const { m } = await render(models, [])
    const vision = rowOf(m, 'Vision Model')
    const text = rowOf(m, 'Text Model')
    expect(enabledBox(vision).checked).toBe(false)
    expect(imageBox(vision).checked).toBe(false)

    await m.click(enabledBox(vision))
    expect(enabledBox(vision).checked).toBe(true)
    expect(imageBox(vision).checked, 'enabling a supportsImages model must default image input ON').toBe(true)
    await m.click(enabledBox(text))
    expect(imageBox(text).checked, 'a model without supportsImages stays unchecked').toBe(false)

    // Manual untick sticks (no forced re-add).
    await m.click(imageBox(vision))
    expect(imageBox(vision).checked).toBe(false)
    await m.settle()
    expect(imageBox(vision).checked).toBe(false)
    await m.unmount()
  })

  it('pre-checks newly introduced supportsImages models on refresh without overwriting manual picks', async () => {
    const initial = [
      { id: 'm-existing', name: 'Existing Model', supportsImages: true },
    ]
    const refreshed = [
      { id: 'm-existing', name: 'Existing Model', supportsImages: true },
      { id: 'm-new', name: 'New Model', supportsImages: true },
      { id: 'm-new-text', name: 'New Text Model', supportsImages: false },
    ]
    const { m } = await render(initial, ['m-existing'], ['m-existing'])
    const existing = rowOf(m, 'Existing Model')
    // User manually unticks the existing model's image input.
    await m.click(imageBox(existing))
    expect(imageBox(existing).checked).toBe(false)

    const refreshBtn = m.button('row.modelsRefresh')
    stubFetch(url => ({
      body: String(url).includes('models/refresh')
        ? { models: refreshed }
        : usageOf(refreshed, ['m-existing'], []),
    }))
    await m.click(refreshBtn)
    await m.settle()
    expect(rowOf(m, 'Existing Model')?.textContent).toContain('Existing Model')
    expect(imageBox(rowOf(m, 'Existing Model')).checked, 'refresh must not restore a manual untick').toBe(false)
    expect(imageBox(rowOf(m, 'New Model')).checked, 'a new supportsImages model must default ON').toBe(true)
    expect(imageBox(rowOf(m, 'New Text Model')).checked).toBe(false)
    await m.unmount()
  })
})
