import { api } from './http';

export type ContractTemplateType = 'DEBT_RECOGNITION' | 'VEHICLE_USE_ASSIGNMENT';

export interface ContractTemplateVersion {
    type: ContractTemplateType;
    version: number;
    fileName: string;
    active: boolean;
    uploadedAt: string;
    uploadedBy: number;
    activatedAt: string | null;
    activatedBy: number | null;
}

const collection = (type: ContractTemplateType) => '/settings/contract-templates/' + type;

/**
 * Accede al catálogo de plantillas y sus muestras con la sesión autenticada.
 * @author DarwinG
 */
export const contractTemplatesApi = {
    async list(type: ContractTemplateType, signal: AbortSignal) {
        return (await api.get<ContractTemplateVersion[]>(collection(type), { signal })).data;
    },
    async upload(type: ContractTemplateType, file: File, signal: AbortSignal) {
        const body = new FormData();
        body.append('file', file);
        return (await api.post<ContractTemplateVersion>(collection(type), body, { signal, timeout: 40_000 })).data;
    },
    async preview(type: ContractTemplateType, version: number, signal: AbortSignal) {
        return (await api.get<Blob>(collection(type) + '/' + version + '/preview', {
            responseType: 'blob', signal,
        })).data;
    },
    async activate(type: ContractTemplateType, version: number, expectedActiveVersion: number, signal: AbortSignal) {
        return (await api.put<ContractTemplateVersion>(collection(type) + '/' + version + '/activation', {
            expectedActiveVersion,
        }, { signal })).data;
    },
};
