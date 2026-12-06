import { useEffect, useRef, useState, type FormEvent } from 'react';
import { apiErrorMessage } from '../api/http';
import type { ContractTemplateType } from '../api/contractTemplatesApi';
import {
    creditContractsApi, 
    type ContractDocument, 
    type ContractIssue, 
    type ContractPreparation, 
    type IssueContracts,
} from '../api/creditContractsApi';
import { formatCreditDueDate } from '../utils/creditDates';
import { uppercaseText } from '../utils/uppercase';
import AmountInput from './AmountInput';

const inputClass = 'mt-1 block w-full min-w-0 rounded-lg border border-slate-300 px-2 py-2 text-sm';
const buttonClass = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-50';
const maxPdfBytes = 10 * 1024 * 1024;
const labels: Record<ContractTemplateType, string> = {
    DEBT_RECOGNITION: 'Reconocimiento de deuda',
    VEHICLE_USE_ASSIGNMENT: 'Cesión en uso de vehículo',
};
const money = (amount: number, currency: string) =>
    new Intl.NumberFormat('es-PE', { currency, style: 'currency' }).format(amount);

/**
 * Prepara los PDF de la solicitud y conserva las copias firmadas de la revisión elegida.
 * @author DarwinG
 */
export default function CreditContractsPanel({ code, canWrite }: { code: string; canWrite: boolean }) {
    const [state, setState] = useState<ContractPreparation | null>(null);
    const [selectedCode, setSelectedCode] = useState<string | null>(null);
    const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);
    const [requestVersion, setRequestVersion] = useState(0);
    const [loadError, setLoadError] = useState('');
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState<{ url: string; name: string; title: string } | null>(null);
    const operation = useRef<AbortController | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        creditContractsApi.get(code, controller.signal).then(result => {
            if (!controller.signal.aborted)
                setState(result);
        }).catch((reason: unknown) => {
            if (!controller.signal.aborted)
                setLoadError(apiErrorMessage(reason));
        });
        return () => controller.abort();
    }, [code, requestVersion]);

    useEffect(() => () => operation.current?.abort(), []);
    useEffect(() => {
        if (preview)
            return () => URL.revokeObjectURL(preview.url);
    }, [preview]);

    function refresh() {
        setState(null);
        setLoadError('');
        setNotice(null);
        setRequestVersion(value => value + 1);
    }

    async function run(action: (signal: AbortSignal) => Promise<void>) {
        if (operation.current) return;
        const controller = new AbortController();
        operation.current = controller;
        setNotice(null);
        setBusy(true);
        try {
            await action(controller.signal);
        } catch (reason) {
            if (!controller.signal.aborted)
                setNotice({
                    message: apiErrorMessage(reason),
                    error: true
                });
        } finally {
            operation.current = null;
            if (!controller.signal.aborted)
                setBusy(false);
        }
    }

    function issue(request: IssueContracts) {
        void run(async signal => {
            const result = await creditContractsApi.issue(code, request, signal);
            if (signal.aborted) return;
            setState(current => current && { ...current, issues: [result, ...current.issues] });
            setSelectedCode(result.code);
            setPreview(null);
            setNotice({ message: 'Revisión ' + result.revision + ' generada.', error: false });
        });
    }

    function archive(issueCode: string, type: ContractTemplateType, signedOn: string, file: File) {
        void run(async signal => {
            const result = await creditContractsApi.archive(code, issueCode, type, signedOn, file, signal);
            if (signal.aborted) return;
            setState(current => current && {
                ...current,
                issues: current.issues.map(item => item.code === result.code ? result : item),
            });
            setNotice({ message: 'Copia firmada archivada. ' + labels[type], error: false });
        });
    }

    function getPdf(issue: ContractIssue, type: ContractTemplateType, signed: boolean) {
        void run(async signal => {
            const pdf = await creditContractsApi.pdf(code, issue.code, type, signed, signal);
            if (signal.aborted) return;
            if (pdf.type !== 'application/pdf') {
                setNotice({ message: 'El servidor no devolvió un PDF.', error: true });
                return;
            }
            const url = URL.createObjectURL(pdf);
            const name = type.toLowerCase() + '-v' + issue.revision + (signed ? '-firmado.pdf' : '.pdf');
            if (signed) {
                const link = document.createElement('a');
                link.href = url;
                link.download = name;
                link.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            } else {
                setPreview({ url, name, title: labels[type] + ' · Revisión ' + issue.revision });
            }
        });
    }

    const latest = state?.issues[0];
    const selected = state?.issues.find(issue => issue.code === selectedCode) ?? latest;

    return (
        <section className="space-y-4 rounded-lg border border-slate-200 p-4" aria-labelledby="application-contracts">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="application-contracts" className="font-semibold">Contratos de la solicitud</h3>
                {(state || loadError) && <button type="button" className={buttonClass} disabled={busy} onClick={refresh}>
                    Recargar contratos
                </button>}
            </div>
            {loadError && <p role="alert" className="text-sm text-rose-700">{loadError}</p>}
            {!state && !loadError && <p role="status" className="text-sm">Consultando contratos…</p>}
            {notice && <p role={notice.error ? 'alert' : 'status'}
                className={'text-sm ' + (notice.error ? 'text-rose-700' : 'text-emerald-800')}>{notice.message}</p>}
            {busy && <p role="status" className="text-sm">Procesando documento…</p>}
            {state && <>
                <dl className="grid gap-3 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2">
                    <div><dt className="text-slate-600">Cliente</dt><dd>{state.customerName} · {state.documentNumber}</dd></div>
                    <div><dt className="text-slate-600">Vehículo</dt><dd>{state.vehicle}</dd></div>
                    <div><dt className="text-slate-600">Precio e inicial pactada</dt>
                        <dd>{money(state.salePrice, state.currency)} · {money(state.downPayment, state.currency)}</dd></div>
                    <div><dt className="text-slate-600">Financiamiento</dt>
                        <dd>{money(state.financedAmount, state.currency)} · {state.installmentCount} cuotas · {state.monthlyRate} % mensual</dd></div>
                </dl>
                {canWrite && state.blockers.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-amber-900">
                    {state.blockers.map(blocker => <li key={blocker}>{blocker}</li>)}
                </ul>}
                {canWrite && state.blockers.length === 0 && <IssueForm key={latest?.code ?? 'first'} state={state}
                    latest={latest} busy={busy} onIssue={issue} />}
                {state.issues.length === 0 && <p className="text-sm text-slate-600">Esta solicitud aún no tiene contratos emitidos.</p>}
                {selected && <>
                    <label className="block text-sm">Revisión del expediente
                        <select className={inputClass} value={selected.code} disabled={busy}
                            onChange={event => { setSelectedCode(event.target.value); setPreview(null); }}>
                            {state.issues.map(item => <option key={item.code} value={item.code}>
                                Revisión {item.revision}{item.code === latest?.code ? ' (vigente)' : ''}
                            </option>)}
                        </select>
                    </label>
                    <p className="break-all text-sm text-slate-600">Referencia impresa {selected.code}</p>
                    <ul className="space-y-3" aria-label="Documentos de la revisión">
                        {selected.documents.map(item => <li key={item.type} className="rounded-lg border border-slate-200 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h4 className="text-sm font-semibold">{labels[item.type]}</h4>
                                    <p className="text-sm text-slate-600">Plantilla v{item.templateVersion} · {item.pages} páginas</p>
                                </div>
                                <button type="button" className={buttonClass} disabled={busy}
                                    aria-label={'Ver PDF de ' + labels[item.type]} onClick={() => getPdf(selected, item.type, false)}>
                                    Ver PDF emitido
                                </button>
                            </div>
                            {item.signedOn ? <div className="mt-2 flex flex-wrap items-center gap-2">
                                <span className="text-sm text-emerald-800">Firmado el {formatCreditDueDate(item.signedOn)}</span>
                                <button type="button" className={buttonClass} disabled={busy}
                                    aria-label={'Descargar firmado de ' + labels[item.type]}
                                    onClick={() => getPdf(selected, item.type, true)}>Descargar firmado</button>
                            </div> : canWrite && selected.code === latest?.code &&
                            <ArchiveForm key={selected.code + item.type} issue={selected} item={item} busy={busy} onArchive={archive} />}
                        </li>)}
                    </ul>
                    <p className="text-sm text-slate-600">El acta de entrega se completa cuando se entrega la unidad.</p>
                    <Schedule issue={selected} currency={state.currency} />
                </>}
            </>}
            {preview && <section className="space-y-2 rounded-lg border border-slate-200 p-3" aria-label="Vista previa de contrato">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold">{preview.title}</h4>
                    <div className="flex flex-wrap gap-2">
                        <a className={buttonClass} href={preview.url} download={preview.name}>Descargar PDF</a>
                        <button type="button" className={buttonClass} onClick={() => setPreview(null)}>Cerrar PDF</button>
                    </div>
                </div>
                <iframe className="h-[28rem] w-full rounded border border-slate-200" src={preview.url} title={preview.title} />
            </section>}
        </section>
    );
}

