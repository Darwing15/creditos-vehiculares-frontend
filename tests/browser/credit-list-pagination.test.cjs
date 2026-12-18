const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('solicitudes paginadas: búsqueda, permisos visibles, revisión y actualización', async () => {
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((req, res) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { res.writeHead(404); res.end(); }).pipe(res);
    });
    let browser;
    let rejectPage = true;
    const pageRequests = [], legacy = [];
    try {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
        const page = await browser.newPage();
        const user = {
            id: 1,
            fullName: 'OPERADOR',
            email: 'demo@example.com',
            roleId: 1,
            roleName: 'ADMIN',
            branchId: 1,
            branchName: 'CENTRAL',
            permissions: ['credit-applications:read', 'credit-applications:resolve', 'customers:read', 'vehicles:read']
        };
        const items = Array.from({ length: 12 }, (_, i) => ({
            application: {
                applicationCode: `code-${i + 1}`,
                applicationNumber: `SOL-${String(i + 1).padStart(2, '0')}`,
                customerId: i + 1,
                vehicleId: i + 101,
                branchId: 1,
                currency: 'PEN',
                vehiclePrice: 2000,
                downPayment: 500,
                financedAmount: 1500,
                compensatoryInterestRate: 1.5,
                installmentCount: 6,
                status: 'PENDING',
                resolvedAt: null,
                resolvedBy: null,
                rejectionReason: null
            },
            customerName: i === 0 ? null : `CLIENTE ${String(i + 1).padStart(2, '0')}`,
            vehicleName: i === 0 ? null : `MOTO HONDA ${i + 101}`
        }));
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
            if (p.endsWith('/credit-applications/page')) {
                const q = (url.searchParams.get('q') || '').toLowerCase(), status = url.searchParams.get('status');
                const n = Number(url.searchParams.get('page') || 0), size = Number(url.searchParams.get('size') || 10);
                pageRequests.push({ q, status, page: n, size });
                if (q === 'error500' && rejectPage) return route.fulfill({ status: 500, json: {} });
                if (q === 'tardio') {
                    await new Promise(resolve => setTimeout(resolve, 1200));
                    try {
                        await route.fulfill({
                            json: {
                                items: [items[1]],
                                page: n,
                                size,
                                totalElements: 1,
                                totalPages: 1
                            }
                        });
                    } catch { /* cancelada */ }
                    return;
                }
                const found = items.filter(item => item.application.status === status && `${item.application.applicationNumber} ${item.customerName || ''} ${item.vehicleName || ''} Cliente #${item.application.customerId} Vehículo #${item.application.vehicleId}`.toLowerCase().includes(q));
                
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
            if (p.endsWith('/customers') || p.endsWith('/vehicles') || p === '/api/credit-applications') {
                legacy.push(p); return route.fulfill({ json: [] });
            }
            const detail = p.match(/\/credit-applications\/(code-\d+)(\/approve)?$/);
            if (detail) {
                const item = items.find(row => row.application.applicationCode === detail[1]);
                if (!item) return route.fulfill({ status: 404, json: {} });
                if (detail[2] && req.method() === 'PATCH') { item.application.status = 'APPROVED'; item.application.resolvedBy = 1; item.application.resolvedAt = '2026-11-12T10:00:00-05:00'; }
                return route.fulfill({ json: item.application });
            }
            return route.fulfill({ status: 404, json: {} });
        });
        await page.goto(base + '/login');
        await page.locator('input[type=email]').fill('demo@example.com');
        await page.locator('#login-password').fill('clavePrueba#123456');
        await page.locator('form button[type=submit]').click();
        await page.waitForURL('**/dashboard');
        await page.getByRole('link', { name: 'Créditos' }).click();
        await page.getByText('Mostrando 1 a 10 de 12 registros').waitFor();
        assert.match(await page.locator('tbody').innerText(), /Cliente #1/);
        assert.match(await page.locator('tbody').innerText(), /Vehículo #101/);
        assert.equal(legacy.length, 0);
        await page.getByRole('button', { name: 'Siguiente' }).click();
        await page.getByText('Mostrando 11 a 12 de 12 registros').waitFor();
        assert.match(await page.locator('tbody').innerText(), /CLIENTE 12/);
        const removed = items.splice(10);
        await page.getByRole('button', { name: 'Actualizar solicitudes' }).click();
        await page.getByText('Mostrando 1 a 10 de 10 registros').waitFor();
        items.push(...removed);
        await page.getByRole('button', { name: 'Actualizar solicitudes' }).click();
        await page.getByText('Mostrando 1 a 10 de 12 registros').waitFor();
        await page.getByRole('button', { name: 'Siguiente' }).click();
        await page.getByText('Mostrando 11 a 12 de 12 registros').waitFor();
        await page.getByLabel('Buscar solicitudes').fill('cliente 12');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        assert.match(await page.locator('tbody').innerText(), /SOL-12/);
        const late = page.waitForRequest(req => new URL(req.url()).searchParams.get('q') === 'tardio');
        await page.getByLabel('Buscar solicitudes').fill('tardio');
        await late;
        await page.getByLabel('Buscar solicitudes').fill('cliente 12');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        await page.waitForTimeout(1400);
        assert.match(await page.locator('tbody').innerText(), /SOL-12/);
        assert.doesNotMatch(await page.locator('tbody').innerText(), /SOL-02/);
        await page.getByRole('button', { name: 'Revisar solicitud SOL-12' }).click();
        const dialog = page.getByRole('dialog');
        await dialog.getByText('CLIENTE 12').waitFor();
        await dialog.getByRole('checkbox').check();
        await dialog.getByRole('button', { name: 'Confirmar aprobación' }).click();
        await dialog.waitFor({ state: 'hidden' });
        await page.getByText('Mostrando 0 a 0 de 0 registros').waitFor();
        await page.getByLabel('Buscar solicitudes').fill('');
        await page.getByText('Mostrando 1 a 10 de 11 registros').waitFor();
        await page.getByLabel('Estado de solicitud').selectOption('APPROVED');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        assert.match(await page.locator('tbody').innerText(), /SOL-12/);
        await page.getByLabel('Buscar solicitudes').fill('error500');
        await page.getByRole('alert').waitFor();
        assert.match(await page.locator('tbody').innerText(), /No se pudo consultar/);
        rejectPage = false;
        await page.getByRole('button', { name: 'Actualizar solicitudes' }).click();
        await page.getByText('No hay solicitudes para este filtro.').waitFor();
        assert.equal(await page.getByRole('alert').count(), 0);
        assert.ok(pageRequests.some(r => r.page === 1));
        assert.ok(pageRequests.every(r => r.size === 10));
        assert.equal(legacy.length, 0);
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
