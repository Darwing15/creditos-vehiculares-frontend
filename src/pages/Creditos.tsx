import { useEffect, useRef, useState } from 'react';
import { Search, Plus, Filter, Clock, CheckCircle, RefreshCw } from 'lucide-react';
import ModalNuevoCredito from '../components/ModalNuevoCredito';
import ModalAprobarSolicitud from '../components/ModalAprobarSolicitud';
import ModalPropuestaCronograma from '../components/ModalPropuestaCronograma';
import ModalFormalizarCredito from '../components/ModalFormalizarCredito';
import ListPagination from '../components/ListPagination';
import { creditApplicationsApi } from '../api/creditApplicationsApi';
import type {
  ApplicationStatus, CreditApplication,
  CreditApplicationPage, CreditApplicationPageItem
} from '../api/creditApplicationsApi';
import { apiErrorMessage } from '../api/http';
import { useAuthStore } from '../stores/authStore';

/** Etiquetas de presentacion; conserva los codigos del contrato HTTP. 
 * @author DarwinG 
 */
const statusLabels: Record<ApplicationStatus, string> = {
  PENDING: 'Pendiente',
  APPROVED: 'Aprobada',
  REJECTED: 'Rechazada',
  CANCELLED: 'Cancelada',
  EXPIRED: 'Vencida',
};

const statusStyles: Record<ApplicationStatus, string> = {
  APPROVED: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-700 border border-amber-200',
  EXPIRED: 'bg-rose-50 text-rose-700 border border-rose-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border border-slate-200',
  REJECTED: 'bg-red-100 text-red-600 border border-red-200',
};

/**
 * Consulta solicitudes paginadas por sucursal y distingue errores de listados vacios.
 * Descarta respuestas obsoletas y conserva la identidad de la sesion.
 * @author DarwinG
 */
