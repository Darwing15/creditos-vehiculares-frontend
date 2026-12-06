import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
    UserPlus, Search, Shield, Mail, MapPin,
    Edit2, CheckCircle, XCircle, ToggleLeft,
} from 'lucide-react';
import ModalNuevoUsuario from '../components/ModalNuevoUsuario';
import ListPagination from '../components/ListPagination';
import RolesPermisos from '../components/RolesPermisos';
import { apiErrorMessage } from '../api/http';
import { PERMISSIONS, usersApi } from '../api/securityApi';
import type {
    CreateUserRequest, UpdateUserRequest, UserResponse, UserPage, UserFilterOptions,
} from '../api/securityApi';
import { useAuthStore } from '../stores/authStore';

export default function Usuarios() {
    const session = useAuthStore(state => state.user);
    const [params] = useSearchParams();
    const showingRoles = params.get('seccion') === 'roles';
    const administrator = session && PERMISSIONS.every(permission => session.permissions.includes(permission));

    return (
        <div className="space-y-6 p-6">
            {administrator && (
                <nav aria-label="Secciones de Usuarios" className="flex flex-wrap gap-x-5 border-b border-slate-200 text-sm font-medium">
                    {[
                        { label: 'Colaboradores', to: '/usuarios', current: !showingRoles },
                        { label: 'Roles y permisos', to: '/usuarios?seccion=roles', current: showingRoles },
                    ].map(({ label, to, current }) => (
                        <Link key={to} to={to} aria-current={current ? 'page' : undefined}
                            className={`border-b-2 px-2 pb-2 ${current ? 'border-emerald-600 text-emerald-800' : 'border-transparent text-slate-600 hover:text-emerald-800'}`}>
                            {label}
                        </Link>
                    ))}
                </nav>
            )}
            {showingRoles ? (administrator
                ? <RolesPermisos session={session} />
                : <div className="space-y-3">
                    <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">Esta sección requiere permisos de administrador.</p>
                    <Link className="text-sm font-medium text-emerald-800 underline" to="/usuarios">Volver a Colaboradores</Link>
                </div>) : <DirectorioUsuarios />}
        </div>
    );
}

/**
 * Consulta y administra usuarios usando las respuestas reales de seguridad.
 * Consulta paginas y filtros administrativos con la sesion actual.
 * @author DarwinG
 */
