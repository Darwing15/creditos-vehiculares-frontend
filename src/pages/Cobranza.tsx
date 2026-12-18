import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Bell, CheckCircle, CreditCard, MessageCircle, Phone, RefreshCw, Search } from 'lucide-react';
import { collectionsApi } from '../api/collectionsApi';
import type { CollectionBand, CollectionItem, PaymentReceipt, PaymentRequest } from '../api/collectionsApi';
import { apiErrorMessage } from '../api/http';
import type { AuthUser } from '../api/securityApi';
import ListPagination from '../components/ListPagination';
import ModalRegistrarPago from '../components/ModalRegistrarPago';
import { useAuthStore } from '../stores/authStore';
import { formatCreditDueDate } from '../utils/creditDates';
import { formatCollectionAmount, whatsappLink } from '../utils/collectionsFormat';

const PAGE_SIZE = 20;
const bands: Record<CollectionBand, string> = {
    ALL: 'Todos los tramos',
    DUE_TODAY: 'Vence hoy',
    LIGHT: '1 a 8 días',
    MEDIUM: '9 a 30 días',
    HIGH: 'Más de 30 días',
};
const bandStyles = [
    { maximum: 0, label: 'Vence hoy', color: 'bg-emerald-50 text-emerald-800' },
    { maximum: 8, label: 'Atraso leve', color: 'bg-amber-50 text-amber-800' },
    { maximum: 30, label: 'Atraso medio', color: 'bg-orange-50 text-orange-800' },
    { maximum: Infinity, label: 'Riesgo alto', color: 'bg-rose-50 text-rose-800' },
];
const itemKey = (item: CollectionItem) => `${item.creditCode}/${item.installmentNumber}`;

/** Muestra los vencimientos exigibles y los indicadores de la sucursal.
 * @author DarwinG
 */
export default function Cobranza() {
    const user = useAuthStore(state => state.user);
    if (!user) return null;
    const canWrite = user.permissions.includes('payments:write');
    return <BranchCollections key={`${user.id}-${user.branchId}-${canWrite}`} session={user} canWrite={canWrite} />;
}

