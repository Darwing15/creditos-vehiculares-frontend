import { api } from './http';

export type PaymentCurrency = 'PEN' | 'USD';
export type CollectionBand = 'ALL' | 'DUE_TODAY' | 'LIGHT' | 'MEDIUM' | 'HIGH';
export type PaymentMethod = 'CASH' | 'TRANSFER' | 'YAPE';

export interface CollectionItem {
    creditCode: string;
    creditNumber: string;
    installmentNumber: number;
    customerName: string;
    phone: string | null;
    currency: PaymentCurrency;
    dueDate: string;
    balance: number;
    daysOverdue: number;
}

export interface UpcomingPage {
    date: string;
    items: Pick<CollectionItem, 'creditNumber' | 'installmentNumber' | 'customerName' | 'currency' | 'dueDate' | 'balance'>[];
    totalElements: number;
}

export interface CollectionTotals {
    currency: PaymentCurrency;
    overdueBalance: number;
    dueToday: number;
    recoveredToday: number;
}

export interface CollectionPage {
    date: string;
    items: CollectionItem[];
    totalElements: number;
    totals: CollectionTotals[];
}

export interface PaymentRequest {
    requestId: string;
    method: PaymentMethod;
    amount: string;
    reference?: string;
}

export interface PaymentReceipt {
    code: string;
    amount: number;
    balanceAfter: number;
}

/** Acceso a la cartera y a los pagos de la sucursal autenticada.
 * @author DarwinG
 */
export const collectionsApi = {
    async upcoming(page: number, size: number, signal: AbortSignal) {
        const { data } = await api.get<UpcomingPage>('/collections/upcoming', { params: { page, size }, signal });
        return data;
    },
    async list(search: string, band: CollectionBand, page: number, size: number, signal: AbortSignal) {
        const { data } = await api.get<CollectionPage>('/collections', {
            params: { search: search.trim(), band, page, size },
            signal,
        });
        return data;
    },
    async register(item: CollectionItem, request: PaymentRequest) {
        const { creditCode, installmentNumber } = item;
        const { data } = await api.post<PaymentReceipt>(
            `/collections/${creditCode}/installments/${installmentNumber}/payments`,
            request,
        );
        return data;
    },
};
