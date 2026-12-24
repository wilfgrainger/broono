import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import type { Tab } from '../tabs'
import { prefersReducedMotion } from '../utils/motion'

/**
 * The one highlight of the tab bar. It sits under the buttons and glides to the
 * one marked aria-current; with none marked (Settings) it fades out. Decorative:
 * the buttons carry the state.
 */
export default function NavPill({ active }: { active: Tab }) {
  const ref = useRef<HTMLSpanElement>(null)
  const placed = useRef('')

  const place = useCallback((glide: boolean) => {
    const pill = ref.current
    const target = pill?.parentElement?.querySelector<HTMLElement>('.nav-btn[aria-current="page"]')
    if (!pill) return
    if (!target) {
      pill.removeAttribute('data-visible')
      placed.current = ''
      return
    }
    // Layout offsets ignore transforms, so a pressed or swelling bar cannot skew them.
    const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = target
    const geometry = `${x},${y},${width},${height}`
    // Unchanged geometry must not cut a glide short.
    if (geometry === placed.current) return
    placed.current = geometry

    // Appearing, resizing and rotating jump; only a tab change glides.
    const gliding = glide && pill.hasAttribute('data-visible')
    pill.toggleAttribute('data-instant', !gliding)
    pill.style.width = `${width}px`
    pill.style.height = `${height}px`
    pill.style.transform = `translate(${x}px, ${y}px)`
    if (!gliding) {
      void pill.offsetWidth // apply the position before transitions come back
      pill.removeAttribute('data-instant')
    } else if (!prefersReducedMotion()) {
      // A slight stretch in mid-flight.
      pill.firstElementChild?.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.22, 0.86)', offset: 0.35 }, { transform: 'scale(1)' }],
        { duration: 350, easing: 'ease-out' },
      )
    }
    pill.setAttribute('data-visible', '')
  }, [])

  useLayoutEffect(() => place(true), [active, place])

  // Resizes and rotation move the buttons.
  useEffect(() => {
    const bar = ref.current?.parentElement
    if (!bar) return
    const observer = new ResizeObserver(() => place(false))
    observer.observe(bar)
    for (const button of bar.querySelectorAll('.nav-btn')) observer.observe(button)
    return () => observer.disconnect()
  }, [place])

  return (
    <span ref={ref} className="nav-pill" aria-hidden="true">
      <span className="nav-pill-fill" />
    </span>
  )
}
