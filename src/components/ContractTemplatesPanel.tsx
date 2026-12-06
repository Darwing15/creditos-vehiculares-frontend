import { useEffect, useRef, useState, type FormEvent } from 'react';
import { apiErrorMessage } from '../api/http';
import { contractTemplatesApi, type ContractTemplateType, type ContractTemplateVersion } from '../api/contractTemplatesApi';

const templateTypes: { value: ContractTemplateType; label: string }[] = [
    { value: 'DEBT_RECOGNITION', label: 'Reconocimiento de deuda' },
    { value: 'VEHICLE_USE_ASSIGNMENT', label: 'Cesión en uso de vehículo' },
];
const maxSize = 1024 * 1024;
const actionClass = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm disabled:opacity-50';
const dateFormat = new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' });

/**
 * Permite cargar, previsualizar y seleccionar la versión activa de cada contrato.
 * @author DarwinG
 */
export default function ContractTemplatesPanel({ canWrite }: { canWrite: boolean }) {
    const [type, setType] = useState<ContractTemplateType>('DEBT_RECOGNITION');

    return (
        <section className="space-y-5 p-6" aria-labelledby="contract-templates-title">
            <h2 id="contract-templates-title" className="font-bold text-slate-800">Plantillas de contrato</h2>
            <label className="block text-sm font-medium text-slate-700">
                Tipo de contrato
                <select value={type} onChange={event => setType(event.target.value as ContractTemplateType)}
                    className="mt-1 block w-full max-w-sm rounded-lg border border-slate-200 bg-white px-3 py-2">
                    {templateTypes.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
            </label>
            <ContractTemplateVersions key={type} type={type} canWrite={canWrite} />
        </section>
    );
}

function ContractTemplateVersions({ type, canWrite }: { type: ContractTemplateType; canWrite: boolean }) {
    const [versions, setVersions] = useState<ContractTemplateVersion[] | null>(null);
    const [revision, setRevision] = useState(0);
    const [loadError, setLoadError] = useState('');
    const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState<{ url: string; version: number } | null>(null);
    const operation = useRef<AbortController | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        contractTemplatesApi.list(type, controller.signal)
            .then(data => {
                if (!controller.signal.aborted)
                    setVersions(data);
            })
            .catch((reason: unknown) => {
                if (!controller.signal.aborted)
                    setLoadError(apiErrorMessage(reason));
            });
        return () => controller.abort();
    }, [type, revision]);

    useEffect(() => () => operation.current?.abort(), []);
    useEffect(() => {
        if (preview) return () => URL.revokeObjectURL(preview.url);
    }, [preview]);

    function reload() {
        setLoadError('');
        setVersions(null);
        setRevision(value => value + 1);
    }

    async function run(action: (signal: AbortSignal) => Promise<void>) {
        if (operation.current) return;
        const controller = new AbortController();
        operation.current = controller;
        setBusy(true);
        setNotice(null);
        try {
            await action(controller.signal);
        } catch (reason) {
            if (!controller.signal.aborted)
                setNotice({
                    text: apiErrorMessage(reason),
                    error: true
                });
        } finally {
            operation.current = null;
            if (!controller.signal.aborted) setBusy(false);
        }
    }

    function upload(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!canWrite) return;
        const form = event.currentTarget;
        const file = new FormData(form).get('file');
        if (!(file instanceof File)
            || !file.name.toLowerCase().endsWith('.docx')
            || file.size === 0 || file.size > maxSize) {
            setNotice({
                text: 'Selecciona un archivo .docx de hasta 1 MB.',
                error: true
            });
            return;
        }
        void run(async signal => {
            const uploaded = await contractTemplatesApi.upload(type, file, signal);
            if (signal.aborted) return;
            form.reset();
            setNotice({
                text: 'Versión ' + uploaded.version + ' guardada. Revisa su PDF de muestra.',
                error: false
            });
            reload();
        });
    }

    function openPreview(version: number) {
        void run(async signal => {
            const pdf = await contractTemplatesApi.preview(type, version, signal);
            if (signal.aborted) return;
            if (pdf.type !== 'application/pdf') {
                setNotice({
                    text: 'El servidor no devolvió un PDF de muestra.',
                    error: true
                });
                return;
            }
            setPreview({
                version,
                url: URL.createObjectURL(pdf)
            });
        });
    }

    function activate(version: number) {
        if (!canWrite || !versions) return;
        const currentVersion = versions.find(item => item.active)?.version ?? 0;
        void run(async signal => {
            await contractTemplatesApi.activate(type, version, currentVersion, signal);
            if (signal.aborted) return;
            setNotice({ text: 'Versión ' + version + ' activada.', error: false });
            reload();
        });
    }

    return <>
        {canWrite && <form onSubmit={upload} className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 max-w-full text-sm font-medium text-slate-700">
                Plantilla Word
                <input type="file" name="file" accept=".docx" required disabled={busy}
                    className="mt-1 block max-w-full rounded-lg border border-slate-200 p-2 text-sm" />
            </label>
            <button type="submit" disabled={busy}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
                Subir versión
            </button>
        </form>}
        {busy && <p role="status" className="text-sm text-slate-600">Procesando plantilla…</p>}
        {notice && <p role={notice.error ? 'alert' : 'status'}
            className={'text-sm ' + (notice.error ? 'text-rose-700' : 'text-emerald-800')}>{notice.text}</p>}
        {loadError && <p role="alert" className="text-sm text-rose-700">{loadError}</p>}
        {versions === null && !loadError && <p role="status" className="text-sm text-slate-600">Cargando versiones…</p>}
        {versions?.length === 0 && <p className="text-sm text-slate-600">Aún no hay versiones para este contrato.</p>}
        {versions && versions.length > 0 && <ul aria-label="Versiones de la plantilla" className="divide-y divide-slate-200">
            {versions.map(item => <li key={item.version} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 text-sm">
                    <p className="break-all font-medium text-slate-800">Versión {item.version} · {item.fileName}</p>
                    <p className="text-slate-600">{item.active ? 'Activa' : 'Inactiva'} · {dateFormat.format(new Date(item.uploadedAt))}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={busy} onClick={() => openPreview(item.version)}
                        aria-label={'Ver muestra de la versión ' + item.version} className={actionClass}>
                        Ver muestra PDF
                    </button>
                    {canWrite && !item.active && <button type="button" disabled={busy || preview?.version !== item.version}
                        onClick={() => activate(item.version)} aria-label={'Activar versión ' + item.version}
                        className={actionClass}>Activar</button>}
                </div>
            </li>)}
        </ul>}
        {(versions || loadError) && <button type="button" disabled={busy} className={actionClass} onClick={() => {
            setNotice(null);
            reload();
        }}>Recargar versiones</button>}
        {preview && <section aria-label="Muestra del contrato" className="space-y-3 rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Muestra con datos ficticios · Versión {preview.version}</h3>
                <div className="flex flex-wrap gap-2">
                    <a className={actionClass} href={preview.url} target="_blank" rel="noopener noreferrer">Abrir PDF</a>
                    <button type="button" className={actionClass} onClick={() => setPreview(null)}>Cerrar muestra</button>
                </div>
            </div>
            <iframe title="PDF de muestra del contrato" src={preview.url} className="h-[32rem] w-full rounded border border-slate-200" />
        </section>}
    </>;
}
