/** 
 * Listado real de la sucursal con permisos por capacidad. 
 * @author DarwinG 
 */
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit, Plus, RefreshCw, Search, Box, CircleCheck, Clock, ShieldCheck } from 'lucide-react';
import { vehicleApi } from '../api/vehicleApi';
import type { VehicleOption } from '../api/catalogApi';
import { apiErrorMessage } from '../api/http';
import { useAuthStore } from '../stores/authStore';
import ModalNuevoVehiculo from '../components/ModalNuevoVehiculo';
import ListPagination from '../components/ListPagination';
import { formatAmount } from '../utils/amounts';

const statusLabels = {
  AVAILABLE: 'Disponible',
  RESERVED: 'Reservado',
  SOLD: 'Vendido'
};

const statusStyles = {
  AVAILABLE: 'border-emerald-200 bg-emerald-100 border text-emerald-700',
  RESERVED: 'border-amber-200 bg-amber-50 border text-amber-700',
  SOLD: 'border-slate-200 bg-slate-100 border text-slate-600',
};

const PAGE_SIZE = 10;
const inventoryQueryOptions = {
  /** Creditos puede cambiar la disponibilidad mientras el operador esta en otro modulo. */
  staleTime: 0,
  networkMode: 'always',
  retry: false,
  refetchOnWindowFocus: false,
} as const;

