/**
 * A hover/focus explanation card for switches, titles and controls.
 *
 * The tooltip and the ⓘ click dialog are rendered through a portal into
 * `document.body` with `position: fixed` and clamped to the viewport.
 * Rendering inside the row failed in real browsers: card-row titles and pool
 * panels carry `overflow: hidden` / `overflow: auto`, which clipped absolute
 * popups to nothing so hover and ⓘ clicks appeared to do nothing.
 */

import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactElement, FocusEvent } from 'react'
import { createPortal } from 'react-dom'
import { C } from './GlobalCheckinPanel.tsx'

export interface HoverCardProps {
  /** Short heading, e.g. the switch or button label. */
  title: string
  /** One or two lines explaining scope, credits and side effects. */
  body: string
  /** The button (or other trigger) wrapped by this hover card. */
  children?: ReactElement
  /** Optional explicit horizontal alignment; default clamps inside viewport. */
  align?: 'start' | 'center' | 'end'
  /** Extra class on the wrapper, when the wrapper itself is a layout item. */
  className?: string
  /** Also open on click (toggles), closing on outside click or Escape. */
  clickToggle?: boolean
}

const CARD_WIDTH = 250

interface Point { left: number, top: number }

function placePopup(trigger: DOMRect, popup: DOMRect, preferAbove: boolean): Point {
  const vw = typeof window === 'undefined' ? 1024 : window.innerWidth
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight
  const w = popup.width || CARD_WIDTH
  const h = popup.height || 80
  let left = preferAbove
    ? trigger.left + trigger.width / 2 - w / 2
    : trigger.left - 16
  left = Math.min(Math.max(left, 8), Math.max(8, vw - w - 8))
  let top = preferAbove ? trigger.top - h - 8 : trigger.bottom + 8
  if (top < 8) top = trigger.bottom + 8
  if (top + h > vh - 8) top = Math.max(8, trigger.top - h - 8)
  if (top + h > vh - 8) top = 8
  return { left: Math.round(left), top: Math.round(top) }
}

function PopupContent({ title, body, kind }: { title: string, body: string, kind: 'tip' | 'dialog' }) {
  void kind
  return [
    h('span', { key: 't', style: { fontSize: 12.5, fontWeight: 650, color: C.brand } }, title),
    h('span', { key: 'b', style: { fontSize: 12, color: C.sub } }, body),
  ]
}

