import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import axios from 'axios';
import { X } from 'lucide-react';
import { apiErrorMessage } from '../api/http';
import { branchesApi } from '../api/securityApi';
import type { AuthUser, BranchResponse, UpdateBranchRequest, UserResponse } from '../api/securityApi';
import { useAuthStore } from '../stores/authStore';
import { uppercaseUncontrolled } from '../utils/uppercase';

type BranchUser = Pick<UserResponse, 'id' | 'fullName' | 'branchId' | 'active'>;

interface Props {
    session: AuthUser;
    branch: BranchResponse | null;
    staff: readonly BranchUser[] | undefined;
    staffLoading: boolean;
    onClose: (refresh: boolean) => void;
    onSaved: (message: string) => void;
}

const inputStyle = 'w-full rounded-lg border border-slate-200 px-3 py-2 read-only:bg-slate-100 focus:outline-emerald-600';
const fields = [
    { name: 'code', label: 'Código de sucursal', maxLength: 20, type: 'text', required: true, uppercase: true },
    { name: 'name', label: 'Nombre de la sucursal', maxLength: 100, type: 'text', required: true, uppercase: true },
    { name: 'address', label: 'Dirección', maxLength: 255, type: 'text', required: true, uppercase: true },
    { name: 'phone', label: 'Teléfono', maxLength: 20, type: 'tel', required: false, uppercase: false },
    { name: 'email', label: 'Correo electrónico', maxLength: 120, type: 'email', required: false, uppercase: false },
] as const;

export default function ModalNuevaSucursal({ session, branch, staff, staffLoading, onClose, onSaved }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const writing = useRef(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [refreshRequired, setRefreshRequired] = useState(false);
    const managerId = branch?.managerId ?? null;
    const candidates = staff?.filter(user => user.active && user.branchId === branch?.id)
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));

    useEffect(() => {
        const element = dialog.current;
        const previousFocus = document.activeElement;
        element?.showModal();
        return () => {
            element?.close();
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
                previousFocus.focus();
        };
    }, []);

    function close() {
        if (!writing.current) onClose(refreshRequired);
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (writing.current || refreshRequired || useAuthStore.getState().user !== session) return;

        const form = new FormData(event.currentTarget);
        const value = (field: string) => String(form.get(field) ?? '').trim();
        const code = value('code');
        const name = value('name');
        const address = value('address');
        if ((!branch && !code) || !name || !address) {
            setError('Ingresa el código, el nombre y la dirección de la sucursal.');
            return;
        }

        const enteredManager = value('managerId');
        const selectedManager = enteredManager ? Number(enteredManager) : null;
        if (selectedManager !== null && (!Number.isSafeInteger(selectedManager) || selectedManager <= 0)) {
            setError('Ingresa un ID válido para el responsable.');
            return;
        }

        const profile: UpdateBranchRequest = {
            name,
            address,
            phone: value('phone') || null,
            email: value('email') || null,
            managerId: branch && staffLoading ? managerId : selectedManager,
        };

        writing.current = true;
        setSaving(true);
        setError('');
        try {
            if (branch) await branchesApi.update(branch.id, profile);
            else await branchesApi.create({ ...profile, code, managerId: null });

            if (useAuthStore.getState().user === session)
                onSaved(branch ? 'Sucursal actualizada.' : 'Sucursal registrada.');
        } catch (failure) {
            if (useAuthStore.getState().user !== session) return;
            const response = axios.isAxiosError(failure) ? failure.response : undefined;
            const uncertain = !response || response.status === 408 || response.status >= 500;
            setRefreshRequired(uncertain);
            setError(uncertain
                ? 'No se pudo confirmar si se guardaron los cambios. Cierra el formulario y revisa el listado actualizado antes de volver a guardar.'
                : apiErrorMessage(failure));
        } finally {
            writing.current = false;
            setSaving(false);
        }
    }

    return (
        <dialog ref={dialog} aria-labelledby="sucursal-title"
            onCancel={event => { event.preventDefault(); close(); }}
            className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg rounded-xl bg-white p-0 shadow-xl backdrop:bg-slate-900/50">
            <header className="flex items-center justify-between gap-3 border-b border-slate-200 p-5">
                <h2 id="sucursal-title" className="break-words text-lg font-bold text-slate-800">
                    {branch ? `Configurar ${branch.name}` : 'Registrar nueva sucursal'}
                </h2>
                <button type="button" aria-label="Cerrar formulario" disabled={saving} onClick={close}
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={20} /></button>
            </header>

            <form onSubmit={event => void submit(event)} className="space-y-4 p-5">
                {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
                <fieldset disabled={saving || refreshRequired} className="grid gap-4 sm:grid-cols-2 disabled:opacity-60">
                    {fields.map(field => {
                        const readOnly = branch !== null && field.name === 'code';
                        const uppercase = field.uppercase && !readOnly;
                        return (
                            <label key={field.name} className={`space-y-1 text-sm font-medium text-slate-700 ${field.name === 'address' ? 'sm:col-span-2' : ''}`}>
                                <span className="block">{field.label}</span>
                                <input name={field.name} type={field.type} className={inputStyle}
                                    maxLength={field.maxLength} defaultValue={branch?.[field.name] ?? ''}
                                    readOnly={readOnly} required={field.required}
                                    autoCapitalize={uppercase ? 'characters' : undefined}
                                    onInput={uppercase ? uppercaseUncontrolled : undefined}
                                    onCompositionEnd={uppercase ? uppercaseUncontrolled : undefined}
                                />
                            </label>
                        );
                    })}

                    {branch ? (
                        <div className="space-y-1 text-sm text-slate-700 sm:col-span-2">
                            <label className="block font-medium" htmlFor="sucursal-manager">Responsable</label>
                            {staffLoading ? (
                                <input id="sucursal-manager" className={inputStyle} readOnly value={managerId === null ? 'Sin responsable' : `Usuario #${managerId}`} />
                            ) : candidates ? (
                                <select id="sucursal-manager" name="managerId" className={inputStyle} defaultValue={managerId ?? ''}>
                                    <option value="">Sin responsable</option>
                                    {managerId !== null && !candidates.some(user => user.id === managerId) &&
                                        <option value={managerId}>Usuario #{managerId} (asignación actual)</option>}
                                    {candidates.map(user => <option key={user.id} value={user.id}>{user.fullName}</option>)}
                                </select>
                            ) : (
                                <input id="sucursal-manager" name="managerId" className={inputStyle} defaultValue={managerId ?? ''}
                                    inputMode="numeric" pattern="[0-9]+" aria-describedby="sucursal-manager-help" />
                            )}
                            <p id="sucursal-manager-help" className="text-xs text-slate-600">
                                {staffLoading ? 'Cargando usuarios de la sucursal…'
                                    : candidates ? 'El responsable debe ser un usuario activo de esta sucursal.'
                                        : 'Ingresa el ID de un usuario activo de esta sucursal o deja el campo vacío.'}
                            </p>
                        </div>
                    ) : <p className="text-xs text-slate-600 sm:col-span-2">Podrás asignar un responsable después de crear la sucursal y registrar a sus usuarios.</p>}
                </fieldset>

                <footer className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-4">
                    <button type="button" disabled={saving} onClick={close}
                        className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-700 disabled:opacity-50">Cancelar</button>
                    <button type="submit" disabled={saving || refreshRequired}
                        className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
                        {saving ? 'Guardando…' : branch ? 'Actualizar sede' : 'Crear sede'}
                    </button>
                </footer>
            </form>
        </dialog>
    );
}
