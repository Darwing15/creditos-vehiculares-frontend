import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uppercaseText, uppercaseUncontrolled } from '../src/utils/uppercase.ts';

test('convierte texto, tildes y modelos conservando números y signos', () => {
    assert.equal(uppercaseText('José Muñoz, av. Perú 123 / ns200'), 'JOSÉ MUÑOZ, AV. PERÚ 123 / NS200');
});

test('actualiza el valor y conserva la posición lógica al expandir una letra', () => {
    let range: number[] = [];
    const input = {
        value: 'aßx', selectionStart: 2, selectionEnd: 2,
        setSelectionRange: (start: number, end: number) => { range = [start, end]; }
    };
    uppercaseUncontrolled({ nativeEvent: { isComposing: false }, currentTarget: input } as never);
    assert.equal(input.value, 'ASSX');
    assert.deepEqual(range, [3, 3]);
});

test('no modifica texto mientras la composición está en curso', () => {
    const input = { value: 'ñ', selectionStart: 1, selectionEnd: 1, setSelectionRange() { } };
    uppercaseUncontrolled({ nativeEvent: { isComposing: true }, currentTarget: input } as never);
    assert.equal(input.value, 'ñ');
});
