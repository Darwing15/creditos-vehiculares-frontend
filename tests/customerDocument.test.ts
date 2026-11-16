import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCustomerDocument, customerDocumentPattern } from '../src/utils/customerDocument.ts';

test('CE admite entre 1 y 15 caracteres alfanuméricos y conserva ceros', () => {
    const ce = new RegExp(`^(?:${customerDocumentPattern('CE')})$`);
    for (const input of ['1', '00001234', 'ab00123', 'ABC123456789012']) {
        assert.equal(ce.test(normalizeCustomerDocument(input, 'CE')), true, input);
    }
    assert.equal(normalizeCustomerDocument('ab00123', 'CE'), 'AB00123');
});

test('CE inválido conserva caracteres para mostrar el error sin truncar ni borrar', () => {
    const ce = new RegExp(`^(?:${customerDocumentPattern('CE')})$`);
    for (const input of ['', '1234567890123456', 'AB-123', 'AB 123', 'ABÑ123', 'ABß123']) {
        const normalized = normalizeCustomerDocument(input, 'CE');
        assert.equal(ce.test(normalized), false, input);
        assert.equal(normalized.length, input.length);
    }
});

test('DNI conserva los ocho dígitos y sus ceros iniciales', () => {
    assert.equal(normalizeCustomerDocument('00a12345678', 'DNI'), '00123456');
    const dni = new RegExp(`^(?:${customerDocumentPattern('DNI')})$`);
    assert.equal(dni.test('00123456'), true);
    assert.equal(dni.test('0012345'), false);
});