/**
 * A hover/focus explanation card for switches and action buttons.
 *
 * Native `title` waits ~1s and cannot be styled, so controls with a functional
 * description use this immediate floating card instead. The card has
 * `pointer-events: none` so moving the pointer onto it never steals the hover
 * from the trigger, and it disappears as soon as the pointer leaves or focus
 * moves away.
 *
 * A 250px-wide card cannot be centered on a narrow switch without escaping the
 * panel, so on open we measure the nearest boundary container
 * (`.dswba-unified-settings`, `.dsm-workbuddy-pool`, `.dswba-hover-bound`) and
 * clamp horizontally, flipping below the trigger when the top edge would be
 * clipped and back above when the bottom edge would be clipped.
 *
 * @module dsh-workbuddy-account/client/HoverCard
 */

import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { C } from './GlobalCheckinPanel.tsx'

export interface HoverCardProps {
  /** Short heading, e.g. the switch or button label. */
  title: string
  /** One or two lines explaining scope, credits and side effects. */
  body: string
  /** The button (or other trigger) wrapped by this hover card. */
  children?: ReactElement
  /** Optional explicit horizontal alignment; by default the card clamps itself inside its panel. */
  align?: 'start' | 'center' | 'end'
  /** Extra class on the wrapper, when the wrapper itself is a layout item. */
  className?: string
  /** Also open on click (toggles), closing on outside click or Escape. */
  clickToggle?: boolean
}

const BOUND_SELECTOR = '.dswba-unified-settings, .dsm-workbuddy-pool, .dswba-hover-bound'
const CARD_WIDTH = 250

export function HoverCard({ title, body, align, className, clickToggle, children }: HoverCardProps): ReactElement {
  const [open, setOpen] = useState(false)
  const [shiftX, setShiftX] = useState(0)
  const [flipDown, setFlipDown] = useState(false)
  const wrapRef = useRef<HTMLSpanElement>(null)
  const tipRef = useRef<HTMLSpanElement>(null)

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

  useLayoutEffect(() => {
    if (!open || align !== undefined) {
      setShiftX(current => current === 0 ? current : 0)
      setFlipDown(current => current === false ? current : false)
      return
    }
    const wrap = wrapRef.current
    const tip = tipRef.current
    if (!wrap || !tip) return
    const wrapRect = wrap.getBoundingClientRect()
    const tipRect = tip.getBoundingClientRect()
    // Zero-sized rects (detached node or jsdom without mocked geometry) mean
    // there is nothing to clamp against; keep the default centering above.
    if (tipRect.width === 0) return
    const bounds = (wrap.closest(BOUND_SELECTOR) as HTMLElement | null)?.getBoundingClientRect()
    if (!bounds || bounds.width === 0 || bounds.width < tipRect.width + 8) return
    const centeredLeft = wrapRect.left + wrapRect.width / 2 - tipRect.width / 2
    const clampedLeft = Math.min(Math.max(centeredLeft, bounds.left + 4), bounds.right - 4 - tipRect.width)
    const nextShift = clampedLeft - centeredLeft
    setShiftX(current => Math.abs(current - nextShift) > 0.5 ? nextShift : current)
    // Flip below when a card ABOVE the trigger would cross the panel's top
    // edge; flip back above when BELOW would cross the bottom edge.
    const fitsAbove = wrapRect.top - tipRect.height - 8 >= bounds.top + 4
    const fitsBelow = wrapRect.bottom + tipRect.height + 8 <= bounds.bottom - 4
    // Prefer below whenever the card would cross the panel's top edge and it
    // fits there; otherwise keep it above (or below if above is impossible).
    const nextFlip = !fitsAbove && fitsBelow
    setFlipDown(current => current === nextFlip ? current : nextFlip)
  }, [open, align])

  if (children === undefined) return h('span', null)
  const left = align === 'end' ? '100%' : '50%'
  const transform = align === 'start' ? 'none'
    : align === 'end' ? 'translateX(-100%)'
    : `translateX(calc(-50% + ${shiftX}px))`
  const positionStyle: CSSProperties = flipDown
    ? { top: 'calc(100% + 8px)', bottom: 'auto' }
    : { bottom: 'calc(100% + 8px)', top: 'auto' }
  return h(
    'span',
    {
      ref: wrapRef,
      className: `dswba-hover-card-wrap${flipDown ? ' dswba-hover-card-below' : ''}${className === undefined ? '' : ` ${className}`}`,
      onMouseEnter: () => setOpen(true),
      onMouseLeave: () => setOpen(false),
      onFocus: () => setOpen(true),
      onBlur: () => setOpen(false),
      onClick: clickToggle
        ? (event: { stopPropagation: () => void }) => { event.stopPropagation(); setOpen(current => !current) }
        : undefined,
    },
    children,
    open
      ? h(
          'span',
          {
            ref: tipRef,
            className: 'dswba-hover-card',
            role: 'tooltip',
            style: Object.assign({
              position: 'absolute',
              left,
              transform,
              width: CARD_WIDTH,
              maxWidth: 'calc(100vw - 40px)',
              zIndex: 30,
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
            }, positionStyle),
          },
          h('span', { style: { fontSize: 12.5, fontWeight: 650, color: C.brand } }, title),
          h('span', { style: { fontSize: 12, color: C.sub } }, body),
        )
      : null,
  )
}