function IssueForm({ state, latest, busy, onIssue }: {
    state: ContractPreparation; latest?: ContractIssue; busy: boolean; onIssue: (request: IssueContracts) => void;
}) {
    const [debtDate, setDebtDate] = useState(latest?.debtDate ?? '');
    const [assignmentDate, setAssignmentDate] = useState(latest?.assignmentDate ?? '');
    const [firstDueDate, setFirstDueDate] = useState(latest?.firstDueDate ?? '');
    const [fields, setFields] = useState(() => Object.fromEntries(state.inputs.map(input => {
        const value = latest?.fields[input.key] ?? input.value;
        return [input.key, input.format === 'text' ? uppercaseText(value) : value];
    })));
    const missing = state.inputs.filter(input => input.required && !fields[input.key].trim());

    function changeField(key: string, value: string) {
        setFields(values => ({ ...values, [key]: value }));
    }

    function changeUppercaseField(key: string, input: HTMLInputElement) {
        const original = input.value;
        const normalized = uppercaseText(original);
        const start = input.selectionStart;
        const end = input.selectionEnd;
        changeField(key, normalized);
        if (normalized === original || start === null || end === null) return;
        requestAnimationFrame(() => {
            if (document.activeElement === input && input.value === normalized) {
                input.setSelectionRange(uppercaseText(original.slice(0, start)).length,
                    uppercaseText(original.slice(0, end)).length);
            }
        });
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy || missing.length || !debtDate || !assignmentDate || !firstDueDate) return;
        onIssue({ debtDate, assignmentDate, firstDueDate, fields, expectedIssueCode: latest?.code ?? null });
    }

    return (
        <details open={!latest}>
            <summary className="cursor-pointer text-sm font-medium text-slate-700">
                {latest ? 'Preparar una revisión nueva' : 'Completar datos del contrato'}
            </summary>
            <form onSubmit={submit} className="mt-3 space-y-3">
                <fieldset disabled={busy} className="min-w-0 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-3">
                        <label className="min-w-0 text-sm">Fecha prevista de firma de deuda
                            <input type="date" required value={debtDate} className={inputClass} onChange={event => {
                                setDebtDate(event.target.value);
                                if (!assignmentDate) setAssignmentDate(event.target.value);
                            }} />
                        </label>
                        <label className="min-w-0 text-sm">Fecha prevista de firma de cesión
                            <input type="date" required value={assignmentDate} min={debtDate || undefined}
                                className={inputClass} onChange={event => setAssignmentDate(event.target.value)} />
                        </label>
                        <label className="min-w-0 text-sm">Primer vencimiento del Anexo A
                            <input type="date" required value={firstDueDate} className={inputClass}
                                onChange={event => setFirstDueDate(event.target.value)} />
                        </label>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                        {state.inputs.map(input => <label key={input.key} className="min-w-0 text-sm">
                            {input.label}{input.required && !fields[input.key].trim() && <span className="ml-1 text-amber-800">(pendiente)</span>}
                            {input.key === 'VALOR_ADQUISICION' ? <span className="mt-1 block">
                                <AmountInput id="contract-acquisition-value" required={input.required} min={0.01}
                                    value={fields[input.key]} onValueChange={value => changeField(input.key, value)} />
                            </span> : <input type={input.format === 'email' ? 'email' : input.format === 'money' ? 'number' : 'text'}
                                min={input.format === 'money' ? 0 : undefined} step={input.format === 'money' ? '0.01' : undefined}
                                maxLength={300} required={input.required} value={fields[input.key]} className={inputClass}
                                autoCapitalize={input.format === 'text' ? 'characters' : 'none'}
                                onCompositionEnd={input.format === 'text'
                                    ? event => changeUppercaseField(input.key, event.currentTarget) : undefined}
                                onChange={event => {
                                    if (input.format === 'text' && !(event.nativeEvent as InputEvent).isComposing) {
                                        changeUppercaseField(input.key, event.currentTarget);
                                    } else {
                                        changeField(input.key, event.currentTarget.value);
                                    }
                                }} />}
                        </label>)}
                    </div>
                </fieldset>
                {missing.length > 0 && <p className="text-sm text-amber-800">Campos requeridos pendientes · {missing.length}</p>}
                <button type="submit" className="rounded-lg bg-emerald-700 px-3 py-2 text-sm text-white disabled:opacity-50"
                    disabled={busy || missing.length > 0 || !debtDate || !assignmentDate || !firstDueDate}>
                    {latest ? 'Generar nueva revisión' : 'Generar los dos contratos'}
                </button>
            </form>
        </details>
    );
}

