import { useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, DollarSign, Download, RefreshCw, TrendingUp, Users } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { dashboardApi } from '../api/dashboardApi';
import type { DashboardSummary } from '../api/dashboardApi';
import type { AuthUser } from '../api/securityApi';
import type { PaymentCurrency, PaymentMethod } from '../api/collectionsApi';
import { apiErrorMessage } from '../api/http';
import ListPagination from '../components/ListPagination';
import { canAccessModule } from '../security/moduleAccess';
import { useAuthStore } from '../stores/authStore';
import { formatCollectionAmount } from '../utils/collectionsFormat';
import { formatCreditDueDate, formatCreditResolution } from '../utils/creditDates';
import { downloadDashboardReport } from '../utils/dashboardReport';

const countFormat = new Intl.NumberFormat('es-PE');
const monthFormat = new Intl.DateTimeFormat('es-PE', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const methods: Record<PaymentMethod, string> = { CASH: 'Efectivo', TRANSFER: 'Transferencia', YAPE: 'Yape' };
const pageSize = 20;
const actionStyle = 'inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 shadow-sm hover:bg-slate-50';
type DashboardQueryKey = readonly ['dashboard', {
    userId: number;
    branchId: number;
    canReadCredit: boolean;
    canReadPayments: boolean;
    branch?: string;
}];
const dashboardQueryOptions = {
    /** Cobranza y Creditos pueden cambiar los indicadores al navegar entre modulos. */
    staleTime: 0,
    networkMode: 'always',
    retry: false,
    refetchOnWindowFocus: false,
} as const;

/**
 * Mantiene el alcance visual separado de la sede operativa y de los demás módulos.
 * @author DarwinG
 */
export default function Dashboard() {
    const user = useAuthStore(state => state.user);
    if (!user) return null;
    return <DashboardScope key={[user.id, user.branchId, ...user.permissions].join(':')} user={user} />;
}

function DashboardScope({ user }: { user: AuthUser }) {
    const [selection, setSelection] = useState('');
    const canReadCredit = canAccessModule('creditos', user.permissions);
    const canReadPayments = canAccessModule('cobranza', user.permissions);
    const canSelect = (canReadCredit || canReadPayments) && user.permissions.includes('dashboard:all-branches');
    const options = useQuery({
        ...dashboardQueryOptions,
        queryKey: ['dashboard-branches', user.id, user.branchId],
        queryFn: ({ signal }) => dashboardApi.branches(signal),
        enabled: canSelect,
    });
    const selected = options.data?.find(item => String(item.id) === selection);
    const branch = canSelect && (selection === 'ALL' || selected) ? selection : '';
    const branchName = branch === 'ALL' ? 'Todas las sedes' : selected?.name ?? user.branchName;
    const dashboardKey: DashboardQueryKey = ['dashboard', {
        userId: user.id, branchId: user.branchId, canReadCredit, canReadPayments, branch: branch || undefined,
    }];
    const selector = canSelect && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="text-sm font-medium text-slate-700" htmlFor="dashboard-scope">Sede del panel</label>
            <select id="dashboard-scope" value={branch} onChange={event => setSelection(event.target.value)}
                className="min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-emerald-600">
                <option value="">Mi sede · {user.branchName}</option>
                <option value="ALL">Todas las sedes</option>
                {options.data?.filter(item => item.id !== user.branchId).map(item => (
                    <option key={item.id} value={item.id}>{item.name} · {item.code}{item.active ? '' : ' (inactiva)'}</option>
                ))}
            </select>
            {options.isFetching && <span className="text-sm text-slate-500">Cargando sedes…</span>}
            {options.isError && <button type="button" onClick={() => void options.refetch()}
                className="text-sm text-rose-700 underline">Reintentar carga de sedes</button>}
        </div>
    );
    return (
        <BranchDashboard
            key={branch}
            dashboardKey={dashboardKey}
            branchName={branchName}
            selector={selector}
            canReadDashboard={canReadCredit || canReadPayments}
        />
    );
}