export function HoverCard({ title, body, align, className, clickToggle, children }: HoverCardProps): ReactElement {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<Point | null>(null)
  const wrapRef = useRef<HTMLSpanElement>(null)
  const tipRef = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    if (!open) { setPos(null); return }
    const update = (): void => {
      const wrap = wrapRef.current
      const tip = tipRef.current
      if (!wrap || !tip) return
      const next = placePopup(wrap.getBoundingClientRect(), tip.getBoundingClientRect(), true)
      setPos(current => current && Math.abs(current.left - next.left) < 1 && Math.abs(current.top - next.top) < 1 ? current : next)
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, align])

  useEffect(() => {
    if (!clickToggle || !open) return
    const onDocPointer = (event: Event): void => {
      const target = event.target as Node | null
      if (target !== null && !wrapRef.current?.contains(target)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDocPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDocPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [clickToggle, open])

  if (children === undefined) return h('span', null)
  return h(
    'span',
    {
      ref: wrapRef,
      className: `dswba-hover-card-wrap${className === undefined ? '' : ` ${className}`}`,
      onMouseEnter: () => setOpen(true),
      onMouseLeave: () => setOpen(false),
      onFocus: (event: FocusEvent) => {
        const t = event.target as HTMLElement | null
        if (t && t.closest('.dswba-info-wrap')) return
        setOpen(true)
      },
      onBlur: (event: FocusEvent) => {
        const next = (event as unknown as { relatedTarget?: Node | null }).relatedTarget
        if (next && wrapRef.current?.contains(next)) return
        setOpen(false)
      },
      onClick: clickToggle
        ? (event: { stopPropagation: () => void }) => { event.stopPropagation(); setOpen(current => !current) }
        : undefined,
    },
    children,
    open
      ? createPortal(
          h('span', {
            ref: tipRef,
            className: 'dswba-hover-card',
            role: 'tooltip',
            style: {
              position: 'fixed',
              left: pos === null ? -9999 : pos.left,
              top: pos === null ? -9999 : pos.top,
              visibility: pos === null ? 'hidden' : 'visible',
              width: CARD_WIDTH,
              maxWidth: 'calc(100vw - 16px)',
              maxHeight: 'min(320px, 70vh)',
              overflowY: 'hidden',
              boxSizing: 'border-box',
              overflowWrap: 'anywhere',
              wordBreak: 'break-word',
              zIndex: 10000,
              pointerEvents: 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              padding: '10px 12px',
              border: `1px solid ${C.border}`,
              borderRadius: 12,
              background: C.cardStrong,
              boxShadow: '0 8px 24px rgba(0,0,0,.35)',
              textAlign: 'left',
              whiteSpace: 'normal',
              fontWeight: 400,
              lineHeight: 1.5,
            } as CSSProperties,
          }, ...PopupContent({ title, body, kind: 'tip' })),
          document.body,
        )
      : null,
  )
}

/**
 * ⓘ 感叹号点击弹窗：与标题 hover 弹出框共用同一套卡片样式，Portal 到 body 固定定位。
 */
export function InfoButton({ title, body, label }: { title: string, body: string, label?: string }): ReactElement {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<Point | null>(null)
  const wrapRef = useRef<HTMLSpanElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const cardRef = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    if (!open) { setPos(null); return }
    const update = (): void => {
      const btn = btnRef.current
      const card = cardRef.current
      if (!btn || !card) return
      const next = placePopup(btn.getBoundingClientRect(), card.getBoundingClientRect(), false)
      setPos(current => current && Math.abs(current.left - next.left) < 1 && Math.abs(current.top - next.top) < 1 ? current : next)
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDocPointer = (event: Event): void => {
      const target = event.target as Node | null
      if (target === null) return
      if (wrapRef.current?.contains(target) || cardRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') { setOpen(false); btnRef.current?.focus() }
    }
    document.addEventListener('pointerdown', onDocPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDocPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return h(
    'span',
    { ref: wrapRef, className: 'dswba-info-wrap', style: { position: 'relative', display: 'inline-flex', alignItems: 'center', verticalAlign: 'middle' } },
    h(
      'button',
      {
        type: 'button',
        ref: btnRef,
        'aria-label': label ?? title,
        'aria-expanded': open,
        className: 'dswba-info-btn',
        onClick: () => {
          setOpen(current => {
            if (current) btnRef.current?.focus()
            return !current
          })
        },
        style: {
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          width: 18, height: 18, padding: 0, marginLeft: 4,
          border: `1px solid ${C.border}`, borderRadius: 999,
          background: 'transparent', color: C.sub,
          fontSize: 11, lineHeight: 1, cursor: 'pointer', flex: '0 0 auto',
        },
      },
      'ⓘ',
    ),
    open
      ? createPortal(
          h('span', {
            ref: cardRef,
            className: 'dswba-hover-card dswba-info-card',
            role: 'dialog',
            style: {
              position: 'fixed',
              left: pos === null ? -9999 : pos.left,
              top: pos === null ? -9999 : pos.top,
              visibility: pos === null ? 'hidden' : 'visible',
              width: CARD_WIDTH, maxWidth: 'calc(100vw - 16px)',
              maxHeight: 'min(360px, 75vh)', overflowY: 'auto',
              boxSizing: 'border-box', overflowWrap: 'anywhere', wordBreak: 'break-word',
              zIndex: 10001, pointerEvents: 'auto',
              display: 'flex', flexDirection: 'column', gap: 4,
              padding: '10px 12px', border: `1px solid ${C.border}`, borderRadius: 12,
              background: C.cardStrong, boxShadow: '0 8px 24px rgba(0,0,0,.35)',
              textAlign: 'left', whiteSpace: 'normal', fontWeight: 400, lineHeight: 1.5,
            } as CSSProperties,
          }, ...PopupContent({ title, body, kind: 'dialog' })),
          document.body,
        )
      : null,
  )
}
