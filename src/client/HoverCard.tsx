/**
 * A hover/focus explanation card for action buttons.
 *
 * Native `title` waits ~1s and cannot be styled, so the six top action buttons
 * and the transfer buttons use this immediate floating card instead. The card
 * has `pointer-events: none` so moving the pointer onto it never steals the
 * hover from the button, and it disappears as soon as the pointer leaves or
 * focus moves away.
 *
 * @module dsh-workbuddy-account/client/HoverCard
 */

import { createElement as h, useState } from 'react'
import type { ReactElement } from 'react'
import { C } from './GlobalCheckinPanel.tsx'

export interface HoverCardProps {
  /** Short heading, e.g. the button's action name. */
  title: string
  /** One or two lines explaining scope, credits and side effects. */
  body: string
  /** The button (or other trigger) wrapped by this hover card. */
  children?: ReactElement
}

export function HoverCard({ title, body, children }: HoverCardProps): ReactElement {
  if (children === undefined) return h('span', null)
  const [open, setOpen] = useState(false)
  return h(
    'span',
    {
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
            className: 'dswba-hover-card',
            role: 'tooltip',
            style: {
              position: 'absolute',
              bottom: 'calc(100% + 8px)',
              left: '50%',
              transform: 'translateX(-50%)',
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
