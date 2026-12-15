import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, daysBetween } from './date.ts'
import { getDoseStatus } from './medication.ts'
import { formatDose, parseDose } from './medications.ts'
import { currentLevel, estimateLevels, steadyStatePeak } from './pharmacokinetics.ts'
import { bmi, percentChange, suggestNextSite, symptomCounts, weeklyRate } from './stats.ts'

test('calendar day arithmetic is DST-safe', () => {
  // Spans the UK and EU clock changes.
  assert.equal(daysBetween('2026-03-30', '2026-03-28'), 2)
  assert.equal(daysBetween('2026-10-26', '2026-10-24'), 2)
  assert.equal(addDays('2026-03-28', 2), '2026-03-30')
  assert.equal(addDays('2026-12-30', 3), '2027-01-02')
})

test('dose status is due today until logged, then a week away', () => {
  // 2026-11-18 is a Wednesday (3).
  assert.deepEqual(getDoseStatus(3, '2026-11-11', '2026-11-18'), { nextDate: '2026-11-18', daysUntil: 0, takenToday: false })
  assert.deepEqual(getDoseStatus(3, '2026-11-18', '2026-11-18'), { nextDate: '2026-11-25', daysUntil: 7, takenToday: true })
  assert.equal(getDoseStatus(5, undefined, '2026-11-18').daysUntil, 2)
})

test('doses parse from old free text and format consistently', () => {
  assert.equal(parseDose('5mg'), 5)
  assert.equal(parseDose('2,5 mg'), 2.5)
  assert.equal(parseDose(''), 0)
  assert.equal(parseDose(500), 0)
  assert.equal(formatDose(7.5), '7.5 mg')
  assert.equal(formatDose(0.25), '0.25 mg')
  assert.equal(formatDose(0), '')
})

test('weekly dosing accumulates toward the steady-state peak', () => {
  const today = '2026-11-18'
  const weekly = Array.from({ length: 12 }, (_, week) => ({ date: addDays(today, -7 * (11 - week)), doseMg: 5 }))
  const after12 = currentLevel(weekly, 'tirzepatide', addDays(today, 1))!
  const afterOne = currentLevel(weekly.slice(-1), 'tirzepatide', addDays(today, 1))!
  assert.ok(afterOne < after12, 'one dose gives a lower level than twelve')
  assert.ok(after12 > 90 && after12 <= 101, `steady state peaks near 100% (got ${after12})`)
  // Semaglutide's longer half-life accumulates more than tirzepatide's.
  assert.ok(steadyStatePeak('semaglutide', 1) / 1 > steadyStatePeak('tirzepatide', 1) / 1)
})

test('level estimate rises after a dose, peaks, then decays', () => {
  const points = estimateLevels([{ date: '2026-11-18', doseMg: 2.5 }], 'tirzepatide', { today: '2026-11-18', fromDay: -1, toDay: 14, stepDays: 1 })
  const levels = points.map((point) => point.level)
  assert.equal(levels[0], 0)
  const peakIndex = levels.indexOf(Math.max(...levels))
  assert.ok(peakIndex >= 1 && peakIndex <= 3, `peaks within a few days (index ${peakIndex})`)
  assert.ok(levels.at(-1)! < levels[peakIndex] / 3, 'mostly gone two weeks later')
  assert.deepEqual(estimateLevels([], 'semaglutide', { today: '2026-11-18', fromDay: 0, toDay: 1 }), [])
})

test('site rotation suggests never-used sites, then the least recent', () => {
  assert.deepEqual(suggestNextSite([]), { site: 'Left Stomach', lastUsed: null })
  assert.equal(suggestNextSite([{ date: '2026-11-01', site: 'Left Stomach' }]).site, 'Right Stomach')
  const allUsed = ['Left Stomach', 'Right Stomach', 'Left Thigh', 'Right Thigh', 'Left Arm', 'Right Arm']
    .map((site, index) => ({ site, date: addDays('2026-10-01', index * 7) }))
  allUsed[3].date = '2026-09-01'
  assert.deepEqual(suggestNextSite(allUsed), { site: 'Right Thigh', lastUsed: '2026-09-01' })
})

