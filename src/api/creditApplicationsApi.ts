import { api } from './http';
/** 
 * Estados admitidos por CreditApplication. 
 * @author DarwinG 
 */
export type ApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED';

/** 
 * Respuesta publica de la solicitud. 
 * @author DarwinG
 */
export type CreditApplication = {
    applicationCode: string;
    applicationNumber: string;
    customerId: number;
    vehicleId: number;
    branchId: number;
    currency: 'PEN' | 'USD';
    vehiclePrice: number;
    downPayment: number;
    financedAmount: number;
    compensatoryInterestRate: number;
    installmentCount: number;
    status: ApplicationStatus;
    resolvedAt: string | number | null;
    resolvedBy: number | null;
    rejectionReason: string | null
};

/** 
 * Lectura paginada; los nombres se omiten cuando faltan los permisos correspondientes. 
 * @author DarwinG
 */
export type CreditApplicationPageItem = {
    application: CreditApplication;
    customerName: string | null;
    vehicleName: string | null;
};

export type CreditApplicationPage = {
    items: CreditApplicationPageItem[];
    page: number;
    size: number;
    totalElements: number;
    totalPages: number;
};

/** 
 * Payload de alta: la sucursal se obtiene del usuario autenticado. 
 * @author DarwinG 
 */
export type CreateCreditApplication = {
    customerId: number;
    vehicleId: number;
    currency: 'PEN' | 'USD';
    vehiclePrice: number;
    downPayment: number;
    installmentCount: number
};

/** 
 * Entrada para la simulacion financiera no persistente. 
 * @author DarwinG
 */
export type CreditSimulationRequest = {
    currency: 'PEN' | 'USD';
    vehiclePrice: number;
    downPayment: number;
    installmentCount: number;
};

/** 
 * Estimacion calculada por los domain services. 
 * @author DarwinG
 */
export type CreditSimulationResponse = {
    currency: 'PEN' | 'USD';
    financedAmount: number;
    compensatoryInterestRate: number;
    monthlyCompensatoryInterestAmount: number;
    installmentCount: number;
    estimatedMonthlyInstallment: number;
};

/** Distribucion preliminar calculada con los terminos guardados de una solicitud aprobada. */
export type SchedulePreview = {
    applicationCode: string;
    applicationNumber: string;
    currency: 'PEN' | 'USD';
    financedAmount: number;
    compensatoryInterestRate: number;
    totalInterest: number;
    totalAmount: number;
    installments: {
        number: number;
        principalAmount: number;
        interestAmount: number;
        amount: number;
        outstandingPrincipal: number
    }[];
};

/** Credito y cuotas persistidos; el saldo no incluye mora. */
export type FormalizedCredit = {
    creditCode: string;
    creditNumber: string;
    applicationCode: string;
    currency: 'PEN' | 'USD';
    financedAmount: number;
    compensatoryInterestRate: number;
    moratoryInterestRate: number;
    contractSignedAt: string | number;
    status: 'ACTIVE' | 'IN_ARREARS' | 'PAID_OFF';
    installments: {
        number: number;
        dueDate: string | [number, number, number];
        principalAmount: number;
        interestAmount: number;
        amount: number;
        outstandingPrincipal: number;
        balance: number
    }[];
};

export const creditApplicationsApi = {
    /** Consulta unicamente el responsable de una solicitud visible en la sucursal. */
    async getResolver(applicationCode: string, signal?: AbortSignal): Promise<{ resolvedBy: number | null; name: string | null }> {
        return (await api.get<{ resolvedBy: number | null; name: string | null }>(
            `/credit-applications/${encodeURIComponent(applicationCode)}/resolver`, { signal }
        )).data;
    },

    /** Consulta el credito y las cuotas guardados en la sucursal. */
    async getFormalizedCredit(code: string, signal?: AbortSignal): Promise<FormalizedCredit> {
        return (await api.get<FormalizedCredit>(`/credit-applications/${encodeURIComponent(code)}/formalized-credit`, { signal })).data;
    },

    /** Registra la formalizacion declarada por el operador. */
    async formalize(code: string, contractSignedAt: string, firstDueDate: string): Promise<FormalizedCredit> {
        return (await api.post<FormalizedCredit>(`/credit-applications/${encodeURIComponent(code)}/formalized-credit`,
            { contractSignedAt, firstDueDate, signedContractConfirmed: true })).data;
    },

    /** Consulta la propuesta sin registrar un credito ni modificar la solicitud. */
    async schedulePreview(applicationCode: string, signal?: AbortSignal): Promise<SchedulePreview> {
        return (await api.get<SchedulePreview>(
            `/credit-applications/${encodeURIComponent(applicationCode)}/schedule-preview`, { signal }
        )).data;
    },

    /** Relee el estado actual dentro de la sucursal autenticada. */
    async get(applicationCode: string): Promise<CreditApplication> {
        return (await api.get<CreditApplication>(
            `/credit-applications/${encodeURIComponent(applicationCode)}`
        )).data;
    },

    /** Aprueba sin aceptar identidad, sucursal ni condiciones desde el cliente. */
    async approve(applicationCode: string): Promise<CreditApplication> {
        return (await api.patch<CreditApplication>(
            `/credit-applications/${encodeURIComponent(applicationCode)}/approve`
        )).data;
    },

    /** Lista solicitudes por estado. */
    async list(status: ApplicationStatus): Promise<CreditApplication[]> {
        return (await api.get<CreditApplication[]>(
            '/credit-applications', { params: { status } }
        )).data;
    },

    /** Busca solicitudes de la sucursal; el servidor determina los nombres visibles. */
    async searchPage(status: ApplicationStatus, q: string, page: number, size: number, signal?: AbortSignal):
        Promise<CreditApplicationPage> {
        return (await api.get<CreditApplicationPage>(
            '/credit-applications/page', { params: { status, q, page, size }, signal }
        )).data;
    },

    /** Registra la solicitud. */
    async create(request: CreateCreditApplication): Promise<CreditApplication> {
        return (await api.post<CreditApplication>(
            '/credit-applications', request
        )).data;
    },

    /** Simula sin registrar solicitud ni credito. */
    async simulate(request: CreditSimulationRequest): Promise<CreditSimulationResponse> {
        return (await api.post<CreditSimulationResponse>(
            '/credit-applications/simulations', request
        )).data;
    },
};
