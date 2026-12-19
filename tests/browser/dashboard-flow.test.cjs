const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('dashboard reintenta, actualiza el historial paginado y exporta según la sesión', async () => {
    /* Arrange */
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((request, response) => {
        const pathname = new URL(request.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { response.writeHead(404); response.end(); }).pipe(response);
    });
    let browser;
    try {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const base = 'http://127.0.0.1:' + server.address().port;
        browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        const user = {
            id: 1, fullName: 'OPERADOR', email: 'demo@example.invalid', roleId: 1, roleName: 'OPERADOR',
            branchId: 1, branchName: 'CENTRAL', permissions: ['credit-applications:read', 'payments:read'],
        };
        const payments = Array.from({ length: 21 }, (_, index) => ({
            code: randomUUID(), customerName: 'CLIENTE ' + (index + 1), creditNumber: 'CRE-' + (index + 1),
            installmentNumber: 1, currency: index === 0 ? 'USD' : 'PEN', amount: index === 0 ? 125.5 : 50,
            method: index === 0 ? 'TRANSFER' : 'YAPE', paidAt: '2026-11-18T13:00:00Z',
        }));
        const summary = {
            date: '2026-11-18',
            credit: {
                activeCredits: 7, totalSales: 12,
                monthlySales: Array.from({ length: 6 }, (_, index) => ({
                    month: '2026-' + String(index + 6).padStart(2, '0') + '-01',
                    pen: 6500 * index, usd: index === 5 ? 1000 : 0,
                })),
            },
            collections: {
                overdueInstallments: 3,
                monthlyIncome: [{ currency: 'PEN', amount: 1000 }, { currency: 'USD', amount: 125.5 }],
                recentPayments: payments.slice(0, 3),
            },
        };
        let summaryCalls = 0;
        const historyQueries = [];
        const token = { token: 'token-prueba', tokenType: 'Bearer', expiresIn: 600 };
        await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
        await page.route('**/api/**', route => {
            const url = new URL(route.request().url());
            switch (url.pathname) {
                case '/api/auth/login':
                case '/api/auth/renew':
                    return route.fulfill({ json: token });
                case '/api/auth/me':
                    return route.fulfill({ json: user });
                case '/api/auth/logout-all':
                    return route.fulfill({ status: 204 });
                case '/api/collections/upcoming':
                    return route.fulfill({ json: { date: '2026-11-18', items: [], totalElements: 0 } });
                case '/api/dashboard':
                    summaryCalls += 1;
                    if (summaryCalls === 1) return route.fulfill({ status: 503, json: {} });
                    return route.fulfill({
                        json: user.permissions.includes('payments:read')
                            ? summary : { ...summary, collections: null }
                    });
                case '/api/dashboard/payments': {
                    const params = [...url.searchParams.entries()];
                    historyQueries.push(Object.fromEntries(params));
                    if (historyQueries.length === 1) return route.fulfill({ status: 503, json: {} });
                    const start = Number(url.searchParams.get('page')) * Number(url.searchParams.get('size'));
                    return route.fulfill({ json: { items: payments.slice(start, start + 20), totalElements: payments.length } });
                }
                default:
                    throw new Error('API no prevista: ' + url.pathname);
            }
        });

        async function login() {
            await page.locator('input[type=email]').fill(user.email);
            await page.locator('#login-password').fill('clave-de-prueba');
            await page.locator('form button[type=submit]').click();
            await page.waitForURL('**/dashboard');
        }

        /* Act */
        await page.goto(base + '/login');
        await login();
        const failed = await page.getByRole('alert').textContent();
        const exportButton = page.getByRole('button', { name: 'Exportar Reporte' });
        const disabledDuringError = await exportButton.isDisabled();
        await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
        await page.getByText('Créditos Activos').waitFor();
        await page.getByLabel('Moneda de ventas').selectOption('USD');
        const chart = page.getByLabel('Ventas de los últimos seis meses en USD');
        await chart.waitFor();
        const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
        const csv = fs.readFileSync(await download.path(), 'utf8');
        await page.getByRole('button', { name: 'Ver todas las transacciones' }).click();
        const history = page.getByRole('region', { name: 'Historial de cobranzas' });
        const historyError = await history.getByRole('alert').textContent();
        await history.getByRole('button', { name: 'Reintentar historial' }).click();
        await history.getByRole('button', { name: 'Siguiente' }).click();
        await history.getByText('CLIENTE 21', { exact: true }).waitFor();
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth);

        const firstCode = payments[0].code;
        const noDemo = await page.getByRole('note', { name: 'Vista de demostración' }).count();
        const localTitle = await page.getByText('CENTRAL · 18/11/2026').isVisible();
        const income = await page.getByText('Ingresos del Mes').locator('..').textContent();
        const rows = await history.getByRole('row').count();
        const endOfList = await history.getByRole('button', { name: 'Siguiente' }).isDisabled();
        const selectorCount = await page.getByLabel('Sede del panel').count();

        payments.unshift({ ...payments[0], code: randomUUID(), customerName: 'CLIENTE NUEVO' });
        summary.collections.recentPayments = payments.slice(0, 3);
        await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
        await page.getByText('CLIENTE NUEVO', { exact: true }).waitFor();
        await history.getByText('Mostrando 21 a 22 de 22 registros').waitFor();

        await page.setViewportSize({ width: 1440, height: 900 });
        await page.getByTitle('Cerrar todas mis sesiones').click();
        await page.waitForURL('**/login');
        user.permissions = ['credit-applications:read'];

        await login();
        await page.getByText('Créditos Activos').waitFor();
        const [limitedDownload] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
        const limitedCsv = fs.readFileSync(await limitedDownload.path(), 'utf8');

        /* Assert */
        assert.match(failed, /servicio/i);
        assert.match(historyError, /servicio/i);
        assert.equal(disabledDuringError, true);
        assert.equal(noDemo, 0);
        assert.equal(localTitle, true);
        assert.equal(selectorCount, 0);
        assert.match(income, /S\/.*1,000\.00.*USD.*125\.50/);
        assert.ok(csv.startsWith('\uFEFF'));
        assert.match(csv, /"Créditos activos","2026-11-18","",7/);
        assert.match(csv, /"Ventas del mes","2026-11-01","USD",1000/);
        assert.ok(csv.includes(firstCode));
        assert.equal(download.suggestedFilename(), 'dashboard-2026-11-18.csv');
        assert.equal(rows, 2);
        assert.equal(endOfList, true);
        assert.deepEqual(historyQueries, [
            { page: '0', size: '20' }, { page: '0', size: '20' },
            { page: '1', size: '20' }, { page: '1', size: '20' }
        ]);
        assert.equal(await page.getByRole('button', { name: 'Notificaciones no disponibles' }).isDisabled(), true);
        assert.equal(await page.getByText('Últimas Cobranzas').count(), 0);
        assert.equal(await page.getByText('Ingresos del Mes').count(), 0);
        assert.equal(await page.getByRole('button', { name: 'Ver todas las transacciones' }).count(), 0);
        assert.equal(limitedCsv.includes('Cobranza reciente'), false);
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
