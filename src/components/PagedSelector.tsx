import { useEffect, useRef, useState } from 'react';
import { apiErrorMessage } from '../api/http';

type Page<T> = { items: T[]; totalElements: number; totalPages: number };
type Props<T extends { id: number }> = {
    label: string;
    searchLabel: string;
    placeholder: string;
    selected: T | null;
    onSelect: (value: T | null) => void;
    getLabel: (value: T) => string;
    fetchPage: (query: string, page: number, size: number, signal: AbortSignal) => Promise<Page<T>>;
    disabled?: boolean;
};

/** Busqueda y pagina en servidor; la seleccion se conserva al cambiar el filtro. */
export default function PagedSelector<T extends { id: number }>({
    label, searchLabel, placeholder, selected, onSelect, getLabel, fetchPage, disabled = false
}: Props<T>) {
    const [query, setQuery] = useState('');
    const [page, setPage] = useState(0);
    const [retry, setRetry] = useState(0);
    const [result, setResult] = useState<{ query: string; page: number; retry: number; data: Page<T> | null; error: string } | null>(null);
    const lifecycle = useRef({ version: 0 });
    const term = query.trim();
    const current = result?.query === term && result.page === page && result.retry === retry ? result : null;
    const loading = current === null;
    const items = current?.data?.items ?? [];
    const choices = selected && !items.some(item => item.id === selected.id) ? [selected, ...items] : items;

    useEffect(() => {
        const tracker = lifecycle.current;
        const version = ++tracker.version;
        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            fetchPage(term, page, 10, controller.signal).then(data => {
                if (controller.signal.aborted || tracker.version !== version) return;
                const lastPage = Math.max(0, data.totalPages - 1);
                if (page > lastPage) {
                    setPage(lastPage);
                    return;
                }
                setResult({ query: term, page, retry, data, error: '' });
            }).catch((error: unknown) => {
                if (!controller.signal.aborted && tracker.version === version)
                    setResult({
                        query: term,
                        page,
                        retry,
                        data: null,
                        error: apiErrorMessage(error)
                    });
            });
        }, 300);
        return () => { tracker.version++; controller.abort(); window.clearTimeout(timer); };
    }, [term, page, retry, fetchPage]);

    return (
        <div className="space-y-2">
            <label className="block">{searchLabel}
                <input type="search" maxLength={150} disabled={disabled} value={query}
                    onChange={event => { setQuery(event.target.value); setPage(0); }}
                    className="mt-1 w-full rounded border p-2" />
            </label>
            <label className="block">{label}
                <select required aria-label={label} disabled={disabled || (loading && !selected)} value={selected ? String(selected.id) : ''}
                    onChange={event => onSelect(choices.find(item => String(item.id) === event.target.value) ?? null)}
                    className="mt-1 w-full rounded border p-2">
                    <option value="">{placeholder}</option>
                    {choices.map(item => <option key={item.id} value={item.id}>{getLabel(item)}</option>)}
                </select>
            </label>
            {loading ? <p role="status" className="text-xs text-slate-500">Buscando…</p>
                : current?.error ? <div role="alert" className="text-sm text-rose-700">{current.error}{' '}
                    <button type="button" disabled={disabled} className="underline" aria-label={`Reintentar búsqueda: ${label}`} onClick={() => setRetry(value => value + 1)}>Reintentar</button>
                </div>
                    : <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                        <span aria-live="polite">{current?.data?.totalElements ?? 0} resultado(s){selected && !items.some(item => item.id === selected.id) ? ' · Se conserva la selección' : ''}{current?.data?.totalPages ? ` · Página ${page + 1} de ${current.data.totalPages}` : ''}</span>
                        <div className="flex gap-1">
                            <button type="button" disabled={disabled || page === 0} onClick={() => setPage(value => value - 1)} className="rounded border px-2 py-1 disabled:opacity-50" aria-label={`Página anterior: ${label}`}>Anterior</button>
                            <button type="button" disabled={disabled || page + 1 >= (current?.data?.totalPages ?? 0)} onClick={() => setPage(value => value + 1)} className="rounded border px-2 py-1 disabled:opacity-50" aria-label={`Página siguiente: ${label}`}>Siguiente</button>
                        </div>
                    </div>
            }
        </div>
    );
}
