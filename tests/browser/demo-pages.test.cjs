const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('maquetas: identificadas, sin operaciones reales y con permisos preservados', async () => {
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((req, res) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { res.writeHead(404); res.end(); }).pipe(res);
    });
    let browser;
    const writes = [];
    try {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const base = `http://127.0.0.1:${server.address().port}`;
        browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });

        async function login(permissions) {
            const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
            const user = { id: 1, fullName: 'OPERADOR', email: 'demo@example.com', roleId: 1, roleName: 'OPERADOR', branchId: 1, branchName: 'CENTRAL', permissions };
            await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
            await page.route('**/api/**', async route => {
                const req = route.request();
                const url = new URL(req.url()).pathname;
                if (url.endsWith('/auth/login'))
                    return route.fulfill({
                        json: {
                            token: 'token-prueba',
                            tokenType: 'Bearer',
                            expiresIn: 600
                        }
                    });
                if (url.endsWith('/auth/me'))
                    return route.fulfill({ json: user });
                if (url.endsWith('/auth/renew'))
                    return route.fulfill({
                        json: {
                            token: 'token-renovado',
                            tokenType: 'Bearer',
                            expiresIn: 600
                        }
                    });
                if (req.method() !== 'GET') {
                    writes.push(`${req.method()} ${url}`);
                    return route.abort();
                }
                if (url.endsWith('/customers/page'))
                    return route.fulfill({
                        json: {
                            items: [],
                            page: 0,
                            size: 10,
                            totalElements: 0,
                            totalPages: 0
                        }
                    });
                if (url.endsWith('/customers'))
                    return route.fulfill({ json: [] });
                throw new Error(`API no prevista: ${req.method()} ${url}`);
            });
            await page.goto(base + '/login');
            await page.locator('input[type=email]').fill('demo@example.com');
            await page.locator('#login-password').fill('clave-de-prueba');
            await page.locator('form button[type=submit]').click();
            await page.waitForURL('**/dashboard');
            return page;
        }

        const page = await login(['customers:read', 'customers:write', 'security:branches:read']);
        const notice = () => page.getByRole('note', { name: 'Vista de demostración' });
        const go = async name => { await page.getByRole('link', { name, exact: true }).click(); await notice().first().waitFor(); };
        await notice().waitFor();
        assert.equal(await page.getByRole('button', { name: 'Exportar Reporte' }).isDisabled(), true);
        assert.equal(await page.getByRole('button', { name: 'Notificaciones no disponibles' }).isDisabled(), true);
        assert.equal(await page.getByLabel('Búsqueda global no disponible').isDisabled(), true);

        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(400); // Espera la transicion de la barra lateral al cambiar el ancho.
        assert.equal(await notice().isVisible(), true);
        const mobileNotice = await notice().boundingBox();
        assert.ok(mobileNotice && mobileNotice.x >= 0 && mobileNotice.x + mobileNotice.width <= 390);
        assert.equal(await notice().locator('p').evaluate(el => el.scrollWidth <= el.clientWidth), true);
        if (process.env.ETAPA3_CAPTURA) await page.screenshot({ path: process.env.ETAPA3_CAPTURA });
        await page.setViewportSize({ width: 1440, height: 900 });

        await go('Cobranza');
        assert.equal(await page.getByTitle('Registrar Pago de Cuota').first().isDisabled(), true);
        assert.equal(await page.getByLabel('Enviar recordatorio por WhatsApp').first().isDisabled(), true);
        assert.equal(await page.getByLabel('Buscar cobranzas no disponible en demostración').isDisabled(), true);

        await go('Caja');
        assert.equal(await page.getByRole('button', { name: 'Realizar Arqueo y Cerrar' }).isDisabled(), true);
        await page.getByRole('button', { name: 'Registrar Ingreso' }).click();
        let modal = page.getByRole('dialog');
        assert.equal(await modal.getByRole('note', { name: 'Vista de demostración' }).isVisible(), true);
        assert.equal(await modal.getByRole('button', { name: 'Confirmar Ingreso' }).isDisabled(), true);
        await modal.getByRole('button', { name: 'Cancelar' }).click();
        await page.getByRole('button', { name: 'Registrar Egreso' }).click();
        modal = page.getByRole('dialog');
        assert.equal(await modal.getByRole('button', { name: 'Confirmar Egreso' }).isDisabled(), true);
        await modal.getByRole('button', { name: 'Cancelar' }).click();
        assert.equal(await page.getByTitle('Imprimir Ticket').first().isDisabled(), true);

        await go('Reportes');
        assert.equal(await page.getByRole('button', { name: 'Procesar Datos del Servidor' }).isDisabled(), true);
        assert.equal(await page.getByRole('button', { name: 'Exportar Excel (.xlsx)' }).isDisabled(), true);
        assert.equal(await page.getByText('Filas de ejemplo; no cambian con la selección del reporte.').isVisible(), true);
        await page.getByTitle('Programar envío automático por correo').first().click();
        modal = page.getByRole('dialog');
        assert.equal(await modal.getByRole('note', { name: 'Vista de demostración' }).isVisible(), true);
        assert.equal(await modal.getByRole('button', { name: 'Activar Tarea Programada' }).isDisabled(), true);
        await modal.getByRole('button', { name: 'Cancelar' }).click();

        await go('Sucursales');
        await page.getByRole('button', { name: 'Agregar Sucursal' }).click();
        modal = page.getByRole('dialog');
        assert.equal(await modal.getByRole('note', { name: 'Vista de demostración' }).isVisible(), true);
        assert.equal(await modal.getByRole('button', { name: 'Crear Sede' }).isDisabled(), true);
        await modal.getByRole('button', { name: 'Cancelar' }).click();
        await page.getByRole('button', { name: 'Configurar Sede' }).first().click();
        modal = page.getByRole('dialog');
        assert.equal(await modal.getByRole('button', { name: 'Actualizar Sede' }).isDisabled(), true);
        await modal.getByRole('button', { name: 'Cancelar' }).click();

        await go('Configuración');
        assert.equal(await page.getByRole('button', { name: 'Guardar Cambios' }).isDisabled(), true);
        await page.getByRole('button', { name: 'APIs e Integraciones' }).click();
        assert.equal(await page.locator('input[type=password]').first().isDisabled(), true);
        assert.equal(await page.getByText('Estado no consultado').count(), 3);
        assert.equal(await page.getByText('Cambios aplicados con éxito').count(), 0);

        await page.getByRole('link', { name: 'Clientes', exact: true }).click();
        await page.getByRole('heading', { name: 'Gestión de Clientes' }).waitFor();
        assert.equal(await notice().count(), 0);
        assert.equal(await page.getByRole('button', { name: 'Registrar cliente' }).isEnabled(), true);
        assert.deepEqual(writes, []);

        const limited = await login([]);
        assert.equal(await limited.getByRole('link', { name: 'Sucursales', exact: true }).count(), 0);
        await limited.evaluate(() => {
            history.pushState({}, '', '/sucursales');
            window.dispatchEvent(new PopStateEvent('popstate'));
        });
        await limited.getByRole('alert').waitFor();
        assert.match(await limited.getByRole('alert').textContent(), /No tienes permiso para acceder a esta sección/);
        assert.equal(await limited.getByRole('note', { name: 'Vista de demostración' }).count(), 0);
        await limited.close();
        await page.close();
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
