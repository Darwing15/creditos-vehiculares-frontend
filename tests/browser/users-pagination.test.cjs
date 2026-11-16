const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('usuarios: paginación global, filtros, respuestas tardías y desactivación', async () => {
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
        const user = { id: 99, fullName: 'OPERADOR', email: 'demo@example.invalid', roleId: 1, roleName: 'ADMIN', branchId: 1, branchName: 'CENTRAL', permissions: ['security:users:read', 'security:users:write'] };
        const rows = Array.from({ length: 14 }, (_, i) => ({ id: i + 1, fullName: `USUARIO ${String(i + 1).padStart(2, '0')}`, email: `usuario${i + 1}@example.invalid`, roleId: i < 7 ? 1 : 2, roleName: i < 7 ? 'ROL A' : 'ROL B', branchId: i % 2 === 0 ? 1 : 2, branchName: i % 2 === 0 ? 'CENTRAL' : 'OTRA', active: true }));
        const requests = [];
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
            if (p.endsWith('/auth/me'))
                return route.fulfill({ json: user });
            if (p.endsWith('/security/users/filter-options'))
                return route.fulfill({
                    json: {
                        roles: [{ id: 1, name: 'ROL A' }, { id: 2, name: 'ROL B' }],
                        branches: [{ id: 1, name: 'CENTRAL' }, { id: 2, name: 'OTRA' }]
                    }
                });
            if (p.endsWith('/security/users/page')) {
                const q = (url.searchParams.get('q') || '').toLowerCase(), role = Number(url.searchParams.get('roleId') || 0), branch = Number(url.searchParams.get('branchId') || 0);
                const n = Number(url.searchParams.get('page') || 0), size = Number(url.searchParams.get('size') || 10);
                requests.push({ q, role, branch, page: n, size });
                if (q === 'error500')
                    return route.fulfill({ status: 500, json: {} });
                if (q === 'tardio') {
                    await new Promise(resolve => setTimeout(resolve, 1200));
                    try {
                        await route.fulfill({
                            json: {
                                items: [rows[1]],
                                page: n,
                                size,
                                totalElements: 1,
                                totalPages: 1
                            }
                        });
                    } catch { /* cancelada */ }
                    return;
                }
                const found = rows.filter(item => (!q || [item.fullName, item.email, item.roleName].some(value => value.toLowerCase().includes(q))) && (!role || item.roleId === role) && (!branch || item.branchId === branch));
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
            const match = p.match(/\/security\/users\/(\d+)\/deactivate$/);
            if (match && req.method() === 'PATCH') {
                const item = rows.find(row => row.id === Number(match[1])); item.active = false;
                return route.fulfill({ json: item });
            }
            return route.fulfill({ status: 404, json: {} });
        });
        await page.goto(base + '/login');
        await page.locator('input[type=email]').fill('demo@example.invalid');
        await page.locator('#login-password').fill('clavePrueba#123456');
        await page.locator('form button[type=submit]').click();
        await page.waitForURL('**/dashboard');
        await page.getByRole('link', { name: 'Usuarios' }).click();
        await page.getByText('Mostrando 1 a 10 de 14 registros').waitFor();
        assert.match(await page.locator('tbody').innerText(), /CENTRAL/);
        assert.match(await page.locator('tbody').innerText(), /OTRA/);
        await page.getByRole('button', { name: 'Siguiente' }).click();
        await page.getByText('Mostrando 11 a 14 de 14 registros').waitFor();
        page.once('dialog', dialog => dialog.accept());
        await page.getByRole('button', { name: 'Desactivar a USUARIO 14' }).click();
        await page.getByText('Mostrando 11 a 14 de 14 registros').waitFor();
        await page.getByRole('button', { name: 'Desactivar a USUARIO 14' }).waitFor();
        await page.waitForFunction(() => document.querySelector('[aria-label="Desactivar a USUARIO 14"]')?.disabled === true);
        assert.equal(await page.getByRole('button', { name: 'Desactivar a USUARIO 14' }).isDisabled(), true);
        await page.getByLabel('Filtrar por sucursal').selectOption('2');
        await page.getByLabel('Filtrar por rol').selectOption('2');
        await page.getByText('Mostrando 1 a 4 de 4 registros').waitFor();
        assert.match(await page.locator('tbody').innerText(), /USUARIO 14/);
        const delayed = page.waitForRequest(req => new URL(req.url()).searchParams.get('q') === 'tardio');
        await page.getByLabel('Buscar usuarios').fill('tardio');
        await delayed;
        await page.getByLabel('Buscar usuarios').fill('usuario14');
        await page.getByText('Mostrando 1 a 1 de 1 registros').waitFor();
        await page.waitForTimeout(1400);
        assert.match(await page.locator('tbody').innerText(), /USUARIO 14/);
        await page.getByLabel('Buscar usuarios').fill('error500');
        await page.getByRole('alert').waitFor();
        assert.equal(await page.locator('tbody tr').count(), 0);
        await page.getByRole('button', { name: 'Actualizar', exact: true }).click();
        await page.getByRole('alert').waitFor();
        assert.ok(requests.some(r => r.page === 1));
        assert.ok(requests.some(r => r.role === 2 && r.branch === 2));
        assert.ok(requests.every(r => r.size === 10));
        assert.equal(await page.getByRole('button', { name: 'Registrar usuario' }).count(), 0);
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