export default function Inventario() {
  const user = useAuthStore(state => state.user);
  const queryClient = useQueryClient();
  const canRead = user?.permissions.includes('vehicles:read') ?? false;
  const canWrite = user?.permissions.includes('vehicles:write') ?? false;
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [debouncedTerm, setDebouncedTerm] = useState('');
  const [requestedPage, setPage] = useState(0);
  const [status, setStatus] = useState<VehicleOption['status'] | ''>('');
  const [brand, setBrand] = useState('');
  const [selection, setSelection] = useState<string | null>(null);
  const term = query.trim();
  const waitingForSearch = term !== debouncedTerm;
  const inventoryKey = ['vehicles', user?.id, user?.branchId] as const;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedTerm(term), 300);
    return () => window.clearTimeout(timer);
  }, [term]);

  const overview = useQuery({
    ...inventoryQueryOptions,
    queryKey: [...inventoryKey, 'overview'],
    queryFn: ({ signal }) => vehicleApi.overview(signal),
    enabled: canRead,
  });
  const { data, error: loadError, isPending, isFetching } = useQuery({
    ...inventoryQueryOptions,
    queryKey: [...inventoryKey, 'page', term, status, brand, requestedPage, PAGE_SIZE],
    queryFn: ({ signal }) => vehicleApi.searchPage(term, status, brand, requestedPage, PAGE_SIZE, signal),
    enabled: canRead && !waitingForSearch,
  });

  const loading = waitingForSearch || isPending || isFetching;
  const lastPage = data ? Math.max(0, data.totalPages - 1) : requestedPage;
  if (canRead && !loading && !loadError && requestedPage > lastPage) {
    setPage(lastPage);
  }

  async function refresh() {
    setActionError('');
    /** Descarta lecturas iniciadas antes de que se guardara la ficha. */
    await queryClient.cancelQueries({ queryKey: inventoryKey });
    await queryClient.invalidateQueries({ queryKey: inventoryKey });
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
  const summaryError = !overview.isFetching && overview.error ? apiErrorMessage(overview.error) : '';
  const summary = !overview.isFetching && !overview.error ? overview.data : undefined;
  const brands = [...(summary?.brands ?? [])];
  if (brand && !brands.includes(brand)) brands.push(brand);
  brands.sort((a, b) => a.localeCompare(b, 'es'));
  const pageRows = data?.items ?? [];

  if (!canRead)
    return <p role="alert" className="p-6">No tienes permiso para consultar vehículos.</p>;

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div><h1 className="text-2xl font-bold text-slate-800">Inventario de Vehículos</h1><p className="text-sm text-slate-500">Fichas de tu sucursal</p></div>
        {canWrite && <button type="button" onClick={() => { setNotice(''); setSelection('new'); }} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white shadow-sm hover:bg-emerald-700"><Plus size={18} />Registrar vehículo</button>}
      </div>
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-800">{notice}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
      {summaryError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">No se pudo cargar el resumen de inventario. {summaryError}</p>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><span className="rounded-lg bg-blue-50 p-3 text-blue-600"><Box size={24} /></span><div><p className="text-sm text-slate-500">Total Unidades</p><p className="text-2xl font-bold text-slate-800">{summary?.total ?? '—'}</p></div></div>
        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><span className="rounded-lg bg-emerald-50 p-3 text-emerald-600"><CircleCheck size={24} /></span><div><p className="text-sm text-slate-500">Disponibles</p><p className="text-2xl font-bold text-slate-800">{summary?.available ?? '—'}</p></div></div>
        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><span className="rounded-lg bg-amber-50 p-3 text-amber-600"><Clock size={24} /></span><div><p className="text-sm text-slate-500">Reservadas</p><p className="text-2xl font-bold text-slate-800">{summary?.reserved ?? '—'}</p></div></div>
      </div>
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row">
        <label className="relative flex-1"><Search size={18} className="absolute left-3 top-3 text-slate-400" /><span className="sr-only">Buscar vehículos</span><input maxLength={150} value={query} onChange={event => { setQuery(event.target.value); setPage(0); setActionError(''); }} placeholder="Buscar por marca, modelo, chasis o motor…" className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-10 pr-3 text-sm outline-none focus:ring-2 focus:ring-emerald-500" /></label>
        <select aria-label="Filtrar por marca" value={brand} onChange={event => { setBrand(event.target.value); setPage(0); setActionError(''); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600">
          <option value="">Todas las marcas</option>{brands.map(value => <option key={value}>{value}</option>)}
        </select>
        <select aria-label="Filtrar por estado" value={status} onChange={event => { setStatus(event.target.value as VehicleOption['status'] | ''); setPage(0); setActionError(''); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600">
          <option value="">Todos los estados</option><option value="AVAILABLE">Disponibles</option><option value="RESERVED">Reservados</option><option value="SOLD">Vendidos</option>
        </select>
        <button type="button" aria-label="Actualizar listado" disabled={loading} onClick={() => void refresh()} className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-600 disabled:opacity-40"><RefreshCw size={18} />Actualizar</button>
      </div>
      {loading ? <p role="status">Cargando vehículos…</p> : data && !loadError && <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-700">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-6 py-3.5">Unidad</th>
                <th className="px-6 py-3.5">Modelo</th>
                <th className="px-6 py-3.5">Identificadores (VIN / Motor)</th>
                <th className="px-6 py-3.5">Precio ref.</th>
                <th className="px-6 py-3.5 text-center">Estado</th>
                {canWrite && <th className="px-6 py-3.5 text-center">Acciones</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">{pageRows.map(row => <tr key={row.id} className="hover:bg-slate-50/70">
              <td className="px-6 py-4"><p className="font-semibold text-slate-800">{row.vehicleType}</p><p className="mt-0.5 text-xs text-slate-400">{row.brand}</p></td>
              <td className="px-6 py-4"><p>{row.model}</p><p className="mt-0.5 text-xs text-slate-400">{row.manufacturingYear} · {row.color}</p></td>
              <td className="px-6 py-4"><p className="flex items-center gap-2 font-mono text-xs"><ShieldCheck size={14} className="shrink-0 text-slate-400" />{row.chassisNumber || 'Sin chasis'}</p><p className="mt-1 font-mono text-xs text-slate-400">Motor: {row.engineNumber || 'Sin motor'}</p></td>
              <td className="whitespace-nowrap px-6 py-4 font-semibold text-slate-800">{formatAmount(row.referencePrice)}</td>
              <td className="px-6 py-4 text-center"><span className={`inline-flex items-center rounded-full border px-3 py-0.5 text-xs font-medium ${statusStyles[row.status]}`}>{statusLabels[row.status]}</span></td>
              {canWrite && <td className="px-6 py-4 text-center">{row.status === 'AVAILABLE' && <button type="button" aria-label={`Editar vehículo: ${row.brand} ${row.model}`} title="Editar vehículo" onClick={() => edit(row.vehicleCode, `${row.brand} ${row.model}`)} className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-emerald-50 hover:text-emerald-600"><Edit size={18} /></button>}</td>}
            </tr>)}
            </tbody>
          </table>
        </div>
        {!pageRows.length && <p className="p-5 text-slate-500">No hay vehículos para este filtro.</p>}
        <ListPagination total={data.totalElements} page={requestedPage} pageSize={PAGE_SIZE} onPageChange={page => { setPage(page); setActionError(''); }} />
      </div>}
      {selection && canWrite && <ModalNuevoVehiculo key={`${user?.id}:${user?.branchId}:${selection}`} code={selection === 'new' ? null : selection} onClose={close} onSaved={saved} />}
    </div>
  );
}
