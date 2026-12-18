import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { QueryKey } from '@tanstack/react-query';
import { apiErrorMessage } from '../api/http';

const PAGE_SIZE = 10;

type Page<T> = { items: T[]; totalElements: number; totalPages: number };
type Props<T extends { id: number }> = {
    label: string;
    searchLabel: string;
    placeholder: string;
    selected: T | null;
    onSelect: (value: T | null) => void;
    getLabel: (value: T) => string;
    fetchPage: (query: string, page: number, size: number, signal: AbortSignal) => Promise<Page<T>>;
    queryKey: QueryKey;
    disabled?: boolean;
};

/** Busqueda y pagina en servidor; la seleccion se conserva al cambiar el filtro. */
export default function PagedSelector<T extends { id: number }>({
    label, searchLabel, placeholder, selected, onSelect, getLabel, fetchPage, queryKey, disabled = false
}: Props<T>) {
    const [query, setQuery] = useState('');
    const [debouncedTerm, setDebouncedTerm] = useState('');
    const [page, setPage] = useState(0);
    const term = query.trim();
    const waitingForSearch = term !== debouncedTerm;

    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedTerm(term), 300);
        return () => window.clearTimeout(timer);
    }, [term]);

    const { data: result, error: failure, isPending, isFetching, refetch } = useQuery({
        queryKey: [...queryKey, term, page, PAGE_SIZE],
        queryFn: ({ signal }) => fetchPage(term, page, PAGE_SIZE, signal),
        enabled: !waitingForSearch,
        staleTime: 0,
        networkMode: 'always',
        retry: false,
        refetchOnWindowFocus: false,
    });
    const loading = waitingForSearch || isPending || isFetching;
    const data = !loading && !failure ? result : undefined;
    const error = !loading && failure ? apiErrorMessage(failure) : '';
    const totalPages = data?.totalPages ?? 0;
    const lastPage = Math.max(0, totalPages - 1);
    if (data && page > lastPage) {
        setPage(lastPage);
    }
    const items = data?.items ?? [];
    const selectedOutsidePage = selected !== null && !items.some(item => item.id === selected.id);
    const choices = selectedOutsidePage ? [selected, ...items] : items;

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
                : error ? <div role="alert" className="text-sm text-rose-700">{error}{' '}
                    <button type="button" disabled={disabled} className="underline" aria-label={`Reintentar búsqueda: ${label}`} onClick={() => void refetch()}>Reintentar</button>
                </div>
                    : <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                        <span aria-live="polite">{data?.totalElements ?? 0} resultado(s){selectedOutsidePage ? ' · Se conserva la selección' : ''}{totalPages ? ` · Página ${page + 1} de ${totalPages}` : ''}</span>
                        <div className="flex gap-1">
                            <button type="button" disabled={disabled || page === 0} onClick={() => setPage(value => value - 1)} className="rounded border px-2 py-1 disabled:opacity-50" aria-label={`Página anterior: ${label}`}>Anterior</button>
                            <button type="button" disabled={disabled || page + 1 >= totalPages} onClick={() => setPage(value => value + 1)} className="rounded border px-2 py-1 disabled:opacity-50" aria-label={`Página siguiente: ${label}`}>Siguiente</button>
                        </div>
                    </div>
            }
        </div>
    );
}
