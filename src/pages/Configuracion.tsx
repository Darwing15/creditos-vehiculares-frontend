import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building, FileText, Key, Percent, Save } from 'lucide-react';
import { apiErrorMessage } from '../api/http';
import { creditLimitsQueryKey, settingsApi, type CompanySettings, type CreditPolicy, type Integrations } from '../api/settingsApi';
import type { AuthUser } from '../api/securityApi';
import ContractTemplatesPanel from '../components/ContractTemplatesPanel';
import { useAuthStore } from '../stores/authStore';
import { uppercaseUncontrolled } from '../utils/uppercase';

const sections = [
    { id: 'empresa', label: 'Datos de la Empresa', icon: Building },
    { id: 'creditos', label: 'Políticas de Crédito', icon: Percent },
    { id: 'contratos', label: 'Plantillas de contrato', icon: FileText },
    { id: 'integraciones', label: 'APIs e Integraciones', icon: Key },
] as const;
type Section = typeof sections[number]['id'];

const field = 'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900';
const label = 'block text-sm font-medium text-slate-700';
const rate = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = new Intl.NumberFormat('es-PE');

/**
 * Consulta los ajustes vigentes y permite editarlos con el permiso de escritura.
 * @author DarwinG
 */
export default function Configuracion() {
    const session = useAuthStore(state => state.user);
    return session ? <SettingsPanel key={`${session.id}:${session.branchId}`} session={session} /> : null;
}

function SettingsPanel({ session }: { session: AuthUser }) {
    const queryClient = useQueryClient();
    const canWrite = session.permissions.includes('settings:write');
    const [section, setSection] = useState<Section>('empresa');
    const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
    const [saving, setSaving] = useState(false);
    const writing = useRef(false);
    const settingsKey = ['settings', 'configuration', session.id, session.branchId] as const;
    const { data, error: failure, isPending, isFetching, refetch } = useQuery({
        queryKey: settingsKey,
        queryFn: async ({ signal }) => {
            const [company, policy, integrations] = await Promise.all([
                settingsApi.company(signal),
                settingsApi.policy(signal),
                settingsApi.integrations(signal),
            ]);
            return { company, policy, integrations };
        },
        staleTime: 0,
        networkMode: 'always',
        retry: false,
        refetchOnWindowFocus: false,
    });
    const loading = isPending || isFetching;
    const loaded = !loading && !failure ? data : undefined;
    const loadError = !loading && failure ? apiErrorMessage(failure) : '';

    function reload() {
        setNotice(null);
        void refetch();
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!canWrite || writing.current || !loaded || section === 'integraciones' || section === 'contratos'
            || useAuthStore.getState().user !== session) return;
        const fields = new FormData(event.currentTarget);
        writing.current = true;
        setSaving(true);
        setNotice(null);
        try {
            let updated: typeof loaded;
            if (section === 'empresa') {
                const company = await settingsApi.updateCompany({
                    version: loaded.company.version,
                    legalName: String(fields.get('legalName') ?? '').trim(),
                    taxId: String(fields.get('taxId') ?? '').trim(),
                    fiscalAddress: String(fields.get('fiscalAddress') ?? '').trim(),
                });
                updated = { ...loaded, company };
            } else {
                const policy = await settingsApi.updatePolicy({
                    version: loaded.policy.version,
                    maxInstallments: Number(fields.get('maxInstallments')),
                });
                updated = { ...loaded, policy };
            }
            if (useAuthStore.getState().user !== session) return;
            queryClient.setQueryData(settingsKey, updated);
            if (section === 'creditos') {
                void queryClient.invalidateQueries({ queryKey: creditLimitsQueryKey });
            }
            setNotice({ text: 'Cambios guardados.', error: false });
        } catch (reason) {
            if (useAuthStore.getState().user === session)
                setNotice({ text: apiErrorMessage(reason), error: true });
        } finally {
            writing.current = false;
            setSaving(false);
        }
    }

    return (
        <div className="max-w-5xl space-y-6 p-4 sm:p-6">
            <h1 className="text-2xl font-bold text-slate-800">Configuración del Sistema</h1>
            <div className="flex flex-col items-start gap-6 md:flex-row">
                <nav aria-label="Secciones de configuración" className="w-full shrink-0 space-y-1 rounded-xl border border-slate-200 bg-white p-2 shadow-sm md:w-64">
                    {sections.map(({ id, label, icon: Icon }) => (
                        <button key={id} type="button" aria-current={id === section ? 'true' : undefined}
                            disabled={saving} onClick={() => { setSection(id); setNotice(null); }}
                            className={`flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-left text-sm font-medium ${id === section ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50'}`}>
                            <Icon size={18} aria-hidden="true" /> {label}
                        </button>
                    ))}
                </nav>
                <div className="w-full min-w-0 flex-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                    {section === 'contratos' ? <ContractTemplatesPanel canWrite={canWrite} /> : <>
                        {loading && <p role="status" className="p-6 text-sm text-slate-600">Cargando configuración…</p>}
                        {loadError && (
                            <div className="space-y-3 p-6 text-sm">
                                <p role="alert" className="text-rose-700">{loadError}</p>
                                <button type="button" onClick={reload} className="rounded border px-3 py-2">Reintentar</button>
                            </div>
                        )}
                        {loaded && (
                            <form onSubmit={submit}>
                                <fieldset disabled={saving || !canWrite} className="min-w-0 space-y-5 p-6">
                                    {section === 'empresa' && <CompanyFields key={loaded.company.version} company={loaded.company} />}
                                    {section === 'creditos' && <PolicyFields key={loaded.policy.version} policy={loaded.policy} />}
                                    {section === 'integraciones' && <IntegrationStatus integrations={loaded.integrations} />}
                                </fieldset>
                                {section !== 'integraciones' && (
                                    <div className="space-y-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
                                        {notice && <p role={notice.error ? 'alert' : 'status'}
                                            className={`text-sm ${notice.error ? 'text-rose-700' : 'text-emerald-800'}`}>{notice.text}</p>}
                                        {canWrite && <div className="flex flex-wrap justify-end gap-3">
                                            <button type="button" disabled={saving} onClick={reload}
                                                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm">Recargar</button>
                                            <button type="submit" disabled={saving}
                                                className="flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
                                                <Save size={16} aria-hidden="true" /> {saving ? 'Guardando…' : 'Guardar cambios'}
                                            </button>
                                        </div>}
                                    </div>
                                )}
                            </form>
                        )}
                    </>}
                </div>
            </div>
        </div>
    );
}

