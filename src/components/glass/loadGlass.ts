// The Liquid Glass kit (its WebGL engine, DOM snapshotter and UI SDK button) is
// the largest part of the app's code, and nothing on the first screen needs it
// to be readable or usable: each glass component shows the kit's own CSS look
// until its first glass frame. So the kit is fetched after first paint.

export type GlassKit = typeof import('./kit')

let kit: GlassKit | undefined
let pending: Promise<GlassKit> | undefined

/** The kit if it has already arrived. */
export function glassKit(): GlassKit | undefined {
  return kit
}

/** Fetches the kit once. A failed fetch (offline) can be tried again later. */
export function loadGlass(): Promise<GlassKit> {
  pending ??= import('./kit').then(
    (module) => (kit = module),
    (error: unknown) => {
      pending = undefined
      throw error
    },
  )
  return pending
}
