import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { GlassLayer } from '@/components/liquid-glass/glass-layer'

/** How long the button must be held; motion.css fills it over the same time. */
const HOLD_MS = 1200
/** A click this soon after a release belongs to that press, not to assistive technology. */
const CLICK_AFTER_RELEASE_MS = 500

/**
 * Screen readers on some platforms send made-up pointer events before their click.
 * Those are not someone holding the button (same test as React Aria's).
 */
const isVirtualPointer = (event: PointerEvent) =>
  (!/android/i.test(navigator.userAgent) && event.width === 0 && event.height === 0) ||
  (event.width === 1 && event.height === 1 && event.pressure === 0 && event.detail === 0 && event.pointerType === 'mouse')

const isHoldKey = (key: string) => key === ' ' || key === 'Enter'

interface HoldToConfirmButtonProps {
  label: string
  /** Visible instruction, for example "Hold to erase". */
  hint: string
  onConfirm: () => void
}

/**
 * A confirm button that must be held, with pointer or Space/Enter, while it fills.
 * A click with no press behind it (switch control, screen reader activation)
 * confirms at once, so nobody is locked out.
 */
export default function HoldToConfirmButton({ label, hint, onConfirm }: HoldToConfirmButtonProps) {
  const hintId = useId()
  const [holding, setHolding] = useState(false)
  const [note, setNote] = useState('')
  const hintRef = useRef<HTMLParagraphElement>(null)
  const timer = useRef(0)
  const pressing = useRef(false)
  const releasedAt = useRef(-Infinity)

  const stop = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = 0
    setHolding(false)
  }, [])

  const start = () => {
    pressing.current = true
    if (timer.current) return
    setNote('')
    setHolding(true)
    timer.current = window.setTimeout(() => {
      timer.current = 0
      onConfirm()
    }, HOLD_MS)
  }

  const release = () => {
    if (!pressing.current) return
    pressing.current = false
    releasedAt.current = performance.now()
    if (!timer.current) return
    stop()
    setNote(`Released too soon. ${hint}: keep it pressed until the button fills.`)
  }

  // Esc and the other buttons close the dialog mid-hold: start afresh next time.
  useEffect(() => {
    const dialog = hintRef.current?.closest('dialog')
    const reset = () => {
      stop()
      pressing.current = false
      setNote('')
    }
    dialog?.addEventListener('close', reset)
    return () => {
      dialog?.removeEventListener('close', reset)
      window.clearTimeout(timer.current)
    }
  }, [stop])

  return (
    <>
      {/* GlassButton's classes on the kit's glass layer, not GlassButton itself: a held
          GlassButton swells and lights up, which turns this red pink under the white label.
          `swell={false}` keeps the glass still, and the fill shows the press instead. */}
      <button
        type="button"
        data-glass-host=""
        className="hold-button inline-flex h-12 shrink-0 cursor-pointer select-none items-center justify-center whitespace-nowrap rounded-full px-6 text-[15px] font-semibold bg-[#be123c] text-white outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] focus-visible:ring-offset-2"
        aria-describedby={hintId}
        data-holding={holding ? '' : undefined}
        onPointerDown={(event) => {
          if (event.button === 0 && !isVirtualPointer(event.nativeEvent)) start()
        }}
        onPointerUp={release}
        onPointerLeave={release}
        onPointerCancel={release}
        // A finger stays captured by the button after sliding off it, so check where it is.
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) release()
        }}
        onKeyDown={(event) => {
          if (!isHoldKey(event.key)) return
          event.preventDefault()
          if (!event.repeat) start()
        }}
        onKeyUp={(event) => {
          if (!isHoldKey(event.key)) return
          event.preventDefault()
          release()
        }}
        onBlur={release}
        onContextMenu={(event) => event.preventDefault()}
        onClick={() => {
          if (pressing.current || performance.now() - releasedAt.current < CLICK_AFTER_RELEASE_MS) return
          onConfirm()
        }}
      >
        <GlassLayer material="tinted" swell={false} />
        <span className="hold-fill" aria-hidden="true" />
        {label}
      </button>
      <p ref={hintRef} id={hintId} className="hold-hint">
        {hint}
        <span className="sr-only">: press and hold the button until it fills.</span>
      </p>
      <p role="status" className="sr-only">{note}</p>
    </>
  )
}
