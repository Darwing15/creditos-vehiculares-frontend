const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

test('propuesta y formalización: consulta, recuperación y confirmación explícita', async () => {
    /* Arrange */
    const dist = path.resolve(__dirname, '../../dist');
    const server = http.createServer((req, res) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        const file = pathname.startsWith('/assets/') ? path.join(dist, pathname.slice(1)) : path.join(dist, 'index.html');
        res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
        fs.createReadStream(file).on('error', () => { res.writeHead(404); res.end(); }).pipe(res);
    });
    let browser;
    const previewMethods = [];
    const billingMethods = [];
    const buyerLookups = [];
    const draftWrites = [];
    let savedDraft = null;
    let releaseDelayedLookup;
    const delayedLookup = new Promise(resolve => { releaseDelayedLookup = resolve; });
    let finishDelayedLookup;
    const delayedLookupFinished = new Promise(resolve => { finishDelayedLookup = resolve; });
    const writes = [];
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
            permissions: [
                'credit-applications:read',
                'credit-applications:resolve',
                'customers:read',
                'vehicles:read'
            ]
        };
        const application = {
            applicationCode: 'code-1',
            applicationNumber: 'SOL-01',
            customerId: 1,
            vehicleId: 2,
            branchId: 1,
            currency: 'PEN',
            vehiclePrice: 6500,
            downPayment: 1500,
            financedAmount: 5000,
            compensatoryInterestRate: 1.8,
            installmentCount: 6,
            status: 'APPROVED',
            resolvedAt: 1794877102.054308,
            resolvedBy: 1,
            rejectionReason: null
        };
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
            if (p.endsWith('/auth/me')) return route.fulfill({ json: user });
            if (p.endsWith('/credit-applications/page')) {
                const items = url.searchParams.get('status') === 'APPROVED' ? [{ application, customerName: 'CLIENTE', vehicleName: 'MOTO' }] : [];
                return route.fulfill({
                    json: {
                        items,
                        page: 0,
                        size: 10,
                        totalElements: items.length,
                        totalPages: items.length
                    }
                });
            }
            if (p.endsWith('/credit-applications/code-1')) return route.fulfill({ json: application });
            if (p.endsWith('/credit-applications/code-1/schedule-preview')) {
                previewMethods.push(req.method());
                if (previewMethods.length === 1)
                    return route.fulfill({
                        status: 409,
                        json: {
                            errorCode: 'CREDIT_APPLICATION_PREVIEW_REQUIRES_APPROVAL'
                        }
                    });
                return route.fulfill({
                    json: {
                        applicationCode: 'code-1',
                        applicationNumber: 'SOL-01',
                        currency: 'PEN',
                        financedAmount: 5000,
                        compensatoryInterestRate: 1.8,
                        totalInterest: 540,
                        totalAmount: 5540,
                        installments: [
                            {
                                number: 1,
                                principalAmount: 834,
                                interestAmount: 90,
                                amount: 924,
                                outstandingPrincipal: 4166
                            },
                            {
                                number: 6,
                                principalAmount: 830,
                                interestAmount: 90,
                                amount: 920,
                                outstandingPrincipal: 0
                            }
                        ]
                    }
                });
            }
            if (p.endsWith('/credits/credit-1/billing-preview/buyer-lookups')) {
                const body = req.postDataJSON();
                buyerLookups.push({ method: req.method(), body });
                const attempt = buyerLookups.length;
                if (attempt === 2)
                    return route.fulfill({ status: 503, json: { errorCode: 'IDENTITY_PROVIDER_UNAVAILABLE' } });
                if (attempt === 3) {
                    await delayedLookup;
                    try {
                        return await route.fulfill({ json: { ruc: body.ruc, legalName: 'RESPUESTA TARDÍA' } });
                    } finally {
                        finishDelayedLookup();
                    }
                }
                return route.fulfill({ json: { ruc: body.ruc, legalName: 'COMPRADOR DEMO S.A.C.' } });
            }
            if (p.endsWith('/credits/credit-1/billing-draft') && req.method() === 'PUT') {
                const request = req.postDataJSON();
                draftWrites.push(request);
                if (savedDraft) {
                    savedDraft = { ...savedDraft, buyerName: 'COMPRADOR GUARDADO POR OTRO OPERADOR', version: 2 };
                    return route.fulfill({ status: 409, json: { errorCode: 'CONCURRENT_MODIFICATION' } });
                }
                savedDraft = {
                    type: request.type,
                    buyerDocumentType: 'RUC',
                    buyerDocumentNumber: request.buyerRuc,
                    buyerName: request.buyerName,
                    version: 1,
                };
                return route.fulfill({ json: savedDraft });
            }
            if (p.endsWith('/credits/credit-1/billing-preview')) {
                billingMethods.push(req.method());
                if (billingMethods.length === 1) return route.fulfill({ status: 503, json: {} });
                const settled = billingMethods.length > 2;
                return route.fulfill({
                    json: {
                        creditNumber: 'CR-00000001',
                        currency: 'PEN',
                        vehiclePrice: 6500,
                        agreedDownPayment: 1500,
                        financedAmount: 5000,
                        remainingInstallmentBalance: settled ? 0 : 920,
                        draft: savedDraft,
                        settled,
                        buyer: { name: 'COMPRADOR DEMO', documentType: 'DNI', documentNumber: '12345678' },
                        vehicle: { description: 'MOTO MARCA MODELO', chassisNumber: 'CH-DEMO' },
                        company: { legalName: 'EMPRESA DEMO', taxId: '20999999999', fiscalAddress: 'LIMA' }
                    }
                });
            }
            if (p.endsWith('/credit-applications/code-1/formalized-credit') && req.method() === 'POST') {
                writes.push(req.postDataJSON());
                return route.fulfill({
                    status: 201,
                    json: {
                        creditCode: 'credit-1',
                        creditNumber: 'CR-00000001',
                        applicationCode: 'code-1',
                        currency: 'PEN',
                        financedAmount: 5000,
                        compensatoryInterestRate: 1.8,
                        moratoryInterestRate: 1,
                        contractSignedAt: '2025-01-15T15:00:00Z',
                        status: 'ACTIVE',
                        installments: Array.from({ length: 12 }, (_, index) => ({
                            number: index + 1,
                            dueDate: index === 0 ? [2025, 2, 15] : new Date(Date.UTC(2025, 1 + index, 15)).toISOString().slice(0, 10),
                            principalAmount: 834, interestAmount: 90, amount: 924,
                            outstandingPrincipal: 4166, balance: 924
                        }))
                    }
                });
            }
            if (p.endsWith('/credit-applications/code-1/formalized-credit') && req.method() === 'GET')
                return route.fulfill({
                    json: {
                        creditCode: 'credit-1',
                        creditNumber: 'CR-00000001',
                        applicationCode: 'code-1',
                        currency: 'PEN',
                        financedAmount: 5000,
                        compensatoryInterestRate: 1.8,
                        moratoryInterestRate: 1,
                        contractSignedAt: 1736953200,
                        status: 'ACTIVE',
                        installments: [{
                            number: 1,
                            dueDate: [2025, 2, 30],
                            principalAmount: 834,
                            interestAmount: 90,
                            amount: 924,
                            outstandingPrincipal: 4166,
                            balance: 924
                        }]
                    }
                });
            if (req.method() !== 'GET') writes.push(p);
            return route.fulfill({ status: 404, json: {} });
        });
        /* Act */
        await page.goto(base + '/login');
        await page.locator('input[type=email]').fill('demo@example.com');
        await page.locator('#login-password').fill('clavePrueba#123456');
        await page.locator('form button[type=submit]').click();
        await page.waitForURL('**/dashboard');
        await page.getByRole('link', { name: 'Créditos' }).click();
        await page.getByLabel('Estado de solicitud').selectOption('APPROVED');
        await page.getByRole('button', { name: 'Revisar solicitud SOL-01' }).click();
        const review = page.getByRole('dialog', { name: 'Revisar solicitud de crédito' });
        await review.getByText(/Resuelta el 16 nov\. 2026/).waitFor();
        const reviewText = await review.innerText();
        await review.getByRole('button', { name: 'Cerrar revisión' }).click();
        await page.getByRole('button', { name: 'Ver propuesta de cronograma SOL-01' }).click();
        await page.getByRole('alert').getByText(/ya no está aprobada/).waitFor();
        await page.getByRole('button', { name: 'Reintentar' }).click();
        const dialog = page.getByRole('dialog', { name: 'Propuesta de cronograma' });
        await dialog.getByText('S/ 5,540.00').waitFor();
        const proposalText = await dialog.innerText();
        const writesBeforeFormalization = writes.length;
        await dialog.getByRole('button', { name: 'Cerrar propuesta' }).click();
        const openProposalCountAfterClose = await dialog.count();
        await page.getByRole('button', { name: 'Formalizar', exact: true }).click();
        const formalize = page.getByRole('dialog', { name: 'Formalizar crédito de prueba' });
        const submit = formalize.getByRole('button', { name: 'Crear crédito y cronograma' });
        const submissionBlockedBeforeConfirmation = await submit.isDisabled();
        await formalize.getByLabel(/Fecha y hora de firma/).fill('2025-01-15T10:00');
        await formalize.getByLabel('Primera fecha de vencimiento').fill('2025-02-15');
        await formalize.getByRole('checkbox').check();
        await submit.click();
        await page.getByRole('dialog', { name: 'Crédito y cronograma' }).getByText('CR-00000001').waitFor();
        const creditDialog = page.getByRole('dialog', { name: 'Crédito y cronograma' });
        await creditDialog.getByText('15/02/2025').waitFor();
        await creditDialog.getByText('15/03/2025').waitFor();
        const billingCallsBeforeOpening = billingMethods.length;
        await creditDialog.getByRole('button', { name: 'Preparar comprobante' }).click();
        await creditDialog.getByRole('button', { name: 'Reintentar borrador' }).click();
        const billing = creditDialog.getByRole('region', { name: 'Borrador de comprobante' });
        await billing.getByText('Crédito pendiente de liquidación').waitFor();
        await billing.getByText('COMPRADOR DEMO · DNI 12345678').waitFor();
        await billing.getByText('MOTO MARCA MODELO').waitFor();
        const initialDocumentType = await billing.getByLabel('Tipo de comprobante').inputValue();
        await billing.getByLabel('Tipo de comprobante').selectOption('factura');
        await billing.getByText(/ingresa el RUC de 11 dígitos/).waitFor();
        const saveDraft = billing.getByRole('button', { name: 'Guardar borrador' });
        const saveBlockedWithoutBuyer = await saveDraft.isDisabled();
        const rucInput = billing.getByLabel('RUC del comprador');
        const buyerName = billing.getByLabel('Razón social del comprador');
        const lookupButton = billing.getByRole('button', { name: 'Consultar RUC' });
        await rucInput.fill('2099999999');
        const shortRucBlocked = await lookupButton.isDisabled();
        await rucInput.fill('20999999999');
        const automaticLookupCount = buyerLookups.length;
        await lookupButton.click();
        await billing.getByText(/Razón social encontrada/).waitFor();
        const foundBuyer = await buyerName.inputValue();

        await rucInput.fill('20999999998');
        const buyerNameAfterRucChange = await buyerName.inputValue();
        await lookupButton.click();
        const lookupError = await billing.getByRole('alert').textContent();
        await buyerName.fill('COMPRADOR FISCAL MANUAL');
        const manualBuyer = await buyerName.inputValue();

        await Promise.all([
            page.waitForRequest(request => request.url().endsWith('/buyer-lookups')),
            lookupButton.click(),
        ]);
        await buyerName.fill('COMPRADOR AJUSTADO POR OPERADOR');
        releaseDelayedLookup();
        await delayedLookupFinished;
        const buyerAfterDelayedLookup = await buyerName.inputValue();
        const issueActions = await billing.getByRole('button', { name: /emitir/i }).count();
        await saveDraft.click();
        await billing.getByText('Borrador guardado').waitFor();
        await creditDialog.getByRole('button', { name: 'Ocultar borrador de comprobante' }).click();
        await creditDialog.getByRole('button', { name: 'Preparar comprobante' }).click();
        await billing.getByText('Crédito liquidado').waitFor();
        await billing.getByText('Borrador guardado').waitFor();
        const reopenedDocumentType = await billing.getByLabel('Tipo de comprobante').inputValue();
        const reopenedRuc = await rucInput.inputValue();
        const reopenedBuyer = await buyerName.inputValue();
        const duplicateSaveBlocked = await saveDraft.isDisabled();
        await buyerName.fill('EDICIÓN LOCAL');
        await saveDraft.click();
        const conflict = await billing.getByRole('alert').textContent();
        const buyerWhileStale = await buyerName.inputValue();
        await billing.getByRole('button', { name: 'Cargar versión guardada' }).click();
        await billing.getByText('Borrador guardado').waitFor();
        const buyerAfterReload = await buyerName.inputValue();
        const printButtonEnabled = await creditDialog.getByRole('button', { name: 'Imprimir cronograma' }).isEnabled();
        await page.evaluate(() => { window.print = () => { window.__printCalled = true; }; });
        await creditDialog.getByRole('button', { name: 'Imprimir cronograma' }).click();
        const printCalled = await page.evaluate(() => window.__printCalled);
        await page.emulateMedia({ media: 'print' });
        const printRoot = page.locator('.credit-schedule-print-root');
        const printVisible = await printRoot.isVisible();
        const printText = await printRoot.innerText();
        const printedRows = await printRoot.locator('tbody tr').count();
        const appVisibleDuringPrint = await page.locator('#root').isVisible();
        if (process.env.CREDIT_PRINT_PDF) await page.pdf({ path: process.env.CREDIT_PRINT_PDF, format: 'A4' });
        await page.emulateMedia({ media: 'screen' });
        await creditDialog.getByRole('button', { name: 'Cerrar' }).click();
        await page.getByRole('button', { name: 'Ver crédito', exact: true }).click();
        const invalidDialog = page.getByRole('dialog', { name: 'Crédito y cronograma' });
        await invalidDialog.getByText('Fecha no disponible').waitFor();
        const printBlockedForInvalidDate = await invalidDialog.getByRole('button', { name: 'Imprimir cronograma' }).isDisabled();

        /* Assert */
        assert.doesNotMatch(reviewText, /1970/);
        assert.match(proposalText, /no crea un crédito/i);
        assert.match(proposalText, /920\.00/);
        assert.deepEqual(previewMethods, ['GET', 'GET']);
        assert.equal(writesBeforeFormalization, 0);
        assert.equal(openProposalCountAfterClose, 0);
        assert.equal(submissionBlockedBeforeConfirmation, true);
        assert.equal(billingCallsBeforeOpening, 0);
        assert.equal(initialDocumentType, 'boleta');
        assert.equal(shortRucBlocked, true);
        assert.equal(automaticLookupCount, 0);
        assert.equal(foundBuyer, 'COMPRADOR DEMO S.A.C.');
        assert.equal(buyerNameAfterRucChange, '');
        assert.match(lookupError, /ingresar el nombre manualmente/);
        assert.equal(manualBuyer, 'COMPRADOR FISCAL MANUAL');
        assert.equal(buyerAfterDelayedLookup, 'COMPRADOR AJUSTADO POR OPERADOR');
        assert.deepEqual(buyerLookups, [
            { method: 'POST', body: { ruc: '20999999999' } },
            { method: 'POST', body: { ruc: '20999999998' } },
            { method: 'POST', body: { ruc: '20999999998' } },
        ]);
        assert.equal(issueActions, 0);
        assert.equal(saveBlockedWithoutBuyer, true);
        assert.equal(reopenedDocumentType, 'factura');
        assert.equal(reopenedRuc, '20999999998');
        assert.equal(reopenedBuyer, 'COMPRADOR AJUSTADO POR OPERADOR');
        assert.equal(duplicateSaveBlocked, true);
        assert.match(conflict, /cambió mientras lo editabas/);
        assert.equal(buyerWhileStale, 'EDICIÓN LOCAL');
        assert.equal(buyerAfterReload, 'COMPRADOR GUARDADO POR OTRO OPERADOR');
        assert.deepEqual(draftWrites, [
            { type: 'FACTURA', buyerRuc: '20999999998', buyerName: 'COMPRADOR AJUSTADO POR OPERADOR', expectedVersion: null },
            { type: 'FACTURA', buyerRuc: '20999999998', buyerName: 'EDICIÓN LOCAL', expectedVersion: 1 },
        ]);
        assert.deepEqual(billingMethods, ['GET', 'GET', 'GET', 'GET']);
        assert.equal(printButtonEnabled, true);
        assert.equal(printCalled, true);
        assert.equal(printVisible, true);
        assert.match(printText, /15\/02\/2025/);
        assert.match(printText, /No se consideran feriados/);
        assert.equal(printedRows, 12);
        assert.equal(appVisibleDuringPrint, false);
        assert.equal(printBlockedForInvalidDate, true);
        assert.equal(writes.length, 1);
        assert.equal(writes[0].signedContractConfirmed, true);
        assert.equal(writes[0].firstDueDate, '2025-02-15');
    } finally {
        releaseDelayedLookup();
        if (browser) await browser.close();
        await new Promise(resolve => server.close(resolve));
    }
});
