import type { Permission } from '../api/securityApi';

/**
 * Política compartida por menú y rutas.
 * @author DarwinG
 */
interface ModuleRule {
    enabled: boolean;
    requiredPermission?: Permission;
    anyPermission?: readonly Permission[];
}

/**
 * Las rutas y el menú comparten sus requisitos de lectura.
 * El dashboard es la portada y filtra los indicadores por permiso de lectura.
 * @author DarwinG
 */
export const MODULE_ACCESS = {
    dashboard: { enabled: true },
    clientes: { enabled: true, requiredPermission: 'customers:read' },
    creditos: { enabled: true, requiredPermission: 'credit-applications:read' },
    inventario: { enabled: true, requiredPermission: 'vehicles:read' },
    usuarios: { enabled: true, requiredPermission: 'security:users:read' },
    sucursales: { enabled: true, requiredPermission: 'security:branches:read' },
    cobranza: { enabled: true, requiredPermission: 'payments:read' },
    caja: { enabled: true, requiredPermission: 'cash:read' },
    reportes: { enabled: true, anyPermission: ['credit-applications:read', 'payments:read'] },
    configuracion: { enabled: true, requiredPermission: 'settings:read' },
} as const satisfies Record<string, ModuleRule>;

export type ModuleId = keyof typeof MODULE_ACCESS;

/**
 * Comprueba permisos de /me sin comparar nombres de rol.
 * @param moduleId módulo solicitado
 * @param permissions permisos del usuario autenticado; undefined niega acceso
 * @returns acceso visual permitido; la API conserva su propia autorización
 * @author DarwinG
 */
export function canAccessModule(moduleId: ModuleId, permissions: readonly string[] | undefined): boolean {
    if (permissions === undefined)
        return false;
    const rule: ModuleRule = MODULE_ACCESS[moduleId];
    return rule.enabled
        && (rule.requiredPermission === undefined || permissions.includes(rule.requiredPermission))
        && (rule.anyPermission === undefined || rule.anyPermission.some(permission => permissions.includes(permission)));
}
