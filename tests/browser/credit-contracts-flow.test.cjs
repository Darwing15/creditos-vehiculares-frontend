const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('formalizar prepara la revisión y archiva el firmado de un instrumento', async () => {
    /* Arrange */
    const debts = 'DEBT_RECOGNITION';
    const assignment = 'VEHICLE_USE_ASSIGNMENT';
    const context = {
        applicationNumber: 'SOL-B2', customerName: 'CLIENTA FICTICIA', documentNumber: '00000000',
        vehicle: 'MOTO DE PRUEBA', currency: 'PEN', salePrice: 7500, downPayment: 1000, financedAmount: 6500,
        monthlyRate: 1.7, installmentCount: 10, blockers: [], issues: [],
        inputs: [
            { key: 'CLIENTE_DOMICILIO', label: 'Domicilio contractual', required: true, value: '', format: 'text' },
            { key: 'CLIENTE_DISTRITO', label: 'Distrito del cliente', required: true, value: 'tocache', format: 'text' },
            { key: 'CLIENTE_CORREO', label: 'Correo del cliente', required: false, value: '', format: 'email' },
            { key: 'CEDENTE_CORREO', label: 'Correo del cedente', required: false, value: 'Ventas@Example.invalid', format: 'email' },
            { key: 'VALOR_ADQUISICION', label: 'Valor de adquisición en soles', required: true, value: '', format: 'money' },
        ],
    };
    const requests = [];
    const harness = await startApp(async (route, pathname) => {
        const request = route.request();
        if (pathname.endsWith('/contracts')) return route.fulfill({ json: context });
        if (pathname.endsWith('/contracts/issues')) {
            const payload = request.postDataJSON();
            requests.push({ method: request.method(), payload });
            const document = type => ({ type, templateVersion: 1, pages: 2, issuedSha256: 'sample',
                signedOn: null, archivedAt: null, archivedBy: null });
            const issue = {
                code: 'issue-1', revision: 1, debtDate: payload.debtDate, assignmentDate: payload.assignmentDate,
                firstDueDate: payload.firstDueDate, issuedAt: '2027-01-18T12:00:00Z', issuedBy: 1,
                fields: payload.fields,
                schedule: [{ number: 1, dueDate: payload.firstDueDate, principal: 650, interest: 110.5,
                    amount: 760.5, outstandingPrincipal: 5850 }],
                documents: [document(debts), document(assignment)],
            };
            context.issues = [issue];
            return route.fulfill({ status: 201, json: issue });
        }
        if (pathname.endsWith('/pdf')) return route.fulfill({ contentType: 'application/pdf', body: '%PDF-1.7' });
        if (pathname.endsWith('/signed')) {
            requests.push({ method: request.method(), path: pathname, multipart: request.postData() });
            context.issues[0].documents[0].signedOn = '2027-01-18';
            context.issues[0].documents[0].archivedAt = '2027-01-18T14:00:00Z';
            context.issues[0].documents[0].archivedBy = 1;
            return route.fulfill({ json: context.issues[0] });
        }
        return route.fulfill({ status: 404 });
    });
    try {
        /* Act */
        const page = harness.page;
        await page.goto(harness.base + '/login');
        await page.locator('input[type=email]').fill('demo@example.com');
        await page.locator('#login-password').fill('clavePrueba#123456');
        await page.locator('form button[type=submit]').click();
        await page.waitForURL('**/dashboard');
        await page.getByRole('link', { name: 'Créditos' }).click();
        await page.getByLabel('Estado de solicitud').selectOption('APPROVED');
        await page.getByRole('button', { name: 'Formalizar', exact: true }).click();
        await page.getByRole('button', { name: 'Preparar y archivar contratos' }).click();
        const panel = page.getByRole('region', { name: 'Contratos de la solicitud' });
        await panel.getByText('Campos requeridos pendientes · 2').waitFor();
        const generate = panel.getByRole('button', { name: 'Generar los dos contratos' });
        const blockedWithMissingField = await generate.isDisabled();
        await panel.getByLabel('Fecha prevista de firma de deuda').fill('2027-01-18');
        await panel.getByLabel('Primer vencimiento del Anexo A').fill('2027-02-12');
        const domicile = panel.getByLabel(/Domicilio contractual/);
        const email = panel.getByLabel('Correo del cliente');
        const acquisition = panel.getByLabel(/Valor de adquisición en soles/);
        await domicile.fill('jr. chía 120');
        await email.fill('Cliente.Mixto@Example.invalid');
        const districtShown = await panel.getByLabel('Distrito del cliente').inputValue();
        const domicileShown = await domicile.inputValue();
        const emailShown = await email.inputValue();
        await acquisition.fill('1250.75');
        await acquisition.blur();
        const groupedAmount = await acquisition.inputValue();
        await acquisition.fill('9,876.50');
        await generate.click();
        await panel.getByText('Revisión 1 generada.').waitFor();
        await panel.getByText('Cronograma emitido en el Anexo A').click();
        await panel.getByText('12/02/2027').waitFor();
        await panel.getByRole('button', { name: 'Ver PDF de Reconocimiento de deuda' }).click();
        const pdfSource = await panel.getByTitle('Reconocimiento de deuda · Revisión 1').getAttribute('src');
        const debtItem = panel.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Reconocimiento de deuda' }) });
        await debtItem.getByText('Adjuntar firmado · Reconocimiento de deuda', { exact: true }).click();
        await debtItem.getByLabel('PDF firmado', { exact: true }).setInputFiles({
            name: 'deuda-firmada.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7'),
        });
        await debtItem.getByRole('checkbox').check();
        await debtItem.getByRole('button', { name: 'Archivar copia firmada' }).click();
        await panel.getByRole('button', { name: 'Descargar firmado de Reconocimiento de deuda' }).waitFor();

        /* Assert */
        assert.equal(blockedWithMissingField, true);
        assert.equal(districtShown, 'TOCACHE');
        assert.equal(domicileShown, 'JR. CHÍA 120');
        assert.equal(emailShown, 'Cliente.Mixto@Example.invalid');
        assert.equal(groupedAmount, '1,250.75');
        assert.match(pdfSource, /^blob:/);
        assert.deepEqual(requests[0], { method: 'POST', payload: {
            debtDate: '2027-01-18', assignmentDate: '2027-01-18', firstDueDate: '2027-02-12',
            expectedIssueCode: null, fields: {
                CLIENTE_DOMICILIO: 'JR. CHÍA 120',
                CLIENTE_DISTRITO: 'TOCACHE',
                CLIENTE_CORREO: 'Cliente.Mixto@Example.invalid',
                CEDENTE_CORREO: 'Ventas@Example.invalid',
                VALOR_ADQUISICION: '9876.50',
            },
        } });
        assert.equal(requests[1].method, 'PUT');
        assert.match(requests[1].path, /DEBT_RECOGNITION\/signed$/);
        assert.match(requests[1].multipart, /filename="deuda-firmada\.pdf"/);
        assert.equal(await panel.getByText('Adjuntar firmado · Cesión en uso de vehículo', { exact: true }).count(), 1);
    } finally {
        await harness.close();
    }
});

