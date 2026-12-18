import { api } from './http';

export const creditLimitsQueryKey = ['settings', 'credit-limits'] as const;

export interface CompanySettings {
    legalName: string;
    taxId: string;
    fiscalAddress: string;
    version: number;
}

export interface CreditPolicy {
    maxInstallments: number;
    version: number;
    interestFreeInstallments: number;
    dailyMoratoryRate: number;
    rateBands: { upperExclusive: number | null; monthlyRate: number }[];
}

export interface Integrations {
    factilizaEnabled: boolean;
}

/**
 * Consulta o actualiza la configuracion global por seccion.
 * @author DarwinG
 */
export const settingsApi = {
    async company(signal: AbortSignal) {
        return (await api.get<CompanySettings>('/settings/company', { signal })).data;
    },
    async updateCompany(company: CompanySettings) {
        return (await api.put<CompanySettings>('/settings/company', company)).data;
    },
    async policy(signal: AbortSignal) {
        return (await api.get<CreditPolicy>('/settings/credit-policy', { signal })).data;
    },
    async updatePolicy(limits: Pick<CreditPolicy, 'maxInstallments' | 'version'>) {
        return (await api.put<CreditPolicy>('/settings/credit-policy', limits)).data;
    },
    async creditLimits(signal: AbortSignal) {
        return (await api.get<{ maxInstallments: number }>('/settings/credit-limits', { signal })).data;
    },
    async integrations(signal: AbortSignal) {
        return (await api.get<Integrations>('/settings/integrations', { signal })).data;
    },
};
