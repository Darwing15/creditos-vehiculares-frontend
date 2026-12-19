import { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell, RefreshCw, X } from 'lucide-react';
import type { AuthUser } from '../api/securityApi';
import { collectionsApi } from '../api/collectionsApi';
import { formatCollectionAmount } from '../utils/collectionsFormat';
import { formatCreditDueDate } from '../utils/creditDates';

const pageSize = 8;

/**
 * Avisos de la sede operativa. Cerrada, la campana solo pide el contador.
 * El prefijo de Cobranza permite refrescarlo despues de cada abono.
 * @author DarwinG
 */
export default function UpcomingBell({ user }: { user: AuthUser }) {
    const panelId = useId();
    const [open, setOpen] = useState(false);
    const [page, setPage] = useState(0);
    const size = open ? pageSize : 0;
    const { data, isFetching, isError, refetch } = useQuery({
        queryKey: ['collections', user.id, user.branchId, 'upcoming', page, size],
        queryFn: ({ signal }) => collectionsApi.upcoming(page, size, signal),
        retry: false,
        staleTime: 0,
        gcTime: 0,
        refetchInterval: 5 * 60 * 1000,
    });
    const total = isError ? 0 : data?.totalElements ?? 0;
    const last = Math.max(0, Math.ceil(total / pageSize) - 1);
    if (data && !isError && !isFetching && page > last) setPage(last);
    const label = isError ? 'Notificaciones sin actualizar' : 'Notificaciones de vencimientos';

    return (
        <>
            <button type="button" popoverTarget={panelId} aria-label={total ? label + ': ' + total : label}
                title={label} aria-expanded={open} aria-controls={panelId}
                className="relative rounded-full p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline-emerald-600">
                <Bell size={21} aria-hidden="true" />
                {(total > 0 || isError) && (
                    <span className="absolute -right-1 -top-0.5 min-w-5 rounded-full bg-emerald-700 px-1 text-center text-xs font-bold leading-5 text-white ring-2 ring-white">
                        {isError ? '!' : total > 99 ? '99+' : total}
                    </span>
                )}
            </button>
            <section id={panelId} popover="auto" aria-label="Vencimientos de cuotas"
                onToggle={event => {
                    const visible = event.currentTarget.matches(':popover-open');
                    setOpen(visible);
                    if (!visible) setPage(0);
                }}
                className="fixed inset-auto right-3 top-14 m-0 max-h-[calc(100dvh-4.5rem)] w-[min(25rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border border-slate-200 bg-white text-slate-800 shadow-xl sm:right-6 lg:right-8">
                <header className="flex items-start gap-1 border-b border-slate-200 p-4">
                    <div className="min-w-0 flex-1">
                        <h2 className="font-bold">Vencimientos de cuotas</h2>
                        <p className="mt-1 break-words text-xs text-slate-600">{user.branchName} · Hoy y próximos 7 días</p>
                    </div>
                    <button type="button" aria-label="Actualizar avisos" disabled={isFetching} onClick={() => void refetch()}
                        className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-50">
                        <RefreshCw size={16} aria-hidden="true" />
                    </button>
                    <button type="button" aria-label="Cerrar avisos" popoverTarget={panelId} popoverTargetAction="hide"
                        className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
                        <X size={18} aria-hidden="true" />
                    </button>
                </header>
                {open && (isError && !isFetching ? (
                    <p role="alert" className="p-4 text-sm text-rose-700">No se pudieron consultar las cuotas. Intenta actualizar los avisos.</p>
                ) : !data || isFetching ? (
                    <p role="status" className="p-4 text-sm text-slate-600">Consultando vencimientos…</p>
                ) : total === 0 ? (
                    <p className="p-5 text-sm text-slate-600">No hay cuotas pendientes en este período.</p>
                ) : (
                    <>
                        <ul className="divide-y divide-slate-100">
                            {data.items.map(item => (
                                <li key={item.creditNumber + ':' + item.installmentNumber} className="px-4 py-3 text-sm">
                                    <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
                                        <span className="min-w-0 break-words font-medium">{item.customerName}</span>
                                        <span className="font-semibold tabular-nums text-emerald-800">
                                            {formatCollectionAmount(item.balance, item.currency)}
                                        </span>
                                    </div>
                                    <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs text-slate-600">
                                        <span>{item.creditNumber} · Cuota {item.installmentNumber}</span>
                                        <time dateTime={item.dueDate} className={item.dueDate === data.date ? 'font-semibold text-amber-800' : ''}>
                                            {item.dueDate === data.date && 'Hoy · '}{formatCreditDueDate(item.dueDate)}
                                        </time>
                                    </div>
                                </li>
                            ))}
                        </ul>
                        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs">
                            <span aria-live="polite">
                                {total === 1 ? '1 cuota' : `${page * pageSize + 1}–${page * pageSize + data.items.length} de ${total} cuotas`}
                            </span>
                            {last > 0 && <div className="flex gap-2">
                                <button type="button" className="rounded border bg-white p-2 disabled:opacity-50"
                                    disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button>
                                <button type="button" className="rounded border bg-white p-2 disabled:opacity-50"
                                    disabled={page >= last} onClick={() => setPage(page + 1)}>Siguiente</button>
                            </div>}
                        </footer>
                    </>
                ))}
            </section>
        </>
    );
}
