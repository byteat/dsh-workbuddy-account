/**
 * Global hover descriptions for legacy `title` attributes.
 *
 * Many controls still carry native `title` text. Native tooltips wait ~1s,
 * cannot be styled, and never open on click. A single module-level listener
 * pair (reference-counted so any mount/unmount order stays correct) takes over
 * hovered `[title]` elements, moves the text into `data-dsw-title` while
 * hovered to suppress the native tooltip, and shows the styled tooltip card
 * portaled to `document.body`.
 *
 * Moving the pointer BETWEEN children of the same host must NOT dismiss the
 * tooltip: check `host.contains(target)` before treating a `mouseover` as a
 * different target.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { createPortal } from 'react-dom'
import { C } from './GlobalCheckinPanel.tsx'

interface ActiveTip { host: HTMLElement, text: string }

type Listener = (tip: ActiveTip | null) => void

const listeners = new Set<Listener>()
let refCount = 0
let currentTip: ActiveTip | null = null

function setSharedTip(next: ActiveTip | null): void {
  currentTip = next
  for (const fn of listeners) fn(next)
}

function restoreHost(host: HTMLElement): void {
  const saved = host.getAttribute('data-dsw-title')
  if (saved !== null) {
    host.setAttribute('title', saved)
    host.removeAttribute('data-dsw-title')
  }
}

function restore(): void {
  if (currentTip) {
    restoreHost(currentTip.host)
    setSharedTip(null)
  }
}

function onOver(event: Event): void {
  const target = event.target as Element | null
  if (!target || typeof target.closest !== 'function') return
  // Already inside the active host (e.g. moved from button to inner svg/span):
  // keep the tooltip open and the native title suppressed.
  if (currentTip && currentTip.host.contains(target)) return
  if (target.closest('.dswba-hover-card-wrap') || target.closest('.dswba-native-tip')) { restore(); return }
  const host = target.closest('[title]') as HTMLElement | null
  if (!host) { restore(); return }
  const text = (host.getAttribute('title') || '').trim()
  if (text === '') { restore(); return }
  if (currentTip && currentTip.host !== host) restoreHost(currentTip.host)
  if (!host.hasAttribute('data-dsw-title')) {
    host.setAttribute('data-dsw-title', text)
    host.removeAttribute('title')
  }
  setSharedTip({ host, text })
}

function onOut(event: Event): void {
  if (!currentTip) return
  const related = (event as MouseEvent).relatedTarget as Element | null
  if (related && currentTip.host.contains(related)) return
  restore()
}

function onKey(event: KeyboardEvent): void { if (event.key === 'Escape') restore() }

function attach(): void {
  document.addEventListener('mouseover', onOver)
  document.addEventListener('mouseout', onOut)
  document.addEventListener('pointerdown', restore, true)
  document.addEventListener('keydown', onKey)
  window.addEventListener('scroll', restore, true)
  window.addEventListener('resize', restore)
}

function detach(): void {
  document.removeEventListener('mouseover', onOver)
  document.removeEventListener('mouseout', onOut)
  document.removeEventListener('pointerdown', restore, true)
  document.removeEventListener('keydown', onKey)
  window.removeEventListener('scroll', restore, true)
  window.removeEventListener('resize', restore)
  restore()
}

export function DescriptionTooltips(): ReactElement | null {
  const [tip, setTip] = useState<ActiveTip | null>(currentTip)
  const [pos, setPos] = useState<{ left: number, top: number } | null>(null)
  const tipRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    listeners.add(setTip)
    refCount += 1
    if (refCount === 1) attach()
    setTip(currentTip)
    return () => {
      listeners.delete(setTip)
      refCount -= 1
      if (refCount === 0) detach()
    }
  }, [])

  useLayoutEffect(() => {
    if (!tip) { setPos(null); return }
    const compute = (): void => {
      if (!tip.host.isConnected) return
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
      setPos(current => current && Math.abs(current.left - left) < 1 && Math.abs(current.top - top) < 1
        ? current : { left: Math.round(left), top: Math.round(top) })
    }
    compute()
    window.addEventListener('scroll', compute, true)
    window.addEventListener('resize', compute)
    return () => {
      window.removeEventListener('scroll', compute, true)
      window.removeEventListener('resize', compute)
    }
  }, [tip])

  if (!tip || !tip.host.isConnected) return null
  const style: CSSProperties = {
    position: 'fixed',
    left: pos === null ? -9999 : pos.left,
    top: pos === null ? -9999 : pos.top,
    visibility: pos === null ? 'hidden' : 'visible',
    width: 250, maxWidth: 'calc(100vw - 16px)',
    maxHeight: 'min(320px, 70vh)', overflowY: 'hidden',
    boxSizing: 'border-box', overflowWrap: 'anywhere', wordBreak: 'break-word',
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
