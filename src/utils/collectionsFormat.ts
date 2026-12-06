import type { PaymentCurrency } from '../api/collectionsApi';

const money = {
    PEN: new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }),
    USD: new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'USD' }),
};

/** Formatea un saldo en la moneda contractual del credito.
 * @author DarwinG
 */
export function formatCollectionAmount(value: number, currency: PaymentCurrency): string {
    return money[currency].format(value);
}

/** Abre el chat para telefonos moviles peruanos y numeros con prefijo internacional.
 * @author DarwinG
 */
export function whatsappLink(phone: string | null): string | undefined {
    const normalized = phone?.replace(/[ ()-]/g, '');
    if (!normalized) return;
    if (/^9\d{8}$/.test(normalized)) return `https://wa.me/51${normalized}`;
    if (/^519\d{8}$/.test(normalized)) return `https://wa.me/${normalized}`;
    if (/^\+[1-9]\d{7,14}$/.test(normalized)) return `https://wa.me/${normalized.slice(1)}`;
}
