import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { getCreditBillingPreview, lookupBillingBuyer, saveCreditBillingDraft } from '../api/creditBillingApi';
import type { CreditBillingPreview, SaveCreditBillingDraft } from '../api/creditBillingApi';
import { apiErrorMessage } from '../api/http';
import { useAuthStore } from '../stores/authStore';
import { formatCollectionAmount } from '../utils/collectionsFormat';

type PreviewState = { data: CreditBillingPreview } | { error: string } | null;
type BuyerLookupState =
    | { status: 'loading' }
    | { status: 'success' }
    | { status: 'error'; message: string };

/**
 * Muestra la ultima revision del borrador fiscal y permite guardar los datos revisados.
 * @param props Propiedades del borrador.
 * @param props.creditCode Identificador publico del credito formalizado.
 * @param props.canSave Indica si el usuario puede guardar revisiones del borrador.
 * @author DarwinG
 */
export default function CreditBillingPreviewPanel({ creditCode, canSave }: { creditCode: string; canSave: boolean }) {
    const [result, setResult] = useState<PreviewState>(null);
    const [attempt, setAttempt] = useState(0);
    const [type, setType] = useState<'boleta' | 'factura'>('boleta');
    const [buyerRuc, setBuyerRuc] = useState('');
    const [buyerName, setBuyerName] = useState('');
    const [buyerLookup, setBuyerLookup] = useState<BuyerLookupState | null>(null);
    const buyerRequest = useRef<AbortController | null>(null);
    const saveRequest = useRef<AbortController | null>(null);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<{ message: string; needsReload: boolean } | null>(null);
    const ruc = buyerRuc.trim();
    const rucComplete = /^[0-9]{11}$/.test(ruc);

    useEffect(() => () => {
        buyerRequest.current?.abort();
        saveRequest.current?.abort();
    }, [creditCode]);

    function cancelBuyerLookup() {
        buyerRequest.current?.abort();
        buyerRequest.current = null;
        setBuyerLookup(null);
    }

    function changeBuyerRuc(value: string) {
        if (ruc !== value.trim()) {
            cancelBuyerLookup();
            setBuyerName('');
        }
        setBuyerRuc(value);
    }

    async function consultBuyer() {
        if (!rucComplete || buyerRequest.current || saveRequest.current) return;
        const session = useAuthStore.getState().user;
        const controller = new AbortController();
        buyerRequest.current = controller;
        setBuyerLookup({ status: 'loading' });

        try {
            const buyer = await lookupBillingBuyer(creditCode, ruc, controller.signal);
            if (controller.signal.aborted || useAuthStore.getState().user !== session) return;
            setBuyerName(buyer.legalName);
            setBuyerLookup({ status: 'success' });
        } catch (error) {
            if (controller.signal.aborted || useAuthStore.getState().user !== session) return;
            setBuyerLookup({ status: 'error', message: apiErrorMessage(error) });
        } finally {
            if (buyerRequest.current === controller) buyerRequest.current = null;
        }
    }

    useEffect(() => {
        const controller = new AbortController();
        const session = useAuthStore.getState().user;
        getCreditBillingPreview(creditCode, controller.signal)
            .then(data => {
                if (controller.signal.aborted || useAuthStore.getState().user !== session) return;
                const invoice = data.draft?.type === 'FACTURA' ? data.draft : null;
                setType(invoice ? 'factura' : 'boleta');
                setBuyerRuc(invoice?.buyerDocumentNumber ?? '');
                setBuyerName(invoice?.buyerName ?? '');
                setResult({ data });
            })
            .catch((error: unknown) => {
                if (!controller.signal.aborted)
                    setResult({ error: apiErrorMessage(error) });
            });
        return () => controller.abort();
    }, [creditCode, attempt]);

    function reloadDraft() {
        cancelBuyerLookup();
        setSaveError(null);
        setResult(null);
        setAttempt(value => value + 1);
    }

    if (!result)
        return <p role="status" className="text-sm">Cargando borrador…</p>;
    if ('error' in result)
        return <div className="space-y-2 text-sm">
            <p role="alert" className="text-rose-700">{result.error}</p>
            <button type="button" className="rounded border px-3 py-1" onClick={reloadDraft}>
                Reintentar borrador
            </button>
        </div>;

    const { data } = result;
    const amount = (value: number) => formatCollectionAmount(value, data.currency);
    const draft = data.draft;
    const invoice = type === 'factura';
    const customer = data.buyer;
    const matchesSavedDraft = invoice
        ? draft?.type === 'FACTURA' && draft.buyerDocumentNumber === ruc && draft.buyerName === buyerName.trim()
        : draft?.type === 'BOLETA' && (!customer || (
            draft.buyerDocumentType === customer.documentType && draft.buyerDocumentNumber === customer.documentNumber
            && draft.buyerName === customer.name
        ));
    const completeBuyer = invoice ? rucComplete && !!buyerName.trim() : !!data.buyer;
    const saveEnabled = canSave && !saving && !saveError?.needsReload && !matchesSavedDraft
        && completeBuyer && buyerLookup?.status !== 'loading';

    async function persistDraft() {
        if (!saveEnabled || saveRequest.current) return;

        const expectedVersion = draft?.version ?? null;
        const request: SaveCreditBillingDraft = invoice
            ? { type: 'FACTURA', buyerRuc: ruc, buyerName: buyerName.trim(), expectedVersion }
            : { type: 'BOLETA', expectedVersion };
        const session = useAuthStore.getState().user;
        const controller = new AbortController();
        saveRequest.current = controller;
        setSaving(true);
        setSaveError(null);

        try {
            const saved = await saveCreditBillingDraft(creditCode, request, controller.signal);
            if (controller.signal.aborted || useAuthStore.getState().user !== session) return;
            cancelBuyerLookup();
            setBuyerRuc(saved.type === 'FACTURA' ? saved.buyerDocumentNumber : '');
            setBuyerName(saved.type === 'FACTURA' ? saved.buyerName : '');
            setResult({ data: { ...data, draft: saved } });
        } catch (error) {
            if (controller.signal.aborted || useAuthStore.getState().user !== session) return;
            setSaveError({
                message: apiErrorMessage(error),
                needsReload: axios.isAxiosError(error) && error.response?.status === 409,
            });
        } finally {
            if (saveRequest.current === controller) {
                saveRequest.current = null;
                if (!controller.signal.aborted) setSaving(false);
            }
        }
    }

    return (
        <section aria-label="Borrador de comprobante" className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">Borrador de comprobante</h3>
                <p className="font-medium">{data.settled ? 'Crédito liquidado' : 'Crédito pendiente de liquidación'}</p>
            </div>
            <p>Liquidar el saldo cierra el crédito. La fecha de emisión fiscal depende de la operación y está por confirmar.</p>
            <label className="block font-medium">
                Tipo de comprobante
                <select className="mt-1 block rounded border border-slate-300 bg-white p-2" value={type} disabled={saving}
                    onChange={event => {
                        cancelBuyerLookup();
                        setType(event.target.value === 'factura' ? 'factura' : 'boleta');
                    }}>
                    <option value="boleta">Boleta de venta</option>
                    <option value="factura">Factura</option>
                </select>
            </label>
            <dl className="grid gap-3 sm:grid-cols-2">
                <div>
                    <dt className="font-medium">Empresa configurada</dt>
                    <dd>{data.company.legalName} · RUC {data.company.taxId}</dd>
                    <dd>{data.company.fiscalAddress}</dd>
                    <dd className="text-slate-600">Emisor de esta operación por confirmar.</dd>
                </div>
                <div>
                    <dt className="font-medium">Cliente del crédito</dt>
                    <dd>{data.buyer ? `${data.buyer.name} · ${data.buyer.documentType} ${data.buyer.documentNumber}`
                        : 'Datos del cliente no disponibles.'}</dd>
                </div>
                <div>
                    <dt className="font-medium">Vehículo</dt>
                    <dd>{data.vehicle?.description ?? 'Datos del vehículo no disponibles.'}</dd>
                    {data.vehicle && <dd>Chasis {data.vehicle.chassisNumber}</dd>}
                </div>
                <div>
                    <dt className="font-medium">Condiciones del crédito {data.creditNumber}</dt>
                    <dd>Precio pactado {amount(data.vehiclePrice)}</dd>
                    <dd>Inicial pactada {amount(data.agreedDownPayment)}</dd>
                    <dd>Capital financiado {amount(data.financedAmount)}</dd>
                    <dd>{data.remainingInstallmentBalance === null
                        ? 'Saldo contractual no disponible. Falta completar el cronograma.'
                        : `Saldo contractual de cuotas ${amount(data.remainingInstallmentBalance)}`}</dd>
                </div>
            </dl>
            {!invoice && draft?.type === 'BOLETA' && <p>
                Comprador guardado <strong>{draft.buyerName}</strong> · {draft.buyerDocumentType} {draft.buyerDocumentNumber}
            </p>}
            {invoice && <fieldset disabled={saving}
                className="grid gap-3 rounded border border-slate-200 p-3 sm:grid-cols-2">
                <legend className="px-1 font-medium">Datos fiscales del comprador</legend>
                <div className="flex flex-wrap items-end gap-2">
                    <label className="min-w-32 flex-1">
                        RUC del comprador
                        <input className="mt-1 block w-full rounded border border-slate-300 bg-white p-2"
                            value={buyerRuc} inputMode="numeric" maxLength={11}
                            onChange={event => changeBuyerRuc(event.target.value)} />
                    </label>
                    <button type="button" disabled={!rucComplete || buyerLookup?.status === 'loading'}
                        className="rounded border border-slate-300 bg-white px-3 py-2 disabled:opacity-50"
                        onClick={() => void consultBuyer()}>
                        {buyerLookup?.status === 'loading' ? 'Consultando RUC…' : 'Consultar RUC'}
                    </button>
                </div>
                <label>
                    Razón social del comprador
                    <input className="mt-1 block w-full rounded border border-slate-300 bg-white p-2"
                        value={buyerName} maxLength={180} onChange={event => {
                            cancelBuyerLookup();
                            setBuyerName(event.target.value);
                        }} />
                </label>
                {buyerLookup?.status === 'error' &&
                    <p role="alert" className="text-rose-700 sm:col-span-2">{buyerLookup.message}</p>}
                {buyerLookup?.status === 'success' &&
                    <p role="status" className="text-emerald-800 sm:col-span-2">
                        Razón social encontrada. Revisa los datos del comprador.
                    </p>}
                {!completeBuyer && <p className="text-slate-700 sm:col-span-2">
                    Para preparar la factura, ingresa el RUC de 11 dígitos y la razón social.
                </p>}
            </fieldset>}
            <p className="text-slate-600">Los importes son contractuales. El concepto y los totales fiscales están por validar.</p>
            {saveError && <p role="alert" className="text-rose-700">{saveError.message}</p>}
            {matchesSavedDraft && <p role="status" className="font-medium text-emerald-800">Borrador guardado</p>}
            {canSave && draft && !matchesSavedDraft && <p role="status">Cambios sin guardar</p>}
            {canSave && <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!saveEnabled} onClick={() => void persistDraft()}
                    className="rounded bg-emerald-700 px-3 py-2 font-medium text-white disabled:opacity-50">
                    {saving ? 'Guardando borrador…' : 'Guardar borrador'}
                </button>
                {saveError?.needsReload && <button type="button" onClick={reloadDraft}
                    className="rounded border border-slate-300 px-3 py-2">
                    Cargar versión guardada
                </button>}
            </div>}
        </section>
    );
}