function ArchiveForm({ issue, item, busy, onArchive }: {
    issue: ContractIssue;
    item: ContractDocument;
    busy: boolean;
    onArchive: (issue: string, type: ContractTemplateType, signedOn: string, file: File) => void;
}) {
    const date = item.type === 'DEBT_RECOGNITION' ? issue.debtDate : issue.assignmentDate;
    const [error, setError] = useState('');

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        const form = new FormData(event.currentTarget);
        const file = form.get('file');
        const signedOn = String(form.get('signedOn') ?? '');
        if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.pdf') || file.size === 0 || file.size > maxPdfBytes) {
            setError('Selecciona un PDF firmado de hasta 10 MiB.');
            return;
        }
        if (signedOn !== date || form.get('confirmed') !== 'on') {
            setError('Confirma el documento y la fecha de firma impresa en esta revisión.');
            return;
        }
        setError('');
        onArchive(issue.code, item.type, signedOn, file);
    }

    return <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium">Adjuntar firmado · {labels[item.type]}</summary>
        <form onSubmit={submit} className="mt-2 space-y-2">
            <fieldset disabled={busy} className="min-w-0 space-y-2">
                <label className="block">Fecha efectiva de firma
                    <input type="date" name="signedOn" required defaultValue={date} className={inputClass} />
                </label>
                <label className="block">PDF firmado
                    <input type="file" name="file" accept=".pdf" required className={inputClass} />
                </label>
                <label className="flex items-start gap-2">
                    <input type="checkbox" name="confirmed" required className="mt-1" />
                    <span>Verifiqué la referencia, la fecha, las firmas y las páginas que corresponden a esta revisión.</span>
                </label>
            </fieldset>
            {error && <p role="alert" className="text-rose-700">{error}</p>}
            <button type="submit" disabled={busy} className={buttonClass}>Archivar copia firmada</button>
        </form>
    </details>;
}

function Schedule({ issue, currency }: { issue: ContractIssue; currency: string }) {
    return (
        <details>
            <summary className="cursor-pointer text-sm font-semibold">Cronograma emitido en el Anexo A</summary>
            <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[490px] text-right text-sm">
                    <thead className="bg-slate-50">
                        <tr>
                            <th className="p-2">Cuota</th>
                            <th className="p-2">Vencimiento</th>
                            <th className="p-2">Importe</th>
                            <th className="p-2">Capital</th>
                            <th className="p-2">Saldo insoluto</th>
                        </tr>
                    </thead>
                    <tbody>{issue.schedule.map(row => <tr key={row.number} className="border-t">
                        <td className="p-2">{row.number}</td>
                        <td className="p-2">{formatCreditDueDate(row.dueDate)}</td>
                        <td className="p-2">{money(row.amount, currency)}</td>
                        <td className="p-2">{money(row.principal, currency)}</td>
                        <td className="p-2">{money(row.outstandingPrincipal, currency)}</td>
                    </tr>)}</tbody>
                </table>
            </div>
        </details>
    );
}
