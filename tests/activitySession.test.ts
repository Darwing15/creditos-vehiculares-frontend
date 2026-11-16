import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createActivitySession } from '../src/security/activitySession.ts';

function fixture() {
    let now = 0;
    let nextId = 0;
    let expired = 0;
    let renewals = 0;
    const timers = new Map<number, { at: number; fn: () => void }>();
    const monitor = createActivitySession({
        now: () => now,
        setTimer: (fn, delay) => {
            const id = ++nextId;
            timers.set(id, { at: now + delay, fn });
            return id as unknown as ReturnType<typeof setTimeout>;
        },
        clearTimer: timer => timers.delete(timer as unknown as number),
        renew: async () => { renewals++; },
        expire: () => { expired++; },
        idleMs: 600_000,
    });
    async function advance(ms: number) {
        const target = now + ms;
        while (true) {
            const next = [...timers.entries()].filter(([, timer]) => timer.at <= target)
                .sort((a, b) => a[1].at - b[1].at)[0];
            if (!next) break;
            now = next[1].at;
            timers.delete(next[0]);
            next[1].fn();
            await Promise.resolve();
        }
        now = target;
        await Promise.resolve();
    }
    return {
        monitor, advance, jump: (ms: number) => { now += ms; },
        expired: () => expired, renewals: () => renewals
    };
}

test('inactividad no renueva y expira exactamente a los diez minutos', async () => {
    const f = fixture();
    await f.advance(599_999);
    assert.equal(f.expired(), 0);
    assert.equal(f.renewals(), 0);
    await f.advance(1);
    assert.equal(f.expired(), 1);
});

test('actividad repetida renueva y conserva la sesión más de diez minutos', async () => {
    const f = fixture();
    for (let i = 0; i < 8; i++) { await f.advance(120_000); f.monitor.activity(); }
    await f.advance(1500);
    assert.equal(f.expired(), 0);
    assert.ok(f.renewals() >= 8);
    await f.advance(598_500);
    assert.equal(f.expired(), 1);
});

test('al volver de una pestaña suspendida se comprueba la inactividad antes de aceptar actividad', () => {
    const f = fixture();
    f.jump(600_000);
    f.monitor.activity();
    assert.equal(f.expired(), 1);
    assert.equal(f.renewals(), 0);
});

test('al cerrar la sesión se cancelan renovaciones pendientes', async () => {
    const f = fixture();
    f.monitor.activity();
    f.monitor.stop();
    await f.advance(601_000);
    assert.equal(f.renewals(), 0);
    assert.equal(f.expired(), 0);
});
