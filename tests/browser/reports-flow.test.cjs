const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('Reportes reprocesa, filtra y pagina los datos de la sesión y exporta con las fechas aplicadas', async () => {
    /* Arrange */
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((request, response) => {
        const pathname = new URL(request.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { response.writeHead(404); response.end(); }).pipe(response);
    });
    let browser;
    try {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        const base = 'http://127.0.0.1:' + server.address().port;
        const user = {
            id: 1, fullName: 'OPERADOR', email: 'reportes@example.invalid', roleId: 1,
            roleName: 'OPERADOR', branchId: 7, branchName: 'TOCACHE',
            permissions: ['credit-applications:read', 'payments:read'],
        };
        browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
        const requests = [];
        const token = { token: 'token-reportes', tokenType: 'Bearer', expiresIn: 600 };
        const placements = [{ label: 'Cliente titular', type: 'TEXT' }, { label: 'Monto financiado', type: 'MONEY' }];
        let rejectNextPlacements = false;
        let rejectDownload = false;

        async function login(permissions) {
            const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
            await page.clock.setFixedTime(new Date('2026-11-20T04:40:00Z'));
            await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
            await page.route('**/api/**', route => {
                const request = route.request();
                const url = new URL(request.url());
                if (url.pathname.endsWith('/auth/login') || url.pathname.endsWith('/auth/renew'))
                    return route.fulfill({ json: token });
                if (url.pathname.endsWith('/auth/me'))
                    return route.fulfill({ json: { ...user, permissions } });
                if (url.pathname === '/api/collections/upcoming')
                    return route.fulfill({ json: { date: '2026-11-19', items: [], totalElements: 0 } });
                if (url.pathname.endsWith('/dashboard'))
                    return route.fulfill({ json: { date: '2026-11-19', credit: null, collections: null } });

                const params = Object.fromEntries(url.searchParams);
                requests.push({ path: url.pathname, params, authorization: request.headers().authorization });
                switch (url.pathname) {
                    case '/api/reports/PLACEMENTS': {
                        if (rejectNextPlacements) {
                            rejectNextPlacements = false;
                            return route.fulfill({ status: 503, json: {} });
                        }
                        const customer = params.from === '2026-11-07' ? 'Cliente del rango aplicado' : 'Ana Muñoz';
                        return route.fulfill({
                            json: params.page === '1'
                                ? { columns: placements, rows: [['Cliente final', 505.25]], totalElements: 21 }
                                : { columns: placements, rows: [[customer, 5000.50]], totalElements: 21 }
                        });
                    }
                    case '/api/reports/ARREARS':
                        return route.fulfill({
                            json: {
                                columns: [{ label: 'Tramo (días)', type: 'TEXT' }, { label: 'Saldo vencido', type: 'MONEY' }],
                                rows: [['91+', 220]], totalElements: 1,
                            }
                        });
                    case '/api/reports/ADVISORS':
                        return route.fulfill({ json: { columns: [{ label: 'Asesor', type: 'TEXT' }], rows: [], totalElements: 0 } });
                    case '/api/reports/PLACEMENTS/export':
                        if (rejectDownload)
                            return route.fulfill({ status: 400, json: { errorCode: 'REPORT_EXPORT_LIMIT_EXCEEDED' } });
                        return params.format === 'XLSX'
                            ? route.fulfill({ contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', body: 'PK-test' })
                            : route.fulfill({ contentType: 'application/pdf', body: '%PDF-test' });
                    default:
                        throw new Error('API no prevista: ' + url.pathname);
                }
            });
            await page.goto(base + '/login');
            await page.locator('input[type=email]').fill(user.email);
            await page.locator('#login-password').fill('clave-de-prueba');
            await page.locator('form button[type=submit]').click();
            await page.waitForURL('**/dashboard');
            await page.getByRole('link', { name: 'Reportes', exact: true }).click();
            return page;
        }

        /* Act */
        const page = await login(user.permissions);
        await page.getByText('Ana Muñoz', { exact: true }).waitFor();
        const branch = await page.getByText('TOCACHE', { exact: true }).last().isVisible();
        const defaultDates = await Promise.all([page.getByLabel('Desde').inputValue(), page.getByLabel('Hasta').inputValue()]);
        const processButton = page.getByRole('button', { name: 'Procesar datos' });
        const xlsx = page.getByRole('button', { name: 'Exportar Excel (.xlsx)' });
        const pdf = page.getByRole('button', { name: 'Descargar PDF (.pdf)' });

        rejectNextPlacements = true;
        await processButton.click();
        const loadError = await page.getByRole('alert').textContent();
        const disabledAfterError = await xlsx.isDisabled();
        const tablesAfterError = await page.getByRole('table').count();
        await processButton.click();
        await page.getByText('Ana Muñoz', { exact: true }).waitFor();

        await page.getByLabel('Desde').fill('2026-11-07');
        const disabledWithDraft = await xlsx.isDisabled();
        const previousVisible = await page.getByText('Ana Muñoz', { exact: true }).isVisible();
        await processButton.click();
        await page.getByText('Cliente del rango aplicado', { exact: true }).waitFor();
        await page.getByRole('button', { name: 'Siguiente' }).click();
        await page.getByText('Cliente final', { exact: true }).waitFor();

        const [workbook] = await Promise.all([page.waitForEvent('download'), xlsx.click()]);
        const [document] = await Promise.all([page.waitForEvent('download'), pdf.click()]);
        rejectDownload = true;
        await xlsx.click();
        const exportError = await page.getByRole('alert').textContent();
        await page.getByRole('button', { name: /Reporte de Mora y Carteras/ }).click();
        await page.getByRole('columnheader', { name: 'Saldo vencido' }).waitFor();
        const cutoff = await page.getByLabel('Fecha de corte').inputValue();
        const fromInputs = await page.getByLabel('Desde').count();
        await page.getByRole('button', { name: /Eficiencia de Asesores/ }).click();
        await page.getByText('Sin resultados para las fechas consultadas.').waitFor();
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth);
        const disabledWithNoRows = await xlsx.isDisabled();

        const limited = await login(['payments:read']);
        await limited.getByRole('columnheader', { name: 'Saldo vencido' }).waitFor();

        /* Assert */
        assert.match(loadError, /servicio/i);
        assert.equal(disabledAfterError, true);
        assert.equal(tablesAfterError, 0);
        assert.equal(previousVisible, true);
        assert.equal(branch, true);
        assert.deepEqual(defaultDates, ['2026-11-01', '2026-11-19']);
        assert.equal(disabledWithDraft, true);
        assert.equal(disabledWithNoRows, true);
        assert.match(exportError, /10 000 filas/);
        assert.equal(cutoff, '2026-11-19');
        assert.equal(fromInputs, 0);
        assert.equal(await limited.getByRole('button', { name: /Colocación de Créditos/ }).count(), 0);
        assert.equal(await limited.getByRole('button', { name: /Eficiencia de Asesores/ }).count(), 0);
        assert.equal(workbook.suggestedFilename(), 'reporte-placements-2026-11-19.xlsx');
        assert.equal(document.suggestedFilename(), 'reporte-placements-2026-11-19.pdf');
        assert.ok(requests.every(request => request.authorization === 'Bearer token-reportes'));
        assert.deepEqual(requests.filter(request => request.path.endsWith('/export')).map(request => request.params), [
            { from: '2026-11-07', to: '2026-11-19', format: 'XLSX' },
            { from: '2026-11-07', to: '2026-11-19', format: 'PDF' },
            { from: '2026-11-07', to: '2026-11-19', format: 'XLSX' },
        ]);
        assert.deepEqual(requests.find(request => request.path.endsWith('/ARREARS')).params,
            { to: '2026-11-19', page: '0', size: '20' });
    } finally {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
