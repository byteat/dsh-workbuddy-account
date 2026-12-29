// @vitest-environment jsdom
/**
 * Real-browser root causes verified in Chromium:
 *  - overflow:hidden ancestors clipped absolute tooltips/dialogs -> Portal to body.
 *  - legacy `title` controls had no hover/click custom descriptions -> delegated
 *    DescriptionTooltips portal with native `title` restored on leave.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { HoverCard, InfoButton } from '../src/client/HoverCard.tsx'
import { DescriptionTooltips } from '../src/client/DescriptionTooltips.tsx'
import { hoverProbeReason } from '../src/client/probe-reason.ts'
import { mount } from './pool-render-helpers.tsx'

afterEach(() => {
  for (const el of Array.from(document.querySelectorAll('.dswba-hover-card'))) el.remove()
  document.querySelectorAll('[data-dsw-title]').forEach(el => {
    const t = el.getAttribute('data-dsw-title')
    if (t !== null) el.setAttribute('title', t)
    el.removeAttribute('data-dsw-title')
  })
})

describe('portaled descriptions and global native-title fallback', () => {
  it('strips JSON envelopes into human sentences and wraps long tokens inside popups', async () => {
    const raw = JSON.stringify({
      code: 6004,
      msg: '您的使用量已超出频率限制，将在 2026-12-30 18:08:48 UTC+8 重置，您也可以切换其他模型继续使用。',
      requestId: '01a2c17cb6097f58afd7706766d4948b',
      displayType: 'LIMIT_AUTHORIZE',
      resetAt: 1798625328,
      extra: { resetAt: 1798625328 },
    })
    const cleaned = hoverProbeReason(raw)
    expect(cleaned).toContain('您的使用量已超出频率限制')
    expect(cleaned).not.toContain('requestId')
    expect(cleaned).not.toContain('01a2c17cb6097f58afd7706766d4948b')
    expect(cleaned).not.toContain('{')
    expect(hoverProbeReason(raw).length).toBeLessThan(120)
    // Non-JSON text still passes, capped at 240 chars.
    expect(hoverProbeReason('x'.repeat(500)).length).toBe(240)

    const m = await mount(() => (
      <div>
        <HoverCard title="详情" body={`token-${'a'.repeat(300)}`}><span className="t">提示</span></HoverCard>
        <InfoButton title="详情" body={`id_${'b'.repeat(300)}`} label="info" />
        <DescriptionTooltips />
        <button className="raw" title={raw}>原始</button>
      </div>
    ), {})
    try {
      const wrap = m.container.querySelector('.dswba-hover-card-wrap') as HTMLElement
      await act(async () => { wrap.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })) })
      const tip = document.body.querySelector('[role=tooltip]') as HTMLElement
      expect(tip.style.overflowWrap).toBe('anywhere')
      expect(tip.style.boxSizing).toBe('border-box')
      await act(async () => { wrap.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })) })

      const info = m.container.querySelector('.dswba-info-btn') as HTMLElement
      await act(async () => { info.click() })
      const dlg = document.body.querySelector('[role=dialog]') as HTMLElement
      expect(dlg.style.overflowWrap).toBe('anywhere')
      expect(dlg.style.wordBreak).toBe('break-word')
      await act(async () => { info.click() })

      // Native title route (DescriptionTooltips) also wraps and cleans only via title passed in.
      const rawBtn = m.container.querySelector('.raw') as HTMLElement
      await act(async () => { rawBtn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })) })
      const ntip = document.body.querySelector('.dswba-native-tip') as HTMLElement
      expect(ntip.style.overflowWrap).toBe('anywhere')
      expect(ntip.style.boxSizing).toBe('border-box')
    } finally {
      await m.unmount()
    }
  })

  it('renders HoverCard tooltip and InfoButton dialog via document.body portal (immune to overflow:hidden)', async () => {
    const host = document.createElement('div')
    host.style.overflow = 'hidden'
    host.style.height = '20px'
    document.body.appendChild(host)
    try {
      const m = await mount(
        () => (
          <div>
            <HoverCard title="标题" body="完整描述文字"><span className="lbl">标签</span></HoverCard>
            <InfoButton title="标题" body="信息按钮描述" label="信息" />
          </div>
        ),
        {},
      )
      host.appendChild(m.container)
      const wrap = host.querySelector('.dswba-hover-card-wrap') as HTMLElement
      await act(async () => { wrap.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })) })
      const tip = document.body.querySelector('[role=tooltip]') as HTMLElement
      expect(tip).not.toBeNull()
      expect(tip.parentElement).toBe(document.body)
      expect(tip.style.position).toBe('fixed')
      expect(tip.textContent).toContain('完整描述文字')
      await act(async () => { wrap.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })) })
      expect(document.body.querySelector('[role=tooltip]')).toBeNull()

      const info = host.querySelector('.dswba-info-btn') as HTMLElement
      await act(async () => { info.click() })
      const dlg = document.body.querySelector('[role=dialog]') as HTMLElement
      expect(dlg).not.toBeNull()
      expect(dlg.parentElement).toBe(document.body)
      expect(dlg.style.position).toBe('fixed')
      expect(dlg.textContent).toContain('信息按钮描述')
      await m.unmount()
    } finally {
      host.remove()
    }
  })

  it('turns native title into immediate styled tooltip on hover and restores title verbatim on leave', async () => {
    const withTip = await mount(() => (<div className="dt-wrap"><span><button className="b1" title="操作说明：先校验再提交">操作</button></span><DescriptionTooltips /></div>), {})
    try {
      const btn = withTip.container.querySelector('.b1') as HTMLButtonElement
      await act(async () => { btn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })) })
      expect(btn.getAttribute('title')).toBeNull()
      expect(document.body.querySelector('.dswba-native-tip')?.textContent).toContain('操作说明：先校验再提交')
      await act(async () => { btn.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })) })
      expect(btn.getAttribute('title')).toBe('操作说明：先校验再提交')
      expect(document.body.querySelector('.dswba-native-tip')).toBeNull()
    } finally {
      await withTip.unmount()
    }
  })

  it('keeps the tooltip open when moving onto inner icons/text and survives out-of-order unmount', async () => {
    const first = await mount(() => (<div><DescriptionTooltips /></div>), {})
    const second = await mount(() => (
      <div>
        <button className="btn-icon" title="带子图标的按钮说明"><svg className="ico" width="10" height="10" /></button>
        <DescriptionTooltips />
      </div>
    ), {})
    try {
      const btn = second.container.querySelector('.btn-icon') as HTMLButtonElement
      const svg = btn.querySelector('svg') as unknown as Element
      await act(async () => { btn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })) })
      expect(document.body.querySelector('.dswba-native-tip')).not.toBeNull()
      // Pointer moves from the button onto its inner svg: still same host.
      await act(async () => { svg.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: btn })) })
      expect(document.body.querySelector('.dswba-native-tip')?.textContent).toContain('带子图标的按钮说明')
      expect(btn.getAttribute('title')).toBeNull()
      await act(async () => { btn.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })) })
      expect(btn.getAttribute('title')).toBe('带子图标的按钮说明')
      // Unmount the FIRST instance while the second stays mounted: still works.
      await first.unmount()
      await act(async () => { btn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })) })
      expect(document.body.querySelector('.dswba-native-tip')?.textContent).toContain('带子图标的按钮说明')
    } finally {
      await second.unmount()
      if (first) { try { await first.unmount() } catch { /* already unmounted */ } }
    }
  })
})