function CompanyFields({ company }: { company: CompanySettings }) {
    return <>
        <h2 className="font-bold text-slate-800">Identidad corporativa</h2>
        <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Razón social
                <input name="legalName" defaultValue={company.legalName} maxLength={180} required
                    onInput={uppercaseUncontrolled} onCompositionEnd={uppercaseUncontrolled} className={field} />
            </label>
            <label className={label}>Número de RUC
                <input name="taxId" defaultValue={company.taxId} inputMode="numeric" maxLength={11}
                    pattern="[0-9]{11}" required className={field} />
            </label>
            <label className={`${label} sm:col-span-2`}>Dirección fiscal
                <input name="fiscalAddress" defaultValue={company.fiscalAddress} maxLength={250} required
                    onInput={uppercaseUncontrolled} onCompositionEnd={uppercaseUncontrolled} className={field} />
            </label>
            <div className={label}>Moneda del catálogo de vehículos
                <p className="mt-1 font-normal">Soles peruanos (PEN)</p>
            </div>
        </div>
    </>;
}

function PolicyFields({ policy }: { policy: CreditPolicy }) {
    const formatBand = (upper: number | null, index: number) => {
        const lower = index === 0 ? 0 : policy.rateBands[index - 1].upperExclusive ?? 0;
        return upper === null ? `Desde ${amount.format(lower)}`
            : `${amount.format(lower)} a menos de ${amount.format(upper)}`;
    };

    return <>
        <h2 className="font-bold text-slate-800">Reglas financieras</h2>
        <label className={`${label} max-w-xs`}>Plazo máximo para nuevas solicitudes
            <select name="maxInstallments" defaultValue={policy.maxInstallments} className={field}>
                {Array.from({ length: 12 }, (_, index) => index + 1).map(term => (
                    <option key={term} value={term}>{term} {term === 1 ? 'mes' : 'meses'}</option>
                ))}
            </select>
        </label>
        <p className="text-sm text-slate-700">La cuota inicial puede ser cero y debe ser menor que el precio de venta.</p>
        <p className="text-sm text-slate-700">Hasta {policy.interestFreeInstallments} cuotas sin interés compensatorio, dentro del plazo permitido.</p>
        <p className="text-sm text-slate-700">La formalización usa una tasa moratoria provisional de <strong>{rate.format(policy.dailyMoratoryRate)} % diario</strong>.</p>
        <table className="w-full text-left text-sm text-slate-700">
            <thead className="border-b border-slate-200">
                <tr><th scope="col" className="py-2">Monto financiado</th><th scope="col" className="py-2 text-right">Tasa mensual</th></tr>
            </thead>
            <tbody>
                {policy.rateBands.map(({ upperExclusive, monthlyRate }, index) => (
                    <tr key={upperExclusive ?? 'open'} className="border-b border-slate-100">
                        <td className="py-2">{formatBand(upperExclusive, index)}</td>
                        <td className="py-2 text-right">{rate.format(monthlyRate)} %</td>
                    </tr>
                ))}
            </tbody>
        </table>
    </>;
}

function IntegrationStatus({ integrations }: { integrations: Integrations }) {
    return <>
        <h2 className="font-bold text-slate-800">Conexiones de servicios de terceros</h2>
        <dl className="space-y-3 text-sm">
            <Integration name="Factiliza · Consulta DNI"
                state={integrations.factilizaEnabled ? 'Consultas externas habilitadas' : 'Consultas externas deshabilitadas'}>
                La credencial se administra en la configuración privada del servidor. El estado refleja el ajuste local.
            </Integration>
            <Integration name="Central de riesgo" state="Pendiente de integración" />
            <Integration name="SMS" state="Pendiente de integración" />
        </dl>
    </>;
}

function Integration({ name, state, children }: { name: string; state: string; children?: ReactNode }) {
    return <div className="rounded-lg border border-slate-100 bg-slate-50 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-1">
            <dt className="font-medium text-slate-800">{name}</dt>
            <dd className="text-slate-700">{state}</dd>
        </div>
        {children && <dd className="mt-2 text-slate-600">{children}</dd>}
    </div>;
}
