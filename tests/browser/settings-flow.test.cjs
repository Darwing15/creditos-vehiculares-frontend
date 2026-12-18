const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('configuración actualiza los datos y el plazo que usa Nueva solicitud', async () => {
    /* Arrange */
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((req, res) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { res.writeHead(404); res.end(); }).pipe(res);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    let browser;

    try {
        browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
        let company = { legalName: 'EMPRESA DE PRUEBA', taxId: '20123456789', fiscalAddress: 'TOCACHE', version: 0 };
        let policy = {
            maxInstallments: 12, version: 0, interestFreeInstallments: 4, dailyMoratoryRate: 1,
            rateBands: [{ upperExclusive: 4500, monthlyRate: 2 }, { upperExclusive: null, monthlyRate: 1.8 }],
        };
        const writes = [];
        let limitReads = 0;
        let integrationReads = 0;
        const user = {
            id: 1, fullName: 'OPERADORA', email: 'settings@example.invalid', roleId: 1, roleName: 'OPERADOR',
            branchId: 1, branchName: 'CENTRAL',
            permissions: ['settings:read', 'settings:write', 'credit-applications:read', 'credit-applications:create', 'customers:read', 'vehicles:read'],
        };
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
        await page.route('**/api/**', async route => {
            const req = route.request();
            const url = new URL(req.url()).pathname;
            if (url === '/api/auth/login' || url === '/api/auth/renew')
                return route.fulfill({ json: { token: 'prueba', tokenType: 'Bearer', expiresIn: 600 } });
            if (url === '/api/auth/me') return route.fulfill({ json: user });
            if (url === '/api/dashboard')
                return route.fulfill({ json: { date: '2026-11-18', credit: null, collections: null } });
            if (['/api/credit-applications/page', '/api/customers/page', '/api/vehicles/page'].includes(url))
                return route.fulfill({ json: { items: [], page: 0, size: 10, totalElements: 0, totalPages: 0 } });
            if (url === '/api/settings/credit-limits') {
                if (++limitReads === 1) return route.fulfill({ status: 503, json: {} });
                return route.fulfill({ json: { maxInstallments: policy.maxInstallments } });
            }
            if (url === '/api/settings/company') {
                if (req.method() === 'PUT') {
                    const payload = req.postDataJSON();
                    writes.push(payload);
                    company = { ...payload, version: company.version + 1 };
                }
                return route.fulfill({ json: company });
            }
            if (url === '/api/settings/credit-policy') {
                if (req.method() === 'PUT') {
                    const payload = req.postDataJSON();
                    writes.push(payload);
                    policy = { ...policy, maxInstallments: payload.maxInstallments, version: policy.version + 1 };
                }
                return route.fulfill({ json: policy });
            }
            if (url === '/api/settings/integrations') {
                if (++integrationReads === 1) return route.fulfill({ status: 503, json: {} });
                return route.fulfill({ json: { factilizaEnabled: true } });
            }
            throw new Error(`API no prevista: ${req.method()} ${url}`);
        });

        /* Act */
        await page.goto(base + '/login');
        await page.locator('input[type=email]').fill(user.email);
        await page.locator('#login-password').fill('clave-de-prueba');
        await page.locator('form button[type=submit]').click();
        const creditsLink = page.getByRole('link', { name: 'Créditos', exact: true });
        await creditsLink.click();
        const newApplication = page.getByRole('button', { name: 'Nueva solicitud' });
        await newApplication.click();
        const dialog = page.getByRole('dialog');
        const term = dialog.getByLabel('Plazo');
        const retryLimit = dialog.getByRole('button', { name: 'Reintentar carga del plazo' });
        await retryLimit.waitFor();
        assert.equal(await term.isDisabled(), true);
        await retryLimit.click();
        await term.locator('option[value="12"]').waitFor({ state: 'attached' });
        assert.equal(await term.inputValue(), '6');
        await dialog.getByRole('button', { name: 'Cancelar' }).click();

        await page.getByRole('link', { name: 'Configuración', exact: true }).click();
        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByRole('alert').filter({ hasText: /servicio/i }).waitFor();
        await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
        await page.getByLabel('Razón social').fill('empresa actualizada');
        await page.getByRole('button', { name: 'Guardar cambios' }).click();
        await page.getByText('Cambios guardados.', { exact: true }).waitFor();
        await page.getByRole('button', { name: 'Políticas de Crédito' }).click();
        await page.getByLabel('Plazo máximo para nuevas solicitudes').selectOption('5');
        await page.getByRole('button', { name: 'Guardar cambios' }).click();
        await page.getByText('Cambios guardados.', { exact: true }).waitFor();
        await page.getByRole('button', { name: 'APIs e Integraciones' }).click();
        await page.getByText('Consultas externas habilitadas').waitFor();

        /* Assert */
        assert.deepEqual(writes, [
            { legalName: 'EMPRESA ACTUALIZADA', taxId: '20123456789', fiscalAddress: 'TOCACHE', version: 0 },
            { maxInstallments: 5, version: 0 },
        ]);
        assert.equal(await page.getByRole('button', { name: 'Guardar cambios' }).count(), 0);
        assert.equal(await page.locator('input[type=password]').count(), 0);
        assert.equal(await page.getByText('Pendiente de integración').count(), 2);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);

        await page.setViewportSize({ width: 1440, height: 900 });
        await creditsLink.click();
        await newApplication.click();
        await term.locator('option[value="5"]').waitFor({ state: 'attached' });
        assert.deepEqual(await term.locator('option').allTextContents(), ['1 mes', '2 meses', '3 meses', '4 meses', '5 meses']);
        assert.equal(await term.inputValue(), '5');
        assert.equal(limitReads, 3);
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
