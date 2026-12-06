import type { PaymentCurrency, PaymentMethod } from './collectionsApi';
import { api } from './http';

export interface DashboardPayment {
    code: string;
    customerName: string | null;
    creditNumber: string;
    installmentNumber: number;
    currency: PaymentCurrency;
    amount: number;
    method: PaymentMethod;
    paidAt: string;
}

export interface DashboardSummary {
    date: string;
    credit: {
        activeCredits: number;
        totalSales: number;
        monthlySales: { month: string; pen: number; usd: number }[];
    } | null;
    collections: {
        overdueInstallments: number;
        monthlyIncome: { currency: PaymentCurrency; amount: number }[];
        recentPayments: DashboardPayment[];
    } | null;
}

export interface DashboardPaymentPage {
    items: DashboardPayment[];
    totalElements: number;
}

/**
 * Consulta los indicadores y pagos de la sucursal autenticada.
 * @author DarwinG
 */
export const dashboardApi = {
    async summary(signal: AbortSignal) {
        const { data } = await api.get<DashboardSummary>('/dashboard', { signal });
        return data;
    },
    async payments(page: number, size: number, signal: AbortSignal) {
        const { data } = await api.get<DashboardPaymentPage>('/dashboard/payments', {
            params: { page, size },
            signal,
        });
        return data;
    },
};