test('progress statistics', () => {
  assert.equal(percentChange(100, 90), 10)
  assert.equal(percentChange(100, 103), -3)
  assert.equal(percentChange(0, 90), 0)
  assert.equal(weeklyRate([{ date: '2026-11-01', weight: 100 }]), null)
  assert.equal(weeklyRate([{ date: '2026-10-04', weight: 100 }, { date: '2026-11-01', weight: 96 }]), -1)
  assert.equal(bmi(80, 180), 24.7)
  assert.equal(bmi(80, 0), null)
  assert.deepEqual(symptomCounts([{ symptoms: ['Nausea'] }, { symptoms: ['Nausea', 'Fatigue'] }, { symptoms: ['None'] }]), [
    { symptom: 'Nausea', count: 2 }, { symptom: 'Fatigue', count: 1 },
  ])
})

test('calendar reminder repeats weekly on the injection day at a floating local time', async () => {
  const { buildWeeklyReminderIcs } = await import('./calendar.ts')
  const ics = buildWeeklyReminderIcs({ dayOfWeek: 3, time: '08:30', title: 'Mounjaro, 7.5 mg', description: 'Log it; then rotate site.', today: '2026-11-16', uid: 'test@broono.app' })
  assert.match(ics, /DTSTART:20261118T083000\r\n/)
  assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=WE\r\n/)
  assert.match(ics, /SUMMARY:Mounjaro\\, 7\.5 mg\r\n/)
  assert.match(ics, /DESCRIPTION:Log it\\; then rotate site\.\r\n/)
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'))
})

