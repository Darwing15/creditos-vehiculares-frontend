import type { FormalizedCredit } from './creditApplicationsApi';
import { api } from './http';
import { UiError } from './errorMessages';

/**
 * Ultima revision guardada del borrador fiscal y sus datos de comprador.
 * @author DarwinG
 */
export type CreditBillingDraft = {
    type: 'FACTURA' | 'BOLETA';
    buyerDocumentType: 'RUC' | 'DNI' | 'CE';
    buyerDocumentNumber: string;
    buyerName: string;
    version: number;
};

/**
 * Cambios revisados por el operador y version sobre la que se prepararon.
 * @author DarwinG
 */
export type SaveCreditBillingDraft = (
    { type: 'FACTURA'; buyerRuc: string; buyerName: string }
    | { type: 'BOLETA' }
) & { expectedVersion: number | null };

/**
 * Datos contractuales del borrador. El saldo es nulo si el cronograma esta incompleto.
 * @author DarwinG
 */
export type CreditBillingPreview = {
    creditNumber: string;
    currency: FormalizedCredit['currency'];
    vehiclePrice: number;
    agreedDownPayment: number;
    financedAmount: number;
    remainingInstallmentBalance: number | null;
    settled: boolean;
    draft: CreditBillingDraft | null;
    buyer: {
        name: string;
        documentType: 'DNI' | 'CE';
        documentNumber: string
    } | null;
    vehicle: {
        description: string;
        chassisNumber: string
    } | null;
    company: {
        legalName: string;
        taxId: string;
        fiscalAddress: string
    };
};

/**
 * Consulta el borrador del credito en la sucursal de la sesion autenticada.
 * @param code Identificador publico del credito formalizado.
 * @param signal Permite cancelar la consulta al cerrar el borrador.
 * @returns Datos del borrador para seleccionar boleta o factura.
 * @author DarwinG
 */
export async function getCreditBillingPreview(code: string, signal: AbortSignal) {
    const { data } = await api.get<CreditBillingPreview>(
        `/credits/${encodeURIComponent(code)}/billing-preview`, { signal }
    );
    return data;
}

/**
 * Guarda una revision del borrador fiscal en el credito de la sesion.
 * @param code Identificador publico del credito.
 * @param request Tipo, datos fiscales y version de partida.
 * @param signal Permite cancelar la espera al cerrar el borrador.
 * @returns Revision guardada por el servidor.
 * @author DarwinG
 */
export async function saveCreditBillingDraft(code: string, request: SaveCreditBillingDraft, signal: AbortSignal) {
    const { data } = await api.put<CreditBillingDraft>(
        `/credits/${encodeURIComponent(code)}/billing-draft`, request, { signal }
    );
    return data;
}

/**
 * Consulta el nombre o razon social del comprador para el borrador de factura.
 * @param code Identificador publico del credito.
 * @param ruc RUC de once digitos.
 * @param signal Permite cancelar una consulta que dejo de estar vigente.
 * @returns RUC y razon social devueltos para el mismo documento.
 * @author DarwinG
 */
export async function lookupBillingBuyer(code: string, ruc: string, signal: AbortSignal) {
    const { data } = await api.post<{ ruc: string; legalName: string }>(
        `/credits/${encodeURIComponent(code)}/billing-preview/buyer-lookups`, { ruc }, { signal }
    );
    if (data?.ruc !== ruc || typeof data.legalName !== 'string'
        || !data.legalName.trim() || data.legalName.length > 180) {
        throw new UiError('INVALID_IDENTITY_RESPONSE');
    }
    return data;
}
