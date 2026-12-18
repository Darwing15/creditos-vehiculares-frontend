/** 
 * Listado por sucursal con presentacion comercial y permisos efectivos. 
 * @author DarwinG 
 */
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit, MapPin, Phone, Plus, RefreshCw, Search } from 'lucide-react';
import { customerApi } from '../api/customerApi';
import { apiErrorMessage } from '../api/http';
import { useAuthStore } from '../stores/authStore';
import ModalNuevoCliente from '../components/ModalNuevoCliente';
import ListPagination from '../components/ListPagination';

const PAGE_SIZE = 10;

export default function Clientes() {
    const user = useAuthStore(state => state.user);
    const queryClient = useQueryClient();
    const canRead = user?.permissions.includes('customers:read') ?? false;
    const canWrite = user?.permissions.includes('customers:write') ?? false;
    const [actionError, setActionError] = useState('');
    const [notice, setNotice] = useState('');
    const [query, setQuery] = useState('');
    const [debouncedTerm, setDebouncedTerm] = useState('');
    const [requestedPage, setPage] = useState(0);
    const [selection, setSelection] = useState<string | null>(null);
    const term = query.trim();
    const waitingForSearch = term !== debouncedTerm;
    const customerPagesKey = ['customers', 'page', user?.id, user?.branchId] as const;

    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedTerm(term), 300);
        return () => window.clearTimeout(timer);
    }, [term]);

    const { data, error: loadError, isPending, isFetching } = useQuery({
        queryKey: [...customerPagesKey, term, requestedPage, PAGE_SIZE],
        queryFn: ({ signal }) => customerApi.searchPage(term, requestedPage, PAGE_SIZE, signal),
        enabled: canRead && !waitingForSearch,
        staleTime: 30_000,
        networkMode: 'always',
        retry: false,
        refetchOnWindowFocus: false,
    });

    const loading = waitingForSearch || isPending || isFetching;
    const lastPage = data ? Math.max(0, data.totalPages - 1) : requestedPage;
    if (canRead && !loading && !loadError && requestedPage > lastPage) {
        setPage(lastPage);
    }

    async function refresh() {
        setActionError('');
        /** Una lectura iniciada antes de guardar puede traer el listado anterior. */
        await queryClient.cancelQueries({ queryKey: customerPagesKey });
        await queryClient.invalidateQueries({ queryKey: customerPagesKey });
    }

    function close() {
        setSelection(null);
        void refresh();
    }

    function saved() {
        setNotice('Ficha guardada correctamente.');
        close();
    }

    function edit(code: string, name: string) {
        if (!code) {
            setActionError(`No se puede abrir la ficha de ${name}. Actualiza el listado; falta su identificador público.`);
            return;
        }
        setNotice('');
        setSelection(code);
    }

    const error = actionError || (!loading && loadError ? apiErrorMessage(loadError) : '');
    const pageRows = data?.items ?? [];

    if (!canRead)
        return <p role="alert" className="p-6">No tienes permiso para consultar clientes.</p>;

    return (
        <div className="space-y-6 p-4 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div><h1 className="text-2xl font-bold text-slate-800">Gestión de Clientes</h1><p className="text-sm text-slate-500">Fichas de tu sucursal</p></div>
                {canWrite && <button type="button" onClick={() => { setNotice(''); setSelection('new'); }} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white shadow-sm hover:bg-emerald-700"><Plus size={18} />Registrar cliente</button>}
            </div>
            {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-800">{notice}</p>}
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}

            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row">
                <label className="relative flex-1"><Search size={18} className="absolute left-3 top-3 text-slate-400" /><span className="sr-only">Buscar clientes</span><input maxLength={150} value={query} onChange={event => { setQuery(event.target.value); setPage(0); setActionError(''); }} placeholder="Buscar por nombre, documento, teléfono o dirección…" className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-10 pr-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500" /></label>

                <button type="button" aria-label="Actualizar listado" disabled={loading} onClick={() => void refresh()} className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 disabled:opacity-40"><RefreshCw size={18} />Actualizar</button>
            </div>
            {loading ? <p role="status">Cargando clientes…</p> : data && !loadError && <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm text-slate-700">
                        <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            <tr>
                                <th className="px-6 py-3.5">Cliente / Documento</th>
                                <th className="px-6 py-3.5">Contacto</th>
                                <th className="px-6 py-3.5">Dirección</th>
                                <th className="px-6 py-3.5 text-center">Estado</th>
                                {canWrite && <th className="px-6 py-3.5 text-center">Acciones</th>}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                            {pageRows.map(row => <tr key={row.id} className="hover:bg-slate-50/70">
                                <td className="px-6 py-4"><p className="font-semibold text-slate-800">{row.fullName}</p><p className="mt-0.5 font-mono text-xs text-slate-400">{row.documentType}: {row.documentNumber}</p></td>
                                <td className="px-6 py-4 text-slate-600"><p className="flex items-center gap-2 font-mono text-xs">{row.phone?.trim() ? (<><Phone size={14} className="text-slate-400" />{row.phone}</>) : (<span className="text-slate-600">Sin teléfono</span>)}</p></td>
                                <td className="max-w-xs truncate px-6 py-4 text-slate-600" title={row.address ?? undefined}><p className="flex items-center gap-2 font-mono text-xs"><MapPin size={16} className="text-slate-400 flex-shrink-0 mt-0.5" />{row.address || 'Sin dirección'}</p></td>
                                <td className="px-6 py-4 text-center"><span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ${row.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{row.active ? 'Activo' : 'Inactivo'}</span></td>
                                {canWrite && <td className="px-6 py-4 text-center"><button type="button" aria-label={`Editar cliente: ${row.fullName}`} title="Editar cliente" onClick={() => edit(row.customerCode, row.fullName)} className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-emerald-50 hover:text-emerald-600"><Edit size={18} /></button></td>}
                            </tr>)}
                        </tbody>
                    </table>
                </div>
                {!pageRows.length && <p className="p-5 text-slate-500">No hay clientes para este filtro.</p>}
                <ListPagination total={data.totalElements} page={requestedPage} pageSize={PAGE_SIZE} onPageChange={page => { setPage(page); setActionError(''); }} />
            </div>}
            {selection && canWrite && <ModalNuevoCliente key={`${user?.id}:${user?.branchId}:${selection}`} code={selection === 'new' ? null : selection} onClose={close} onSaved={saved} />}
        </div>
    );
}
