import { api } from './http';

export type CashMovementKind = 'INCOME' | 'EXPENSE';

export interface CashSession {
    id: number;
    openedAt: string;
    closedAt: string | null;
    openingAmount: number;
    income: number;
    expense: number;
    expectedAmount: number;
    countedAmount: number | null;
    difference: number | null;
    movementCount: number;
}

export interface CashMovement {
    id: number;
    kind: CashMovementKind;
    amount: number;
    description: string;
    recordedAt: string;
}

interface CashMovementPage {
    items: CashMovement[];
    hasNext: boolean;
}

interface CashAmountRequest {
    requestId: string;
    amount: string;
}

export const cashApi = {
    async recentSessions(signal: AbortSignal) {
        const { data } = await api.get<CashSession[]>('/cash', { signal });
        return data;
    },
    async movements(sessionId: number, page: number, signal: AbortSignal) {
        const { data } = await api.get<CashMovementPage>(`/cash/sessions/${sessionId}/movements`, {
            params: { page },
            signal,
        });
        return data;
    },
    async open(request: CashAmountRequest) {
        await api.post('/cash/sessions', request);
    },
    async record(sessionId: number, request: CashAmountRequest & { kind: CashMovementKind; description: string }) {
        await api.post(`/cash/sessions/${sessionId}/movements`, request);
    },
    async close(sessionId: number, request: CashAmountRequest & { movementCount: number }) {
        await api.post(`/cash/sessions/${sessionId}/close`, request);
    },
};
