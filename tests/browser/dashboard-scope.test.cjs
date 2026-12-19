const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('Un supervisor consulta sedes sin cambiar la campana de su sede operativa', { timeout: 45000 }, async () => {
    /* Arrange */
    const dist = path.resolve(__dirname, '../../dist');
    const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
    try {
        const page = await browser.newPage({ viewport: { width: 1366, height: 860 } });
        const date = '2026-12-17';
        const user = {
            id: 4, fullName: 'SUPERVISOR', email: 'supervisor@example.invalid', roleId: 7, roleName: 'LECTOR',
            branchId: 1, branchName: 'SEDE TOCACHE', permissions: ['payments:read', 'dashboard:all-branches'],
        };
        const payment = {
            code: 'pago-001', customerName: 'CLIENTE NORTE', creditNumber: 'CRE-01', branchName: 'SEDE NORTE',
            installmentNumber: 2, currency: 'PEN', amount: 520.25, method: 'CASH', paidAt: date + 'T14:00:00Z',
        };
        const notices = Array.from({ length: 9 }, (_, index) => ({
            customerName: 'CLIENTE LOCAL ' + (index + 1), creditNumber: 'CRE-00' + (index + 1),
            dueDate: index === 0 ? date : '2026-12-24', currency: index === 0 ? 'PEN' : 'USD', balance: 450.25,
            installmentNumber: 2,
        }));
        const history = [];
        const summaries = [];
        const alerts = [];
        let failOnce = false;
        const origin = 'https://panel.example.invalid';
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            const params = Object.fromEntries(url.searchParams);
            if (url.pathname.startsWith('/assets/')) return route.fulfill({ path: path.join(dist, 'assets', path.basename(url.pathname)) });
            if (!url.pathname.startsWith('/api/')) return route.fulfill({ path: path.join(dist, 'index.html') });
            switch (url.pathname) {
                case '/api/auth/login':
                case '/api/auth/renew':
                    return route.fulfill({ json: { token: 'prueba', tokenType: 'Bearer', expiresIn: 600 } });
                case '/api/auth/me':
                    return route.fulfill({ json: user });
                case '/api/dashboard/branches':
                    return route.fulfill({
                        json: [
                            { id: 1, code: 'TOC', name: user.branchName, active: true },
                            { id: 2, code: 'NOR', name: payment.branchName, active: false },
                        ]
                    });
                case '/api/dashboard':
                    summaries.push(params.branch);
                    return route.fulfill({
                        json: {
                            date, credit: null, collections: {
                                overdueInstallments: params.branch === 'ALL' ? 8 : 3, monthlyIncome: [],
                                recentPayments: params.branch ? [payment] : [],
                            },
                        }
                    });
                case '/api/dashboard/payments':
                    history.push(params);
                    return route.fulfill({ json: { items: [payment], totalElements: 1 } });
                case '/api/collections/upcoming': {
                    alerts.push(params);
                    if (failOnce) {
                        failOnce = false;
                        return route.fulfill({ status: 503, json: {} });
                    }
                    const start = Number(params.page) * Number(params.size);
                    const items = notices.slice(start, start + Number(params.size));
                    return route.fulfill({ json: { items, date, totalElements: notices.length } });
                }
                default: throw new Error('Solicitud no prevista ' + url.pathname);
            }
        });

        /* Act */
        await page.goto(origin + '/login');
        await page.locator('input[type=email]').fill(user.email);
        await page.locator('#login-password').fill('clave-de-prueba');
        await page.locator('form button[type=submit]').click();
        await page.getByText('SEDE TOCACHE · 17/12/2026').waitFor();
        const scope = page.getByLabel('Sede del panel');
        const bell = page.getByRole('button', { name: /Notificaciones de vencimientos/ });
        await bell.filter({ hasText: '9' }).waitFor();
        const firstCount = alerts.slice();
        await scope.selectOption('2');
        await page.getByText('SEDE NORTE · 17/12/2026').waitFor();
        const inactive = await scope.locator('option:checked').textContent();
        const show = page.getByRole('button', { name: 'Ver todas las transacciones' });
        await show.click();
        await page.getByText('CRE-01', { exact: true }).waitFor();
        await scope.selectOption('ALL');
        await page.getByText('Todas las sedes · 17/12/2026').waitFor();
        const reset = await page.getByRole('region', { name: 'Historial de cobranzas' }).count();
        await show.click();
        await page.getByRole('cell', { name: 'SEDE NORTE' }).waitFor();
        const [download] = await Promise.all([page.waitForEvent('download'), page.getByText('Exportar Reporte').click()]);
        const csv = fs.readFileSync(await download.path(), 'utf8');
        await page.setViewportSize({ width: 375, height: 720 });
        await bell.click();
        const panel = page.getByRole('region', { name: 'Vencimientos de cuotas' });
        await panel.getByText('CLIENTE LOCAL 1', { exact: true }).waitFor();
        const panelText = await panel.innerText();
        const bounds = await panel.boundingBox();
        await panel.getByRole('button', { name: 'Siguiente' }).click();
        await panel.getByText('CLIENTE LOCAL 9').waitFor();
        const last = await panel.innerText();
        failOnce = true;
        const refresh = panel.getByRole('button', { name: 'Actualizar avisos' });
        await refresh.click();
        await panel.getByRole('alert').waitFor();
        const staleNames = await panel.getByText('CLIENTE LOCAL 9').count();
        notices.length = 0;
        await refresh.click();
        await panel.getByText(/No hay cuotas pendientes/).waitFor();
        await page.keyboard.press('Escape');
        await panel.waitFor({ state: 'hidden' });
        await scope.selectOption('');
        await page.getByText('SEDE TOCACHE · 17/12/2026').waitFor();

        /* Assert */
        assert.match(inactive, /inactiva/);
        assert.deepEqual(summaries, [undefined, '2', 'ALL', undefined]);
        assert.deepEqual(history, [{ branch: '2', page: '0', size: '20' }, { branch: 'ALL', page: '0', size: '20' }]);
        assert.equal(reset, 0);
        assert.ok(csv.includes('"Todas las sedes","Cuotas en mora"'));
        assert.ok(csv.includes('"SEDE NORTE","Cobranza reciente"'));
        assert.deepEqual(firstCount, [{ page: '0', size: '0' }]);
        assert.ok(alerts.every(request => !('branch' in request)));
        assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 375);
        assert.match(panelText, /SEDE TOCACHE/);
        assert.match(panelText, /Hoy · 17\/12\/2026/);
        assert.match(panelText, /450\.25/);
        assert.match(last, /24\/12\/2026/);
        assert.equal(staleNames, 0);
        assert.equal(await page.getByText('CLIENTE NORTE').count(), 0);
        assert.equal(await page.getByText('Créditos Activos').count(), 0);
        assert.equal(await page.getByRole('link', { name: 'Sucursales' }).count(), 0);
    } finally {
        await browser.close();
    }
});
