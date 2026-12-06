/** Formatea una fecha de calendario sin interpretarla como instante ni cambiar de zona horaria. */
export function formatCreditDueDate(value: unknown): string | null {
    let year: number, month: number, day: number;
    if (typeof value === 'string') {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
        if (!match) return null;
        [, year, month, day] = match.map(Number);
    } else if (Array.isArray(value) && value.length === 3 && value.every(Number.isInteger)) {
        [year, month, day] = value as number[];
    } else return null;
    if (year < 1 || year > 9999 || month < 1 || month > 12) return null;
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (day < 1 || day > days[month - 1]) return null;
    return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${String(year).padStart(4, '0')}`;
}

/** Formatea el instante ISO o los segundos Unix decimales de la API anterior en hora de Lima. */
export function formatCreditResolution(value: unknown): string | null {
    if (typeof value !== 'string' && (typeof value !== 'number' || !Number.isFinite(value))) return null;
    if (typeof value === 'string' && !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return null;
    const date = new Date(typeof value === 'number' ? value * 1000 : value);
    if (!Number.isFinite(date.getTime())) return null;
    return new Intl.DateTimeFormat('es-PE', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima',
    }).format(date);
}
