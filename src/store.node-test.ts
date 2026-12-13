import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sanitizePersistedState, useStore, STORE_VERSION } from './store.ts'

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
  useStore.setState({ profile: { ...useStore.getState().profile, weightUnit: 'kg', startWeight: 100, goalWeight: 80 } })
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
