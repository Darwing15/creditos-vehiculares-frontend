const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('solicitud: simula, bloquea errores, ignora respuestas tardías y reinicia el formulario', async () => {
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((req, res) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { res.writeHead(404); res.end(); }).pipe(res);
    });
    let browser;
    const submissions = [];
    const applications = [];
    try {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        browser = await chromium.launch({
            headless: true,
            ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
        });
        const page = await browser.newPage();
        const user = {
            id: 1, fullName: 'OPERADOR', email: 'demo@example.com', roleId: 1, roleName: 'ADMIN',
            branchId: 1, branchName: 'CENTRAL', permissions: ['credit-applications:read', 'credit-applications:create', 'customers:read', 'vehicles:read']
        };
        const customer = { id: 1, customerCode: 'cliente', fullName: 'CLIENTE PRUEBA', documentType: 'DNI', documentNumber: '00000001', branchId: 1, active: true };
        const vehicle = { id: 2, vehicleCode: 'vehiculo', vehicleType: 'MOTO', brand: 'HONDA', model: 'WAVE', referencePrice: 11500, status: 'AVAILABLE', branchId: 1 };
        // Bloquear cualquier conexion externa incluso si cambia la configuracion del frontend.
        await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
        await page.route('**/api/**', async route => {
            const req = route.request();
            const { pathname, searchParams } = new URL(req.url());
            if (pathname.endsWith('/auth/login'))
                return route.fulfill({
                    json: {
                        token: 'token-prueba',
                        tokenType: 'Bearer',
                        expiresIn: 600
                    }
                });
            if (pathname.endsWith('/dashboard'))
                return route.fulfill({ json: { date: '2026-11-18', credit: { activeCredits: 0, totalSales: 0, monthlySales: [] }, collections: null } });
            if (pathname === '/api/settings/credit-limits')
                return route.fulfill({ json: { maxInstallments: 5 } });
            if (pathname.endsWith('/auth/me'))
                return route.fulfill({ json: user });
            if (pathname.endsWith('/auth/renew'))
                return route.fulfill({
                    json: {
                        token: 'token-renovado',
                        tokenType: 'Bearer',
                        expiresIn: 600
                    }
                });
            if (pathname.endsWith('/customers/page'))
                return route.fulfill({
                    json: {
                        items: [customer],
                        page: 0,
                        size: 10,
                        totalElements: 1,
                        totalPages: 1
                    }
                });
            if (pathname.endsWith('/vehicles/page'))
                return route.fulfill({
                    json: {
                        items: [vehicle],
                        page: 0,
                        size: 10,
                        totalElements: 1,
                        totalPages: 1
                    }
                });
            if (pathname.endsWith('/customers'))
                return route.fulfill({ json: [customer] });
            if (pathname.endsWith('/vehicles'))
                return route.fulfill({ json: [vehicle] });
            if (pathname.endsWith('/credit-applications/simulations')) {
                const data = req.postDataJSON();
                if (data.downPayment === 11499)
                    return route.fulfill({
                        status: 400,
                        json: {
                            errorCode: 'CREDIT_APPLICATION_UNFEASIBLE_INSTALLMENTS'
                        }
                    });
                // La primera respuesta exitosa llega despues de la solicitud siguiente.
                if (data.downPayment === 1000) await new Promise(resolve => setTimeout(resolve, 1500));
                return route.fulfill({
                    json: {
                        currency: 'PEN',
                        financedAmount: vehicle.referencePrice - data.downPayment,
                        compensatoryInterestRate: 1.5,
                        monthlyCompensatoryInterestAmount: 10,
                        installmentCount:
                            data.installmentCount,
                        estimatedMonthlyInstallment:
                            data.downPayment === 1000 ? 999 : 1890
                    }
                }).catch(() => { });
            }
            if (pathname.endsWith('/credit-applications/page')) {
                const items = applications.filter(item => item.application.status === searchParams.get('status'));
                return route.fulfill({
                    json: {
                        items,
                        page: 0,
                        size: 10,
                        totalElements: items.length,
                        totalPages: items.length ? 1 : 0
                    }
                });
            }
            if (pathname.endsWith('/credit-applications')) {
                if (req.method() === 'POST') {
                    const payload = req.postDataJSON();
                    submissions.push(payload);
                    const application = {
                        ...payload, applicationCode: 'sol-nueva', applicationNumber: 'SOL-NUEVA',
                        status: 'PENDING', branchId: user.branchId,
                        financedAmount: payload.vehiclePrice - payload.downPayment,
                    };
                    applications.push({ application, customerName: customer.fullName, vehicleName: 'HONDA WAVE' });
                    return route.fulfill({ status: 201, json: application });
                }
                return route.fulfill({ json: [] });
            }
            throw new Error(`Solicitud de API simulada no prevista: ${req.method()} ${pathname}`);
        });
        await page.goto(base + '/login');
        await page.locator('input[type=email]').fill('demo@example.com');
        await page.locator('#login-password').fill('clave-de-prueba');
        await page.locator('form button[type=submit]').click();
        await page.waitForURL('**/dashboard');
        await page.getByRole('link', { name: 'Créditos' }).click();
        await page.getByText('No hay solicitudes para este filtro.').waitFor();
        await page.getByRole('button', { name: 'Nueva solicitud' }).click();
        const dialog = page.getByRole('dialog');
        const terms = dialog.locator('select').filter({ has: page.locator('option[value="5"]') });
        await terms.waitFor();
        assert.deepEqual(await terms.locator('option').allTextContents(), ['1 mes', '2 meses', '3 meses', '4 meses', '5 meses']);
        assert.equal(await terms.inputValue(), '5');
        const submit = dialog.getByRole('button', { name: 'Registrar solicitud' });
        await dialog.getByLabel('Cliente solicitante', { exact: true }).selectOption('1');
        await dialog.getByLabel('Vehículo a financiar', { exact: true }).selectOption('2');
        await dialog.getByRole('option', { name: 'HONDA WAVE · S/ 11,500.00' }).waitFor({ state: 'attached' });
        assert.equal(await dialog.getByLabel('Precio de venta (S/)').inputValue(), '11,500.00');
        const down = dialog.getByLabel('Cuota inicial (S/)');
        await down.fill('11499');
        await dialog.getByText(/monto financiado es demasiado bajo/i).waitFor();
        assert.equal(await submit.isDisabled(), true);
        const slowRequest = page.waitForRequest(req => req.url().endsWith('/simulations') && req.postDataJSON().downPayment === 1000);
        await down.fill('1,000.00');
        await slowRequest;
        assert.equal(await submit.isDisabled(), true);
        await down.fill('2500.50');
        await down.blur();
        assert.equal(await down.inputValue(), '2,500.50');
        await dialog.getByText('Monto a financiar: S/ 8,999.50', { exact: true }).waitFor();
        await dialog.getByText('S/ 1,890.00', { exact: true }).waitFor();
        assert.equal(await submit.isEnabled(), true);
        await page.waitForTimeout(1600);
        assert.equal(await dialog.getByText('S/ 1,890.00', { exact: true }).count(), 1);
        assert.equal(await dialog.getByText('S/ 999.00', { exact: true }).count(), 0);
        await submit.click();
        await dialog.waitFor({ state: 'hidden' });
        await page.getByRole('cell', { name: 'SOL-NUEVA', exact: true }).waitFor();
        assert.equal(submissions.length, 1);
        assert.equal(submissions[0].vehiclePrice, 11500);
        assert.equal(submissions[0].downPayment, 2500.50);
        assert.equal(submissions[0].customerId, 1);
        assert.equal(submissions[0].vehicleId, 2);
        assert.equal(submissions[0].installmentCount, 5);
        await page.getByRole('button', { name: 'Nueva solicitud' }).click();
        await dialog.getByLabel('Cliente solicitante', { exact: true }).waitFor();
        assert.equal(await dialog.getByLabel('Cliente solicitante', { exact: true }).inputValue(), '');
        assert.equal(await dialog.getByLabel('Cuota inicial (S/)').inputValue(), '');
        assert.equal(await submit.isDisabled(), true);
        // Cerrar con una simulacion en curso no debe contaminar el siguiente formulario.
        await dialog.getByLabel('Cliente solicitante', { exact: true }).selectOption('1');
        await dialog.getByLabel('Vehículo a financiar', { exact: true }).selectOption('2');
        const requestBeforeClose = page.waitForRequest(req => req.url().endsWith('/simulations') && req.postDataJSON().downPayment === 1000);
        await dialog.getByLabel('Cuota inicial (S/)').fill('1000');
        await requestBeforeClose;
        await dialog.getByRole('button', { name: 'Cancelar' }).click();
        await dialog.waitFor({ state: 'hidden' });
        await page.getByRole('button', { name: 'Nueva solicitud' }).click();
        await dialog.getByLabel('Cliente solicitante', { exact: true }).waitFor();
        await page.waitForTimeout(1600);
        assert.equal(await dialog.getByLabel('Cuota inicial (S/)').inputValue(), '');
        assert.equal(await dialog.getByText('S/ 999.00', { exact: true }).count(), 0);
        assert.equal(await submit.isDisabled(), true);
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
