// Calendar dates are stored as plain `YYYY-MM-DD` strings in the user's own
// time zone. `Date#toISOString()` reports the UTC date, which is the previous
// or next day for part of every day outside UTC, so it is never used here.

export function toLocalISODate(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Parses a stored `YYYY-MM-DD` string as local midnight. */
export function parseLocalISODate(isoDate: string): Date {
  const [year, month, day] = isoDate.split('-').map(Number)
  const date = new Date(2000, (month || 1) - 1, day || 1)
  // `new Date(y, ...)` maps years 0-99 to 1900-1999; setFullYear does not.
  date.setFullYear(year)
  return date
}

/** True for a real calendar date written as `YYYY-MM-DD` (rejects 2026-02-31, 2026-13-01). */
export function isValidISODate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(2000, month - 1, day))
  date.setUTCFullYear(year)
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

export function formatShortDate(isoDate: string): string {
  const date = parseLocalISODate(isoDate)
  // Entries from another year would otherwise be ambiguous.
  const sameYear = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString(undefined, sameYear
    ? { month: 'short', day: 'numeric' }
    : { month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatDayOfMonth(isoDate: string): string {
  return `${parseLocalISODate(isoDate).getDate()}`
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). DST-safe. */
export function daysBetween(to: string, from: string): number {
  const [ty, tm, td] = to.split('-').map(Number)
  const [fy, fm, fd] = from.split('-').map(Number)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000)
}

/** Adds whole calendar days to a `YYYY-MM-DD` date. */
export function addDays(isoDate: string, days: number): string {
  const date = parseLocalISODate(isoDate)
  return toLocalISODate(new Date(date.getFullYear(), date.getMonth(), date.getDate() + days))
}

/** e.g. "Wed 19 Nov" in the user's locale. */
export function formatWeekdayDate(isoDate: string): string {
  return parseLocalISODate(isoDate).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}
