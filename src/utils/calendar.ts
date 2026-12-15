import { addDays, parseLocalISODate, toLocalISODate } from './date.ts'

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
    // Other control characters are not allowed in TEXT values.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
}

const encoder = new TextEncoder()

/** RFC 5545 section 3.1: content lines are folded at 75 octets, never inside a UTF-8 character. */
export function foldLine(line: string): string {
  if (encoder.encode(line).length <= 75) return line
  const parts: string[] = []
  let current = ''
  let bytes = 0
  let limit = 75
  for (const char of line) {
    const size = encoder.encode(char).length
    if (bytes + size > limit) {
      parts.push(current)
      current = ''
      bytes = 0
      limit = 74 // the leading space of a continuation line counts
    }
    current += char
    bytes += size
  }
  parts.push(current)
  return parts.join('\r\n ')
}

function utcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

/**
 * A weekly repeating calendar event, with an alert at the time of the event,
 * that the user's own calendar app reminds them with. Times are "floating"
 * (no time zone), so the reminder stays at the same local time when travelling
 * or when the clocks change.
 */
export function buildWeeklyReminderIcs(options: { dayOfWeek: number; time: string; title: string; description: string; today?: string; uid: string }): string {
  const today = options.today ?? toLocalISODate()
  const dayOfWeek = Number.isInteger(options.dayOfWeek) && options.dayOfWeek >= 0 && options.dayOfWeek <= 6 ? options.dayOfWeek : 1
  const offset = (dayOfWeek - parseLocalISODate(today).getDay() + 7) % 7
  const first = addDays(today, offset).replace(/-/g, '')
  const [hours, minutes] = /^([01]\d|2[0-3]):[0-5]\d$/.test(options.time) ? options.time.split(':') : ['09', '00']

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Broono//Local edition//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${escapeText(options.uid)}`,
    `DTSTAMP:${utcStamp(new Date())}`,
    `DTSTART:${first}T${hours}${minutes}00`,
    'DURATION:PT15M',
    `RRULE:FREQ=WEEKLY;BYDAY=${BYDAY[dayOfWeek]}`,
    `SUMMARY:${escapeText(options.title)}`,
    `DESCRIPTION:${escapeText(options.description)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(options.title)}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(foldLine).join('\r\n')}\r\n`
}
