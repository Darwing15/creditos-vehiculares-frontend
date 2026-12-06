import { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, DollarSign, Lock, PlusCircle, RefreshCw, Unlock } from 'lucide-react';
import { cashApi } from '../api/cashApi';
import type { CashSession } from '../api/cashApi';
import { apiErrorMessage } from '../api/http';
import ModalOperacionCaja from '../components/ModalOperacionCaja';
import type { CashOperation } from '../components/ModalOperacionCaja';
import { useAuthStore } from '../stores/authStore';
import { formatCashAmount, formatCashDate } from '../utils/cashFormat';

const secondary = 'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800';

export default function Caja() {
    const user = useAuthStore(state => state.user);
    if (!user) return null;
    const canWrite = user.permissions.includes('cash:write');
    return <CajaSucursal key={`${user.id}-${user.branchId}-${canWrite}`} branchName={user.branchName} canWrite={canWrite} />;
}

function CajaSucursal({ branchName, canWrite }: { branchName: string; canWrite: boolean }) {
    const [sessions, setSessions] = useState<CashSession[] | null>(null);
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [operation, setOperation] = useState<CashOperation | null>(null);
    const latest = sessions?.[0];
    const session = sessions?.find(item => item.id === selectedId) ?? latest;
    const isOpen = session?.closedAt === null;

    useEffect(() => {
        const controller = new AbortController();
        cashApi.recentSessions(controller.signal).then(setSessions).catch(failure => {
            if (!controller.signal.aborted) setError(apiErrorMessage(failure));
        });
        return () => controller.abort();
    }, [revision]);

    function refresh() {
        setError('');
        setSessions(null);
        setRevision(value => value + 1);
    }

    function finishOperation() {
        if (operation?.kind === 'open') setSelectedId(null);
        setOperation(null);
        refresh();
    }

    return (
        <div className="space-y-6 p-4 sm:p-6">
            <header className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-800">Control de Caja Chica</h1>
                    <p className="mt-1 text-slate-500">{branchName} · Operaciones en efectivo</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={secondary} onClick={refresh}>
                        <RefreshCw size={16} /> Actualizar
                    </button>
                    {canWrite && sessions && latest?.closedAt !== null && (
                        <button type="button" className={primary} onClick={() => setOperation({ kind: 'open' })}>
                            <Unlock size={16} /> Abrir caja
                        </button>
                    )}
                    {canWrite && session && isOpen && (
                        <button type="button" className={secondary} onClick={() => setOperation({ kind: 'close', session })}>
                            <Lock size={16} /> Arqueo y cierre
                        </button>
                    )}
                </div>
            </header>

            {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
            {!sessions && !error && <p role="status" className="text-sm text-slate-600">Cargando caja…</p>}
            {sessions?.length === 0 && (
                <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
                    Esta sucursal todavía no tiene sesiones de caja.
                </p>
            )}

            {session && (
                <>
                    <div className="flex flex-wrap items-end justify-between gap-3">
                        <label className="text-sm font-medium text-slate-700">
                            Sesión de caja
                            <select value={session.id} onChange={event => setSelectedId(Number(event.target.value))}
                                className="mt-1 block max-w-full rounded-lg border border-slate-200 bg-white px-3 py-2">
                                {sessions?.map(item => (
                                    <option key={item.id} value={item.id}>
                                        #{item.id} · {formatCashDate(item.openedAt)} · {item.closedAt ? 'Cerrada' : 'Abierta'}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${isOpen
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'}`}>
                            {isOpen ? 'Caja abierta' : 'Caja cerrada'}
                        </span>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <CashTotal label="Efectivo esperado" amount={session.expectedAmount} color="text-slate-900" />
                        <CashTotal label="Ingresos de la sesión" amount={session.income} color="text-emerald-700" />
                        <CashTotal label="Egresos de la sesión" amount={session.expense} color="text-rose-700" />
                        <CashTotal label="Monto de apertura" amount={session.openingAmount} color="text-slate-700" />
                    </div>

                    {session.closedAt && session.countedAmount !== null && session.difference !== null && (
                        <dl className="flex flex-wrap gap-x-8 gap-y-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
                            <div><dt className="text-slate-500">Fecha de cierre</dt><dd className="font-semibold">{formatCashDate(session.closedAt)}</dd></div>
                            <div><dt className="text-slate-500">Efectivo contado</dt><dd className="font-semibold">{formatCashAmount(session.countedAmount)}</dd></div>
                            <div><dt className="text-slate-500">Diferencia de arqueo</dt><dd className="font-semibold">{formatCashAmount(session.difference)}</dd></div>
                        </dl>
                    )}

                    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-labelledby="cash-movements">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
                            <h2 id="cash-movements" className="font-bold text-slate-800">Movimientos</h2>
                            {canWrite && isOpen && (
                                <div className="flex flex-wrap gap-2">
                                    <button type="button" className={primary} onClick={() => setOperation({ kind: 'INCOME', session })}>
                                        <PlusCircle size={16} /> Registrar ingreso
                                    </button>
                                    <button type="button" className={secondary} onClick={() => setOperation({ kind: 'EXPENSE', session })}>
                                        <ArrowDownRight size={16} /> Registrar egreso
                                    </button>
                                </div>
                            )}
                        </div>
                        <CashMovements key={session.id} sessionId={session.id} />
                    </section>
                </>
            )}

            {operation && <ModalOperacionCaja operation={operation} onDismiss={finishOperation} onSaved={finishOperation} />}
        </div>
    );
}

function CashTotal({ label, amount, color }: { label: string; amount: number; color: string }) {
    return (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div>
                <p className="text-sm font-medium text-slate-500">{label}</p>
                <p className={`mt-1 text-xl font-bold tabular-nums ${color}`}>{formatCashAmount(amount)}</p>
            </div>
            <DollarSign size={20} className="shrink-0 text-slate-400" aria-hidden="true" />
        </div>
    );
}

function CashMovements({ sessionId }: { sessionId: number }) {
    const [page, setPage] = useState(0);
    const [result, setResult] = useState<Awaited<ReturnType<typeof cashApi.movements>> | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        const controller = new AbortController();
        cashApi.movements(sessionId, page, controller.signal).then(setResult).catch(failure => {
            if (!controller.signal.aborted) setError(apiErrorMessage(failure));
        });
        return () => controller.abort();
    }, [sessionId, page]);

    function changePage(nextPage: number) {
        setError('');
        setResult(null);
        setPage(nextPage);
    }

    if (error) return <p role="alert" className="p-4 text-sm text-rose-800">{error}</p>;
    if (!result) return <p role="status" className="p-4 text-sm text-slate-600">Cargando movimientos…</p>;
    if (!result.items.length) return <p className="p-4 text-sm text-slate-600">Esta sesión todavía no tiene movimientos.</p>;

    return (
        <>
            <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                        <tr>
                            <th scope="col" className="px-4 py-3">N.º</th>
                            <th scope="col" className="px-4 py-3">Fecha y hora</th>
                            <th scope="col" className="px-4 py-3">Tipo</th>
                            <th scope="col" className="px-4 py-3">Concepto</th>
                            <th scope="col" className="px-4 py-3 text-right">Monto</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                        {result.items.map(item => {
                            const income = item.kind === 'INCOME';
                            return (
                                <tr key={item.id}>
                                    <td className="px-4 py-3 font-mono">#{item.id}</td>
                                    <td className="whitespace-nowrap px-4 py-3">{formatCashDate(item.recordedAt)}</td>
                                    <td className="px-4 py-3">
                                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold ${income
                                            ? 'bg-emerald-50 text-emerald-800'
                                            : 'bg-rose-50 text-rose-800'}`}>
                                            {income ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                                            {income ? 'Ingreso' : 'Egreso'}
                                        </span>
                                    </td>
                                    <td className="min-w-40 break-words px-4 py-3">{item.description}</td>
                                    <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${income ? 'text-emerald-700' : 'text-rose-700'}`}>
                                        {formatCashAmount(income ? item.amount : -item.amount)}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            {(page > 0 || result.hasNext) && (
                <nav aria-label="Páginas de movimientos" className="flex items-center justify-end gap-3 border-t border-slate-100 p-3 text-sm text-slate-600">
                    <button type="button" className={secondary} disabled={page === 0} onClick={() => changePage(page - 1)}>Anterior</button>
                    <span>Página {page + 1}</span>
                    <button type="button" className={secondary} disabled={!result.hasNext} onClick={() => changePage(page + 1)}>Siguiente</button>
                </nav>
            )}
        </>
    );
}
