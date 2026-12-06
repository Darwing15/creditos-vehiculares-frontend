import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCreditDueDate, formatCreditResolution } from '../src/utils/creditDates.ts';

test('el instante Unix decimal anterior y el nuevo ISO representan la misma hora de Lima', () => {
    const oldResponse = formatCreditResolution(1794877102.054308);
    assert.equal(oldResponse, formatCreditResolution('2026-11-17T00:58:22.054Z'));
    assert.match(oldResponse ?? '', /16 nov\. 2026/);
    assert.doesNotMatch(oldResponse ?? '', /1970/);
});

test('un instante inválido o sin zona no se muestra como una fecha válida', () => {
    for (const input of [null, '', 'texto', '2026-11-17T00:00:00', NaN, Infinity, 1e100]) {
        assert.equal(formatCreditResolution(input), null);
    }
});

test('la fecha de calendario ISO y el arreglo anterior se muestran en día mes año', () => {
    assert.equal(formatCreditDueDate([2026, 12, 16]), '16/12/2026');
    assert.equal(formatCreditDueDate('2027-01-06'), '06/01/2027');
    assert.equal(formatCreditDueDate('2024-02-29'), '29/02/2024');
});

test('no se muestran ni aceptan fechas de calendario imposibles o incompletas', () => {
    for (const input of [[2026, 2, 29], [2026, 1], [2026, 1, 1, 0], [2026, 1.5, 1],
        '2026-02-29', '2026-13-01', '2026-1-01', null, 20261216]) {
        assert.equal(formatCreditDueDate(input), null);
    }
});
