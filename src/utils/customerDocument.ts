/** 
 * Formato de captura: DNI de ocho digitos; CE de 1 a 15 letras o digitos ASCII. 
 * @author DarwinG 
 */
export function normalizeCustomerDocument(value: string, type: string): string {
    if (type === 'DNI') return value.replace(/[^0-9]/g, '').slice(0, 8);
    // Solo convertir letras ASCII: no transformar caracteres invalidos en otra identidad.
    return value.replace(/[a-z]/g, char => char.toUpperCase());
}

export function customerDocumentPattern(type: string): string {
    return type === 'CE' ? '[A-Z0-9]{1,15}' : '[0-9]{8}';
}