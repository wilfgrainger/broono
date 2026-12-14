import { useEffect, useState, type ButtonHTMLAttributes, type CSSProperties, type HTMLAttributes } from 'react'
import type { GlassButtonProps, GlassButtonSize } from '@/components/liquid-glass/glass-button'
import type { GlassCardProps } from '@/components/liquid-glass/glass-card'
import type { GlassMaterial } from '@/components/liquid-glass/glass-layer'
import { glassKit, loadGlass, type GlassKit } from './loadGlass'

// Glass components for the first screen (landing page, app shell, Home). Until
// the kit arrives they render the same element, classes and content as the
// kit's components do before their first glass frame (the kit's CSS fallback),
// so nothing moves when the glass takes over. The class strings below mirror
// glass-button.tsx and glass-card.tsx; keep them in step if the kit is updated.

function omit<T extends object>(props: T, keys: readonly string[]): Record<string, unknown> {
  const copy = { ...props } as Record<string, unknown>
  for (const key of keys) delete copy[key]
  return copy
}

function useGlassKit(): GlassKit | undefined {
  const [kit, setKit] = useState(glassKit)
  useEffect(() => {
    if (kit) return
    let mounted = true
    loadGlass().then(
      (loaded) => {
        if (mounted) setKit(loaded)
      },
      () => {
        // Offline before the kit arrived: the CSS look stays, which is also the
        // kit's own permanent look on devices without WebGL2.
      },
    )
    return () => {
      mounted = false
    }
  }, [kit])
  return kit
}

const BUTTON_SIZES: Record<GlassButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-4 text-[13px] [&_svg]:size-3.5',
  md: 'h-10 gap-2 px-5 text-sm [&_svg]:size-4',
  lg: 'h-12 gap-2 px-6 text-[15px] [&_svg]:size-[18px]',
  xl: 'h-16 gap-2.5 px-8 text-lg [&_svg]:size-5',
}

const BUTTON_FALLBACK: Record<GlassMaterial, string> = {
  clear:
    'border border-black/10 bg-white/60 text-neutral-900 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-white/10 dark:text-white data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900',
  tinted: '',
}

type DeferredGlassButtonProps = Omit<GlassButtonProps, 'asChild'>

export function GlassButton(props: DeferredGlassButtonProps) {
  const kit = useGlassKit()
  if (kit) return <kit.GlassButton {...props} />

  const {
    children,
    material = 'clear',
    size = 'md',
    icon,
    iconPosition = 'end',
    className = '',
    type = 'button',
    onClick,
    ...others
  } = props
  // Glass-only and UI SDK-only options have no meaning on the plain button.
  const rest = omit(others, ['tint', 'pull', 'tempo', 'pendingAnnouncement', 'focusableWhenDisabled', 'debug'])
  const corners = /(^|\s)!?rounded-/.test(className) ? '' : 'rounded-full'
  const classes = `inline-flex shrink-0 cursor-pointer items-center justify-center ${corners} font-semibold whitespace-nowrap select-none outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:opacity-40 [&_svg]:shrink-0 ${BUTTON_SIZES[size]} ${BUTTON_FALLBACK[material]}`
  return (
    <button
      data-glass-host=""
      type={type}
      className={`${classes} ${className}`}
      onClick={onClick as ButtonHTMLAttributes<HTMLButtonElement>['onClick']}
      {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}
    >
      {icon && iconPosition === 'start' ? icon : null}
      {children}
      {icon && iconPosition === 'end' ? icon : null}
    </button>
  )
}

const CARD_FALLBACK: Record<GlassMaterial, string> = {
  clear:
    'border border-transparent bg-white/(--glass-card-tint) text-neutral-900 backdrop-blur-(--glass-card-blur) backdrop-saturate-150 dark:border-white/45 dark:bg-[#282828]/(--glass-card-tint-dark) dark:text-white data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900',
  tinted: '',
}
const CARD_SHADOW = '0 16.5px 36px rgba(0, 0, 0, 0.08), 0 26.4px 55.9px rgba(0, 0, 0, 0.08)'

export function GlassCard(props: GlassCardProps) {
  const kit = useGlassKit()
  if (kit) return <kit.GlassCard {...props} />

  const { children, material = 'clear', tint, blur = 3, className = '', style, ...others } = props
  const rest = omit(others, ['live', 'optics'])
  const corners = /(^|\s)!?rounded-/.test(className) ? '' : 'rounded-[28px]'
  const look = {
    '--glass-card-tint': `${Math.min(1, Math.max(0, tint ?? 0.85)) * 100}%`,
    '--glass-card-tint-dark': `${Math.min(1, Math.max(0, tint ?? 0.62)) * 100}%`,
    '--glass-card-blur': `${Math.max(0, blur)}px`,
  } as CSSProperties
  return (
    <div data-glass-host="" className={`${corners} ${CARD_FALLBACK[material]} ${className}`} style={{ ...look, ...style }} {...(rest as HTMLAttributes<HTMLDivElement>)}>
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit]" style={{ zIndex: -2, boxShadow: CARD_SHADOW }} />
      {children}
    </div>
  )
}
