const { chromium } = require('playwright');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// Datos y API ficticios; no conecta a servicios ni bases reales.
test('clientes e inventario: búsqueda anunciada, marca, estado y paginación', async () => {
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
        const user = {
            id: 1,
            fullName: 'OPERADOR',
            email: 'demo@example.com',
            roleId: 1,
            roleName: 'ADMIN',
            branchId: 1,
            branchName: 'CENTRAL',
            permissions: ['customers:read', 'vehicles:read']
        };
        const customers = Array.from({ length: 12 }, (_, i) => ({
            id: i + 1,
            customerCode: `cliente-${i + 1}`,
            fullName: `CLIENTE ${String(i + 1).padStart(2, '0')}`,
            documentType: 'DNI',
            documentNumber: String(i + 1).padStart(8, '0'),
            phone: i === 0 ? '998877665' : null,
            address: i === 0 ? 'AVENIDA PERÚ 456' : null,
            branchId: 1,
            active: true
        }));
        const vehicle = (id, brand, model, chassisNumber, engineNumber, status) => ({
            id,
            vehicleCode: `vehiculo-${id}`,
            vehicleType: 'MOTO',
            brand,
            model,
            chassisNumber,
            engineNumber,
            status,
            branchId: 1,
            manufacturingYear: 2025,
            color: 'ROJO',
            referencePrice: 1000
        });
        let customerCount = customers.length;
        const vehicles = [
            vehicle(1, 'HONDA', 'WAVE', 'CHASISABC', 'MOTORABC', 'AVAILABLE'),
            vehicle(2, 'HONDA', 'CB', 'CHASISDEF', 'MOTORDEF', 'RESERVED'),
            vehicle(3, 'YAMAHA', 'FZ', 'CHASISXYZ', 'MOTORXYZ', 'AVAILABLE')
        ];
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
            if (p.endsWith('/auth/me'))
                return route.fulfill({ json: user });
            if (p.endsWith('/customers/page')) {
                const params = new URL(route.request().url()).searchParams;
                const term = (params.get('q') || '').trim().toLocaleLowerCase('es');
                const currentPage = Number(params.get('page') || 0), size = Number(params.get('size') || 10);
                if (term === 'tardio') {
                    await new Promise(resolve => setTimeout(resolve, 1100));
                    try {
                        await route.fulfill({
                            json: {
                                items: [customers[1]],
                                page: currentPage,
                                size,
                                totalElements: 1,
                                totalPages: 1
                            }
                        });
                    } catch { /* Solicitud cancelada */ }
                    return;
                }
                if (term === 'error500') return route.fulfill({ status: 500, json: {} });
                const found = customers.slice(0, customerCount).filter(c => `${c.fullName} ${c.documentNumber} ${c.phone ?? ''} ${c.address ?? ''}`.toLocaleLowerCase('es').includes(term));
                return route.fulfill({ json: { items: found.slice(currentPage * size, (currentPage + 1) * size), page: currentPage, size, totalElements: found.length, totalPages: Math.ceil(found.length / size) } });
            }
            if (p.endsWith('/customers'))
                return route.fulfill({ json: customers });
            if (p.endsWith('/vehicles/overview'))
                return route.fulfill({
                    json: {
                        total: vehicles.length,
                        available: 2,
                        reserved: 1,
                        brands: ['HONDA', 'YAMAHA']
                    }
                });
            if (p.endsWith('/vehicles/page')) {
                const params = new URL(route.request().url()).searchParams;
                const term = (params.get('q') || '').trim().toLocaleLowerCase('es');
                const state = params.get('status') || '', brand = params.get('brand') || '';
                const currentPage = Number(params.get('page') || 0), size = Number(params.get('size') || 10);
                const found = vehicles.filter(v => `${v.brand} ${v.model} ${v.vehicleCode} ${v.chassisNumber ?? ''} ${v.engineNumber ?? ''}`.toLocaleLowerCase('es').includes(term) && (!state || v.status === state) && (!brand || v.brand === brand));
                return route.fulfill({
                    json: {
                        items: found.slice(currentPage * size, (currentPage + 1) * size),
                        page: currentPage,
                        size,
                        totalElements: found.length,
                        totalPages: Math.ceil(found.length / size)
                    }
                });
            }
            if (p.endsWith('/vehicles'))
                return route.fulfill({ json: vehicles });
            return route.fulfill({ status: 404, json: {} });
        });
        await page.goto(base + '/login');
        await page.locator('input[type=email]').fill('demo@example.com');
        await page.locator('#login-password').fill('clavePrueba#123456');
        await page.locator('form button[type=submit]').click();
        await page.waitForURL('**/dashboard');
        await page.getByRole('link', { name: 'Clientes' }).click();
        await page.getByText('Mostrando 1 a 10 de 12 registros').waitFor();
        await page.getByRole('button', { name: 'Siguiente' }).click();
        await page.getByText('Mostrando 11 a 12 de 12 registros').waitFor();
        // Si desaparece la ultima pagina, se recarga la ultima pagina valida.
        customerCount = 9;
        await page.getByRole('button', { name: 'Actualizar listado' }).click();
        await page.getByText('Mostrando 1 a 9 de 9 registros').waitFor();
        customerCount = 12;
        await page.getByRole('button', { name: 'Actualizar listado' }).click();
        await page.getByText('Mostrando 1 a 10 de 12 registros').waitFor();
        await page.getByRole('button', { name: 'Siguiente' }).click();
        await page.getByText('Mostrando 11 a 12 de 12 registros').waitFor();
        await page.getByLabel('Buscar clientes').fill('  avenida perú  ');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        assert.equal(await page.locator('tbody tr').count(), 1);
        assert.match(await page.locator('tbody').innerText(), /CLIENTE 01/);
        await page.getByLabel('Buscar clientes').fill('  avenida perú  ');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        assert.equal(await page.locator('tbody tr').count(), 1);
        assert.match(await page.locator('tbody').innerText(), /CLIENTE 01/);
        await page.getByLabel('Buscar clientes').fill('998877');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        assert.match(await page.locator('tbody').innerText(), /CLIENTE 01/);
        // Una respuesta antigua no debe reemplazar la busqueda mas reciente.
        const oldRequest = page.waitForRequest(req => new URL(req.url()).searchParams.get('q') === 'tardio');
        await page.getByLabel('Buscar clientes').fill('tardio');
        await oldRequest;
        await page.getByLabel('Buscar clientes').fill('avenida perú');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        await page.waitForTimeout(1300);
        assert.match(await page.locator('tbody').innerText(), /CLIENTE 01/);
        assert.doesNotMatch(await page.locator('tbody').innerText(), /CLIENTE 02/);
        await page.getByLabel('Buscar clientes').fill('error500');
        await page.getByRole('alert').waitFor();
        assert.equal(await page.locator('tbody tr').count(), 0);
        await page.getByLabel('Buscar clientes').fill('no existe');
        await page.getByText('Mostrando 0 a 0 de 0 registros').waitFor();
        await page.getByLabel('Buscar clientes').fill('');
        await page.getByText('Mostrando 1 a 10 de 12 registros').waitFor();

        await page.getByRole('link', { name: 'Inventario' }).click();
        await page.getByText('Mostrando 1 a 3 de 3 registros').waitFor();
        const search = page.getByLabel('Buscar vehículos');
        await search.fill('  chasisabc  ');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        assert.match(await page.locator('tbody').innerText(), /WAVE/);
        await search.fill('motordef');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        assert.match(await page.locator('tbody').innerText(), /CB/);
        await search.fill('');
        await page.getByLabel('Filtrar por marca').selectOption({ label: 'HONDA' });
        await page.getByText('Mostrando 1 a 2 de 2 registros').waitFor();
        assert.doesNotMatch(await page.locator('tbody').innerText(), /YAMAHA/);
        await page.getByLabel('Filtrar por estado').selectOption('RESERVED');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        assert.match(await page.locator('tbody').innerText(), /CB/);
        await search.fill('chasisabc');
        await page.getByText('Mostrando 0 a 0 de 0 registros').waitFor();
        await search.fill('');
        await page.getByLabel('Filtrar por marca').selectOption('');
        await page.getByLabel('Filtrar por estado').selectOption('');
        await page.getByText('Mostrando 1 a 3 de 3 registros').waitFor();
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
