// @vitest-environment jsdom
/**
 * The compact layout contract after the 「能力」 tab was removed (5.20.0 → now).
 *
 * The old capabilities panel owned its own 18px gap, and every preference group
 * carried ad-hoc padding to fake spacing that the panel did not have. That tab
 * is gone: its settings moved to 「通用设置」 (or a compact preference block at
 * the foot of the accounts panel on a standalone page surface), and the model
 * card was compressed from a 110px two-block stack to a 63px two-row grid.
 *
 * These tests pin the CSS CONTRACT that produces those numbers. jsdom computes
 * no real layout, so the pixel measurements live in the headless-Chrome
 * fixtures; this file pins the properties that must not drift back.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WorkBuddyCard } from '../src/client/WorkBuddyCard.tsx'
import { WORKBUDDY_CARD_CSS } from '../src/client/styles.ts'
import { en, zh } from '../src/client/locales.ts'
import { mount, fakeScope, stubFetch, t } from './pool-render-helpers.tsx'

afterEach(() => { vi.unstubAllGlobals() })

const usageOf = (region: string): Record<string, unknown> => ({
  status: 'signed-in',
  region,
  domain: region === 'cn' ? 'www.codebuddy.cn' : 'www.workbuddy.ai',
  accountId: `${region}-1`,
  accountName: `${region} One`,
  tokenExpiresAtMs: Date.now() + 86_400_000,
  selectionExplicit: true,
  accounts: [{ accountId: `${region}-1`, accountName: `${region} One` }],
  models: [{ id: 'glm-5.3', name: 'GLM-5.3' }],
  enabledModelIds: ['glm-5.3'],
  imageModelIds: [],
  contextBudgets: {},
  credits: { total: 10, expiringSoon: 0, packages: [] },
})

async function render(): Promise<Awaited<ReturnType<typeof mount>>> {
  const body = usageOf('cn')
  stubFetch((url, init) => ({
    body: url.includes('__save')
      ? { value: (JSON.parse(String(init?.body)) as { value: unknown }).value }
      : body,
  }))
  const m = await mount(WorkBuddyCard, { t, settingsScope: fakeScope({}), view: 'page' })
  await m.settle()
  return m
}

/** Read one declaration out of a selector's block in the emitted CSS. */
function ruleBody(css: string, selector: string): string {
  const at = css.indexOf(`${selector}{`)
  if (at < 0) {
    const shared = css.indexOf(selector)
    if (shared < 0) return ''
    const brace = css.indexOf('{', shared)
    return brace < 0 ? '' : css.slice(brace + 1, css.indexOf('}', brace))
  }
  return css.slice(at + selector.length + 1, css.indexOf('}', at))
}

describe('the capabilities tab is gone, not merely empty', () => {
  it('removes the tab, the panel and both locale keys', async () => {
    const m = await render()
    try {
      expect(m.container.querySelector('#dsm-workbuddy-tab-capabilities')).toBeNull()
      expect(m.container.querySelector('#dsm-workbuddy-panel-capabilities')).toBeNull()
      expect(m.container.querySelectorAll('.dsm-workbuddy-panel-tab')).toHaveLength(5)
      for (const dict of [en, zh]) {
        expect('row.panelCapabilities' in dict).toBe(false)
        expect('row.panelCapabilitiesHint' in dict).toBe(false)
      }
    } finally {
      await m.unmount()
    }
  })

  it('shows exactly one panel at a time, whichever tab is clicked', async () => {
    const m = await render()
    try {
      for (const id of ['accounts', 'models', 'diag', 'ledger', 'sdk']) {
        const tab = m.container.querySelector('#dsm-workbuddy-tab-' + id)
        if (tab === null) throw new Error(`${id} tab missing`)
        await m.click(tab)
        const open = ['accounts', 'models', 'diag', 'ledger', 'sdk'].filter(other => {
          const panel = m.container.querySelector('#dsm-workbuddy-panel-' + other)
          return panel !== null && !panel.hasAttribute('hidden')
        })
        expect(open, `clicking ${id} left these panels open`).toEqual([id])
      }
    } finally {
      await m.unmount()
    }
  })

  it('pins the hidden guard so a display rule cannot paint a hidden panel over its siblings', () => {
    // 5.20.1 regression: an ID-level display:flex rule outranked the UA sheet's
    // [hidden]{display:none}, so the capabilities panel ignored `hidden` and
    // covered the diagnostics and SDK panels. No panel owns a display rule now,
    // and this class-level !important guard keeps that true for all five tabs.
    const body = ruleBody(WORKBUDDY_CARD_CSS, '.dsm-workbuddy-panel[hidden]')
    expect(body, 'the hidden guard is missing').not.toBe('')
    expect(body).toMatch(/display:\s*none/)
    expect(body).toMatch(/!important/)
  })

  it('keeps the standalone preferences in one compact block with a single gap', () => {
    const css = WORKBUDDY_CARD_CSS
    expect(ruleBody(css, '.dsm-workbuddy-preferences')).toMatch(/gap:\s*10px/)
    expect(ruleBody(css, '.dsm-workbuddy-prefs')).toMatch(/gap:\s*10px/)
    expect(ruleBody(css, '.dsm-workbuddy-prefs')).toMatch(/padding:\s*0(;|$)/)
    // No dead ID-level capabilities rules left in the stylesheet.
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/#dsm-workbuddy-panel-capabilities/)
  })
})

