import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { CheckCircle, Edit3, Mail, MapPin, Phone, Plus, Search, User, XCircle } from 'lucide-react';
import { apiErrorMessage } from '../api/http';
import { branchesApi, usersApi } from '../api/securityApi';
import type { AuthUser, BranchResponse, UserResponse } from '../api/securityApi';
import ModalNuevaSucursal from '../components/ModalNuevaSucursal';
import { useAuthStore } from '../stores/authStore';

type BranchUser = Pick<UserResponse, 'id' | 'fullName' | 'branchId' | 'active'>;
type LoadResult<T> = { session: AuthUser; revision: number } & (
    { data: T; error?: never } | { data?: never; error: string }
);

function searchText(value: string) {
    return value.trim().toLocaleLowerCase('es').normalize('NFD').replace(/\p{Mark}/gu, '');
}

export default function Sucursales() {
    const session = useAuthStore(state => state.user);
    const canWrite = session?.permissions.includes('security:branches:write') === true;
    const canReadUsers = session?.permissions.includes('security:users:read') === true;
    const [branchResult, setBranchResult] = useState<LoadResult<BranchResponse[]> | null>(null);
    const [staffResult, setStaffResult] = useState<LoadResult<BranchUser[]> | null>(null);
    const [revision, setRevision] = useState(0);
    const [search, setSearch] = useState('');
    const [dialog, setDialog] = useState<{ session: AuthUser; branch: BranchResponse | null } | null>(null);
    const [notice, setNotice] = useState<{ session: AuthUser; text: string; error: boolean } | null>(null);
    const deactivating = useRef(false);
    const [busy, setBusy] = useState(false);

    const current = branchResult?.session === session && branchResult.revision === revision ? branchResult : null;
    const catalog = canReadUsers && staffResult?.session === session && staffResult.revision === revision ? staffResult : null;
    const currentDialog = dialog?.session === session && canWrite ? dialog : null;
    const currentNotice = notice?.session === session ? notice : null;
    const staffById = new Map(catalog?.data?.map(user => [user.id, user]));
    const term = searchText(search);
    const visible = current?.data?.filter(branch => [branch.name, branch.code, branch.address]
        .some(value => searchText(value).includes(term)));

    useEffect(() => {
        if (!session) return;
        const request = { session, revision };
        const controller = new AbortController();
        const isCurrent = () => !controller.signal.aborted && useAuthStore.getState().user === session;

        void branchesApi.list(controller.signal).then(data => {
            if (isCurrent()) {
                data.sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id - b.id);
                setBranchResult({ ...request, data });
            }
        }).catch(failure => {
            if (isCurrent()) setBranchResult({ ...request, error: apiErrorMessage(failure) });
        });

        if (canReadUsers) {
            void usersApi.list(controller.signal).then(users => {
                if (isCurrent()) {
                    const data = users.map(({ id, branchId, fullName, active }) => ({ id, branchId, fullName, active }));
                    setStaffResult({ ...request, data });
                }
            }).catch(failure => {
                if (isCurrent()) setStaffResult({ ...request, error: apiErrorMessage(failure) });
            });
        }

        return () => controller.abort();
    }, [session, revision, canReadUsers]);

    function refresh() {
        setRevision(value => value + 1);
    }

    function open(branch: BranchResponse | null) {
        if (!session || !canWrite || deactivating.current || !current?.data) return;
        setNotice(null);
        setDialog({ session, branch });
    }

    async function deactivate(branch: BranchResponse) {
        if (!session || !canWrite || deactivating.current || !branch.active || useAuthStore.getState().user !== session) return;
        if (!window.confirm(`¿Desactivar la sucursal «${branch.name}»?`)) return;

        deactivating.current = true;
        setBusy(true);
        setNotice(null);
        try {
            await branchesApi.deactivate(branch.id);
            if (useAuthStore.getState().user !== session) return;
            setNotice({ session, text: 'Sucursal desactivada.', error: false });
            refresh();
        } catch (failure) {
            if (useAuthStore.getState().user !== session) return;
            const response = axios.isAxiosError(failure) ? failure.response : undefined;
            const uncertain = !response || response.status === 408 || response.status >= 500;
            setNotice({
                session, error: true, text: uncertain
                    ? 'No se pudo confirmar la desactivación. Revisa el estado en el listado actualizado.'
                    : apiErrorMessage(failure)
            });
            if (uncertain) refresh();
        } finally {
            deactivating.current = false;
            setBusy(false);
        }
    }

    return (
        <section className="space-y-6 p-6">
            <header className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <h1 className="text-2xl font-bold text-slate-800">Estructura Organizacional (Sucursales)</h1>
                    <p className="text-slate-500">Consulta las sedes, sus datos de contacto y su estado operativo.</p>
                </div>
                {canWrite && <button type="button" onClick={() => open(null)} disabled={busy || !current?.data}
                    className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50">
                    <Plus size={18} /> Agregar sucursal
                </button>}
            </header>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <label className="relative w-full max-w-md">
                    <span className="sr-only">Buscar sucursales</span>
                    <Search aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                    <input type="search" value={search} onChange={event => setSearch(event.target.value)}
                        placeholder="Buscar por nombre, código o dirección…"
                        className="w-full rounded-lg border border-slate-200 py-1.5 pl-9 pr-3 text-sm focus:outline-emerald-600" />
                </label>
                <button type="button" onClick={() => { setNotice(null); refresh(); }} disabled={busy || !current}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Actualizar listado</button>
            </div>

            {currentNotice && <p role={currentNotice.error ? 'alert' : 'status'}
                className={`rounded-lg p-3 text-sm ${currentNotice.error ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>{currentNotice.text}</p>}
            {!current && <p role="status" className="text-sm text-slate-600">Cargando sucursales…</p>}
            {current?.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{current.error}</p>}
            {current?.data?.length === 0 && <p className="text-sm text-slate-600">Aún no hay sucursales registradas.</p>}
            {!!current?.data?.length && visible?.length === 0 && <p className="text-sm text-slate-600">No se encontraron sucursales para esa búsqueda.</p>}

            {!!visible?.length && <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {visible.map(branch => {
                    const staffMember = branch.managerId === null ? undefined : staffById.get(branch.managerId);
                    const manager = staffMember?.branchId === branch.id ? staffMember.fullName
                        : branch.managerId === null ? 'Sin asignar' : `Usuario #${branch.managerId}`;

                    return (
                        <article key={branch.id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                            <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/50 p-5">
                                <div className="min-w-0 space-y-1">
                                    <span className="inline-block max-w-full break-words rounded bg-slate-200 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">{branch.code}</span>
                                    <h2 className="break-words font-bold text-slate-800">{branch.name}</h2>
                                </div>
                                <span className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${branch.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>
                                    {branch.active ? <CheckCircle size={12} aria-hidden="true" /> : <XCircle size={12} aria-hidden="true" />}
                                    {branch.active ? 'Operando' : 'Inactiva'}
                                </span>
                            </div>

                            <div className="flex-1 space-y-3 p-5 text-sm text-slate-700">
                                <p className="flex items-start gap-2.5"><MapPin size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-400" />
                                    <span className="min-w-0 break-words">{branch.address}</span></p>
                                {branch.phone && <p className="flex items-center gap-2.5"><Phone size={16} aria-hidden="true" className="shrink-0 text-slate-400" />
                                    <span className="min-w-0 break-words">{branch.phone}</span></p>}
                                {branch.email && <p className="flex items-center gap-2.5"><Mail size={16} aria-hidden="true" className="shrink-0 text-slate-400" />
                                    <span className="min-w-0 break-words">{branch.email}</span></p>}
                                <p className="flex items-center gap-2.5"><User size={16} aria-hidden="true" className="shrink-0 text-slate-400" />
                                    <span className="min-w-0 break-words">Responsable: {manager}</span></p>
                            </div>

                            {canWrite && <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5">
                                {branch.active && <button type="button" disabled={busy} onClick={() => void deactivate(branch)}
                                    className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">Desactivar</button>}
                                <button type="button" disabled={busy} onClick={() => open(branch)}
                                    className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">
                                    <Edit3 size={13} aria-hidden="true" /> Configurar sede
                                </button>
                            </footer>}
                        </article>
                    );
                })}
            </div>}

            {currentDialog && <ModalNuevaSucursal session={currentDialog.session} branch={currentDialog.branch}
                staff={catalog?.data} staffLoading={canReadUsers && !catalog}
                onClose={needsRefresh => { setDialog(null); if (needsRefresh) refresh(); }}
                onSaved={message => { setDialog(null); setNotice({ session: currentDialog.session, text: message, error: false }); refresh(); }} />}
        </section>
    );
}