test('CSV cells are quoted and formula-like text is neutralised', async () => {
  const { csvCell, toCsv } = await import('./csv.ts')
  assert.equal(csvCell('plain'), 'plain')
  assert.equal(csvCell('a, b'), '"a, b"')
  assert.equal(csvCell('say "hi"'), '"say ""hi"""')
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`)
  assert.equal(csvCell(-2.5), '-2.5')
  assert.equal(toCsv(['a', 'b'], [[1, 'x']]), 'a,b\r\n1,x\r\n')
})

test('device reminder schedule uses the plugin weekday numbering', async () => {
  const { reminderSchedule } = await import('./deviceReminder.ts')
  assert.deepEqual(reminderSchedule({ dayOfWeek: 0, time: '08:30' }), { on: { weekday: 1, hour: 8, minute: 30 }, allowWhileIdle: true })
  assert.deepEqual(reminderSchedule({ dayOfWeek: 6, time: '21:05' }).on, { weekday: 7, hour: 21, minute: 5 })
})

test('date validation rejects impossible days and keeps early years', async () => {
  const { isValidISODate, parseLocalISODate } = await import('./date.ts')
  assert.equal(isValidISODate('2024-02-29'), true)
  assert.equal(isValidISODate('2026-02-29'), false)
  assert.equal(isValidISODate('2026-04-31'), false)
  assert.equal(isValidISODate('2026-00-10'), false)
  assert.equal(isValidISODate('2026-1-1'), false)
  assert.equal(isValidISODate(20261118), false)
  assert.equal(parseLocalISODate('0050-06-01').getFullYear(), 50)
})

test('dose status across a week boundary and year end', () => {
  // 2026-12-31 is a Thursday (4); Monday (1) is 4 days later.
  assert.deepEqual(getDoseStatus(1, '2026-12-28', '2026-12-31'), { nextDate: '2027-01-04', daysUntil: 4, takenToday: false })
  // Logged early on another day: still waits for the scheduled day.
  assert.equal(getDoseStatus(4, '2026-12-29', '2026-12-31').daysUntil, 0)
})

test('weekly rate uses the last ~5 weeks and ignores short spans', () => {
  assert.equal(weeklyRate([{ date: '2026-11-01', weight: 100 }, { date: '2026-11-04', weight: 99 }]), null)
  const logs = [{ date: '2026-08-01', weight: 120 }, { date: '2026-10-04', weight: 100 }, { date: '2026-11-01', weight: 96 }]
  assert.equal(weeklyRate(logs), -1)
  assert.equal(weeklyRate([...logs].reverse()), -1)
  assert.equal(percentChange(80.5, 80.5), 0)
  assert.equal(bmi(80, 99), null)
  assert.equal(bmi(0, 180), null)
  assert.equal(bmi(Number.NaN, 180), null)
})

test('level estimate tolerates bad step sizes and future/duplicate doses', () => {
  const doses = [{ date: '2026-11-18', doseMg: 5 }, { date: '2026-11-18', doseMg: 0 }, { date: '2026-11-25', doseMg: 5 }]
  assert.equal(estimateLevels(doses, 'tirzepatide', { today: '2026-11-18', fromDay: 0, toDay: 2, stepDays: 0 }).length, 9)
  assert.equal(estimateLevels(doses, 'tirzepatide', { today: '2026-11-18', fromDay: 0, toDay: 2, stepDays: -1 }).length, 9)
  assert.deepEqual(estimateLevels(doses, 'tirzepatide', { today: '2026-11-18', fromDay: Number.NaN, toDay: 2 }), [])
  assert.equal(currentLevel([{ date: '2026-11-18', doseMg: 0 }], 'tirzepatide', '2026-11-18'), null)
  // Half-life: a week after peak-ish the level falls by roughly the half-life ratio.
  const [d3, d8] = estimateLevels([{ date: '2026-11-18', doseMg: 5 }], 'tirzepatide', { today: '2026-11-18', fromDay: 3, toDay: 8, stepDays: 5 })
  assert.ok(Math.abs(d8.level / d3.level - 0.5) < 0.05, `${d8.level / d3.level}`)
})

test('calendar lines are folded at 75 octets without splitting characters', async () => {
  const { buildWeeklyReminderIcs, foldLine } = await import('./calendar.ts')
  const long = `Remember: ${'é,;\\'.repeat(60)}\nsecond line\r\nthird`
  const ics = buildWeeklyReminderIcs({ dayOfWeek: 0, time: '07:05', title: 'T', description: long, today: '2026-03-28', uid: 'u;1@broono.app' })
  const encoder = new TextEncoder()
  for (const line of ics.split('\r\n')) assert.ok(encoder.encode(line).length <= 75, line)
  assert.ok(!/\n(?<!\r\n)/.test(ics.replace(/\r\n/g, '')), 'only CRLF line breaks')
  const unfolded = ics.replace(/\r\n /g, '')
  assert.match(unfolded, /DESCRIPTION:Remember: .*\\nsecond line\\nthird\r\n/)
  assert.ok(unfolded.includes('UID:u\\;1@broono.app\r\n'))
  // 2026-03-28 is a Saturday; the next Sunday is the 29th (clocks change that night in the UK).
  assert.match(unfolded, /DTSTART:20260329T070500\r\n/)
  assert.match(unfolded, /RRULE:FREQ=WEEKLY;BYDAY=SU\r\n/)
  assert.equal(foldLine('short'), 'short')
  assert.equal(foldLine('a'.repeat(75)), 'a'.repeat(75))
  assert.equal(foldLine('a'.repeat(76)), `${'a'.repeat(75)}\r\n a`)
  // Same-day: the event starts today when today is the injection day.
  assert.match(buildWeeklyReminderIcs({ dayOfWeek: 6, time: 'bogus', title: 't', description: 'd', today: '2026-03-28', uid: 'x' }), /DTSTART:20260328T090000/)
})

test('csv cells neutralise every formula trigger, including after quoting', async () => {
  const { csvCell, toCsv } = await import('./csv.ts')
  for (const lead of ['=', '+', '-', '@', '\t', '\r']) {
    assert.ok(csvCell(`${lead}cmd|' /C calc'!A0`).replace(/^"/, '').startsWith("'"), lead)
  }
  assert.equal(csvCell('-12.5'), '-12.5')
  assert.equal(csvCell('-1+2'), "'-1+2")
  assert.equal(csvCell('note\nline2'), '"note\nline2"')
  assert.equal(csvCell(''), '')
  assert.equal(toCsv(['h'], [['=1+1'], ['ok, "q"']]), "h\r\n'=1+1\r\n\"ok, \"\"q\"\"\"\r\n")
})
