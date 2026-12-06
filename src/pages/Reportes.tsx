import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { BarChart3, Download, FileSpreadsheet, RefreshCw, ShieldAlert, TrendingUp, Users } from 'lucide-react';
import { apiErrorMessage } from '../api/http';
import ListPagination from '../components/ListPagination';
import { reportsApi } from '../api/reportsApi';
import type { ReportFilter, ReportFormat, ReportPage, ReportType } from '../api/reportsApi';
import type { AuthUser, Permission } from '../api/securityApi';
import { useAuthStore } from '../stores/authStore';
import { formatCreditDueDate } from '../utils/creditDates';

const catalog = [
    { id: 'PLACEMENTS', title: 'Colocación de Créditos', description: 'Montos financiados e intereses proyectados por fecha de firma.', permission: 'credit-applications:read', icon: TrendingUp, color: 'text-emerald-700 bg-emerald-50' },
    { id: 'ARREARS', title: 'Reporte de Mora y Carteras', description: 'Cuotas vencidas y saldos agrupados por crédito y tramo de mora.', permission: 'payments:read', icon: ShieldAlert, color: 'text-rose-700 bg-rose-50' },
    { id: 'ADVISORS', title: 'Eficiencia de Asesores', description: 'Solicitudes ingresadas y aprobadas por asesor comercial.', permission: 'credit-applications:read', icon: Users, color: 'text-blue-700 bg-blue-50' },
] as const satisfies readonly { id: ReportType; title: string; description: string; permission: Permission; icon: typeof Users; color: string }[];