describe('the model card is a compact two-row grid, not a tall stack', () => {
  it('aligns name/controls and meta/actions in two columns', () => {
    const card = ruleBody(WORKBUDDY_CARD_CSS, ':is(.dswba-unified-workbuddy, .dsm-workbuddy-page) .dsm-workbuddy-model')
    expect(card).toContain('grid-template-columns:minmax(0,1fr) auto')
    expect(card).toContain('padding:6px 10px')
    expect(card).toContain('row-gap:3px')
    // The two wrapper rows become grid items' parents via display:contents, so
    // their children land directly in the card's two-column grid.
    expect(WORKBUDDY_CARD_CSS).toContain(':is(.dswba-unified-workbuddy, .dsm-workbuddy-page) .dsm-workbuddy-model-head,\n:is(.dswba-unified-workbuddy, .dsm-workbuddy-page) .dsm-workbuddy-model-details{display:contents}')
    // And the name is the ONLY shrinkable column, so long names ellipsize
    // instead of pushing the controls out of the row.
    expect(ruleBody(WORKBUDDY_CARD_CSS, ':is(.dswba-unified-workbuddy, .dsm-workbuddy-page) .dsm-workbuddy-model-controls')).toContain('flex:none')
  })

  it('falls back to a single column in a narrow container', () => {
    expect(WORKBUDDY_CARD_CSS).toContain('@container (max-width:430px)')
    expect(WORKBUDDY_CARD_CSS).toContain(':is(.dswba-unified-workbuddy, .dsm-workbuddy-page) .dsm-workbuddy-model{grid-template-columns:minmax(0,1fr);grid-template-rows:auto auto auto auto;row-gap:3px}')
  })

  it('shrinks the probe buttons and selects to fit the compact row', () => {
    expect(ruleBody(WORKBUDDY_CARD_CSS, ':is(.dswba-unified-workbuddy, .dsm-workbuddy-page) .dsm-workbuddy-model-probe')).toContain('min-height:24px')
    expect(WORKBUDDY_CARD_CSS).toContain(':is(.dswba-unified-workbuddy, .dsm-workbuddy-page) .dsm-workbuddy-model select.dsm-workbuddy-context-budget,\n:is(.dswba-unified-workbuddy, .dsm-workbuddy-page) .dsm-workbuddy-model select.dsm-workbuddy-model-effort-select{min-height:22px')
  })
})

describe('the gateway card speaks the same typography as its neighbours', () => {
  it('sets the switch-row size on the card row', () => {
    const body = ruleBody(WORKBUDDY_CARD_CSS, '.dsm-workbuddy-cnbase-row')
    expect(body, '.dsm-workbuddy-cnbase-row has no rule').not.toBe('')
    expect(body).toMatch(/font-size:\s*13px/)
    expect(body).toMatch(/line-height:\s*18px/)
  })

  it('indents the standalone card so its title lines up with switch labels', () => {
    const body = ruleBody(WORKBUDDY_CARD_CSS, '.dsm-workbuddy-cnbase')
    expect(body).toMatch(/padding:\s*8px 10px 8px 25px/)
  })
})

describe('the region hint adds no margin on top of the column gap', () => {
  const css = WORKBUDDY_CARD_CSS
  const ruleFor = (selector: string): string => {
    const at = css.indexOf(`${selector}{`)
    if (at < 0) return ''
    return css.slice(at, css.indexOf('}', at) + 1)
  }

  it('gives the hint no vertical margin at all', () => {
    const hint = ruleFor('.dsm-workbuddy-tab-hint')
    expect(hint, 'the region hint rule is missing').not.toBe('')
    expect(hint, 'the hint must not add margin on top of the column gap').toMatch(/margin:0[;}]/u)
  })

  it('keeps the caution line free of negative margin too', () => {
    const warn = ruleFor('.dsm-workbuddy-free-quota-warn')
    expect(warn, 'the caution rule is missing').not.toBe('')
    expect(warn, 'a negative margin pulls the line into its neighbour').not.toMatch(/margin[^;]*-\d/u)
  })
})
