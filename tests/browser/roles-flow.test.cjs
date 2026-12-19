const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const catalog = [
    'security:users:read', 'security:users:write', 'security:users:assign-role',
    'security:roles:read', 'security:roles:write', 'security:roles:manage-permissions',
    'security:branches:read', 'security:branches:write', 'customers:read', 'customers:write',
    'vehicles:read', 'vehicles:write', 'credit-applications:read', 'credit-applications:create',
    'credit-applications:resolve', 'cash:read', 'cash:write', 'payments:read', 'payments:write',
    'settings:read', 'settings:write', 'dashboard:all-branches',
];

test('Roles protege el acceso administrativo y revalida los permisos del rol propio', { timeout: 60_000 }, async () => {
    /* Arrange */
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((request, response) => {
        const pathname = new URL(request.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { response.writeHead(404); response.end(); }).pipe(response);
    });
    const roles = [{ id: 1, name: 'ADMINISTRACIÓN', description: null }];
    const grants = new Map([[1, catalog]]);
    const requests = [];
    const writes = [];
    let anotherAdministratorExists = false;
    let browser;

    try {
        await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });

        async function login(permissions, roleName) {
            const page = await browser.newPage();
            const profile = {
                id: 11, fullName: 'Usuario de prueba', email: 'demo@example.invalid', roleId: 1,
                roleName, branchId: 1, branchName: 'Central', permissions,
            };
            await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
            await page.route('**/api/**', async route => {
                const request = route.request();
                const method = request.method();
                const endpoint = new URL(request.url()).pathname;
                requests.push({ roleName, method, endpoint });
                if (endpoint === '/api/collections/upcoming')
                    return route.fulfill({ json: { date: '2026-11-19', items: [], totalElements: 0 } });
                if (endpoint === '/api/dashboard/branches') return route.fulfill({ json: [] });
                if (endpoint === '/api/auth/login' || endpoint === '/api/auth/renew')
                    return route.fulfill({ json: { token: 'token-prueba', tokenType: 'Bearer', expiresIn: 600 } });
                if (endpoint === '/api/auth/me')
                    return route.fulfill({ json: profile });
                if (endpoint === '/api/security/users/page')
                    return route.fulfill({ json: { items: [], page: 0, size: 10, totalElements: 0, totalPages: 0 } });
                if (endpoint === '/api/security/users/filter-options')
                    return route.fulfill({ json: { roles: [], branches: [] } });
                if (endpoint === '/api/security/branches')
                    return route.fulfill({ json: [{ id: 1, name: 'Central', code: 'CENTRAL', active: true }] });
                if (endpoint === '/api/security/roles' && method === 'GET')
                    return route.fulfill({ json: roles });
                if (endpoint === '/api/security/roles/permissions')
                    return route.fulfill({ json: catalog });
                if (endpoint === '/api/security/roles' && method === 'POST') {
                    const body = request.postDataJSON();
                    writes.push({ method, body });
                    const created = { id: 2, ...body };
                    roles.push(created);
                    grants.set(2, []);
                    return route.fulfill({ status: 201, json: created });
                }

                const match = endpoint.match(/^\/api\/security\/roles\/(\d+)(?:\/(permissions|deactivate))?$/);
                const role = match && roles.find(item => item.id === Number(match[1]));
                if (role && match[2] === 'permissions' && method === 'GET')
                    return route.fulfill({ json: grants.get(role.id) });
                if (role && method === 'PUT') {
                    const body = request.postDataJSON();
                    writes.push({ method, body });
                    if (match[2] === 'permissions') {
                        if (role.id === 1 && !anotherAdministratorExists)
                            return route.fulfill({ status: 409, json: { errorCode: 'LAST_SECURITY_ADMIN_REQUIRED' } });
                        grants.set(role.id, body.permissions);
                        if (role.id === profile.roleId) profile.permissions = body.permissions;
                        return route.fulfill({ json: body.permissions });
                    }
                    Object.assign(role, body);
                    return route.fulfill({ json: role });
                }
                if (role && match[2] === 'deactivate' && method === 'PATCH') {
                    if (role.id === 1) return route.fulfill({ status: 409, json: { errorCode: 'ROLE_IN_USE' } });
                    roles.splice(roles.indexOf(role), 1);
                    return route.fulfill({ json: role });
                }
                return route.fulfill({ status: 404, json: { errorCode: 'RESOURCE_NOT_FOUND' } });
            });
            await page.goto(base + '/login');
            await page.locator('input[type=email]').fill('demo@example.invalid');
            await page.locator('#login-password').fill('clave-de-prueba');
            await page.locator('form button[type=submit]').click();
            await page.waitForURL('**/dashboard');
            await page.getByRole('link', { name: 'Usuarios', exact: true }).click();
            await page.getByRole('heading', { name: 'Control de usuarios y permisos' }).waitFor();
            return page;
        }

        /* Act */
        const admin = await login(catalog, 'ADMINISTRACIÓN');
        await admin.getByRole('link', { name: 'Roles y permisos' }).click();
        await admin.getByRole('button', { name: 'Crear rol' }).click();
        await admin.getByLabel('Nombre del rol').fill('asesor');
        await admin.getByLabel('Descripción').fill('Solicitudes de la sucursal');
        await admin.getByRole('button', { name: 'Guardar rol' }).click();
        await admin.getByRole('heading', { name: 'Datos de ASESOR' }).waitFor();
        await admin.getByRole('checkbox', { name: /Consultar otras sedes en el Dashboard/ }).waitFor();
        const branchOption = await admin.getByRole('checkbox', { name: /Consultar otras sedes en el Dashboard/ }).count();
        await admin.getByRole('checkbox', { name: 'Consultar clientes', exact: true }).check();
        await admin.getByRole('checkbox', { name: 'Consultar solicitudes de crédito', exact: true }).check();
        await admin.getByRole('button', { name: 'Guardar permisos' }).click();
        await admin.getByText('Permisos guardados.').waitFor();

        await admin.getByRole('link', { name: 'Colaboradores' }).click();
        await admin.getByRole('button', { name: 'Registrar usuario' }).click();
        const dialog = admin.getByRole('dialog');
        await dialog.getByRole('option', { name: 'ASESOR', exact: true }).waitFor({ state: 'attached' });
        await dialog.getByRole('button', { name: 'Cancelar' }).click();
        await admin.getByRole('link', { name: 'Roles y permisos' }).click();
        await admin.getByRole('button', { name: 'ASESOR', exact: false }).click();
        await admin.getByRole('checkbox', { name: 'Consultar clientes', exact: true }).waitFor();
        const checked = await admin.getByRole('checkbox', { name: 'Consultar clientes', exact: true }).isChecked();
        await admin.getByLabel('Nombre del rol').fill('asesor de crédito');
        await admin.getByRole('button', { name: 'Guardar datos' }).click();
        await admin.getByRole('heading', { name: 'Datos de ASESOR DE CRÉDITO' }).waitFor();
        admin.once('dialog', confirmation => confirmation.accept());
        await admin.getByRole('button', { name: 'Desactivar rol' }).click();
        await admin.getByText('Rol desactivado.', { exact: true }).waitFor();
        await admin.getByRole('button', { name: 'ADMINISTRACIÓN', exact: true }).click();
        await admin.getByRole('checkbox', { name: 'Consultar clientes', exact: true }).uncheck();
        await admin.getByRole('button', { name: 'Guardar permisos' }).click();
        await admin.getByRole('alert').filter({ hasText: 'Debe mantenerse al menos un administrador' }).waitFor();
        admin.once('dialog', confirmation => confirmation.accept());
        await admin.getByRole('button', { name: 'Desactivar rol' }).click();
        await admin.getByRole('alert').filter({ hasText: 'El rol tiene usuarios asignados' }).waitFor();

        anotherAdministratorExists = true;
        await admin.getByRole('checkbox', { name: 'Consultar clientes', exact: true }).uncheck();
        const [profileRefresh] = await Promise.all([
            admin.waitForResponse(response => response.url() === base + '/api/auth/me'),
            admin.getByRole('button', { name: 'Guardar permisos' }).click(),
        ]);
        await admin.getByRole('alert').filter({ hasText: 'Esta sección requiere permisos de administrador.' }).waitFor();
        const adminLinks = await admin.getByRole('link', { name: 'Roles y permisos', exact: true }).count();
        const customerLinks = await admin.getByRole('link', { name: 'Clientes', exact: true }).count();

        const limited = await login(catalog.filter(permission => permission !== 'vehicles:write'), 'ADMIN');
        const limitedLinks = await limited.getByRole('link', { name: 'Roles y permisos' }).count();
        await limited.evaluate(() => {
            history.pushState({}, '', '/usuarios?seccion=roles');
            window.dispatchEvent(new PopStateEvent('popstate'));
        });
        await limited.getByRole('alert').filter({ hasText: 'Esta sección requiere permisos de administrador.' }).waitFor();

        /* Assert */
        assert.equal(branchOption, 1);
        assert.deepEqual(writes[0], { method: 'POST', body: { name: 'ASESOR', description: 'Solicitudes de la sucursal' } });
        assert.deepEqual(writes[1], { method: 'PUT', body: { permissions: ['customers:read', 'credit-applications:read'] } });
        assert.equal(checked, true);
        assert.equal(profileRefresh.status(), 200);
        assert.equal(adminLinks, 0);
        assert.equal(customerLinks, 0);
        assert.equal(limitedLinks, 0);
        assert.equal(requests.some(call => call.roleName === 'ADMIN' && call.endpoint.startsWith('/api/security/roles')), false);
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
