import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitizePersistedState, useStore, STORE_VERSION, type PersistedAppState } from './store.ts'
import { formatWeight, weightFromKg } from './utils/weight.ts'

const log = (over: Record<string, unknown> = {}) => ({ id: 'a', date: '2026-11-18', weight: 90, site: 'Left Thigh', doseMg: 5, symptoms: ['Nausea'], notes: 'n', ...over })

test('import rejects non-Broono and non-object input', () => {
  for (const bad of [null, undefined, 5, 'x', [], [log()], {}, { foo: 1 }, { logs: 'nope' }]) {
    assert.equal(sanitizePersistedState(bad, STORE_VERSION), null)
  }
})

test('import drops impossible calendar dates and wrong-typed weights', () => {
  const data = sanitizePersistedState({
    profile: { weightUnit: 'kg', startWeight: true, goalWeight: [80] },
    logs: [
      log({ id: '1', date: '2026-02-31' }),
      log({ id: '2', date: '2026-13-01' }),
      log({ id: '3', weight: true }),
      log({ id: '4', weight: null }),
      log({ id: '5', weight: '' }),
      log({ id: '6', weight: '81.25' }),
      log({ id: '7', weight: 1e9 }),
      log({ id: '8', weight: Infinity }),
      'str', null, 7,
    ],
  }, STORE_VERSION)!
  assert.deepEqual(data.logs.map((entry) => [entry.id, entry.weight]), [['6', 81.3]])
  assert.equal(data.profile.startWeight, 0)
  assert.equal(data.profile.goalWeight, 0)
})

test('import ignores prototype-pollution keys and unknown fields', () => {
  const raw = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"profile":{"__proto__":{"polluted":true},"weightUnit":"kg","extra":1},"logs":[{"__proto__":{"polluted":true},"date":"2026-11-18","weight":80,"symptoms":["__proto__","Nausea","<b>x</b>"]}]}')
  const data = sanitizePersistedState(raw, STORE_VERSION)!
  assert.equal(({} as Record<string, unknown>).polluted, undefined)
  assert.equal(Object.hasOwn(data.profile, 'extra'), false)
  assert.deepEqual(data.logs[0].symptoms, ['Nausea'])
})

test('import clamps out-of-range and wrong-typed profile values', () => {
  const { profile } = sanitizePersistedState({
    profile: { medicationName: 'Evil', injectionDayOfWeek: 99, heightCm: 50, reminderTime: '25:99', proteinGoalG: 'x', waterGoalGlasses: -5, deviceReminder: 'yes', weightUnit: {} },
  }, STORE_VERSION)!
  assert.equal(profile.medicationName, 'Zepbound')
  assert.equal(profile.injectionDayOfWeek, 6)
  assert.equal(profile.heightCm, 0)
  assert.equal(profile.reminderTime, '09:00')
  assert.equal(profile.proteinGoalG, 100)
  assert.equal(profile.waterGoalGlasses, 1)
  assert.equal(profile.deviceReminder, false)
})

test('import makes ids unique and truncates long text', () => {
  const data = sanitizePersistedState({
    logs: [log({ id: 'dup', date: '2026-11-01', notes: 'x'.repeat(10_000) }), log({ id: 'dup', date: '2026-11-02' }), log({ id: '', date: '2026-11-03' })],
    journalEntries: [
      { id: 'j', date: '2026-11-01', text: 'a' }, { id: 'j', date: '2026-11-02', text: 'b' },
      { id: 'k', date: '2026-11-02', text: '   ' }, { id: 'l', date: 'bad', text: 'c' },
    ],
  }, STORE_VERSION)!
  assert.equal(new Set(data.logs.map((entry) => entry.id)).size, 3)
  assert.equal(data.logs.find((entry) => entry.date === '2026-11-01')!.notes.length, 2000)
  assert.equal(new Set(data.journalEntries.map((entry) => entry.id)).size, 2)
  assert.deepEqual(data.logs.map((entry) => entry.date), ['2026-11-03', '2026-11-02', '2026-11-01'])
})

test('pre-v5 backups read lbs as stones; v5+ keep pounds; old text doses migrate', () => {
  const raw = { profile: { weightUnit: 'lbs', dose: '2.5mg' }, logs: [log({ weight: 190 })] }
  assert.equal(sanitizePersistedState(raw, 4)!.profile.weightUnit, 'st')
  assert.equal(sanitizePersistedState(raw, 5)!.profile.weightUnit, 'lbs')
  assert.equal(sanitizePersistedState(raw, 4)!.profile.doseMg, 2.5)
  assert.equal(sanitizePersistedState(raw, 0)!.hasStarted, true)
})

test('sanitising is idempotent', () => {
  const once = sanitizePersistedState({ profile: { weightUnit: 'kg', startWeight: 100 }, logs: [log(), log({ id: 'b', date: '2026-11-10' })], journalEntries: [{ id: 'j', date: '2026-11-01', text: 'hi' }] }, STORE_VERSION)!
  assert.deepEqual(sanitizePersistedState(once, STORE_VERSION), once)
})

