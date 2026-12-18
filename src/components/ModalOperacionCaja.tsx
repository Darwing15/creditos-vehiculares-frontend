import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { cashApi } from '../api/cashApi';
import type { CashMovementKind, CashSession } from '../api/cashApi';
import { apiErrorMessage } from '../api/http';
import { amountValidation } from '../utils/amounts';
import { formatCashAmount } from '../utils/cashFormat';
import { uppercaseUncontrolled } from '../utils/uppercase';
import AmountInput from './AmountInput';

export type CashOperation =
    | { kind: 'open' }
    | { kind: 'close' | CashMovementKind; session: CashSession };

const titles = {
    open: 'Abrir caja',
    close: 'Arqueo y cierre',
    INCOME: 'Registrar ingreso',
    EXPENSE: 'Registrar egreso',
};
const actions = {
    open: 'Confirmar apertura',
    close: 'Confirmar cierre',
    INCOME: 'Confirmar ingreso',
    EXPENSE: 'Confirmar egreso',
};

interface Props {
    operation: CashOperation;
    onDismiss: () => void;
    onSaved: () => void;
}

export default function ModalOperacionCaja({ operation, onDismiss, onSaved }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const requestId = useRef<string | undefined>(undefined);
    const submitting = useRef(false);
    const [amount, setAmount] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const { kind } = operation;
    const isMovement = kind === 'INCOME' || kind === 'EXPENSE';
    const minimumAmount = isMovement ? 0.01 : 0;
    const amountLabel = { open: 'Monto de apertura', close: 'Efectivo contado', INCOME: 'Monto', EXPENSE: 'Monto' }[kind];

    useEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => element?.close();
    }, []);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (submitting.current) return;
        const data = new FormData(event.currentTarget);
        const amountError = amountValidation(amount, minimumAmount);
        if (!amount || amountError) {
            setError(amountError || 'Ingresa el monto de la operación.');
            return;
        }
        const description = String(data.get('description') ?? '').trim();
        if (isMovement && !description) {
            setError('Ingresa el concepto del movimiento.');
            return;
        }
        submitting.current = true;
        setSaving(true);
        setError('');
        try {
            requestId.current ??= crypto.randomUUID();
            const request = { requestId: requestId.current, amount };
            if (operation.kind === 'open') {
                await cashApi.open(request);
            } else if (operation.kind === 'close') {
                await cashApi.close(operation.session.id, { ...request, movementCount: operation.session.movementCount });
            } else {
                await cashApi.record(operation.session.id, { ...request, kind: operation.kind, description });
            }
            onSaved();
        } catch (failure) {
            setError(apiErrorMessage(failure));
        } finally {
            submitting.current = false;
            setSaving(false);
        }
    }

    return (
        <dialog
            ref={dialog}
            aria-labelledby="cash-operation-title"
            onCancel={(event) => {
                event.preventDefault();
                if (!saving) onDismiss();
            }}
            className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-900/40"
        >
            <form onSubmit={submit}>
                <div className="space-y-4 p-6">
                    <h2 id="cash-operation-title" className="text-lg font-bold text-slate-800">{titles[kind]}</h2>
                    {operation.kind === 'close' && (
                        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                            Efectivo esperado <strong>{formatCashAmount(operation.session.expectedAmount)}</strong>
                        </p>
                    )}
                    <label className="block text-sm font-medium text-slate-700">
                        {amountLabel} (S/)
                        <AmountInput
                            id="cash-operation-amount"
                            value={amount}
                            onValueChange={setAmount}
                            min={minimumAmount}
                            placeholder="0.00"
                            required
                            disabled={saving}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-lg outline-emerald-600"
                        />
                    </label>
                    {isMovement && (
                        <label className="block text-sm font-medium text-slate-700">
                            Concepto del movimiento
                            <textarea
                                name="description"
                                rows={3}
                                maxLength={200}
                                required
                                disabled={saving}
                                autoCapitalize="characters"
                                onInput={uppercaseUncontrolled}
                                onCompositionEnd={uppercaseUncontrolled}
                                className="mt-1 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 outline-emerald-600"
                            />
                        </label>
                    )}
                    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
                </div>
                <div className="flex justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
                    <button type="button" onClick={onDismiss} disabled={saving}
                        className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-white disabled:opacity-50">
                        Cancelar
                    </button>
                    <button type="submit" disabled={saving}
                        className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
                        {saving ? 'Guardando…' : actions[kind]}
                    </button>
                </div>
            </form>
        </dialog>
    );
}
