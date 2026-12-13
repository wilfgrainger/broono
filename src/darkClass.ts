/**
 * Mirrors the effective theme as class="dark" on <html>. Broono's own CSS follows
 * <meta name="color-scheme"> (see utils/theme.ts); the Liquid Glass components read
 * Tailwind's `dark:` variant and the `dark` class, and the glass engine repaints when
 * that class changes, so a pinned or system theme switch reaches the glass too.
 */
export function mirrorDarkClass() {
  const system = window.matchMedia('(prefers-color-scheme: dark)')
  const apply = () => {
    const pinned = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content
    const dark = pinned === 'dark' || (pinned !== 'light' && system.matches)
    document.documentElement.classList.toggle('dark', dark)
  }
  apply()
  system.addEventListener('change', apply)
  window.addEventListener('broono:color-scheme', apply)
}
