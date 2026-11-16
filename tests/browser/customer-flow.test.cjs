const { chromium } = require('playwright');
const { test } = require('node:test');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dist = process.env.FRONTEND_DIST || path.join(process.cwd(), 'dist');
const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const target = pathname.startsWith('/assets/') ? path.join(dist, pathname) : path.join(dist, 'index.html');
    const ext = path.extname(target);
    res.setHeader('Content-Type', ext === '.js' ? 'text/javascript' : ext === '.css' ? 'text/css' : 'text/html');
    fs.createReadStream(target).on('error', () => { res.statusCode = 404; res.end(); }).pipe(res);
});
test('clientes: CE corto y alfanumérico, límite de caracteres y consulta exclusiva de DNI', async () => {
    let browser;
    try {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
        const page = await browser.newPage();
        const payloads = []; let lookups = 0;
        const user = {
            id: 1,
            fullName: 'OPERADOR',
            email: 'demo@example.com',
            roleId: 1,
            roleName: 'ADMIN',
            branchId: 1,
            branchName: 'CENTRAL',
            permissions: ['customers:read', 'customers:write']
        };
        await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
        await page.route('**/api/**', async route => {
            const p = new URL(route.request().url()).pathname;
            if (p.endsWith('/auth/login'))
                return route.fulfill({
                    json: {
                        token: 'token',
                        tokenType: 'Bearer',
                        expiresIn: 600
                    }
                });
            if (p.endsWith('/auth/me'))
                return route.fulfill({ json: user });
            if (p.endsWith('/auth/renew'))
                return route.fulfill({
                    json: {
                        token: 'renewed',
                        tokenType: 'Bearer',
                        expiresIn: 600
                    }
                });
            if (p.endsWith('/customers/identity-lookups')) {
                lookups++;
                return route.fulfill({
                    json: {
                        documentType: 'DNI',
                        documentNumber: '00000001',
                        fullName: 'PERSONA',
                        consultedAt: 0,
                        expiresAt: 1
                    }
                });
            }
            if (p.endsWith('/customers/page'))
                return route.fulfill({
                    json: {
                        items: [],
                        page: 0,
                        size: 10,
                        totalElements: 0,
                        totalPages: 0
                    }
                });
            if (p.endsWith('/customers')) {
                if (route.request().method() === 'POST') {
                    payloads.push(route.request().postDataJSON());
                    return route.fulfill({ json: {} });
                }
                return route.fulfill({ json: [] });
            }
            return route.fulfill({ json: [] });
        });
        await page.goto(base + '/login');
        await page.locator('input[type=email]').fill('demo@example.com');
        await page.locator('#login-password').fill('miClaveAbC#123456');
        await page.locator('form button[type=submit]').click();
        await page.waitForURL('**/dashboard');
        await page.getByRole('link', { name: 'Clientes' }).click();
        const open = async () => {
            await page.getByRole('button', { name: 'Registrar cliente' }).click();
            await page.locator('#customers-documentType').selectOption('CE');
        };
        const save = async () => {
            await page.locator('#customers-fullName').fill('jose');
            await page.getByRole('button', { name: 'Guardar', exact: true }).click();
            await page.getByRole('dialog').waitFor({ state: 'hidden' });
        };
        await open();
        await page.locator('#customers-documentNumber').fill('00045664');
        await save();
        assert.equal(payloads[0].documentNumber, '00045664');
        assert.equal(payloads[0].documentType, 'CE');
        await open();
        const input = page.locator('#customers-documentNumber');
        await input.fill('ab0000000000001');
        assert.equal(await input.inputValue(), 'AB0000000000001');
        await save();
        assert.equal(payloads[1].documentNumber, 'AB0000000000001');
        await open();
        await input.evaluate(el => {
            const d = new DataTransfer();
            d.setData('text/plain', '1234567890123456');
            el.dispatchEvent(new ClipboardEvent('paste', {
                bubbles: true,
                cancelable: true,
                clipboardData: d
            }));
        });
        assert.equal(await input.inputValue(), '1234567890123456');
        assert.equal(await input.evaluate(el => el.checkValidity()), false);
        await page.locator('#customers-fullName').fill('prueba');
        await page.getByRole('button', { name: 'Guardar', exact: true }).click();
        assert.equal(payloads.length, 2);
        assert.equal(lookups, 0);
        await page.locator('#customers-documentType').selectOption('DNI');
        assert.equal(await input.inputValue(), '');
        assert.equal(await page.locator('#customers-fullName').inputValue(), '');
        const lookupResponse = page.waitForResponse(response => response.url().endsWith('/customers/identity-lookups'));
        await input.fill('00000001');
        await lookupResponse;
        assert.equal(lookups, 1);
        console.log('OK: CE corto, alfanumérico de 15, pegado de 16 inválido y consulta exclusiva de DNI');
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
