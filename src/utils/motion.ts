/** Whether the person asked for less motion: script-driven animation is then skipped. */
export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
