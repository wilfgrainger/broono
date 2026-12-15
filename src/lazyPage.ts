import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

type PageModule<P> = { default: ComponentType<P> }

export type LazyPage<P> = LazyExoticComponent<ComponentType<P>> & {
  /** Starts downloading the page's code; safe to call any number of times. */
  preload: () => Promise<PageModule<P>>
}

/**
 * A page whose code is split into its own file and fetched on first use (or
 * earlier, through `preload`). Once the code is in memory the page renders
 * without suspending, so a tab change inside a view transition never captures
 * the loading placeholder.
 */
export function lazyPage<P extends object>(load: () => Promise<PageModule<P>>): LazyPage<P> {
  let loaded: PageModule<P> | undefined
  let pending: Promise<PageModule<P>> | undefined

  const preload = () => {
    pending ??= load().then(
      (module) => (loaded = module),
      (error: unknown) => {
        // Let a later attempt (back online) try again.
        pending = undefined
        throw error
      },
    )
    return pending
  }

  // React.lazy resolves synchronously when the thenable it is given calls back
  // at once, which is what this does for code that has already arrived.
  const Page = lazy(() =>
    loaded ? ({ then: (resolve: (module: PageModule<P>) => void) => resolve(loaded!) } as unknown as Promise<PageModule<P>>) : preload(),
  )
  return Object.assign(Page, { preload })
}

/** Runs `task` once the browser is idle after the first screen has painted. */
export function whenIdle(task: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(task, { timeout: 2000 })
    return () => window.cancelIdleCallback(id)
  }
  const id = window.setTimeout(task, 200)
  return () => window.clearTimeout(id)
}
