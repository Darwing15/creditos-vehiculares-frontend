/**
 * @file authStore.ts — propuesta de integracion documentada.
 * @author DarwinG
 */

import { create } from 'zustand';
import { UiError } from '../api/errorMessages';
import { setAccessToken, setAuthFailureHandler } from '../api/http';
import { authApi } from '../api/securityApi';
import type { AuthUser } from '../api/securityApi';
import { createActivitySession } from '../security/activitySession';

/**
 * Estado de sesion de esta pestania y acciones que mantienen coherencia con el transporte.
 * @author DarwinG
 */
interface AuthState {
    /** Indica que login y /me finalizaron; es estado visual, no prueba para el backend. */
    isAuthenticated: boolean;
    /** Perfil/permisos actuales, o null cuando la pestania no tiene una sesion establecida. */
    user: AuthUser | null;
    /**
     * @param email Correo que se recorta antes del envio.
     * @param password Contrasenia que debe enviarse intacta.
     * @returns Promesa resuelta solo tras login y /me; los fallos se propagan a la pantalla.
     */
    login: (email: string, password: string) => Promise<void>;
    /** @returns Promesa que actualiza /me para la sesion actual; rechaza ante fallo de consulta. */
    revalidate: () => Promise<void>;
    /** @returns Promesa de revocacion remota global; limpia memoria despues del exito. */
    logout: () => Promise<void>;
    /** Elimina solo la sesion en memoria; no llama al servidor. No devuelve un resultado. */
    logoutLocal: () => void;
    /**
     * @param currentPassword Contrasenia actual exigida por el servidor.
     * @param newPassword Nueva contrasenia sin trim ni persistencia en el store.
     * @returns Promesa que, al exito, elimina la sesion local afectada.
     */
    changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

/**
 * Contador local que distingue intentos/sesiones de esta pestania.
 * Es independiente de tokenVersion del backend: impide aplicar respuestas asincronas obsoletas.
 */
let sessionVersion = 0;
/** Temporizador de UX; se cancela al reemplazar/eliminar la credencial. No valida el JWT. */
let expirationTimer: ReturnType<typeof setTimeout> | undefined;
let stopActivity: (() => void) | undefined;

/**
 * Retira la credencial y su temporizador sin modificar directamente el estado de React.
 * @returns Nada; el llamador decide como actualizar isAuthenticated y user.
 * @remarks No realiza revocacion remota ni afecta tokens emitidos para otros dispositivos.
 * @author DarwinG
 */
function clearToken(): void {
    stopActivity?.();
    stopActivity = undefined;
    clearTimeout(expirationTimer);
    expirationTimer = undefined;
    setAccessToken(null);
}

function setSessionToken(token: string, expiresIn: number, requestStarted: number, version: number): void {
    clearTimeout(expirationTimer);
    setAccessToken(token);
    // Tomar el inicio de la peticion como limite conservador frente a latencia de red.
    const remaining = Math.max(0, requestStarted + expiresIn * 1000 - Date.now() - 1000);
    expirationTimer = setTimeout(() => {
        if (version === sessionVersion) useAuthStore.getState().logoutLocal();
    }, remaining);
}

function startActivity(version: number): () => void {
    const monitor = createActivitySession({
        now: () => Date.now(),
        setTimer: (fn, delay) => setTimeout(fn, delay),
        clearTimer: timer => clearTimeout(timer),
        idleMs: 600_000,
        expire: () => { if (version === sessionVersion) useAuthStore.getState().logoutLocal(); },
        renew: async () => {
            const started = Date.now();
            const result = await authApi.renew();
            if (version !== sessionVersion || !useAuthStore.getState().isAuthenticated) return;
            if (!result.token || result.tokenType !== 'Bearer' || !Number.isFinite(result.expiresIn)
                || result.expiresIn <= 0 || result.expiresIn > 3600) {
                throw new UiError('INVALID_SESSION_RESPONSE');
            }
            setSessionToken(result.token, result.expiresIn, started, version);
        },
    });
    const onActivity = () => monitor.activity();
    const onVisibility = () => { monitor.check(); };
    const events = ['keydown', 'pointerdown', 'input', 'wheel', 'touchstart'] as const;
    events.forEach(event => window.addEventListener(event, onActivity, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
        monitor.stop();
        events.forEach(event => window.removeEventListener(event, onActivity, true));
        document.removeEventListener('visibilitychange', onVisibility);
    };
}

/**
 * Comprueba la forma minima del campo usado por los guards visuales.
 * @param user Respuesta recibida de /me; el tipo TS no garantiza su forma en ejecucion.
 * @returns Nada si permissions es un array de strings.
 * @throws Error cuando el contrato de permisos no coincide con la propuesta.
 * @remarks No es un validador completo de todos los DTO ni de firma/claims JWT.
 * @author DarwinG
 */
function validateUser(user: AuthUser): void {
    if (
        !Array.isArray(user.permissions) ||
        !user.permissions.every((permission) => typeof permission === 'string')
    ) {
        throw new UiError('INVALID_PERMISSION_RESPONSE');
    }
}

/**
 * Hook de sesion: seleccionar campos concretos evita suscripciones innecesarias.
 * @returns Estado o porcion seleccionada; getState() permite invocar acciones fuera de React.
 * @remarks Zustand suministra set para actualizar estado y get para leerlo en callbacks tardios.
 * Solo se guarda el perfil aqui; el JWT permanece en el modulo HTTP y las contrasenias no se guardan.
 */
export const useAuthStore = create<AuthState>((set, get) => ({
    isAuthenticated: false,
    user: null,

    /**
     * Inicia una generacion nueva; ningun resultado de la generacion anterior podra restaurarla.
     * Los parametros/retorno siguen AuthState.login; los efectos son transporte, temporizador y perfil.
     */
    login: async (email, password) => {
        /** Generacion capturada antes de esperar la red; se compara tras cada paso asincrono. */
        const version = ++sessionVersion;
        clearToken();
        set({ isAuthenticated: false, user: null });

        try {
            /** Respuesta de emision; tokenType/expiresIn se comprueban antes de aceptar el token. */
            const started = Date.now();
            const session = await authApi.login(email.trim(), password);
            if (version !== sessionVersion) {
                throw new UiError('LOGIN_CANCELLED');
            }
            if (
                !session.token || session.tokenType !== 'Bearer' ||
                !Number.isFinite(session.expiresIn) ||
                session.expiresIn <= 0 || session.expiresIn > 3_600
            ) {
                throw new UiError('INVALID_SESSION_RESPONSE');
            }

            setSessionToken(session.token, session.expiresIn, started, version);

            /** Identidad y permisos consultados con el token recien recibido. */
            const user = await authApi.me();
            if (version !== sessionVersion) {
                throw new UiError('LOGIN_CANCELLED');
            }
            validateUser(user);
            set({ isAuthenticated: true, user });
            stopActivity = startActivity(version);
        } catch (error) {
            if (version === sessionVersion) {
                clearToken();
                set({ isAuthenticated: false, user: null });
            }
            throw error;
        }
    },

    /**
     * Actualiza el perfil de la misma sesion sin emitir otro JWT ni renovar su duracion.
     * Un fallo de red conserva el estado y se propaga; el interceptor atiende los 401.
     */
    revalidate: async () => {
        if (!get().isAuthenticated) return;
        /** Evita sobrescribir una sesion iniciada mientras /me estaba en curso. */
        const version = sessionVersion;
        /** Vista actual del servidor; no se aplicara si cambio sessionVersion. */
        const user = await authApi.me();
        if (version === sessionVersion) {
            try {
                validateUser(user);
                set({ user });
            } catch (error) {
                get().logoutLocal();
                throw error;
            }
        }
    },

    /**
     * Solicita revocacion de todas las sesiones; no transforma fallos de red en exito.
     * Sin sesion local basta con limpiar memoria, porque no hay credencial que enviar.
     */
    logout: async () => {
        if (!get().isAuthenticated) {
            get().logoutLocal();
            return;
        }
        /** La confirmacion remota no debe cerrar una sesion nueva iniciada mientras esperaba. */
        const version = sessionVersion;
        // Ante un error de red, propagar el error para que la UI no anuncie
        // falsamente que el servidor confirmo la revocacion.
        await authApi.logoutAll();
        if (version === sessionVersion) get().logoutLocal();
    },

    /** Invalida callbacks antiguos y limpia esta pestania; no revoca credenciales en el servidor. */
    logoutLocal: () => {
        sessionVersion++;
        clearToken();
        set({ isAuthenticated: false, user: null });
    },

    /** Aplica el cambio remoto y obliga a reautenticar la sesion afectada tras el 204. */
    changePassword: async (currentPassword, newPassword) => {
        /** Identifica que sesion debe limpiarse; evita afectar una nueva sesion concurrente. */
        const version = sessionVersion;
        await authApi.changePassword(currentPassword, newPassword);
        if (version === sessionVersion) get().logoutLocal();
    },
}));

/** Conecta HTTP con la accion local al cargar el modulo, sin importar el store desde http.ts. */
setAuthFailureHandler(() => useAuthStore.getState().logoutLocal());