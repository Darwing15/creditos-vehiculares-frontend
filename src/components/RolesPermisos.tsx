import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import axios from 'axios';
import { Plus } from 'lucide-react';
import { apiErrorMessage } from '../api/http';
import { rolesApi } from '../api/securityApi';
import type { AuthUser, Permission, RoleResponse } from '../api/securityApi';
import { useAuthStore } from '../stores/authStore';
import { uppercaseUncontrolled } from '../utils/uppercase';

const permissionLabels: Record<Permission, string> = {
    'security:users:read': 'Consultar usuarios',
    'security:users:write': 'Crear, editar y desactivar usuarios',
    'security:users:assign-role': 'Asignar roles a usuarios',
    'security:roles:read': 'Consultar el catálogo de roles',
    'security:roles:write': 'Crear, editar y desactivar roles',
    'security:roles:manage-permissions': 'Modificar los permisos de un rol',
    'security:branches:read': 'Consultar sucursales',
    'security:branches:write': 'Crear, editar y desactivar sucursales',
    'customers:read': 'Consultar clientes',
    'customers:write': 'Registrar y editar clientes',
    'vehicles:read': 'Consultar inventario',
    'vehicles:write': 'Registrar y editar vehículos',
    'credit-applications:read': 'Consultar solicitudes de crédito',
    'credit-applications:create': 'Simular y registrar solicitudes de crédito',
    'credit-applications:resolve': 'Resolver solicitudes de crédito',
    'cash:read': 'Consultar caja',
    'cash:write': 'Abrir, operar y cerrar caja',
    'payments:read': 'Consultar cobranza',
    'payments:write': 'Registrar pagos de cuotas',
    'settings:read': 'Consultar configuración global',
    'settings:write': 'Editar configuración global',
};

const inputClass = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-emerald-600';
const primaryClass = 'rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50';
const secondaryClass = 'rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';

type Result<T> = { session: AuthUser; revision: number } & (
    { data: T; error?: never } | { error: string; data?: never }
);