function DirectorioUsuarios() {
    const session = useAuthStore((state) => state.user);
    const permissions = session?.permissions;
    const canRead = permissions?.includes('security:users:read') === true;
    const canWrite = permissions?.includes('security:users:write') === true;
    const canCreate = canWrite &&
        permissions?.includes('security:users:assign-role') === true &&
        permissions?.includes('security:roles:read') === true &&
        permissions?.includes('security:branches:read') === true;
    const [result, setResult] = useState<{
        session: typeof session;
        term: string;
        role: string;
        branch: string;
        page: number;
        revision: number;
        data: UserPage | null;
        error: string
    } | null>(null);
    const [options, setOptions] = useState<{
        session: typeof session;
        revision: number;
        data: UserFilterOptions | null;
        error: string
    } | null>(null);
    const lifecycle = useRef({ version: 0 });
    /** Registro seleccionado/setter; null distingue creacion de edicion. */
    const [usuarioEdicion, setUsuarioEdicion] = useState<UserResponse | null>(null);
    /** Estado/setter de una escritura; compartido para deshabilitar acciones mientras se espera. */
    const [saving, setSaving] = useState(false);
    /** Mensaje/setter de consulta o escritura; presentarlo dentro del modal cuando esta abierto. */
    const [error, setError] = useState<string | null>(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [modalSession, setModalSession] = useState<typeof session>(null);
    const modalVisible = modalOpen && modalSession === session;
    const [search, setSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState('');
    const [branchFilter, setBranchFilter] = useState('');

    const [page, setPage] = useState(0);
    const [revision, setRevision] = useState(0);
    const term = search.trim();
    const current = result?.session === session && result.term === term && result.role === roleFilter && result.branch === branchFilter && result.page === page && result.revision === revision ? result : null;
    const loading = current === null;
    const currentOptions = options?.session === session ? options : null;
    const visibleUsers = current?.data?.items ?? [];
    const roleOptions = [...(currentOptions?.data?.roles ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const branchOptions = [...(currentOptions?.data?.branches ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'es'));

    useEffect(() => {
        const controller = new AbortController();
        async function loadOptions() {
            if (!canRead) return;
            try {
                const data = await usersApi.filterOptions(controller.signal);
                if (!controller.signal.aborted && useAuthStore.getState().user === session)
                    setOptions({ session, revision, data, error: '' });
            } catch (cause) {
                if (!controller.signal.aborted && useAuthStore.getState().user === session)
                    setOptions(previous => ({
                        session,
                        revision,
                        data: previous?.session === session ? previous.data : null,
                        error: apiErrorMessage(cause)
                    }));
            }
        }
        void loadOptions();
        return () => controller.abort();
    }, [canRead, session, revision]);

    useEffect(() => {
        const tracker = lifecycle.current;
        const version = ++tracker.version;
        const controller = new AbortController();
        async function load() {
            if (!canRead) return;
            try {
                const data = await usersApi.searchPage(term, roleFilter ? Number(roleFilter) : undefined,
                    branchFilter ? Number(branchFilter) : undefined, page, 10, controller.signal);
                if (controller.signal.aborted || tracker.version !== version || useAuthStore.getState().user !== session)
                    return;
                const lastPage = Math.max(0, data.totalPages - 1);
                if (page > lastPage) {
                    setPage(lastPage);
                    return;
                }
                setResult({ session, term, role: roleFilter, branch: branchFilter, page, revision, data, error: '' });
            } catch (cause) {
                if (!controller.signal.aborted && tracker.version === version && useAuthStore.getState().user === session)
                    setResult({
                        session,
                        term,
                        role: roleFilter,
                        branch: branchFilter,
                        page, revision,
                        data: null,
                        error: apiErrorMessage(cause)
                    });
            }
        }
        const timer = window.setTimeout(() => { void load(); }, 300);
        return () => { tracker.version++; controller.abort(); window.clearTimeout(timer); };
    }, [canRead, session, term, roleFilter, branchFilter, page, revision]);

    /**
     * Alta y edicion usan payloads distintos: la contraseña inicial nunca va en PUT.
     * En fallo, conserva el formulario y muestra el mensaje dentro del modal.
     * @param values Campos administrativos con roleId/branchId numericos, sin contraseña.
     * @param initialPassword Contraseña obligatoria solo en alta; nunca se agrega al PUT.
     * @returns Promesa resuelta despues de actualizar la lista o presentar el error.
     * @remarks Los fallos se guardan en error para conservar el formulario abierto; no se relanzan.
     */
    const guardarUsuario = async (
        values: UpdateUserRequest, initialPassword?: string,
    ): Promise<void> => {
        if (saving) return;
        setSaving(true);
        setError(null);
        try {
            if (usuarioEdicion) {
                await usersApi.update(usuarioEdicion.id, values);
            } else {
                if (!initialPassword) {
                    throw new Error('La contraseña inicial es obligatoria.');
                }
                const request: CreateUserRequest = {
                    ...values,
                    password: initialPassword,
                };
                await usersApi.create(request);
            }
            if (useAuthStore.getState().user !== session)
                return;
            setRevision(value => value + 1);
            setModalOpen(false);
            setUsuarioEdicion(null);
        } catch (cause) {
            if (useAuthStore.getState().user === session)
                setError(apiErrorMessage(cause));
        } finally {
            setSaving(false);
        }
    };

    /**
     * Solicita confirmacion antes de desactivar y actualiza el estado devuelto por el backend.
     * @param user Registro seleccionado; active evita ofrecer de nuevo una desactivación ya reflejada.
     * @returns Promesa resuelta tras actualizar la lista o mostrar un error.
     * @remarks No implementa reactivacion ni autoriza la accion: eso corresponde al servidor.
     */
    const desactivarUsuario = async (user: UserResponse): Promise<void> => {
        if (saving || !user.active) return;
        if (!window.confirm('¿Desactivar a ' + user.fullName + '?')) return;
        setSaving(true);
        setError(null);
        try {
            await usersApi.deactivate(user.id);
            if (useAuthStore.getState().user === session)
                setRevision(value => value + 1);
        } catch (cause) {
            if (useAuthStore.getState().user === session)
                setError(apiErrorMessage(cause));
        } finally {
            setSaving(false);
        }
    };

    const abrirModalNuevo = () => {
        setError(null);
        setUsuarioEdicion(null);
        setModalSession(session);
        setModalOpen(true);
    };

    const abrirModalEditar = (user: UserResponse) => {
        setError(null);
        setUsuarioEdicion(user);
        setModalSession(session);
        setModalOpen(true);
    };

    const cerrarModal = () => {
        if (saving) return;
        setModalOpen(false);
        setUsuarioEdicion(null);
        setError(null);
    };

    return (
        <div className="space-y-6">
            <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                    <h1 className="text-2xl font-bold text-slate-800">Control de usuarios y permisos</h1>
                    <p className="text-slate-500">Administra personal, roles y sucursales.</p>
                </div>
                {canCreate && (
                    <button
                        type="button"
                        onClick={abrirModalNuevo}
                        disabled={saving}
                        className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white disabled:opacity-50"
                    >
                        <UserPlus size={18} /> Registrar usuario
                    </button>
                )}
            </header>

            {!modalVisible && (current?.error || currentOptions?.error) && (
                <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
                    {current?.error || `No se pudieron cargar los filtros: ${currentOptions?.error}`}
                </p>
            )}
            {!modalVisible && error && (
                <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
                    {error}
                </p>
            )}
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row">
                <label className="relative flex-1">
                    <span className="sr-only">Buscar usuarios</span>
                    <Search className="absolute left-3 top-2.5 text-slate-400" size={18} />
                    <input
                        type="search"
                        maxLength={150}
                        value={search}
                        onChange={(event) => { setSearch(event.target.value); setPage(0); }}
                        placeholder="Buscar por nombre, correo o rol"
                        className="w-full rounded-lg border border-slate-200 py-1.5 pl-9 pr-4 text-sm"
                    />
                </label>
                <label>
                    <span className="sr-only">Filtrar por sucursal</span>
                    <select
                        value={branchFilter}
                        onChange={(event) => { setBranchFilter(event.target.value); setPage(0); }}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                    >
                        <option value="">Todas las sucursales</option>
                        {branchFilter && !branchOptions.some(option => String(option.id) === branchFilter) && <option value={branchFilter}>Sucursal #{branchFilter} (sin usuarios)</option>}
                        {branchOptions.map(({ id, name }) => (
                            <option key={id} value={id}>{name}</option>
                        ))}
                    </select>
                </label>
                <label>
                    <span className="sr-only">Filtrar por rol</span>
                    <select
                        value={roleFilter}
                        onChange={(event) => { setRoleFilter(event.target.value); setPage(0); }}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                    >
                        <option value="">Todos los roles</option>
                        {roleFilter && !roleOptions.some(option => String(option.id) === roleFilter) && <option value={roleFilter}>Rol #{roleFilter} (sin usuarios)</option>}
                        {roleOptions.map(({ id, name }) => (
                            <option key={id} value={id}>{name}</option>
                        ))}
                    </select>
                </label>
                <button type="button" disabled={loading || saving} onClick={() => setRevision(value => value + 1)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm disabled:opacity-50">Actualizar</button>
            </div>

            {loading ? (
                <p role="status">Cargando usuarios…</p>
            ) : current?.data && (
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full border-collapse text-left text-sm">
                        <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase text-slate-500">
                            <tr>
                                <th className="px-6 py-3">Colaborador</th>
                                <th className="px-6 py-3">Rol</th>
                                <th className="px-6 py-3">Sucursal</th>
                                <th className="px-6 py-3">Estado</th>
                                <th className="px-6 py-3 text-center">Acciones</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {visibleUsers.map((user) => (
                                <tr key={user.id} className="hover:bg-slate-50">
                                    <td className="px-6 py-4">
                                        <strong>{user.fullName}</strong>
                                        <span className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                                            <Mail size={12} /> {user.email}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4">
                                        <span className="flex items-center gap-1">
                                            <Shield size={14} /> {user.roleName}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4">
                                        <span className="flex items-center gap-1">
                                            <MapPin size={14} /> {user.branchName}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4">
                                        <span className="flex items-center gap-1">
                                            {user.active
                                                ? <CheckCircle size={14} className="text-emerald-600" />
                                                : <XCircle size={14} className="text-rose-600" />}
                                            {user.active ? 'Activo' : 'Inactivo'}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4">
                                        <div className="flex justify-center gap-2">
                                            {canWrite && (
                                                <>
                                                    <button
                                                        type="button"
                                                        onClick={() => abrirModalEditar(user)}
                                                        disabled={saving || !user.active}
                                                        title="Editar usuario"
                                                        aria-label={'Editar a ' + user.fullName}
                                                        className="rounded-md p-1.5 text-slate-500 hover:text-indigo-600 disabled:opacity-50"
                                                    >
                                                        <Edit2 size={16} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => void desactivarUsuario(user)}
                                                        disabled={saving || !user.active}
                                                        title="Desactivar usuario"
                                                        aria-label={'Desactivar a ' + user.fullName}
                                                        className="rounded-md p-1.5 text-slate-500 hover:text-amber-600 disabled:opacity-50"
                                                    >
                                                        <ToggleLeft size={16} />
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {visibleUsers.length === 0 && (
                                <tr>
                                    <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                                        No hay usuarios para los filtros seleccionados.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                    <ListPagination total={current.data.totalElements} page={page} pageSize={10} onPageChange={setPage} />
                </div>
            )}

            {modalVisible && <ModalNuevoUsuario
                key={usuarioEdicion?.id ?? 'new'}
                isOpen={modalOpen}
                onClose={cerrarModal}
                usuario={usuarioEdicion}
                saving={saving}
                error={error}
                onSave={guardarUsuario}
            />}
        </div>
    );
}
