import axios from 'axios';
import { api } from './http';
import { UiError } from './errorMessages';

export type ReportType = 'PLACEMENTS' | 'ARREARS' | 'ADVISORS';
export type ReportFormat = 'XLSX' | 'PDF';

export interface ReportFilter {
    from?: string;
    to: string;
}

export interface ReportPage {
    columns: { label: string; type: 'TEXT' | 'DATE' | 'INTEGER' | 'MONEY' | 'PERCENT' }[];
    rows: (string | number)[][];
    totalElements: number;
}

/**
 * Consulta y descarga reportes con la credencial de la sesión vigente.
 * @author DarwinG
 */
export const reportsApi = {
    async page(report: ReportType, filters: ReportFilter, page: number, size: number, signal: AbortSignal) {
        const { data } = await api.get<ReportPage>('/reports/' + report, {
            params: { ...filters, page, size }, signal,
        });
        return data;
    },
    async download(report: ReportType, filters: ReportFilter, format: ReportFormat, signal: AbortSignal) {
        try {
            const { data } = await api.get<Blob>('/reports/' + report + '/export', {
                params: { ...filters, format }, responseType: 'blob', signal,
            });
            return data;
        } catch (failure) {
            if (axios.isAxiosError(failure) && failure.response?.data instanceof Blob
                && failure.response.status === 400) {
                const data: unknown = await failure.response.data.text().then(JSON.parse).catch(() => null);
                if (data && typeof data === 'object' && 'errorCode' in data
                    && data.errorCode === 'REPORT_EXPORT_LIMIT_EXCEEDED') {
                    throw new UiError('REPORT_EXPORT_LIMIT_EXCEEDED');
                }
            }
            throw failure;
        }
    },
};