export default function RolesPermisos({ session }: { session: AuthUser }) {
    const [selection, setSelection] = useState<number | 'new' | null>(null);
    const [revision, setRevision] = useState(0);
    const [listResult, setListResult] = useState<Result<{ roles: RoleResponse[]; catalog: string[] }> | null>(null);
    const [permissionsResult, setPermissionsResult] = useState<(Result<string[]> & { roleId: number }) | null>(null);
    const [notice, setNotice] = useState<{ session: AuthUser; text: string; error?: boolean } | null>(null);
    const [saving, setSaving] = useState(false);
    const writing = useRef(false);

    const list = listResult?.session === session && listResult.revision === revision ? listResult : null;
    const role = list?.data?.roles.find(item => item.id === selection);
    const roleId = role?.id;
    const grants = permissionsResult?.session === session && permissionsResult.revision === revision
        && permissionsResult.roleId === roleId ? permissionsResult : null;
    const message = notice?.session === session ? notice : null;

    useEffect(() => {
        const controller = new AbortController();
        async function load() {
            try {
                const [roles, catalog] = await Promise.all([
                    rolesApi.list(controller.signal),
                    rolesApi.permissionCatalog(controller.signal),
                ]);
                if (!controller.signal.aborted && useAuthStore.getState().user === session)
                    setListResult({ session, revision, data: { roles, catalog } });
            } catch (failure) {
                if (!controller.signal.aborted && useAuthStore.getState().user === session)
                    setListResult({ session, revision, error: apiErrorMessage(failure) });
            }
        }
        void load();
        return () => controller.abort();
    }, [session, revision]);

    useEffect(() => {
        if (roleId === undefined) return;
        const controller = new AbortController();
        async function load(id: number) {
            try {
                const data = await rolesApi.getPermissions(id, controller.signal);
                if (!controller.signal.aborted && useAuthStore.getState().user === session)
                    setPermissionsResult({ session, revision, roleId: id, data });
            } catch (failure) {
                if (!controller.signal.aborted && useAuthStore.getState().user === session)
                    setPermissionsResult({ session, revision, roleId: id, error: apiErrorMessage(failure) });
            }
        }
        void load(roleId);
        return () => controller.abort();
    }, [roleId, session, revision]);

    function reload() {
        setRevision(value => value + 1);
    }

    function choose(next: typeof selection) {
        if (writing.current || next === selection) return;
        setPermissionsResult(null);
        setSelection(next);
        setNotice(null);
    }

    async function write<T>(operation: () => Promise<T>, done: (result: T) => void, reconcileSession = false) {
        if (writing.current || useAuthStore.getState().user !== session) return;
        writing.current = true;
        setSaving(true);
        setNotice(null);
        try {
            const result = await operation();
            if (useAuthStore.getState().user !== session) return;
            done(result);
            if (reconcileSession) await revalidateSession();
        } catch (failure) {
            if (useAuthStore.getState().user !== session) return;
            const response = axios.isAxiosError(failure) ? failure.response : undefined;
            const uncertain = !response || response.status === 408 || response.status >= 500;
            setNotice({
                session, error: true, text: uncertain
                    ? 'No se pudo confirmar el cambio. Revisa los datos actualizados antes de volver a guardar.'
                    : apiErrorMessage(failure)
            });
            if (uncertain || response?.status === 404) reload();
            if (uncertain && reconcileSession) await revalidateSession();
        } finally {
            writing.current = false;
            setSaving(false);
        }
    }

    async function revalidateSession() {
        try {
            await useAuthStore.getState().revalidate();
        } catch {
            // La edicion del propio rol puede haber cambiado el acceso a la seccion.
            if (useAuthStore.getState().user === session) useAuthStore.getState().logoutLocal();
        }
    }

    function saveRole(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const name = String(form.get('name') ?? '').trim();
        if (!name || name.length > 100) {
            setNotice({ session, error: true, text: 'Ingresa un nombre de rol de hasta 100 caracteres.' });
            return;
        }
        const payload = { name, description: String(form.get('description') ?? '').trim() || null };
        void write(() => role ? rolesApi.update(role.id, payload) : rolesApi.create(payload), saved => {
            setSelection(saved.id);
            setNotice({ session, text: role ? 'Datos del rol actualizados.' : 'Rol creado. Configura sus permisos antes de asignarlo.' });
            reload();
        });
    }

    function savePermissions(event: FormEvent<HTMLFormElement>, id: number) {
        event.preventDefault();
        if (!grants?.data) return;
        const permissions = new FormData(event.currentTarget).getAll('permissions').map(String);
        const ownAccessMayChange = id === session.roleId && list?.data?.catalog.some(permission => !permissions.includes(permission));
        void write(() => rolesApi.setPermissions(id, permissions), data => {
            setPermissionsResult({ session, revision, roleId: id, data });
            setNotice({ session, text: 'Permisos guardados.' });
        }, ownAccessMayChange);
    }

    function deactivate(item: RoleResponse) {
        if (!window.confirm(`¿Desactivar el rol «${item.name}»?`)) return;
        void write(() => rolesApi.deactivate(item.id), () => {
            setSelection(null);
            setNotice({ session, text: 'Rol desactivado.' });
            reload();
        });
    }

    return (
        <section aria-labelledby="roles-title" className="space-y-5">
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 id="roles-title" className="text-2xl font-bold text-slate-800">Roles y permisos</h1>
                    <p className="text-slate-500">Configura qué operaciones puede realizar cada rol.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={!list || saving} onClick={() => { setNotice(null); reload(); }} className={secondaryClass}>Actualizar roles</button>
                    <button type="button" disabled={!list?.data || saving} onClick={() => choose('new')} className={`${primaryClass} inline-flex items-center gap-1.5`}>
                        <Plus size={16} aria-hidden="true" /> Crear rol
                    </button>
                </div>
            </header>

            {message && <p role={message.error ? 'alert' : 'status'} className={`rounded-lg p-3 text-sm ${message.error ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>{message.text}</p>}
            {saving && <p role="status" className="text-sm text-slate-600">Guardando cambios…</p>}
            {!list && <p role="status" className="text-sm text-slate-600">Cargando roles…</p>}
            {list?.error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{list.error}</p>}

            {list?.data && <div className="grid items-start gap-5 lg:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)]">
                <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
                    <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-slate-800">Roles disponibles</h2>
                    {list.data.roles.length === 0 && <p className="p-4 text-sm text-slate-600">No hay roles registrados.</p>}
                    <ul className="divide-y divide-slate-100">
                        {[...list.data.roles].sort((a, b) => a.name.localeCompare(b.name, 'es')).map(item => (
                            <li key={item.id}>
                                <button type="button" disabled={saving} aria-pressed={selection === item.id} onClick={() => choose(item.id)}
                                    className="w-full break-words px-4 py-3 text-left text-sm font-medium text-slate-800 hover:bg-slate-50 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-900 disabled:opacity-60">
                                    {item.name}
                                    {item.description && <span className="mt-0.5 block text-xs font-normal text-slate-600">{item.description}</span>}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>

                {role || selection === 'new' ? <div className="min-w-0 space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                    <form key={`${selection}:${revision}`} onSubmit={saveRole} className="space-y-3">
                        <h2 className="break-words font-semibold text-slate-800">{role ? `Datos de ${role.name}` : 'Registrar rol'}</h2>
                        <fieldset disabled={saving} className="grid gap-3 disabled:opacity-60">
                            <label className="space-y-1 text-sm font-medium text-slate-700">
                                <span className="block">Nombre del rol</span>
                                <input name="name" required maxLength={100} defaultValue={role?.name ?? ''} autoCapitalize="characters"
                                    onInput={uppercaseUncontrolled} onCompositionEnd={uppercaseUncontrolled} className={inputClass} />
                            </label>
                            <label className="space-y-1 text-sm font-medium text-slate-700">
                                <span className="block">Descripción</span>
                                <textarea name="description" rows={2} maxLength={255} defaultValue={role?.description ?? ''} className={inputClass} />
                            </label>
                        </fieldset>
                        <div className="flex flex-wrap justify-end gap-2">
                            {role ? <button type="button" disabled={saving} onClick={() => deactivate(role)}
                                className="rounded-lg border border-rose-200 px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50">Desactivar rol</button>
                                : <button type="button" disabled={saving} onClick={() => choose(null)} className={secondaryClass}>Cancelar</button>}
                            <button type="submit" disabled={saving} className={primaryClass}>{role ? 'Guardar datos' : 'Guardar rol'}</button>
                        </div>
                    </form>

                    {role && <div className="space-y-3 border-t border-slate-200 pt-5">
                        <h2 className="font-semibold text-slate-800">Permisos del rol</h2>
                        <p className="text-sm text-slate-600">Los cambios se aplican a todos los usuarios del rol. Un rol con todos los permisos obtiene acceso de administrador.</p>
                        {!grants && <p role="status" className="text-sm text-slate-600">Cargando permisos…</p>}
                        {grants?.error && <p role="alert" className="text-sm text-rose-800">{grants.error}</p>}
                        {grants?.data && (
                            <form key={`${role.id}:${revision}:${grants.data.slice().sort().join(',')}`} onSubmit={event => savePermissions(event, role.id)} className="space-y-3">
                                <fieldset disabled={saving} className="grid gap-2 sm:grid-cols-2 disabled:opacity-60">
                                    <legend className="sr-only">Seleccionar permisos</legend>
                                    {list.data.catalog.map(permission => (
                                        <label key={permission} className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700">
                                            <input type="checkbox" name="permissions" value={permission} defaultChecked={grants.data.includes(permission)} className="mt-1 accent-emerald-600" />
                                            <span>{Object.hasOwn(permissionLabels, permission) ? permissionLabels[permission as Permission] : permission}</span>
                                        </label>
                                    ))}
                                </fieldset>
                                <div className="flex justify-end">
                                    <button type="submit" disabled={saving} className={primaryClass}>Guardar permisos</button>
                                </div>
                            </form>
                        )}
                    </div>}
                </div> : <p className="rounded-xl border border-dashed border-slate-200 p-5 text-sm text-slate-600">Selecciona un rol para editar sus datos y permisos.</p>}
            </div>}
        </section>
    );
}