const PAGE_SIZE = 20;
const fieldClass = 'mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus-visible:outline-indigo-600';
const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50';
const integerFormat = new Intl.NumberFormat('es-PE');
const decimalFormat = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function businessDate(): string {
    const parts = new Intl.DateTimeFormat('en', {
        timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts();
    return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}

function formatCell(value: string | number, type: ReportPage['columns'][number]['type']): string {
    switch (type) {
        case 'DATE': return formatCreditDueDate(value) ?? String(value);
        case 'MONEY': return decimalFormat.format(Number(value));
        case 'INTEGER': return integerFormat.format(Number(value));
        case 'PERCENT': return decimalFormat.format(Number(value)) + ' %';
        case 'TEXT': return String(value);
    }
}

function saveReport(data: Blob, filename: string) {
    const url = URL.createObjectURL(data);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type ReportCard = typeof catalog[number];
type Criteria = { filters: ReportFilter; page: number };
type Result = { criteria: Criteria } & ({ data: ReportPage; error?: never } | { data?: never; error: string });

function ReportPanel({ report, session }: { report: ReportCard; session: AuthUser }) {
    const today = businessDate();
    const isArrears = report.id === 'ARREARS';
    const [from, setFrom] = useState(today.slice(0, 7) + '-01');
    const [to, setTo] = useState(today);
    const [criteria, setCriteria] = useState<Criteria>(() => ({
        filters: isArrears ? { to } : { from, to },
        page: 0,
    }));
    const [result, setResult] = useState<Result>();
    const [downloadError, setDownloadError] = useState<string>();
    const [downloadFormat, setDownloadFormat] = useState<ReportFormat>();
    const exportRequest = useRef<AbortController>(null);
    const current = result?.criteria === criteria ? result : undefined;
    const data = current?.data;
    const dirty = to !== criteria.filters.to || (!isArrears && from !== criteria.filters.from);

    useEffect(() => {
        const controller = new AbortController();
        const isCurrent = () => !controller.signal.aborted && useAuthStore.getState().user === session;
        void reportsApi.page(report.id, criteria.filters, criteria.page, PAGE_SIZE, controller.signal)
            .then(data => {
                if (!isCurrent()) return;
                const lastPage = Math.max(0, Math.ceil(data.totalElements / PAGE_SIZE) - 1);
                if (criteria.page > lastPage) {
                    setCriteria({ ...criteria, page: lastPage });
                } else {
                    setResult({ criteria, data });
                }
            })
            .catch(failure => {
                if (isCurrent()) setResult({ criteria, error: apiErrorMessage(failure) });
            });
        return () => controller.abort();
    }, [report.id, criteria, session]);

    useEffect(() => () => exportRequest.current?.abort(), [session]);

    function applyFilters(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setDownloadError(undefined);
        setCriteria({ filters: isArrears ? { to } : { from, to }, page: 0 });
    }

    async function download(format: ReportFormat) {
        if (exportRequest.current) return;
        const controller = new AbortController();
        exportRequest.current = controller;
        setDownloadError(undefined);
        setDownloadFormat(format);
        try {
            const file = await reportsApi.download(report.id, criteria.filters, format, controller.signal);
            if (!controller.signal.aborted && useAuthStore.getState().user === session) {
                saveReport(file, 'reporte-' + report.id.toLowerCase() + '-' + criteria.filters.to + '.' + format.toLowerCase());
            }
        } catch (failure) {
            if (!controller.signal.aborted && useAuthStore.getState().user === session) {
                setDownloadError(apiErrorMessage(failure));
            }
        } finally {
            if (exportRequest.current === controller) {
                exportRequest.current = null;
                setDownloadFormat(undefined);
            }
        }
    }

    const canDownload = Boolean(data?.rows.length) && !dirty && !downloadFormat;

    return (
        <>
            <form onSubmit={applyFilters} className="grid items-end gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-4">
                {!isArrears && (
                    <label className="text-xs font-semibold text-slate-600">
                        Desde
                        <input required type="date" min="0001-01-01" max={to || today} value={from} onChange={event => setFrom(event.target.value)} className={fieldClass} />
                    </label>
                )}
                <label className="text-xs font-semibold text-slate-600">
                    {isArrears ? 'Fecha de corte' : 'Hasta'}
                    <input required type="date" min={isArrears ? '0001-01-01' : from || '0001-01-01'} max={today} value={to} onChange={event => setTo(event.target.value)} className={fieldClass} />
                </label>
                <div className="text-xs font-semibold text-slate-600">
                    Sucursal
                    <div className={fieldClass}>{session.branchName}</div>
                </div>
                <button type="submit" disabled={!!downloadFormat} className={buttonClass + ' border-slate-800 bg-slate-800 text-white hover:bg-slate-700'}>
                    <RefreshCw size={15} aria-hidden="true" /> Procesar datos
                </button>
            </form>

            <section aria-labelledby="report-results" className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-4 py-4 sm:px-6">
                    <h2 id="report-results" className="flex items-center gap-2 text-sm font-bold text-slate-800">
                        <BarChart3 size={16} className="text-indigo-600" aria-hidden="true" /> {report.title}
                    </h2>
                    <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={!canDownload} onClick={() => void download('XLSX')} className={buttonClass + ' border-emerald-200 bg-emerald-50 text-emerald-800'}>
                            <FileSpreadsheet size={14} aria-hidden="true" /> Exportar Excel (.xlsx)
                        </button>
                        <button type="button" disabled={!canDownload} onClick={() => void download('PDF')} className={buttonClass + ' border-rose-200 bg-rose-50 text-rose-800'}>
                            <Download size={14} aria-hidden="true" /> Descargar PDF (.pdf)
                        </button>
                    </div>
                </header>
                {downloadError && <p role="alert" className="px-4 py-3 text-sm text-rose-700">{downloadError}</p>}
                {downloadFormat && <p role="status" className="px-4 py-3 text-sm text-slate-600">Preparando descarga…</p>}
                {dirty && <p className="px-4 py-3 text-sm text-slate-600">Procesa los cambios de fecha para actualizar los resultados.</p>}
                {!current && <p role="status" className="px-4 py-6 text-sm text-slate-600">Consultando resultados…</p>}
                {current?.error && <p role="alert" className="px-4 py-6 text-sm text-rose-700">{current.error}</p>}
                {data && (
                    <>
                        <div role="region" aria-label="Tabla de resultados" tabIndex={0} className="overflow-x-auto">
                            <table className="w-full min-w-max text-left text-sm">
                                <thead className="bg-slate-50 text-xs text-slate-600">
                                    <tr>{data.columns.map(column => (
                                        <th key={column.label} scope="col" className="px-4 py-3">{column.label}</th>
                                    ))}</tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 text-slate-700">
                                    {data.rows.map((row, index) => (
                                        <tr key={index} className="hover:bg-slate-50">
                                            {row.map((value, columnIndex) => {
                                                const column = data.columns[columnIndex];
                                                return <td key={column.label} className="px-4 py-3 tabular-nums">{formatCell(value, column.type)}</td>;
                                            })}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        {!data.rows.length && <p className="px-4 py-6 text-sm text-slate-600">Sin resultados para las fechas consultadas.</p>}
                        {(data.totalElements > PAGE_SIZE || criteria.page > 0) && (
                            <ListPagination total={data.totalElements} page={criteria.page} pageSize={PAGE_SIZE}
                                onPageChange={page => setCriteria({ ...criteria, page })} />
                        )}
                    </>
                )}
            </section>
        </>
    );
}

/**
 * Presenta el catálogo autorizado y consulta cada reporte con sus propios filtros.
 * @author DarwinG
 */
export default function Reportes() {
    const session = useAuthStore(state => state.user);
    const [selection, setSelection] = useState<ReportType | null>(null);
    const available = catalog.filter(report => session?.permissions.includes(report.permission));
    const active = available.find(report => report.id === selection) ?? available[0];
    if (!session || !active) return null;

    return (
        <div className="min-w-0 space-y-5 p-4 sm:p-6">
            <h1 className="text-2xl font-bold text-slate-800">Centro de Reportes e Inteligencia</h1>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {available.map(report => (
                    <button key={report.id} type="button" onClick={() => setSelection(report.id)} aria-pressed={active.id === report.id}
                        className={`flex flex-col gap-2 rounded-xl border bg-white p-4 text-left shadow-sm transition-colors hover:border-indigo-300 ${active.id === report.id ? 'border-indigo-500 ring-2 ring-indigo-500/20' : 'border-slate-200'}`}>
                        <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${report.color}`}><report.icon size={19} aria-hidden="true" /></span>
                        <span className="text-sm font-bold text-slate-800">{report.title}</span>
                        <span className="text-xs leading-relaxed text-slate-600">{report.description}</span>
                    </button>
                ))}
            </div>
            <ReportPanel key={session.id + '-' + session.branchId + '-' + active.id} report={active} session={session} />
        </div>
    );
}