/**
 * ⓘ 感叹号点击弹窗：和标题 hover 弹出框共用同一套玻璃卡片样式。
 * 点击按钮展开/收起，点外部关闭；键盘 Escape 关闭。
 * 用于承载从区块正文移出的长描述，保持常规界面紧凑、不空也不挤。
 */
export function InfoButton({ title, body, label }: { title: string, body: string, label?: string }): ReactElement {
  const [open, setOpen] = useState(false)
  const [shiftX, setShiftX] = useState(0)
  const wrapRef = useRef<HTMLSpanElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const cardRef = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    if (!open) { setShiftX(0); return }
    const wrap = wrapRef.current
    const card = cardRef.current
    if (!wrap || !card) return
    const wrapRect = wrap.getBoundingClientRect()
    const cardRect = card.getBoundingClientRect()
    if (cardRect.width === 0) return
    const bounds = (wrap.closest(BOUND_SELECTOR) as HTMLElement | null)?.getBoundingClientRect()
    if (!bounds || bounds.width === 0 || bounds.width < cardRect.width + 8) return
    const desiredLeft = wrapRect.left
    const clampedLeft = Math.min(Math.max(desiredLeft, bounds.left + 4), bounds.right - 4 - cardRect.width)
    setShiftX(clampedLeft - desiredLeft)
  }, [open])
  useEffect(() => {
    if (!open) return
    const onDocPointer = (event: Event): void => {
      const target = event.target as Node | null
      if (target !== null && !wrapRef.current?.contains(target)) setOpen(false)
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
      ? h(
          'span',
          {
            ref: cardRef,
            className: 'dswba-hover-card dswba-info-card',
            role: 'dialog',
            style: {
              position: 'absolute', top: 'calc(100% + 8px)', left: 0,
              transform: `translateX(${shiftX}px)`,
              width: CARD_WIDTH, maxWidth: 'calc(100vw - 40px)', zIndex: 31,
              display: 'flex', flexDirection: 'column', gap: 4,
              padding: '10px 12px', border: `1px solid ${C.border}`, borderRadius: 12,
              background: C.cardStrong, boxShadow: '0 8px 24px rgba(0,0,0,.35)',
              textAlign: 'left', whiteSpace: 'normal', fontWeight: 400, lineHeight: 1.5,
            },
          },
          h('span', { style: { fontSize: 12.5, fontWeight: 650, color: C.brand } }, title),
          h('span', { style: { fontSize: 12, color: C.sub } }, body),
        )
      : null,
  )
}
