import { api } from './http';
import type { ContractTemplateType } from './contractTemplatesApi';

export type ContractInput = {
    key: string;
    label: string;
    value: string;
    required: boolean;
    format: 'text' | 'email' | 'money';
};

export type ContractDocument = {
    type: ContractTemplateType;
    templateVersion: number;
    pages: number;
    issuedSha256: string;
    signedOn: string | null;
    archivedAt: string | null;
    archivedBy: number | null;
};

export type ContractIssue = {
    code: string;
    revision: number;
    debtDate: string;
    assignmentDate: string;
    firstDueDate: string;
    issuedAt: string;
    issuedBy: number;
    fields: Record<string, string>;
    schedule: {
        number: number;
        dueDate: string;
        principal: number;
        interest: number;
        amount: number;
        outstandingPrincipal: number;
    }[];
    documents: ContractDocument[];
};

export type ContractPreparation = {
    applicationNumber: string;
    customerName: string;
    documentNumber: string;
    vehicle: string;
    currency: string;
    salePrice: number;
    downPayment: number;
    financedAmount: number;
    monthlyRate: number;
    installmentCount: number;
    blockers: string[];
    inputs: ContractInput[];
    issues: ContractIssue[];
};

export type IssueContracts = {
    debtDate: string;
    assignmentDate: string;
    firstDueDate: string;
    expectedIssueCode: string | null;
    fields: Record<string, string>;
};

const path = (code: string) => '/credit-applications/' + encodeURIComponent(code) + '/contracts';
const documentPath = (code: string, issue: string, type: ContractTemplateType) =>
    path(code) + '/issues/' + encodeURIComponent(issue) + '/' + type;

/**
 * Consulta y administra los documentos de la solicitud en la sesion activa.
 * @author DarwinG
 */
export const creditContractsApi = {
    async get(code: string, signal: AbortSignal) {
        return (await api.get<ContractPreparation>(path(code), { signal })).data;
    },
    async issue(code: string, request: IssueContracts, signal: AbortSignal) {
        return (await api.post<ContractIssue>(path(code) + '/issues', request, { signal, timeout: 75_000 })).data;
    },
    async archive(code: string, issue: string, type: ContractTemplateType, signedOn: string, file: File,
        signal: AbortSignal) {
        const data = new FormData();
        data.append('file', file);
        data.append('signedOn', signedOn);
        data.append('confirmed', 'true');
        return (
            await api.put<ContractIssue>(documentPath(code, issue, type) + '/signed', data, {
                signal, timeout: 40_000,
            })).data;
    },
    async pdf(code: string, issue: string, type: ContractTemplateType, signed: boolean, signal: AbortSignal) {
        return (
            await api.get<Blob>(documentPath(code, issue, type) + '/pdf', {
                responseType: 'blob', params: { signed }, signal,
            })).data;
    },
};
