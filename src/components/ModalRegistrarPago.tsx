import { isAxiosError } from 'axios';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { collectionsApi } from '../api/collectionsApi';
import type { CollectionItem, PaymentMethod, PaymentReceipt, PaymentRequest } from '../api/collectionsApi';
import { apiErrorMessage } from '../api/http';
import { amountValidation, normalizeAmountEntry } from '../utils/amounts';
import { formatCollectionAmount } from '../utils/collectionsFormat';

interface Props {
    item: CollectionItem;
    pending?: PaymentRequest;
    onUnconfirmed: (request: PaymentRequest | undefined) => void;
    onClose: () => void;
    onSaved: (receipt: PaymentReceipt) => void;
}

const fieldClass = 'mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 outline-emerald-600';

/** Confirma el importe en la moneda de la cuota con una clave estable de reintento.
 * @author DarwinG
 */
export default function ModalRegistrarPago({ item, pending, onUnconfirmed, onClose, onSaved }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const inFlight = useRef(false);
    const requestId = useRef(pending?.requestId);
    const [method, setMethod] = useState<PaymentMethod>(pending?.method ?? (item.currency === 'PEN' ? 'CASH' : 'TRANSFER'));
    const requiresReference = method !== 'CASH';
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => element?.close();
    }, []);

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (inFlight.current) return;
        let request = pending;
        if (!request) {
            const form = new FormData(event.currentTarget);
            const amount = normalizeAmountEntry(String(form.get('amount') ?? ''));
            const invalid = amountValidation(amount, 0.01, item.balance);
            const reference = String(form.get('reference') ?? '').trim();
            if (!amount || invalid || (requiresReference && !reference)) {
                setError(invalid || 'Completa el importe y el número de operación cuando corresponda.');
                return;
            }
            requestId.current ??= crypto.randomUUID();
            request = {
                requestId: requestId.current,
                amount,
                method,
                ...(requiresReference ? { reference } : {}),
            };
        }
        inFlight.current = true;
        setSaving(true);
        setError('');
        try {
            const receipt = await collectionsApi.register(item, request);
            onUnconfirmed(undefined);
            onSaved(receipt);
        } catch (failure) {
            const status = isAxiosError(failure) ? failure.response?.status : undefined;
            if (status === undefined || status >= 500 || status === 408) {
                onUnconfirmed(request);
            } else if (pending && (status === 400 || status === 404 || status === 409)) {
                onUnconfirmed(undefined);
            }
            setError(apiErrorMessage(failure));
        } finally {
            inFlight.current = false;
            setSaving(false);
        }
    }

    return (
        <dialog ref={dialog} aria-labelledby="payment-title"
            onCancel={event => { event.preventDefault(); if (!inFlight.current) onClose(); }}
            className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-900/40">
            <form onSubmit={submit}>
                <div className="space-y-4 p-6">
                    <div>
                        <h2 id="payment-title" className="text-lg font-bold text-slate-800">Registrar pago</h2>
                        <p className="text-sm text-slate-600">{item.customerName} · {item.creditNumber} · Cuota {item.installmentNumber}</p>
                    </div>
                    <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                        Saldo contractual <strong>{formatCollectionAmount(item.balance, item.currency)}</strong>
                    </p>
                    <fieldset disabled={saving || !!pending} className="space-y-4">
                        <label className="block text-sm font-medium text-slate-700">
                            Importe ({item.currency})
                            <input name="amount" inputMode="decimal" placeholder="0.00" required maxLength={16}
                                defaultValue={pending?.amount ?? item.balance.toFixed(2)} className={fieldClass} />
                        </label>
                        <label className="block text-sm font-medium text-slate-700">
                            Medio de pago
                            <select name="method" value={method}
                                onChange={event => setMethod(event.target.value as PaymentMethod)} className={fieldClass}>
                                {item.currency === 'PEN' && <option value="CASH">Efectivo</option>}
                                <option value="TRANSFER">Transferencia bancaria</option>
                                {item.currency === 'PEN' && <option value="YAPE">Yape</option>}
                            </select>
                        </label>
                        {requiresReference && (
                            <label className="block text-sm font-medium text-slate-700">
                                Número de operación
                                <input name="reference" required maxLength={100}
                                    defaultValue={pending?.reference} className={fieldClass} />
                            </label>
                        )}
                    </fieldset>
                    {method === 'CASH' && <p className="text-sm text-slate-600">El efectivo ingresa a la caja abierta de tu sucursal.</p>}
                    {pending && <p className="text-sm text-amber-800">El pago está pendiente de confirmación. Reintenta con los mismos datos.</p>}
                    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
                </div>
                <div className="flex justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
                    <button type="button" onClick={onClose} disabled={saving}
                        className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-white disabled:opacity-50">
                        {pending ? 'Cerrar' : 'Cancelar'}
                    </button>
                    <button type="submit" disabled={saving}
                        className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
                        {saving ? 'Guardando…' : pending ? 'Reintentar pago' : 'Confirmar pago'}
                    </button>
                </div>
            </form>
        </dialog>
    );
}
