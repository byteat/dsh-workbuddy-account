/**
 * Global hover descriptions for legacy `title` attributes.
 *
 * Many controls (sort segments, row actions, model labels, pool ranks) still
 * carry native `title` text. Native tooltips wait ~1s, cannot be styled, and
 * never open on click. This component listens once for `mouseover` on any
 * `[title]` that is not already handled by a custom `HoverCard`, moves the
 * text into `data-dsw-title` while hovered (suppressing the native tooltip),
 * and shows the same styled tooltip card portaled to `document.body`.
 * On mouseleave / click / scroll / Escape it restores `title` verbatim.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { C } from './GlobalCheckinPanel.tsx'

interface ActiveTip { host: HTMLElement, text: string }

let activeInstances = 0

export function DescriptionTooltips(): ReactElement | null {
  const [tip, setTip] = useState<ActiveTip | null>(null)
  const [pos, setPos] = useState<{ left: number, top: number } | null>(null)
  const tipRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (activeInstances > 0) {
      activeInstances += 1
      return () => { activeInstances -= 1 }
    }
    activeInstances += 1
    let cleaned = false
    const restore = (): void => {
      setTip(current => {
        if (current) {
          const saved = current.host.getAttribute('data-dsw-title')
          if (saved !== null) {
            current.host.setAttribute('title', saved)
            current.host.removeAttribute('data-dsw-title')
          }
        }
        return null
      })
    }

    const onOver = (event: Event): void => {
      const target = event.target as Element | null
      if (!target || typeof target.closest !== 'function') return
      if (target.closest('.dswba-hover-card-wrap') || target.closest('.dswba-native-tip')) return
      const host = target.closest('[title]') as HTMLElement | null
      if (!host) { restore(); return }
      const text = (host.getAttribute('title') || '').trim()
      if (text === '') return
      setTip(current => {
        if (current && current.host !== host) {
          const prev = current.host.getAttribute('data-dsw-title')
          if (prev !== null) {
            current.host.setAttribute('title', prev)
            current.host.removeAttribute('data-dsw-title')
          }
        }
        if (!host.hasAttribute('data-dsw-title')) {
          host.setAttribute('data-dsw-title', text)
          host.removeAttribute('title')
        }
        return { host, text }
      })
    }

    const onOut = (event: Event): void => {
      const related = (event as MouseEvent).relatedTarget as Element | null
      setTip(current => {
        if (!current) return null
        if (related && current.host.contains(related)) return current
        const saved = current.host.getAttribute('data-dsw-title')
        if (saved !== null) {
          current.host.setAttribute('title', saved)
          current.host.removeAttribute('data-dsw-title')
        }
        return null
      })
    }

    const onKey = (event: KeyboardEvent): void => { if (event.key === 'Escape') restore() }

    document.addEventListener('mouseover', onOver)
    document.addEventListener('mouseout', onOut)
    document.addEventListener('pointerdown', restore, true)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', restore, true)
    window.addEventListener('resize', restore)
    return () => {
      activeInstances -= 1
      if (cleaned) return
      cleaned = true
      document.removeEventListener('mouseover', onOver)
      document.removeEventListener('mouseout', onOut)
      document.removeEventListener('pointerdown', restore, true)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', restore, true)
      window.removeEventListener('resize', restore)
      restore()
    }
  }, [])

  useLayoutEffect(() => {
    if (!tip) { setPos(null); return }
    const hostRect = tip.host.getBoundingClientRect()
    const el = tipRef.current
    const tw = el ? el.getBoundingClientRect().width : 250
    const th = el ? el.getBoundingClientRect().height : 60
    const vw = window.innerWidth
    const vh = window.innerHeight
    let left = hostRect.left + hostRect.width / 2 - tw / 2
    left = Math.min(Math.max(left, 8), Math.max(8, vw - tw - 8))
    let top = hostRect.top - th - 8
    if (top < 8) top = hostRect.bottom + 8
    if (top + th > vh - 8) top = Math.max(8, vh - th - 8)
    setPos({ left: Math.round(left), top: Math.round(top) })
  }, [tip])

  if (!tip) return null
  const style: CSSProperties = {
    position: 'fixed',
    left: pos === null ? -9999 : pos.left,
    top: pos === null ? -9999 : pos.top,
    visibility: pos === null ? 'hidden' : 'visible',
    width: 250, maxWidth: 'calc(100vw - 16px)',
    zIndex: 10000, pointerEvents: 'none',
    display: 'flex', flexDirection: 'column', gap: 4,
    padding: '10px 12px', border: `1px solid ${C.border}`, borderRadius: 12,
    background: C.cardStrong, boxShadow: '0 8px 24px rgba(0,0,0,.35)',
    textAlign: 'left', whiteSpace: 'normal', fontWeight: 400, lineHeight: 1.5,
  }
  return createPortal(
    <span ref={tipRef} className="dswba-hover-card dswba-native-tip" role="tooltip" style={style}>
      <span style={{ fontSize: 12, color: C.brand }}>{tip.text}</span>
    </span>,
    document.body,
  )
}
