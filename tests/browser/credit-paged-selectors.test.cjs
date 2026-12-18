const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('solicitud: conserva la selección al paginar y actualiza los vehículos al volver a abrir', async () => {
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((req, res) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { res.writeHead(404); res.end(); }).pipe(res);
    });
    let browser;
    const requests = [], submissions = [];
    try {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
        const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
        const user = {
            id: 1,
            fullName: 'OPERADOR',
            email: 'demo@example.com',
            roleId: 1,
            roleName: 'ADMIN',
            branchId: 1,
            branchName: 'CENTRAL',
            permissions: ['credit-applications:read', 'credit-applications:create', 'customers:read', 'vehicles:read']
        };
        const customers = Array.from({ length: 14 }, (_, i) => ({
            id: i + 1,
            customerCode: `cliente-${i + 1}`,
            fullName: `CLIENTE ${String(i + 1).padStart(2, '0')}`,
            documentType: 'DNI',
            documentNumber: String(i + 1).padStart(8, '0'),
            branchId: 1,
            active: true
        }));
        const vehicles = Array.from({ length: 14 }, (_, i) => ({
            id: i + 101,
            vehicleCode: `vehiculo-${i + 101}`,
            vehicleType: 'MOTO',
            brand: 'MARCA',
            model: `MODELO${i + 101}`,
            referencePrice: 4500 + i,
            status: 'AVAILABLE',
            branchId: 1
        }));
        let errorCustomer = false;
        await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
        await page.route('**/api/**', async route => {
            const req = route.request(), url = new URL(req.url()), p = url.pathname;
            if (p.endsWith('/auth/login') || p.endsWith('/auth/renew'))
                return route.fulfill({
                    json: {
                        token: 'token',
                        tokenType: 'Bearer',
                        expiresIn: 600
                    }
                });
            if (p.endsWith('/dashboard'))
                return route.fulfill({ json: { date: '2026-11-18', credit: { activeCredits: 0, totalSales: 0, monthlySales: [] }, collections: null } });
            if (p === '/api/settings/credit-limits')
                return route.fulfill({ json: { maxInstallments: 12 } });
            if (p.endsWith('/auth/me')) return route.fulfill({ json: user });
            if (p.endsWith('/customers/page') || p.endsWith('/vehicles/page')) {
                const isCustomer = p.endsWith('/customers/page');
                const q = (url.searchParams.get('q') || '').toLowerCase();
                const n = Number(url.searchParams.get('page') || 0), size = Number(url.searchParams.get('size'));
                const status = url.searchParams.get('status');
                requests.push({ type: isCustomer ? 'cliente' : 'vehículo', page: n, size, status });
                if (isCustomer && errorCustomer)
                    return route.fulfill({ status: 500, json: {} });
                if (isCustomer && q === 'tardio') {
                    await new Promise(resolve => setTimeout(resolve, 1200));
                    try {
                        await route.fulfill({
                            json: {
                                items: [customers[1]],
                                page: 0,
                                size,
                                totalElements: 1,
                                totalPages: 1
                            }
                        });
                    } catch { /* cancelada */ }
                    return;
                }
                const found = (isCustomer ? customers : vehicles).filter(item => {
                    if (!isCustomer && item.status !== status) return false;
                    const text = isCustomer ? `${item.fullName} ${item.documentNumber}` : `${item.brand} ${item.model}`;
                    return text.toLowerCase().includes(q);
                });
                return route.fulfill({
                    json: {
                        items: found.slice(n * size, (n + 1) * size),
                        page: n,
                        size,
                        totalElements: found.length,
                        totalPages: Math.ceil(found.length / size)
                    }
                });
            }
            if (p.endsWith('/customers') || p.endsWith('/vehicles'))
                return route.fulfill({ json: [] });
            if (p.endsWith('/credit-applications/simulations'))
                return route.fulfill({
                    json: {
                        currency: 'PEN',
                        financedAmount: 3513,
                        compensatoryInterestRate: 1.5,
                        monthlyCompensatoryInterestAmount: 10,
                        installmentCount: 6,
                        estimatedMonthlyInstallment: 600
                    }
                });
            if (p.endsWith('/credit-applications/page'))
                return route.fulfill({
                    json: {
                        items: [],
                        page: 0,
                        size: 10,
                        totalElements: 0,
                        totalPages: 0
                    }
                });
            if (p.endsWith('/credit-applications')) {
                if (req.method() === 'POST') {
                    const submission = req.postDataJSON();
                    submissions.push(submission);
                    vehicles.find(item => item.id === submission.vehicleId).status = 'RESERVED';
                    return route.fulfill({ json: {} });
                }
                return route.fulfill({ json: [] });
            }
            return route.fulfill({ status: 404, json: {} });
        });
        await page.goto(base + '/login');
        await page.locator('input[type=email]').fill('demo@example.com');
        await page.locator('#login-password').fill('clavePrueba#123456');
        await page.locator('form button[type=submit]').click();
        await page.waitForURL('**/dashboard');
        await page.getByRole('link', { name: 'Créditos' }).click();
        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByRole('button', { name: 'Nueva solicitud' }).click();
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('button', { name: 'Página siguiente: Cliente solicitante' }).waitFor({ state: 'visible' });
        await dialog.getByRole('button', { name: 'Página siguiente: Cliente solicitante' }).click();
        await dialog.getByLabel('Cliente solicitante', { exact: true }).selectOption('14');
        await dialog.getByRole('button', { name: 'Página siguiente: Vehículo a financiar' }).click();
        await dialog.getByLabel('Vehículo a financiar', { exact: true }).selectOption('114');
        assert.equal(await dialog.getByLabel('Precio de venta (S/)').inputValue(), '4,513.00');

        await dialog.getByRole('button', { name: 'Página anterior: Cliente solicitante' }).click();
        await dialog.getByText('14 resultado(s) · Se conserva la selección · Página 1 de 2', { exact: true }).waitFor();
        assert.equal(await dialog.getByLabel('Cliente solicitante', { exact: true }).inputValue(), '14');
        // El filtro puede no incluir la seleccion, pero esta se conserva.
        await dialog.getByLabel('Buscar cliente').fill('no existe');
        await dialog.getByText(/0 resultado\(s\) · Se conserva la selección/).waitFor();
        assert.equal(await dialog.getByLabel('Cliente solicitante', { exact: true }).inputValue(), '14');
        await dialog.getByLabel('Buscar vehículo disponible').fill('no existe');
        await dialog.getByText(/0 resultado\(s\) · Se conserva la selección/).last().waitFor();
        assert.equal(await dialog.getByLabel('Vehículo a financiar', { exact: true }).inputValue(), '114');
        // Una respuesta tardia no sustituye la busqueda mas reciente.
        const late = page.waitForRequest(req => new URL(req.url()).searchParams.get('q') === 'tardio');
        await dialog.getByLabel('Buscar cliente').fill('tardio');
        await late;
        await dialog.getByLabel('Buscar cliente').fill('cliente 14');
        await dialog.getByRole('option', { name: /CLIENTE 14/ }).waitFor({ state: 'attached' });
        await page.waitForTimeout(1400);
        assert.equal(await dialog.getByLabel('Cliente solicitante', { exact: true }).inputValue(), '14');
        assert.equal(await dialog.getByRole('option', { name: /CLIENTE 02/ }).count(), 0);
        // Error y reintento no deben borrar lo seleccionado.
        errorCustomer = true;
        await dialog.getByLabel('Buscar cliente').fill('falla');
        await dialog.getByRole('alert').waitFor();
        assert.equal(await dialog.getByLabel('Cliente solicitante', { exact: true }).inputValue(), '14');
        errorCustomer = false;
        await dialog.getByRole('button', { name: 'Reintentar búsqueda: Cliente solicitante' }).click();
        await dialog.getByText(/0 resultado\(s\) · Se conserva la selección/).first().waitFor();
        await dialog.getByLabel('Cuota inicial (S/)').fill('1000');
        await dialog.getByText('S/ 600.00', { exact: true }).waitFor();
        await dialog.getByRole('button', { name: 'Registrar solicitud' }).click();
        await dialog.waitFor({ state: 'hidden' });
        assert.equal(submissions.length, 1);
        assert.equal(submissions[0].customerId, 14);
        assert.equal(submissions[0].vehicleId, 114);
        assert.equal(submissions[0].vehiclePrice, 4513);
        assert.ok(requests.some(r => r.type === 'cliente' && r.page === 1));
        assert.ok(requests.some(r => r.type === 'vehículo' && r.page === 1));
        assert.ok(requests.every(r => r.size === 10));
        assert.ok(requests.filter(r => r.type === 'vehículo').every(r => r.status === 'AVAILABLE'));
        await page.getByRole('button', { name: 'Nueva solicitud' }).click();
        await dialog.getByLabel('Cliente solicitante', { exact: true }).waitFor();
        assert.equal(await dialog.getByLabel('Cliente solicitante', { exact: true }).inputValue(), '');
        const vehicle = dialog.getByLabel('Vehículo a financiar', { exact: true });
        assert.equal(await vehicle.inputValue(), '');
        await dialog.getByRole('button', { name: 'Página siguiente: Vehículo a financiar' }).click();
        await dialog.getByText('13 resultado(s) · Página 2 de 2', { exact: true }).waitFor();
        assert.equal(await vehicle.locator('option[value="114"]').count(), 0);
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