function BranchCollections({ session, canWrite }: { session: AuthUser; canWrite: boolean }) {
    const queryClient = useQueryClient();
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [band, setBand] = useState<CollectionBand>('ALL');
    const [page, setPage] = useState(0);
    const [selected, setSelected] = useState<CollectionItem | null>(null);
    const [confirmation, setConfirmation] = useState('');
    const [pending, setPending] = useState<Record<string, PaymentRequest | undefined>>({});
    const term = search.trim();
    const waitingForSearch = term !== debouncedSearch;
    const collectionsKey = ['collections', session.id, session.branchId] as const;

    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedSearch(term), term ? 250 : 0);
        return () => window.clearTimeout(timer);
    }, [term]);

    const { data, error: failure, isPending, isFetching } = useQuery({
        queryKey: [...collectionsKey, term, band, page, PAGE_SIZE],
        queryFn: ({ signal }) => collectionsApi.list(term, band, page, PAGE_SIZE, signal),
        enabled: !waitingForSearch,
        staleTime: 0,
        networkMode: 'always',
        retry: false,
        refetchOnWindowFocus: false,
    });
    const loading = waitingForSearch || isPending || isFetching;
    const result = !loading && !failure ? data : undefined;
    const error = !loading && failure ? apiErrorMessage(failure) : '';
    const lastPage = result ? Math.max(0, Math.ceil(result.totalElements / PAGE_SIZE) - 1) : page;
    if (page > lastPage) {
        setPage(lastPage);
    }

    function refresh() {
        if (useAuthStore.getState().user === session) {
            /** Descarta saldos previos al pago y recarga la pagina activa. */
            void queryClient.resetQueries({ queryKey: collectionsKey });
        }
    }

    function saved(receipt: PaymentReceipt, item: CollectionItem) {
        setSelected(null);
        setConfirmation(`Pago de ${formatCollectionAmount(receipt.amount, item.currency)} registrado para ${item.creditNumber}, cuota ${item.installmentNumber}. Saldo pendiente ${formatCollectionAmount(receipt.balanceAfter, item.currency)}. Código ${receipt.code}.`);
        refresh();
    }

    const moneyTotals = (field: 'overdueBalance' | 'recoveredToday') => result?.totals.length
        ? result.totals.map(total => formatCollectionAmount(total[field], total.currency)).join(' · ')
        : result ? '0' : '—';

    return (
        <div className="space-y-6 p-4 sm:p-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-800">Gestión de Cobranzas</h1>
                    <p className="mt-1 text-slate-500">{session.branchName} · Saldos contractuales y vencimientos</p>
                </div>
                <button type="button" onClick={refresh} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                    <RefreshCw size={16} /> Actualizar
                </button>
            </header>

            <div className="grid gap-4 md:grid-cols-3">
                <Indicator label="Cartera en mora" value={moneyTotals('overdueBalance')} tone="border-l-rose-500"
                    icon={<AlertTriangle size={24} className="text-rose-600" aria-hidden="true" />} />
                <Indicator label="Vencimientos hoy" value={result ? `${result.totals.reduce((sum, total) => sum + total.dueToday, 0)} cuotas` : '—'}
                    tone="border-l-amber-500" icon={<Bell size={24} className="text-amber-600" aria-hidden="true" />} />
                <Indicator label="Recuperado hoy" value={moneyTotals('recoveredToday')} tone="border-l-emerald-500"
                    icon={<CheckCircle size={24} className="text-emerald-600" aria-hidden="true" />} />
            </div>

            {confirmation && <p role="status" className="break-words rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{confirmation}</p>}

            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:justify-between">
                <label className="relative w-full sm:max-w-sm">
                    <span className="sr-only">Buscar cliente o número de crédito</span>
                    <Search size={18} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input type="search" value={search} maxLength={150} placeholder="Buscar cliente o número de crédito…"
                        onChange={event => { setSearch(event.target.value); setPage(0); }}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-10 pr-3 text-sm outline-emerald-600" />
                </label>
                <label>
                    <span className="sr-only">Tramo de mora</span>
                    <select value={band} onChange={event => { setBand(event.target.value as CollectionBand); setPage(0); }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-emerald-600">
                        {Object.entries(bands).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                    </select>
                </label>
            </div>

            {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
            {loading && <p role="status" className="text-sm text-slate-600">Cargando cartera…</p>}
            {result && (
                <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="Cartera de la sucursal">
                    {result.items.length === 0 && <p className="p-6 text-sm text-slate-600">No hay cuotas pendientes para esta búsqueda.</p>}
                    {result.items.length > 0 && (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                                    <tr>
                                        <th scope="col" className="px-5 py-3">Cliente / Crédito</th>
                                        <th scope="col" className="px-5 py-3">Contacto</th>
                                        <th scope="col" className="px-5 py-3">Saldo a pagar</th>
                                        <th scope="col" className="px-5 py-3">Días de mora</th>
                                        <th scope="col" className="px-5 py-3">Estado</th>
                                        <th scope="col" className="px-5 py-3 text-right">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {result.items.map(item => {
                                        const status = bandStyles.find(style => item.daysOverdue <= style.maximum)!;
                                        const chat = whatsappLink(item.phone);
                                        return (
                                            <tr key={itemKey(item)} className="hover:bg-slate-50">
                                                <td className="px-5 py-4">
                                                    <p className="font-semibold text-slate-800">{item.customerName}</p>
                                                    <p className="mt-0.5 whitespace-nowrap text-xs text-slate-600">{item.creditNumber} · Cuota {item.installmentNumber}</p>
                                                </td>
                                                <td className="px-5 py-4">
                                                    <span className="flex items-center gap-2 whitespace-nowrap text-slate-600"><Phone size={14} aria-hidden="true" />{item.phone || 'Sin teléfono'}</span>
                                                </td>
                                                <td className="whitespace-nowrap px-5 py-4">
                                                    <p className="font-semibold text-slate-800">{formatCollectionAmount(item.balance, item.currency)}</p>
                                                    <p className="mt-0.5 text-xs text-slate-600">{formatCreditDueDate(item.dueDate)}</p>
                                                </td>
                                                <td className="px-5 py-4">{item.daysOverdue}</td>
                                                <td className="px-5 py-4"><span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${status.color}`}>{status.label}</span></td>
                                                <td className="px-5 py-4">
                                                    <div className="flex justify-end gap-2">
                                                        {canWrite && (
                                                            <button type="button" onClick={() => { setConfirmation(''); setSelected(item); }}
                                                                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs font-medium text-emerald-800 hover:bg-emerald-100">
                                                                <CreditCard size={16} aria-hidden="true" />{pending[itemKey(item)] ? 'Confirmar estado' : 'Pago'}
                                                            </button>
                                                        )}
                                                        {chat && (
                                                            <a href={chat} target="_blank" rel="noopener noreferrer" aria-label={`Abrir WhatsApp de ${item.customerName}`}
                                                                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
                                                                <MessageCircle size={18} aria-hidden="true" />
                                                            </a>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                    <ListPagination total={result.totalElements} page={page} pageSize={PAGE_SIZE} onPageChange={setPage} />
                </section>
            )}
            {selected && (
                <ModalRegistrarPago item={selected} pending={pending[itemKey(selected)]}
                    onUnconfirmed={request => setPending(previous => ({ ...previous, [itemKey(selected)]: request }))}
                    onClose={() => setSelected(null)} onSaved={receipt => saved(receipt, selected)} />
            )}
        </div>
    );
}

function Indicator({ label, value, tone, icon }: { label: string; value: string; tone: string; icon: ReactNode }) {
    return (
        <div className={`flex items-center gap-4 rounded-xl border border-l-4 border-slate-200 bg-white p-5 shadow-sm ${tone}`}>
            <div className="rounded-lg bg-slate-50 p-3">{icon}</div>
            <div>
                <p className="text-sm font-medium text-slate-600">{label}</p>
                <p className="mt-0.5 text-lg font-bold leading-tight text-slate-800">{value}</p>
            </div>
        </div>
    );
}
