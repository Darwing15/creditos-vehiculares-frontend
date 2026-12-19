const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

['TRANSFER', 'YAPE', 'CASH'].forEach(method => test(`Cobranza conserva la clave y actualiza los saldos al reintentar un pago con ${method}`, { timeout: 45_000 }, async () => {
    /* Arrange */
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((request, response) => {
        const pathname = new URL(request.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { response.writeHead(404); response.end(); }).pipe(response);
    });

    const creditCode = 'e01a3342-9dc2-4562-8168-31c463a53c4f';
    const paymentCode = 'ff2a9218-56a3-4229-8f15-7dd8aeba8ab3';
    const cashPayment = method === 'CASH';
    const item = {
        creditCode, creditNumber: 'CRE-001', installmentNumber: 1, customerName: 'ROSA QUISPE',
        phone: '945 123 789', currency: 'PEN', dueDate: '2026-11-12', balance: 485.50, daysOverdue: 5,
    };
    const user = {
        id: 1, fullName: 'OPERADOR', email: 'cobranza@example.invalid',
        roleId: 2, roleName: 'COBRANZA', branchId: 1, branchName: 'SUCURSAL CENTRAL',
    };
    let browser;
    let firstAttempt;
    let retryAttempt;
    let collected = 0;
    let requests = 0;
    const searches = [];

    try {
        await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        browser = await chromium.launch({
            headless: true,
            ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
        });

        async function openCollections(permissions) {
            const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
            await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
            await page.route('**/api/**', async route => {
                const request = route.request();
                const url = new URL(request.url());
                if (request.method() === 'POST' && ['/api/auth/login', '/api/auth/renew'].includes(url.pathname)) {
                    return route.fulfill({
                        json: {
                            token: 'token-prueba',
                            tokenType: 'Bearer',
                            expiresIn: 600
                        }
                    });
                }
                if (url.pathname === '/api/collections/upcoming')
                    return route.fulfill({ json: { date: '2026-11-19', items: [], totalElements: 0 } });
                if (url.pathname.endsWith('/dashboard'))
                    return route.fulfill({
                        json: {
                            date: '2026-11-18',
                            credit: null,
                            collections: {
                                overdueInstallments: 0,
                                monthlyIncome: [],
                                recentPayments: []
                            }
                        }
                    });
                if (url.pathname === '/api/auth/me') {
                    return route.fulfill({ json: { ...user, permissions } });
                }
                if (url.pathname === '/api/cash') {
                    return route.fulfill({
                        json: [{
                            id: 1, openedAt: '2026-11-17T12:00:00Z', closedAt: null,
                            openingAmount: 100, income: collected, expense: 0, expectedAmount: 100 + collected,
                            countedAmount: null, difference: null, movementCount: collected > 0 ? 1 : 0,
                        }],
                    });
                }
                if (url.pathname === '/api/cash/sessions/1/movements') {
                    return route.fulfill({
                        json: {
                            items: collected > 0 ? [{
                                id: 1, kind: 'INCOME', amount: collected,
                                description: 'Pago de cuota CRE-001', recordedAt: '2026-11-17T13:00:00Z',
                            }] : [],
                            hasNext: false,
                        },
                    });
                }
                if (url.pathname === '/api/collections') {
                    const search = url.searchParams.get('search');
                    const band = url.searchParams.get('band');
                    searches.push({ search, band });
                    const matches = item.customerName.toLowerCase().includes(search.toLowerCase())
                        && (band === 'ALL' || band === 'LIGHT');
                    return route.fulfill({
                        json: {
                            date: '2026-11-17',
                            items: matches ? [item] : [],
                            totalElements: matches ? 1 : 0,
                            totals: [{
                                currency: 'PEN',
                                overdueBalance: item.balance,
                                dueToday: 0,
                                recoveredToday: collected
                            }],
                        }
                    });
                }
                if (url.pathname === `/api/collections/${creditCode}/installments/1/payments`) {
                    const payload = request.postDataJSON();
                    requests++;
                    if (!firstAttempt) {
                        firstAttempt = payload;
                        collected += Number(payload.amount);
                        item.balance -= Number(payload.amount);
                        return route.abort('failed');
                    }
                    retryAttempt = payload;
                    return route.fulfill({
                        json: {
                            code: paymentCode,
                            amount: collected,
                            balanceAfter: item.balance
                        }
                    });
                }
                throw new Error(`API no prevista ${request.method()} ${url.pathname}`);
            });
            await page.goto(base + '/login');
            await page.locator('input[type=email]').fill(user.email);
            await page.locator('#login-password').fill('clave-de-prueba');
            await page.locator('form button[type=submit]').click();
            await page.waitForURL('**/dashboard');
            await page.getByRole('link', { name: 'Cobranza', exact: true }).click();
            await page.getByText(item.customerName).waitFor();
            return page;
        }

        /* Act */
        const page = await openCollections(['payments:read', 'payments:write', ...(cashPayment ? ['cash:read'] : [])]);
        if (cashPayment) {
            await page.getByRole('link', { name: 'Caja', exact: true }).click();
            await page.getByText('Esta sesión todavía no tiene movimientos.').waitFor();
            await page.getByRole('link', { name: 'Cobranza', exact: true }).click();
        }
        await page.getByLabel('Buscar cliente o número de crédito').fill('ROSA');
        await page.getByLabel('Tramo de mora').selectOption('LIGHT');
        await page.getByRole('button', { name: 'Pago', exact: true }).click();
        const modal = page.getByRole('dialog', { name: 'Registrar pago' });
        await modal.getByLabel('Medio de pago').selectOption(method);
        await modal.getByLabel('Importe (PEN)').fill('50.25');
        if (!cashPayment) await modal.getByLabel('Número de operación').fill('OP-123');
        await modal.getByRole('button', { name: 'Confirmar pago' }).click();
        await modal.getByRole('alert').waitFor();
        const operation = { ...firstAttempt };
        const [renewal] = await Promise.all([
            page.waitForResponse(response => response.url() === base + '/api/auth/renew'
                && response.request().method() === 'POST'),
            modal.getByRole('button', { name: 'Cerrar' }).click(),
        ]);
        await page.getByRole('button', { name: 'Confirmar estado' }).click();
        const amountLockedDuringRetry = await modal.getByLabel('Importe (PEN)').isDisabled();
        await modal.getByRole('button', { name: 'Reintentar pago' }).click();
        await page.getByText(paymentCode, { exact: false }).waitFor();
        await page.getByText(item.customerName).waitFor();

        const reader = await openCollections(['payments:read']);

        /* Assert */
        assert.equal(renewal.status(), 200);
        assert.equal(amountLockedDuringRetry, true);
        assert.deepEqual(searches.find(search => search.band === 'LIGHT'), { search: 'ROSA', band: 'LIGHT' });
        assert.deepEqual(operation, {
            requestId: firstAttempt.requestId,
            amount: '50.25',
            method,
            ...(cashPayment ? {} : { reference: 'OP-123' }),
        });
        assert.match(firstAttempt.requestId, /^[a-f0-9-]{36}$/);
        assert.deepEqual(retryAttempt, operation);
        assert.equal(collected, 50.25);
        assert.equal(requests, 2);
        assert.match(await page.getByRole('row', { name: /ROSA QUISPE/ }).textContent(), /435\.25/);
        assert.match(await page.getByText('Recuperado hoy', { exact: true }).locator('..').textContent(), /50\.25/);
        assert.equal(await page.getByRole('link', { name: 'Abrir WhatsApp de ROSA QUISPE' }).getAttribute('href'),
            'https://wa.me/51945123789');
        assert.equal(await reader.getByRole('button', { name: 'Pago', exact: true }).count(), 0);
        assert.equal(await reader.getByRole('note', { name: 'Vista de demostración' }).count(), 0);
        if (cashPayment) {
            await page.getByRole('link', { name: 'Caja', exact: true }).click();
            const movements = page.getByRole('region', { name: 'Movimientos' });
            const payment = movements.getByRole('row', { name: /Pago de cuota CRE-001/ });
            assert.match(await payment.textContent(), /50\.25/);
            assert.equal(await movements.getByRole('row').count(), 2);
            assert.match(await page.getByText('Efectivo esperado', { exact: true }).locator('..').textContent(), /150\.25/);
        }
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
}));
