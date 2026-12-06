const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('Caja abre, registra efectivo, recupera un reintento y muestra el arqueo persistido', { timeout: 45_000 }, async () => {
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((request, response) => {
        const pathname = new URL(request.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { response.writeHead(404); response.end(); }).pipe(response);
    });
    const timestamp = '2026-11-17T14:00:00Z';
    const movements = [];
    const user = {
        id: 1, fullName: 'OPERADOR', email: 'caja@example.invalid',
        roleId: 2, roleName: 'CAJA', branchId: 1, branchName: 'SUCURSAL CENTRAL',
        permissions: ['cash:read', 'cash:write'],
    };
    let session;
    let browser;

    try {
        await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        browser = await chromium.launch({
            headless: true,
            ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
        });

        async function login(permissions) {
            const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
            let lostIncomeRequest;
            await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
            await page.route('**/api/**', async route => {
                const request = route.request();
                const pathname = new URL(request.url()).pathname;
                if (pathname === '/api/auth/login')
                    return route.fulfill({ json: { token: 'token-prueba', tokenType: 'Bearer', expiresIn: 600 } });
                if (pathname === '/api/auth/me') 
                    return route.fulfill({ json: { ...user, permissions } });
                if (pathname === '/api/cash') 
                    return route.fulfill({ json: session ? [session] : [] });
                if (request.method() === 'GET' && pathname === '/api/cash/sessions/1/movements')
                    return route.fulfill({ json: { items: movements, hasNext: false } });

                const payload = request.postDataJSON();
                if (pathname === '/api/cash/sessions') {
                    assert.equal(payload.amount, '100.00');
                    session = {
                        id: 1, openedAt: timestamp, closedAt: null,
                        openingAmount: 100, income: 0, expense: 0, expectedAmount: 100,
                        countedAmount: null, difference: null, movementCount: 0,
                    };
                } else if (pathname === '/api/cash/sessions/1/movements') {
                    const amount = Number(payload.amount);
                    if (payload.kind === 'EXPENSE' && amount > session.expectedAmount)
                        return route.fulfill({ status: 409, json: { errorCode: 'CASH_INSUFFICIENT_BALANCE' } });

                    if (payload.kind === 'INCOME' && lostIncomeRequest) {
                        assert.deepEqual(payload, lostIncomeRequest);
                        return route.fulfill({ status: 204 });
                    }
                    const income = payload.kind === 'INCOME';
                    session[income ? 'income' : 'expense'] += amount;
                    session.expectedAmount += income ? amount : -amount;
                    session.movementCount += 1;
                    movements.unshift({
                        id: session.movementCount, kind: payload.kind, description: payload.description, amount, recordedAt: timestamp,
                    });
                    if (income) {
                        lostIncomeRequest = payload;
                        return route.abort('failed');
                    }
                } else if (pathname === '/api/cash/sessions/1/close') {
                    assert.equal(payload.movementCount, 2);
                    assert.equal(payload.amount, '130.00');
                    Object.assign(session, { closedAt: timestamp, countedAmount: 130, difference: -5 });
                } else {
                    throw new Error(`API no prevista ${request.method()} ${pathname}`);
                }
                return route.fulfill({ status: 204 });
            });
            await page.goto(base + '/login');
            await page.locator('input[type=email]').fill(user.email);
            await page.locator('#login-password').fill('clave-de-prueba');
            await page.locator('form button[type=submit]').click();
            await page.waitForURL('**/dashboard');
            await page.getByRole('link', { name: 'Caja', exact: true }).click();
            await page.getByRole('heading', { name: 'Control de Caja Chica' }).waitFor();
            return page;
        }

        const page = await login(user.permissions);
        const modal = page.getByRole('dialog');
        await page.getByRole('button', { name: 'Abrir caja', exact: true }).click();
        await modal.getByLabel('Monto de apertura').fill('100.00');
        await modal.getByRole('button', { name: 'Confirmar apertura' }).click();
        await page.getByText('Caja abierta', { exact: true }).waitFor();

        await page.getByRole('button', { name: 'Registrar ingreso' }).click();
        await modal.getByLabel('Monto (S/)').fill('50.00');
        await modal.getByLabel('Concepto del movimiento').fill('ingreso de prueba');
        await modal.getByRole('button', { name: 'Confirmar ingreso' }).click();
        await modal.getByRole('alert').waitFor();
        await modal.getByRole('button', { name: 'Confirmar ingreso' }).click();
        await page.getByText('INGRESO DE PRUEBA', { exact: true }).waitFor();

        await page.getByRole('button', { name: 'Registrar egreso' }).click();
        await modal.getByLabel('Monto (S/)').fill('151.00');
        await modal.getByLabel('Concepto del movimiento').fill('servicios');
        await modal.getByRole('button', { name: 'Confirmar egreso' }).click();
        await modal.getByText('El egreso supera el efectivo disponible en esta sesión.').waitFor();
        await modal.getByLabel('Monto (S/)').fill('15.00');
        await modal.getByRole('button', { name: 'Confirmar egreso' }).click();
        await page.getByText('SERVICIOS', { exact: true }).waitFor();

        await page.getByRole('button', { name: 'Arqueo y cierre' }).click();
        await modal.getByLabel('Efectivo contado').fill('130.00');
        await modal.getByRole('button', { name: 'Confirmar cierre' }).click();
        await page.getByText('Caja cerrada', { exact: true }).waitFor();
        assert.match(await page.getByText('Diferencia de arqueo').locator('..').textContent(), /-.*5\.00/);
        assert.equal(await page.getByRole('button', { name: 'Registrar ingreso' }).count(), 0);
        assert.equal(await page.getByRole('note', { name: 'Vista de demostración' }).count(), 0);

        const reader = await login(['cash:read']);
        await reader.getByText('SERVICIOS', { exact: true }).waitFor();
        assert.equal(await reader.getByRole('button', { name: 'Abrir caja' }).count(), 0);
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