export default function Creditos() {
  const user = useAuthStore(state => state.user);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<{ session: typeof user; code: string } | null>(null);
  const [formalization, setFormalization] = useState<{
    session: typeof user;
    code: string;
    mode: 'formalize' | 'view'
  } | null>(null);
  const [selected, setSelected] = useState<{
    session: typeof user;
    item: CreditApplicationPageItem
  } | null>(null);
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState<ApplicationStatus>('PENDING');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{
    session: typeof user;
    status: ApplicationStatus;
    term: string;
    page: number;
    revision: number;
    data: CreditApplicationPage | null;
    error: string
  } | null>(null);
  const requestVersion = useRef({ version: 0 });
  const canRead = user?.permissions.includes('credit-applications:read') ?? false;
  const canCreate = ['credit-applications:create', 'customers:read', 'vehicles:read']
    .every(permission => user?.permissions.includes(permission));
  const term = search.trim();
  const current = result?.session === user && result.status === status && result.term === term && result.page === page && result.revision === revision ? result : null;
  const loading = current === null;
  const selectedItem = selected?.session === user ? selected.item : null;

  useEffect(() => {
    const tracker = requestVersion.current;
    const version = ++tracker.version;
    const controller = new AbortController();
    async function load() {
      if (!canRead) return;
      try {
        const data = await creditApplicationsApi.searchPage(status, term, page, 10, controller.signal);
        if (controller.signal.aborted || tracker.version !== version || useAuthStore.getState().user !== user) return;
        const lastPage = Math.max(0, data.totalPages - 1);
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setResult({
          session: user,
          status,
          term,
          page,
          revision,
          data,
          error: ''
        });
      } catch (failure) {
        if (!controller.signal.aborted && tracker.version === version && useAuthStore.getState().user === user)
          setResult({
            session: user,
            status,
            term,
            page,
            revision,
            data: null,
            error: apiErrorMessage(failure)
          });
      }
    }
    const timer = window.setTimeout(() => {
      void load();
    }, 300);
    return () => {
      tracker.version++;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [status, term, page, revision, canRead, user]);

  if (!canRead) return <p role="alert" className="p-6">No tienes permiso para consultar solicitudes de crédito.</p>;

  const money = (amount: number, currency: CreditApplication['currency']) =>
    new Intl.NumberFormat('es-PE', { style: 'currency', currency }).format(amount);

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-2xl font-bold">Solicitudes de Crédito</h1>
          <p className="text-slate-500">Evaluación y seguimiento de solicitudes</p></div>
        {canCreate && <button onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-white">
          <Plus size={18} /> Nueva solicitud
        </button>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <Clock className="text-amber-600" /><div><p>Solicitudes en filtro</p>
            <b>{loading ? 'Cargando…' : current?.error ? 'Sin datos' : current?.data?.totalElements ?? 0}</b></div>
        </div>
        <div className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <CheckCircle className="text-emerald-600" /><div><p>Estado consultado</p><b>{statusLabels[status]}</b></div>
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="relative min-w-56 flex-1"><span className="sr-only">Buscar solicitudes</span>
          <Search className="absolute left-3 top-3 text-slate-400" size={18} />
          <input maxLength={150} value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} placeholder="Buscar por cliente, código o vehículo..."
            className="w-full rounded-lg border border-slate-200 py-2.5 pl-10 pr-4" />
        </label>
        <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3">
          <Filter size={16} /><span className="sr-only">Estado de solicitud</span>
          <select value={status} onChange={e => { setStatus(e.target.value as ApplicationStatus); setPage(0); }} className="py-2.5">
            <option value="PENDING">Pendientes</option><option value="APPROVED">Aprobadas</option>
            <option value="REJECTED">Rechazadas</option><option value="CANCELLED">Canceladas</option><option value="EXPIRED">Vencidas</option>
          </select>
        </label>
        <button disabled={loading} onClick={() => setRevision(value => value + 1)} aria-label="Actualizar solicitudes"
          className="rounded-lg border border-slate-200 px-3 disabled:opacity-50"><RefreshCw size={18} /></button>
      </div>
      {current?.error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-700">{current.error}</p>}
      {notice && canRead && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-800">{notice}</p>}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px] text-left" aria-busy={loading}>
            <thead className="border-b border-slate-200 bg-slate-50"><tr>
              {['Código', 'Cliente', 'Vehículo', 'Monto financiado', 'Plazo', 'Estado', 'Acciones'].map(label =>
                <th key={label} className="px-6 py-4 text-sm text-center">
                  {label}
                </th>
              )}
            </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? <tr><td colSpan={7} className="p-8 text-center">Cargando…</td></tr>
                : current?.error ? <tr><td colSpan={7} className="p-8 text-center">No se pudo consultar el listado.</td></tr>
                  : !current?.data?.items.length ? <tr><td colSpan={7} className="p-8 text-center">No hay solicitudes para este filtro.</td></tr>
                    : current.data.items.map(item => {
                      const row = item.application; return <tr key={row.applicationCode}>
                        <td className="px-6 py-4 font-mono text-center">{row.applicationNumber}</td>
                        <td className="px-6 py-4 text-center">{item.customerName ?? `Cliente #${row.customerId}`}</td>
                        <td className="px-6 py-4 text-center">{item.vehicleName ?? `Vehículo #${row.vehicleId}`}</td>
                        <td className="px-6 py-4 text-center">{money(row.financedAmount, row.currency)}
                          <div className="text-xs text-slate-500">Inicial: {money(row.downPayment, row.currency)}</div></td>
                        <td className="px-6 py-4 text-center">{row.installmentCount} meses</td>
                        <td className="px-6 py-4 text-center"><span className={`rounded-full px-3 py-1 text-sm ${statusStyles[row.status]}`}>{statusLabels[row.status]}</span></td>
                        <td className="px-6 py-4 text-center">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
                            {canRead && <button type="button"
                              onClick={() => { setNotice(''); setSelected({ session: user, item }); }}
                              className="rounded-lg border border-emerald-200 px-3 py-2 text-sm text-emerald-700 hover:bg-emerald-50"
                              aria-label={`Revisar solicitud ${row.applicationNumber}`}>Revisar</button>}
                            {row.status === 'APPROVED' && <button type="button" className="ml-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                              onClick={() => setPreview({ session: user, code: row.applicationCode })}
                              aria-label={`Ver propuesta de cronograma ${row.applicationNumber}`}>Propuesta</button>}
                            {row.status === 'APPROVED' && <button type="button" className="ml-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                              onClick={() => setFormalization({ session: user, code: row.applicationCode, mode: 'view' })}>Ver crédito</button>}
                            {row.status === 'APPROVED' && user?.permissions.includes('credit-applications:resolve') && <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                              onClick={() => setFormalization({ session: user, code: row.applicationCode, mode: 'formalize' })}>Formalizar</button>}
                          </div>
                        </td>
                      </tr>;
                    })}
            </tbody>
          </table>
        </div>
        {current?.data && <ListPagination total={current.data.totalElements} page={page} pageSize={10} onPageChange={setPage} />}
      </div>
      <ModalNuevoCredito key={`${user?.id}:${user?.branchId}`} isOpen={open && canCreate} onClose={() => setOpen(false)} onCreated={() => setRevision(value => value + 1)} />
      {preview?.session === user && canRead && <ModalPropuestaCronograma key={`${preview.code}:${user?.id}:${user?.branchId}`}
        applicationCode={preview.code} onClose={() => setPreview(null)} />}
      {formalization?.session === user && canRead && <ModalFormalizarCredito key={`${formalization.code}:${formalization.mode}:${user?.id}`}
        code={formalization.code} mode={formalization.mode} onClose={() => setFormalization(null)} />}
      {selectedItem && canRead && <ModalAprobarSolicitud
        key={`${selectedItem.application.applicationCode}:${user?.id}:${user?.branchId}`}
        applicationCode={selectedItem.application.applicationCode}
        customerNames={selectedItem.customerName ? new Map([[selectedItem.application.customerId, selectedItem.customerName]]) : new Map()}
        vehicleNames={selectedItem.vehicleName ? new Map([[selectedItem.application.vehicleId, selectedItem.vehicleName]]) : new Map()}
        onClose={() => setSelected(null)}
        onApproved={(approved: CreditApplication) => {
          setSelected(null);
          setNotice(`Solicitud ${approved.applicationNumber} aprobada. Puedes consultarla en el filtro Aprobadas.`);
          setRevision(value => value + 1);
        }} />}
    </div>
  );
}
