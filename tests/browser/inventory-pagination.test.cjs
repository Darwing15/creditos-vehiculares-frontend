const { chromium } = require('playwright');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

test('inventario paginado conserva totales y filtra con respuestas tardías', async () => {
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((req, res) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { res.writeHead(404); res.end(); }).pipe(res);
    });
    let browser;
    try {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
        const page = await browser.newPage();
        const user = { id: 1, fullName: 'OPERADOR', email: 'demo@example.com', roleId: 1, roleName: 'ADMIN', branchId: 1, branchName: 'CENTRAL', permissions: ['vehicles:read'] };
        const vehicles = Array.from({ length: 13 }, (_, i) => ({
            id: i + 1,
            vehicleCode: `veh-${i + 1}`,
            vehicleType: 'MOTO',
            brand: i === 12 ? 'YAMAHA' : 'HONDA',
            model: `MODELO${String(i).padStart(2, '0')}`,
            chassisNumber: `CHASIS${i}`,
            engineNumber: `MOTOR${i}`,
            status: i < 6 || i === 12 ? 'AVAILABLE' : i < 10 ? 'RESERVED' : 'SOLD',
            branchId: 1,
            manufacturingYear: 2025,
            color: 'ROJO',
            referencePrice: 1000
        }));
        let quantity = 13, overviewCount = 0, failOverview = false;
        await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
        await page.route('**/api/**', async route => {
            const url = new URL(route.request().url()), p = url.pathname;
            if (p.endsWith('/auth/login') || p.endsWith('/auth/renew'))
                return route.fulfill({
                    json: {
                        token: 'token',
                        tokenType: 'Bearer',
                        expiresIn: 600
                    }
                });
            if (p.endsWith('/auth/me'))
                return route.fulfill({ json: user });
            if (p.endsWith('/vehicles/overview')) {
                overviewCount++;
                if (failOverview) return route.fulfill({ status: 500, json: {} });
                const rows = vehicles.slice(0, quantity);
                return route.fulfill({
                    json: {
                        total: rows.length,
                        available: rows.filter(v => v.status === 'AVAILABLE').length,
                        reserved: rows.filter(v => v.status === 'RESERVED').length,
                        brands: [...new Set(rows.map(v => v.brand))]
                    }
                });
            }
            if (p.endsWith('/vehicles/page')) {
                const q = (url.searchParams.get('q') || '').trim().toLowerCase();
                const brand = url.searchParams.get('brand') || '', state = url.searchParams.get('status') || '';
                const n = Number(url.searchParams.get('page') || 0), size = Number(url.searchParams.get('size') || 10);
                if (q === 'error500') return route.fulfill({ status: 500, json: {} });
                if (q === 'tardio') {
                    await new Promise(resolve => setTimeout(resolve, 1200));
                    try {
                        await route.fulfill({
                            json: {
                                items: [vehicles[1]],
                                page: 0,
                                size,
                                totalElements: 1,
                                totalPages: 1
                            }
                        });
                    } catch { /* cancelada */ }
                    return;
                }
                const found = vehicles.slice(0, quantity).filter(v => `${v.brand} ${v.model} ${v.vehicleCode} ${v.chassisNumber} ${v.engineNumber}`.toLowerCase().includes(q) && (!brand || v.brand === brand) && (!state || v.status === state));
                return route.fulfill({ json: { items: found.slice(n * size, (n + 1) * size), page: n, size, totalElements: found.length, totalPages: Math.ceil(found.length / size) } });
            }
            return route.fulfill({ status: 404, json: {} });
        });
        await page.goto(base + '/login');
        await page.locator('input[type=email]').fill('demo@example.com');
        await page.locator('#login-password').fill('clavePrueba#123456');
        await page.locator('form button[type=submit]').click();
        await page.waitForURL('**/dashboard');
        await page.getByRole('link', { name: 'Inventario' }).click();
        await page.getByText('Mostrando 1 a 10 de 13 registros').waitFor();
        assert.equal(await page.locator('tbody tr').count(), 10);
        const card = label => page.locator('p').filter({ hasText: label }).locator('..');
        assert.match(await card('Total Unidades').innerText(), /13/);
        assert.match(await card('Disponibles').innerText(), /7/);
        assert.match(await card('Reservadas').innerText(), /4/);
        await page.getByRole('button', { name: 'Siguiente' }).click();
        await page.getByText('Mostrando 11 a 13 de 13 registros').waitFor();
        assert.match(await page.locator('tbody').innerText(), /YAMAHA/);
        quantity = 9;
        await page.getByRole('button', { name: 'Actualizar listado' }).click();
        await page.getByText('Mostrando 1 a 9 de 9 registros').waitFor();
        quantity = 13;
        await page.getByRole('button', { name: 'Actualizar listado' }).click();
        await page.getByText('Mostrando 1 a 10 de 13 registros').waitFor();
        await page.getByLabel('Filtrar por marca').selectOption('HONDA');
        await page.getByLabel('Filtrar por estado').selectOption('RESERVED');
        await page.getByText('Mostrando 1 a 4 de 4 registros').waitFor();
        assert.equal(await page.locator('tbody tr').count(), 4);
        assert.match(await card('Total Unidades').innerText(), /13/);
        assert.match(await card('Disponibles').innerText(), /7/);
        assert.match(await card('Reservadas').innerText(), /4/);
        const afterRefresh = overviewCount;
        await page.getByLabel('Buscar vehículos').fill('motor6');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        assert.match(await page.locator('tbody').innerText(), /MODELO06/);
        assert.equal(overviewCount, afterRefresh);
        const late = page.waitForRequest(req => new URL(req.url()).searchParams.get('q') === 'tardio');
        await page.getByLabel('Buscar vehículos').fill('tardio');
        await late;
        await page.getByLabel('Buscar vehículos').fill('chasis6');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        await page.waitForTimeout(1400);
        assert.match(await page.locator('tbody').innerText(), /MODELO06/);
        failOverview = true;
        await page.getByRole('button', { name: 'Actualizar listado' }).click();
        await page.getByText(/No se pudo cargar el resumen de inventario/).waitFor();
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        assert.equal(await page.getByLabel('Filtrar por marca').inputValue(), 'HONDA');
        assert.match(await page.locator('tbody').innerText(), /MODELO06/);
        failOverview = false;
        await page.getByRole('button', { name: 'Actualizar listado' }).click();
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        await page.getByLabel('Buscar vehículos').fill('error500');
        await page.getByRole('alert').waitFor();
        assert.equal(await page.locator('tbody tr').count(), 0);
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
