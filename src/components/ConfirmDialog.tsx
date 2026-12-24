import { useImperativeHandle, useRef, type Ref } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import HoldToConfirmButton from './HoldToConfirmButton'

export interface ConfirmDialogHandle {
    /** `trigger` is the control that asked: the dialog grows from it and shrinks back to it. */
    open: (trigger?: Element | null) => void
}

interface ConfirmDialogProps {
    ref: Ref<ConfirmDialogHandle>
    title: string
    description: string
    confirmLabel: string
    cancelLabel?: string
    onConfirm: () => void
    /** When set, the confirm button must be held, and this is the visible instruction. */
    holdToConfirm?: string
}

/**
 * Native modal confirmation for destructive actions. The browser supplies the
 * focus trap, Esc / back-gesture dismissal and focus return; focus starts on
 * the safe action, and only an explicit press of the confirm button confirms.
 */
export default function ConfirmDialog({ ref, title, description, confirmLabel, cancelLabel = 'Cancel', onConfirm, holdToConfirm }: ConfirmDialogProps) {
    const dialogRef = useRef<HTMLDialogElement>(null)

    useImperativeHandle(ref, () => ({
        open: (trigger) => {
            const dialog = dialogRef.current
            if (!dialog) return
            dialog.showModal()
            // A modal dialog is centred in the viewport; measure its layout size,
            // which the opening scale does not change.
            const from = trigger?.getBoundingClientRect()
            dialog.style.transformOrigin = from
                ? `${from.left + from.width / 2 - (window.innerWidth - dialog.offsetWidth) / 2}px ${from.top + from.height / 2 - (window.innerHeight - dialog.offsetHeight) / 2}px`
                : ''
        },
    }), [])

    const handleClose = () => {
        const dialog = dialogRef.current
        if (!dialog) return

        // Esc and the back gesture close without a value, and browsers differ on
        // whether they clear the previous one, so reset it every time.
        const confirmed = dialog.returnValue === 'confirm'
        dialog.returnValue = ''
        if (confirmed) onConfirm()
    }

    return (
        <dialog ref={dialogRef} className="confirm-dialog" aria-label={title} onClose={handleClose}>
            <h2>{title}</h2>
            <p>{description}</p>
            <form method="dialog">
                <button value="cancel" autoFocus>{cancelLabel}</button>
                {holdToConfirm ? (
                    <HoldToConfirmButton label={confirmLabel} hint={holdToConfirm} onConfirm={() => dialogRef.current?.close('confirm')} />
                ) : (
                    <GlassButton type="submit" value="confirm" size="lg" material="tinted" className="bg-[#be123c] text-white">
                        {confirmLabel}
                    </GlassButton>
                )}
            </form>
        </dialog>
    )
}
