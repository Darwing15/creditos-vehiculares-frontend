/** 
 * Gestiona actividad real; el servidor sigue validando expiracion y revocacion. 
 * @author DarwinG
 */
export function createActivitySession(options: {
    now: () => number;
    setTimer: (fn: () => void, delay: number) => ReturnType<typeof setTimeout>;
    clearTimer: (timer: ReturnType<typeof setTimeout>) => void;
    renew: () => Promise<void>;
    expire: () => void;
    idleMs: number;
}) {
    let lastActivity = options.now();
    let lastRenewalStarted = lastActivity;
    let inFlight = false;
    let activityDuringRenewal = false;
    let stopped = false;
    let idleTimer: ReturnType<typeof setTimeout>;
    let trailingTimer: ReturnType<typeof setTimeout> | undefined;

    function stop() {
        stopped = true;
        options.clearTimer(idleTimer);
        if (trailingTimer !== undefined) options.clearTimer(trailingTimer);
    }
    function check(): boolean {
        if (stopped) return false;
        if (options.now() - lastActivity >= options.idleMs) {
            stop();
            options.expire();
            return false;
        }
        return true;
    }
    function armIdle() {
        options.clearTimer(idleTimer);
        idleTimer = options.setTimer(() => {
            if (check()) armIdle();
        }, Math.max(1, options.idleMs - (options.now() - lastActivity)));
    }
    async function renew() {
        if (!check()) return;
        if (inFlight) {
            activityDuringRenewal = true;
            return;
        }
        inFlight = true;
        activityDuringRenewal = false;
        lastRenewalStarted = options.now();
        try {
            await options.renew();
        } catch {
            /* La expiración del JWT permanece activa. */
        }
        finally {
            inFlight = false;
            if (activityDuringRenewal && check()) scheduleTrailing();
        }
    }
    function scheduleTrailing() {
        if (trailingTimer !== undefined) options.clearTimer(trailingTimer);
        trailingTimer = options.setTimer(() => { trailingTimer = undefined; void renew(); }, 1500);
    }
    function activity() {
        if (!check()) return;
        lastActivity = options.now();
        armIdle();
        if (inFlight) activityDuringRenewal = true;
        if (options.now() - lastRenewalStarted >= 60_000) void renew();
        else scheduleTrailing();
    }
    idleTimer = options.setTimer(() => {
        if (check()) armIdle();
    }, options.idleMs);

    return { activity, check, stop };
}