test('changing weight unit converts start, goal and every log', () => {
  useStore.getState().resetApp()
  useStore.getState().setWeightUnit('kg')
  useStore.getState().updateProfile({ startWeight: 100, goalWeight: 80 })
  useStore.getState().addLog({ date: '2026-11-18', displayDate: '', weight: 90, site: '', doseMg: 0, symptoms: ['None'], notes: '' })
  useStore.getState().setWeightUnit('lbs')
  const state = useStore.getState()
  assert.equal(state.profile.startWeight, 220.5)
  assert.equal(state.profile.goalWeight, 176.4)
  assert.equal(state.logs[0].weight, 198.4)
  state.setWeightUnit('st') // pounds to pounds: unchanged
  assert.equal(useStore.getState().profile.goalWeight, 176.4)
})

test('daily totals ignore non-finite input and reset on a new day', () => {
  useStore.getState().resetApp()
  useStore.getState().addProtein(30)
  useStore.getState().addProtein(Number.NaN)
  assert.equal(useStore.getState().dailyProtein.grams, 30)
  useStore.getState().addProtein(-1000)
  assert.equal(useStore.getState().dailyProtein.grams, 0)
  useStore.setState({ dailyWater: { date: '2020-01-01', glasses: 5 }, dailyProtein: { date: '2020-01-01', grams: 50 } })
  useStore.getState().resetDailyTotalsIfNewDay()
  assert.equal(useStore.getState().dailyWater.glasses, 0)
  assert.equal(useStore.getState().dailyProtein.grams, 0)
})

// ── Unit switching never drifts (store version 7) ──

const UNITS = ['kg', 'lbs', 'st'] as const
type Unit = typeof UNITS[number]

/** Every weight on screen, as the pages format it. */
const shownWeights = () => {
  const { profile, logs } = useStore.getState()
  return [profile.startWeight, profile.goalWeight, ...logs.map((entry) => entry.weight)]
    .map((value) => formatWeight(value, profile.weightUnit))
}

/** Switches unit 50 times (kg, lbs and st in a shuffled order) and checks each unit always shows what it showed first. */
function assertStableAcrossSwitches() {
  const firstSeen = new Map<Unit, string[]>()
  const start = useStore.getState().profile.weightUnit
  firstSeen.set(start, shownWeights())
  for (let index = 0; index < 50; index += 1) {
    const unit = UNITS[(index * 7 + Math.floor(index / 3)) % 3]
    useStore.getState().setWeightUnit(unit)
    const shown = shownWeights()
    if (!firstSeen.has(unit)) firstSeen.set(unit, shown)
    assert.deepEqual(shown, firstSeen.get(unit), `after switch ${index + 1} to ${unit}`)
  }
  useStore.getState().setWeightUnit(start)
  assert.deepEqual(shownWeights(), firstSeen.get(start))
}

test('switching unit 50 times across kg, lbs and st never changes what was entered', () => {
  for (const entryUnit of UNITS) {
    useStore.getState().resetApp()
    useStore.getState().setWeightUnit(entryUnit)
    const base = entryUnit === 'kg' ? 60 : 130
    useStore.getState().updateProfile({ startWeight: base + 60.1, goalWeight: base + 0.3 })
    // A spread of tenths, including ones whose conversion lands near .x5.
    for (let step = 0; step < 120; step += 1) {
      const weight = Math.round((base + step * 1.3 + (step % 10) / 10) * 10) / 10
      useStore.getState().addLog({ date: `2026-${String(1 + (step % 12)).padStart(2, '0')}-${String(1 + (step % 28)).padStart(2, '0')}`, displayDate: '', weight, site: '', doseMg: 0, symptoms: ['None'], notes: '' })
    }
    const entered = shownWeights()
    assertStableAcrossSwitches()
    assert.deepEqual(shownWeights(), entered)
  }
})

test('the pounds drift case: 195 lbs stays 13 st 13 lbs after kg round trips', () => {
  useStore.getState().resetApp()
  useStore.getState().setWeightUnit('st')
  useStore.getState().addLog({ date: '2026-11-18', displayDate: '', weight: 195, site: '', doseMg: 0, symptoms: ['None'], notes: '' })
  for (let round = 0; round < 10; round += 1) {
    useStore.getState().setWeightUnit('kg')
    assert.equal(useStore.getState().logs[0].weight, 88.5)
    useStore.getState().setWeightUnit('lbs')
    assert.equal(useStore.getState().logs[0].weight, 195)
    useStore.getState().setWeightUnit('st')
    assert.equal(formatWeight(useStore.getState().logs[0].weight, 'st'), '13 st 13 lbs')
  }
})