function BranchDashboard({ dashboardKey, branchName, selector, canReadDashboard }: {
    selector: ReactNode;
    dashboardKey: DashboardQueryKey;
    branchName: string;
    canReadDashboard: boolean;
}) {
    const queryClient = useQueryClient();
    const [showHistory, setShowHistory] = useState(false);

    const { data, error: failure, isPending, isFetching } = useQuery({
        ...dashboardQueryOptions,
        queryKey: [...dashboardKey, 'summary'],
        queryFn: ({ signal }) => dashboardApi.summary(signal, dashboardKey[1].branch),
        enabled: canReadDashboard,
    });
    const loading = isPending || isFetching;
    const error = !loading && failure ? apiErrorMessage(failure) : '';
    const summary = !loading && !failure ? data : undefined;
    const credit = summary?.credit;
    const collections = summary?.collections;
    const hasIndicators = Boolean(credit || collections);
    return (
        <div className="space-y-6 p-4 sm:p-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 max-w-full break-words">
                    <h1 className="text-2xl font-bold text-slate-800">Panel de Control</h1>
                    <p className="text-slate-500">
                        {branchName}{summary && ` · ${formatCreditDueDate(summary.date)}`}
                    </p>
                    {selector}
                </div>
                {canReadDashboard && (
                    <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={loading}
                            onClick={() => void queryClient.invalidateQueries({ queryKey: dashboardKey })}
                            className={actionStyle + ' disabled:cursor-not-allowed disabled:opacity-50'}>
                            <RefreshCw size={18} aria-hidden="true" /> {error ? 'Reintentar' : 'Actualizar'}
                        </button>
                        <button type="button" disabled={!hasIndicators}
                            onClick={() => summary && downloadDashboardReport(summary, branchName)}
                            className={actionStyle + ' disabled:cursor-not-allowed disabled:opacity-50'}>
                            <Download size={18} aria-hidden="true" /> Exportar Reporte
                        </button>
                    </div>
                )}
            </header>

            {!canReadDashboard && <p className="text-slate-600">Tu rol no tiene acceso a los indicadores de Créditos ni de Cobranza.</p>}
            {canReadDashboard && loading && <p role="status" className="text-slate-600">Cargando indicadores…</p>}
            {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}

            {hasIndicators && (
                <div className={`grid grid-cols-1 gap-6 sm:grid-cols-2 ${credit && collections ? 'xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]' : ''}`}>
                    {credit && <KPICard title="Créditos Activos" value={countFormat.format(credit.activeCredits)}
                        icon={<Users className="text-blue-600" aria-hidden="true" />} />}
                    {collections && (
                        <KPICard title="Ingresos del Mes" icon={<DollarSign className="text-emerald-600" aria-hidden="true" />}
                            value={collections.monthlyIncome.length ? collections.monthlyIncome.map(total => (
                                <span key={total.currency} className="block">{formatCollectionAmount(total.amount, total.currency).replaceAll('\u00a0', ' ')}</span>
                            )) : formatCollectionAmount(0, 'PEN')} />
                    )}
                    {collections && <KPICard title="Cuotas en Mora" value={countFormat.format(collections.overdueInstallments)}
                        icon={<AlertCircle className="text-red-600" aria-hidden="true" />} />}
                    {credit && <KPICard title="Ventas Totales" value={countFormat.format(credit.totalSales)}
                        icon={<TrendingUp className="text-purple-600" aria-hidden="true" />} />}
                </div>
            )}

            {hasIndicators && (
                <div className={`grid gap-6 ${credit && collections ? 'lg:grid-cols-3' : ''}`}>
                    {credit && <div className={collections ? 'min-w-0 lg:col-span-2' : 'min-w-0'}>
                        <SalesChart sales={credit.monthlySales} />
                    </div>}
                    {collections && (
                        <section className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                            <div>
                                <h2 className="mb-4 font-bold text-slate-800">Últimas Cobranzas</h2>
                                {!collections.recentPayments.length && <p className="text-sm text-slate-600">Todavía no hay pagos registrados.</p>}
                                <ul className="space-y-3">
                                    {collections.recentPayments.map(payment => (
                                        <li key={payment.code} className="flex items-center justify-between gap-3 border-b border-slate-50 py-2.5 last:border-0">
                                            <div className="min-w-0 break-words">
                                                <p className="text-sm font-semibold text-slate-800">{payment.customerName ?? 'Cliente no disponible'}</p>
                                                {dashboardKey[1].branch === 'ALL' && <p className="text-xs text-slate-600">{payment.branchName}</p>}
                                                <p className="mt-0.5 text-xs text-slate-500">{formatCreditResolution(payment.paidAt)}</p>
                                            </div>
                                            <span className="shrink-0 rounded-lg bg-emerald-50 px-2 py-1 text-sm font-bold text-emerald-700">
                                                {formatCollectionAmount(payment.amount, payment.currency)}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <button type="button" aria-expanded={showHistory}
                                onClick={() => setShowHistory(value => !value)}
                                className="mt-4 w-full border-t border-slate-100 pt-3 text-center text-sm font-medium text-emerald-700 hover:underline">
                                {showHistory ? 'Ocultar historial' : 'Ver todas las transacciones'}
                            </button>
                        </section>
                    )}
                </div>
            )}

            {data?.collections && !failure && showHistory && <PaymentHistory dashboardKey={dashboardKey} />}
        </div>
    );
}

function KPICard({ title, value, icon }: { title: string; value: ReactNode; icon: ReactNode }) {
    return (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="shrink-0 rounded-lg bg-slate-50 p-3">{icon}</div>
            <div className="min-w-0">
                <p className="text-sm font-medium text-slate-500">{title}</p>
                <p className="mt-0.5 break-words text-2xl font-bold text-slate-800">{value}</p>
            </div>
        </div>
    );
}

function SalesChart({ sales }: { sales: NonNullable<DashboardSummary['credit']>['monthlySales'] }) {
    const [currency, setCurrency] = useState<PaymentCurrency>(() =>
        !sales.some(sale => sale.pen > 0) && sales.some(sale => sale.usd > 0) ? 'USD' : 'PEN'
    );
    const data = sales.map(sale => ({
        month: monthFormat.format(new Date(sale.month + 'T00:00:00Z')),
        amount: currency === 'PEN' ? sale.pen : sale.usd,
    }));

    return (
        <section className="h-full rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-bold text-slate-800">Evolución de Ventas</h2>
                <select aria-label="Moneda de ventas" value={currency}
                    onChange={event => setCurrency(event.target.value === 'USD' ? 'USD' : 'PEN')}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-sm text-slate-700">
                    <option value="PEN">Soles (PEN)</option>
                    <option value="USD">Dólares (USD)</option>
                </select>
            </div>
            <div className="h-80 w-full">
                {data.every(item => item.amount === 0) ? (
                    <p className="flex h-full items-center justify-center text-center text-sm text-slate-600">
                        No hay ventas en {currency} durante los últimos seis meses.
                    </p>
                ) : (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <BarChart data={data} accessibilityLayer aria-label={`Ventas de los últimos seis meses en ${currency}`}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                            <XAxis dataKey="month" axisLine={false} tickLine={false} stroke="#64748b" fontSize={12} />
                            <YAxis axisLine={false} tickLine={false} stroke="#64748b" fontSize={12} width="auto" />
                            <Tooltip cursor={{ fill: '#f8fafc' }}
                                formatter={value => formatCollectionAmount(Number(value), currency)} />
                            <Bar name="Ventas" dataKey="amount" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                                {data.map((item, index) => (
                                    <Cell key={item.month} fill={index === data.length - 1 ? '#059669' : '#cbd5e1'} />
                                ))}
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                )}
            </div>
        </section>
    );
}

function PaymentHistory({ dashboardKey }: { dashboardKey: DashboardQueryKey }) {
    const [page, setPage] = useState(0);
    const { data: result, error: failure, isPending, isFetching, refetch } = useQuery({
        ...dashboardQueryOptions,
        queryKey: [...dashboardKey, 'payments', page, pageSize],
        queryFn: ({ signal }) => dashboardApi.payments(page, pageSize, signal, dashboardKey[1].branch),
    });
    const loading = isPending || isFetching;
    const error = !loading && failure ? apiErrorMessage(failure) : '';
    const lastPage = result ? Math.max(0, Math.ceil(result.totalElements / pageSize) - 1) : page;
    if (!loading && !failure && page > lastPage) {
        setPage(lastPage);
    }

    return (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-labelledby="dashboard-payment-history">
            <h2 id="dashboard-payment-history" className="p-6 font-bold text-slate-800">Historial de cobranzas</h2>
            {loading && <p role="status" className="px-6 pb-6 text-sm text-slate-600">Cargando historial…</p>}
            {error && (
                <div className="space-y-3 px-6 pb-6">
                    <p role="alert" className="text-sm text-rose-800">{error}</p>
                    <button type="button" className={actionStyle} onClick={() => void refetch()}>Reintentar historial</button>
                </div>
            )}
            {!loading && !failure && result && (
                <>
                    {!result.items.length ? (
                        <p className="px-6 pb-6 text-sm text-slate-600">No hay pagos en esta página.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="bg-slate-50 text-slate-600">
                                    <tr>
                                        {dashboardKey[1].branch === 'ALL' && <th scope="col" className="px-5 py-3">Sede</th>}
                                        {['Fecha', 'Cliente', 'Crédito', 'Cuota', 'Medio', 'Importe'].map(title =>
                                            <th key={title} scope="col" className="px-5 py-3">{title}</th>
                                        )}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {result.items.map(payment => (
                                        <tr key={payment.code}>
                                            {dashboardKey[1].branch === 'ALL' && <td className="px-5 py-3">{payment.branchName}</td>}
                                            <td className="whitespace-nowrap px-5 py-3">{formatCreditResolution(payment.paidAt)}</td>
                                            <td className="px-5 py-3">{payment.customerName ?? 'Cliente no disponible'}</td>
                                            <td className="px-5 py-3">{payment.creditNumber}</td>
                                            <td className="px-5 py-3">{payment.installmentNumber}</td>
                                            <td className="px-5 py-3">{methods[payment.method]}</td>
                                            <td className="whitespace-nowrap px-5 py-3 font-medium">{formatCollectionAmount(payment.amount, payment.currency)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                    <ListPagination total={result.totalElements} page={page} pageSize={pageSize} onPageChange={setPage} />
                </>
            )}
        </section>
    );
}
