import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check } from 'lucide-react'
import ChoiceGroup from '../components/ChoiceGroup'
import DoseInput from '../components/DoseInput'
import WeightField from '../components/WeightField'
import { INJECTION_SITES, LIMITS, SYMPTOMS, useStore, type InjectionSite, type Symptom, type WeeklyLog } from '../store'
import { confirmWithHaptics } from '../utils/deviceReminder'
import { prefersReducedMotion } from '../utils/motion'
import { hasStorageSaveFailed } from '../utils/storageHealth'
import { formatShortDate, isValidISODate } from '../utils/date'
import { useToday } from '../utils/useToday'
import { getDoseStatus } from '../utils/medication'
import { suggestNextSite } from '../utils/stats'
import { getWeightUnitName, validateWeight } from '../utils/weight'
import { GlassButton } from '@/components/liquid-glass/glass-button'

interface CheckInProps {
    onDone: () => void
    /** When set, the form edits this log instead of adding a new one. */
    editLog?: WeeklyLog
}

type SiteChoice = InjectionSite | 'none'

/** The Save button's acknowledgement; together under 600ms. */
const SAVING_MS = 320
const DONE_MS = 260

export default function CheckIn({ onDone, editLog }: CheckInProps) {
    const liveLogs = useStore((s) => s.logs)
    // Held from the moment of saving, so the form does not change under the animation.
    const [logsAtSave, setLogsAtSave] = useState<WeeklyLog[] | null>(null)
    const logs = logsAtSave ?? liveLogs
    const profile = useStore((s) => s.profile)
    const addLog = useStore((s) => s.addLog)
    const updateLog = useStore((s) => s.updateLog)
    const updateProfile = useStore((s) => s.updateProfile)
    const weightUnit = profile.weightUnit
    const today = useToday()
    // The log being edited does not count towards its own site suggestion.
    const injectionLogs = logs.filter((log) => log.site && log.id !== editLog?.id)
    const suggestion = suggestNextSite(injectionLogs)
    const doseDue = getDoseStatus(profile.injectionDayOfWeek, injectionLogs[0]?.date, today).daysUntil === 0

    const [weight, setWeight] = useState<number | null>(editLog && editLog.weight > 0 ? editLog.weight : null)
    const [date, setDate] = useState(editLog?.date ?? today)
    // On dose day the injection is the likely reason for logging, so start with the suggested site.
    const [site, setSite] = useState<SiteChoice | ''>(editLog ? editLog.site || 'none' : doseDue ? suggestion.site : '')
    const [doseMg, setDoseMg] = useState(editLog?.doseMg || profile.doseMg)
    const [symptoms, setSymptoms] = useState<Symptom[]>(editLog?.symptoms ?? ['None'])
    const [notes, setNotes] = useState(editLog?.notes ?? '')
    const [saved, setSaved] = useState(false)
    const [phase, setPhase] = useState<'saving' | 'done'>()
    // Set as the save happens, so a second submit is refused before React re-renders.
    const submitted = useRef(false)
    const [error, setError] = useState<{ field: 'weight' | 'entry'; message: string } | null>(null)
    const weightInputRef = useRef<HTMLInputElement>(null)
    const savedHeadingRef = useRef<HTMLHeadingElement>(null)
    const injected = site !== '' && site !== 'none'

    useEffect(() => {
        if (!phase || saved) return
        const timer = window.setTimeout(
            () => (phase === 'saving' ? setPhase('done') : setSaved(true)),
            phase === 'saving' ? SAVING_MS : DONE_MS,
        )
        return () => window.clearTimeout(timer)
    }, [phase, saved])

    // Return to the dashboard after the confirmation, unless the user has
    // already navigated elsewhere (the timer is cleared on unmount).
    useEffect(() => {
        if (!saved) return
        // The form, and the focused Save button with it, has just been removed.
        savedHeadingRef.current?.focus()
        const timer = window.setTimeout(onDone, 1600)
        return () => window.clearTimeout(timer)
    }, [saved, onDone])

    // "None" and real side effects are mutually exclusive; several real ones can be chosen.
    const changeSymptoms = (next: Symptom[]) => {
        const addedNone = next.includes('None') && !symptoms.includes('None')
        if (addedNone) return setSymptoms(['None'])
        const real = next.filter((symptom) => symptom !== 'None')
        setSymptoms(real.length > 0 ? real : ['None'])
    }

    const handleSave = (event: React.FormEvent) => {
        event.preventDefault()
        if (submitted.current) return
        const validWeight = weight === null ? null : validateWeight(weight, weightUnit)
        if (weight !== null && validWeight === null) {
            setError({ field: 'weight', message: 'That weight does not look right. Check the number and the unit in Settings.' })
            weightInputRef.current?.focus()
            return
        }
        if (validWeight === null && !injected) {
            setError({ field: 'entry', message: `Add your weight in ${getWeightUnitName(weightUnit).toLowerCase()}, an injection, or both.` })
            weightInputRef.current?.focus()
            return
        }
        // A cleared or future date keeps the log's original date when editing, else falls back to today.
        const logDate = isValidISODate(date) && date <= today ? date : editLog?.date ?? today
        const dose = injected && doseMg > 0 ? doseMg : 0
        const entry = {
            date: logDate,
            displayDate: formatShortDate(logDate),
            weight: validWeight ?? 0,
            site: injected ? site : '' as const,
            doseMg: dose,
            symptoms,
            notes: notes.trim(),
        }
        submitted.current = true
        setLogsAtSave(liveLogs)
        if (editLog) updateLog(editLog.id, entry)
        else addLog(entry)
        void confirmWithHaptics()
        // A new dose on the most recent injection is a dose change (titration).
        const isLatestInjection = !injectionLogs.some((log) => log.date > logDate)
        if (dose > 0 && isLatestInjection && dose !== profile.doseMg) updateProfile({ doseMg: dose })
        // The data is saved; what follows only acknowledges it. A failed save gets
        // no check mark: the app's storage warning is already showing.
        if (prefersReducedMotion() || hasStorageSaveFailed()) setSaved(true)
        else setPhase('saving')
    }

    if (saved) {
        return (
            <div className="page-enter" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '72vh', gap: 20 }}>
                <div
                    className="scale-in"
                    style={{ width: 96, height: 96, background: 'var(--success-soft)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                    <Check size={48} color="var(--teal)" strokeWidth={2.5} aria-hidden="true" />
                </div>
                <h1 ref={savedHeadingRef} tabIndex={-1} role="status" className="page-title">{editLog ? 'Changes Saved' : 'Log Saved'}</h1>
            </div>
        )
    }

    const siteOptions = [
        ...INJECTION_SITES.map((value) => ({ value, label: value, hint: value === suggestion.site ? 'Suggested' : undefined })),
        { value: 'none' as const, label: 'No injection this time' },
    ]

    return (
        <form className="page-enter space-y-6" style={{ paddingTop: 8 }} onSubmit={handleSave} noValidate aria-labelledby="checkin-title">
            <div>
                <h1 id="checkin-title" className="page-title">{editLog ? 'Edit log' : 'Add a log'}</h1>
                <p className="page-subtitle">{editLog ? `Change the entry from ${formatShortDate(editLog.date)}.` : 'Record an injection, a weigh-in, or both.'}</p>
            </div>

            {error?.field === 'entry' ? <p role="alert" className="field-error" style={{ marginTop: 0 }}>{error.message}</p> : null}

            <div className="card">
                <label htmlFor="log-date-input" style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 12 }}>Date</label>
                <input
                    id="log-date-input"
                    name="date"
                    type="date"
                    className="form-input"
                    value={date}
                    max={today}
                    onChange={(e) => setDate(e.target.value)}
                />
            </div>

            <div className="card space-y-5">
                <ChoiceGroup
                    legend="Injection site"
                    description={suggestion.lastUsed
                        ? `Rotate sites: ${suggestion.site} was last used ${formatShortDate(suggestion.lastUsed)}, longer ago than any other.`
                        : `Rotate sites: ${suggestion.site} has not been used yet.`}
                    name="site"
                    options={siteOptions}
                    value={site}
                    onChange={(value) => {
                        setSite(value)
                        if (error?.field === 'entry') setError(null)
                    }}
                />
                {injected ? (
                    <DoseInput
                        id="log-dose-input"
                        label="Dose injected"
                        medication={profile.medicationName}
                        value={doseMg}
                        onChange={setDoseMg}
                    />
                ) : null}
            </div>

            <div className="card" style={{ textAlign: 'center', padding: '28px 20px' }}>
                <WeightField
                    key={weightUnit}
                    label="Weight (optional with an injection)"
                    unit={weightUnit}
                    value={weight}
                    onChange={(next) => {
                        setWeight(next)
                        if (error) setError(null)
                    }}
                    error={error?.field === 'weight' ? error.message : undefined}
                    size="display"
                    inputRef={weightInputRef}
                />
            </div>

            <div className="card">
                <ChoiceGroup<Symptom>
                    multiple
                    legend="Side effects"
                    description="Choose all that apply since your last log."
                    name="symptoms"
                    layout="wrap"
                    options={SYMPTOMS.map((value) => ({ value, label: value === 'None' ? 'None' : value }))}
                    value={symptoms}
                    onChange={changeSymptoms}
                />
            </div>

            <div className="card" style={{ padding: '20px 24px' }}>
                <label htmlFor="notes-input" style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 12 }}>Notes (optional)</label>
                <textarea
                    id="notes-input"
                    name="notes"
                    className="form-input"
                    value={notes}
                    maxLength={LIMITS.notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Appetite, food noise, energy, anything worth remembering"
                    style={{ fontWeight: 500, lineHeight: 1.6 }}
                />
            </div>

            <GlassButton
                type="submit"
                id="save-log-btn"
                size="lg"
                material="tinted"
                className="glass-cta save-button bg-[#4f46e5] text-white"
                data-phase={phase}
                icon={<ArrowRight strokeWidth={2.5} aria-hidden="true" />}
            >
                <span className="save-label">{editLog ? 'Save changes' : 'Save Log'}</span>
                <span className="save-progress" aria-hidden="true">
                    <span className="save-spinner" />
                    <svg className="save-check" viewBox="0 0 24 24">
                        <path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" />
                    </svg>
                </span>
            </GlassButton>
        </form>
    )
}
