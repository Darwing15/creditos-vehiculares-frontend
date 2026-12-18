const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { test } = require('node:test');
const { chromium } = require('playwright');

const token = 'a'.repeat(43);

test('el enlace del login permite solicitar y confirmar una recuperación', { timeout: 30_000 }, async (t) => {
    /* Arrange */
    const { page, origin } = await browserPage(t);
    const requests = [];
    const newPassword = '  contraseña de prueba  ';
    await page.route('**/api/auth/**', async (route) => {
        const request = route.request();
        const pathname = new URL(request.url()).pathname;
        requests.push({ pathname, body: request.postDataJSON(), authorization: request.headers().authorization });
        await route.fulfill({ status: pathname.endsWith('/forgot-password') ? 202 : 204 });
    });

    /* Act */
    await page.goto(origin + '/login');
    await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
    await page.getByLabel('Correo electrónico').fill('cuenta@example.test');
    await page.getByRole('button', { name: 'Enviar enlace' }).click();
    const requestStatus = await page.getByRole('status').textContent();

    await page.goto(origin + '/restablecer-contrasena#token=' + token);
    await page.waitForURL(origin + '/restablecer-contrasena');
    await page.getByLabel('Nueva contraseña', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirmar contraseña').fill('distinta');
    await page.getByRole('button', { name: 'Guardar nueva contraseña' }).click();
    const mismatch = await page.getByRole('alert').textContent();
    const requestsAfterMismatch = requests.length;
    await page.getByLabel('Confirmar contraseña').fill(newPassword);
    await page.getByRole('button', { name: 'Guardar nueva contraseña' }).click();
    const resetStatus = await page.getByRole('status').textContent();
    await page.getByRole('link', { name: 'Volver al inicio de sesión' }).click();
    await page.waitForURL(origin + '/login');

    /* Assert */
    assert.match(requestStatus, /Si el correo está asociado a una cuenta habilitada/);
    assert.match(mismatch, /deben coincidir/);
    assert.equal(requestsAfterMismatch, 1);
    assert.match(resetStatus, /Tu contraseña se actualizó/);
    assert.deepEqual(requests, [
        { pathname: '/api/auth/forgot-password', body: { email: 'cuenta@example.test' }, authorization: undefined },
        { pathname: '/api/auth/reset-password', body: { token, newPassword }, authorization: undefined },
    ]);
});

test('un enlace vencido permite volver a solicitar la recuperación', { timeout: 30_000 }, async (t) => {
    /* Arrange */
    const { page, origin } = await browserPage(t);
    await page.route('**/api/auth/reset-password', (route) =>
        route.fulfill({ status: 400, json: { errorCode: 'PASSWORD_RESET_TOKEN_INVALID' } }));

    /* Act */
    await page.goto(origin + '/restablecer-contrasena#token=' + token);
    await page.getByLabel('Nueva contraseña', { exact: true }).fill('contraseña de prueba');
    await page.getByLabel('Confirmar contraseña').fill('contraseña de prueba');
    await page.getByRole('button', { name: 'Guardar nueva contraseña' }).click();
    const message = await page.getByRole('alert').textContent();
    const passwordFields = await page.locator('input[type=password]').count();
    await page.getByRole('link', { name: 'Solicitar un enlace nuevo' }).click();
    await page.waitForURL(origin + '/recuperar-contrasena');

    /* Assert */
    assert.match(message, /inválido, venció o ya se utilizó/);
    assert.equal(passwordFields, 0);
    assert.equal(await page.getByLabel('Correo electrónico').isVisible(), true);
});

async function browserPage(t) {
    const dist = path.resolve(__dirname, '../../dist');
    const server = createServer(async (request, response) => {
        const pathname = new URL(request.url, 'http://localhost').pathname;
        const relativeFile = pathname.startsWith('/assets/') ? pathname.slice(1) : 'index.html';
        const extension = path.extname(relativeFile);
        const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
        try {
            const body = await readFile(path.join(dist, relativeFile));
            response.setHeader('Content-Type', types[extension] ?? 'application/octet-stream');
            response.end(body);
        } catch {
            response.writeHead(404).end();
        }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
    t.after(() => browser.close());
    const page = await browser.newPage();
    return { page, origin };
}
