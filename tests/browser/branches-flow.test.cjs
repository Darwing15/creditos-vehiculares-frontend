const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('sucursales: consulta, permisos, escrituras y conflictos', { timeout: 60_000 }, async () => {
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((req, res) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { res.writeHead(404); res.end(); }).pipe(res);
    });
    const read = 'security:branches:read';
    const write = 'security:branches:write';
    const usersRead = 'security:users:read';
    const branches = [{
        id: 1,
        code: 'NORTE',
        name: 'Sede María',
        address: 'Av. Perú 100',
        phone: null,
        email: null,
        managerId: 11,
        active: true
    }];
    const staff = [
        { id: 11, fullName: 'Ana Norte', branchId: 1, active: true },
        { id: 12, fullName: 'Luis Norte', branchId: 1, active: true },
        { id: 13, fullName: 'Personal inactivo', branchId: 1, active: false },
        { id: 14, fullName: 'Personal de otra sede', branchId: 3, active: true },
    ];
    let firstListFails = true;
    let rejectStaffList = false;
    let loseNextConfirmation = false;
    const writes = [];
    let browser;

    try {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });

        async function login(permissions) {
            const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
            const calls = [];
            const user = {
                id: 11,
                fullName: 'Operador',
                email: 'demo@example.invalid',
                roleId: 1,
                roleName: 'Operador',
                branchId: 1,
                branchName: 'Norte',
                permissions
            };
            await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
            await page.route('**/api/**', async route => {
                const request = route.request();
                const method = request.method();
                const endpoint = new URL(request.url()).pathname;
                calls.push(`${method} ${endpoint}`);
                if (endpoint === '/api/auth/login' || endpoint === '/api/auth/renew')
                    return route.fulfill({ json: { token: 'token-prueba', tokenType: 'Bearer', expiresIn: 600 } });
                if (endpoint === '/api/auth/me') return route.fulfill({ json: user });
                if (endpoint === '/api/security/users' && method === 'GET' && permissions.includes(usersRead))
                    return rejectStaffList ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: staff });
                if (endpoint === '/api/security/branches' && method === 'GET' && permissions.includes(read)) {
                    if (firstListFails) {
                        firstListFails = false;
                        return route.fulfill({ status: 503, json: {} });
                    }
                    return route.fulfill({ json: branches });
                }
                if (endpoint.startsWith('/api/security/branches') && permissions.includes(write)) {
                    if (method === 'POST' && endpoint === '/api/security/branches') {
                        const body = request.postDataJSON();
                        writes.push({ method, body });
                        if (branches.some(branch => branch.code === body.code))
                            return route.fulfill({ status: 409, json: { errorCode: 'BRANCH_ALREADY_EXISTS' } });
                        const branch = { ...body, id: branches.length + 1, active: true };
                        branches.push(branch);
                        if (loseNextConfirmation) {
                            loseNextConfirmation = false;
                            return route.fulfill({ status: 504, json: {} });
                        }
                        return route.fulfill({ status: 201, json: branch });
                    }
                    const match = endpoint.match(/^\/api\/security\/branches\/(\d+)(\/deactivate)?$/);
                    const branch = match && branches.find(row => row.id === Number(match[1]));
                    if (branch && method === 'PUT' && !match[2]) {
                        const body = request.postDataJSON();
                        writes.push({ method, body });
                        Object.assign(branch, body);
                        return route.fulfill({ json: branch });
                    }
                    if (branch && method === 'PATCH' && match[2]) {
                        writes.push({ method, id: branch.id });
                        if (staff.some(user => user.branchId === branch.id))
                            return route.fulfill({ status: 409, json: { errorCode: 'BRANCH_IN_USE' } });
                        branch.active = false;
                        return route.fulfill({ json: branch });
                    }
                }
                return route.fulfill({ status: 403, json: { errorCode: 'FORBIDDEN' } });
            });
            await page.goto(base + '/login');
            await page.locator('input[type=email]').fill('demo@example.invalid');
            await page.locator('#login-password').fill('clave-de-prueba');
            await page.locator('form button[type=submit]').click();
            await page.waitForURL('**/dashboard');
            await page.getByRole('link', { name: 'Sucursales', exact: true }).click();
            return { page, calls };
        }

        const { page } = await login([read, write, usersRead]);
        const add = page.getByRole('button', { name: 'Agregar sucursal' });
        const refresh = page.getByRole('button', { name: 'Actualizar listado' });
        const search = page.getByRole('searchbox', { name: 'Buscar sucursales' });
        const dialog = page.getByRole('dialog');
        const card = name => page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });

        await page.getByText('Servicio no disponible.', { exact: false }).waitFor();
        assert.equal(await add.isDisabled(), true);
        await refresh.click();
        await card('Sede María').getByText('Responsable: Ana Norte').waitFor();

        rejectStaffList = true;
        await refresh.click();
        await card('Sede María').getByText('Responsable: Usuario #11').waitFor();
        await card('Sede María').getByRole('button', { name: 'Configurar sede' }).click();
        assert.equal(await dialog.locator('input[name="managerId"]').inputValue(), '11');
        await dialog.getByRole('button', { name: 'Cancelar' }).click();
        rejectStaffList = false;
        await refresh.click();
        await card('Sede María').getByText('Responsable: Ana Norte').waitFor();

        assert.equal(await page.getByRole('note', { name: 'Vista de demostración' }).count(), 0);
        assert.equal(await page.getByText('Efectivo en Caja').count(), 0);
        await search.fill('PERU');
        assert.equal(await card('Sede María').count(), 1);
        await search.fill('sin coincidencias');
        await page.getByText('No se encontraron sucursales para esa búsqueda.').waitFor();
        await search.clear();

        await add.click();
        const code = dialog.getByLabel('Código de sucursal');
        const name = dialog.getByLabel('Nombre de la sucursal');
        const address = dialog.getByLabel('Dirección');
        await code.fill('norte');
        await name.fill('sede sur');
        await address.fill('av. perú 200');
        assert.equal(await code.inputValue(), 'NORTE');
        assert.equal(await name.inputValue(), 'SEDE SUR');
        assert.equal(await address.inputValue(), 'AV. PERÚ 200');
        await dialog.getByRole('button', { name: 'Crear sede' }).click();
        await dialog.getByText('Ya existe una sucursal con ese código.').waitFor();
        assert.equal(await name.inputValue(), 'SEDE SUR');
        await code.fill('  sur  ');
        await dialog.getByRole('button', { name: 'Crear sede' }).click();
        await card('SEDE SUR').waitFor();
        assert.deepEqual(writes.at(-1), { method: 'POST', body: { code: 'SUR', name: 'SEDE SUR', address: 'AV. PERÚ 200', phone: null, email: null, managerId: null } });

        await card('Sede María').getByRole('button', { name: 'Configurar sede' }).click();
        assert.equal(await dialog.getByLabel('Código de sucursal').evaluate(element => element.readOnly), true);
        const select = dialog.getByLabel('Responsable');
        await select.locator('option', { hasText: 'Luis Norte' }).waitFor({ state: 'attached' });
        assert.deepEqual(await select.locator('option').allTextContents(), ['Sin responsable', 'Ana Norte', 'Luis Norte']);
        await select.selectOption('12');
        await address.fill('av. perú 101');
        await dialog.getByLabel('Correo electrónico').fill('SedeSur@example.invalid');
        await dialog.getByRole('button', { name: 'Actualizar sede' }).click();
        await card('Sede María').getByText('Responsable: Luis Norte').waitFor();
        assert.deepEqual(writes.at(-1), { method: 'PUT', body: { name: 'Sede María', address: 'AV. PERÚ 101', phone: null, email: 'SedeSur@example.invalid', managerId: 12 } });

        page.once('dialog', confirmation => confirmation.accept());
        await card('Sede María').getByRole('button', { name: 'Desactivar' }).click();
        await page.getByText('La sucursal tiene registros asociados y no puede desactivarse.').waitFor();
        page.once('dialog', confirmation => confirmation.accept());
        await card('SEDE SUR').getByRole('button', { name: 'Desactivar' }).click();
        await card('SEDE SUR').getByText('Inactiva').waitFor();
        assert.equal(await card('SEDE SUR').getByRole('button', { name: 'Desactivar' }).count(), 0);

        loseNextConfirmation = true;
        await add.click();
        await dialog.getByLabel('Código de sucursal').fill('OESTE');
        await dialog.getByLabel('Nombre de la sucursal').fill('Sede Oeste');
        await dialog.getByLabel('Dirección').fill('Av. Oeste 100');
        await dialog.getByRole('button', { name: 'Crear sede' }).click();
        await dialog.getByText('No se pudo confirmar si se guardaron los cambios.', { exact: false }).waitFor();
        assert.equal(await dialog.getByRole('button', { name: 'Crear sede' }).isDisabled(), true);
        await dialog.getByRole('button', { name: 'Cancelar' }).click();
        await card('SEDE OESTE').waitFor();
        assert.equal(writes.filter(entry => entry.body?.code === 'OESTE').length, 1);

        const reader = await login([read]);
        await reader.page.getByText('Responsable: Usuario #12').waitFor();
        assert.equal(await reader.page.getByRole('button', { name: /Agregar sucursal|Configurar sede|Desactivar/ }).count(), 0);
        assert.equal(reader.calls.includes('GET /api/security/users'), false);
        await reader.page.close();

        const writer = await login([read, write]);
        await writer.page.getByRole('article').filter({ hasText: 'Sede María' }).getByRole('button', { name: 'Configurar sede' }).click();
        const managerInput = writer.page.getByRole('dialog').getByRole('textbox', { name: 'Responsable' });
        assert.equal(await managerInput.inputValue(), '12');
        await managerInput.clear();
        await writer.page.getByRole('button', { name: 'Actualizar sede' }).click();
        await writer.page.getByRole('article').filter({ hasText: 'Sede María' }).getByText('Responsable: Sin asignar').waitFor();
        assert.equal(writes.at(-1).body.managerId, null);
        assert.equal(writer.calls.includes('GET /api/security/users'), false);
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
