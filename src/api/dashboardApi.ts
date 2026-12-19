import type { PaymentCurrency, PaymentMethod } from './collectionsApi';
import { api } from './http';

export interface DashboardBranch {
    id: number;
    code: string;
    name: string;
    active: boolean;
}

export interface DashboardPayment {
    branchName: string;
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
 * Consulta el alcance seleccionado. Sin filtro se conserva la sede de la sesión.
 * @author DarwinG
 */
export const dashboardApi = {
    async branches(signal: AbortSignal) {
        const { data } = await api.get<DashboardBranch[]>('/dashboard/branches', { signal });
        return data;
    },
    async summary(signal: AbortSignal, branch?: string) {
        const { data } = await api.get<DashboardSummary>('/dashboard', { signal, params: { branch } });
        return data;
    },
    async payments(page: number, size: number, signal: AbortSignal, branch?: string) {
        const { data } = await api.get<DashboardPaymentPage>('/dashboard/payments', {
            params: { page, size, branch },
            signal,
        });
        return data;
    },
};
