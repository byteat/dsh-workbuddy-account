/**
 * A hover/focus explanation card for action buttons.
 *
 * Native `title` waits ~1s and cannot be styled, so the six top action buttons
 * and the transfer buttons use this immediate floating card instead. The card
 * has `pointer-events: none` so moving the pointer onto it never steals the
 * hover from the button, and it disappears as soon as the pointer leaves or
 * focus moves away.
 *
 * The card is 250px wide while the buttons in a responsive grid can be as
 * narrow as 156px. Centering it on the trigger therefore pushes the leftmost
 * and rightmost cards outside the panel; on open, measure the panel bounds and
 * shift the card back inside without changing which button owns it.
 *
 * @module dsh-workbuddy-account/client/HoverCard
 */

import { createElement as h, useLayoutEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { C } from './GlobalCheckinPanel.tsx'

export interface HoverCardProps {
  /** Short heading, e.g. the button's action name. */
  title: string
  /** One or two lines explaining scope, credits and side effects. */
  body: string
  /** The button (or other trigger) wrapped by this hover card. */
  children?: ReactElement
  /** Optional explicit horizontal alignment; by default the card clamps itself inside its panel. */
  align?: 'start' | 'center' | 'end'
}

export function HoverCard({ title, body, align, children }: HoverCardProps): ReactElement {
  const [open, setOpen] = useState(false)
  const [shiftX, setShiftX] = useState(0)
  const wrapRef = useRef<HTMLSpanElement>(null)
  const tipRef = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    if (!open || align !== undefined) {
      setShiftX(current => current === 0 ? current : 0)
      return
    }
    const wrap = wrapRef.current
    const tip = tipRef.current
    if (!wrap || !tip) return
    const wrapRect = wrap.getBoundingClientRect()
    const tipRect = tip.getBoundingClientRect()
    // Zero-sized rects (e.g. detached node or jsdom without mocked geometry)
    // mean there is nothing to clamp against; keep the default centering.
    if (tipRect.width === 0) return
    const panel = wrap.closest('.dswba-unified-settings, .dsm-workbuddy-pool, .dswba-hover-bound') as HTMLElement | null
    const bounds = panel?.getBoundingClientRect()
    if (!bounds || bounds.width === 0 || bounds.width < tipRect.width + 8) return
    const centeredLeft = wrapRect.left + wrapRect.width / 2 - tipRect.width / 2
    const clampedLeft = Math.min(Math.max(centeredLeft, bounds.left + 4), bounds.right - 4 - tipRect.width)
    const next = clampedLeft - centeredLeft
    setShiftX(current => Math.abs(current - next) > 0.5 ? next : current)
  }, [open, align])

  if (children === undefined) return h('span', null)
  const left = align === 'end' ? '100%' : '50%'
  const transform = align === 'start' ? 'none'
    : align === 'end' ? 'translateX(-100%)'
    : `translateX(calc(-50% + ${shiftX}px))`
  return h(
    'span',
    {
      ref: wrapRef,
      className: 'dswba-hover-card-wrap',
      onMouseEnter: () => setOpen(true),
      onMouseLeave: () => setOpen(false),
      onFocus: () => setOpen(true),
      onBlur: () => setOpen(false),
    },
    children,
    open
      ? h(
          'span',
          {
            ref: tipRef,
            className: 'dswba-hover-card',
            role: 'tooltip',
            style: {
              position: 'absolute',
              bottom: 'calc(100% + 8px)',
              left,
              transform,
              width: 250,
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
            },
          },
          h('span', { style: { fontSize: 12.5, fontWeight: 650, color: C.brand } }, title),
          h('span', { style: { fontSize: 12, color: C.sub } }, body),
        )
      : null,
  )
}
