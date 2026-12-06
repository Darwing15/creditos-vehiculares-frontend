const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('deja revisar la muestra antes de activar y mantiene una lista por contrato', async () => {
    /* Arrange */
    const versions = { DEBT_RECOGNITION: [], VEHICLE_USE_ASSIGNMENT: [] };
    const actions = [];
    const harness = await startSettings(['settings:read', 'settings:write'], async (route, type, action) => {
        const request = route.request();
        if (request.method() === 'POST') {
            actions.push(['upload', type, request.headers()['content-type'], request.postData()]);
            const version = {
                type, version: 1, fileName: 'deuda.docx', active: false,
                uploadedAt: '2027-01-18T14:00:00Z', uploadedBy: 1, activatedAt: null, activatedBy: null,
            };
            versions[type] = [version];
            return route.fulfill({ status: 201, json: version });
        }
        if (action === 'preview') {
            return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.7' });
        }
        if (action === 'activation') {
            actions.push(['activate', type, request.postDataJSON()]);
            versions[type][0].active = true;
            return route.fulfill({ json: versions[type][0] });
        }
        return route.fulfill({ json: versions[type] });
    });
    const page = harness.page;
    try {
        /* Act */
        await openTemplates(page, harness.url);
        await page.getByLabel('Plantilla Word').setInputFiles({
            name: 'deuda.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            buffer: Buffer.from('muestra-docx'),
        });
        await page.getByRole('button', { name: 'Subir versión' }).click();
        const activate = page.getByRole('button', { name: 'Activar versión 1' });
        await activate.waitFor();
        const disabledBeforePreview = await activate.isDisabled();
        await page.getByRole('button', { name: 'Ver muestra de la versión 1' }).click();
        await page.getByRole('heading', { name: 'Muestra con datos ficticios · Versión 1' }).waitFor();
        const previewSource = await page.getByTitle('PDF de muestra del contrato').getAttribute('src');
        await activate.click();
        await page.getByText('Versión 1 activada.', { exact: true }).waitFor();
        await page.getByText(/^Activa · /).waitFor();
        await page.getByLabel('Tipo de contrato').selectOption('VEHICLE_USE_ASSIGNMENT');
        await page.getByText('Aún no hay versiones para este contrato.').waitFor();

        /* Assert */
        assert.equal(disabledBeforePreview, true);
        assert.match(previewSource, /^blob:/);
        assert.equal(await page.getByTitle('PDF de muestra del contrato').count(), 0);
        assert.equal(await page.getByText('Versión 1 · deuda.docx').count(), 0);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
        assert.equal(actions[0][1], 'DEBT_RECOGNITION');
        assert.match(actions[0][2], /^multipart\/form-data; boundary=/);
        assert.match(actions[0][3], /name="file"; filename="deuda\.docx"/);
        assert.deepEqual(actions[1], ['activate', 'DEBT_RECOGNITION', { expectedActiveVersion: 0 }]);
    } finally {
        await harness.close();
    }
});

test('una sesión de lectura puede ver la muestra y carece de acciones de escritura', async () => {
    /* Arrange */
    const version = {
        type: 'DEBT_RECOGNITION', version: 2, fileName: 'lectura.docx', active: false,
        uploadedAt: '2027-01-18T14:00:00Z', uploadedBy: 1, activatedAt: null, activatedBy: null,
    };
    const harness = await startSettings(['settings:read'], (route, type, action) => action === 'preview'
        ? route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.7' })
        : route.fulfill({ json: [version] }));
    const page = harness.page;
    try {
        /* Act */
        await openTemplates(page, harness.url);
        await page.getByRole('button', { name: 'Ver muestra de la versión 2' }).click();
        await page.getByRole('heading', { name: 'Muestra con datos ficticios · Versión 2' }).waitFor();

        /* Assert */
        assert.equal(await page.getByLabel('Plantilla Word').count(), 0);
        assert.equal(await page.getByRole('button', { name: 'Activar versión 2' }).count(), 0);
        assert.match(await page.getByTitle('PDF de muestra del contrato').getAttribute('src'), /^blob:/);
    } finally {
        await harness.close();
    }
});

async function openTemplates(page, url) {
    await page.goto(url + '/login');
    await page.locator('input[type=email]').fill('templates@example.invalid');
    await page.locator('#login-password').fill('prueba');
    await page.locator('form button[type=submit]').click();
    await page.getByRole('link', { name: 'Configuración', exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Plantillas de contrato', exact: true }).click();
}

async function startSettings(permissions, handleTemplates) {
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((request, response) => {
        const pathname = new URL(request.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        response.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { response.writeHead(404); response.end(); }).pipe(response);
    });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    let browser;
    async function close() {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
    try {
        browser = await chromium.launch();
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        await page.route('**/api/**', route => {
            const url = new URL(route.request().url()).pathname;
            if (url === '/api/auth/login') return route.fulfill({ json: { token: 'prueba', tokenType: 'Bearer', expiresIn: 600 } });
            if (url === '/api/auth/me') return route.fulfill({ json: {
                id: 1, fullName: 'OPERADORA', email: 'templates@example.invalid', roleId: 1, roleName: 'OPERADOR',
                branchId: 1, branchName: 'CENTRAL', permissions,
            } });
            if (url === '/api/settings/company') return route.fulfill({ json: {
                legalName: 'EMPRESA DE PRUEBA', taxId: '20123456789', fiscalAddress: 'TOCACHE', version: 0,
            } });
            if (url === '/api/settings/credit-policy') return route.fulfill({ json: {
                maxInstallments: 12, version: 0, interestFreeInstallments: 4, dailyMoratoryRate: 1, rateBands: [],
            } });
            if (url === '/api/settings/integrations') return route.fulfill({ json: { factilizaEnabled: false } });
            const match = /^\/api\/settings\/contract-templates\/([^/]+)(?:\/\d+\/(preview|activation))?$/.exec(url);
            if (match) return handleTemplates(route, match[1], match[2]);
            return route.fulfill({ status: 404 });
        });
        return { page, url: 'http://127.0.0.1:' + server.address().port, close };
    } catch (reason) {
        await close();
        throw reason;
    }
}
