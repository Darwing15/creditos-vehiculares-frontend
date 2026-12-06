const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('responsable: nombre de la solicitud, ausencia y respuestas discordantes', async () => {
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((req, res) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { res.writeHead(404); res.end(); }).pipe(res);
    });
    let browser, mode = 'name', lookups = 0;
    try {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
        const page = await browser.newPage();
        const user = {
            id: 1,
            fullName: 'PERSONA QUE CONSULTA',
            email: 'demo@example.com',
            roleId: 1,
            roleName: 'USER',
            branchId: 1,
            branchName: 'CENTRAL',
            permissions: ['credit-applications:read']
        };
        const application = {
            applicationCode: 'code-1',
            applicationNumber: 'SOL-01',
            customerId: 1,
            vehicleId: 2,
            branchId: 1,
            currency: 'PEN',
            vehiclePrice: 6500,
            downPayment: 1500,
            financedAmount: 5000,
            compensatoryInterestRate: 1.8,
            installmentCount: 6,
            status: 'APPROVED',
            resolvedAt: '2026-11-17T00:58:22Z',
            resolvedBy: 42,
            rejectionReason: null
        };
        await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
        await page.route('**/api/**', async route => {
            const p = new URL(route.request().url()).pathname;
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
            if (p.endsWith('/auth/me')) return route.fulfill({ json: user });
            if (p.endsWith('/credit-applications/page')) return route.fulfill({
                json: {
                    items: [{
                        application,
                        customerName: 'CLIENTE',
                        vehicleName: 'MOTO'
                    }],
                    page: 0,
                    size: 10,
                    totalElements: 1,
                    totalPages: 1
                }
            });
            if (p.endsWith('/credit-applications/code-1/resolver')) {
                lookups++;
                if (mode === 'slow') {
                    await new Promise(resolve => setTimeout(resolve, 1000));
                    try {
                        return await route.fulfill({
                            json: {
                                resolvedBy: 42,
                                name: 'NOMBRE ATRASADO'
                            }
                        });
                    } catch { return; }
                }
                if (mode === 'failure')
                    return route.fulfill({ status: 500, json: {} });
                if (mode === 'mismatch')
                    return route.fulfill({ json: { resolvedBy: 99, name: 'USUARIO DISTINTO' } });
                if (mode === 'missing')
                    return route.fulfill({ json: { resolvedBy: 42, name: null } });
                return route.fulfill({ json: { resolvedBy: 42, name: 'ANA PEREZ' } });
            }
            if (p.endsWith('/credit-applications/code-1')) 
                return route.fulfill({ json: application });
            return route.fulfill({ status: 404, json: {} });
        });
        await page.goto(base + '/login');
        await page.locator('input[type=email]').fill('demo@example.com');
        await page.locator('#login-password').fill('clavePrueba#123456');
        await page.locator('form button[type=submit]').click();
        await page.waitForURL('**/dashboard');
        await page.getByRole('link', { name: 'Créditos' }).click();
        await page.getByRole('button', { name: 'Revisar solicitud SOL-01' }).click();
        const review = page.getByRole('dialog', { name: 'Revisar solicitud de crédito' });
        await review.getByText(/por ANA PEREZ/).waitFor();
        assert.doesNotMatch(await review.innerText(), /por PERSONA QUE CONSULTA/);

        for (const nextMode of ['failure', 'mismatch', 'missing']) {
            mode = nextMode;
            const before = lookups;
            const response = page.waitForResponse(result => result.url().endsWith('/code-1/resolver'));
            await review.getByRole('button', { name: 'Consultar estado' }).click();
            await response;
            await review.getByText(/por usuario #42/).waitFor();
            assert.equal(lookups, before + 1);
            assert.doesNotMatch(await review.innerText(), /ANA PEREZ|USUARIO DISTINTO/);
        }
        mode = 'slow';
        const slowRequest = page.waitForRequest(request => request.url().endsWith('/code-1/resolver'));
        await review.getByRole('button', { name: 'Consultar estado' }).click();
        await slowRequest;
        mode = 'name';
        await review.getByRole('button', { name: 'Consultar estado' }).click();
        await review.getByText(/por ANA PEREZ/).waitFor();
        await new Promise(resolve => setTimeout(resolve, 1200));
        assert.doesNotMatch(await review.innerText(), /NOMBRE ATRASADO/);
        await review.getByRole('button', { name: 'Cerrar revisión' }).click();
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
