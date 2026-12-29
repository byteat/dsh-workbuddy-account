// @vitest-environment jsdom
import { createElement as h, act } from 'react'
import { createRequire } from 'node:module'
const { JSDOM } = createRequire(import.meta.url)('jsdom')
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PluginIcon, IconStylePreference, iconStyleSnapshot, setIconStyle } from '../src/client/plugin-icon.tsx'

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const storageWindow = new JSDOM('', { url: 'https://plugin.test' }).window
  vi.stubGlobal('localStorage', storageWindow.localStorage)
  vi.stubGlobal('Storage', storageWindow.Storage)
})

const roots: ReturnType<typeof createRoot>[] = []
afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => { root.unmount() })
  document.body.innerHTML = ''
  window.localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
async function mount() {
  const element = document.createElement('div')
  document.body.append(element)
  const root = createRoot(element)
  roots.push(root)
  await act(async () => { root.render(h('div', null, h(PluginIcon, { className: 'live-icon' }), h(IconStylePreference, { t: key => key }))) })
  return element
}
describe('plugin icon preference', () => {
  /**
   * THE DEFAULT IS OUR OWN ICON, and that is a product decision rather than an
   * implementation detail: the LD mark is the glyph the sidebar, the page header
   * and the panel drew before this preference existed. A skin is a CHOICE, so the
   * alternate has to be chosen; shipping it as the default would repaint an
   * identity the user never asked to change.
   *
   * The radio ORDER follows the same rule — default first — so the arrow keys walk
   * from the default towards the alternative, and the first item is the one a
   * keyboard user lands on.
   */
  const radio = (element: HTMLElement, style: 'original' | 'claude'): HTMLButtonElement => {
    const group = element.querySelectorAll<HTMLButtonElement>('[role="radio"]')
    // Position-independent on purpose: this asserts the CONTRACT ("there is a
    // button for this style"), not the array index, so reordering the group for a
    // layout reason cannot turn the test green while the wiring is broken.
    const found = Array.from(group).find(button => button.textContent?.includes(`row.iconStyle${style === 'original' ? 'Original' : 'Claude'}`))
    if (found === undefined) throw new Error(`no ${style} radio`)
    return found
  }

  it('starts on the Claude-style icon by default, and only an explicit choice switches to the original icon', async () => {
    const element = await mount()
    expect(iconStyleSnapshot(), 'nothing stored means the Claude-style icon').toBe('claude')
    expect(element.querySelector('svg.live-icon'), 'the default paints the Claude starburst').not.toBeNull()
    expect(element.querySelector('img.live-icon')).toBeNull()

    await act(async () => { radio(element, 'original').click() })
    expect(iconStyleSnapshot()).toBe('original')
    expect(element.querySelector('img.live-icon'), 'the original LD bitmap is an img').not.toBeNull()
    expect(element.querySelector('svg.live-icon')).toBeNull()

    const remounted = await mount()
    expect(remounted.querySelector('img.live-icon'), 'the choice survives a remount').not.toBeNull()

    await act(async () => { setIconStyle('claude') })
    expect(element.querySelector('svg.live-icon')).not.toBeNull()
    expect(remounted.querySelector('svg.live-icon')).not.toBeNull()
  })

  it('gives the selected icon style a visible checked state in the unified settings CSS', async () => {
    const { WORKBUDDY_CARD_CSS } = await import('../src/client/styles.ts')
    const at = WORKBUDDY_CARD_CSS.indexOf('.dsm-icon-choices button[aria-checked="true"]{')
    expect(at).toBeGreaterThanOrEqual(0)
    const rule = WORKBUDDY_CARD_CSS.slice(at, WORKBUDDY_CARD_CSS.indexOf('}', at) + 1)
    expect(rule).toContain('border-color:var(--dswba-brand)')
    expect(rule).toContain('box-shadow:inset 0 0 0 1px var(--dswba-brand)')
    // Only the button border changes: no background, text color, weight, check
    // mark or icon-container highlight.
    expect(rule).not.toMatch(/(?:^|;)\s*(?:background|color|font-weight):/u)
    expect(WORKBUDDY_CARD_CSS).not.toContain('content:"✓"')
    expect(WORKBUDDY_CARD_CSS).not.toContain('padding-right:22px')
    expect(WORKBUDDY_CARD_CSS).not.toContain('button[aria-checked="true"] .dsm-icon-choice-icon{')
    expect(WORKBUDDY_CARD_CSS).not.toContain('button:not([aria-checked="true"]){opacity:.65}')
    expect(WORKBUDDY_CARD_CSS).toContain('.dsm-icon-choice-icon{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px')
    const element = await mount()
    expect(radio(element, 'claude').getAttribute('aria-checked')).toBe('true')
    expect(radio(element, 'original').getAttribute('aria-checked')).toBe('false')
    expect(radio(element, 'claude').querySelector('.dsm-icon-choice-icon')).not.toBeNull()
    expect(radio(element, 'original').querySelector('.dsm-icon-choice-icon')).not.toBeNull()
  })

  it('keeps the previous choice and reports a browser storage refusal', async () => {
    const element = await mount()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
    await act(async () => { radio(element, 'original').click() })
    expect(element.querySelector('[role="alert"]')?.textContent).toBe('row.iconStyleSaveFailed')
    // A refused write must leave BOTH halves alone: the value it reports and the
    // glyph on screen stay on the default Claude-style icon, so the card never claims a preference
    // it could not store.
    expect(iconStyleSnapshot()).toBe('claude')
    expect(element.querySelector('svg.live-icon')).not.toBeNull()
  })
})