async function startApp(handleContracts) {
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
    const base = 'http://127.0.0.1:' + server.address().port;
    let browser;
    async function close() {
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
    try {
        browser = await chromium.launch({ headless: true,
            ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
        const page = await browser.newPage();
        await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
        await page.route('**/api/**', route => {
            const url = new URL(route.request().url());
            const pathname = url.pathname;
            if (pathname.endsWith('/auth/login') || pathname.endsWith('/auth/renew'))
                return route.fulfill({ json: { token: 'token', tokenType: 'Bearer', expiresIn: 600 } });
            if (pathname.endsWith('/auth/me')) return route.fulfill({ json: {
                id: 1, fullName: 'OPERADORA', email: 'demo@example.com', roleId: 1, roleName: 'ADMIN',
                branchId: 1, branchName: 'CENTRAL', permissions: ['credit-applications:read', 'credit-applications:resolve', 'customers:read', 'vehicles:read'],
            } });
            if (pathname.endsWith('/dashboard'))
                return route.fulfill({ json: { date: '2026-11-18', credit: { activeCredits: 0, totalSales: 0, monthlySales: [] }, collections: null } });
            if (pathname.endsWith('/credit-applications/page')) {
                const application = {
                    applicationCode: 'code-1', applicationNumber: 'SOL-B2', customerId: 1, vehicleId: 2, branchId: 1,
                    currency: 'PEN', vehiclePrice: 7500, downPayment: 1000, financedAmount: 6500, compensatoryInterestRate: 1.7,
                    installmentCount: 10, status: 'APPROVED', resolvedAt: '2027-01-18T12:00:00Z', resolvedBy: 1,
                };
                const items = url.searchParams.get('status') === 'APPROVED' ? [{
                    application, customerName: 'CLIENTA FICTICIA', vehicleName: 'MOTO DE PRUEBA',
                }] : [];
                return route.fulfill({ json: { items, page: 0, size: 10, totalElements: items.length, totalPages: items.length } });
            }
            return handleContracts(route, pathname);
        });
        return { page, base, close };
    } catch (reason) {
        await close();
        throw reason;
    }
}