test('editing a log without changing its weight keeps its kilograms; a new weight replaces them', () => {
  useStore.getState().resetApp()
  useStore.getState().setWeightUnit('lbs')
  const entry = { date: '2026-11-18', displayDate: '', weight: 195, site: '' as const, doseMg: 0, symptoms: ['None' as const], notes: '' }
  useStore.getState().addLog(entry)
  useStore.getState().setWeightUnit('kg')
  const { id, weight } = useStore.getState().logs[0]
  useStore.getState().updateLog(id, { ...entry, weight, notes: 'edited in kg' })
  useStore.getState().setWeightUnit('lbs')
  assert.equal(useStore.getState().logs[0].weight, 195)
  useStore.getState().updateLog(id, { ...entry, weight: 190.2 })
  useStore.getState().setWeightUnit('kg')
  useStore.getState().setWeightUnit('lbs')
  assert.equal(useStore.getState().logs[0].weight, 190.2)
})

test('version 6 storage migrates once: shown weights unchanged, kilograms added, then stable', () => {
  const v6 = {
    hasStarted: true,
    hasCompletedOnboarding: true,
    profile: { medicationName: 'Wegovy', doseMg: 1, injectionDayOfWeek: 4, startWeight: 200.3, goalWeight: 160, heightCm: 175, weightUnit: 'st', proteinGoalG: 90, waterGoalGlasses: 6 },
    logs: [log({ id: 'a', date: '2026-01-05', weight: 195 }), log({ id: 'b', date: '2026-01-12', weight: 193.7 })],
    journalEntries: [],
    dailyWater: { date: '2026-01-05', glasses: 3 },
    dailyProtein: { date: '2026-01-05', grams: 20 },
  }
  const migrate = useStore.persist.getOptions().migrate!
  const migrated = migrate(structuredClone(v6), 6) as PersistedAppState
  assert.equal(STORE_VERSION, 7)
  assert.equal(migrated.profile.startWeight, 200.3)
  assert.equal(migrated.profile.goalWeight, 160)
  assert.deepEqual(migrated.logs.map((entry) => entry.weight), [193.7, 195])
  assert.ok(Math.abs(migrated.profile.startWeightKg - 200.3 / 2.2046226218) < 1e-9)
  assert.ok(migrated.logs.every((entry) => weightFromKg(entry.weightKg, 'st') === entry.weight))
  // Running the sanitiser again (as `merge` does on every load) changes nothing.
  assert.deepEqual(sanitizePersistedState(migrated, STORE_VERSION), migrated)

  useStore.getState().resetApp()
  useStore.getState().importData(migrated)
  assertStableAcrossSwitches()
})

test('old (version 6) backup files still import, and their weights stay put across unit switches', () => {
  const oldBackup = JSON.stringify({
    app: 'broono',
    formatVersion: 6,
    exportedAt: '2026-11-01T10:00:00.000Z',
    profile: { weightUnit: 'lbs', startWeight: 220.1, goalWeight: 180.5 },
    logs: [log({ id: 'x', weight: 205.3 })],
  })
  const parsed = JSON.parse(oldBackup)
  const data = sanitizePersistedState(parsed, parsed.formatVersion)!
  assert.equal(data.profile.startWeight, 220.1)
  assert.equal(data.logs[0].weight, 205.3)
  assert.ok(data.logs[0].weightKg > 0)
  useStore.getState().resetApp()
  useStore.getState().importData(data)
  assertStableAcrossSwitches()
  assert.equal(useStore.getState().logs[0].weight, 205.3)
})

test('a new backup round-trips exactly, unrounded kilograms included', () => {
  useStore.getState().resetApp()
  useStore.getState().setWeightUnit('st')
  useStore.getState().updateProfile({ startWeight: 210.4, goalWeight: 168 })
  useStore.getState().addLog({ date: '2026-11-18', displayDate: 'Nov 18', weight: 195, site: 'Left Thigh', doseMg: 5, symptoms: ['Nausea'], notes: 'n' })
  useStore.getState().setWeightUnit('kg')
  const { profile, logs, journalEntries, dailyWater, dailyProtein } = useStore.getState()
  const exported = JSON.stringify({ app: 'broono', formatVersion: STORE_VERSION, profile, logs, journalEntries, dailyWater, dailyProtein })
  const parsed = JSON.parse(exported)
  const restored = sanitizePersistedState(parsed, parsed.formatVersion)!
  assert.deepEqual({ ...restored, hasStarted: undefined, hasCompletedOnboarding: undefined }, { hasStarted: undefined, hasCompletedOnboarding: undefined, profile, logs, journalEntries, dailyWater, dailyProtein })

  useStore.getState().resetApp()
  useStore.getState().importData(restored)
  useStore.getState().setWeightUnit('st')
  assert.equal(useStore.getState().logs[0].weight, 195)
  assert.equal(useStore.getState().profile.startWeight, 210.4)
})

test('a hand-edited backup whose weight no longer matches its kilograms trusts the weight', () => {
  const data = sanitizePersistedState({ profile: { weightUnit: 'kg' }, logs: [log({ weight: 80, weightKg: 95 })] }, STORE_VERSION)!
  assert.equal(data.logs[0].weight, 80)
  assert.equal(data.logs[0].weightKg, 80)
})
