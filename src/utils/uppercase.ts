/** 
 * Conversion de texto para campos expresamente designados como mayusculas. 
 * @author DarwinG
 */
export function uppercaseText(value: string): string {
    return value.toLocaleUpperCase('es-PE');
}

/** Controles no controlados por React; respeta composicion y posicion del cursor. */
export function uppercaseUncontrolled(event: React.FormEvent<HTMLInputElement | HTMLTextAreaElement>): void {
    if ((event.nativeEvent as InputEvent).isComposing) return;
    const input = event.currentTarget;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const original = input.value;
    const updated = uppercaseText(original);
    if (updated === original) return;
    input.value = updated;
    if (start !== null && end !== null) {
        input.setSelectionRange(uppercaseText(original.slice(0, start)).length,
            uppercaseText(original.slice(0, end)).length);
    }
}